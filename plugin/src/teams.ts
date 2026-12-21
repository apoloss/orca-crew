import type { Plan } from "./core.ts";

export type Member = {
	name: string;
	role: string;
	persona: string;
	instructions: string;
	agent: string;
	model: string;
	style: number;
};
export type Team = { name: string; members: Member[] };
export type Library = { scope: string; rev: number; teams: Team[] };
export type LibraryEdit = { scope: string; rev: number } & (
	| { op: "save"; previous: string | null; team: Team }
	| { op: "delete"; name: string }
);
export type Assignment = {
	team: Team;
	slots: { member: number; agent: string; model: string }[];
};
export const templates = {
	Engineering: ["Architect", "Backend", "Frontend", "QA"],
	Product: ["Product Manager", "Researcher", "Designer"],
	Marketing: ["Copywriter", "Creative Director", "Analyst"],
	Startup: ["CEO", "CTO", "CMO", "CFO"],
	Research: ["Researcher", "Critic", "Verifier"],
};
export function starter(name: keyof typeof templates): Team {
	return {
		name,
		members: templates[name].map((role, i) => ({
			name: ["Ari", "Rio", "Sam", "Kai"][i],
			role,
			persona: "",
			instructions: "",
			agent: "",
			model: "",
			style: i,
		})),
	};
}
// The built-in choice never occupies a saved slot or shadows an existing team.
export function defaultTeam(saved: Team[]): Team {
	const names = new Set(saved.map((team) => team.name.toLowerCase()));
	let name = "Crew";
	for (let i = 2; names.has(name.toLowerCase()); i++) name = `Crew ${i}`;
	return {
		name,
		members: ["Researcher", "Builder", "Reviewer"].map((role, style) => ({
			name: ["Ari", "Rio", "Sam"][style],
			role,
			style,
			agent: "",
			model: "",
			persona: "",
			instructions: "",
		})),
	};
}
export function teamOptions(saved: Team[]) {
	return [...saved, defaultTeam(saved)];
}
function field(value: unknown, max: number, required = false) {
	if (
		typeof value !== "string" ||
		value.length > max ||
		/[\p{Cc}]/u.test(value.replaceAll("\n", "")) ||
		(required && !value.trim())
	)
		throw Error("Check team fields / Revisá los campos");
	return value.trim();
}
export function parseTeam(data: Team): Team {
	const name = field(data.name, 42, true);
	if (
		!Array.isArray(data.members) ||
		!data.members.length ||
		data.members.length > 12
	)
		throw Error("1–12 members / integrantes");
	const names = new Set<string>();
	const members = data.members.map((m) => {
		const name = field(m.name, 24, true),
			role = field(m.role, 48, true);
		const agent = field(m.agent, 40),
			model = field(m.model, 128);
		if (
			!/^(?:[a-z0-9][a-z0-9_-]*)?$/i.test(agent) ||
			model.startsWith("-") ||
			/\s/.test(model) ||
			(!agent && model)
		)
			throw Error("Check provider and model / Revisá proveedor y modelo");
		if (
			!Number.isInteger(m.style) ||
			m.style < 0 ||
			m.style > 5 ||
			/[\n]/.test(name + role)
		)
			throw Error("Invalid profile / Perfil inválido");
		if (names.has(name.toLowerCase()))
			throw Error("Duplicate name / Nombre repetido");
		names.add(name.toLowerCase());
		return {
			name,
			role,
			agent,
			model,
			persona: field(m.persona, 100),
			instructions: field(m.instructions, 400),
			style: m.style,
		};
	});
	return { name, members };
}
export function changeLibrary(lib: Library, change: LibraryEdit): Library {
	if (change.scope !== lib.scope || change.rev !== lib.rev)
		throw Error("Reload teams / Volvé a abrir Equipos");
	const previous = change.op === "save" ? change.previous : change.name;
	const at = lib.teams.findIndex((team) => team.name === previous);
	if (previous !== null && at < 0)
		throw Error("Unknown team / Equipo inexistente");
	const teams = lib.teams.slice();
	if (change.op === "delete" && at >= 0) teams.splice(at, 1);
	else if (change.op === "save") {
		const team = parseTeam(change.team);
		if (
			teams.some(
				(entry, i) =>
					i !== at && entry.name.toLowerCase() === team.name.toLowerCase(),
			)
		)
			throw Error("Team already exists / El equipo ya existe");
		if (at < 0) teams.push(team);
		else teams[at] = team;
	} else throw Error("Unknown team action");
	if (
		teams.length > 20 ||
		new TextEncoder().encode(JSON.stringify(teams)).length > 190000
	)
		throw Error("Team library full / Biblioteca llena");
	return { ...lib, teams, rev: lib.rev + 1 };
}
export function memberOf(p: Plan, index: number) {
	const a = p.assignment;
	return a?.team.members[a.slots[index]?.member];
}
// Keep the original selections so switching a preset or removing it is reversible.
export function applyTeam(
	plan: Plan,
	team: Team | null,
	members?: number[],
): Plan {
	if (plan.status !== "draft") throw Error("Team locked / Equipo confirmado");
	const p = structuredClone(plan);
	const slots = p.tasks.map((task, i) => {
		const original = p.assignment?.slots[i] ?? task;
		task.agent = original.agent;
		task.model = original.model;
		return { agent: task.agent, model: task.model, member: 0 };
	});
	delete p.assignment;
	if (!team) return p;
	const parsed = parseTeam(team);
	if (
		members !== undefined &&
		(!Array.isArray(members) || members.length !== slots.length)
	)
		throw Error("Missing assignments");
	p.assignment = { team: parsed, slots };
	for (let i = 0; i < slots.length; i++)
		assignRole(p, i, members ? members[i] : i % parsed.members.length);
	return p;
}
export function assignRole(p: Plan, index: number, member: number) {
	const assignment = p.assignment;
	const m = assignment?.team.members[member],
		slot = assignment?.slots[index];
	if (
		!m ||
		!slot ||
		!Number.isInteger(member) ||
		!Number.isInteger(index) ||
		p.status !== "draft"
	)
		throw Error("Invalid assignment / Asignación inválida");
	if (m.agent && !p.agents.includes(m.agent))
		throw Error(`Unavailable provider / Proveedor no disponible · ${m.agent}`);
	slot.member = member;
	p.tasks[index].agent = m.agent || slot.agent;
	p.tasks[index].model = m.agent ? m.model : slot.model;
}
