"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Loader2, Pencil, Plus, Settings2, Sparkles, Trash2, Upload, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DoctorButton } from "@/components/runs/DoctorButton";
import { ImportPackDialog } from "@/components/packs/ImportPackDialog";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { ModelPicker } from "@/components/team/ModelPicker";
import { ToolOptions } from "@/components/team/TeamEditor";
import { TOOL_NAMES } from "@/lib/tools";
import { AgentFigure } from "@/components/office/LookEditor";
import { AgentDialog, NEW_AGENT } from "@/components/teams/AgentDialog";
import { NewTeamDialog } from "@/components/teams/NewTeamDialog";
import { TeamKnowledge } from "@/components/teams/TeamKnowledge";
import { TeamIntegrations } from "@/components/teams/TeamIntegrations";
import { ManualDialog } from "@/components/teams/ManualView";
import { ExportTeamButton } from "@/components/team/TeamShare";
import { Pager, usePaged } from "@/components/ui/pager";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { type InstalledTeam, type PackTeam, listInstalledTeams, teamAction } from "@/lib/api/teams";
import { TeamSaveError, getTeam, saveTeam } from "@/lib/api/team";
import { STAGE_LABEL, draftFromEditor, draftToYaml } from "@/lib/team-draft";
import { cn } from "@/lib/utils";
import type { TeamEditorData, ToolId } from "@/types/team";
import { useCada } from "@/lib/live/live";
import { tr } from "@/i18n/text";

/**
 * **Equipos**: todo lo del equipo en una pantalla (no hay «packs» aparte: un equipo son sus agentes y lo que saben).
 * Arriba, **tus equipos** (el por defecto es el que se ve y se edita; «Usar por defecto» pone otro), con **Nuevo equipo** e
 * **Importar equipo** (lo importado se instala solo). Debajo, el equipo por defecto: sus **agentes** (una tarjeta por
 * agente, con la persona de la oficina) y lo que sabe —**skills**, **reglas** y **plantillas**—, cada cosa con qué
 * agentes la usan (`TeamKnowledge`).
 */
