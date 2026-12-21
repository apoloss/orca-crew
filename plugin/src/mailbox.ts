import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Message } from "./messages.ts";
import { folder, root } from "./store.ts";

// Each sender owns six immutable slots. Reading the thread never consumes a worker's inbox.
export function mailbox(id: string) {
	if (!/^[a-f0-9]{16}$/.test(id)) throw Error("Invalid channel");
	return folder(join(root, `room-${id}`));
}
export function thread(id: string): Message[] {
	const dir = mailbox(id);
	return readdirSync(dir)
		.filter((f) => /^\d{1,2}-[1-6]\.msg$/.test(f))
		.map((f) => {
			const entry: Message = JSON.parse(readFileSync(join(dir, f), "utf8"));
			if (entry.kind === "decision")
				entry.asked = existsSync(join(dir, `${f}.asked`));
			return entry;
		})
		.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
