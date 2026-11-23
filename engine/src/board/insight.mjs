/**
 * La **marcha del proyecto**, vista desde el tablero compartido (`board/shared.mjs`): lo que hace falta para
 * responder, sin entrar oficina por oficina, **¿vamos a llegar?** y **¿dónde está trabado?**
 *
 *  - **Avance contra la fecha** (`progress`): cuántos frentes se terminan por día y, a ese ritmo, cuándo termina el
 *    proyecto; contra la fecha objetivo, si la persona puso una.
 *  - **Salud de cada frente** (`fronts`): en qué está (en curso, sin cupo, esperando a una persona, tope alcanzado,
 *    esperando a otro frente, listo para tomar), hace cuánto, cuánto trabajó y cuánto estuvo frenado, y cuánto
 *    retrabajo tuvo (vueltas del revisor, veces que se reabrió). Los que conviene mirar vienen con `attention`.
 *  - **Línea de tiempo** (`timeline`): lo que pasó en todas las PCs, lo más nuevo primero.
 *  - **Choques entre frentes** (`clashes`): qué frentes tocaron los mismos archivos, o uno cambió algo que el otro
 *    usa, antes de que se integren. Sale de lo que cada sesión informa que tocó (`work`).
 *  - **Eficiencia del consumo** (`efficiency`): cuántos tokens cuesta un frente terminado, cuánto se fue en repetir
 *    trabajo y cuánto usa cada herramienta en cada rol.
 *  - **Cierre del proyecto** (`summary`): cuánto duró, cuánto se trabajó y cuánto se usó en total, por PC y por frente.
 *
 * Todo sale de lo que el tablero ya guarda (cada operación deja su evento y sus tiempos): se ve desde cualquier PC
 * y desde el celular aunque las otras estén apagadas. Acá no hay red ni archivos: son cuentas sobre el documento.
 *
 * No arma frases: devuelve códigos (`state`, `kind`) y cada pantalla los dice en su idioma.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Desde cuándo un frente pide que lo miren, según en qué está. */
export const ATTENTION_MS = {
  /** sin cupo o esperando a una persona: enseguida deja de ser «un rato» */
  quota: 30 * 60_000,
  person: 30 * 60_000,
  /** en curso sin terminar: más de un día */
  doing: DAY,
  /** listo y nadie lo toma: dos días */
  ready: 2 * DAY,
};
/** Qué va primero entre los que piden que los miren: lo que frena a una sesión, antes que lo que solo tarda. */
const GRAVITY = ["quota", "cap", "person", "doing", "ready", "blocked", "done"];
/** Sobre cuántos días se mide el ritmo. */
export const PACE_DAYS = 7;
const SERIES_DAYS = 14;

const ms = (iso) => {
  const n = Date.parse(iso ?? "");
  return Number.isFinite(n) ? n : null;
};
const span = (from, now) => (from === null ? 0 : Math.max(0, now - from));
/** El día (de esta PC) de un instante: «2026-11-16». */
const dayOf = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** El final del día de una fecha «AAAA-MM-DD» (en la hora de esta PC), o null. */
const endOfDay = (date) => (/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? "")) ? ms(`${date}T23:59:59`) : null);

/**
 * La salud de un frente.
 * @returns {{ id: string, title: string, status: string, floor: string|null,
 *   state: "done"|"quota"|"person"|"cap"|"doing"|"blocked"|"ready", since: string|null, ageMs: number,
 *   workedMs: number, stalledMs: number, waitingMs: number, stalls: number, rework: number, reopened: number,
 *   detail: string|null, waitingFor: string[], attention: boolean }}
 *   `since`/`ageMs`: desde cuándo está así · `stalledMs`: sin cupo · `waitingMs`: esperando a una persona ·
 *   `rework`: vueltas que le pidió el revisor (o los tests) a sus sesiones · `detail`: lo que dijo la sesión al frenarse
 */
