import { draw, H, meeting, W } from "./art.ts";
import { type Intent, nameOf, type Plan, type Task } from "./core.ts";
import { button, el, row, select } from "./elements.ts";
import { label, type Message } from "./messages.ts";
import type { Snapshot } from "./protocol.ts";
import {
	type Person,
	pageSize,
	roster,
	seatPosition,
	status as spanishStatus,
} from "./roster.ts";
import type { Request, Setup } from "./setup.ts";
import { css } from "./style.ts";
import { avatar, editTeams } from "./team-editor.ts";
import { type Library, memberOf, teamOptions } from "./teams.ts";

let spanish = navigator.language.startsWith("es");
const t = (en: string, es: string) => (spanish ? es : en);
let setup: Setup | undefined;
let setupOpen = false;
let pendingSetup: Request | "loading" | undefined;
let confirmingRemoval: Request["client"] | undefined;
let dismissSetup: number | undefined;
let setupError = "";
const status = () =>
	spanish
		? spanishStatus
		: {
				idle: "IDLE",
				working: "WORKING",
				starting: "STARTING",
				blocked: "BLOCKED",
				unknown: "UNKNOWN",
			};
const titles = () => ({
	draft: t("Review plan", "Por aprobar"),
	approved: t("Approved", "Aprobado"),
	running: t("Running", "En marcha"),
	paused: t("Paused", "En pausa"),
	cancelled: t("Cancelled", "Cancelado"),
	review: t("Final review", "Revisión final"),
	done: t("Delivered", "Entregado"),
});
const steps = () => ({
	queued: t("Waiting", "En espera"),
	starting: t("Starting", "Iniciando"),
	active: t("Running", "En curso"),
	accepted: t("Verified", "Verificada"),
	blocked: t("Blocked", "Bloqueada"),
});
document.head.append(el("style", "", css));
const main = el("main", "stack");
document.body.append(main);
const board = el("section", "stack");
const details = el("section", "stack plan");
const warning = el("p", "notice");
warning.setAttribute("role", "alert");
warning.hidden = true;
const preferences = el("section", "stack");
const editor = el("section", "stack teamEditor");
const feed = el("div", "stack room");
main.append(preferences, warning, editor, board, feed, details);
let library: Library | undefined;
let room = false,
	mail: Message[] = [],
	threadPlan = "",
	latest = 0;
async function loadLibrary(open = false) {
	const epoch = generation;
	try {
		const data = await orca.plugin.request("crew.teams", null);
		if (epoch !== generation) return;
		library = data;
		if (open) {
			editTeams(
				editor,
				data,
				plan()?.agents ?? [
					"codex",
					"claude",
					"grok",
					"cursor",
					"omp",
					"antigravity",
				],
				t,
				(lib) => {
					if (epoch !== generation) return;
					library = lib;
					editor.replaceChildren();
					render();
				},
			);
		} else if (plan()?.status === "draft") render();
	} catch (e) {
		if (open) error(e);
	}
}
async function readThread() {
	const p = plan();
	const seq = ++latest;
	if (!p?.conversation) return;
	try {
		const list = await orca.plugin.request("crew.thread", { id: p.id });
		if (seq !== latest || p.id !== plan()?.id) return;
		if (JSON.stringify(list) !== JSON.stringify(mail)) {
			mail = list;
			office();
		}
	} catch (e) {
		if (seq === latest) error(e);
	}
}
function conversation(p: Plan) {
	const last = mail.at(-1);
	const toggle = button(
		room
			? t("Back to office", "Volver a la oficina")
			: t("Meeting room", "Sala de reunión"),
		() => {
			room = !room;
			office();
		},
	);
	const heading = el(
		"strong",
		"",
		`${t("Team chat", "Chat del equipo")} · ${mail.length}`,
	);
	feed.append(row(heading, toggle));
	if (!last) {
		feed.append(
			el(
				"p",
				"quiet",
				t(
					"Messages will appear here. Agents read them at checkpoints.",
					"Acá vas a ver los mensajes. Los agentes los leen al revisar sus avances.",
				),
			),
		);
		return;
	}
	const labels = {
		help: t("Help", "Ayuda"),
		answer: t("Answer", "Respuesta"),
		idea: t("Idea", "Idea"),
		challenge: t("Challenge", "Objeción"),
		decision: t("Decision", "Decisión"),
	};
	const messages = el("div", "stack transcript");
	messages.setAttribute("role", "log");
	for (const msg of room ? mail.slice().reverse() : [last]) {
		const line = el("article", "task stack");
		const sendTo =
			msg.to === "room"
				? t("Everyone", "Todos")
				: msg.to === "coordinator"
					? t("Coordinator", "Coordinador")
					: label(p, msg.to);
		const sender = button(
			label(p, msg.from),
			() => {
				const people = roster(p);
				const pos = people.findIndex((a) => a.index === msg.from - 1);
				if (pos >= 0) {
					page = Math.floor(pos / pageSize);
					focus = people[pos].id;
					office();
					board.scrollIntoView({ block: "start" });
				}
			},
			"ghost sender",
		);
		line.append(
			row(sender, el("span", "quiet", `→ ${sendTo}`)),
			row(
				el("span", "kicker", labels[msg.kind]),
				el(
					"time",
					"quiet",
					new Date(msg.at).toLocaleTimeString(spanish ? "es" : "en", {
						hour: "2-digit",
						minute: "2-digit",
					}),
				),
			),
			el("p", "", msg.text),
		);
		if (msg.kind === "decision")
			line.append(
				el(
					"p",
					"notice",
					msg.asked
						? t("Sent to coordinator", "Enviado al coordinador")
						: t("Check delivery in chat", "Verificá la entrega en el chat"),
				),
			);
		messages.append(line);
	}
	feed.append(messages);
}
const screen = el("canvas");
screen.width = W;
screen.height = H;
screen.setAttribute("aria-hidden", "true");
const pen = screen.getContext("2d");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let snapshot: Snapshot = { plans: [] };
let selected = "",
	focus = "",
	page = 0,
	frame = 0,
	simultaneous = false,
	cancelling = false;
