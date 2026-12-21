import type { Action, Plan } from "./core.ts";
import type { Message } from "./messages.ts";
import type { Request, Setup } from "./setup.ts";
import type { Library, LibraryEdit } from "./teams.ts";
export type Snapshot = { plans: Plan[]; error?: string; workspace?: string };
declare module "orca" {
	interface PluginRequests {
		"crew.teams": { input: LibraryEdit | null; output: Library };
		"crew.thread": { input: { id: string }; output: Message[] };
		"crew.list": { output: Snapshot };
		"crew.change": { input: Action; output: Snapshot };
		"crew.setup": { input: Request | null; output: Setup };
	}
	interface PluginPanelEvents {
		"crew.updated": { reset: boolean; room?: string };
	}
}