function frontHealth(t, byId, now) {
  const times = t.times ?? {};
  const waitingFor = (t.dependsOn ?? []).filter((d) => byId.has(d) && byId.get(d).status !== "done");
  // Terminaron, pero falta cerrar su sprint: hasta entonces este ítem es del sprint que sigue (`sprint` solo lo llevan
  // los tableros con sprints: en uno armado a mano, sin ese dato, terminado alcanza)
  const waitingClose = (t.dependsOn ?? []).filter((d) => byId.has(d) && byId.get(d).status === "done" && byId.get(d).sprint === null);
  const over = Boolean((t.budgetTokens && (t.spent?.tokens ?? 0) >= t.budgetTokens) || (t.budgetUsd && (t.spent?.usd ?? 0) >= t.budgetUsd));
  let state;
  let since;
  if (t.status === "done") [state, since] = ["done", t.doneAt];
  else if (t.status === "doing" && t.stalled) [state, since] = ["quota", t.stalled.at];
  else if (t.status === "doing" && t.waiting) [state, since] = ["person", t.waiting.at];
  else if (over) [state, since] = ["cap", t.updatedAt];
  else if (t.status === "doing") [state, since] = ["doing", t.claim?.at ?? t.updatedAt];
  else if (waitingFor.length || waitingClose.length) [state, since] = ["blocked", t.createdAt];
  else {
    // Listo desde que terminó lo último de lo que dependía (o desde que se soltó, o desde que se creó)
    const freed = (t.dependsOn ?? []).map((d) => ms(byId.get(d)?.doneAt)).filter((n) => n !== null);
    const from = Math.max(ms(t.createdAt) ?? 0, ms(times.releasedAt) ?? 0, ...freed);
    [state, since] = ["ready", from ? new Date(from).toISOString() : t.createdAt];
  }
  const ageMs = span(ms(since), now);
  const limit = ATTENTION_MS[state];
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    floor: t.claim?.floor ?? t.doneBy?.floor ?? t.assignedTo ?? null,
    state,
    since: since ?? null,
    ageMs,
    workedMs: (Number(times.workedMs) || 0) + (t.status === "doing" ? span(ms(t.claim?.at), now) : 0),
    stalledMs: (Number(times.stalledMs) || 0) + (t.status === "doing" && t.stalled ? span(ms(t.stalled.at), now) : 0),
    waitingMs: (Number(times.waitingMs) || 0) + (t.status === "doing" && t.waiting ? span(ms(t.waiting.at), now) : 0),
    stalls: Number(times.stalls) || 0,
    rework: Object.values(t.spent?.runs ?? {}).reduce((a, r) => a + (Number(r.loops) || 0), 0),
    reopened: Number(times.reopened) || 0,
    detail: state === "quota" ? (t.stalled.text ?? t.stalled.tool ?? null) : state === "person" ? (t.waiting.text ?? null) : null,
    waitingFor,
    waitingClose,
    attention: state === "cap" || (limit !== undefined && ageMs >= limit),
  };
}

/**
 * El avance: cuánto falta, a qué ritmo se viene terminando y, a ese ritmo, cuándo termina.
 * @returns {{ total: number, done: number, doing: number, todo: number, perDay: number, etaAt: string|null,
 *   deadline: string|null, daysLeft: number|null, late: boolean|null, series: { day: string, done: number }[] }}
 *   `perDay`: frentes terminados por día en los últimos `PACE_DAYS` (o desde que arrancó el proyecto, si es más nuevo) ·
 *   `etaAt`: cuándo terminaría el último (null: todavía no se terminó ninguno en ese lapso, no hay ritmo que medir) ·
 *   `daysLeft`: días hasta la fecha objetivo (negativo: ya pasó) · `late`: no llega (null: sin fecha o sin ritmo) ·
 *   `series`: los terminados acumulados, día por día
 */
function progressOf(tasks, deadline, now) {
  const done = tasks.filter((t) => t.status === "done");
  const remaining = tasks.length - done.length;
  const doneAt = done.map((t) => ms(t.doneAt)).filter((n) => n !== null);
  // Desde cuándo se trabaja: lo primero que alguien tomó (o, si no se sabe, lo primero que se terminó)
  const starts = tasks.flatMap((t) => [ms(t.times?.startedAt), ms(t.claim?.at)]).filter((n) => n !== null);
  const first = Math.min(...starts, ...doneAt, now);
  const windowDays = Math.min(PACE_DAYS, Math.max(1, (now - first) / DAY));
  const recent = doneAt.filter((n) => n >= now - windowDays * DAY).length;
  const perDay = recent / windowDays;
  const etaAt = !tasks.length ? null : remaining === 0 ? (doneAt.length ? new Date(Math.max(...doneAt)).toISOString() : null) : perDay > 0 ? new Date(now + (remaining / perDay) * DAY).toISOString() : null;
  const end = endOfDay(deadline);
  const late = end === null || !tasks.length ? null : remaining === 0 ? false : now > end ? true : etaAt ? ms(etaAt) > end : null;
  const series = [];
  for (let i = SERIES_DAYS - 1; i >= 0; i--) {
    const day = dayOf(now - i * DAY);
    const until = ms(`${day}T23:59:59.999`) ?? now;
    series.push({ day, done: doneAt.filter((n) => n <= until).length });
  }
  return {
    total: tasks.length,
    done: done.length,
    doing: tasks.filter((t) => t.status === "doing").length,
    todo: tasks.filter((t) => t.status === "todo").length,
    perDay: Math.round(perDay * 100) / 100,
    etaAt,
    deadline: end === null ? null : deadline,
    // Días de calendario de hoy a la fecha (0: es hoy)
    daysLeft: end === null ? null : Math.round((ms(`${deadline}T12:00:00`) - ms(`${dayOf(now)}T12:00:00`)) / DAY),
    late,
    series,
  };
}

