import { createHash, randomUUID } from "node:crypto";
import {
	existsSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { folder, root } from "./store.ts";
import {
	changeLibrary,
	type Library,
	type LibraryEdit,
	parseTeam,
} from "./teams.ts";

export function library(
	workspace: string,
	edit?: LibraryEdit,
	dir = root,
): Library {
	if (!workspace) throw Error("Choose a workspace / Elegí un proyecto");
	const scope = createHash("sha256").update(workspace).digest("hex");
	const path = join(folder(dir), `teams-${scope}.json`);
	const load = () => {
		if (!existsSync(path)) return { scope, rev: 0, teams: [] };
		const data: Library = JSON.parse(readFileSync(path, "utf8"));
		if (data.scope !== scope || !Number.isInteger(data.rev))
			throw Error("Invalid library");
		return { ...data, teams: data.teams.map(parseTeam) };
	};
	if (!edit) return load();
	const lock = `${path}.lock`,
		tmp = `${path}.${randomUUID()}`;
	writeFileSync(lock, "", { flag: "wx", mode: 0o600 });
	try {
		const changed = changeLibrary(load(), edit);
		writeFileSync(tmp, JSON.stringify(changed), { flag: "wx", mode: 0o600 });
		renameSync(tmp, path);
		return changed;
	} finally {
		unlinkSync(lock);
	}
}
