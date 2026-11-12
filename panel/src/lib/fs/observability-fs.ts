import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { TOOL_CAPABILITIES, headline, previousRange, summarize, trend } from "@opensoma/run/observability.mjs";
import { summarizeReads } from "@opensoma/run/reads.mjs";
import { consumptionOf, readsOf, type ConsumptionEntry } from "@/lib/fs/consumption";
import { tr } from "@/i18n/text";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CALLS_PAGE = 25;

/**
 * Observabilidad del consumo de IA del proyecto en un rango de días (inclusive). Las llamadas van filtradas y
 * aligeradas (la pantalla las lista y abre el detalle de cada una).
 */
export async function observability({
  from,
  to,
  tools,
  sources,
  teams,
  sessions,
  page,
}: {
  from?: string | null;
  to?: string | null;
  tools?: string[];
  sources?: string[];
  teams?: string[];
  sessions?: string[];
  /** Página de la lista de llamadas (de a CALLS_PAGE, las más nuevas primero). Sin página van todas (el consumo de una sesión las suma). */
  page?: number;
}) {
  if ((from && !DAY.test(from)) || (to && !DAY.test(to))) throw new ApiError(tr("Rango de fechas inválido"), 400);
  const all: ConsumptionEntry[] = await consumptionOf(getProjectRoot());
  const filtered = all.filter(
    (e: ConsumptionEntry) =>
      (!tools?.length || tools.includes(e.tool)) &&
      (!sources?.length || sources.includes(e.source)) &&
      (!teams?.length || (e.team !== null && teams.includes(e.team))) &&
      (!sessions?.length || sessions.includes(String(e.ref))),
  );
  const range = { from: from ?? null, to: to ?? null };
  const inRange = filtered.filter((e: ConsumptionEntry) => (!range.from || e.day >= range.from) && (!range.to || e.day <= range.to));
  // Una página pedida más allá del final (se filtró y quedan menos) muestra la última
  const size = page ? CALLS_PAGE : Math.max(1, inRange.length);
  const pages = Math.max(1, Math.ceil(inRange.length / size));
  const current = Math.min(Math.max(1, Math.floor(page ?? 1) || 1), pages);
  // Lecturas de archivos de las sesiones elegidas (o de las que trabajaron en el rango): cuánto se relee
  const runIds: string[] = sessions?.length ? sessions : [...new Set<string>(inRange.filter((e: ConsumptionEntry) => e.source === "sesion").map((e: ConsumptionEntry) => String(e.ref)))];
  const root = getProjectRoot();
  const readItems = await readsOf(root, runIds);
  const summary = summarize(filtered, range);
  // El período anterior del mismo largo (con los mismos filtros), para decir cuánto cambió cada número
  const prev = previousRange(range.from, range.to);
  const prevSummary = prev ? summarize(filtered, prev) : null;
  return {
    reads: summarizeReads(readItems, root),
    range,
    summary,
    previous: prev && prevSummary && prevSummary.calls ? { ...prev, ...headline(prevSummary) } : null,
    current: headline(summary),
    // ¿Funcionan los ahorros? Por semana (o por día si todo cae en una semana): tokens por tarea terminada, retrabajo,
    // relecturas y salidas gigantes
    trend: trend(filtered, { ...range, reads: readItems }),
    calls: inRange.slice((current - 1) * size, current * size),
    totalCalls: inRange.length,
    page: current,
    pages,
    pageSize: size,
    toolsSeen: [...new Set(all.map((e: ConsumptionEntry) => e.tool))],
    teamsSeen: [...new Set<string>(all.map((e: ConsumptionEntry) => e.team).filter((t: unknown): t is string => Boolean(t)))],
    capabilities: TOOL_CAPABILITIES,
    firstDay: all.length ? all[all.length - 1].day : null,
  };
}

export type Observability = Awaited<ReturnType<typeof observability>>;