const MAX_SHOWN = 8;
/**
 * Los **choques** entre frentes que todavía no se juntaron: dos frentes que cambiaron el mismo archivo (al integrar
 * puede haber conflicto), o uno que cambió algo que el otro usa (compila cada uno por su lado y se rompe juntos).
 * Dos frentes que ya entraron en una integración no se avisan: ya se juntaron.
 * @returns {{ a: string, b: string, aTitle: string, bTitle: string, aFloor: string|null, bFloor: string|null,
 *   same: string[], sameCount: number, uses: { file: string, changedBy: string, dependsOn: string }[], usesCount: number }[]}
 *   `same`: archivos que cambiaron los dos · `uses`: archivos que cambió uno y usa lo que cambió el otro (hasta 8 de
 *   cada uno; `sameCount` y `usesCount` son el total). Primero los que comparten más archivos.
 */
function clashesOf(tasks) {
  const withWork = tasks.filter((t) => t.work?.files?.length);
  const floorOf = (t) => t.claim?.floor ?? t.doneBy?.floor ?? t.assignedTo ?? null;
  const out = [];
  for (let i = 0; i < withWork.length; i++) {
    for (let j = i + 1; j < withWork.length; j++) {
      const [a, b] = [withWork[i], withWork[j]];
      if (a.integratedAt && b.integratedAt) continue;
      const aFiles = new Set(a.work.files);
      const bFiles = new Set(b.work.files);
      const same = a.work.files.filter((f) => bFiles.has(f));
      const uses = [
        ...(b.work.uses ?? []).filter((f) => aFiles.has(f) && !bFiles.has(f)).map((file) => ({ file, changedBy: a.id, dependsOn: b.id })),
        ...(a.work.uses ?? []).filter((f) => bFiles.has(f) && !aFiles.has(f)).map((file) => ({ file, changedBy: b.id, dependsOn: a.id })),
      ];
      if (!same.length && !uses.length) continue;
      out.push({ a: a.id, b: b.id, aTitle: a.title, bTitle: b.title, aFloor: floorOf(a), bFloor: floorOf(b), same: same.slice(0, MAX_SHOWN), sameCount: same.length, uses: uses.slice(0, MAX_SHOWN), usesCount: uses.length });
    }
  }
  return out.sort((x, y) => y.sameCount - x.sameCount || y.usesCount - x.usesCount);
}

/**
 * La **eficiencia** del consumo, con lo que informaron las sesiones de todas las PCs.
 * @returns {{ tokens: number, redoTokens: number, redoShare: number, doneFronts: number, perDone: number|null,
 *   fronts: { id: string, title: string, tokens: number, redoTokens: number, redoShare: number }[],
 *   roles: { role: string, tools: { tool: string, tokens: number, steps: number, redo: number, perStep: number|null, redoShare: number }[] }[] }}
 *   `redoTokens`: lo que se fue en pasos repetidos (el mismo rol sobre la misma tarea, otra vez) · `perDone`: tokens
 *   promedio de un frente terminado (null: ninguno terminó con consumo informado) · `fronts`: los que más repitieron ·
 *   `roles`: por rol, cada herramienta con sus tokens por paso y la parte de sus pasos que fue repetir
 */
