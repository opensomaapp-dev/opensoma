"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Settings2, Sparkles, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DoctorButton } from "@/components/runs/DoctorButton";
import { ImportPackDialog } from "@/components/packs/ImportPackDialog";
import { ToolBadge } from "@/components/runs/run-parts";
import { PlanUsage } from "@/components/runs/PlanUsage";
import { type InstalledTeam, type PackTeam, listInstalledTeams, teamAction } from "@/lib/api/teams";
import { getTeam } from "@/lib/api/team";
import { cn } from "@/lib/utils";
import type { TeamEditorData } from "@/types/team";
import { useCada } from "@/lib/live/live";
import { tr } from "@/i18n/text";

/**
 * Equipos: el equipo por defecto (el que se edita), los demás instalados (para elegir en cada sesión) y el uso de
 * los planes de las herramientas. Las sesiones están en Sesiones. «Importar pack» suma un pack de agentes (.zip o
 * .rar, el mismo diálogo que Packs): los equipos que trae aparecen en «Equipos de tus packs» para instalarlos.
 */
export function TeamsPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const qc = useQueryClient();
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 30_000 });
  const teams = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, refetchInterval: cada(10_000) });
  const [importing, setImporting] = useState(false);
  const importButton = (
    <Button size="sm" variant="secondary" onClick={() => setImporting(true)} title={tr("Sumá un pack de agentes (.zip o .rar): los equipos que trae aparecen en Equipos de tus packs para instalarlos")}>
      <Upload aria-hidden /> {tr("Importar pack")}
    </Button>
  );
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <TeamSummary data={team.data} loading={team.isLoading} importButton={importButton} />
        <InstalledTeams
          importButton={importButton}
          items={teams.data?.items ?? []}
          working={Boolean(teams.data?.working)}
          onChange={() => {
            qc.invalidateQueries({ queryKey: ["installed-teams"] });
            qc.invalidateQueries({ queryKey: ["team"] });
          }}
        />
        <PackTeams
          items={teams.data?.fromPacks ?? []}
          onChange={() => {
            qc.invalidateQueries({ queryKey: ["installed-teams"] });
            qc.invalidateQueries({ queryKey: ["team"] });
          }}
        />
        <PlanUsage />
      </div>
      <ImportPackDialog
        open={importing}
        onOpenChange={setImporting}
        onImported={() => {
          qc.invalidateQueries({ queryKey: ["installed-teams"] });
          qc.invalidateQueries({ queryKey: ["team"] });
        }}
      />
    </div>
  );
}

