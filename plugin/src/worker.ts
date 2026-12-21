import { type FSWatcher, watch } from "node:fs";
import type { OrcaWorkerApi } from "orca/worker";
import { edit, type Plan } from "./core.ts";
import { configure } from "./setup.ts";
import { folder, plans, readPlan, store } from "./store.ts";

let watcher: FSWatcher | undefined;
// Keep receipts, feedback and final answers in the original chat. Limit panel messages to 256 KiB.
export function visible(history: Plan[], workspace: string) {
	let bytes = 0;
	return history
		.filter((p) => workspace && p.workspace === workspace)
		.slice(0, 20)
		.map((p) => ({
			...p,
			owner: "",
			workspace: "",
			run: undefined,
			lessons: undefined,
			result: undefined,
			tasks: p.tasks.map((t) => ({
				...t,
				spec:
					t.state === "queued" &&
					(p.status === "draft" || p.status === "paused")
						? t.spec
						: "",
				dispatch: undefined,
				note: t.state === "blocked" ? t.note : undefined,
			})),
		}))
		.filter((p) => {
			const size = Buffer.byteLength(JSON.stringify(p));
			if (bytes + size > 235000) return false;
			bytes += size;
			return true;
		});
}
export default function activate(orca: OrcaWorkerApi) {
	let currentWorkspace: string | undefined;
	const context = async () => {
		const ctx = await orca.host.call("workspace.readContext");
		currentWorkspace = ctx?.workspaceId;
		return ctx;
	};
	const list = async () => {
		const ctx = await context();
		return {
			plans: ctx?.workspaceId
				? JSON.parse(JSON.stringify(visible(plans(), ctx.workspaceId)))
				: [],
			workspace: ctx?.displayName ?? "",
		};
	};
	orca.panels.handle("crew.setup", (r) => configure(r ?? undefined));
	orca.panels.handle("crew.list", list);
	orca.panels.handle("crew.change", async (a) => {
		try {
			const ctx = await context();
			const p = readPlan(a.id);
			if (!ctx?.workspaceId || p.workspace !== ctx.workspaceId)
				throw Error("Workspace changed. Refresh Crew.");
			store(edit(p, a));
			return list();
		} catch (e) {
			return { ...(await list()), error: String(e) };
		}
	});
	// Broadcast invalidations only. Each panel reloads from the focused workspace.
	const invalidate = (reset = false) =>
		orca.panels.post("crew.updated", { reset });
	orca.events.on("workspace.changed", ({ context }) => {
		if (context?.workspaceId === currentWorkspace) return;
		currentWorkspace = context?.workspaceId;
		invalidate(true);
	});
	watcher = watch(folder(), { persistent: false }, (_, f) => {
		if (f?.endsWith(".json")) invalidate();
	});
	watcher.on("error", () => invalidate());
}
export function deactivate() {
	watcher?.close();
}
