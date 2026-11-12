// Copiado de panel/src/lib/office/stats.ts por scripts/copy-office.mjs: no editar acá.
/**
 * Observabilidad de la sesión para las pantallas de la Oficina (consumo, tareas y calidad) y su ventana de detalle.
 * Sale de lo mismo que la pantalla Observabilidad (`GET /api/observability?sesiones=<id>`, solo lectura), resumido a
 * lo que se dibuja. En la demo no hay consumo real: los números se inventan a partir de lo que pasa en la oficina,
 * siempre los mismos para lo mismo.
 *
 * Sin React ni dependencias del panel (se prueba con `node --test`).
 */
import type { OfficeWorld } from "./engine";

export type OfficeStats = {
  /** `false` en la demo (números inventados). */
  real: boolean;
  tokens: number;
  calls: number;
  failed: number;
  aiTimeMs: number;
  cacheHitRate: number | null;
  /** Tokens acumulados a lo largo de la sesión, en tramos parejos (para el gráfico de la pantalla). */
  timeline: number[];
  byRole: { role: string; tokens: number; steps: number; failed: number; avgMs: number | null; rework: number }[];
  byTool: { tool: string; tokens: number; calls: number }[];
  tasks: { task: string; title: string | null; tokens: number; durationMs: number; steps: number; rework: number; failed: number; done: boolean }[];
  rework: { steps: number; share: number };
  bigOutputs: { count: number; top: { label: string; count: number; chars: number }[] };
  /** Con qué herramienta y modelo trabajó cada rol la última vez (de lo que informó la herramienta). */
  agents: Record<string, { tool: string | null; model: string | null }>;
};

/** Lo que se usa de la respuesta de `/api/observability` (todo opcional: si cambia el formato, a lo sumo falta un dato). */
type ObsLike = {
  summary?: {
    calls?: number;
    failed?: number;
    aiTimeMs?: number;
    cacheHitRate?: number | null;
    tokens?: { total?: number };
    byTool?: { key: string; calls?: number; tokens?: { total?: number } }[];
    bigOutputs?: { outputs?: number; top?: { label: string; count?: number; chars?: number }[] };
    performance?: {
      tasks?: { task: string; title?: string | null; tokens?: number; durationMs?: number; steps?: number; reworkSteps?: number; failed?: number; done?: boolean }[];
      rework?: { steps?: number; share?: number };
      byRole?: { key: string; steps?: number; failed?: number; avgMs?: number | null; rework?: number; tokens?: number }[];
    };
  };
  calls?: { at?: string; role?: string | null; tool?: string | null; model?: string | null; tokens?: { total?: number } }[];
};

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Reparte una lista de (momento, tokens) en `parts` tramos parejos y devuelve lo acumulado al final de cada uno. */
export function timelineOf(points: { at: number; tokens: number }[], parts = 16): number[] {
  const list = points.filter((p) => Number.isFinite(p.at)).sort((a, b) => a.at - b.at);
  if (!list.length) return [];
  const t0 = list[0].at;
  const span = Math.max(1, list[list.length - 1].at - t0);
  const out = new Array(parts).fill(0);
  for (const p of list) out[Math.min(parts - 1, Math.floor(((p.at - t0) / span) * parts))] += p.tokens;
  for (let i = 1; i < parts; i++) out[i] += out[i - 1];
  return out;
}

/** Resume la observabilidad de la sesión (la respuesta de `/api/observability?sesiones=<id>`). */
export function statsFromObservability(obs: ObsLike): OfficeStats {
  const s = obs.summary ?? {};
  const perf = s.performance ?? {};
  return {
    real: true,
    tokens: n(s.tokens?.total),
    calls: n(s.calls),
    failed: n(s.failed),
    aiTimeMs: n(s.aiTimeMs),
    cacheHitRate: typeof s.cacheHitRate === "number" ? s.cacheHitRate : null,
    timeline: timelineOf((obs.calls ?? []).map((c) => ({ at: Date.parse(String(c.at)), tokens: n(c.tokens?.total) }))),
    byRole: (perf.byRole ?? [])
      .filter((r) => r.key && r.key !== "—")
      .map((r) => ({ role: r.key, tokens: n(r.tokens), steps: n(r.steps), failed: n(r.failed), avgMs: typeof r.avgMs === "number" ? r.avgMs : null, rework: n(r.rework) }))
      .sort((a, b) => b.tokens - a.tokens),
    byTool: (s.byTool ?? []).map((t) => ({ tool: t.key, tokens: n(t.tokens?.total), calls: n(t.calls) })).sort((a, b) => b.tokens - a.tokens),
    tasks: (perf.tasks ?? []).map((t) => ({
      task: t.task,
      title: t.title ?? null,
      tokens: n(t.tokens),
      durationMs: n(t.durationMs),
      steps: n(t.steps),
      rework: n(t.reworkSteps),
      failed: n(t.failed),
      done: Boolean(t.done),
    })),
    rework: { steps: n(perf.rework?.steps), share: n(perf.rework?.share) },
    bigOutputs: { count: n(s.bigOutputs?.outputs), top: (s.bigOutputs?.top ?? []).map((g) => ({ label: g.label, count: n(g.count), chars: n(g.chars) })) },
    agents: agentsOf(obs.calls ?? []),
  };
}

