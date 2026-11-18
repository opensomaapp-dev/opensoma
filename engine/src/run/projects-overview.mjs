import { existsSync, readFileSync, readdirSync } from "node:fs";
import { sharedProject } from "../lib/shared-project.mjs";
import { defaultTeamName } from "../team/build.mjs";
import { basename, join } from "node:path";
import { collectConsumption, localDay, summarize } from "./observability.mjs";
import { pendingQuestions } from "./questions.mjs";

/**
 * Resumen de un proyecto para la pantalla de inicio de opensoma, donde se comparan todos: consumo de IA de los últimos
 * días (tokens, llamadas, tiempo, créditos, por día y por herramienta), sesiones y tareas. Solo lee: la única
 * escritura es la caché de observabilidad del propio proyecto (la misma que usa el panel).
 */

/** ¿Sigue vivo ese proceso? (EPERM: existe, pero es de otro usuario) */
function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

/**
 * Trabajando de verdad: esperando la aprobación de la persona, o corriendo con el orquestador vivo. Una que quedó en
 * "running" con el proceso muerto se cortó (opensoma o la PC se cerraron): no cuenta como activa.
 */
const isActive = (s) => s.status === "waiting_approval" || ((s.status === "running" || s.status === "starting") && alive(s.pid));

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

/**
 * Quién está trabajando ahora en una sesión: los pasos que arrancaron y todavía no terminaron (con varios en paralelo,
 * más de uno), según su events.jsonl. Solo se lee para las sesiones activas.
 * @returns {{ role: string, tool: string, task: string|null, since: string }[]}
 */
export function workingNow(runDir) {
  let text = "";
  try {
    text = readFileSync(join(runDir, "events.jsonl"), "utf8");
  } catch {
    return [];
  }
  const open = new Map();
  for (const line of text.split("\n")) {
    // Rápido: la mayoría de las líneas son actividad de los agentes
    if (!line.includes('"step_started"') && !line.includes('"step_finished"') && !line.includes('"run_status"')) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === "step_started") open.set(e.step, { role: e.role, tool: e.tool, task: e.task ?? null, since: e.at });
    else if (e.type === "step_finished") open.delete(e.step);
    // La sesión se detuvo o se cortó: lo que quedaba abierto ya no trabaja
    else if (e.type === "run_status" && e.status !== "running") open.clear();
  }
  return [...open.values()];
}

