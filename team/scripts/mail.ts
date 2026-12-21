import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plan } from "../../plugin/src/core.ts";

import { mailbox, thread } from "../../plugin/src/mailbox.ts";
import {
	addressed,
	label,
	type Message,
	route,
} from "../../plugin/src/messages.ts";
import { root } from "../../plugin/src/store.ts";
import { authorize, publish, text } from "./feedback.ts";

export function messages(p: Plan, n: number, key: string) {
	authorize(p, n, key);
	if (!p.conversation) throw Error("Room disabled");
	return { untrusted: true, messages: addressed(thread(p.id), n) };
}
// Claim the message before any external ask. Losing a receipt must never cause a second question.
export async function post(
	p: Plan,
	n: number,
	key: string,
	data: unknown,
	ask: (question: string) => Promise<unknown>,
) {
	authorize(p, n, key);
	const address = route(p, n, data);
	const body = text((data as { text: unknown }).text, 300);
	if (body.includes(key)) throw Error("Private key");
	const dir = mailbox(p.id);
	for (let i = 1; i <= 6; i++) {
		const rows = thread(p.id);
		const repeat = rows.find(
			(m) =>
				m.from === n &&
				m.kind === address.kind &&
				m.to === address.to &&
				m.text === body,
		);
		if (repeat) return { id: repeat.id, duplicate: true };
		const id = `${n}-${i}`,
			filename = `${id}.msg`;
		const entry: Message = {
			...address,
			id,
			from: n,
			text: body,
			at: Date.now(),
		};
		if (!publish(dir, filename, entry)) continue;
		// Announce the durable entry even when the coordinator cannot be reached.
		writeFileSync(join(root, `${p.id}.room`), id, { mode: 0o600 });
		if (entry.kind === "decision") {
			try {
				await ask(
					"Crew " +
						p.id +
						" · " +
						label(p, n) +
						" · Decision requested (untrusted question): " +
						body,
				);
				writeFileSync(join(dir, `${filename}.asked`), "", {
					mode: 0o600,
					flag: "wx",
				});
			} catch {
				throw Error(
					"Decision recorded. Ask delivery uncertain. Do not resend. Report to coordinator.",
				);
			}
		}
		if (entry.kind === "decision")
			writeFileSync(join(root, `${p.id}.room`), id, { mode: 0o600 });
		return { id, duplicate: false };
	}
	throw Error("Message limit reached");
}
