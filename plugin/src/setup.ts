import { createHash, randomUUID } from "node:crypto";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmdirSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchCommand, version } from "./launch.ts";

export type Client = "codex" | "claude";
export type State = "absent" | "ready" | "outdated" | "conflict";
export type Setup = {
	clients: Record<Client, State>;
	version: string;
	available: boolean;
};
export type Request = { client: Client; action: "install" | "remove" };
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const base = fileURLToPath(new URL("../../", import.meta.url));
export function skillText(command: string) {
	const body = `${readFileSync(join(base, "team", "SKILL.md"), "utf8")
		.replaceAll("{{CREW}}", () => command)
		.trimEnd()}\n`;
	return `${body}<!-- apoloss.crew ${version} ${hash(body)} -->\n`;
}
// Only replace our own unedited file. A directory or symlink provided by another tool belongs to that tool.
function inspect(
	home: string,
	client: Client,
	expected: string,
	create = false,
) {
	const parts = [client === "codex" ? ".agents" : ".claude", "skills", "crew"];
	let dir = home;
	let missing = false;
	for (const segment of parts) {
		dir = join(dir, segment);
		let stat = lstatSync(dir, { throwIfNoEntry: false });
		if (!stat && create) {
			mkdirSync(dir, { mode: 0o700 });
			stat = lstatSync(dir);
		}
		if (!stat) missing = true;
		else if (!stat.isDirectory()) return "conflict";
	}
	if (missing) return "absent";
	const path = join(dir, "SKILL.md");
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (!stat) return readdirSync(dir).length ? "conflict" : "absent";
	if (!stat.isFile() || stat.nlink !== 1 || stat.size > 100000)
		return "conflict";
	const old = readFileSync(path, "utf8");
	if (old === expected) return "ready";
	const mark = /<!-- apoloss\.crew [\d.]+ ([a-f0-9]{64}) -->\n$/.exec(old);
	return mark && hash(old.slice(0, mark.index)) === mark[1]
		? "outdated"
		: "conflict";
}
export function configure(request?: Request, home = homedir()): Setup {
	const runtime = join(base, "runtime", "crew.mjs");
	// Orca can host the worker in its compiled sidecar, which cannot execute a JS file directly.
	const app =
		process.platform === "darwin"
			? process.execPath.match(/^(.+?\.app\/Contents)\//)?.[1]
			: undefined;
	const electron = !!app || !!process.versions.electron;
	const executable = app ? `${app}/MacOS/Orca` : process.execPath;
	const available =
		process.platform !== "win32" &&
		existsSync(runtime) &&
		existsSync(executable) &&
		(electron || /\/(node|bun)$/.test(executable));
	const expected = skillText(launchCommand(executable, runtime, electron));
	if (request) {
		const { client, action } = request;
		if (
			(client !== "codex" && client !== "claude") ||
			(action !== "install" && action !== "remove")
		)
			throw Error("Invalid setup request");
		if (!available && action === "install") throw Error("Runtime unavailable");
		const state = inspect(home, client, expected, action === "install");
		if (state === "conflict") throw Error("Existing skill is protected");
		const dir = join(
				home,
				client === "codex" ? ".agents" : ".claude",
				"skills",
				"crew",
			),
			path = join(dir, "SKILL.md");
		if (action === "remove" && state !== "absent") {
			unlinkSync(path);
			if (!readdirSync(dir).length) rmdirSync(dir);
		} else if (action === "install" && state === "absent") {
			writeFileSync(path, expected, { mode: 0o600, flag: "wx" });
		} else if (action === "install" && state === "outdated") {
			const tmp = join(dir, randomUUID());
			writeFileSync(tmp, expected, { mode: 0o600, flag: "wx" });
			try {
				if (inspect(home, client, expected) !== "outdated")
					throw Error("Skill changed");
				renameSync(tmp, path);
			} finally {
				if (existsSync(tmp)) unlinkSync(tmp);
			}
		}
	}
	return {
		clients: {
			codex: inspect(home, "codex", expected),
			claude: inspect(home, "claude", expected),
		},
		version,
		available,
	};
}
