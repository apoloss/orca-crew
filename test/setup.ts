import { strict as assert } from "node:assert";
import {
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPlan } from "../plugin/src/core.ts";
import { launchCommand, version } from "../plugin/src/launch.ts";
import { configure, skillText } from "../plugin/src/setup.ts";
import { visible } from "../plugin/src/worker.ts";

const home = mkdtempSync(join(tmpdir(), "crew setup-"));
try {
	const check = () => configure(undefined, home);
	const install = () => configure({ action: "install", client: "codex" }, home);
	const path = join(home, ".agents/skills/crew/SKILL.md");
	assert.equal(
		check().version,
		JSON.parse(readFileSync("orca-plugin.json", "utf8")).version,
	);
	assert.equal(check().available, true);
	assert.equal(check().clients.codex, "absent");
	assert.equal(install().clients.codex, "ready");
	assert.match(readFileSync(path, "utf8"), /runtime\/crew.mjs/);
	assert.doesNotMatch(readFileSync(path, "utf8"), /\{\{CREW\}\}/);
	assert.equal(install().clients.codex, "ready");
	writeFileSync(path, skillText("old runtime"));
	assert.equal(check().clients.codex, "outdated");
	assert.equal(install().clients.codex, "ready");
	assert.throws(() => {
		// An old panel can still send a stale request after a plugin update.
		// @ts-expect-error The public setup protocol no longer accepts removal.
		configure({ action: "remove", client: "codex" }, home);
	}, /Invalid setup request/);
	assert.equal(check().clients.codex, "ready");
	writeFileSync(path, "private");
	assert.throws(install);
	assert.equal(readFileSync(path, "utf8"), "private");
	symlinkSync(home, join(home, ".claude"));
	assert.equal(check().clients.claude, "conflict");
	assert.throws(() => configure({ action: "install", client: "claude" }, home));
	assert.match(
		launchCommand("Orca", "some path", true),
		/^ELECTRON_RUN_AS_NODE=1 'Orca' 'some path'$/,
	);
	assert.throws(() => launchCommand("bad\n", "", false));
	assert.equal(version, "0.5.0");
	const draft = createPlan(
		{
			goal: "one",
			tasks: [{ title: "hello", agent: "codex", spec: "private spec" }],
		},
		["codex"],
		"a",
		"dir",
		"owner",
		"workspace",
	);
	const other = { ...draft, workspace: "other", goal: "private" };
	const rows = visible([other, draft], "workspace");
	assert.equal(rows.length, 1);
	assert.equal(rows[0].cwd, "");
	assert.equal(rows[0].tasks[0].spec, "private spec");
	assert.equal(
		visible([{ ...draft, status: "running" }], "workspace")[0].tasks[0].spec,
		"",
	);
	assert.deepEqual(visible([draft], ""), []);
	console.log(
		"Crew · skill install, repair, stale request rejection, conflict protection and workspace boundaries passed",
	);
} finally {
	rmSync(home, { recursive: true, force: true });
}