/** Resumen del equipo del proyecto, con acceso al editor. */
function TeamSummary({ data, loading, importButton }: { data?: TeamEditorData; loading: boolean; importButton: ReactNode }) {
  if (loading || !data) return null;
  if (!data.exists) {
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-container border border-accent bg-accent-tint p-4">
        <Users size={20} className="text-accent-text" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Primero armá tu equipo")}</h2>
          <p className="text-ui text-ink-muted">{tr("Contale a la IA qué hace tu empresa y qué querés automatizar y te propone el equipo completo, o armalo a mano.")}</p>
        </div>
        <Link href="/teams/architect" className="inline-flex h-control items-center gap-1.5 rounded bg-accent px-3 text-[13px] font-medium text-white hover:bg-accent-hover">
          <Sparkles size={16} aria-hidden /> {tr("Armar con IA")}
        </Link>
        <Link href="/teams/build" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover">
          <Users size={16} aria-hidden /> {tr("Armar a mano")}
        </Link>
        {importButton}
      </section>
    );
  }
  const roles = Object.entries(data.team?.roles ?? {});
  const ordered = data.order.length ? data.order.map((id) => [id, data.team!.roles[id]] as const).filter(([, r]) => r) : roles;
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="flex items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Equipo ·")} {data.team?.name}</h2>
        {data.problems.length ? <span className="text-meta text-danger">{data.problems.length} {tr("problema(s) en el equipo")}</span> : null}
        <div className="ml-auto">
          <DoctorButton />
        </div>
        <Link href="/teams/architect" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover" title={tr("Proponer otro equipo con IA a partir de tu empresa y tu proceso")}>
          <Sparkles size={16} aria-hidden /> {tr("Rediseñar con IA")}
        </Link>
        <Link href="/teams/build" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover">
          <Settings2 size={16} aria-hidden /> {tr("Editar equipo")}
        </Link>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {ordered.map(([id, r]) => (
          <li key={id} className={cn("flex items-center gap-1.5 rounded border border-line px-2 py-1", r.enabled === false && "border-dashed opacity-60")}>
            <span className={cn("text-ui font-medium text-ink", r.enabled === false && "line-through")}>{id}</span>
            {r.enabled === false ? <span className="text-[11px] text-ink-faint">{tr("desactivado")}</span> : null}
            <ToolBadge tool={r.tool} />
            {data.effective[id]?.fromPack ? <span className="text-[11px] text-accent-text">{data.effective[id].fromPack}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Los equipos instalados: el por defecto (el que se edita en Editar equipo) y los demás, para elegir en cada sesión. */
function InstalledTeams({ items, working, onChange, importButton }: { items: InstalledTeam[]; working: boolean; onChange: () => void; importButton: ReactNode }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;
  const act = async (action: "default" | "remove", name: string, isDefault = false) => {
    const others = items.filter((t) => t.name !== name && !t.error);
    const after = isDefault ? (others.length ? " " + tr("{name} pasa a ser el equipo por defecto.", { name: others[0].name }) : " " + tr("El proyecto queda sin equipo.")) : "";
    if (
      action === "remove" &&
      !window.confirm(
        tr("¿Eliminar el equipo {name}? Se borra su archivo y sus agentes generados.{after} Las skills, reglas y packs quedan en la biblioteca, y las sesiones que hizo, en su historial. No se puede deshacer.", { name, after }),
      )
    )
      return;
    setBusy(name);
    try {
      const r = await teamAction(action, name);
      toast.success(
        action === "default" ? tr("{name} es ahora el equipo por defecto", { name }) : tr("Se eliminó el equipo {name}{v2}", { name, v2: r.promoted ? `: ${r.promoted} es ahora el por defecto` : "" }),
      );
      if (r.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: r.conflicts.length }));
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="rounded-container border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Equipos instalados ·")} {items.length}</h2>
        <span className="text-meta text-ink-faint">{tr("En cada sesión elegís con cuál trabajar. Editar equipo cambia el por defecto.")}</span>
        <span className="ml-auto">{importButton}</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((t) => (
          <li key={t.name} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <Users size={15} className="shrink-0 text-ink-muted" aria-hidden />
            <span className="font-mono text-ui font-medium text-ink">{t.name}</span>
            {t.isDefault ? <span className="rounded-full border border-accent px-2 text-[11px] font-medium text-accent-text">{tr("por defecto")}</span> : null}
            <span className="text-meta text-ink-faint">{t.error ? <span className="text-danger">{t.error}</span> : tr("{roles} roles", { roles: t.roles })}</span>
            <span className="min-w-0 flex-1 truncate text-meta text-ink-muted">{t.description}</span>
            <span className="flex gap-1">
              {!t.isDefault ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null || working || Boolean(t.error)}
                  title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Pasa a ser el que se edita y el que usan las sesiones si no elegís otro")}
                  onClick={() => act("default", t.name)}
                >
                  {tr("Usar por defecto")}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                className="text-danger hover:text-danger"
                disabled={busy !== null || working}
                title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Borra el equipo y sus agentes generados")}
                onClick={() => act("remove", t.name, t.isDefault)}
              >
                <Trash2 aria-hidden /> {tr("Eliminar")}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Equipos listos de los packs que todavía no están en el proyecto: se suman como uno más, sin tocar el por defecto. */
function PackTeams({ items, onChange }: { items: PackTeam[]; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;
  const install = async (t: PackTeam) => {
    setBusy(t.id);
    try {
      const r = await teamAction("install", t.id);
      toast.success(tr("Equipo {name} instalado: elegilo en Nueva sesión", { name: t.name }));
      if (r.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: r.conflicts.length }));
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="rounded-container border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Equipos de tus packs ·")} {items.length}</h2>
        <span className="text-meta text-ink-faint">{tr("Instalalos para elegirlos al crear una sesión. El equipo por defecto no cambia.")}</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <Package size={15} className="shrink-0 text-ink-muted" aria-hidden />
            <span className="font-mono text-ui font-medium text-ink">{t.name}</span>
            {t.pack ? <span className="rounded-full border border-line px-2 text-[11px] text-ink-muted">{tr("pack")} {t.pack}</span> : null}
            <span className="min-w-0 flex-1 text-meta text-ink-faint">{t.error ? <span className="text-danger">{t.error}</span> : tr("{roles} roles", { roles: t.roles })}</span>
            <Button size="sm" variant="secondary" disabled={busy !== null || Boolean(t.error)} onClick={() => install(t)}>
              <Plus aria-hidden /> {busy === t.id ? tr("Instalando…") : tr("Instalar")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
