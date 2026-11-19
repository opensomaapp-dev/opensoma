"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ClipboardList, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import type { BoardSummary } from "@/lib/fs/shared-board-fs";
import { toolInfo } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { floorLabel } from "@/lib/floor-names";
import { intlLocale, tr } from "@/i18n/text";
import { dur } from "./Pulse";
import { call, tok, usd } from "./SharedBoard";

/**
 * **Cierre del proyecto**: en una sola hoja, cuánto duró, cuánto se trabajó y cuánto se usó, sumando todas las
 * sesiones de todas las PCs; y lo mismo por PC, por herramienta y por frente (`summary` de `board/insight.mjs`).
 * Es lo que se muestra al terminar; con el proyecto a medias dice lo mismo «hasta ahora».
 *
 * Sale del tablero compartido (la misma consulta que su sección): cuenta las sesiones **lanzadas desde un frente**,
 * que son las que informan al tablero; una sesión suelta queda en el consumo de su PC. El tiempo de un frente se le
 * cuenta a la PC que lo tiene o lo terminó.
 *
 * «Copiar resumen» lo deja como texto, para pegarlo en un informe o un mensaje.
 */
const card = "rounded-container border border-line bg-panel";

const moment = (iso: string) => new Intl.DateTimeFormat(intlLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
const pct = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "percent", maximumFractionDigits: 0 }).format(n);
const count = (n: number) => new Intl.NumberFormat(intlLocale()).format(n);

function Figure({ label, value, detail, tone }: { label: string; value: string; detail?: string | null; tone?: "warn" }) {
  return (
    <div className="bg-panel px-4 py-3">
      <p className="text-meta text-ink-muted">{label}</p>
      <p className={cn("text-[22px] font-semibold leading-7 tabular-nums", tone === "warn" ? "text-warn" : "text-ink")}>{value}</p>
      {detail ? <p className="text-meta text-ink-faint">{detail}</p> : null}
    </div>
  );
}