function efficiencyOf(tasks) {
  let tokens = 0;
  let redoTokens = 0;
  const done = [];
  const fronts = [];
  const byRole = new Map();
  for (const t of tasks) {
    const runs = Object.values(t.spent?.runs ?? {});
    const used = runs.reduce((a, r) => a + (Number(r.tokens) || 0), 0);
    const redo = runs.reduce((a, r) => a + (Number(r.redoTokens) || 0), 0);
    tokens += used;
    redoTokens += redo;
    if (t.status === "done" && used > 0) done.push(used);
    if (redo > 0) fronts.push({ id: t.id, title: t.title, tokens: used, redoTokens: redo, redoShare: used ? Math.min(1, redo / used) : 0 });
    for (const r of runs) {
      for (const [role, tools] of Object.entries(r.roles ?? {})) {
        for (const [tool, n] of Object.entries(tools ?? {})) {
          const row = byRole.get(role) ?? new Map();
          const was = row.get(tool) ?? { tokens: 0, steps: 0, redo: 0 };
          row.set(tool, { tokens: was.tokens + (Number(n.tokens) || 0), steps: was.steps + (Number(n.steps) || 0), redo: was.redo + (Number(n.redo) || 0) });
          byRole.set(role, row);
        }
      }
    }
  }
  const roles = [...byRole]
    .map(([role, tools]) => ({
      role,
      tools: [...tools]
        // Sin tokens informados (Kiro) no hay «por paso» que comparar
        .map(([tool, n]) => ({ tool, ...n, perStep: n.steps && n.tokens ? Math.round(n.tokens / n.steps) : null, redoShare: n.steps ? n.redo / n.steps : 0 }))
        .sort((x, y) => y.tokens - x.tokens),
    }))
    .sort((x, y) => y.tools.reduce((a, t) => a + t.tokens, 0) - x.tools.reduce((a, t) => a + t.tokens, 0));
  return {
    tokens,
    redoTokens,
    redoShare: tokens ? Math.min(1, redoTokens / tokens) : 0,
    doneFronts: done.length,
    perDone: done.length ? Math.round(done.reduce((a, n) => a + n, 0) / done.length) : null,
    fronts: fronts.sort((x, y) => y.redoTokens - x.redoTokens),
    roles,
  };
}

/**
 * El **cierre** del proyecto en una hoja: cuánto duró, cuánto se trabajó y cuánto se usó, sumando todas las sesiones
 * de todas las PCs; y lo mismo por PC y por frente. Sirve en cualquier momento (con el proyecto a medias es «hasta
 * ahora»), y queda fijo cuando termina el último frente.
 *
 * El tiempo de un frente se le cuenta a **la PC que lo tiene** (o la que lo terminó): si pasó por dos, va entero a la
 * última. Las sesiones, los tokens y los dólares sí van a la PC que corrió cada sesión.
 * @param {object[]} tasks
 * @param {object[]} health  la salud de cada frente (`frontHealth`)
 * @returns {{ finished: boolean, startedAt: string|null, endedAt: string|null, elapsedMs: number,
 *   fronts: number, done: number, workedMs: number, stalledMs: number, waitingMs: number, sessions: number,
 *   tokens: number, usd: number, redoTokens: number, rework: number, reopened: number,
 *   offices: { floor: string, fronts: number, done: number, workedMs: number, sessions: number, tokens: number, usd: number }[],
 *   rows: { id: string, title: string, status: string, floor: string|null, workedMs: number, haltedMs: number, sessions: number, tokens: number, usd: number, rework: number }[] }}
 *   `startedAt`: cuándo se tomó el primer frente · `endedAt`: cuándo terminó el último (null: todavía no terminó) ·
 *   `elapsedMs`: del comienzo al final (o a ahora) · `workedMs`: la suma del tiempo que cada frente estuvo tomado ·
 *   `rows`: los frentes que alguien tomó alguna vez, en el orden del tablero
 */