let seated: Person[] = [];
const drafts = new Map<string, string>();
const openRows = new Set<string>();
function plan() {
	return snapshot.plans.find((x) => x.id === selected) ?? snapshot.plans[0];
}
function paint() {
	if (!pen) return;
	const f = reduced.matches ? 0 : frame;
	if (room) meeting(pen, seated, f, focus, (mail.at(-1)?.from ?? 0) - 1);
	else draw(pen, seated, f, focus);
}
// Six frames a second keep the animation legible at the original pixel scale.
setInterval(() => {
	if (!document.hidden && !reduced.matches && seated.length) {
		frame = (frame + 1) % 1720;
		paint();
	}
}, 165);
reduced.onchange = paint;
function error(e: unknown) {
	warning.textContent = e ? String(e) : "";
	warning.hidden = !e;
}
function selectPlan(id: string) {
	selected = id;
	page = 0;
	focus = "";
	cancelling = false;
	render();
}
function receive(s: Snapshot) {
	const old = plan();
	const current = snapshot.plans;
	snapshot = {
		...s,
		plans: s.plans.map(
			(p) => current.find((c) => c.id === p.id && c.rev > p.rev) ?? p,
		),
	};
	error(s.error);
	// Never switch away from a pending decision when a second chat creates a plan.
	const protect =
		old && ["draft", "approved", "paused", "running"].includes(old.status);
	selected =
		old &&
		s.plans.some((p) => p.id === old.id) &&
		(protect || s.plans[0]?.created <= current[0]?.created)
			? old.id
			: "";
	if (plan()?.id !== old?.id) {
		page = 0;
		focus = "";
		cancelling = false;
	}
	render();
}
async function refresh(background = false) {
	const previous = snapshot,
		epoch = generation;
	try {
		const next = await orca.plugin.request("crew.list");
		if (previous !== snapshot || epoch !== generation || simultaneous) return;
		if (
			background &&
			!next.error &&
			next.plans.length === snapshot.plans.length &&
			next.plans.every(
				(p, i) =>
					p.id === snapshot.plans[i].id && p.rev === snapshot.plans[i].rev,
			)
		)
			return;
		receive(next);
	} catch (e) {
		error(e);
	}
}
async function change(p: Plan, fields: Intent) {
	if (simultaneous) return;
	if ((fields.op === "role" || fields.op === "team") && unsaved(p)) {
		error(t("Save your model first", "Guardá el modelo primero"));
		render();
		return;
	}
	const epoch = generation;
	simultaneous = true;
	details.inert = true;
	try {
		const s = await orca.plugin.request("crew.change", {
			...fields,
			id: p.id,
			rev: p.rev,
		});
		if (epoch !== generation) return;
		if (!s.error) {
			if (fields.op === "team") drafts.clear();
			cancelling = false;
			if ("index" in fields && fields.index)
				drafts.delete(`${p.id}-${fields.index}`);
		}
		receive(s);
	} catch (e) {
		error(e);
		render();
	} finally {
		simultaneous = false;
		if (epoch !== generation) void refresh();
		details.inert = false;
	}
}

