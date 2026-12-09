import { tr } from "@/i18n/text";
import type { DayRow, Overview, Recent, Tool } from "./studio";

/**
 * Las cuentas del tablero del inicio: qué filas entran con los filtros elegidos, sus sumas y los colores de cada
 * proyecto y herramienta. Sin React: cada pantalla arma lo suyo a partir de un `Board`.
 */

export type View = {
  periodo: string;
  proyectos: string[];
  herramientas: string[];
  apilar: "proyecto" | "herramienta";
};
export const INITIAL_VIEW: View = {
  periodo: "30",
  proyectos: [],
  herramientas: [],
  apilar: "proyecto",
};
const VIEW_KEY = "inicio.filtros";

export function readView(): View {
  try {
    return {
      ...INITIAL_VIEW,
      ...JSON.parse(localStorage.getItem(VIEW_KEY) || "{}"),
    };
  } catch {
    return { ...INITIAL_VIEW };
  }
}
export function saveView(view: View) {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch {
    /* sin almacenamiento: los filtros duran hasta cerrar opensoma */
  }
}

export const PALETTE = ["#8b5cf6", "#f97316", "#14b8a6", "#ef4444", "#3b82f6", "#eab308", "#ec4899", "#22c55e", "#06b6d4", "#a3a3a3"];
/** La misma carpeta escrita de dos maneras (barras, mayúsculas) es un solo proyecto. */
export const pathKey = (p: string) => String(p).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
export const toggle = <T>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type Row = DayRow & { r: Recent };
export type Sum = {
  tok: number;
  in: number;
  out: number;
  cr: number;
  cw: number;
  calls: number;
  fail: number;
  ms: number;
  cred: Record<string, number>;
};
const FIELDS = ["tok", "in", "out", "cr", "cw", "calls", "fail", "ms"] as const;
export type Field = (typeof FIELDS)[number];

export function sum(rows: DayRow[]): Sum {
  const s: Sum = {
    tok: 0,
    in: 0,
    out: 0,
    cr: 0,
    cw: 0,
    calls: 0,
    fail: 0,
    ms: 0,
    cred: {},
  };
  for (const f of rows) {
    for (const k of FIELDS) s[k] += f[k];
    for (const [u, a] of Object.entries(f.cred ?? {})) s.cred[u] = (s.cred[u] ?? 0) + a;
  }
  return s;
}

/** De qué están hechos los tokens: [campo, nombre, color]. */
export const tokenParts = (): [Field, string, string][] => [
  ["in", tr("Entrada"), "#60a5fa"],
  ["out", tr("Salida"), "#f472b6"],
  ["cr", tr("Caché leída"), "#34d399"],
  ["cw", tr("Caché escrita"), "#fbbf24"],
];

/** Estado de una sesión: [texto, tono]. */
export type Tone = "ok" | "trabaja" | "alerta" | "mal" | "neutro";
export const sessionState = (status: string): [string, Tone] =>
  (
    ({
      done: [tr("Terminada"), "ok"],
      running: [tr("Trabajando"), "trabaja"],
      starting: [tr("Arrancando"), "trabaja"],
      waiting_approval: [tr("Espera tu aprobación"), "alerta"],
      blocked: [tr("Bloqueada"), "alerta"],
      stopped: [tr("Detenida"), "neutro"],
      failed: [tr("Con error"), "mal"],
    }) as Record<string, [string, Tone]>
  )[status] ?? [status, "neutro"];
export const TONE_COLOR: Record<Tone, string> = {
  ok: "var(--ok)",
  trabaja: "var(--accent)",
  alerta: "var(--warn)",
  mal: "var(--danger)",
  neutro: "var(--ink-faint)",
};

export type Board = ReturnType<typeof makeBoard>;

