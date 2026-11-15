"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, GitMerge } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { IntegrationFront, IntegrationResult, IntegrationView } from "@/lib/fs/shared-board-fs";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * **Integración**: juntar en una sola rama lo que hicieron los frentes del proyecto, cada uno en su sesión y quizá en
 * otra PC (`run/integrate.mjs` del motor). Muestra los frentes en el orden en que se juntan y de dónde sale la rama de
 * cada uno; «Integrar» los junta en una copia aparte (la carpeta del proyecto no se toca) y deja el resultado como una
 * sesión terminada, de la que otra puede partir para verificar todo junto. Si dos frentes chocan, no queda nada a
 * medias: el choque vuelve al tablero como una tarea para la PC dueña.
 *
 * Etapa 5 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";

async function read(): Promise<IntegrationView> {
  const r = await fetch("/api/shared-board/integration", { cache: "no-store" });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? tr("No se pudo leer"));
  return data as IntegrationView;
}

const SOURCE: Record<IntegrationFront["source"], { text: string; tone: "ok" | "warn" | "muted" }> = {
  local: { text: tr("lista: su rama está en esta PC"), tone: "ok" },
  remote: { text: tr("lista: su rama está publicada"), tone: "ok" },
  unpublished: { text: tr("falta que esa PC publique su sesión"), tone: "warn" },
  none: { text: tr("se terminó sin una sesión: no tiene rama"), tone: "muted" },
  pending: { text: tr("todavía no terminó"), tone: "muted" },
};