/** La última herramienta y el último modelo informados por cada rol («auto» no dice qué modelo fue). */
function agentsOf(calls: NonNullable<ObsLike["calls"]>): OfficeStats["agents"] {
  const out: OfficeStats["agents"] = {};
  for (const c of [...calls].sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    if (!c.role) continue;
    const prev = out[c.role] ?? { tool: null, model: null };
    out[c.role] = { tool: c.tool ?? prev.tool, model: c.model && c.model !== "auto" ? c.model : prev.model };
  }
  return out;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Números inventados para la demo, a partir de lo que pasó en la oficina (crecen a medida que el equipo trabaja). */
export function demoStats(world: OfficeWorld): OfficeStats {
  const roles = [...new Set(world.actors.map((a) => a.role))];
  const feed = [...world.feed].reverse();
  const per = (role: string | null) => 6000 + ((role ? hash(role) : 7) % 9) * 1500;
  const byRole = roles
    .map((role) => {
      const mine = feed.filter((f) => f.role === role);
      const failed = mine.filter((f) => f.tone === "bad").length;
      return { role, tokens: mine.length * per(role), steps: mine.filter((f) => /empezó/.test(f.text)).length, failed, avgMs: mine.length ? 40_000 + (hash(role) % 50) * 1000 : null, rework: failed };
    })
    .sort((a, b) => b.tokens - a.tokens);
  const tokens = byRole.reduce((a, r) => a + r.tokens, 0);
  const tasks = Object.keys(world.tasks).map((id) => {
    const info = world.taskInfo[id];
    const steps = info?.log.filter((f) => /empezó/.test(f.text)).length ?? 0;
    return {
      task: id,
      title: info?.title ?? null,
      tokens: (info?.log.length ?? 0) * 9000,
      durationMs: steps * 95_000,
      steps,
      rework: info?.log.filter((f) => f.tone === "bad").length ?? 0,
      failed: info?.log.filter((f) => f.tone === "bad").length ?? 0,
      done: world.tasks[id] === "done",
    };
  });
  const reworkSteps = byRole.reduce((a, r) => a + r.rework, 0);
  const tools = new Map<string, { tokens: number; calls: number }>();
  for (const a of world.actors) {
    if (!a.tool) continue;
    const r = byRole.find((x) => x.role === a.role);
    const t = tools.get(a.tool) ?? { tokens: 0, calls: 0 };
    t.tokens += r?.tokens ?? 0;
    t.calls += r?.steps ?? 0;
    tools.set(a.tool, t);
  }
  return {
    real: false,
    tokens,
    calls: byRole.reduce((a, r) => a + r.steps, 0),
    failed: byRole.reduce((a, r) => a + r.failed, 0),
    aiTimeMs: byRole.reduce((a, r) => a + r.steps * (r.avgMs ?? 0), 0),
    cacheHitRate: tokens ? 0.62 : null,
    // Lo mismo que suman los agentes, en el orden en que pasó (así el gráfico termina en el total)
    timeline: timelineOf(feed.flatMap((f, i) => (f.role && roles.includes(f.role) ? [{ at: f.at ? Date.parse(f.at) : i, tokens: per(f.role) }] : []))),
    byRole,
    byTool: [...tools.entries()].map(([tool, v]) => ({ tool, ...v })).sort((a, b) => b.tokens - a.tokens),
    tasks: tasks.sort((a, b) => b.tokens - a.tokens),
    rework: { steps: reworkSteps, share: tokens ? Math.min(1, (reworkSteps * 9000) / tokens) : 0 },
    agents: Object.fromEntries(world.actors.map((a) => [a.role, { tool: a.tool, model: a.model }])),
    bigOutputs: world.feed.some((f) => /salida enorme|consumo muy alto|consumió el triple/i.test(f.text))
      ? { count: 1, top: [{ label: "npm test", count: 1, chars: 184_000 }] }
      : { count: 0, top: [] },
  };
}

/** 1234567 → «1,2 M» (para pantallas chicas). */
export const compact = (v: number, locale = "es-AR") => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: v < 1e4 ? 0 : 1 }).format(v);

