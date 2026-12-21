import { portrait } from "./art.ts";
import { nameOf } from "./core.ts";
import { button, el, row, select } from "./elements.ts";
import {
	defaultTeam,
	type Library,
	type LibraryEdit,
	starter,
	type Team,
	templates,
} from "./teams.ts";

export function avatar(style: number) {
	const pic = el("canvas", "avatar");
	pic.width = 26;
	pic.height = 26;
	const pen = pic.getContext("2d");
	if (pen) portrait(pen, style);
	return pic;
}
export function editTeams(
	host: HTMLElement,
	initial: Library,
	agents: string[],
	t: (en: string, es: string) => string,
	done: (lib: Library) => void,
) {
	let lib = initial;
	const alert = el("p", "notice");
	alert.setAttribute("role", "alert");
	const panel = el("div", "stack");
	host.replaceChildren(panel, alert);
	const title = t("Teams", "Equipos");
	async function save(action: LibraryEdit) {
		host.inert = true;
		try {
			lib = await orca.plugin.request("crew.teams", action);
			list();
		} catch (e) {
			alert.textContent = String(e);
		} finally {
			host.inert = false;
		}
	}
	function list() {
		alert.textContent = "";
		const builtin = defaultTeam(lib.teams);
		const roster = el("div", "faces");
		const roles = [
			t("Researcher", "Investigación"),
			t("Builder", "Desarrollo"),
			t("Reviewer", "Revisión"),
		];
		for (const member of builtin.members) {
			const pic = avatar(member.style);
			pic.title = member.name;
			roster.append(pic);
		}
		const preset = el("article", "task stack");
		preset.append(
			row(
				el("strong", "", builtin.name),
				el("span", "tag success", t("Default", "Predeterminado")),
			),
			row(
				roster,
				button(
					t("Customize", "Personalizar"),
					() => {
						const copy = structuredClone(builtin);
						copy.name = t("My Crew", "Mi equipo");
						for (const m of copy.members) m.role = roles[m.style];
						form(copy, null, 0);
					},
					"ghost",
				),
			),
			el("p", "quiet", roles.join(" · ")),
		);
		const create = select(
			t("Template", "Plantilla"),
			["", ...Object.keys(templates)],
			(v) => v || t("Start from a template…", "Elegí una plantilla…"),
			"",
			(v) => {
				if (v) {
					const team = starter(v as keyof typeof templates);
					const roles: Record<string, string> = {
						Architect: "Arquitectura",
						Backend: "Backend",
						Frontend: "Frontend",
						QA: "Calidad",
						"Product Manager": "Producto",
						Researcher: "Investigación",
						Designer: "Diseño",
						Copywriter: "Redacción",
						"Creative Director": "Dirección creativa",
						Analyst: "Análisis",
						Critic: "Crítica",
						Verifier: "Verificación",
					};
					for (const member of team.members)
						member.role = t(member.role, roles[member.role] ?? member.role);
					form(team, null, 0);
				}
			},
		);
		panel.replaceChildren(
			row(
				el("h2", "", title),
				button(t("Done", "Listo"), () => done(lib), "ghost"),
			),
			el(
				"p",
				"quiet",
				t(
					"Saved in this workspace. A plan keeps its own copy.",
					"Guardados en este proyecto. Cada plan conserva su copia.",
				),
			),
			preset,
			create,
			button(
				t("New team", "Nuevo equipo"),
				() =>
					form(
						{
							name: "",
							members: [
								{ ...starter("Engineering").members[0], name: "", role: "" },
							],
						},
						null,
						0,
					),
				"primary",
			),
		);
		for (const team of lib.teams) {
			const card = el("article", "task stack");
			const faces = el("div", "faces");
			for (const member of team.members) {
				const a = avatar(member.style);
				a.title = `${member.name} · ${member.role}`;
				faces.append(a);
			}
			const remove = button(
				t("Delete", "Eliminar"),
				() => {
					card.replaceChildren(
						el("strong", "", `${t("Delete ", "¿Eliminar ") + team.name}?`),
						row(
							button(t("Back", "Volver"), list),
							button(
								t("Delete team", "Eliminar equipo"),
								() =>
									save({
										op: "delete",
										scope: lib.scope,
										rev: lib.rev,
										name: team.name,
									}),
								"danger",
							),
						),
					);
				},
				"ghost danger",
			);
			card.append(
				row(
					el("strong", "", team.name),
					button(
						t("Edit", "Editar"),
						() => form(structuredClone(team), team.name, 0),
						"ghost",
					),
				),
				faces,
				el("p", "quiet", team.members.map((m) => m.role).join(" · ")),
				remove,
			);
			panel.append(card);
		}
	}
	function form(team: Team, previous: string | null, i: number) {
		alert.textContent = "";
		const m = team.members[i];
		const field = (
			label: string,
			value: string,
			max: number,
			update: (s: string) => void,
			multi = false,
		) => {
			const wrap = el("label", "quiet", label),
				input = multi ? el("textarea") : el("input");
			input.value = value;
			input.maxLength = max;
			input.oninput = () => update(input.value);
			wrap.append(input);
			return wrap;
		};
		const name = field(
			t("Team name", "Nombre del equipo"),
			team.name,
			42,
			(v) => {
				team.name = v;
			},
		);
		const faces = el("div", "faces");
		team.members.forEach((member, n) => {
			const tab = button("", () => form(team, previous, n), "face");
			tab.setAttribute("aria-pressed", String(n === i));
			tab.setAttribute("aria-label", t("Member ", "Integrante ") + (n + 1));
			tab.title = member.name;
			tab.append(avatar(member.style));
			faces.append(tab);
		});
		const add = button("+", () => {
			team.members.push({
				name: "",
				role: "",
				persona: "",
				instructions: "",
				model: "",
				agent: "",
				style: team.members.length % 6,
			});
			form(team, previous, team.members.length - 1);
		});
		add.setAttribute("aria-label", t("Add member", "Agregar integrante"));
		add.disabled = team.members.length >= 12;
		faces.append(add);
		const card = el("article", "task stack");
		const remove = button(
			t("Remove member", "Quitar integrante"),
			() => {
				team.members.splice(i, 1);
				form(team, previous, Math.max(0, i - 1));
			},
			"ghost danger",
		);
		remove.disabled = team.members.length === 1;
		const styles = el("div", "faces");
		for (let n = 0; n < 6; n++) {
			const pick = button(
				"",
				() => {
					m.style = n;
					form(team, previous, i);
				},
				"face",
			);
			pick.setAttribute("aria-pressed", String(m.style === n));
			pick.setAttribute("aria-label", t("Look ", "Aspecto ") + (n + 1));
			pick.append(avatar(n));
			styles.append(pick);
		}
		const provider = el("label", "quiet", t("Provider", "Proveedor"));
		provider.append(
			select(
				t("Provider", "Proveedor"),
				[...new Set(["", ...agents, m.agent])],
				(v) => (v ? nameOf(v) : t("Use plan provider", "Usar el del plan")),
				m.agent,
				(v) => {
					m.agent = v;
					m.model = "";
					form(team, previous, i);
				},
			),
		);
		card.append(
			row(el("strong", "", t("Member ", "Integrante ") + (i + 1)), remove),
			row(
				field(t("Name", "Nombre"), m.name, 24, (v) => {
					m.name = v;
				}),
				field(t("Role", "Rol"), m.role, 48, (v) => {
					m.role = v;
				}),
			),
			el("span", "quiet", t("Appearance", "Aspecto")),
			styles,
			field(t("Personality", "Personalidad"), m.persona, 100, (v) => {
				m.persona = v;
			}),
			field(
				t("Role instructions", "Instrucciones del rol"),
				m.instructions,
				400,
				(v) => {
					m.instructions = v;
				},
				true,
			),
			provider,
		);
		if (m.agent)
			card.append(
				field(
					t("Model ID (optional)", "Modelo (opcional)"),
					m.model,
					128,
					(v) => {
						m.model = v;
					},
				),
			);
		panel.replaceChildren(
			row(
				el("h2", "", title),
				button(t("Discard", "Descartar"), list, "ghost"),
			),
			name,
			faces,
			card,
			button(
				t("Save team", "Guardar equipo"),
				() =>
					save({ scope: lib.scope, rev: lib.rev, op: "save", previous, team }),
				"primary",
			),
		);
	}
	list();
}
