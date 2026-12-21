import type { Plan } from "./core.ts";
import { memberOf } from "./teams.ts";
export type Message = { id: string; from: number; text: string; at: number } & (
	| { kind: "help" | "answer"; to: number }
	| { kind: "idea" | "challenge"; to: "room" }
	| { kind: "decision"; to: "coordinator"; asked: boolean }
);
export function label(p: Plan, n: number) {
	return `#${n} ${memberOf(p, n - 1)?.name ?? p.tasks[n - 1]?.agent ?? "?"}`;
}
export function route(p: Plan, from: number, raw: unknown) {
	if (
		!p.conversation ||
		p.status !== "running" ||
		!Number.isInteger(from) ||
		!["starting", "active"].includes(p.tasks[from - 1]?.state)
	)
		throw Error("This channel is closed");
	if (!raw || typeof raw !== "object") throw Error("Expected a message");
	const { kind, to } = raw as Record<string, unknown>;
	if (kind === "decision" && to === "coordinator")
		return { kind, to, asked: false } as const;
	if ((kind === "idea" || kind === "challenge") && to === "room")
		return { kind, to } as const;
	if (
		(kind === "help" || kind === "answer") &&
		typeof to === "number" &&
		Number.isInteger(to) &&
		from !== to &&
		["queued", "starting", "active"].includes(p.tasks[to - 1]?.state)
	)
		return { kind, to } as const;
	throw Error(
		"Use a different, unfinished task for help or answers, room for discussion, coordinator for decisions",
	);
}
export function addressed(messages: Message[], n: number) {
	return messages.filter((m) => m.to === "room" || m.to === n || m.from === n);
}
