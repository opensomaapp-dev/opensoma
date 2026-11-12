"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Stethoscope, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ProjectDataDialog } from "@/components/project/ProjectDataDialog";
import { tr } from "@/i18n/text";

/** action: el panel lo resuelve ahí mismo (ej. "project-data": formulario de los datos del proyecto) */
type Check = { status: "ok" | "warn" | "error"; label: string; detail?: string; fix?: string; action?: "project-data" };
type Doctor = { sections: { title: string; checks: Check[] }[]; errors: number; warnings: number };

async function fetchDoctor(team: string | null): Promise<Doctor> {
  const res = await fetch(`/api/doctor${team ? `?equipo=${encodeURIComponent(team)}` : ""}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo revisar"));
  return data;
}

const ICON = {
  ok: <CheckCircle2 size={14} className="text-ok" aria-label={tr("bien")} />,
  warn: <AlertTriangle size={14} className="text-warn" aria-label={tr("aviso")} />,
  error: <XCircle size={14} className="text-danger" aria-label={tr("problema")} />,
};

/**
 * "Revisar que esté todo listo": proyecto, herramientas y sesiones, conexiones y modelos locales (si hay).
 * `team`: el equipo a revisar (el de la sesión que se va a lanzar); sin él, el por defecto.
 */
export function DoctorButton({ team = null }: { team?: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Stethoscope aria-hidden /> {tr("Revisar que esté todo listo")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl border border-line bg-popover shadow-float sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("¿Está todo listo?")}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("Revisa el proyecto, las herramientas y sus sesiones, las conexiones y los modelos locales si el equipo usa alguno. No gasta nada.")}
            </DialogDescription>
          </DialogHeader>
          {open ? <DoctorResult team={team} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DoctorResult({ team }: { team: string | null }) {
  const q = useQuery({ queryKey: ["doctor", team], queryFn: () => fetchDoctor(team), staleTime: 0, gcTime: 0 });
  const [projectData, setProjectData] = useState(false);
  if (q.isLoading) {
    return (
      <p className="flex items-center gap-2 px-1 pb-2 text-ui text-ink-muted">
        <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Revisando (puede tardar unos segundos: le pregunta a cada herramienta)…")}
      </p>
    );
  }
  if (q.isError) return <p className="px-1 pb-2 text-ui text-danger">{String(q.error)}</p>;
  const d = q.data!;
  return (
    <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1 pb-1">
      <p
        className={cn(
          "rounded border px-3 py-2 text-ui",
          d.errors ? "border-danger bg-danger-tint text-danger" : d.warnings ? "border-warn bg-warn-tint text-warn" : "border-ok bg-ok-tint text-ok",
        )}
      >
        {d.errors
          ? tr("{errors} problema(s) a resolver antes de lanzar una orden{v2}", { errors: d.errors, v2: d.warnings ? ` · ${d.warnings} aviso(s)` : "" })
          : d.warnings
            ? tr("Listo para trabajar, con {warnings} aviso(s)", { warnings: d.warnings })
            : tr("Todo listo para que el equipo trabaje")}
      </p>
      {d.sections.map((s) => (
        <section key={s.title}>
          <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wide text-ink-muted">{s.title}</h3>
          <ul className="flex flex-col gap-1.5">
            {s.checks.map((c, i) => (
              <li key={`${c.label}-${i}`} className="flex gap-2">
                <span className="mt-0.5 shrink-0">{ICON[c.status]}</span>
                <div className="min-w-0">
                  <div className="text-ui text-ink">{c.label}</div>
                  {c.detail ? <div className="text-[11px] text-ink-muted">{c.detail}</div> : null}
                  {c.action === "project-data" && c.status !== "ok" ? (
                    <Button type="button" size="sm" className="mt-1" onClick={() => setProjectData(true)}>
                      {tr("Completar")}
                    </Button>
                  ) : c.fix && c.status !== "ok" ? (
                    <code className="mt-0.5 block select-all break-all rounded bg-surface-sunk px-1.5 py-0.5 font-mono text-[11px] text-ink">{c.fix}</code>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={() => q.refetch()} disabled={q.isFetching}>
          <RefreshCw aria-hidden className={cn(q.isFetching && "animate-spin")} /> {tr("Revisar de nuevo")}
        </Button>
      </div>
      <ProjectDataDialog open={projectData} onOpenChange={setProjectData} team={team} onSaved={() => void q.refetch()} />
    </div>
  );
}
