"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Pencil, Plus, Settings2, Sparkles, Trash2, Upload, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DoctorButton } from "@/components/runs/DoctorButton";
import { ImportPackDialog } from "@/components/packs/ImportPackDialog";
import { ToolBadge } from "@/components/runs/run-parts";
import { AgentFigure } from "@/components/office/LookEditor";
import { AgentDialog, NEW_AGENT } from "@/components/teams/AgentDialog";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { type InstalledTeam, type PackTeam, listInstalledTeams, teamAction } from "@/lib/api/teams";
import { getTeam, saveTeam } from "@/lib/api/team";
import { STAGE_LABEL, draftFromEditor, draftToYaml } from "@/lib/team-draft";
import { cn } from "@/lib/utils";
import type { TeamEditorData } from "@/types/team";
import { useCada } from "@/lib/live/live";
import { tr } from "@/i18n/text";

/**
 * Equipos: el equipo por defecto (el que se edita), con una tarjeta de presentación por agente (editarlo o sacarlo),
 * y los demás instalados (para elegir en cada sesión). Las sesiones están en Sesiones; el uso de los planes de las
 * herramientas, en Sesiones y en Observabilidad. «Importar pack» suma un pack de agentes (.zip o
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
        <TeamSummary
          data={team.data}
          loading={team.isLoading}
          importButton={importButton}
          working={Boolean(teams.data?.working)}
          onChange={() => {
            qc.invalidateQueries({ queryKey: ["installed-teams"] });
            qc.invalidateQueries({ queryKey: ["team"] });
          }}
        />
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

/** El equipo del proyecto: una tarjeta por agente (la persona de la oficina), con editarlo en una ventana o sacarlo. */
function TeamSummary({ data, loading, importButton, working, onChange }: { data?: TeamEditorData; loading: boolean; importButton: ReactNode; working: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const { looks } = useOfficeLooks();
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
  // (en el orden del trabajo; los desactivados no están en el recorrido: van al final, para poder editarlos o sacarlos)
  const ordered = [...data.order.map((id) => [id, data.team!.roles[id]] as const).filter(([, r]) => r), ...roles.filter(([id]) => !data.order.includes(id))];
  // Sacar un agente: lo mismo que «Quitar» en Editar equipo y guardar (el recorrido se rearma sin él)
  const remove = async (id: string) => {
    if (!window.confirm(tr("¿Sacar a {id} del equipo? Se borran sus agentes generados; sus skills y reglas quedan en la biblioteca.", { id }))) return;
    const draft = draftFromEditor(data, data.projectName);
    if (!draft) return;
    setBusy(id);
    try {
      const roles = draft.roles.filter((r) => r.id !== id).map((r) => ({ ...r, returnsTo: r.returnsTo === id ? null : r.returnsTo, passesTo: r.passesTo === id ? null : r.passesTo }));
      const res = await saveTeam(draftToYaml({ ...draft, roles }));
      toast.success(tr("{id} salió del equipo", { id }));
      if (res.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: res.conflicts.length }));
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Equipo ·")} {data.team?.name}</h2>
        <span className="text-meta text-ink-faint">{ordered.length === 1 ? tr("1 agente") : tr("{n} agentes", { n: ordered.length })}</span>
        {data.problems.length ? <span className="text-meta text-danger">{data.problems.length} {tr("problema(s) en el equipo")}</span> : null}
        <div className="ml-auto">
          <DoctorButton />
        </div>
        <Button variant="secondary" onClick={() => setEditing(NEW_AGENT)} disabled={working} title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Sumar un agente al equipo")}>
          <UserPlus aria-hidden /> {tr("Nuevo agente")}
        </Button>
        <Link href="/teams/architect" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover" title={tr("Proponer otro equipo con IA a partir de tu empresa y tu proceso")}>
          <Sparkles size={16} aria-hidden /> {tr("Rediseñar con IA")}
        </Link>
        <Link href="/teams/build" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover">
          <Settings2 size={16} aria-hidden /> {tr("Editar equipo")}
        </Link>
      </div>
      {/* Una tarjeta de presentación por agente: quién es, qué hace, en qué herramienta y con qué modelo corre */}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ordered.map(([id, r]) => {
          const off = r.enabled === false;
          const stage = data.stages[id] ?? r.stage;
          return (
            <li key={id} className={cn("flex flex-col gap-2 rounded border border-line bg-surface p-3", off && "border-dashed opacity-60")}>
              <div className="flex items-end gap-3">
                {/* La persona del agente, como se ve en la oficina */}
                <span className="flex h-[76px] w-14 shrink-0 items-end justify-center overflow-hidden rounded bg-gradient-to-b from-panel to-surface-hover">
                  <AgentFigure role={id} index={Math.max(0, data.order.indexOf(id))} saved={looks[id]} height={72} />
                </span>
                <div className="min-w-0 flex-1 pb-1">
                  <p className={cn("break-words text-[14px] font-semibold leading-5 text-ink", off && "line-through")}>{id}</p>
                  <p className="mt-0.5 flex flex-wrap gap-1">
                    {stage ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{STAGE_LABEL[stage].title}</span> : null}
                    {r.area ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{r.area}</span> : null}
                    {r.replicas && r.replicas > 1 ? <span className="rounded bg-accent-tint px-1.5 py-0.5 text-[11px] text-accent-text">{tr("{n} a la vez", { n: r.replicas })}</span> : null}
                    {off ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-faint">{tr("desactivado")}</span> : null}
                  </p>
                </div>
              </div>
              <p className="line-clamp-3 text-meta text-ink-muted" title={r.description}>
                {r.description || <span className="text-ink-faint">{tr("Sin descripción")}</span>}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <ToolBadge tool={r.tool} />
                {r.model ? <span className="truncate font-mono text-[11px] text-ink-muted" title={r.model}>{r.model}</span> : null}
                {data.effective[id]?.fromPack ? <span className="text-[11px] text-accent-text">{data.effective[id].fromPack}</span> : null}
              </div>
              <div className="mt-auto flex items-center gap-1 border-t border-line pt-2">
                <Button size="sm" variant="ghost" onClick={() => setEditing(id)} title={tr("Cambiar cómo se ve y todo lo que hace")}>
                  <Pencil aria-hidden /> {tr("Editar")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-danger hover:text-danger"
                  disabled={busy !== null || working || ordered.length < 2}
                  title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : ordered.length < 2 ? tr("Es el único agente del equipo") : tr("Saca al agente del equipo")}
                  onClick={() => remove(id)}
                >
                  <Trash2 aria-hidden /> {busy === id ? tr("Sacando…") : tr("Eliminar")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <AgentDialog data={data} roleId={editing} onClose={() => setEditing(null)} onSaved={onChange} />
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
