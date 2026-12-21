import { type Assignment, applyTeam, assignRole, type Team } from "./teams.ts";
export type Task = {
	title: string;
	spec: string;
	deps: number[];
	agent: string;
	model: string;
	state: "queued" | "starting" | "active" | "accepted" | "blocked";
	dispatch?: string;
	note?: string;
};
export type Practice =
	| "handoff"
	| "dependencies"
	| "evidence"
	| "ownership"
	| "communication";
export type Plan = {
	assignment?: Assignment;
	conversation?: boolean;
	lessons?: Array<{
		area: Practice;
		plan: string;
		report: string;
		trial: boolean;
	}>;
	id: string;
	rev: number;
	goal: string;
	cwd: string;
	created: number;
	agents: string[];
	tasks: Task[];
	status:
		| "draft"
		| "approved"
		| "running"
		| "paused"
		| "cancelled"
		| "review"
		| "done";
	limit: number;
	run?: string;
	result?: string;
	owner: string;
	workspace: string;
};
export type Intent =
	| { op: "team"; team: Team | null }
	| { op: "role"; index: number; member: number }
	| { op: "conversation"; enabled: boolean }
	| { op: "approve" | "pause" | "resume" | "cancel" }
	| { op: "assign"; index: number; agent: string; model?: string }
	| { op: "limit"; limit: number };
export type Action = { id: string; rev: number } & Intent;
export const nameOf = (s: string) =>
	(
		({
			codex: "Codex",
			claude: "Claude",
			grok: "Grok",
			omp: "OMP",
			cursor: "Cursor",
			antigravity: "Antigravity",
		}) as Record<string, string>
	)[s] ?? s;
function text(v: unknown, n: number) {
	if (typeof v !== "string" || !v.trim() || v.length > n || v.includes("\0"))
		throw Error("Texto inválido o demasiado largo");
	return v.trim();
}
function choice(agent: unknown, model: unknown, agents: string[]) {
	if (typeof agent !== "string" || !agents.includes(agent))
		throw Error("El agente no está disponible en Orca");
	if (
		typeof model !== "string" ||
		model.length > 128 ||
		model.startsWith("-") ||
		/[\s\p{Cc}]/u.test(model)
	)
		throw Error("Revisá el identificador del modelo");
	return { agent, model };
}
export function createPlan(
	raw: unknown,
	agents: string[],
	id: string,
	cwd: string,
	owner: string,
	workspace: string,
): Plan {
	const data = raw as { goal: unknown; tasks: Partial<Task>[] };
	if (
		!data ||
		!Array.isArray(data.tasks) ||
		data.tasks.length < 1 ||
		data.tasks.length > 20
	)
		throw Error("Se admiten de 1 a 20 tareas");
	const tasks = data.tasks.map((t, i): Task => {
		const deps = t.deps ?? [];
		if (
			!Array.isArray(deps) ||
			deps.some((n) => !Number.isInteger(n) || n < 1 || n > i) ||
			new Set(deps).size !== deps.length
		)
			throw Error("Las dependencias son números de tareas anteriores, desde 1");
		return {
			title: text(t.title, 90),
			spec: text(t.spec, 5000),
			deps,
			...choice(t.agent, t.model ?? "", agents),
			state: "queued",
		};
	});
	return {
		id,
		rev: 0,
		goal: text(data.goal, 350),
		cwd,
		created: Date.now(),
		workspace,
		owner,
		agents,
		tasks,
		status: "draft",
		limit: Math.min(3, tasks.length),
	};
}
export function edit(plan: Plan, a: Action): Plan {
	if (a.id !== plan.id || a.rev !== plan.rev)
		throw Error("El plan cambió. Actualizalo y volvé a intentar.");
	const p = structuredClone(plan);
	const editable = p.status === "draft" || p.status === "paused";
	switch (a.op) {
		case "team":
			return { ...applyTeam(p, a.team), rev: p.rev + 1 };
		case "role":
			assignRole(p, a.index - 1, a.member);
			break;
		case "conversation":
			if (p.status !== "draft" || typeof a.enabled !== "boolean")
				throw Error("Locked / Confirmado");
			p.conversation = a.enabled;
			break;
		case "assign": {
			const t = p.tasks[(a.index ?? 0) - 1];
			if (!editable || !t || t.state !== "queued")
				throw Error("Esta tarea ya está asignada");
			Object.assign(t, choice(a.agent, a.model ?? "", p.agents));
			break;
		}
		case "limit":
			if (!editable || ![1, 2, 3].includes(a.limit ?? 0))
				throw Error("Elegí de uno a tres agentes");
			p.limit = a.limit as number;
			break;
		case "approve":
			if (p.status !== "draft") throw Error("Ya se tomó una decisión");
			p.status = "approved";
			break;
		case "pause":
			if (!["running", "approved"].includes(p.status))
				throw Error("El plan no está en marcha");
			p.status = "paused";
			break;
		case "resume":
			if (p.status !== "paused") throw Error("El plan no está pausado");
			p.status = p.run ? "running" : "approved";
			break;
		case "cancel":
			if (["cancelled", "done"].includes(p.status)) throw Error("Plan cerrado");
			p.status = "cancelled";
			break;
		default:
			throw Error("Acción desconocida");
	}
	p.rev++;
	return p;
}
// Workers may finish in any order. Only a coordinator-verified result unlocks successors.
export function ready(p: Plan, occupied = 0): number[] {
	if (!["running", "approved"].includes(p.status)) return [];
	const busy = p.tasks.filter((t) =>
		["starting", "active"].includes(t.state),
	).length;
	const slots = Math.max(0, Math.min(p.limit - busy, 3 - occupied));
	return p.tasks
		.flatMap((t, i) =>
			t.state === "queued" &&
			t.deps.every((n) => p.tasks[n - 1].state === "accepted")
				? [i + 1]
				: [],
		)
		.slice(0, slots);
}
export function report(
	p: Plan,
	index: number,
	op: "accept" | "block",
	note: string,
): Plan {
	const next = structuredClone(p),
		t = next.tasks[index - 1];
	if (
		!t ||
		!["active", "starting", "blocked"].includes(t.state) ||
		!["running", "paused"].includes(p.status)
	)
		throw Error("La tarea no está en revisión");
	t.note = text(note, 1200);
	t.state = op === "accept" ? "accepted" : "blocked";
	if (next.tasks.every((t) => t.state === "accepted")) next.status = "review";
	next.rev++;
	return next;
}
