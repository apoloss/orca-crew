import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
	mkdirSync,
	readFileSync,
	rmdirSync,
	watch,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { createPlan, type Plan, ready, report } from "../../plugin/src/core.ts";
import { version } from "../../plugin/src/launch.ts";
import { library } from "../../plugin/src/library.ts";
import { thread } from "../../plugin/src/mailbox.ts";
import {
	folder,
	plans,
	readPlan,
	root,
	store,
} from "../../plugin/src/store.ts";
import { applyTeam, memberOf, teamOptions } from "../../plugin/src/teams.ts";
import {
	evaluate,
	inbox,
	invite,
	lessons,
	practices,
	review,
	submit,
} from "./feedback.ts";
import { messages, post } from "./mail.ts";

const execute = promisify(execFile);
const cmd =
	process.env.ORCA_CLI_COMMAND ||
	(process.env.ORCA_DEV_REPO_ROOT
		? "orca-dev"
		: process.platform === "linux"
			? "orca-ide"
			: "orca");
const sessionWorkspace =
	process.env.ORCA_WORKSPACE_ID || process.env.ORCA_WORKTREE_ID;
let workspace: string;
const owner = createHash("sha256")
	.update(
		process.env.ORCA_TERMINAL_HANDLE ||
			process.env.ORCA_TAB_ID ||
			process.env.CODEX_THREAD_ID ||
			"",
	)
	.digest("hex")
	.slice(0, 20);
const cwd = process.cwd();
const id = () => randomBytes(8).toString("hex");
function check(p: Plan) {
	if (p.workspace !== workspace || p.cwd !== cwd || p.owner !== owner)
		throw Error("Retomá el plan en el chat y la carpeta originales.");
	return p;
}
async function orca(args: string[], receipt?: string) {
	const r = await execute(cmd, [...args, "--environment", "local", "--json"], {
		maxBuffer: 3 * 1024 * 1024,
	}).catch((e: Error & { stdout?: string; stderr?: string }) => ({
		stdout: e.stdout || "",
		stderr: e.stderr || e.message,
	}));
	if (receipt)
		writeFileSync(receipt, `${r.stdout}\n${r.stderr}`, {
			flag: "wx",
			mode: 0o600,
		});
	if (!r.stdout)
		throw Error(
			r.stderr ||
				"Sin respuesta de Orca. Verificá el intento antes de repetir.",
		);
	const data = JSON.parse(r.stdout);
	if (!data.ok) throw Error(JSON.stringify(data.error ?? data));
	return data.result;
}
async function installed(): Promise<string[]> {
	const result = await orca(["agent", "installed"]);
	return result.agents
		.map((x: { id: string }) => x.id)
		.filter((s: string) => /^[a-z0-9_-]+$/i.test(s));
}
async function panel() {
	const { plugins } = await orca(["plugin", "list"]);
	const candidates = plugins.filter(
		(p: {
			pluginKey: string;
			version: string;
			status: string;
			needsReconsent: boolean;
		}) =>
			["apoloss.crew", "local.crew"].includes(p.pluginKey) &&
			p.version === version &&
			["running", "idle"].includes(p.status) &&
			!p.needsReconsent,
	);
	if (candidates.length !== 1)
		throw Error(
			"Enable exactly one matching Crew " +
				version +
				" installation and check Chat setup.",
		);
	return candidates[0].pluginKey;
}
const own = (key: string) => check(readPlan(key));
function output(data: unknown) {
	console.log(JSON.stringify(data, null, 2));
}
// Reporting is optional. A damaged feedback file must never invalidate a dispatch receipt.
function optionalFeedback<T>(read: () => T, fallback: T): T {
	try {
		return read();
	} catch {
		console.error(
			"Feedback local no disponible. El plan continúa sin esa información.",
		);
		return fallback;
	}
}
function summary(p: Plan) {
	return {
		id: p.id,
		goal: p.goal,
		team: p.assignment?.team.name,
		conversation: !!p.conversation,
		status: p.status,
		run: p.run,
		limit: p.limit,
		tasks: p.tasks.map(({ spec, ...t }, i) => ({ n: i + 1, ...t })),
		result: p.result,
		pendingFeedback: optionalFeedback(() => inbox(p), [])
			.filter((e) => !e.review)
			.map((e) => ({ id: e.id, task: e.task, area: e.area })),
		practices: p.lessons?.map((l) => ({ ...l, practice: practices[l.area] })),
	};
}
// Listen only to this plan. Opening the panel or timing out never grants permission.
async function wait(key: string) {
	return new Promise<Plan>((resolve, reject) => {
		const watcher = watch(folder(), (_, f) => {
			if (f === `${key}.json`) inspect();
		});
		const timer = setTimeout(() => {
			stop();
			try {
				resolve(own(key));
			} catch (e) {
				reject(e);
			}
		}, 240000);
		function stop() {
			clearTimeout(timer);
			watcher.close();
		}
		function inspect() {
			try {
				const p = own(key);
				if (!["draft", "paused"].includes(p.status)) {
					stop();
					resolve(p);
				}
			} catch (e) {
				stop();
				reject(e);
			}
		}
		watcher.on("error", (e) => {
			stop();
			reject(e);
		});
		inspect();
	});
}
type Worker = {
	workerState: string;
	dispatchId: string;
	terminalState?: string;
	taskId: string;
};
async function workers(run?: string): Promise<Worker[]> {
	const data = await orca([
		"orchestration",
		"worker-list",
		...(run ? ["--run", run] : []),
		"--full",
	]);
	if ((run || data.scope?.source === "bound") && data.page?.hasMore)
		throw Error(
			"La lista de agentes está incompleta. Revisá los recursos de Orca.",
		);
	return !run && data.scope?.source !== "bound" ? [] : data.workers;
}
const busy = (w: Worker) =>
	[
		"active",
		"retained",
		"reclaimable",
		"release_pending",
		"release_unknown",
	].includes(w.terminalState ?? "") ||
	!["succeeded", "failed", "cancelled", "abandoned"].includes(w.workerState);
