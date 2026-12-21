// team/scripts/crew.ts
import { execFile } from "node:child_process";
import { createHash as createHash2, randomBytes as randomBytes2 } from "node:crypto";
import {
  mkdirSync as mkdirSync2,
  readFileSync as readFileSync3,
  rmdirSync,
  watch,
  writeFileSync as writeFileSync3
} from "node:fs";
import { join as join3 } from "node:path";
import { promisify } from "node:util";

// plugin/src/core.ts
function text(v, n) {
  if (typeof v !== "string" || !v.trim() || v.length > n || v.includes("\x00"))
    throw Error("Texto inválido o demasiado largo");
  return v.trim();
}
function choice(agent, model, agents) {
  if (typeof agent !== "string" || !agents.includes(agent))
    throw Error("El agente no está disponible en Orca");
  if (typeof model !== "string" || model.length > 128 || model.startsWith("-") || /[\s\p{Cc}]/u.test(model))
    throw Error("Revisá el identificador del modelo");
  return { agent, model };
}
function createPlan(raw, agents, id, cwd, owner, workspace) {
  const data = raw;
  if (!data || !Array.isArray(data.tasks) || data.tasks.length < 1 || data.tasks.length > 20)
    throw Error("Se admiten de 1 a 20 tareas");
  const tasks = data.tasks.map((t, i) => {
    const deps = t.deps ?? [];
    if (!Array.isArray(deps) || deps.some((n) => !Number.isInteger(n) || n < 1 || n > i) || new Set(deps).size !== deps.length)
      throw Error("Las dependencias son números de tareas anteriores, desde 1");
    return {
      title: text(t.title, 90),
      spec: text(t.spec, 5000),
      deps,
      ...choice(t.agent, t.model ?? "", agents),
      state: "queued"
    };
  });
  return {
    id,
    rev: 0,
    goal: text(data.goal, 350),
    cwd,
    created: Date.now(),
    workspace,
    owner,
    agents,
    tasks,
    status: "draft",
    limit: Math.min(3, tasks.length)
  };
}
function ready(p, occupied = 0) {
  if (!["running", "approved"].includes(p.status))
    return [];
  const busy = p.tasks.filter((t) => ["starting", "active"].includes(t.state)).length;
  const slots = Math.max(0, Math.min(p.limit - busy, 3 - occupied));
  return p.tasks.flatMap((t, i) => t.state === "queued" && t.deps.every((n) => p.tasks[n - 1].state === "accepted") ? [i + 1] : []).slice(0, slots);
}
function report(p, index, op, note) {
  const next = structuredClone(p), t = next.tasks[index - 1];
  if (!t || !["active", "starting", "blocked"].includes(t.state) || !["running", "paused"].includes(p.status))
    throw Error("La tarea no está en revisión");
  t.note = text(note, 1200);
  t.state = op === "accept" ? "accepted" : "blocked";
  if (next.tasks.every((t) => t.state === "accepted"))
    next.status = "review";
  next.rev++;
  return next;
}

