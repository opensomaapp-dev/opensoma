"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, ScrollText } from "lucide-react";
import { Pager, usePaged } from "@/components/ui/pager";
import type { AuditRow } from "@/app/api/audit/route";
import { floorLabel } from "@/lib/floor-names";
import { cn } from "@/lib/utils";
import { intlLocale, tr } from "@/i18n/text";

/**
 * **Auditoría** del proyecto: quién pidió, aprobó o cambió qué, desde dónde (la ventana, el celular u otra PC) y cuándo
 * (`run/audit.mjs` del motor). Junta las acciones sobre las sesiones de esta PC, los cambios del tablero del proyecto
 * (de todas las PCs: salen del repositorio) y las integraciones. Se baja entera como planilla.
 *
 * Los renglones los escribe el motor, en castellano: es un registro, no texto de la pantalla.
 *
 * Etapa 6 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";
const SOURCES = ["", "sesion", "tablero", "integracion"] as const;

export function Audit() {
  // Se lee cuando la persona la abre: recorre todas las sesiones
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<(typeof SOURCES)[number]>("");
  const audit = useQuery({
    queryKey: ["pisos", "auditoria"],
    queryFn: async () => {
      const r = await fetch("/api/audit", { cache: "no-store" });
      const body = (await r.json().catch(() => null)) as { rows?: AuditRow[]; message?: string } | null;
      if (!r.ok) throw new Error(body?.message ?? tr("No se pudo leer"));
      return body?.rows ?? [];
    },
    enabled: open,
    staleTime: 30_000,
  });
  const rows = (audit.data ?? []).filter((r) => !source || r.source === source);
  const paged = usePaged(rows, 15);
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(intlLocale(), { dateStyle: "short", timeStyle: "short" }).format(d);
  };
  const label = (s: string) => (s === "sesion" ? tr("Sesiones") : s === "tablero" ? tr("Tablero") : s === "integracion" ? tr("Integraciones") : tr("Todo"));

  return (
    <section className={cn(card)} aria-label={tr("Auditoría")}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <span className="text-ink-muted">
          <ScrollText size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Auditoría")}</h2>
          <p className="text-meta text-ink-muted">{tr("Quién pidió, aprobó o cambió qué, y desde dónde: las sesiones de esta PC, el tablero del proyecto (de todas las PCs) y las integraciones.")}</p>
        </div>
        {open ? (
          <a href="/api/audit?formato=csv" download className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover">
            <Download size={14} aria-hidden /> {tr("Bajar como planilla")}
          </a>
        ) : null}
        <button type="button" className="inline-flex h-control items-center rounded px-2 text-[13px] font-medium text-accent hover:underline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? tr("Ocultar") : tr("Ver")}
        </button>
      </div>

      {open ? (
        <div className="border-t border-line">
          <div className="flex flex-wrap gap-1.5 px-4 py-2" role="group" aria-label={tr("Filtrar por origen")}>
            {SOURCES.map((s) => (
              <button key={s || "todo"} type="button" aria-pressed={source === s} onClick={() => setSource(s)} className={cn("rounded-full border px-2.5 py-1 text-meta", source === s ? "border-accent bg-accent-tint text-accent-text" : "border-line text-ink-muted hover:bg-surface-hover")}>
                {label(s)}
              </button>
            ))}
          </div>
          {audit.isLoading ? <p className="px-4 py-3 text-meta text-ink-muted">{tr("Leyendo…")}</p> : null}
          {audit.isError ? <p className="px-4 py-3 text-meta text-danger">{(audit.error as Error).message}</p> : null}
          {audit.data && !rows.length ? <p className="px-4 py-3 text-meta text-ink-muted">{tr("Todavía no hay nada registrado.")}</p> : null}
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-meta">
                <thead className="text-ink-muted">
                  <tr className="border-y border-line">
                    <th className="px-4 py-1.5 font-medium">{tr("Cuándo")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Quién")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Desde")}</th>
                    <th className="px-2 py-1.5 font-medium">{tr("Qué")}</th>
                    <th className="px-4 py-1.5 font-medium">{tr("Dónde")}</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.rows.map((r, i) => (
                    <tr key={`${r.at}-${r.ref}-${i}`} className="border-b border-line last:border-b-0">
                      <td className="whitespace-nowrap px-4 py-1.5 tabular-nums text-ink-muted">{when(r.at)}</td>
                      <td className="px-2 py-1.5 text-ink">{r.who || "—"}</td>
                      <td className="px-2 py-1.5 text-ink-muted">{[r.floor ? floorLabel(r.floor) : null, r.via].filter(Boolean).join(" · ") || label(r.source)}</td>
                      <td className="px-2 py-1.5 text-ink">
                        {r.what}
                        {r.detail ? <span className="text-ink-faint"> · {r.detail}</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-1.5 font-mono text-[11px] text-ink-faint">{r.ref}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <Pager {...paged.pager} label={tr("Páginas de la auditoría")} className="px-4 py-2" />
        </div>
      ) : null}
    </section>
  );
}
