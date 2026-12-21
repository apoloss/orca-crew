import { assert, mockHost, mountWorker, test } from "orca/testing";
import * as main from "./worker";

test("rechaza un id ajeno al directorio", async () => {
	const w = await mountWorker(main, {
		host: mockHost({
			results: {
				"workspace.readContext": {
					workspaceId: "fixture",
					terminals: [],
					branch: "",
					displayName: "Demo",
				},
			},
		}),
	});
	const teams = await w.request("crew.teams", null);
	assert.ok(teams.scope.length === 64);
	const setup = await w.request("crew.setup", null);
	assert.ok(setup.available);
	const r = await w.request("crew.change", {
		op: "approve",
		id: "../test",
		rev: 0,
	});
	assert.ok(r.error?.includes("inválido"));
	await w.deactivate();
});