export function TeamsPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const qc = useQueryClient();
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 30_000 });
  const teams = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, refetchInterval: cada(10_000) });
  // (la paleta de comandos y la bienvenida abren estas ventanas con ?nuevo=1 / ?importar=1)
  const params = useSearchParams();
  const [importing, setImporting] = useState(params.get("importar") === "1");
  const [creating, setCreating] = useState(params.get("nuevo") === "1");
  const working = Boolean(teams.data?.working);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["installed-teams"] });
    qc.invalidateQueries({ queryKey: ["team"] });
  };
  const importButton = (
    <Button size="sm" variant="secondary" onClick={() => setImporting(true)} title={tr("Traé un equipo que te pasaron (un archivo .zip o .rar): queda instalado, con sus agentes y todo lo que usan")}>
      <Upload aria-hidden /> {tr("Importar equipo")}
    </Button>
  );
  // Lo que se importa trae sus equipos ya armados: se instalan solos, así queda listo para usar
  // (mientras se instalan no se ofrecen «para sumar»: aparecían un instante y desaparecían)
  const [installing, setInstalling] = useState<string | null>(null);
  const installImported = async (pack: string) => {
    setInstalling(pack);
    try {
      const now = await listInstalledTeams();
      const fresh = now.fromPacks.filter((t) => t.pack === pack && !t.error);
      for (const t of fresh) await teamAction("install", t.id);
      if (fresh.length) toast.success(fresh.length === 1 ? tr("Equipo {name} instalado: ponelo por defecto para verlo o elegilo en Nueva sesión", { name: fresh[0].name }) : tr("{n} equipos instalados", { n: fresh.length }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      await Promise.all([qc.invalidateQueries({ queryKey: ["installed-teams"] }), qc.invalidateQueries({ queryKey: ["team"] })]);
      setInstalling(null);
    }
  };
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <InstalledTeams
          items={teams.data?.items ?? []}
          working={working}
          onChange={refresh}
          actions={
            <>
              {importButton}
              <Button size="sm" variant="primary" onClick={() => setCreating(true)} disabled={working} title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : undefined}>
                <Plus aria-hidden /> {tr("Nuevo equipo")}
              </Button>
            </>
          }
        />
        {installing ? (
          <p className="flex items-center gap-2 rounded-container border border-line bg-panel px-4 py-3 text-ui text-ink-muted" role="status">
            <Loader2 size={15} className="animate-spin text-accent" aria-hidden /> {tr("Instalando el equipo importado…")}
          </p>
        ) : null}
        <PackTeams items={(teams.data?.fromPacks ?? []).filter((t) => t.pack !== installing)} onChange={refresh} />
        <TeamSummary data={team.data} loading={team.isLoading} importButton={importButton} working={working} onChange={refresh} />
        {team.data?.exists ? <TeamKnowledge data={team.data} working={working} onChange={refresh} /> : null}
        {team.data?.exists ? <TeamIntegrations data={team.data} working={working} onChange={refresh} /> : null}
      </div>
      <NewTeamDialog open={creating} onOpenChange={setCreating} teams={teams.data?.items ?? []} onCreated={refresh} />
      <ImportPackDialog
        open={importing}
        onOpenChange={setImporting}
        onImported={(pack) => {
          void installImported(pack.name);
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
    if (!window.confirm(tr("¿Sacar a {id} del equipo? Sus skills y reglas quedan en el equipo, para otros agentes.", { id }))) return;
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
  // Cambiar la herramienta o el modelo desde la tarjeta: lo mismo que cambiarlo en su ventana y guardar
  const quick = async (id: string, patch: { tool?: ToolId; model?: string }) => {
    const draft = draftFromEditor(data, data.projectName);
    if (!draft) return;
    const now = draft.roles.find((x) => x.id === id);
    if (!now || ((patch.tool ?? now.tool) === now.tool && (patch.model ?? now.model) === now.model)) return;
    setBusy(id);
    try {
      const res = await saveTeam(draftToYaml({ ...draft, roles: draft.roles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
      toast.success(patch.tool ? tr("{id} ahora corre en {tool}", { id, tool: TOOL_NAMES[patch.tool] ?? patch.tool }) : tr("{id}: modelo cambiado", { id }));
      if (res.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: res.conflicts.length }));
      onChange();
    } catch (err) {
      toast.error(err instanceof TeamSaveError && err.problems.length ? err.problems.join(" · ") : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Agentes de")} {data.team?.name}</h2>
        <span className="rounded-full bg-surface-sunk px-1.5 text-[11px] tabular-nums text-ink-muted">{ordered.length}</span>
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
        <ExportTeamButton disabled={!data.exists} />
        <Link href="/teams/build" className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover" title={tr("El orden del trabajo, las integraciones, las aprobaciones y los límites del equipo")}>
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
                <span className="flex h-[76px] w-14 shrink-0 items-end justify-center overflow-hidden">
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
              {/* La herramienta y el modelo se cambian acá mismo, sin abrir la ventana del agente (se guarda al elegir) */}
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
                <label htmlFor={`card-tool-${id}`} className="flex items-center gap-1.5 text-meta text-ink-muted">
                  <ToolIcon tool={r.tool} size={14} /> {tr("Corre en")}
                </label>
                <select
                  id={`card-tool-${id}`}
                  value={r.tool}
                  disabled={busy !== null || working}
                  title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Cambiar la herramienta de este agente")}
                  onChange={(e) => {
                    const tool = e.target.value as ToolId;
                    // (cada herramienta tiene sus modelos: el modelo vuelve al de esa herramienta)
                    void quick(id, { tool, model: tool === "cursor" || tool === "kiro" || tool === "copilot" ? "auto" : "" });
                  }}
                  className="h-7 min-w-0 rounded border border-line-strong bg-surface px-1.5 text-meta font-medium text-ink disabled:opacity-60"
                >
                  <ToolOptions data={data} current={r.tool} />
                </select>
                <label htmlFor={`card-model-${id}`} className="text-meta text-ink-muted">
                  {tr("Modelo")}
                </label>
                <div className={cn(busy !== null || working ? "pointer-events-none opacity-60" : "")}>
                  <ModelPicker id={`card-model-${id}`} tool={r.tool} value={r.model ?? ""} onChange={(model) => void quick(id, { model })} ollamaUrl={data.team?.ollama?.url ?? ""} compact />
                </div>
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

/** Lo que queda en la primera línea de un equipo que nunca tuvo descripción (no es una descripción). */
const NO_DESCRIPTION = "Equipo de agentes de opensoma";

/**
 * **Equipos instalados**: una tarjeta por equipo del proyecto. El **por defecto** es el que se ve y se edita abajo (y el que usan
 * las sesiones si no elegís otro); «Usar por defecto» pasa otro a ese lugar. Arriba, importar uno o crear uno nuevo.
 */
function InstalledTeams({ items, working, onChange, actions }: { items: InstalledTeam[]; working: boolean; onChange: () => void; actions: ReactNode }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const { rows, pager } = usePaged(items, 9);
  const act = async (action: "default" | "remove", name: string, isDefault = false) => {
    const others = items.filter((t) => t.name !== name && !t.error);
    const after = isDefault ? (others.length ? " " + tr("{name} pasa a ser el equipo por defecto.", { name: others[0].name }) : " " + tr("El proyecto queda sin equipo.")) : "";
    if (action === "remove" && !window.confirm(tr("¿Eliminar el equipo {name}? Se borran sus agentes.{after} Las sesiones que hizo quedan en su historial. No se puede deshacer.", { name, after }))) return;
    setBusy(name);
    try {
      const r = await teamAction(action, name);
      toast.success(action === "default" ? tr("{name} es ahora el equipo por defecto", { name }) : tr("Se eliminó el equipo {name}{v2}", { name, v2: r.promoted ? `: ${tr("{name} es ahora el por defecto", { name: r.promoted })}` : "" }));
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
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">
            {tr("Equipos instalados")} <span className="ml-1 rounded-full bg-surface-sunk px-1.5 text-[11px] font-normal tabular-nums text-ink-muted">{items.length}</span>
          </h2>
          <p className="text-meta text-ink-faint">{tr("El equipo por defecto es el que ves y editás abajo, y el que usa una sesión si no elegís otro.")}</p>
        </div>
        {actions}
      </div>
      {!items.length ? (
        <p className="px-4 py-6 text-ui text-ink-muted">{tr("Todavía no hay equipos: creá uno o importá uno que te hayan pasado.")}</p>
      ) : (
        <>
          <ul className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((t) => (
              <li key={t.name} className={cn("flex flex-col gap-1.5 rounded border bg-surface p-3", t.isDefault ? "border-accent" : "border-line")}>
                <span className="flex items-center gap-2">
                  <Users size={15} className={cn("shrink-0", t.isDefault ? "text-accent" : "text-ink-muted")} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{t.name}</span>
                  {t.version ? (
                    <span className="shrink-0 rounded-full bg-surface-sunk px-1.5 text-[11px] tabular-nums text-ink-muted" title={tr("Versión del equipo instalado: {version}", { version: t.version })}>
                      {`v${t.version}`}
                    </span>
                  ) : null}
                  {t.isDefault ? <span className="rounded-full border border-accent px-2 text-[11px] font-medium text-accent-text">{tr("por defecto")}</span> : null}
                </span>
                <span className="line-clamp-2 min-h-[2.4em] text-meta text-ink-muted">{t.error ? <span className="text-danger">{t.error}</span> : (t.description && !t.description.startsWith(NO_DESCRIPTION) ? t.description : tr("Sin descripción"))}</span>
                <span className="mt-auto flex items-center gap-1 border-t border-line pt-2">
                  <span className="mr-auto text-meta text-ink-faint">{tr("{n, plural, one {# agente} other {# agentes}}", { n: t.roles })}</span>
                  {t.manual ? (
                    <Button size="sm" variant="ghost" onClick={() => setManual(t.name)} title={tr("Cómo usar este equipo para tu pedido, y qué hace cada agente, skill, regla y plantilla")}>
                      <BookOpen aria-hidden /> {tr("Manual")}
                    </Button>
                  ) : null}
                  {!t.isDefault ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy !== null || working || Boolean(t.error)}
                      title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Pasa a ser el que ves y editás abajo, y el que usan las sesiones si no elegís otro")}
                      onClick={() => act("default", t.name)}
                    >
                      {busy === t.name ? tr("Cambiando…") : tr("Usar por defecto")}
                    </Button>
                  ) : null}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-danger hover:text-danger"
                    disabled={busy !== null || working}
                    aria-label={tr("Eliminar el equipo {name}", { name: t.name })}
                    title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Eliminar el equipo {name}", { name: t.name })}
                    onClick={() => act("remove", t.name, t.isDefault)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          <Pager {...pager} label={tr("Equipos instalados")} className="border-t border-line px-4 py-2" />
        </>
      )}
      {manual ? <ManualDialog team={manual} open onOpenChange={(o) => (o ? null : setManual(null))} /> : null}
    </section>
  );
}

/** Equipos que vinieron en algo importado y todavía no están instalados (al importar se instalan solos; esto es por los de antes). */
function PackTeams({ items, onChange }: { items: PackTeam[]; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;
  const install = async (t: PackTeam) => {
    setBusy(t.id);
    try {
      const r = await teamAction("install", t.id);
      toast.success(tr("Equipo {name} instalado: ponelo por defecto para verlo o elegilo en Nueva sesión", { name: t.name }));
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
        <h2 className="text-[15px] font-semibold text-ink">{tr("Equipos para sumar ·")} {items.length}</h2>
        <span className="text-meta text-ink-faint">{tr("Ya están en el proyecto pero sin instalar. Sumalos para usarlos.")}</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <Users size={15} className="shrink-0 text-ink-muted" aria-hidden />
            <span className="text-ui font-medium text-ink">{t.name}</span>
            <span className="min-w-0 flex-1 text-meta text-ink-faint">{t.error ? <span className="text-danger">{t.error}</span> : tr("{n, plural, one {# agente} other {# agentes}}", { n: t.roles })}</span>
            <Button size="sm" variant="secondary" disabled={busy !== null || Boolean(t.error)} onClick={() => install(t)}>
              <Plus aria-hidden /> {busy === t.id ? tr("Instalando…") : tr("Sumar")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
