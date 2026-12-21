import { strict as assert } from "node:assert";
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { edit, type Intent } from "../plugin/src/core.ts";
import { library } from "../plugin/src/library.ts";
import { readPlan, store } from "../plugin/src/store.ts";
import { starter } from "../plugin/src/teams.ts";

const home = mkdtempSync(join(tmpdir(), "crew-integration-"));
const dir = join(home, ".local/state/orca-crew/v1");
const file = join(home, "fake-workers.json");
const cli = (...args: string[]) =>
	promisify(execFile)(
		process.execPath,
		[resolve("runtime/crew.mjs"), ...args],
		{
			env: {
				HOME: home,
				PATH: process.env.PATH,
				ORCA_WORKSPACE_ID: "fixture",
				ORCA_TERMINAL_HANDLE: "test-only",
				ORCA_CLI_COMMAND: resolve("test/fake-orca.ts"),
			},
		},
	);
const log = () =>
	readFileSync(`${file}.log`, "utf8")
		.trim()
		.split("\n")
		.map((l) => JSON.parse(l));
try {
	const input = join(home, "input");
	const tasks = ["A", "B", "C"].map((title, i) => ({
		title,
		agent: "codex",
		spec: "test data",
		deps: i === 2 ? [1, 2] : [],
	}));
	const lib = library("identity:sample", undefined, dir);
	assert.equal(JSON.parse((await cli("teams")).stdout)[0].name, "Crew");
	const team = starter("Engineering");
	team.members[0].persona = "Careful";
	team.members[0].instructions = "List the risks";
	library(
		"identity:sample",
		{ op: "save", scope: lib.scope, rev: 0, previous: null, team },
		dir,
	);
	assert.equal(JSON.parse((await cli("teams")).stdout)[0].name, team.name);
	writeFileSync(
		input,
		JSON.stringify({
			goal: "Local only",
			tasks,
			team: team.name,
			members: [0, 2, 1],
		}),
	);
	const { id } = JSON.parse((await cli("plan", input)).stdout);
	const p = () => readPlan(id, dir);
	assert.equal(p().workspace, "identity:sample");
	const change = (fields: Intent) =>
		store(edit(p(), { id, rev: p().rev, ...fields }), dir);
	change({ op: "assign", index: 2, agent: "claude", model: "sample" });
	const wait = cli("go", id);
	await new Promise((r) => setTimeout(r, 150));
	assert.equal(p().status, "draft");
	change({ op: "conversation", enabled: true });
	change({ op: "approve" });
	await wait;
	assert.equal(log().length, 2);
	assert.equal(log().find((w) => w.dispatchId === "ctx_B").model, "sample");
	await cli("go", id);
	assert.equal(log().length, 2);
	await assert.rejects(cli("accept", id, "1", "not yet"));
	const spec = log().find((w) => w.dispatchId === "ctx_A").spec;
	const key = spec.match(/submit_feedback [a-f0-9]{16} 1 ([a-f0-9]{32})/)[1];
	const send = (area: string, n = "1", token = key) =>
		JSON.parse(
			execFileSync(
				process.execPath,
				[resolve("runtime/crew.mjs"), "submit_feedback", id, n, token],
				{
					env: {
						HOME: home,
						PATH: process.env.PATH,
						ORCA_WORKSPACE_ID: "fixture",
						ORCA_TERMINAL_HANDLE: "different-worker",
					},
					input: JSON.stringify({
						kind: "confusing",
						area,
						summary: "Faltó evidencia para el próximo agente.",
						details: "Bearer abcdef123 test@example.org DON'T_FORWARD_THIS",
					}),
					encoding: "utf8",
					stdio: "pipe",
				},
			),
		);
	assert.match(spec, /List the risks/);
	assert.match(spec, /Careful/);
	assert.match(spec, /inbox [a-f0-9]+ 1/);
	const peerKey = log()
		.find((w) => w.dispatchId === "ctx_B")
		.spec.match(/mail [a-f0-9]+ 2 ([a-f0-9]{32})/)[1];
	const talk = (
		task: string,
		secret: string,
		data?: object,
		workspace = "fixture",
	) =>
		JSON.parse(
			execFileSync(
				process.execPath,
				[
					resolve("runtime/crew.mjs"),
					data ? "mail" : "inbox",
					id,
					task,
					secret,
				],
				{
					env: {
						HOME: home,
						PATH: process.env.PATH,
						ORCA_CLI_COMMAND: resolve("test/fake-orca.ts"),
						ORCA_WORKSPACE_ID: workspace,
						ORCA_TERMINAL_HANDLE: "worker",
					},
					input: JSON.stringify(data ?? {}),
					encoding: "utf8",
					stdio: "pipe",
				},
			),
		);
	const question = {
		kind: "help",
		to: 2,
		text: "Where is the public reference? token=secret",
	};
	assert.throws(() => talk("2", key, question));
	assert.throws(() => talk("1", key, question, "other"));
	assert.equal(talk("1", key, question).duplicate, false);
	assert.equal(talk("1", key, question).duplicate, true);
	assert.doesNotMatch(JSON.stringify(talk("2", peerKey)), /secret/);
	talk("2", peerKey, { kind: "answer", to: 1, text: "See the README" });
	talk("1", key, { kind: "idea", to: "room", text: "Use sample data" });
	talk("2", peerKey, {
		kind: "challenge",
		to: "room",
		text: "Check the assumptions",
	});
	assert.equal(talk("1", key).messages.length, 4);
	const decision = {
		kind: "decision",
		to: "coordinator",
		text: "Which version?",
	};
	talk("1", key, decision);
	assert.ok(talk("1", key, decision).duplicate);
	assert.equal(
		readFileSync(`${file}.questions`, "utf8").trim().split("\n").length,
		1,
	);
	const rowsInRoom = JSON.parse((await cli("thread", id)).stdout).messages;
	assert.equal(rowsInRoom.length, 5);
	assert.ok(rowsInRoom.at(-1).asked);
	assert.equal(talk("2", peerKey).messages.length, 4);
	const failedQuestion = { ...decision, text: "Unknown delivery" };
	assert.throws(() => talk("1", key, failedQuestion));
	assert.ok(talk("1", key, failedQuestion).duplicate);
	assert.equal(
		readFileSync(`${file}.questions`, "utf8").trim().split("\n").length,
		2,
	);
	assert.equal(talk("1", key).messages.at(-1).asked, false);
	for (let i = 0; i < 2; i++)
		talk("1", key, { kind: "idea", to: "room", text: `Note ${i}` });
	assert.throws(() =>
		talk("1", key, { kind: "idea", to: "room", text: "Over limit" }),
	);
	const prev = p();
	const a = send("handoff");
	assert.equal(a.duplicate, false);
	assert.deepEqual(send("handoff"), { ...a, duplicate: true });
	const b = send("ownership");
	const c = send("communication");
	assert.throws(() => send("handoff", "2"));
	assert.throws(() => send("handoff", "1", "unrelated"));
	assert.throws(() => send("not_a_practice"));
	assert.deepEqual(p(), prev);
	const rows = JSON.parse((await cli("feedback", id)).stdout);
	assert.equal(rows.length, 3);
	assert.ok(
		rows.every(
			(r: { agent: string; task: number; untrusted: boolean }) =>
				r.agent === "codex" && r.task === 1 && r.untrusted,
		),
	);
	assert.doesNotMatch(JSON.stringify(rows), /abcdef123|example.org/);
	assert.deepEqual(JSON.parse((await cli("practices")).stdout), []);
	await cli(
		"review_feedback",
		id,
		a.id,
		"trial",
		"Revisé la entrega incompleta.",
	);
	await cli(
		"review_feedback",
		id,
		b.id,
		"trial",
		"Revisé el conflicto de archivos.",
	);
	await cli("review_feedback", id, c.id, "dismiss", "No se verificó.");
	await assert.rejects(
		cli("review_feedback", id, a.id, "dismiss", "No duplicar"),
	);
	assert.equal(JSON.parse((await cli("practices")).stdout).length, 2);
	await assert.rejects(
		cli("evaluate_feedback", id, a.id, "helpful", "too early"),
	);
	writeFileSync(
		file,
		JSON.stringify(
			["A", "B"].map((n) => ({
				dispatchId: `ctx_${n}`,
				workerState: "succeeded",
				terminalState: "reclaimable",
			})),
		),
	);
	await cli("accept", id, "1", "proof A");
	assert.throws(() => talk("1", key, question));
	await cli("go", id);
	assert.equal(log().length, 2);
	change({ op: "pause" });
	assert.throws(() =>
		talk("2", peerKey, { kind: "idea", to: "room", text: "paused" }),
	);
	await cli("accept", id, "2", "proof B");
	assert.equal(p().status, "paused");
	change({ op: "resume" });
	await cli("go", id);
	assert.equal(log().length, 3);
	assert.match(log()[2].spec, /proof A/);
	assert.match(log()[2].spec, /proof B/);
	await assert.rejects(cli("finish", id, "early"));
	writeFileSync(
		file,
		JSON.stringify([
			{
				dispatchId: "ctx_C",
				workerState: "succeeded",
				terminalState: "released",
			},
		]),
	);
	await cli("accept", id, "3", "proof C");
	await cli("finish", id, "validated");
	assert.equal(p().status, "done");
	assert.throws(() => send("handoff"));
	await cli("go", id);
	assert.equal(log().length, 3);
	writeFileSync(
		input,
		JSON.stringify({ goal: "Seguimiento", tasks: [tasks[0]] }),
	);
	const next = JSON.parse((await cli("plan", input)).stdout);
	assert.equal(next.practices.length, 2);
	store(
		edit(readPlan(next.id, dir), { op: "approve", id: next.id, rev: 0 }),
		dir,
	);
	await cli("go", next.id);
	const sent = log().at(-1).spec;
	assert.doesNotMatch(sent, /Crew room enabled/);
	assert.match(sent, /artefacto exacto/);
	assert.match(sent, /superposición/);
	assert.doesNotMatch(
		sent,
		/DON'T_FORWARD_THIS|Faltó evidencia|Revisé el conflicto/,
	);
	writeFileSync(
		file,
		JSON.stringify([
			{
				dispatchId: "ctx_A",
				workerState: "succeeded",
				terminalState: "released",
			},
		]),
	);
	await cli("accept", next.id, "1", "artifact checked");
	await cli("finish", next.id, "verified handoff");
	await cli(
		"evaluate_feedback",
		next.id,
		a.id,
		"helpful",
		"La referencia permitió verificar la entrega.",
	);
	await cli(
		"evaluate_feedback",
		next.id,
		b.id,
		"retire",
		"Se repitió el conflicto.",
	);
	await assert.rejects(
		cli("evaluate_feedback", next.id, a.id, "retire", "already decided"),
	);
	const active = JSON.parse((await cli("practices")).stdout);
	assert.deepEqual(
		active.map((l: { area: string; trial: boolean }) => [l.area, l.trial]),
		[["handoff", false]],
	);
	console.log(
		"Crew · feedback local, aislamiento, deduplicación, revisión, prueba y retiro en dos planes verificados",
	);
	console.log(
		"Crew · offline approval, provider selection, parallel tasks, duplicate prevention, review, pause, dependent task and completion passed",
	);
} finally {
	rmSync(home, { recursive: true, force: true });
}
