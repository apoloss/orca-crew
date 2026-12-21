import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createPlan,
	edit,
	type Plan,
	ready,
	report,
} from "../plugin/src/core.ts";
import { plans, readPlan, store } from "../plugin/src/store.ts";

import { lessons, normalizeReport } from "../team/scripts/feedback.ts";

const sample = {
	kind: "bug",
	area: "evidence",
	summary: "  Falta fuente  ",
	details:
		"/Users/alguien 192.168.1.1 sk_live_1234567890 test@example.org +1 111 222 3333",
};
assert.equal(normalizeReport(sample).summary, "Falta fuente");
assert.equal(
	normalizeReport(sample).details,
	"[privado] [privado] [privado] [privado] [privado]",
);
for (const bad of [
	{ kind: "xxx" },
	{ area: "__proto__" },
	{ summary: "a".repeat(301) },
	{ summary: "  " },
	{ details: "a".repeat(2001) },
])
	assert.throws(() => normalizeReport({ ...sample, ...bad }));
const t = { title: "Datos", agent: "codex", spec: "Verificar con evidencia" };
const make = (tasks: unknown[]) =>
	createPlan(
		{ goal: "Entrega", tasks },
		["codex", "claude"],
		"1111111111111111",
		"/local",
		"me",
		"fixture",
	);
const draft = make([t, t, t, t, { ...t, deps: [1, 2] }]);
assert.deepEqual(lessons([draft], "/another"), []);
assert.deepEqual(ready(draft), []);
assert.throws(() => make([{ ...t, deps: [1] }]));
assert.throws(() => make([{ ...t, agent: "other" }]));
assert.throws(() => make([{ ...t, model: "--x" }]));
const a = edit(draft, { id: draft.id, rev: 0, op: "approve" });
assert.throws(() => edit(a, { id: draft.id, rev: 0, op: "cancel" }));
assert.deepEqual(ready(a), [1, 2, 3]);
assert.deepEqual(ready(a, 2), [1]);
assert.deepEqual(ready(edit(a, { id: a.id, rev: 1, op: "pause" })), []);
assert.deepEqual(ready(edit(a, { id: a.id, rev: 1, op: "cancel" })), []);
const running: Plan = { ...a, status: "running" };
running.tasks[0].state = "active";
running.tasks[1].state = "active";
const r = report(running, 1, "accept", "evidencia");
assert.deepEqual(ready(r), [3, 4]);
assert.deepEqual(ready(report(r, 2, "block", "falta")), [3, 4]);
assert.deepEqual(ready(report(r, 2, "accept", "evidencia")), [3, 4, 5]);
assert.throws(() => report(r, 1, "accept", "segunda"));
const dir = mkdtempSync(join(tmpdir(), "crew-test-"));
try {
	store(draft, dir);
	store(a, dir);
	assert.throws(() => store(a, dir));
	assert.deepEqual(readPlan(a.id, dir), a);
	assert.equal(plans(dir).length, 1);
	assert.throws(() => readPlan("../secret", dir));
} finally {
	rmSync(dir, { recursive: true, force: true });
}
console.log(
	"Crew · dependencias, cupos, decisiones, aislamiento y concurrencia verificados",
);