/** Milisegundos → «4 min» / «35 s» / «1 h 20 min». */
export function duration(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/**
 * El resultado de la sesión para la pantalla de fin de nivel: las tareas, el tiempo, el consumo, la calidad, quién más
 * trabajó y las estrellas. Sale de lo que ya hay (la oficina y su observabilidad); sin observabilidad, lo de la oficina.
 */
export type LevelResult = {
  /** Hechas de verdad (sin las salteadas), salteadas, trabadas y en total. */
  done: number;
  skipped: number;
  blocked: number;
  total: number;
  /** Del primer al último movimiento de la sesión (`null`: no se sabe). */
  durationMs: number | null;
  tokens: number | null;
  calls: number | null;
  /** Veces que se devolvió una tarea para corregir y pasos con error. */
  returns: number;
  failed: number;
  checks: { ok: number; fail: number };
  /** Quien más trabajó: más pasos (con observabilidad) o en más tareas (sin ella). */
  mvp: { role: string; count: number; unit: "pasos" | "tareas" } | null;
  /** 3: todo hecho a la primera; 2: todo hecho, con algunas correcciones; 1: quedaron trabadas o costó mucho. */
  stars: 1 | 2 | 3;
};

/** Qué tan difícil es ganar una carta de logro. */
export type Rarity = "comun" | "rara" | "epica" | "legendaria";
export const RARITIES: Rarity[] = ["comun", "rara", "epica", "legendaria"];
/**
 * Una carta de logro: qué logro (`id`), de quién (`role`; `null`: de todo el equipo), su rareza y el número que lo
 * explica (cuántas tareas, cuántas devoluciones…). Los nombres y los textos los pone cada pantalla, en su idioma.
 */
export type Achievement = { id: AchievementId; role: string | null; rarity: Rarity; n: number };
export type AchievementId =
  | "nivel-perfecto"
  | "a-la-primera"
  | "ojo-de-halcon"
  | "incansable"
  | "segunda-vida"
  | "buen-companero"
  | "pregunta-a-tiempo"
  | "maestro-de-cartas"
  | "ahorrador"
  | "entrega";

/**
 * Las cartas de logro de la sesión, con lo que ya pasó (se pueden pedir en cualquier momento: van apareciendo). Todas
 * salen de datos de verdad: las tareas, lo que hizo cada rol (`world.deeds`) y el consumo. La rareza sube con el número.
 * - **Nivel perfecto** (equipo, legendaria): la sesión terminó con tres estrellas.
 * - **A la primera**: todas las tareas del rol quedaron hechas sin volver ni una vez.
 * - **Ojo de halcón**: devolvió trabajos para corregir (encontró algo).
 * - **Incansable**: quien más trabajó.
 * - **Segunda vida**: su herramienta se quedó sin cupo o falló, y siguió con una de respaldo.
 * - **Buen compañero**: respondió consultas de otros. **Pregunta a tiempo**: consultó antes de suponer.
 * - **Maestro de cartas**: usó tres o más cartas distintas de su mazo.
 * - **Ahorrador**: quien menos tokens gastó por paso (con consumo de verdad y al menos dos roles con dos pasos).
 * - **Entrega**: sacó la entrega.
 * Primero las más raras; dentro de cada rareza, en el orden del equipo.
 */
export function achievements(world: OfficeWorld, stats: OfficeStats | null): Achievement[] {
  const out: Achievement[] = [];
  const tier = (n: number, rare: number, epic: number, legend = Infinity): Rarity => (n >= legend ? "legendaria" : n >= epic ? "epica" : n >= rare ? "rara" : "comun");
  const roles = [...new Set(world.actors.map((a) => a.role))];
  const ids = Object.keys(world.tasks);
  const result = levelResult(world, stats);
  if (world.status === "done" && result.stars === 3 && result.total > 0) out.push({ id: "nivel-perfecto", role: null, rarity: "legendaria", n: result.total });
  for (const role of roles) {
    const mine = ids.filter((id) => world.taskInfo[id]?.role === role);
    const clean = mine.filter((id) => world.tasks[id] === "done" && !world.taskInfo[id]?.skipped && (world.taskInfo[id]?.returns ?? 0) === 0);
    if (mine.length > 0 && clean.length === mine.length) out.push({ id: "a-la-primera", role, rarity: tier(mine.length, 2, 4, 7), n: mine.length });
    const d = world.deeds?.[role];
    if (!d) continue;
    if (d.returned > 0) out.push({ id: "ojo-de-halcon", role, rarity: tier(d.returned, 2, 4), n: d.returned });
    if (d.switched > 0) out.push({ id: "segunda-vida", role, rarity: tier(d.switched, 1, 3), n: d.switched });
    if (d.answered > 0) out.push({ id: "buen-companero", role, rarity: tier(d.answered, 3, 6), n: d.answered });
    if (d.asked > 0) out.push({ id: "pregunta-a-tiempo", role, rarity: "comun", n: d.asked });
    if (d.cards.length >= 3) out.push({ id: "maestro-de-cartas", role, rarity: tier(d.cards.length, 3, 5), n: d.cards.length });
    if (d.delivered > 0) out.push({ id: "entrega", role, rarity: "epica", n: d.delivered });
  }
  if (result.mvp && result.mvp.count > 1) out.push({ id: "incansable", role: result.mvp.role, rarity: "epica", n: result.mvp.count });
  if (stats?.real) {
    const per = stats.byRole.filter((r) => r.steps >= 2 && r.tokens > 0).map((r) => ({ role: r.role, each: r.tokens / r.steps }));
    if (per.length >= 2) {
      const best = per.sort((a, b) => a.each - b.each)[0];
      out.push({ id: "ahorrador", role: best.role, rarity: "rara", n: Math.round(best.each) });
    }
  }
  const order = (a: Achievement) => (a.role === null ? -1 : roles.indexOf(a.role));
  return out.sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || order(a) - order(b));
}