export function makeBoard(recents: Recent[], overviews: Map<string, Overview> | null, view: View, tools: Record<string, Tool>) {
  const overviewOf = (r: Recent) => overviews?.get(pathKey(r.path)) ?? null;
  // Color fijo por proyecto (el orden de la lista): el mismo en el gráfico, las barras y su tarjeta
  const colorOf = (r: Recent) => PALETTE[Math.max(0, recents.indexOf(r)) % PALETTE.length];
  // Consumo de todos los proyectos por día y herramienta
  const allRows: Row[] = recents.flatMap((r) => (overviewOf(r)?.daily ?? []).map((f) => ({ ...f, r })));

  // Días del período (hasta hoy); «Todo»: desde el primer día con consumo
  const days = (() => {
    const today = new Date();
    let n = Number(view.periodo);
    if (!n) {
      const first = allRows.reduce<string | null>((m, f) => (!m || f.d < m ? f.d : m), null);
      n = first ? Math.max(7, Math.round((Date.parse(dayOf(today)) - Date.parse(first)) / 864e5) + 1) : 30;
    }
    const out: string[] = [];
    for (let i = n - 1; i >= 0; i--) out.push(dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)));
    return out;
  })();
  // Los días del período anterior del mismo largo (para comparar). «Todo»: no hay con qué comparar
  const prevDays = (() => {
    if (view.periodo === "todo") return null;
    const [a, m, d] = days[0].split("-").map(Number);
    const out: string[] = [];
    for (let i = days.length; i >= 1; i--) out.push(dayOf(new Date(a, m - 1, d - i)));
    return out;
  })();

  const visible = (r: Recent) => !view.proyectos.length || view.proyectos.includes(pathKey(r.path));
  const toolOk = (t: string) => !view.herramientas.length || view.herramientas.includes(t);
  /** Filas del período con los filtros. `allTools`: sin el filtro de herramienta (sus tarjetas muestran todas). */
  const rows = ({ allTools = false } = {}) => allRows.filter((f) => f.d >= days[0] && visible(f.r) && (allTools || toolOk(f.t)));
  const rowsBetween = (ds: string[] | null) => {
    if (!ds) return [];
    const set = new Set(ds);
    return allRows.filter((f) => set.has(f.d) && visible(f.r) && toolOk(f.t));
  };
  const toolName = (id: string) => tools[id]?.nombre ?? id;
  const toolColor = (id: string) => tools[id]?.color ?? PALETTE[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  const byTool = (rs: Row[]) => {
    const m = new Map<string, Row[]>();
    for (const f of rs) m.set(f.t, [...(m.get(f.t) ?? []), f]);
    return [...m].map(([t, x]) => [t, sum(x)] as const);
  };

  return {
    recents,
    view,
    tools,
    /** ¿Ya llegó el resumen de los proyectos? Hasta entonces las pantallas muestran «calculando». */
    loaded: overviews !== null,
    overviewOf,
    colorOf,
    allRows,
    days,
    prevDays,
    visible,
    rows,
    rowsBetween,
    byTool,
    toolName,
    toolColor,
    /** Los proyectos preparados que pasan el filtro. */
    projects: recents.filter((r) => r.initialized && visible(r)),
    periodText: view.periodo === "todo" ? tr("todo el historial") : tr("últimos {n} días", { n: view.periodo }),
    periodShort: view.periodo === "todo" ? tr("todo") : tr("{n} días", { n: view.periodo }),
  };
}

/**
 * Cuánto cambió un número frente al período anterior: «+35%», «−3 pts» (porcentajes) o «×12». Verde o rojo solo si
 * subir es claramente bueno (`better: "sube"`) o malo (`"baja"`); tokens y llamadas quedan neutros (dependen de cuánto
 * se trabajó).
 */
export function change(b: Board, now: number | null, before: number | null | undefined, { better = null as "sube" | "baja" | null, points = false } = {}) {
  if (now === null || before === null || before === undefined || !b.loaded || !b.prevDays) return null;
  const title = tr("frente a los {n} días anteriores", {
    n: b.prevDays.length,
  });
  let dif: number;
  let text: string;
  if (points) {
    dif = (now - before) * 100;
    text = Math.abs(dif) < 0.5 ? "=" : `${dif > 0 ? "+" : "−"}${Math.abs(Math.round(dif))} pts`;
  } else {
    if (!before) return now ? { text: tr("nuevo"), tone: "neutro" as const, title } : null;
    dif = (now - before) / before;
    text = Math.abs(dif) < 0.005 ? "=" : Math.abs(dif) >= 10 ? `×${Math.round(now / before)}` : `${dif > 0 ? "+" : "−"}${Math.abs(Math.round(dif * 100))}%`;
  }
  const same = text === "=";
  const tone = same || !better ? ("neutro" as const) : (better === "sube") === dif > 0 ? ("bien" as const) : ("mal" as const);
  return { text: same ? tr("igual") : text, tone, title };
}
export type Change = ReturnType<typeof change>;
