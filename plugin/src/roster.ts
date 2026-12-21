import { nameOf, type Plan, type Task } from "./core.ts";
import { memberOf } from "./teams.ts";

export type Mood = "idle" | "working" | "starting" | "blocked" | "unknown";
export type Person = {
	id: string;
	name: string;
	agent: string;
	style: number;
	mood: Mood;
	task?: Task;
	index?: number;
};
export const status: Record<Mood, string> = {
	idle: "IDLE",
	working: "TRABAJANDO",
	starting: "INICIANDO",
	blocked: "BLOQUEADO",
	unknown: "SIN DATOS",
};
const styles = ["codex", "claude", "grok", "cursor", "omp", "antigravity"];
export const pageSize = 6;

export function moodOf(plan: Plan, t?: Task): Mood {
	if (!t) return "idle";
	if (t.state === "blocked") return "blocked";
	if (t.state === "active" || t.state === "starting") {
		// Cancellation stops new batches, but it gives no information about existing workers.
		if (plan.status === "cancelled") return "unknown";
		return t.state === "starting" ? "starting" : "working";
	}
	return "idle";
}

// A provider has one regular seat. Extra tasks using it have separate characters
// so two simultaneous dispatches never share an activity indicator.
export function roster(p?: Plan): Person[] {
	if (!p) return [];
	if (p.assignment) {
		const copies = new Map<string, number>();
		return p.tasks.map((task, index) => {
			const m = memberOf(p, index);
			if (!m) throw Error("Missing profile");
			const copy = copies.get(m.name) ?? 0;
			copies.set(m.name, copy + 1);
			return {
				id: `task-${index}`,
				name: m.name + (copy ? ` ${copy + 1}` : ""),
				style: m.style,
				agent: task.agent,
				task,
				index,
				mood: moodOf(p, task),
			};
		});
	}
	const ids = [...new Set([...p.agents, ...p.tasks.map((t) => t.agent)])];
	const group = (agent: string, copy: number, index?: number): Person => {
		const task = index === undefined ? undefined : p.tasks[index];
		const base = styles.indexOf(agent);
		return {
			id: `${agent}-${copy}`,
			agent,
			name: nameOf(agent) + (copy ? ` ${copy + 1}` : ""),
			style: (base < 0 ? ids.indexOf(agent) : base) + copy * 6,
			mood: moodOf(p, task),
			task,
			index,
		};
	};
	const more: Person[] = [];
	const seats = ids.map((agent) => {
		const assignments = p.tasks.flatMap((t, i) =>
			t.agent === agent ? [i] : [],
		);
		for (const [i, index] of assignments.slice(1).entries())
			more.push(group(agent, i + 1, index));
		return group(agent, 0, assignments[0]);
	});
	// Keep assigned characters together and in task order across activity changes.
	return [...seats, ...more].sort(
		(a, b) => (a.index ?? p.tasks.length) - (b.index ?? p.tasks.length),
	);
}
export function seatPosition(i: number) {
	return { x: 49 + (i % 2) * 86, y: 72 + Math.floor(i / 2) * 58 };
}