export function levelResult(world: OfficeWorld, stats: OfficeStats | null): LevelResult {
  const ids = Object.keys(world.tasks);
  const skipped = ids.filter((id) => world.tasks[id] === "done" && world.taskInfo[id]?.skipped).length;
  const done = ids.filter((id) => world.tasks[id] === "done").length - skipped;
  const blocked = ids.filter((id) => world.tasks[id] === "blocked").length;
  const returns = ids.reduce((sum, id) => sum + (world.taskInfo[id]?.returns ?? 0), 0);
  const times = world.feed.map((f) => (f.at ? Date.parse(f.at) : NaN)).filter((v) => Number.isFinite(v));
  const durationMs = times.length > 1 ? Math.max(...times) - Math.min(...times) : null;
  const failed = stats?.failed ?? 0;
  const top = stats?.byRole.length ? [...stats.byRole].sort((a, b) => b.steps - a.steps)[0] : null;
  // Sin observabilidad: quien trabajó en más tareas
  const byTasks = () => {
    const count: Record<string, number> = {};
    for (const id of ids) for (const r of world.taskInfo[id]?.workers ?? []) count[r] = (count[r] ?? 0) + 1;
    const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
    return best ? { role: best[0], count: best[1], unit: "tareas" as const } : null;
  };
  const mvp = top && top.steps > 0 ? { role: top.role, count: top.steps, unit: "pasos" as const } : byTasks();
  const clean = blocked === 0 && skipped === 0;
  const stars = clean && returns === 0 && world.checks.fail === 0 && failed === 0 ? 3 : clean && returns <= Math.max(1, Math.ceil(ids.length / 3)) ? 2 : 1;
  return {
    done,
    skipped,
    blocked,
    total: ids.length,
    durationMs,
    tokens: stats ? stats.tokens : null,
    calls: stats ? stats.calls : null,
    returns,
    failed,
    checks: { ...world.checks },
    mvp,
    stars,
  };
}