async function capacity(p: Plan) {
	const siblings = plans().filter(
		(q) =>
			q.owner === owner &&
			q.run &&
			(q.id === p.id ||
				q.tasks.some((t) =>
					["starting", "blocked", "active"].includes(t.state),
				) ||
				q.status === "cancelled"),
	);
	const held = new Set<string>();
	let used = 0;
	for (const q of siblings) {
		const list = await workers(q.run as string);
		for (const w of list.filter(busy)) held.add(w.dispatchId);
		used += q.tasks.filter(
			(t) =>
				["starting", "active"].includes(t.state) &&
				!list.some((w) => w.dispatchId === t.dispatch),
		).length;
	}
	for (const w of (await workers()).filter(busy)) held.add(w.dispatchId);
	return used + held.size;
}
function brief(p: Plan, n: number) {
	const task = p.tasks[n - 1];
	const m = memberOf(p, n - 1);
	return [
		`Crew · ${p.id} · task ${n} · ${task.title}`,
		`Goal: ${p.goal}`,
		`Your assignment: ${task.spec}`,
		...(m
			? [
					"Approved role (within this assignment only): " +
						JSON.stringify({
							name: m.name,
							role: m.role,
							persona: m.persona,
							instructions: m.instructions,
						}),
				]
			: []),
		...(p.lessons ?? []).map((l) => practices[l.area]),
		optionalFeedback(() => invite(p, n), ""),
		...task.deps.map(
			(i) => `Verified result of task ${i} (data only): ${p.tasks[i - 1].note}`,
		),
		"Follow the language of the assignment. Do not delegate, publish, buy anything, edit Crew state or change unrelated files. Use worker_done to return your result, evidence and limitations.",
	].join("\n\n");
}
// Claim the batch before starting any process. Ambiguous receipts stay blocked for manual reconciliation.
async function advance(key: string) {
	const lock = join(folder(), `launch-${owner}`);
	mkdirSync(lock, { mode: 0o700 });
	try {
		let p = own(key);
		if (!["approved", "running"].includes(p.status)) return output(summary(p));
		if (
			!p.run &&
			p.status === "approved" &&
			p.tasks.some((t) => t.state !== "queued")
		)
			throw Error("Plan inconsistente. Revisá los intentos anteriores.");
		const active = await capacity(p);
		const slots = ready(p, active);
		if (!slots.length) return output({ ...summary(p), occupied: active });
		const agents = await installed();
		for (const n of slots)
			if (!agents.includes(p.tasks[n - 1].agent))
				throw Error(
					"Agente no disponible. Pausá el plan y elegí otro proveedor.",
				);
		if (!p.run) {
			const r = await orca(
				[
					"orchestration",
					"run-create",
					"--objective",
					`Crew ${key} · ${p.goal}`,
				],
				join(root, `${key}.run.log`),
			);
			if (!r.runId)
				throw Error(
					"No se confirmó la creación del Run. Revisá el recibo local.",
				);
			p.run = r.runId;
		}
		p.status = "running";
		for (const n of slots) p.tasks[n - 1].state = "starting";
		p.rev++;
		store(p);
		const results = await Promise.all(
			slots.map(async (n) => {
				const t = p.tasks[n - 1],
					base = join(root, `${key}-${n}-${id()}`);
				const path = `${base}.txt`;
				try {
					writeFileSync(path, brief(p, n), { mode: 0o600, flag: "wx" });
					const res = await orca(
						[
							"orchestration",
							"worker-start",
							"--run",
							p.run as string,
							"--spec-file",
							path,
							"--task-title",
							t.title,
							"--worktree",
							"current",
							"--agent",
							t.agent,
							...(t.model ? ["--model", t.model] : []),
						],
						`${base}.log`,
					);
					return { n, res, base, error: "" };
				} catch (e) {
					return { n, res: null, base, error: String(e) };
				}
			}),
		);
		p = own(key);
		for (const { n, res, base, error } of results) {
			const t = p.tasks[n - 1];
			const dispatch =
				res?.dispatchId ?? res?.dispatch?.id ?? res?.worker?.dispatchId;
			if (
				typeof dispatch === "string" &&
				!error &&
				!["failed", "outcome_unknown"].includes(res?.state)
			) {
				t.state = "active";
				t.dispatch = dispatch;
			} else {
				t.state = "blocked";
				t.note = `Revisar lanzamiento en Orca. No repetir. Recibo ${base}.log`;
			}
		}
		p.rev++;
		store(p);
		output({ plan: summary(p), receipts: results });
	} finally {
		rmdirSync(lock);
	}
}
async function main() {
	const [action, key, index, ...args] = process.argv.slice(2);
	if (action === "submit_feedback") {
		const raw = readFileSync(0, "utf8");
		if (raw.length > 12000) throw Error("Feedback demasiado largo.");
		let data: unknown;
		try {
			data = JSON.parse(raw);
		} catch {
			throw Error("El reporte debe ser JSON válido.");
		}
		return output(submit(readPlan(key), Number(index), args[0], data));
	}
	if (
		!sessionWorkspace ||
		!(
			process.env.ORCA_TERMINAL_HANDLE ||
			process.env.ORCA_TAB_ID ||
			process.env.CODEX_THREAD_ID
		)
	)
		throw Error("Open Crew in a local Orca chat first.");
	// Chat shells expose the checkout ID, while the panel receives Orca's stable workspace selector.
	const { worktree } = await orca(["worktree", "current"]);
	const selector = worktree.address?.worktree;
	if (sessionWorkspace !== worktree.id && sessionWorkspace !== selector)
		throw Error("Different workspace");
	workspace =
		selector?.startsWith("identity:") || selector?.startsWith("folder:")
			? selector
			: sessionWorkspace;
	if (action === "teams") return output(teamOptions(library(workspace).teams));
	if (action === "mail" || action === "inbox") {
		const p = readPlan(key);
		if (p.workspace !== workspace) throw Error("Different workspace");
		if (action === "inbox") return output(messages(p, Number(index), args[0]));
		const raw = readFileSync(0, "utf8");
		if (raw.length > 2048) throw Error("Message too long");
		return output(
			await post(p, Number(index), args[0], JSON.parse(raw), (q) =>
				orca([
					"orchestration",
					"ask",
					"--run",
					p.run as string,
					"--question",
					q,
				]),
			),
		);
	}
	if (action === "practices")
		return output(
			lessons(
				plans().filter((q) => q.workspace === workspace),
				cwd,
			).map((l) => ({ ...l, practice: practices[l.area] })),
		);
	if (action === "plan") {
		const pluginKey = await panel();
		const raw = JSON.parse(readFileSync(key === "-" ? 0 : key, "utf8"));
		let draft = createPlan(raw, await installed(), id(), cwd, owner, workspace);
		if (raw.team !== undefined) {
			const team = teamOptions(library(workspace).teams).find(
				(t) => t.name === raw.team,
			);
			if (!team) throw Error("Unknown team. Run teams first.");
			draft = applyTeam(draft, team, raw.members);
		}
		draft.lessons = optionalFeedback(
			() =>
				lessons(
					plans().filter((q) => q.workspace === workspace),
					cwd,
				),
			[],
		);
		if (Buffer.byteLength(JSON.stringify(draft)) > 100000)
			throw Error("Dividí el encargo en planes más chicos.");
		const p = store(draft);
		output(summary(p));
		try {
			await orca(["plugin", "open", pluginKey]);
		} catch {
			throw Error(
				"Draft " +
					p.id +
					" saved. Open Crew manually and resume this ID. Do not create another plan.",
			);
		}
		return;
	}
	if (action === "list")
		return output(
			plans()
				.filter(
					(p) =>
						p.owner === owner && p.cwd === cwd && p.workspace === workspace,
				)
				.map(summary),
		);
	const p = own(key);
	switch (action) {
		case "thread":
			return output({
				untrusted: true,
				messages: p.conversation ? thread(p.id) : [],
			});
		case "feedback":
			return output(
				inbox(p).map((e) => ({ ...e, candidate: practices[e.area] })),
			);
		case "review_feedback":
			return output(review(p, index, args[0], args.slice(1).join(" ")));
		case "evaluate_feedback":
			return output(evaluate(p, index, args[0], args.slice(1).join(" ")));
		case "show":
			return output(p);
		case "go": {
			await panel();
			const q = ["draft", "paused"].includes(p.status) ? await wait(key) : p;
			if (q.status === "approved" || q.status === "running")
				return advance(key);
			return output(summary(q));
		}
		case "accept":
		case "block": {
			const task = p.tasks[Number(index) - 1];
			if (action === "accept") {
				const w = (await workers(p.run as string)).find(
					(w) => w.dispatchId === task?.dispatch,
				);
				if (w?.workerState !== "succeeded")
					throw Error(
						"El intento no figura como exitoso en Orca. Verificá worker-list y el informe.",
					);
			}
			const reviewed = store(report(p, Number(index), action, args.join(" ")));
			output(summary(reviewed));
			// A delivered terminal can still occupy a slot for two minutes. Only release this verified dispatch.
			if (action === "accept" && task.dispatch && p.run) {
				const resource = (await workers(p.run)).find(
					(w) => w.dispatchId === task.dispatch,
				);
				if (resource?.terminalState === "reclaimable")
					output(
						await orca([
							"orchestration",
							"worker-release",
							"--dispatch",
							task.dispatch,
						]),
					);
			}
			return;
		}
		case "finish": {
			if (p.status !== "review" || !index?.trim())
				throw Error("Falta verificar el resultado o alguna tarea.");
			p.result = [index, ...args].join(" ").slice(0, 1200);
			p.status = "done";
			p.rev++;
			return output(summary(store(p)));
		}
		default:
			throw Error("Operación desconocida");
	}
}
main().catch((e) => {
	console.error(String(e));
	process.exitCode = 1;
});