export function Integration() {
  const queryClient = useQueryClient();
  // Mira el repositorio remoto: se pregunta cada tanto, no a cada rato
  const view = useQuery({ queryKey: ["pisos", "integracion"], queryFn: read, refetchInterval: 60_000 });
  const [busy, setBusy] = useState(false);
  // De dónde parte: "" = la rama principal; si no, una integración anterior (o la sesión que la verificó)
  const [onto, setOnto] = useState("");
  const data = view.data;
  // Sin tablero compartido, o sin ningún frente con sesión todavía, no hay nada que integrar
  if (!data?.shared || !data.fronts.some((f) => f.run)) return null;

  async function integrate() {
    setBusy(true);
    try {
      const r = await fetch("/api/shared-board/integration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ onto: onto || null }) });
      const body = (await r.json().catch(() => null)) as (IntegrationResult & { message?: string }) | null;
      if (!r.ok || !body) throw new Error(body?.message ?? tr("No se pudo completar la operación. Reintentar"));
      if (body.ok) toast.success(tr("{n, plural, one {# frente integrado} other {# frentes integrados}}", { n: body.merged.length }));
      else toast.error(tr("{front} choca con lo ya integrado: quedó una tarea para resolverlo", { front: body.conflict?.front ?? "" }));
      await Promise.all(["integracion", "tablero"].map((k) => queryClient.invalidateQueries({ queryKey: ["pisos", k] })));
      await queryClient.invalidateQueries({ queryKey: ["runs"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const last = data.last;
  const bases = data.bases ?? [];
  return (
    <section className={cn(card)} aria-label={tr("Integración de los frentes")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <GitMerge size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Integración")}</h2>
          <p className="text-meta text-ink-muted">{tr("Junta en una sola rama lo que hicieron los frentes terminados, en el orden del plan. No toca la carpeta del proyecto ni publica nada.")}</p>
        </div>
        {bases.length ? (
          <label className="flex items-center gap-1.5 text-meta text-ink-muted">
            {tr("Partir de")}
            <select className="h-control max-w-56 rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={bases.some((b) => b.run === onto) ? onto : ""} onChange={(e) => setOnto(e.target.value)} disabled={busy}>
              <option value="">{tr("la rama principal")}</option>
              {bases.map((b) => (
                <option key={b.run} value={b.run}>
                  {b.integration ? tr("la integración {id}", { id: b.run }) : tr("la sesión {id} (siguió a una integración)", { id: b.run })}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button type="button" disabled={busy || data.offline || data.ready === 0} onClick={() => void integrate()} title={data.ready === 0 ? tr("Todavía no hay ningún frente terminado con su rama disponible") : undefined}>
          <GitMerge aria-hidden /> {busy ? tr("Integrando…") : tr("{n, plural, one {Integrar # frente} other {Integrar # frentes}}", { n: data.ready })}
        </Button>
      </div>

      <ol>
        {data.fronts.map((f, i) => {
          const s = SOURCE[f.source];
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line px-4 py-2 text-meta last:border-b-0">
              <span className="w-5 text-right tabular-nums text-ink-faint">{i + 1}.</span>
              <span className="font-mono text-ink-faint">{f.id}</span>
              <span className="min-w-0 flex-1 truncate text-ui text-ink">{f.title}</span>
              {f.run ? <span className="text-ink-muted">{f.by}</span> : null}
              <span className={cn(s.tone === "ok" ? "text-ok" : s.tone === "warn" ? "text-warn" : "text-ink-faint")}>{s.text}</span>
            </li>
          );
        })}
      </ol>

      {last ? <LastResult r={last} /> : null}
    </section>
  );
}

/** Cómo salió la última integración hecha en esta PC. */
function LastResult({ r }: { r: IntegrationResult }) {
  if (!r.ok && r.conflict) {
    return (
      <div className="border-t border-line bg-warn-tint px-4 py-3 text-meta text-ink" role="status">
        <p className="flex items-center gap-1.5 font-medium text-warn">
          <AlertTriangle size={14} aria-hidden />
          {tr("La última integración se frenó: {front} choca con lo ya integrado ({list})", { front: `${r.conflict.front} ${r.conflict.title}`, list: r.conflict.with.join(", ") || r.base })}
        </p>
        {r.conflict.files.length ? <p className="mt-1 font-mono text-[11px] text-ink-muted">{r.conflict.files.slice(0, 8).join(" · ")}</p> : null}
        <p className="mt-1 text-ink-muted">
          {r.conflict.task
            ? tr("No quedó ninguna rama a medias. En el tablero está la tarea {task} para la PC que hizo ese frente: cuando la resuelva, integrá de nuevo.", { task: r.conflict.task })
            : tr("No quedó ninguna rama a medias. Resolvelo en la PC que hizo ese frente e integrá de nuevo.")}
        </p>
      </div>
    );
  }
  if (!r.ok || !r.run) return null;
  return (
    <div className="border-t border-line px-4 py-3 text-meta text-ink-muted" role="status">
      <p className="flex flex-wrap items-center gap-1.5 text-ink">
        <Check size={14} className="text-ok" aria-hidden />
        <span className="font-medium">{tr("Última integración: {list}", { list: r.merged.map((m) => m.front).join(", ") })}</span>
        {r.onto ? <span>{tr("sobre la sesión {id}", { id: r.onto })}</span> : null}
        <span className="font-mono text-[11px] text-ink-muted">{r.branch}</span>
        <Link href={`/sessions/${r.run}`} className="text-accent hover:underline">
          {tr("Ver")}
        </Link>
      </p>
      <p className="mt-1">{tr("Quedó como una sesión terminada: lanzá otra que parta de ella para verificar todo junto, o publicala para las otras PCs.")}</p>
      {r.missingContracts.length ? (
        <p className="mt-1 text-warn">
          {tr("Faltan archivos que los frentes dijeron que entregaban:")} <span className="font-mono text-[11px]">{r.missingContracts.map((c) => `${c.file} (${c.front})`).join(" · ")}</span>
        </p>
      ) : null}
      {r.contractIssues?.length ? (
        <div className="mt-1 text-warn">
          <p>{tr("Contratos para revisar:")}</p>
          <ul className="mt-0.5 list-disc pl-5">
            {r.contractIssues.map((c) => (
              <li key={`${c.front}-${c.from}-${c.file}`}>
                <span className="font-mono text-[11px]">{c.file}</span>{" "}
                {c.kind === "empty"
                  ? tr("({front}) está vacío", { front: c.front })
                  : c.kind === "unseen"
                    ? tr("lo entrega {from}; {front} trabajó sin tenerlo", { from: c.from, front: c.front })
                    : c.kind === "changed"
                      ? tr("lo entrega {from}; {front} lo cambió", { from: c.from, front: c.front })
                      : tr("lo entrega {from}; {front} tuvo una versión que no es la final", { from: c.from, front: c.front })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