/** Sesiones del proyecto (lo justo para la pantalla de inicio), las más nuevas primero. */
function projectRuns(root) {
  const dir = join(root, ".opensoma", "runs");
  if (!existsSync(dir)) return [];
  const out = [];
  for (const id of readdirSync(dir)) {
    const s = readJson(join(dir, id, "state.json"));
    if (!s) continue;
    const tasks = Object.values(s.tasks ?? {});
    const active = isActive(s);
    out.push({
      id,
      // Cortada: decía "running" pero ya no hay quien la trabaje
      status: s.status === "running" && !active ? "stopped" : s.status,
      active,
      team: s.team ?? null,
      title: String(s.order ?? id).split(/\r?\n/)[0].slice(0, 140),
      createdAt: s.createdAt,
      updatedAt: s.updatedAt ?? s.createdAt,
      tasksDone: tasks.filter((t) => t.status === "done").length,
      tasksTotal: tasks.length,
      // El equipo de la sesión (rol y herramienta) y la tarea del tablero del proyecto que trabaja: para el edificio de Pisos
      roles: (Array.isArray(s.teamSnapshot?.roles) ? s.teamSnapshot.roles : []).slice(0, 24).map((r) => ({ id: String(r.id), tool: r.tool ?? null })),
      projectTask: s.projectTask?.id ? { id: String(s.projectTask.id), title: s.projectTask.title ?? null } : null,
      // En curso: tareas trabajándose y quién está trabajando (para seguir la sesión desde el inicio)
      ...(active ? { tasksRunning: tasks.filter((t) => t.status === "running").length, working: workingNow(join(dir, id)) } : {}),
    });
  }
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/**
 * Consumo de todo el historial agrupado por día y herramienta: con esto la pantalla filtra por período, proyecto y
 * herramienta sin volver a leer los registros. Una fila por (día, herramienta): pocas aunque haya miles de llamadas.
 * tok: total · in / out: entrada y salida · cr / cw: caché leída y escrita · ms: tiempo · cred: créditos por unidad ·
 * st: tokens de pasos de sesión · rw: de esos, los de retrabajo.
 * @param {ReturnType<typeof collectConsumption>} entries
 */
export function dailyRows(entries) {
  const rows = new Map();
  for (const e of entries) {
    const k = `${e.day}|${e.tool}`;
    if (!rows.has(k)) rows.set(k, { d: e.day, t: e.tool, tok: 0, in: 0, out: 0, cr: 0, cw: 0, calls: 0, fail: 0, ms: 0, st: 0, rw: 0, cred: {} });
    const r = rows.get(k);
    r.tok += e.tokens.total;
    r.in += e.tokens.input;
    r.out += e.tokens.output;
    r.cr += e.tokens.cacheRead;
    r.cw += e.tokens.cacheWrite;
    r.calls += 1;
    if (e.ok === false) r.fail += 1;
    r.ms += Number(e.durationMs ?? e.apiDurationMs) || 0;
    // Pasos de sesión y cuánto de eso fue retrabajo (un rol repitiendo en la misma tarea): para comparar proyectos
    if (e.source === "sesion") {
      r.st += e.tokens.total;
      if (e.rework) r.rw += e.tokens.total;
    }
    for (const c of e.credits ?? []) r.cred[c.unit] = (r.cred[c.unit] ?? 0) + c.amount;
  }
  return [...rows.values()].sort((a, b) => a.d.localeCompare(b.d) || a.t.localeCompare(b.t));
}

const DAY_MS = 86_400_000;

/**
 * Lo que necesita a la persona en este proyecto (el inicio de opensoma junta el de todos): sesiones que esperan su
 * aprobación, consultas de los agentes sin responder, sesiones frenadas en los últimos 2 días y avisos de consumo muy
 * alto del último día. Las más nuevas primero.
 * @param {string} root
 * @param {ReturnType<typeof projectRuns>} runs
 */
export function attentionOf(root, runs, now = Date.now()) {
  const out = [];
  const byId = new Map(runs.map((r) => [r.id, r]));
  for (const r of runs) {
    if (r.status === "waiting_approval") out.push({ kind: "aprobacion", run: r.id, title: r.title, text: "Espera tu aprobación para seguir", at: r.updatedAt });
    else if (["failed", "blocked", "stopped"].includes(r.status) && Date.parse(r.updatedAt) > now - 2 * DAY_MS)
      out.push({ kind: "frenada", run: r.id, title: r.title, text: r.status === "failed" ? "Terminó con error" : r.status === "blocked" ? "Quedó bloqueada" : "Se detuvo o se cortó", at: r.updatedAt });
  }
  // Consultas sin responder de las sesiones de la última semana
  const recent = runs.filter((r) => Date.parse(r.updatedAt) > now - 7 * DAY_MS).map((r) => r.id);
  for (const q of pendingQuestions(root, recent))
    out.push({ kind: "consulta", run: q.run, title: byId.get(q.run)?.title ?? q.run, text: `${q.from} pregunta: ${String(q.question).split(/\r?\n/)[0].slice(0, 200)}`, at: q.at });
  // Avisos de consumo muy alto del último día (las salidas gigantes quedan en la actividad de la sesión)
  for (const r of runs.filter((x) => Date.parse(x.updatedAt) > now - DAY_MS)) {
    let text = "";
    try {
      text = readFileSync(join(root, ".opensoma", "runs", r.id, "events.jsonl"), "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      if (!line.includes("consumption_alert")) continue;
      try {
        const e = JSON.parse(line);
        if (e.type === "consumption_alert" && e.kind !== "salida_gigante" && Date.parse(e.at) > now - DAY_MS) out.push({ kind: "consumo", run: r.id, title: r.title, text: e.text, at: e.at });
      } catch {
        /* línea cortada */
      }
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/**
 * @param {string} root  carpeta del proyecto
 * @param {{ days?: number, now?: Date }} [opts]  cuántos días mira el consumo (hasta hoy inclusive)
 */
export function projectOverview(root, { days = 30, now = new Date() } = {}) {
  const dayKeys = [];
  for (let i = days - 1; i >= 0; i--) dayKeys.push(localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12).toISOString()));
  const from = dayKeys[0];
  let entries = [];
  try {
    entries = collectConsumption(root);
  } catch {
    /* sin registros legibles: el proyecto figura sin consumo */
  }
  const recent = entries.filter((e) => e.day >= from);
  const byDay = Object.fromEntries(dayKeys.map((d) => [d, 0]));
  const byTool = {};
  const credits = {};
  for (const e of recent) {
    if (e.day in byDay) byDay[e.day] += e.tokens.total;
    byTool[e.tool] ??= { tokens: 0, calls: 0 };
    byTool[e.tool].tokens += e.tokens.total;
    byTool[e.tool].calls += 1;
    for (const c of e.credits ?? []) credits[c.unit] = (credits[c.unit] ?? 0) + c.amount;
  }
  const runs = projectRuns(root);
  // Tareas terminadas con el día de su último paso y lo que consumieron: tokens por tarea terminada de cada proyecto
  let doneTasks = [];
  try {
    doneTasks = summarize(entries)
      .performance.tasks.filter((t) => t.done && t.lastAt && t.lastAt !== "null")
      .map((t) => ({ d: localDay(t.lastAt), tok: t.tokens }));
  } catch {
    /* sin rendimiento: el proyecto figura sin ese dato */
  }
  const lastAt = [entries[0]?.at, runs[0]?.updatedAt].filter(Boolean).sort().at(-1) ?? null;
  return {
    path: root,
    name: basename(root),
    // El mismo proyecto en otra PC tiene la misma identidad (sale de su repositorio remoto); null: no se comparte
    shared: sharedProject(root),
    // Su equipo por defecto: para reconocer una PC por lo que hace («backend») y no por su nombre de red
    defaultTeam: defaultTeamName(root),
    days: dayKeys,
    daily: dailyRows(entries),
    // Lo justo de cada sesión para filtrar por fecha en la pantalla (cuántas, cuáles trabajan, tareas)
    runs: runs.map((r) => ({ day: r.createdAt ? localDay(r.createdAt) : null, status: r.status, active: r.active, tasksDone: r.tasksDone, tasksTotal: r.tasksTotal })),
    consumption: {
      tokens: recent.reduce((a, e) => a + e.tokens.total, 0),
      calls: recent.length,
      failed: recent.filter((e) => e.ok === false).length,
      aiTimeMs: recent.reduce((a, e) => a + (Number(e.durationMs ?? e.apiDurationMs) || 0), 0),
      credits: Object.entries(credits).map(([unit, amount]) => ({ unit, amount })),
      byDay: dayKeys.map((d) => byDay[d]),
      byTool: Object.entries(byTool)
        .map(([tool, v]) => ({ tool, ...v }))
        .sort((a, b) => b.tokens - a.tokens || b.calls - a.calls),
      tokensAllTime: entries.reduce((a, e) => a + e.tokens.total, 0),
    },
    sessions: {
      total: runs.length,
      active: runs.filter((r) => r.active).length,
      done: runs.filter((r) => r.status === "done").length,
      withProblems: runs.filter((r) => ["failed", "blocked", "stopped"].includes(r.status)).length,
      teams: [...new Set(runs.map((r) => r.team).filter(Boolean))],
      last: runs[0] ?? null,
    },
    tasks: { done: runs.reduce((a, r) => a + r.tasksDone, 0), total: runs.reduce((a, r) => a + r.tasksTotal, 0) },
    doneTasks,
    // Lo que necesita a la persona (aprobaciones, consultas, frenadas, consumo muy alto)
    attention: attentionOf(root, runs, now.getTime()),
    // Las sesiones trabajando ahora (una por proyecto, salvo que se lancen varias): su avance y quién trabaja
    current: runs
      .filter((r) => r.active)
      .map((r) => ({ id: r.id, title: r.title, team: r.team, status: r.status, startedAt: r.createdAt, tasksDone: r.tasksDone, tasksRunning: r.tasksRunning ?? 0, tasksTotal: r.tasksTotal, working: r.working ?? [], roles: r.roles, projectTask: r.projectTask })),
    lastAt,
  };
}