/** El cierre, como texto para pegar en otro lado. */
function asText(s: BoardSummary, tools: { tool: string; tokens?: number }[], redoShare: number): string {
  const lines = [
    s.finished ? tr("Cierre del proyecto") : tr("Resumen del proyecto hasta ahora"),
    s.startedAt ? (s.endedAt ? tr("Del {from} al {to}", { from: moment(s.startedAt), to: moment(s.endedAt) }) : tr("Desde el {from}", { from: moment(s.startedAt) })) : "",
    "",
    `${tr("Frentes terminados")}: ${tr("{done} de {total}", { done: s.done, total: s.fronts })}`,
    `${tr("Duración")}: ${dur(s.elapsedMs)}`,
    `${tr("Tiempo trabajado")}: ${dur(s.workedMs)}`,
    `${tr("Tiempo frenado")}: ${dur(s.stalledMs + s.waitingMs)}`,
    `${tr("Sesiones")}: ${count(s.sessions)}`,
    `${tr("Tokens")}: ${count(s.tokens)}${s.usd > 0 ? ` (${tr("{usd} informados", { usd: usd(s.usd) })})` : ""}`,
    `${tr("Se fue en repetir trabajo")}: ${pct(redoShare)}`,
    "",
    tr("Por PC"),
    ...s.offices.map((o) => `- ${floorLabel(o.floor)}: ${tr("{n, plural, one {# sesión} other {# sesiones}}", { n: o.sessions })} · ${tr("{n} tokens", { n: count(o.tokens) })} · ${dur(o.workedMs)} · ${tr("{done} de {total} frentes", { done: o.done, total: o.fronts })}`),
    ...(tools.length ? ["", tr("Por herramienta"), ...tools.map((t) => `- ${toolInfo(t.tool)?.name ?? t.tool}: ${t.tokens ? tr("{n} tokens", { n: count(t.tokens) }) : tr("no informa tokens")}`)] : []),
    "",
    tr("Por frente"),
    ...s.rows.map((r) => `- ${r.id} ${r.title}${r.floor ? ` (${floorLabel(r.floor)})` : ""}: ${dur(r.workedMs)} · ${tr("{n, plural, one {# sesión} other {# sesiones}}", { n: r.sessions })} · ${tr("{n} tokens", { n: count(r.tokens) })}`),
  ];
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function Closing() {
  // La misma consulta que el tablero: no pregunta de más
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const [copied, setCopied] = useState(false);
  const data = board.data;
  const s = data?.insight?.summary;
  const officesPaged = usePaged(s?.offices ?? [], 8);
  const rowsPaged = usePaged(s?.rows ?? [], 8);
  // Un opensoma anterior no manda el cierre, y sin nada tomado todavía no hay qué resumir
  if (!data?.shared || !s || !s.startedAt) return null;

  const tools = data.costs?.tools ?? [];
  const redoShare = s.tokens ? Math.min(1, s.redoTokens / s.tokens) : 0;
  const halted = s.stalledMs + s.waitingMs;

  async function copy() {
    if (!s) return;
    try {
      await navigator.clipboard.writeText(asText(s, tools, redoShare));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className={cn(card, "overflow-hidden")} aria-label={tr("Cierre del proyecto")} id="cierre-del-proyecto">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <ClipboardList size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
            {s.finished ? tr("Cierre del proyecto") : tr("Resumen del proyecto hasta ahora")}
            <span className={cn("rounded-full border px-2 py-0.5 text-meta font-medium", s.finished ? "border-ok/40 text-ok" : "border-line text-ink-muted")}>{s.finished ? tr("Terminado") : tr("{done} de {total} frentes", { done: s.done, total: s.fronts })}</span>
          </h2>
          <p className="text-meta text-ink-muted">
            {s.endedAt ? tr("Del {from} al {to}", { from: moment(s.startedAt), to: moment(s.endedAt) }) : tr("Desde el {from}", { from: moment(s.startedAt) })}
            {" · "}
            {tr("Suma las sesiones lanzadas desde los frentes, en todas las PCs.")}
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={() => void copy()}>
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? tr("Copiado") : tr("Copiar resumen")}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-px bg-line lg:grid-cols-5">
        <Figure label={tr("Duración")} value={dur(s.elapsedMs)} detail={s.finished ? tr("del primer frente tomado al último terminado") : tr("desde que se tomó el primer frente")} />
        <Figure label={tr("Tiempo trabajado")} value={dur(s.workedMs)} detail={halted ? tr("{time} frenado (sin cupo o esperando a una persona)", { time: dur(halted) }) : tr("sumando lo que cada frente estuvo tomado")} />
        <Figure label={tr("Sesiones")} value={count(s.sessions)} detail={tr("{n, plural, one {en # PC} other {en # PCs}}", { n: s.offices.filter((o) => o.sessions > 0 && o.floor !== "—").length })} />
        <Figure label={tr("Tokens")} value={tok(s.tokens)} detail={s.usd > 0 ? tr("{usd} informados", { usd: usd(s.usd) }) : null} />
        <Figure
          label={tr("Se fue en repetir trabajo")}
          value={pct(redoShare)}
          detail={tr("{n, plural, one {# vuelta del revisor o los tests} other {# vueltas del revisor o los tests}}", { n: s.rework })}
          tone={redoShare >= 0.3 ? "warn" : undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-px border-t border-line bg-line xl:grid-cols-2">
        <div className="bg-panel px-4 py-3">
          <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Por PC")}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-meta">
              <thead className="text-ink-muted">
                <tr className="border-y border-line">
                  <th className="py-1.5 pr-2 font-medium">{tr("PC")}</th>
                  <th className="px-2 py-1.5 text-right font-medium">{tr("Frentes")}</th>
                  <th className="px-2 py-1.5 text-right font-medium">{tr("Trabajó")}</th>
                  <th className="px-2 py-1.5 text-right font-medium">{tr("Sesiones")}</th>
                  <th className="py-1.5 pl-2 text-right font-medium">{tr("Tokens")}</th>
                </tr>
              </thead>
              <tbody>
                {officesPaged.rows.map((o) => (
                  <tr key={o.floor} className="border-b border-line last:border-b-0">
                    <td className="py-1.5 pr-2 text-ink">{o.floor === data.floor ? tr("{pc} (esta PC)", { pc: floorLabel(o.floor) }) : floorLabel(o.floor)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{tr("{done} de {total}", { done: o.done, total: o.fronts })}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{o.workedMs ? dur(o.workedMs) : "—"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{count(o.sessions)}</td>
                    <td className="py-1.5 pl-2 text-right tabular-nums text-ink">{tok(o.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...officesPaged.pager} label={tr("Páginas del cierre por PC")} className="pt-2" />
          {tools.length ? (
            <>
              <h3 className="mb-1.5 mt-3 text-meta font-medium text-ink-muted">{tr("Por herramienta")}</h3>
              <ul className="flex flex-wrap gap-2">
                {tools.map((t) => (
                  <li key={t.tool} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-meta text-ink">
                    <span className="font-medium">{toolInfo(t.tool)?.name ?? t.tool}</span>
                    <span className="tabular-nums text-ink-muted">{t.tokens ? tr("{n} tokens", { n: tok(t.tokens) }) : tr("no informa tokens")}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>

        <div className="bg-panel px-4 py-3">
          <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Por frente")}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-meta">
              <thead className="text-ink-muted">
                <tr className="border-y border-line">
                  <th className="py-1.5 pr-2 font-medium">{tr("Frente")}</th>
                  <th className="px-2 py-1.5 font-medium">{tr("PC")}</th>
                  <th className="px-2 py-1.5 text-right font-medium">{tr("Trabajó")}</th>
                  <th className="px-2 py-1.5 text-right font-medium">{tr("Sesiones")}</th>
                  <th className="py-1.5 pl-2 text-right font-medium">{tr("Tokens")}</th>
                </tr>
              </thead>
              <tbody>
                {rowsPaged.rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-b-0">
                    <td className="max-w-[220px] truncate py-1.5 pr-2 text-ink" title={r.title}>
                      <span className="mr-1.5 font-mono text-[11px] text-ink-faint">{r.id}</span>
                      {r.title}
                    </td>
                    <td className="px-2 py-1.5 text-ink-muted">{r.floor ? floorLabel(r.floor) : "—"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted" title={r.haltedMs ? tr("{time} frenado (sin cupo o esperando a una persona)", { time: dur(r.haltedMs) }) : undefined}>
                      {r.workedMs ? dur(r.workedMs) : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink-muted">{count(r.sessions)}</td>
                    <td className="py-1.5 pl-2 text-right tabular-nums text-ink">{tok(r.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...rowsPaged.pager} label={tr("Páginas del cierre por frente")} className="pt-2" />
        </div>
      </div>
      <p className="border-t border-line px-4 py-2 text-meta text-ink-faint">{tr("El tiempo de un frente se le cuenta a la PC que lo tiene o lo terminó. Una sesión lanzada por fuera de los frentes no entra en esta cuenta: queda en el consumo de su PC.")}</p>
    </section>
  );
}