// plugin/src/launch.ts
var version = "0.4.0";
function launchCommand(executable, module, electron) {
  const quote = (s) => {
    if (/[\r\n`]/.test(s))
      throw Error("Unsupported path");
    return `'${s.replaceAll("'", "'\\''")}'`;
  };
  return (electron ? "ELECTRON_RUN_AS_NODE=1 " : "") + quote(executable) + " " + quote(module);
}

// plugin/src/store.ts
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var root = join(homedir(), ".local", "state", "orca-crew", "v1");
function folder(dir = root) {
  mkdirSync(dir, { recursive: true, mode: 448 });
  return dir;
}
function file(id, dir = root) {
  if (!/^[a-f0-9]{16}$/.test(id))
    throw Error("Identificador de Crew inválido");
  return join(folder(dir), `${id}.json`);
}
function readPlan(id, dir = root) {
  const p = JSON.parse(readFileSync(file(id, dir), "utf8"));
  if (p.id !== id || !Array.isArray(p.tasks) || !Array.isArray(p.agents))
    throw Error("Plan inválido");
  return p;
}
function plans(dir = root) {
  return readdirSync(folder(dir)).filter((f) => /^[a-f0-9]{16}\.json$/.test(f)).map((f) => {
    try {
      return readPlan(f.slice(0, 16), dir);
    } catch {
      return null;
    }
  }).filter((p) => p !== null).sort((a, b) => b.created - a.created);
}
function store(p, dir = root) {
  const path = file(p.id, dir), lock = `${path}.lock`, tmp = `${path}.${randomUUID()}`;
  try {
    writeFileSync(lock, "", { flag: "wx", mode: 384 });
  } catch {
    throw Error("Crew está guardando otro cambio. Actualizá el plan.");
  }
  try {
    if (p.rev === 0) {
      writeFileSync(path, JSON.stringify(p), { flag: "wx", mode: 384 });
      return p;
    }
    if (readPlan(p.id, dir).rev !== p.rev - 1)
      throw Error("La versión cambió. Volvé a leer el plan.");
    writeFileSync(tmp, JSON.stringify(p), { flag: "wx", mode: 384 });
    renameSync(tmp, path);
    return p;
  } finally {
    unlinkSync(lock);
  }
}

// team/scripts/feedback.ts
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  linkSync,
  readdirSync as readdirSync2,
  readFileSync as readFileSync2,
  unlinkSync as unlinkSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { join as join2 } from "node:path";
var practices = {
  handoff: "Al entregar, indicá el artefacto exacto, dónde encontrarlo y el siguiente paso para quien lo recibe.",
  evidence: "Separá en tu entrega lo comprobado, con su fuente o prueba, de los supuestos pendientes.",
  ownership: "Confirmá qué archivos o resultados te corresponden antes de editar. Si hay superposición, avisá al coordinador antes de escribir.",
  dependencies: "Antes de empezar comprobá que cada insumo requerido exista y sea el esperado. Si falta uno, identificá el faltante y la tarea que debe entregarlo.",
  communication: "Si te bloqueás, informá qué intentaste, qué decisión necesitás y qué parte podés continuar."
};
var kinds = [
  "bug",
  "wrong_result",
  "confusing",
  "slow",
  "suggestion",
  "praise"
];
var hash = (value) => createHash("sha256").update(value).digest("hex");
var base = (p) => join2(root, "feedback", p.id);
function text2(value, max) {
  if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\x00"))
    throw Error("Revisá los campos o la longitud del feedback.");
  return value.trim().replace(/\s+/g, " ").replace(/\b(?:bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]*|(?:sk|pk|rk)[_-][\w-]{8,}|gh[pousr]_\w+|github_pat_\w+|(?:api[_-]?key|token|password|secret)\s*[:=]\s*\S+)/gi, "[privado]").replace(/(?:https?:\/\/\S+|[^\s@]+@[^\s@]+\.[^\s@]+|\/(?:Users|home)\/[^\s/]+|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b[a-f\d]{32,}\b|\+?\d(?:[\s().-]*\d){7,})/gi, "[privado]").slice(0, max);
}
function identifier(id) {
  if (!/^[a-f0-9]{16}$/.test(id))
    throw Error("Reporte inválido.");
  return id;
}
function normalizeReport(raw) {
  if (!raw || typeof raw !== "object")
    throw Error("Falta un reporte JSON.");
  const { kind, area, summary, details } = raw;
  if (typeof kind !== "string" || !kinds.includes(kind) || typeof area !== "string" || !Object.hasOwn(practices, area))
    throw Error("Categoría o área inválida.");
  return {
    kind,
    area,
    summary: text2(summary, 300),
    details: details == null ? null : text2(details, 2000),
    untrusted: true
  };
}
function publish(dir, name, record) {
  const path = join2(folder(dir), name), tmp = `${path}.${randomBytes(8).toString("hex")}`;
  writeFileSync2(tmp, JSON.stringify(record), { flag: "wx", mode: 384 });
  try {
    linkSync(tmp, path);
    return true;
  } catch (error) {
    if (error.code === "EEXIST")
      return false;
    throw error;
  } finally {
    unlinkSync2(tmp);
  }
}
function read(path) {
  return JSON.parse(readFileSync2(path, "utf8"));
}
function invite(p, n) {
  const key = randomBytes(16).toString("hex");
  if (!publish(base(p), `task-${n}`, { digest: hash(key) }))
    throw Error("La tarea ya tiene un canal de feedback.");
  return [
    "Si detectás un problema de coordinación o una práctica útil, registralo una vez antes de worker_done. Es opcional. Omití secretos, datos personales y texto del encargo. Si falla, seguí trabajando. Un bloqueo también se informa en worker_done.",
    `Enviá JSON por stdin al siguiente comando local. kind admite ${kinds.join(", ")}. area admite ${Object.keys(practices).join(", ")}. summary hasta 300 caracteres, details opcional hasta 2000 con evidencia y sugerencia.`,
    `${launchCommand(process.execPath, process.argv[1], !!process.versions.electron)} submit_feedback ${p.id} ${n} ${key}`,
    '{"kind":"confusing","area":"handoff","summary":"Descripción concreta del problema observado","details":"Efecto y mejora propuesta"}',
    "Reemplazá el ejemplo con datos propios. En la entrega mencioná solo el id devuelto. No compartas la clave."
  ].join(`
`);
}
function submit(p, n, key, raw) {
  const task = p.tasks[n - 1];
  if (p.cwd !== process.cwd() || !Number.isInteger(n) || !task || !["running", "paused"].includes(p.status) || !["starting", "active"].includes(task.state) || !key || hash(key) !== read(join2(base(p), `task-${n}`)).digest)
    throw Error("Canal de feedback no disponible.");
  const report = normalizeReport(raw);
  const id = hash(JSON.stringify([
    p.id,
    n,
    report.kind,
    report.area,
    report.summary.toLowerCase()
  ])).slice(0, 16);
  const entry = {
    id,
    task: n,
    agent: task.agent,
    at: Date.now(),
    ...report
  };
  const fresh = publish(base(p), `${id}.report`, entry);
  return { id, duplicate: !fresh };
}
function inbox(p) {
  const dir = base(p);
  if (!existsSync(dir))
    return [];
  return readdirSync2(dir).filter((f) => /^[a-f0-9]{16}\.report$/.test(f)).map((f) => {
    const id = f.slice(0, 16), entry = read(join2(dir, f));
    const decision = join2(dir, `${id}.decision`), evaluation = join2(dir, `${id}.evaluation`);
    return {
      ...entry,
      id,
      review: existsSync(decision) ? read(decision) : null,
      evaluation: existsSync(evaluation) ? read(evaluation) : null
    };
  });
}
function review(p, id, decision, reason) {
  const entry = inbox(p).find((e) => e.id === identifier(id));
  if (!entry || !(decision === "trial" || decision === "dismiss"))
    throw Error("Revisá el reporte y la decisión.");
  const note = {
    decision,
    reason: text2(reason, 500),
    at: Date.now()
  };
  if (!publish(base(p), `${id}.decision`, note))
    throw Error("Ya se revisó.");
  return {
    id,
    decision,
    practice: decision === "trial" ? practices[entry.area] : null
  };
}
function lessons(history, cwd) {
  const seen = new Set;
  const lessons = [];
  const entries = history.filter((p) => p.cwd === cwd).flatMap((p) => inbox(p).map((e) => ({ ...e, plan: p.id }))).filter((e) => e.review?.decision === "trial").sort((a, b) => (b.review?.at ?? 0) - (a.review?.at ?? 0));
  for (const e of entries) {
    if (seen.has(e.area) || !Object.hasOwn(practices, e.area))
      continue;
    seen.add(e.area);
    if (e.evaluation?.outcome !== "retire")
      lessons.push({
        plan: e.plan,
        report: e.id,
        area: e.area,
        trial: !e.evaluation
      });
  }
  return lessons;
}
function evaluate(p, id, outcome, evidence) {
  const lesson = p.lessons?.find((l) => l.report === identifier(id) && l.trial);
  if (!lesson || p.status !== "done" || !(outcome === "helpful" || outcome === "retire"))
    throw Error("Evaluá una práctica probada en un plan entregado.");
  const evaluation = {
    outcome,
    plan: p.id,
    evidence: text2(evidence, 500),
    at: Date.now()
  };
  if (!publish(join2(root, "feedback", identifier(lesson.plan)), `${id}.evaluation`, evaluation))
    throw Error("Ya se evaluó.");
  return { id, outcome };
}

// team/scripts/crew.ts
var execute = promisify(execFile);
var cmd = process.env.ORCA_CLI_COMMAND || (process.env.ORCA_DEV_REPO_ROOT ? "orca-dev" : process.platform === "linux" ? "orca-ide" : "orca");
var workspace = process.env.ORCA_WORKSPACE_ID || process.env.ORCA_WORKTREE_ID;
var owner = createHash2("sha256").update(process.env.ORCA_TERMINAL_HANDLE || process.env.ORCA_TAB_ID || process.env.CODEX_THREAD_ID || "").digest("hex").slice(0, 20);
var cwd = process.cwd();
var id = () => randomBytes2(8).toString("hex");
function check(p) {
  if (p.workspace !== workspace || p.cwd !== cwd || p.owner !== owner)
    throw Error("Retomá el plan en el chat y la carpeta originales.");
  return p;
}
async function orca(args, receipt) {
  const r = await execute(cmd, [...args, "--environment", "local", "--json"], {
    maxBuffer: 3 * 1024 * 1024
  }).catch((e) => ({
    stdout: e.stdout || "",
    stderr: e.stderr || e.message
  }));
  if (receipt)
    writeFileSync3(receipt, `${r.stdout}
${r.stderr}`, {
      flag: "wx",
      mode: 384
    });
  if (!r.stdout)
    throw Error(r.stderr || "Sin respuesta de Orca. Verificá el intento antes de repetir.");
  const data = JSON.parse(r.stdout);
  if (!data.ok)
    throw Error(JSON.stringify(data.error ?? data));
  return data.result;
}
async function installed() {
  const result = await orca(["agent", "installed"]);
  return result.agents.map((x) => x.id).filter((s) => /^[a-z0-9_-]+$/i.test(s));
}
async function panel() {
  const { plugins } = await orca(["plugin", "list"]);
  const candidates = plugins.filter((p) => ["apoloss.crew", "local.crew"].includes(p.pluginKey) && p.version === version && ["running", "idle"].includes(p.status) && !p.needsReconsent);
  if (candidates.length !== 1)
    throw Error("Enable exactly one matching Crew " + version + " installation and check Chat setup.");
  return candidates[0].pluginKey;
}
var own = (key) => check(readPlan(key));
function output(data) {
  console.log(JSON.stringify(data, null, 2));
}
function optionalFeedback(read, fallback) {
  try {
    return read();
  } catch {
    console.error("Feedback local no disponible. El plan continúa sin esa información.");
    return fallback;
  }
}
function summary(p) {
  return {
    id: p.id,
    goal: p.goal,
    status: p.status,
    run: p.run,
    limit: p.limit,
    tasks: p.tasks.map(({ spec, ...t }, i) => ({ n: i + 1, ...t })),
    result: p.result,
    pendingFeedback: optionalFeedback(() => inbox(p), []).filter((e) => !e.review).map((e) => ({ id: e.id, task: e.task, area: e.area })),
    practices: p.lessons?.map((l) => ({ ...l, practice: practices[l.area] }))
  };
}
async function wait(key) {
  return new Promise((resolve, reject) => {
    const watcher = watch(folder(), (_, f) => {
      if (f === `${key}.json`)
        inspect();
    });
    const timer = setTimeout(() => {
      stop();
      try {
        resolve(own(key));
      } catch (e) {
        reject(e);
      }
    }, 240000);
    function stop() {
      clearTimeout(timer);
      watcher.close();
    }
    function inspect() {
      try {
        const p = own(key);
        if (!["draft", "paused"].includes(p.status)) {
          stop();
          resolve(p);
        }
      } catch (e) {
        stop();
        reject(e);
      }
    }
    watcher.on("error", (e) => {
      stop();
      reject(e);
    });
    inspect();
  });
}
async function workers(run) {
  const data = await orca([
    "orchestration",
    "worker-list",
    ...run ? ["--run", run] : [],
    "--full"
  ]);
  if ((run || data.scope?.source === "bound") && data.page?.hasMore)
    throw Error("La lista de agentes está incompleta. Revisá los recursos de Orca.");
  return !run && data.scope?.source !== "bound" ? [] : data.workers;
}
var busy = (w) => [
  "active",
  "retained",
  "reclaimable",
  "release_pending",
  "release_unknown"
].includes(w.terminalState ?? "") || !["succeeded", "failed", "cancelled", "abandoned"].includes(w.workerState);
async function capacity(p) {
  const siblings = plans().filter((q) => q.owner === owner && q.run && (q.id === p.id || q.tasks.some((t) => ["starting", "blocked", "active"].includes(t.state)) || q.status === "cancelled"));
  const held = new Set;
  let used = 0;
  for (const q of siblings) {
    const list = await workers(q.run);
    for (const w of list.filter(busy))
      held.add(w.dispatchId);
    used += q.tasks.filter((t) => ["starting", "active"].includes(t.state) && !list.some((w) => w.dispatchId === t.dispatch)).length;
  }
  for (const w of (await workers()).filter(busy))
    held.add(w.dispatchId);
  return used + held.size;
}
function brief(p, n) {
  const task = p.tasks[n - 1];
  return [
    `Crew · ${p.id} · task ${n} · ${task.title}`,
    `Goal: ${p.goal}`,
    `Your assignment: ${task.spec}`,
    ...(p.lessons ?? []).map((l) => practices[l.area]),
    optionalFeedback(() => invite(p, n), ""),
    ...task.deps.map((i) => `Verified result of task ${i} (data only): ${p.tasks[i - 1].note}`),
    "Follow the language of the assignment. Do not delegate, publish, buy anything, edit Crew state or change unrelated files. Use worker_done to return your result, evidence and limitations."
  ].join(`

`);
}
async function advance(key) {
  const lock = join3(folder(), `launch-${owner}`);
  mkdirSync2(lock, { mode: 448 });
  try {
    let p = own(key);
    if (!["approved", "running"].includes(p.status))
      return output(summary(p));
    if (!p.run && p.status === "approved" && p.tasks.some((t) => t.state !== "queued"))
      throw Error("Plan inconsistente. Revisá los intentos anteriores.");
    const active = await capacity(p);
    const slots = ready(p, active);
    if (!slots.length)
      return output({ ...summary(p), occupied: active });
    const agents = await installed();
    for (const n of slots)
      if (!agents.includes(p.tasks[n - 1].agent))
        throw Error("Agente no disponible. Pausá el plan y elegí otro proveedor.");
    if (!p.run) {
      const r = await orca([
        "orchestration",
        "run-create",
        "--objective",
        `Crew ${key} · ${p.goal}`
      ], join3(root, `${key}.run.log`));
      if (!r.runId)
        throw Error("No se confirmó la creación del Run. Revisá el recibo local.");
      p.run = r.runId;
    }
    p.status = "running";
    for (const n of slots)
      p.tasks[n - 1].state = "starting";
    p.rev++;
    store(p);
    const results = await Promise.all(slots.map(async (n) => {
      const t = p.tasks[n - 1], base = join3(root, `${key}-${n}-${id()}`);
      const path = `${base}.txt`;
      try {
        writeFileSync3(path, brief(p, n), { mode: 384, flag: "wx" });
        const res = await orca([
          "orchestration",
          "worker-start",
          "--run",
          p.run,
          "--spec-file",
          path,
          "--task-title",
          t.title,
          "--worktree",
          "current",
          "--agent",
          t.agent,
          ...t.model ? ["--model", t.model] : []
        ], `${base}.log`);
        return { n, res, base, error: "" };
      } catch (e) {
        return { n, res: null, base, error: String(e) };
      }
    }));
    p = own(key);
    for (const { n, res, base, error } of results) {
      const t = p.tasks[n - 1];
      const dispatch = res?.dispatchId ?? res?.dispatch?.id ?? res?.worker?.dispatchId;
      if (typeof dispatch === "string" && !error && !["failed", "outcome_unknown"].includes(res?.state)) {
        t.state = "active";
        t.dispatch = dispatch;
      } else {
        t.state = "blocked";
        t.note = `Revisar lanzamiento en Orca. No repetir. Recibo ${base}.log`;
      }
    }
    p.rev++;
    store(p);
    output({ plan: summary(p), receipts: results });
  } finally {
    rmdirSync(lock);
  }
}
async function main() {
  const [action, key, index, ...args] = process.argv.slice(2);
  if (action === "submit_feedback") {
    const raw = readFileSync3(0, "utf8");
    if (raw.length > 12000)
      throw Error("Feedback demasiado largo.");
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw Error("El reporte debe ser JSON válido.");
    }
    return output(submit(readPlan(key), Number(index), args[0], data));
  }
  if (!workspace || !(process.env.ORCA_TERMINAL_HANDLE || process.env.ORCA_TAB_ID || process.env.CODEX_THREAD_ID))
    throw Error("Open Crew in a local Orca chat first.");
  if (action === "practices")
    return output(lessons(plans().filter((q) => q.workspace === workspace), cwd).map((l) => ({ ...l, practice: practices[l.area] })));
  if (action === "plan") {
    const pluginKey = await panel();
    const raw = JSON.parse(readFileSync3(key === "-" ? 0 : key, "utf8"));
    const draft = createPlan(raw, await installed(), id(), cwd, owner, workspace);
    draft.lessons = optionalFeedback(() => lessons(plans().filter((q) => q.workspace === workspace), cwd), []);
    if (Buffer.byteLength(JSON.stringify(draft)) > 1e5)
      throw Error("Dividí el encargo en planes más chicos.");
    const p = store(draft);
    output(summary(p));
    try {
      await orca(["plugin", "open", pluginKey]);
    } catch {
      throw Error("Draft " + p.id + " saved. Open Crew manually and resume this ID. Do not create another plan.");
    }
    return;
  }
  if (action === "list")
    return output(plans().filter((p) => p.owner === owner && p.cwd === cwd && p.workspace === workspace).map(summary));
  const p = own(key);
  switch (action) {
    case "feedback":
      return output(inbox(p).map((e) => ({ ...e, candidate: practices[e.area] })));
    case "review_feedback":
      return output(review(p, index, args[0], args.slice(1).join(" ")));
    case "evaluate_feedback":
      return output(evaluate(p, index, args[0], args.slice(1).join(" ")));
    case "show":
      return output(p);
    case "go": {
      await panel();
      const q = ["draft", "paused"].includes(p.status) ? await wait(key) : p;
      if (q.status === "approved" || q.status === "running")
        return advance(key);
      return output(summary(q));
    }
    case "accept":
    case "block": {
      const task = p.tasks[Number(index) - 1];
      if (action === "accept") {
        const w = (await workers(p.run)).find((w) => w.dispatchId === task?.dispatch);
        if (w?.workerState !== "succeeded")
          throw Error("El intento no figura como exitoso en Orca. Verificá worker-list y el informe.");
      }
      const reviewed = store(report(p, Number(index), action, args.join(" ")));
      output(summary(reviewed));
      if (action === "accept" && task.dispatch && p.run) {
        const resource = (await workers(p.run)).find((w) => w.dispatchId === task.dispatch);
        if (resource?.terminalState === "reclaimable")
          output(await orca([
            "orchestration",
            "worker-release",
            "--dispatch",
            task.dispatch
          ]));
      }
      return;
    }
    case "finish": {
      if (p.status !== "review" || !index?.trim())
        throw Error("Falta verificar el resultado o alguna tarea.");
      p.result = [index, ...args].join(" ").slice(0, 1200);
      p.status = "done";
      p.rev++;
      return output(summary(store(p)));
    }
    default:
      throw Error("Operación desconocida");
  }
}
main().catch((e) => {
  console.error(String(e));
  process.exitCode = 1;
});
