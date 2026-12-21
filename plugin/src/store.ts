import { randomUUID } from "node:crypto";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Plan } from "./core.ts";

export const root = join(homedir(), ".local", "state", "orca-crew", "v1");
export function folder(dir = root) {
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	return dir;
}
export function file(id: string, dir = root) {
	if (!/^[a-f0-9]{16}$/.test(id)) throw Error("Identificador de Crew inválido");
	return join(folder(dir), `${id}.json`);
}
export function readPlan(id: string, dir = root): Plan {
	const p = JSON.parse(readFileSync(file(id, dir), "utf8"));
	if (p.id !== id || !Array.isArray(p.tasks) || !Array.isArray(p.agents))
		throw Error("Plan inválido");
	return p;
}
export function plans(dir = root) {
	return readdirSync(folder(dir))
		.filter((f) => /^[a-f0-9]{16}\.json$/.test(f))
		.map((f) => {
			try {
				return readPlan(f.slice(0, 16), dir);
			} catch {
				return null;
			}
		})
		.filter((p): p is Plan => p !== null)
		.sort((a, b) => b.created - a.created);
}
// The panel and coordinator use separate Node processes. Claim a revision before replacing the file.
export function store(p: Plan, dir = root) {
	const path = file(p.id, dir),
		lock = `${path}.lock`,
		tmp = `${path}.${randomUUID()}`;
	try {
		writeFileSync(lock, "", { flag: "wx", mode: 0o600 });
	} catch {
		throw Error("Crew está guardando otro cambio. Actualizá el plan.");
	}
	try {
		if (p.rev === 0) {
			writeFileSync(path, JSON.stringify(p), { flag: "wx", mode: 0o600 });
			return p;
		}
		if (readPlan(p.id, dir).rev !== p.rev - 1)
			throw Error("La versión cambió. Volvé a leer el plan.");
		writeFileSync(tmp, JSON.stringify(p), { flag: "wx", mode: 0o600 });
		renameSync(tmp, path);
		return p;
	} finally {
		unlinkSync(lock);
	}
}
