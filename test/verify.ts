import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createPlan,
	edit,
	type Plan,
	ready,
	report,
} from "../plugin/src/core.ts";
import { library } from "../plugin/src/library.ts";
import { addressed, label, route } from "../plugin/src/messages.ts";
import { plans, readPlan, store } from "../plugin/src/store.ts";
import {
	applyTeam,
	changeLibrary,
	memberOf,
	parseTeam,
	starter,
	teamOptions,
	templates,
} from "../plugin/src/teams.ts";

import { lessons, normalizeReport } from "../team/scripts/feedback.ts";

const builtin = teamOptions([])[0];
assert.deepEqual(parseTeam(builtin), builtin);
assert.equal(builtin.members.length, 3);
assert.ok(builtin.members.every((m) => !m.agent && !m.model));
assert.deepEqual(
	teamOptions([builtin]).map((t) => t.name),
	["Crew", "Crew 2"],
);
assert.equal(teamOptions([])[0].name, "Crew");
const sample = {
	kind: "bug",
	area: "evidence",
	summary: "  Falta fuente  ",
	details:
		"/Users/alguien 192.168.1.1 sk_live_1234567890 test@example.org +1 111 222 3333",
};
assert.equal(normalizeReport(sample).summary, "Falta fuente");
assert.equal(
	normalizeReport(sample).details,
	"[privado] [privado] [privado] [privado] [privado]",
);
for (const bad of [
	{ kind: "xxx" },
	{ area: "__proto__" },
	{ summary: "a".repeat(301) },
	{ summary: "  " },
	{ details: "a".repeat(2001) },
])
	assert.throws(() => normalizeReport({ ...sample, ...bad }));
const t = { title: "Datos", agent: "codex", spec: "Verificar con evidencia" };
const make = (tasks: unknown[]) =>
	createPlan(
		{ goal: "Entrega", tasks },
		["codex", "claude"],
		"1111111111111111",
		"/local",
		"me",
		"fixture",
	);
const draft = make([t, t, t, t, { ...t, deps: [1, 2] }]);
assert.deepEqual(lessons([draft], "/another"), []);
assert.deepEqual(ready(draft), []);
assert.throws(() => make([{ ...t, deps: [1] }]));
assert.throws(() => make([{ ...t, agent: "other" }]));
assert.throws(() => make([{ ...t, model: "--x" }]));
const a = edit(draft, { id: draft.id, rev: 0, op: "approve" });
assert.throws(() => edit(a, { id: draft.id, rev: 0, op: "cancel" }));
assert.deepEqual(ready(a), [1, 2, 3]);
assert.deepEqual(ready(a, 2), [1]);
assert.deepEqual(ready(edit(a, { id: a.id, rev: 1, op: "pause" })), []);
assert.deepEqual(ready(edit(a, { id: a.id, rev: 1, op: "cancel" })), []);
const running: Plan = { ...a, status: "running" };
running.tasks[0].state = "active";
running.tasks[1].state = "active";
const r = report(running, 1, "accept", "evidencia");
assert.deepEqual(ready(r), [3, 4]);
assert.deepEqual(ready(report(r, 2, "block", "falta")), [3, 4]);
assert.deepEqual(ready(report(r, 2, "accept", "evidencia")), [3, 4, 5]);
assert.throws(() => report(r, 1, "accept", "segunda"));
const dir = mkdtempSync(join(tmpdir(), "crew-test-"));
try {
	const research = starter("Research");
	research.members[1].agent = "claude";
	research.members[1].model = "review-model";
	for (const name of Object.keys(templates) as (keyof typeof templates)[])
		assert.deepEqual(parseTeam(starter(name)), starter(name));
	for (const patch of [
		{ name: "" },
		{ style: 7 },
		{ agent: "-bad" },
		{ agent: "codex", model: "--other" },
		{ name: "Rio" },
		{ instructions: "a".repeat(401) },
	]) {
		const invalid = structuredClone(research);
		Object.assign(invalid.members[0], patch);
		assert.throws(() => parseTeam(invalid));
	}
	const blank = library("one", undefined, dir);
	const add = {
		scope: blank.scope,
		rev: 0,
		op: "save",
		previous: null,
		team: research,
	} as const;
	const created = library("one", add, dir);
	assert.deepEqual(created, library("one", undefined, dir));
	assert.equal(library("two", undefined, dir).teams.length, 0);
	assert.throws(() => library("one", add, dir));
	assert.throws(() => library("two", add, dir));
	assert.throws(() => changeLibrary(created, { ...add, rev: 1 }));
	const named = library(
		"one",
		{
			...add,
			rev: 1,
			previous: "Research",
			team: { ...research, name: "Research 2" },
		},
		dir,
	);
	const applied = edit(draft, {
		id: draft.id,
		rev: 0,
		op: "team",
		team: named.teams[0],
	});
	assert.equal(memberOf(applied, 1)?.name, "Rio");
	assert.equal(applied.tasks[1].model, "review-model");
	const reassigned = edit(applied, {
		id: applied.id,
		rev: 1,
		op: "role",
		index: 2,
		member: 0,
	});
	assert.equal(reassigned.tasks[1].model, "");
	assert.equal(memberOf(reassigned, 1)?.name, "Ari");
	assert.deepEqual(applyTeam(reassigned, null).tasks, draft.tasks);
	assert.throws(() => applyTeam(a, research));
	assert.throws(() => applyTeam(draft, research, [9]));
	assert.throws(() =>
		edit(a, { id: a.id, rev: 1, op: "conversation", enabled: true }),
	);
	assert.throws(() =>
		edit(applied, { id: applied.id, rev: 1, op: "role", index: 0, member: 0 }),
	);
	const gone = library(
		"one",
		{ scope: named.scope, op: "delete", rev: 2, name: "Research 2" },
		dir,
	);
	assert.equal(gone.teams.length, 0);
	assert.equal(label(applied, 2), "#2 Rio");
	research.members[0].agent = "missing";
	assert.throws(() => applyTeam(draft, research));
	assert.throws(() => route(running, 1, { kind: "help", to: 2 }));
	const enabled = { ...running, conversation: true };
	for (const bad of [
		{ kind: "help", to: 1 },
		{ kind: "idea", to: 2 },
		{ kind: "help", to: 99 },
		{ kind: "decision", to: "room" },
		{ kind: "dispatch", to: 2 },
	]) {
		assert.throws(() => route(enabled, 1, bad));
	}
	const entry = {
		from: 1,
		id: "1",
		at: 1,
		text: "hello",
		...route(enabled, 1, { kind: "answer", to: 2 }),
	};
	assert.equal(addressed([entry], 3).length, 0);
	assert.equal(addressed([entry], 2).length, 1);
	assert.throws(() =>
		route({ ...enabled, status: "cancelled" }, 1, { kind: "idea", to: "room" }),
	);
	store(draft, dir);
	store(a, dir);
	assert.throws(() => store(a, dir));
	assert.deepEqual(readPlan(a.id, dir), a);
	assert.equal(plans(dir).length, 1);
	assert.throws(() => readPlan("../secret", dir));
} finally {
	rmSync(dir, { recursive: true, force: true });
}
console.log(
	"Crew · dependencias, cupos, decisiones, aislamiento y concurrencia verificados",
);
