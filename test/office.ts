import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import {
	type Action,
	createPlan,
	edit,
	type Plan,
} from "../plugin/src/core.ts";
import { roster } from "../plugin/src/roster.ts";

const agents = ["claude", "codex", "omp", "antigravity", "cursor", "grok"];
const testPlan = (members: string[]) =>
	createPlan(
		{
			goal: "Simulación · Presentación de los últimos 30 PRs",
			tasks: members.map((agent, i) => ({
				title:
					[
						"Relevar los cambios",
						"Verificar las fuentes",
						"Armar las diapositivas",
					][i] || `Tarea ${i + 1}`,
				spec: "Datos ficticios de prueba.",
				agent,
			})),
		},
		agents,
		"ab10111111111111",
		"/demo/sample",
		"prueba",
		"fixture",
	);
const fixture = testPlan(["claude", "codex", "grok"]);
const twice = testPlan(["claude", "claude"]);
assert.equal(new Set(roster(twice).map((s) => s.id)).size, 7);
assert.equal(roster(twice).filter((a) => a.agent === "claude").length, 2);
assert.deepEqual(
	roster(twice)
		.slice(0, 2)
		.map((a) => a.name),
	["Claude", "Claude 2"],
);
assert.deepEqual(roster(), []);
assert.equal(roster(fixture).find((a) => a.agent === "omp")?.mood, "idle");
assert.equal(
	roster({
		...fixture,
		status: "done",
		tasks: fixture.tasks.map((t) => ({ ...t, state: "accepted" })),
	})[0].mood,
	"idle",
);
const temp = mkdtempSync(join(tmpdir(), "crew-ui-"));
const script = join(temp, "office.js");
execFileSync(process.execPath, [
	"build",
	"plugin/src/office.ts",
	"--target=browser",
	"--format=iife",
	"--outfile",
	script,
]);
const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
	executablePath:
		process.env.CREW_CHROME || (existsSync(mac) ? mac : undefined),
	headless: true,
});
let p: Plan = fixture;
const errors: string[] = [];
try {
	const page = await browser.newPage({
		viewport: { width: 373, height: 887 },
		deviceScaleFactor: 2,
		locale: "es-AR",
		reducedMotion: "reduce",
	});
	page.on("pageerror", (e) => errors.push(e.message));
	await page.exposeFunction("act", async (action: Action) => {
		p = edit(p, action);
		return { plans: [p] };
	});
	await page.setContent(
		'<!doctype html><html class="dark" lang="es"><body></body></html>',
	);
	await page.evaluate(
		`window.orca={plugin:{request:(key,args)=>key==="crew.setup"?Promise.resolve({version:"0.4.0",available:true,clients:{codex:"ready",claude:"absent"}}):key==="crew.change"?window.act(args):Promise.resolve({plans:window.latest||[]}),on:(_,handler)=>{window.publish=handler}}}`,
	);
	await page.addScriptTag({ path: script });
	const post = () =>
		page
			.evaluate(
				(plans: Plan[]) => {
					Object.assign(window, { latest: plans });
					(
						window as unknown as { publish: (s: { plans: Plan[] }) => void }
					).publish({ plans });
				},
				[p],
			)
			.then(() =>
				page.waitForFunction(
					(state) => document.body.dataset.revision === state,
					`${p.id}-${p.rev}`,
				),
			);
	const hit = async (name: string) => {
		await page.getByRole("button", { name, exact: true }).click();
	};
	await page.getByText("Tu oficina está libre").waitFor();
	await hit("English");
	await hit("Chat setup");
	await hit("Install");
	await hit("Back");
	await hit("Chat setup");
	await hit("Español");
	// Simulate a missed worker notification during suspension.
	await page.evaluate((fresh: Plan) => {
		Object.assign(window, { latest: [fresh] });
		document.dispatchEvent(new Event("visibilitychange"));
	}, p);
	await page.waitForSelector(".member.idle");
	assert.equal(await page.locator(".member.idle").count(), 6);
	await page.getByLabel("Agente 1", { exact: true }).selectOption("cursor");
	await page.waitForFunction(
		() =>
			document.querySelectorAll(".member").length === 6 &&
			document.querySelector(".task select")?.matches(":enabled") &&
			!document.querySelector(".plan")?.hasAttribute("inert"),
	);
	assert.equal(p.tasks[0].agent, "cursor");
	await page.locator("summary").first().click();
	await page.getByLabel("Modelo opcional").first().fill("sample-model");
	assert.equal(await page.getByText("Aprobar y ejecutar").isDisabled(), true);
	await hit("Guardar modelo");
	await page.waitForSelector(".plan:not([inert])");
	assert.equal(p.tasks[0].model, "sample-model");
	await hit("Aprobar y ejecutar");
	await page.getByText("Pausar próximos pasos").waitFor();
	assert.equal(p.status, "approved");
	p.status = "running";
	p.rev++;
	p.run = "fixture";
	p.tasks[0].state = "active";
	p.tasks[1].state = "starting";
	await post();
	assert.equal(await page.locator(".member.working").count(), 1);
	assert.equal(await page.locator(".member.starting").count(), 1);
	await hit("Pausar próximos pasos");
	await page.getByText("Reanudar").waitFor();
	assert.equal(await page.locator(".member.working").count(), 1);
	await hit("Reanudar");
	await page.getByText("Pausar próximos pasos").waitFor();
	p.tasks[1].state = "active";
	p.rev++;
	await post();
	await page.evaluate(() => window.scrollTo(0, 0));
	assert.equal(await page.locator(".member.working").count(), 2);
	assert.equal(await page.locator(".task").count(), 0);
	assert.equal(await page.getByText("Ver encargo").count(), 0);
	if (process.env.CREW_CAPTURE)
		await page.screenshot({
			path: resolve("evidence/color-working-simulated.png"),
		});
	await page.locator(".spot").nth(1).click();
	assert.match(
		(await page.locator("section").nth(1).textContent()) ?? "",
		/Verificar las fuentes/,
	);
	p.tasks[1].state = "blocked";
	p.tasks[1].note = "Falta el enlace a la entrega anterior.";
	p.rev++;
	await post();
	assert.equal(await page.locator(".member.blocked").count(), 1);
	assert.equal(
		await page.getByText("Falta el enlace a la entrega anterior.").isVisible(),
		true,
	);
	if (process.env.CREW_CAPTURE)
		await page.screenshot({
			path: resolve("evidence/color-blocked-simulated.png"),
		});
	await hit("1 BLOQUEADO");
	assert.ok(
		await page.getByText("Falta el enlace a la entrega anterior.").isVisible(),
	);
	await hit("Cancelar plan");
	await hit("Confirmar cancelación");
	await page.getByText("Se frenaron", { exact: false }).waitFor();
	assert.equal(await page.locator(".member.unknown").count(), 1);
	p.status = "done";
	p.rev++;
	p.result = "Resultado privado en el chat";
	for (const t of p.tasks) t.state = "accepted";
	await post();
	assert.equal(await page.locator(".task").count(), 0);
	assert.equal(await page.getByText(p.result).count(), 0);
	assert.equal(await page.getByText("Ver encargo").count(), 0);
	p = testPlan(["claude", "codex", "codex"]);
	p.created += 1000;
	p.id = "ab11111111111111";
	await post();
	await hit("Siguiente ›");
	assert.equal(await page.locator(".member").count(), 1);
	await hit("‹ Anterior");
	for (const width of [265, 320, 373, 486]) {
		await page.setViewportSize({ width, height: 840 });
		assert.ok(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		);
	}
	const still = () =>
		page
			.locator("canvas")
			.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
	const frame = await still();
	await page.waitForTimeout(220);
	assert.equal(await still(), frame);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.waitForFunction(
		(old) => document.querySelector("canvas")?.toDataURL() !== old,
		frame,
		{ timeout: 4000 },
	);
	assert.deepEqual(errors, []);
	console.log(
		"Crew · oficina, actividad, controles, repetidos, cuatro anchos y movimiento reducido verificados.",
	);
} finally {
	await browser.close();
	rmSync(temp, { recursive: true, force: true });
}
