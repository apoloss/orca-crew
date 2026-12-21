import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
import { configure, type Request, skillText } from "../plugin/src/setup.ts";
import {
	changeLibrary,
	type Library,
	type LibraryEdit,
} from "../plugin/src/teams.ts";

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
	page.setDefaultTimeout(5500);
	let lib: Library = { scope: "fixture", rev: 0, teams: [] };
	await page.exposeFunction("teams", (edit: LibraryEdit | null) => {
		if (edit) lib = changeLibrary(lib, edit);
		return lib;
	});
	page.on("pageerror", (e) => errors.push(e.message));
	await page.exposeFunction("act", async (action: Action) => {
		p = edit(p, action);
		return { plans: [p] };
	});
	configure({ client: "codex", action: "install" }, temp);
	let attempts = 0;
	await page.exposeFunction("setup", async (req: Request | null) => {
		if (req?.action === "install") {
			if (++attempts === 1) throw Error("Write failed");
			await new Promise((resolve) => setTimeout(resolve, 300));
		}
		return configure(req ?? undefined, temp);
	});
	await page.setContent(
		'<!doctype html><html class="dark" lang="es"><body></body></html>',
	);
	await page.evaluate(
		`window.orca={plugin:{request:(key,args)=>key==="crew.teams"?window.teams(args):key==="crew.thread"?Promise.resolve(window.mail||[]):key==="crew.setup"?window.setup(args):key==="crew.change"?window.act(args):Promise.resolve({plans:window.latest||[]}),on:(_,handler)=>{window.publish=handler}}}`,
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
	await page.getByText(/Write failed/).waitFor();
	assert.equal(await page.getByText("Confirm", { exact: true }).count(), 0);
	await hit("Install");
	await page.getByRole("button", { name: "Installing", exact: true }).waitFor();
	assert.ok(await page.locator(".pending").isDisabled());
	await page.locator(".installed").nth(1).waitFor();
	assert.equal(attempts, 2);
	assert.equal(configure(undefined, temp).clients.claude, "ready");
	if (process.env.CREW_CAPTURE)
		await page.screenshot({ path: resolve("evidence/installed.png") });
	await page
		.getByText("Connect Crew to a local chat")
		.waitFor({ state: "hidden" });
	await hit("Chat setup");
	assert.equal(await page.getByText("✓ Installed", { exact: true }).count(), 2);
	assert.equal(
		await page.getByRole("button", { name: "Remove", exact: true }).count(),
		0,
	);
	writeFileSync(
		join(temp, ".claude/skills/crew/SKILL.md"),
		skillText("old runtime"),
	);
	await hit("Refresh");
	await page.getByRole("button", { name: "Update", exact: true }).waitFor();
	await hit("Español");
	await page.locator(".setupAction").filter({ hasText: "Actualizar" }).click();
	await page.locator(".installed").nth(1).waitFor();
	await hit("Configurar chat");
	await hit("Configurar chat");
	await page.waitForTimeout(1600);
	assert.equal(await page.getByText("✓ Instalado", { exact: true }).count(), 2);
	assert.equal(
		await page.getByRole("button", { name: "Quitar", exact: true }).count(),
		0,
	);
	assert.equal(configure(undefined, temp).clients.claude, "ready");
	await hit("Configurar chat");
	// Simulate a missed worker notification during suspension.
	await page.evaluate((fresh: Plan) => {
		Object.assign(window, { latest: [fresh] });
		document.dispatchEvent(new Event("visibilitychange"));
	}, p);
	await page.waitForSelector(".member.idle");
	assert.equal(await page.getByText(p.cwd).count(), 0);
	assert.equal(await page.getByText(p.id.slice(0, 6)).count(), 0);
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
		(await page
			.locator("section")
			.filter({ has: page.locator(".scene") })
			.textContent()) ?? "",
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
	assert.equal(await page.getByText("Entregado", { exact: true }).count(), 1);
	assert.equal(await page.locator(".plan").isVisible(), false);
	await hit("English");
	assert.equal(await page.getByText("Delivered", { exact: true }).count(), 1);
	assert.equal(await page.locator(".plan").isVisible(), false);
	await hit("Español");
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
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 360, height: 870 });
	await page
		.getByLabel("Aplicar equipo")
		.selectOption({ label: "Crew · Predeterminado" });
	await page
		.getByText("Crew", { exact: true })
		.and(page.locator(".mini"))
		.waitFor();
	assert.equal(p.assignment?.team.members[0].name, "Ari");
	await page.getByLabel("Aplicar equipo").selectOption("none");
	await hit("Equipos");
	await page.getByText("Predeterminado", { exact: true }).waitFor();
	assert.equal(await page.locator(".teamEditor .avatar").count(), 3);
	if (process.env.CREW_CAPTURE)
		await page.screenshot({ path: resolve("evidence/default-team.png") });
	await hit("Personalizar");
	assert.equal(
		await page.getByLabel("Nombre del equipo").inputValue(),
		"Mi equipo",
	);
	await hit("Descartar");
	assert.equal(lib.teams.length, 0);
	await page.getByLabel("Plantilla").selectOption("Research");
	await page.getByLabel("Nombre del equipo").fill("Estudio");
	await page.getByLabel("Nombre", { exact: true }).fill("Luna");
	await page.getByLabel("Personalidad").fill("Curiosa");
	await page
		.getByLabel("Instrucciones del rol")
		.fill("Buscá fuentes primarias");
	await page.getByLabel("Proveedor").selectOption("claude");
	await page.getByLabel("Modelo (opcional)").fill("demo");
	await hit("Aspecto 4");
	await page.setViewportSize({ width: 265, height: 840 });
	assert.ok(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	);
	await page.setViewportSize({ width: 360, height: 870 });
	await hit("Agregar integrante");
	await hit("Quitar integrante");
	await hit("Integrante 1");
	if (process.env.CREW_CAPTURE)
		await page.screenshot({ path: resolve("evidence/team.png") });
	await hit("Guardar equipo");
	await hit("Editar");
	await page.getByLabel("Nombre del equipo").fill("Estudio 2");
	await hit("Guardar equipo");
	await hit("Listo");
	await page.getByLabel("Aplicar equipo").selectOption("0");
	await page.getByText("Curiosa · Buscá fuentes primarias").waitFor();
	assert.equal(p.tasks[0].model, "demo");
	assert.equal(roster(p)[0].name, "Luna");
	await page.getByLabel("Rol 2", { exact: true }).selectOption("2");
	await page.waitForFunction(() =>
		document.querySelector('[aria-label="Rol 2"]')?.matches(":enabled"),
	);
	await page.getByLabel("Rol 3", { exact: true }).selectOption("1");
	await page.getByText("Activar chat del equipo").click();
	await hit("Aprobar y ejecutar");
	await page.getByText("Pausar próximos pasos").waitFor();
	assert.equal(p.conversation, true);
	p.status = "running";
	p.rev++;
	p.tasks[0].state = "active";
	p.tasks[1].state = "active";
	await post();
	await page.evaluate((id) => {
		Object.assign(window, {
			mail: [
				{
					id: "1-1",
					kind: "help",
					to: 2,
					from: 1,
					text: "¿Tenés la fuente original?",
					at: 1,
				},
				{
					id: "2-1",
					kind: "answer",
					to: 1,
					from: 2,
					text: "Sí, está en el informe.",
					at: 2,
				},
				{
					id: "1-2",
					kind: "idea",
					to: "room",
					from: 1,
					text: "¿Comparamos?",
					at: 3,
				},
			],
		});
		(window as unknown as { publish: (arg: { room: string }) => void }).publish(
			{ room: id },
		);
	}, p.id);
	await page.locator(".speech").waitFor();
	assert.equal(
		await page
			.getByRole("button", { name: /Sala de reunión|Meeting room/i })
			.count(),
		0,
	);
	assert.equal(
		await page
			.locator(".transcript article")
			.first()
			.locator("p")
			.textContent(),
		"¿Comparamos?",
	);
	assert.ok(
		await page
			.locator(".transcript")
			.evaluate(
				(el) => el.scrollHeight > el.clientHeight && el.clientHeight <= 180,
			),
	);
	await page.getByText("¿Tenés la fuente original?").waitFor();
	assert.equal(await page.locator(".transcript article").count(), 3);
	if (process.env.CREW_CAPTURE) {
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.screenshot({
			path: resolve("evidence/chat.png"),
			fullPage: true,
		});
	}
	await page.setViewportSize({ width: 265, height: 840 });
	assert.ok(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	);
	await page.locator(".transcript .sender").first().click();
	assert.equal(await page.locator(".spot[aria-pressed=true]").count(), 1);
	await hit("Equipos");
	await hit("Eliminar");
	await hit("Eliminar equipo");
	await hit("Listo");
	assert.equal(lib.teams.length, 0);
	assert.equal(roster(p)[0].name, "Luna");
	assert.deepEqual(errors, []);
	console.log(
		"Crew · oficina, actividad, controles, repetidos, cuatro anchos y movimiento reducido verificados.",
	);
} finally {
	await browser.close();
	rmSync(temp, { recursive: true, force: true });
}
