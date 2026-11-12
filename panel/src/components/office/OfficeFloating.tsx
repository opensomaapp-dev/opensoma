"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Building2, Maximize2, Minus, X } from "lucide-react";
import { OfficeCanvas } from "./OfficeCanvas";
import { useOffice } from "@/lib/hooks/use-office";
import { useAutoOpen } from "@/lib/hooks/office-preferences";
import { fetchRuns } from "./OfficePage";
import { tr } from "@/i18n/text";

/**
 * Ventanita de la oficina en la esquina: aparece sola cuando una sesión está trabajando (si la persona no lo apagó
 * en la pantalla Oficina) y la sigue en vivo. Cerrarla la oculta para esa sesión; minimizarla deja un botón chico.
 * Lee la lista de sesiones cada 15 s solo si la preferencia está prendida.
 */
export function OficinaFlotante() {
  const pathname = usePathname();
  const [autoOpen] = useAutoOpen();
  const [closed, setClosed] = useState<string[]>([]);
  const [small, setSmall] = useState(false);
  const onOffice = pathname === "/office" || pathname.startsWith("/office/");
  const runsQ = useQuery({ queryKey: ["oficina", "runs"], queryFn: fetchRuns, refetchInterval: 15_000, enabled: autoOpen && !onOffice });
  const run = autoOpen && !onOffice ? (runsQ.data ?? []).find((r) => r.working && !closed.includes(r.id)) : undefined;
  const office = useOffice(run ? { kind: "vivo", runId: run.id } : null);

  if (!run) return null;
  if (small) {
    return (
      <button
        type="button"
        onClick={() => setSmall(false)}
        className="fixed bottom-4 right-4 z-40 inline-flex h-9 items-center gap-2 rounded-full border border-line bg-popover px-3 text-meta text-ink shadow-lg hover:bg-surface-hover"
      >
        <Building2 size={14} className="text-accent" aria-hidden /> {tr("Oficina")}
      </button>
    );
  }
  return (
    <section aria-label={tr("Oficina de la sesión en curso")} className="fixed bottom-4 right-4 z-40 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-container border border-line bg-popover shadow-xl">
      <header className="flex items-center gap-1 border-b border-line px-2 py-1">
        <Building2 size={14} className="shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1 truncate px-1 text-meta font-medium text-ink" title={run.order}>
          {run.order.split("\n")[0]}
        </span>
        <Link href={`/office?run=${encodeURIComponent(run.id)}`} className="inline-flex size-7 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink" title={tr("Abrir la oficina")} aria-label={tr("Abrir la oficina")}>
          <Maximize2 size={13} aria-hidden />
        </Link>
        <button type="button" onClick={() => setSmall(true)} className="inline-flex size-7 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink" title={tr("Minimizar")} aria-label={tr("Minimizar")}>
          <Minus size={13} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setClosed((c) => [...c, run.id])}
          className="inline-flex size-7 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink"
          title={tr("Cerrar para esta sesión")}
          aria-label={tr("Cerrar para esta sesión")}
        >
          <X size={13} aria-hidden />
        </button>
      </header>
      {office.world ? (
        <OfficeCanvas world={office.world} compact label={tr("Oficina de la sesión {title}", { title: office.world.title })} />
      ) : (
        <div className="aspect-[384/216] bg-panel" />
      )}
    </section>
  );
}
