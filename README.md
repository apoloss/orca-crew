# Crew for Orca

Plan work in a local chat, choose an agent for each task and watch your team in a pixel office. The original chat checks each result before the next task can start.

[Instalación en español](#en-español) · [Latest release](https://github.com/apoloss/orca-crew/releases/latest) · [Report a problem](https://github.com/apoloss/orca-crew/issues)

![Two agents working in Crew while the rest of the office sleeps](media/cover.png)

## Install

**Public beta for macOS and Orca desktop 1.4.316 or later.** Use a local workspace with Codex or Claude and at least one authenticated agent. You can use the same provider for several tasks. Providers use your own quota.

1. In Orca, open **Settings → Plugins** and enable plugins. Choose **Add plugin → From a Git URL**. Paste the repository URL below.
2. Review the publisher **apoloss** and the requested access, then install Crew.
3. Open **Crew → Chat setup** in the sidebar. Review the destination and choose **Install** beside Codex or Claude. This adds a global skill for that client. The panel shows **✓ Installed** and closes automatically. Reopen **Chat setup** to connect another client.
4. Open a **new local chat** in your project. Try the example below. Use `$crew` in Codex or `/crew` in Claude when available.

```text
https://github.com/apoloss/orca-crew
```

> Use Crew with two agents. Have one summarize the README and the other check its setup instructions against this repository. Read only. Give me three findings with sources.

Review the goal, project, task instructions, dependencies and providers. Set one to three parallel workers, optionally enter exact model IDs and press **Approve & run**. Keep the chat open. If the four-minute approval window expires, say **resume Crew** in that same chat.

## Teams and conversations

Every workspace includes **Crew**, a default team with a researcher, builder and reviewer. Apply it to any draft using your existing providers or select **Customize** in **Teams** to save a copy. Pick Engineering, Product, Marketing, Startup or Research as a starting point, or build a team from scratch. Save up to 12 members per team. Set their names, roles, personalities, instructions, looks and optional provider and model. Leaving the provider unset keeps the original task selection.

Apply the team to a draft or ask for it by name in chat. Profiles repeat in order when there are more tasks than members. Choose a different member on any task before approving. Restoring the original assignments removes the preset. Editing or deleting a team leaves existing plans intact.

**Enable team chat** is off by default. Switch it on in the draft to let these workers ask one another for help, answer, propose ideas and challenge assumptions. Scroll through **Team chat** below the office to read earlier messages. Select a sender to focus their seat. The last message appears over the speaker.

- Mail is asynchronous. Workers check their local inbox at the start, during handoff and before reporting. A note does not wake a finished worker or guarantee a reply. Use task dependencies for required inputs.
- Workers can send up to six messages of 300 characters each. A decision request uses Orca's native question flow to reach the coordinator, who can ask you in the original chat. A failed delivery stays marked for review.
- The panel and coordinator can read the entire thread, including direct notes. Providers can receive role instructions, messages addressed to them and team discussions. Keep private data out of profiles and messages. No message can approve a task or unlock dependencies.

<p>
<img src="media/team.png" width="300" alt="An example team with a custom research profile and pixel portraits">
<img src="media/chat.png" width="300" alt="Office with three workers and a simulated conversation">
</p>

## How it works

<img align="right" src="media/office.gif" alt="Simulated Crew session with a worker requesting attention" width="260">

- **Plan** up to 20 tasks. Dependent tasks wait for verified results. Review [an example plan](media/planMode.png).
- **Follow** a task by selecting its character. Sleeping seats include queued and completed work. A red exclamation mark indicates a [blocked task](media/block.png). The office shows Crew plans in the focused workspace.
- **Pause or cancel** to prevent future batches. Tasks already starting or running can continue. To stop one, ask the original chat to stop that specific worker.
- **Verify** results in the original chat. If a launch is uncertain, ask the coordinator to check its receipt before taking further action. Avoid creating a duplicate plan.
- **Improve** handoffs with optional local worker feedback. The coordinator reviews suggestions and can try a predefined practice in a later plan in that directory.

<br clear="right">

## En español

Beta para macOS con Orca 1.4.316 o posterior. Necesitás un chat local de Codex o Claude y al menos un agente con sesión iniciada y cuota disponible.

1. En **Settings → Plugins → Add plugin → From a Git URL**, pegá `https://github.com/apoloss/orca-crew`. Revisá los permisos e instalá Crew.
2. Abrí **Crew → Español → Configurar chat**. Revisá la ruta y elegí **Instalar** para Codex o Claude. El panel muestra **✓ Instalado** y se cierra solo. Volvé a **Configurar chat** para conectar el otro cliente.
3. Abrí un chat nuevo en el proyecto. Probá con **$crew** en Codex o **/crew** en Claude.

> Usá Crew con dos agentes. Que uno resuma el README y el otro compruebe las instrucciones de instalación. Solo lectura. Devolveme tres conclusiones con fuentes.

Revisá los encargos y proveedores antes de pulsar **Aprobar y ejecutar**. Los agentes comparten la carpeta y consumen cuota de tus cuentas. Mantené el chat abierto. Si pasan cuatro minutos, escribí **seguí con Crew** en ese chat. Pausar o cancelar frena los próximos envíos. Pedí detener cada tarea activa por separado.

En **Equipos** siempre tenés **Crew** para investigación, desarrollo y revisión. Podés aplicarlo a un borrador, personalizar una copia, crear perfiles propios o partir de cinco plantillas. Guardá el equipo, pulsá **Listo** y elegí **Aplicar equipo** en un borrador. Ajustá los roles antes de aprobar. Los cambios posteriores en la plantilla se aplican a planes futuros.

**Activar chat del equipo** habilita mensajes entre proveedores para ese plan. En **Chat del equipo**, debajo de la oficina, podés ver pedidos de ayuda, respuestas, ideas y objeciones. Los mensajes se leen durante el trabajo y no reactivan tareas terminadas. Las decisiones se consultan al coordinador del chat original.

## Access and data

Crew uses Orca's **trusted worker** profile. The worker runs as your OS user with full local access. The **workspace:read** capability lets Crew identify the focused workspace and react to changes. The panel filters plans by workspace. Anyone running code under your OS account may have access to the same files.

The chat helper uses the local Orca CLI. Agents share the current workspace. Give simultaneous writers different files. Each selected provider can receive your goal, that worker's instructions, reviewed practices and verified dependency summaries, plus any files its agent can read. Review these assignments and provider permissions before approving. Keep secrets out of plans.

Crew stores team profiles, chat history, plans, plaintext task briefs, receipts and optional feedback under `~/.local/state/orca-crew/v1/`. It does not send analytics. Feedback masking is best effort. Data stays until you remove it. Never include real private plans or receipts in public issues.

## Updates and removal

Update through Orca, then open **Chat setup**. If **Update** appears, select it and start a new chat once you see **✓ Installed**. A moved plugin can invalidate the old helper path. The skill points to the helper bundled with that release. Existing unrelated skills, symlinks and edited files are protected.

If you uninstall Crew, check the skill files for the clients you connected. Crew writes to `~/.agents/skills/crew/SKILL.md` (shared skill discovery including Codex) and `~/.claude/skills/crew/SKILL.md` (Claude). Other clients reading those folders may also see the skill. Removing the plugin leaves these files and local data in place. After all workers stop, you can manually remove Crew’s skill files. Check their contents first to preserve any custom edits.

## Compatibility and development

The panel supports English and Spanish. Some coordinator diagnostics are in Spanish. Windows, Linux, WSL and remote hosts have not been validated. The examples use simulated data. The team and chat screenshots use a simulated Spanish-language plan. Offline tests exercise the built coordinator with a fake Orca CLI, a mock worker host and Chrome. They do not establish compatibility with every agent or account.

For development use Bun 1.4.4, the Orca CLI and Chrome. For a nonstandard Chrome location set `CREW_CHROME`. The release includes readable JavaScript generated from `team/scripts/crew.ts`. Regenerate it whenever the helper or its imports change.

```sh
bun install --frozen-lockfile
orca plugin types .
bun type-check
bun lint:fix
bun run build
bun run test:affected
git diff --exit-code -- runtime/crew.mjs
```

Inspect a clean checkout before installing dependencies. Orca rejects symlinks in plugin content, including those inside a local node_modules folder.

```sh
orca plugin validate .
orca plugin inspect .
orca plugin release-entry .
```

Independent community plugin. [MIT license](LICENSE).