function office() {
	const p = plan(),
		people = roster(p);
	const channel = p?.conversation ? p.id : "";
	if (threadPlan !== channel) {
		threadPlan = channel;
		mail = [];
		room = false;
		void readThread();
	}
	feed.replaceChildren();
	if (p?.conversation) conversation(p);
	const blocked = people.filter((a) => a.mood === "blocked").length;
	const pages = Math.max(1, Math.ceil(people.length / pageSize));
	page = Math.min(page, pages - 1);
	seated = people.slice(page * pageSize, (page + 1) * pageSize);
	const logo = el("div", "title");
	logo.append(el("span", "brand"), el("h1", "", "Crew"));
	const refreshBtn = button(
		"↻",
		() => {
			void refresh();
			void readThread();
			void loadLibrary();
			void checkSetup();
		},
		"ghost refresh",
	);
	refreshBtn.setAttribute("aria-label", t("Refresh", "Actualizar"));
	const counter = el(
		"span",
		"kicker",
		blocked && p?.status !== "cancelled"
			? `${blocked} ${t("blocked", "con bloqueo")}`
			: p
				? titles()[p.status]
				: t("No plan", "Sin plan"),
	);
	if (blocked) counter.classList.add("notice");
	counter.setAttribute("aria-live", "polite");
	board.replaceChildren(row(logo, row(counter, refreshBtn)));
	const scene = el("div", "scene");
	scene.append(screen);
	board.append(scene);
	for (const [i, a] of seated.entries()) {
		const describe = `${a.name} · ${status()[a.mood]}${a.task ? ` · ${a.task.title}` : ""}`;
		function choose() {
			focus = focus === a.id ? "" : a.id;
			office();
			if (focus)
				board
					.querySelector<HTMLButtonElement>("[aria-pressed=true]")
					?.focus({ preventScroll: true });
		}
		const hit = button("", choose, "spot");
		const { x, y } = seatPosition(i);
		Object.assign(hit.style, {
			left: `${((x - 34) * 100) / W}%`,
			top: `${((y - 27) * 100) / H}%`,
			width: `${(68 * 100) / W}%`,
			height: `${(55 * 100) / H}%`,
		});
		hit.className = `spot member ${a.mood}`;
		hit.setAttribute("aria-label", describe);
		hit.setAttribute("aria-pressed", String(focus === a.id));
		hit.title = describe;
		const last = mail.at(-1);
		if (last && a.index === last.from - 1) {
			const bubble = el("span", "speech", last.text);
			bubble.setAttribute("aria-hidden", "true");
			hit.append(bubble);
			hit.title = `${describe} · ${last.text}`;
		}
		scene.append(hit);
	}
	if (people.length) {
		const legend = el("div", "legend");
		for (const mood of [
			"idle",
			"working",
			"blocked",
			"starting",
			"unknown",
		] as const) {
			const count = people.filter((a) => a.mood === mood).length;
			if (!count && mood !== "working" && mood !== "idle") continue;
			const badge = button(
				`${count} ${status()[mood]}`,
				() => {
					const current = people.findIndex((a) => a.id === focus);
					const next = people.findIndex(
						(a, i) => a.mood === mood && i > current,
					);
					const index =
						next < 0 ? people.findIndex((a) => a.mood === mood) : next;
					if (index < 0) return;
					page = Math.floor(index / pageSize);
					focus = people[index].id;
					office();
				},
				`chip ${mood}`,
			);
			badge.disabled = !count;
			legend.append(badge);
		}
		board.append(legend);
	}
	if (pages > 1) {
		const move = (n: number) => {
			page = (page + n + pages) % pages;
			focus = "";
			office();
		};
		board.append(
			row(
				button(t("‹ Previous", "‹ Anterior"), () => move(-1), "ghost"),
				el("span", "kicker", `${t("Floor", "Piso")} ${page + 1} / ${pages}`),
				button(t("Next ›", "Siguiente ›"), () => move(1), "ghost"),
			),
		);
	}
	const who = seated.find((a) => a.id === focus);
	if (who) {
		const card = el("div", "stack info");
		card.append(
			row(el("strong", "", who.name), el("span", "kicker", status()[who.mood])),
		);
		card.append(
			el(
				"p",
				"",
				who.task
					? `${steps()[who.task.state]} · ${who.task.title}`
					: t("No tasks in this plan.", "Sin tareas en este plan."),
			),
		);
		if (who.mood === "blocked")
			card.append(
				el(
					"p",
					"notice",
					who.task?.note ||
						t(
							"The coordinator is reviewing this in chat.",
							"El coordinador está revisando el bloqueo en el chat.",
						),
				),
			);
		if (p && who.index !== undefined) {
			const m = memberOf(p, who.index);
			if (m)
				card.append(el("span", "quiet", `${m.role} · ${nameOf(who.agent)}`));
		}
		if (who.task?.model) card.append(el("span", "quiet", who.task.model));
		if (who.mood === "unknown")
			card.append(
				el(
					"span",
					"quiet",
					t(
						"Plan cancelled. The worker may still be running.",
						"Se canceló el plan. Crew no puede confirmar si terminó el agente.",
					),
				),
			);
		board.append(card);
	}
	paint();
}

