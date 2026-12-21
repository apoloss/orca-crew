#!/usr/bin/env bun
// Offline stand-in used only from integration.ts, with a temporary HOME.
import {
	appendFileSync,
	existsSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";

const file = join(process.env.HOME as string, "fake-workers.json");
const workers = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const [group, cmd, ...args] = process.argv.slice(2);
const arg = (name: string) => args[args.indexOf(name) + 1];
function respond(result: unknown) {
	console.log(JSON.stringify({ ok: true, result }));
}
switch (`${group} ${cmd}`) {
	case "worktree current":
		respond({
			worktree: { id: "fixture", address: { worktree: "identity:sample" } },
		});
		break;
	case "agent installed":
		respond({ agents: [{ id: "codex" }, { id: "claude" }] });
		break;
	case "plugin list":
		respond({
			plugins: [
				{ pluginKey: "local.crew", version: "0.3.0", status: "running" },
				{ pluginKey: "apoloss.crew", version: "0.5.0", status: "idle" },
			],
		});
		break;
	case "plugin open":
		if (args[0] !== "apoloss.crew") throw Error("Unexpected plugin");
		respond({});
		break;
	case "orchestration ask":
		appendFileSync(`${file}.questions`, `${arg("--question")}\n`);
		if (arg("--question").endsWith("Unknown delivery"))
			throw Error("uncertain");
		respond({ id: "msg_fixture" });
		break;
	case "orchestration run-create":
		respond({ runId: "run_fixture" });
		break;
	case "orchestration worker-start": {
		const dispatchId = `ctx_${arg("--task-title")}`;
		const entry = {
			agent: arg("--agent"),
			model: args.includes("--model") ? arg("--model") : "",
			spec: readFileSync(arg("--spec-file"), "utf8"),
			dispatchId,
		};
		appendFileSync(`${file}.log`, `${JSON.stringify(entry)}\n`);
		respond({ state: "ready", dispatchId });
		break;
	}
	case "orchestration worker-list":
		respond({ workers, page: { hasMore: false } });
		break;
	case "orchestration worker-release": {
		const w = workers.find(
			(w: { dispatchId: string }) => w.dispatchId === arg("--dispatch"),
		);
		w.terminalState = "released";
		writeFileSync(file, JSON.stringify(workers));
		respond({ state: "released" });
		break;
	}
	default:
		throw Error(`unexpected ${group} ${cmd}`);
}