function summaryOf(tasks, health, now) {
  const byId = new Map(health.map((h) => [h.id, h]));
  const starts = tasks.flatMap((t) => [ms(t.times?.startedAt), ms(t.claim?.at)]).filter((n) => n !== null);
  const doneAt = tasks.filter((t) => t.status === "done").map((t) => ms(t.doneAt)).filter((n) => n !== null);
  const first = starts.length || doneAt.length ? Math.min(...starts, ...doneAt) : null;
  const finished = tasks.length > 0 && tasks.every((t) => t.status === "done");
  const last = finished && doneAt.length ? Math.max(...doneAt) : null;
  const offices = new Map();
  const office = (floor) => {
    if (!offices.has(floor)) offices.set(floor, { floor, fronts: 0, done: 0, workedMs: 0, sessions: 0, tokens: 0, usd: 0 });
    return offices.get(floor);
  };
  const total = { workedMs: 0, stalledMs: 0, waitingMs: 0, sessions: 0, tokens: 0, usd: 0, redoTokens: 0, rework: 0, reopened: 0 };
  const rows = [];
  for (const t of tasks) {
    const h = byId.get(t.id);
    const runs = Object.values(t.spent?.runs ?? {});
    const tokens = runs.reduce((a, r) => a + (Number(r.tokens) || 0), 0);
    const usd = runs.reduce((a, r) => a + (Number(r.usd) || 0), 0);
    total.workedMs += h.workedMs;
    total.stalledMs += h.stalledMs;
    total.waitingMs += h.waitingMs;
    total.sessions += runs.length;
    total.tokens += tokens;
    total.usd += usd;
    total.redoTokens += runs.reduce((a, r) => a + (Number(r.redoTokens) || 0), 0);
    total.rework += h.rework;
    total.reopened += h.reopened;
    for (const r of runs) {
      const o = office(r.floor ?? "—");
      o.sessions += 1;
      o.tokens += Number(r.tokens) || 0;
      o.usd += Number(r.usd) || 0;
    }
    const touched = h.workedMs > 0 || runs.length > 0 || t.status !== "todo";
    if (h.floor && touched) {
      const o = office(h.floor);
      o.fronts += 1;
      o.done += Number(t.status === "done");
      o.workedMs += h.workedMs;
    }
    if (touched) rows.push({ id: t.id, title: t.title, status: t.status, floor: h.floor, workedMs: h.workedMs, haltedMs: h.stalledMs + h.waitingMs, sessions: runs.length, tokens, usd: Math.round(usd * 1e4) / 1e4, rework: h.rework });
  }
  return {
    finished,
    startedAt: first === null ? null : new Date(first).toISOString(),
    endedAt: last === null ? null : new Date(last).toISOString(),
    elapsedMs: first === null ? 0 : Math.max(0, (last ?? now) - first),
    fronts: tasks.length,
    done: doneAt.length,
    ...total,
    usd: Math.round(total.usd * 1e4) / 1e4,
    offices: [...offices.values()].map((o) => ({ ...o, usd: Math.round(o.usd * 1e4) / 1e4 })).sort((a, b) => b.tokens - a.tokens || b.workedMs - a.workedMs || a.floor.localeCompare(b.floor)),
    rows,
  };
}

/** Lo que se puede saber de un tablero que todavía no llevaba registro: cuándo se creó, se tomó y se terminó cada frente. */
function inferred(tasks) {
  const out = [];
  for (const t of tasks) {
    if (t.createdAt) out.push({ at: t.createdAt, kind: "created", id: t.id, title: t.title, floor: t.createdBy?.floor ?? null, account: t.createdBy?.account ?? null });
    if (t.claim?.at) out.push({ at: t.claim.at, kind: "claimed", id: t.id, title: t.title, floor: t.claim.floor ?? null, account: t.claim.account ?? null });
    if (t.doneAt) out.push({ at: t.doneAt, kind: "finished", id: t.id, title: t.title, floor: t.doneBy?.floor ?? null, account: t.doneBy?.account ?? null });
  }
  return out;
}

/**
 * @param {{ tasks?: object[], log?: object[], deadline?: string|null }|null} board  el tablero (`parse` de `shared.mjs`)
 * @param {number} [now]
 * @returns {{ progress: object, fronts: object[], attention: number, clashes: object[], efficiency: object,
 *   timeline: { at: string, kind: string, id: string|null, title: string|null, floor: string|null, account: string|null, to?: string|null, text?: string|null }[] }}
 *   (más `summary`: el cierre del proyecto, ver `summaryOf`)
 *   `fronts`: primero los que piden que los miren, después los que llevan más tiempo así; los terminados, al final ·
 *   `attention`: cuántos piden que los miren · `timeline`: lo más nuevo primero
 */
export function boardInsight(board, now = Date.now()) {
  const tasks = board?.tasks ?? [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const fronts = tasks
    .map((t) => frontHealth(t, byId, now))
    .sort((a, b) => Number(a.state === "done") - Number(b.state === "done") || Number(b.attention) - Number(a.attention) || GRAVITY.indexOf(a.state) - GRAVITY.indexOf(b.state) || (a.state === "done" ? String(b.since).localeCompare(String(a.since)) : b.ageMs - a.ageMs));
  const log = Array.isArray(board?.log) ? board.log : [];
  // Lo anterior al registro (un tablero que venía de antes): se deduce de las fechas de cada frente
  const oldest = log.length ? String(log[0].at) : null;
  // (y que el registro no tenga ya: el evento se anota un instante después que la fecha del frente)
  const logged = new Set(log.map((e) => `${e.kind}:${e.id}`));
  const before = inferred(tasks).filter((e) => (oldest === null || String(e.at) < oldest) && !logged.has(`${e.kind}:${e.id}`));
  const timeline = [...before, ...log].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { progress: progressOf(tasks, board?.deadline ?? null, now), fronts, attention: fronts.filter((f) => f.attention).length, clashes: clashesOf(tasks), efficiency: efficiencyOf(tasks), summary: summaryOf(tasks, fronts, now), timeline };
}