function taskCard(p: Plan, task: Task, n: number) {
	const item = el("article", "task stack"),
		key = `${p.id}-${n}`;
	item.append(el("strong", "", `${String(n)}. ${task.title}`));
	item.append(el("p", "quiet", task.spec));
	if (task.deps.length)
		item.append(
			el(
				"span",
				"mini",
				t("After tasks ", "Después de ") + task.deps.join(", "),
			),
		);
	const member = memberOf(p, n - 1);
	if (member && p.assignment) {
		const members = p.assignment.team.members;
		const identity = row(
			avatar(member.style),
			el("strong", "", `${member.name} · ${member.role}`),
		);
		if (p.status === "draft")
			identity.replaceChildren(
				avatar(member.style),
				select(
					t("Role ", "Rol ") + n,
					members.map((_, i) => String(i)),
					(i) => `${members[Number(i)].name} · ${members[Number(i)].role}`,
					String(p.assignment.slots[n - 1].member),
					(v) => change(p, { op: "role", index: n, member: Number(v) }),
				),
			);
		item.append(identity);
		if (member.persona || member.instructions)
			item.append(
				el(
					"p",
					"quiet",
					[member.persona, member.instructions].filter(Boolean).join(" · "),
				),
			);
	}
	const pick = select(
		`${t("Agent", "Agente")} ${n}`,
		p.agents,
		nameOf,
		task.agent,
		(agent) => change(p, { op: "assign", index: n, agent }),
	);
	item.append(pick);
	const more = el("details");
	more.open = openRows.has(key);
	more.ontoggle = () => {
		if (more.isConnected) {
			if (more.open) openRows.add(key);
			else openRows.delete(key);
		}
	};
	more.append(
		el(
			"summary",
			"",
			`${t("Model", "Modelo")} · ${task.model || t("Default", "Predeterminado")}`,
		),
	);
	const group = el("div", "stack");
	const label = el("label", "", t("Optional model", "Modelo opcional"));
	const model = el("input");
	model.value = drafts.get(key) ?? task.model;
	model.placeholder = t("Default", "Predeterminado");
	model.maxLength = 128;
	model.id = `model-${key}`;
	label.append(model);
	const save = button(t("Save model", "Guardar modelo"), () =>
		change(p, {
			op: "assign",
			index: n,
			agent: task.agent,
			model: model.value.trim(),
		}),
	);
	save.disabled = !drafts.has(key);
	model.oninput = () => {
		if (task.model === model.value.trim()) drafts.delete(key);
		else drafts.set(key, model.value);
		save.disabled = !drafts.has(key);
		const go = details.querySelector<HTMLButtonElement>(".primary");
		if (go) go.disabled = unsaved(p);
		const menu = details.querySelector<HTMLSelectElement>(".preset");
		if (menu) menu.disabled = unsaved(p);
	};
	model.onkeydown = (e) => {
		if (e.key === "Enter") save.click();
	};
	group.append(label, save);
	more.append(group);
	item.append(more);
	return item;
}
function unsaved(p: Plan) {
	return p.tasks.some(
		(t, i) => t.state === "queued" && drafts.has(`${p.id}-${i + 1}`),
	);
}
function toggleSetup(open: boolean) {
	window.clearTimeout(dismissSetup);
	setupOpen = open;
	confirmingRemoval = undefined;
	renderSettings();
}
async function checkSetup(req: Request | null = null) {
	if (pendingSetup) return;
	window.clearTimeout(dismissSetup);
	pendingSetup = req ?? "loading";
	setupError = "";
	confirmingRemoval = undefined;
	if (req) renderSettings();
	try {
		setup = await orca.plugin.request("crew.setup", req);
		if (!req) {
			const states = Object.values(setup.clients);
			setupOpen = !states.includes("ready") || states.includes("outdated");
		} else if (req.action === "install") {
			if (setup.clients[req.client] !== "ready")
				throw Error(
					t(
						"Could not verify installation.",
						"No se pudo verificar la instalación.",
					),
				);
			// A second install or manually reopening the card cancels the previous dismissal.
			dismissSetup = window.setTimeout(() => {
				const restoreFocus = !!preferences.querySelector(".info:focus-within");
				toggleSetup(false);
				if (restoreFocus)
					preferences
						.querySelector<HTMLButtonElement>("[aria-expanded]")
						?.focus();
			}, 1500);
		}
	} catch (e) {
		setupError = String(e);
		setupOpen = true;
	} finally {
		pendingSetup = undefined;
		if (plan()) renderSettings();
		else render();
	}
}
function renderSettings() {
	document.documentElement.lang = spanish ? "es" : "en";
	const language = button(
		spanish ? "English" : "Español",
		() => {
			spanish = !spanish;
			render();
		},
		"ghost",
	);
	const title = t("Chat setup", "Configurar chat");
	const toggle = button(title, () => toggleSetup(!setupOpen), "ghost");
	toggle.setAttribute("aria-expanded", String(setupOpen));
	toggle.disabled = !!pendingSetup;
	const teams = button(
		t("Teams", "Equipos"),
		() => {
			if (!editor.childElementCount) void loadLibrary(true);
			else editor.scrollIntoView();
		},
		"ghost",
	);
	preferences.replaceChildren(row(teams, toggle, language));
	if (!setupOpen) return;
	const card = el("div", "info stack");
	preferences.append(card);
	if (setupError) {
		const alert = el("p", "notice", setupError);
		alert.setAttribute("role", "alert");
		card.append(alert);
	}
	if (!setup) {
		card.append(button(t("Retry", "Reintentar"), () => void checkSetup()));
		return;
	}
	card.append(
		el(
			"strong",
			"",
			t("Connect Crew to a local chat", "Conectá Crew a un chat local"),
		),
		el(
			"p",
			"quiet",
			t(
				"Install Crew for all projects in a client. Open a new chat to use it.",
				"Instalá Crew para todos los proyectos de un cliente. Abrí un chat nuevo para usarlo.",
			),
		),
	);
	if (!setup.available)
		card.append(
			el(
				"p",
				"notice",
				t(
					"Runtime unavailable. This release targets macOS.",
					"Entorno no disponible. Esta versión es para macOS.",
				),
			),
		);
	for (const client of ["codex", "claude"] as const) {
		const state = setup.clients[client];
		const path =
			client === "codex"
				? "~/.agents/skills/crew/SKILL.md"
				: "~/.claude/skills/crew/SKILL.md";
		const name = client === "codex" ? "Codex · $crew" : "Claude · /crew";
		const line = row(el("strong", "", name));
		const destination = row(el("p", "quiet", path));
		card.append(line, destination);
		if (state === "conflict") {
			card.append(
				el(
					"p",
					"notice",
					t(
						"Existing files protected. Review the path above.",
						"Se preservaron los archivos existentes. Revisá la ruta indicada.",
					),
				),
			);
			continue;
		}
		const busy =
			pendingSetup &&
			pendingSetup !== "loading" &&
			pendingSetup.client === client;
		if (state !== "ready") {
			const install = button(
				busy
					? t("Installing", "Instalando")
					: state === "outdated"
						? t("Update", "Actualizar")
						: t("Install", "Instalar"),
				() => void checkSetup({ client, action: "install" }),
				busy ? "setupAction pending" : "setupAction",
			);
			install.disabled = !setup.available || !!pendingSetup;
			install.setAttribute("aria-busy", String(!!busy));
			line.append(install);
			continue;
		}
		const badge = el(
			"span",
			"setupAction installed",
			`✓ ${t("Installed", "Instalado")}`,
		);
		badge.title = `Crew ${setup.version}`;
		badge.setAttribute("role", "status");
		line.append(badge);
		const remove = button(
			busy ? t("Removing…", "Quitando…") : t("Remove", "Quitar"),
			() => {
				window.clearTimeout(dismissSetup);
				confirmingRemoval = client;
				renderSettings();
			},
			"ghost",
		);
		remove.disabled = !!pendingSetup;
		destination.append(remove);
		if (confirmingRemoval === client) {
			card.append(
				el(
					"p",
					"",
					t(
						"Remove this skill file and keep local plans?",
						"¿Quitar la skill y conservar los planes locales?",
					),
				),
				row(
					button(t("Back", "Volver"), () => toggleSetup(true), "ghost"),
					button(
						t("Confirm", "Confirmar"),
						() => void checkSetup({ client, action: "remove" }),
					),
				),
			);
		}
	}
}
function render() {
	const y = details.dataset.plan === plan()?.id ? window.scrollY : 0;
	details.dataset.plan = plan()?.id ?? "";
	document.body.dataset.revision = `${plan()?.id}-${plan()?.rev}`;
	const input =
		document.activeElement instanceof HTMLInputElement
			? document.activeElement
			: null;
	const start = input?.selectionStart,
		end = input?.selectionEnd;
	renderSettings();
	office();
	const p = plan();
	details.replaceChildren();
	if (!p) {
		if (setup && Object.values(setup.clients).includes("ready")) {
			details.append(
				el("h2", "", t("Your office is ready", "Tu oficina está libre")),
				el(
					"p",
					"quiet",
					t(
						"Start a new local chat. Try this request with a sample project.",
						"Abrí un chat local nuevo. Probá esto en un proyecto de ejemplo.",
					),
				),
				el(
					"p",
					"info",
					t(
						"Use Crew to summarize the README and check its requirements with two agents. Read only.",
						"Usá Crew con dos agentes para resumir el README y revisar sus requisitos. Solo lectura.",
					),
				),
			);
		}
		return;
	}
	details.append(el("p", "quiet", `${p.cwd} · ${p.id.slice(0, 6)}`));
	if (p.status === "done")
		details.append(
			el(
				"p",
				"success",
				t(
					"Verified. See the result in the original chat.",
					"Verificado. Consultá el resultado en el chat original.",
				),
			),
		);
	if (snapshot.plans.length > 1)
		details.append(
			select(
				t("Recent plans", "Planes recientes"),
				snapshot.plans.map((a) => a.id),
				(id) => {
					const a = snapshot.plans.find((x) => x.id === id);
					return `${a?.goal.slice(0, 55)} · ${id.slice(0, 4)}`;
				},
				p.id,
				selectPlan,
			),
		);
	if (p.status === "draft" || p.status === "paused")
		details.append(el("h2", "", p.goal));
	const draft = p.status === "draft",
		pause = p.status === "paused",
		editable = draft || pause;
	if (p.assignment) details.append(el("span", "mini", p.assignment.team.name));
	if (draft) {
		const options = teamOptions(library?.teams ?? []);
		const menu = select(
			t("Apply team", "Aplicar equipo"),
			[
				"",
				...options.map((_, i) => String(i)),
				...(p.assignment ? ["none"] : []),
			],
			(i) =>
				i === ""
					? t("Apply a team…", "Aplicar equipo…")
					: i === "none"
						? t("Restore original assignments", "Restaurar asignaciones")
						: options[Number(i)].name +
							(Number(i) === options.length - 1
								? t(" · Default", " · Predeterminado")
								: ""),
			"",
			(i) => {
				if (i)
					void change(p, {
						op: "team",
						team: i === "none" ? null : options[Number(i)],
					});
			},
		);
		menu.className = "preset";
		menu.disabled = unsaved(p);
		details.append(menu);
		const share = el("label", "share");
		const box = el("input");
		box.type = "checkbox";
		box.checked = !!p.conversation;
		box.onchange = () =>
			change(p, { op: "conversation", enabled: box.checked });
		share.append(
			box,
			el("strong", "", t("Enable team chat", "Activar chat del equipo")),
		);
		details.append(
			share,
			el(
				"p",
				"quiet",
				t(
					"Allow tasks to share messages across providers and ask the coordinator for decisions. Messages stay in the local plan history.",
					"Permite compartir mensajes entre proveedores y consultar decisiones al coordinador. El historial se guarda localmente.",
				),
			),
		);
	}
	if (editable)
		details.append(
			row(
				el("span", "quiet", t("Parallel workers", "Agentes simultáneos")),
				select(
					t("Parallel workers", "Agentes simultáneos"),
					["1", "2", "3"],
					(n) => n,
					String(p.limit),
					(v) => change(p, { op: "limit", limit: Number(v) }),
				),
			),
		);
	if (p.status === "approved")
		details.append(
			el(
				"p",
				"info",
				t(
					"Approved. If the chat stopped waiting, type “resume Crew”.",
					"Plan autorizado. Si el chat dejó de esperar, escribí “seguí con Crew”.",
				),
			),
		);
	if (pause || p.status === "cancelled")
		details.append(
			el(
				"p",
				"notice",
				t(
					"No new tasks will start. Active tasks may continue.",
					"Se frenaron los próximos pasos. Las tareas ya iniciadas pueden continuar.",
				),
			),
		);
	if (p.status === "review")
		details.append(
			el(
				"p",
				"info",
				t(
					"Your coordinator is checking the results.",
					"El coordinador está verificando la entrega.",
				),
			),
		);
	if (draft)
		details.append(
			el(
				"p",
				"quiet",
				t(
					"Agents share this workspace. Providers receive assignments and verified dependencies and may use your quota.",
					"Cada proveedor recibirá su encargo y puede consumir cuota.",
				),
			),
		);
	if (editable) {
		for (const [i, t] of p.tasks.entries())
			if (t.state === "queued") details.append(taskCard(p, t, i + 1));
		const action = button(
			draft
				? t("Approve & run", "Aprobar y ejecutar")
				: t("Resume", "Reanudar"),
			() => change(p, { op: draft ? "approve" : "resume" }),
			"primary",
		);
		action.disabled = unsaved(p);
		details.append(action);
	}
	if (p.status === "approved" || p.status === "running")
		details.append(
			button(t("Pause next steps", "Pausar próximos pasos"), () =>
				change(p, { op: "pause" }),
			),
		);

	if (!["cancelled", "done"].includes(p.status)) {
		if (cancelling)
			details.append(
				row(
					button(
						t("Confirm cancellation", "Confirmar cancelación"),
						() => change(p, { op: "cancel" }),
						"danger",
					),
					button(
						t("Back", "Volver"),
						() => {
							cancelling = false;
							render();
						},
						"ghost",
					),
				),
			);
		else
			details.append(
				button(
					t("Cancel plan", "Cancelar plan"),
					() => {
						cancelling = true;
						render();
					},
					"ghost",
				),
			);
	}
	if (input?.id) {
		const restored = document.getElementById(
			input.id,
		) as HTMLInputElement | null;
		restored?.focus({ preventScroll: true });
		restored?.setSelectionRange(start ?? 0, end ?? 0);
	}
	window.scrollTo(0, y);
}
let generation = 0;
orca.plugin.on("crew.updated", ({ reset, room: changed }) => {
	if (changed) {
		if (changed === threadPlan) void readThread();
		return;
	}
	if (reset) {
		generation++;
		editor.replaceChildren();
		library = undefined;
		void loadLibrary();
		selected = "";
		focus = "";
		drafts.clear();
		openRows.clear();
		receive({ plans: [] });
	}
	void refresh();
});
// Orca may reclaim an idle worker and its file watcher while this frame stays open.
// Reconnect using only local Crew snapshots, without redrawing unchanged controls.
function reconnect() {
	if (!document.hidden && !simultaneous) {
		void refresh(true);
		void readThread();
	}
}
document.addEventListener("visibilitychange", reconnect);
window.addEventListener("pageshow", reconnect);
setInterval(reconnect, 15000);
render();
void checkSetup();
void loadLibrary();
void refresh();
