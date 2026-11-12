"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Bot, Download, FileText, Package, Pencil, Plus, Puzzle, Upload, Users, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

import { EmptyState, ErrorState } from "@/components/feedback";
import { ImportPackDialog } from "@/components/packs/ImportPackDialog";
import { PackReadmeSection } from "@/components/packs/PackReadmeSection";
import { PackSubnav } from "@/components/packs/PackSubnav";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  exportPack,
  getPack,
} from "@/lib/api";
import { can } from "@/lib/permissions";
import { ApiError } from "@/lib/api/client";
import { listPackAgents, listPackTeams } from "@/lib/api/pack-files";
import { cn } from "@/lib/utils";
import { tr, dateLocale } from "@/i18n/text";

type PackDetailProps = {
  packId: string;
  variant?: "page" | "panel";
  onClose?: () => void;
};

function formatRelative(iso: string): string {
  return formatDistanceToNow(new Date(iso), {
    addSuffix: true,
    locale: dateLocale(),
  });
}

/** La nota del pack como historial: «v8.4: …  v8.3: …» → [{ version, text }], la más nueva primero. */
function parseChangelog(note: string): { version: string | null; text: string }[] {
  const text = note.trim();
  if (!text) return [];
  const marks = [...text.matchAll(/(?:^|\s)(v\d+(?:\.\d+)*):\s/g)];
  if (!marks.length) return [{ version: null, text }];
  return marks.map((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? text.length) : text.length;
    return { version: m[1], text: text.slice(start, end).trim() };
  });
}

/** Primera frase útil de la descripción del agente (sin el «(core)» ni los detalles técnicos). */
function agentSummary(description: string): string {
  const d = description.replace(/\s+/g, " ").trim();
  if (!d) return tr("Sin descripción");
  return d.replace(/\s*\(core\)/i, "").split(/\.\s/)[0];
}

function Stat({ href, icon: Icon, label, value, hint }: { href: string; icon: typeof Puzzle; label: string; value: number | undefined; hint: string }) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-1 rounded-lg border border-line bg-panel p-4 transition-colors hover:border-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
    >
      <span className="flex items-center gap-1.5 text-meta text-ink-muted">
        <Icon size={14} aria-hidden /> {label}
        <ArrowRight size={13} aria-hidden className="ml-auto text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" />
      </span>
      <span className="text-[26px] font-semibold leading-8 tabular-nums text-ink">{value ?? "–"}</span>
      <span className="text-meta text-ink-faint">{hint}</span>
    </Link>
  );
}

function SectionHead({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold leading-[22px] text-ink">{title}</h3>
        {hint ? <p className="text-meta text-ink-faint">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

function Chip({ icon: Icon, children }: { icon: typeof Puzzle; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-line bg-surface-sunk px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">
      <Icon size={11} aria-hidden /> {children}
    </span>
  );
}

export function PackDetail({
  packId,
  variant = "page",
  onClose,
}: PackDetailProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const canEdit = can("pack:edit");
  const canCreate = can("pack:create");
  const isPanel = variant === "panel";
  const [importOpen, setImportOpen] = useState(false);

  const detailQuery = useQuery({
    queryKey: ["pack", packId],
    queryFn: () => getPack(packId),
  });

  const agentsQuery = useQuery({
    queryKey: ["pack-agents", detailQuery.data?.name, "detalle"],
    queryFn: () => listPackAgents(detailQuery.data!.name, { por_pagina: 100 }),
    enabled: Boolean(detailQuery.data?.name),
  });

  const teamsQuery = useQuery({
    queryKey: ["pack-teams", detailQuery.data?.name],
    queryFn: () => listPackTeams(detailQuery.data!.name),
    enabled: Boolean(detailQuery.data?.name),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="flex h-full flex-col gap-4 bg-canvas p-4">
        <Skeleton className="h-10 w-full bg-surface-sunk" />
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
            <Skeleton className="h-16 bg-surface-sunk" />
            <Skeleton className="h-16 bg-surface-sunk" />
          </div>
          <Skeleton className="h-48 bg-surface-sunk lg:col-span-7" />
        </div>
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const notFound =
      detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
    if (notFound) {
      return (
        <EmptyState
          title={tr("No se encontró el pack")}
          description={tr("Puede haber sido eliminado o el enlace es incorrecto.")}
          actionLabel={tr("Ir al listado")}
          onAction={() => router.push("/packs")}
        />
      );
    }
    return (
      <ErrorState
        description={tr("No se pudo cargar el pack. Reintentar")}
        onRetry={() => detailQuery.refetch()}
      />
    );
  }

  const pack = detailQuery.data;
  const agents = agentsQuery.data?.items ?? [];
  const changes = parseChangelog(pack.note ?? "");
  const version = changes[0]?.version ?? null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      <PackSubnav packId={pack.id} packName={pack.name} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Encabezado */}
        <header className="border-b border-line bg-panel px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-sunk text-accent">
              <Package size={24} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-[24px] font-semibold leading-8 text-ink">{pack.name}</h2>
                {version ? (
                  <span className="rounded-full border border-accent/50 bg-accent-tint px-2 py-0.5 font-mono text-[11px] font-medium text-accent-text">
                    {version}
                  </span>
                ) : null}
                <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink-muted">{tr("Training pack")}</span>
              </div>
              <p className="mt-0.5 text-ui text-ink-muted">
                {pack.profile}
                <span className="mx-2 text-line-strong">·</span>
                <span className="text-ink-faint">{tr("actualizado")} {formatRelative(pack.updated_at)}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canCreate ? (
                <Button type="button" variant="ghost" onClick={() => setImportOpen(true)}>
                  <Upload size={16} aria-hidden /> {tr("Importar")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  try {
                    await exportPack(pack.id);
                    toast.success(tr("Pack exportado"));
                  } catch (err) {
                    toast.error(err instanceof ApiError ? err.message : tr("No se pudo exportar. Reintentar"));
                  }
                }}
              >
                <Download size={16} aria-hidden /> {tr("Exportar")}
              </Button>
              {canEdit ? (
                <Button variant="primary" nativeButton={false} render={<Link href={`/packs/${pack.id}/edit`} />}>
                  <Pencil size={16} aria-hidden /> {tr("Editar pack")}
                </Button>
              ) : null}
              {isPanel && onClose ? (
                <Button type="button" variant="ghost" size="icon" aria-label={tr("Cerrar panel")} onClick={onClose}>
                  <X size={16} />
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        <div className="flex w-full flex-col gap-4 p-4 sm:p-6">
          {/* Indicadores */}
          <section className={cn("grid grid-cols-2 gap-3", !isPanel && "lg:grid-cols-4")}>
            <Stat href={`/packs/${pack.id}/agents`} icon={Bot} label={tr("Agentes")} value={agentsQuery.data?.total} hint={tr("roles que trae el pack")} />
            <Stat href={`/packs/${pack.id}/skills`} icon={Puzzle} label={tr("Skills")} value={pack.skills.length} hint={tr("cómo hacer cada cosa")} />
            <Stat href={`/packs/${pack.id}/rules`} icon={FileText} label={tr("Rules")} value={pack.rules.length} hint={tr("lo que siempre se respeta")} />
            <Stat href="/teams" icon={Users} label={tr("Equipos listos")} value={teamsQuery.data?.length} hint={tr("para instalar en Equipos")} />
          </section>

          <div className="grid gap-4">
            {/* Agentes y lo que recibe cada uno */}
            <section className="overflow-hidden rounded-lg border border-line bg-panel [&_ul]:-mr-px">
              <SectionHead
                title={tr("Agentes")}
                hint={tr("Qué hace cada uno y qué skills y rules recibe")}
                action={
                  canEdit ? (
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/packs/${pack.id}/edit`} />}>
                        {tr("Asignar skills")}
                      </Button>
                      <Button variant="secondary" size="sm" nativeButton={false} render={<Link href={`/packs/${pack.id}/agents/new`} />}>
                        <Plus size={14} aria-hidden /> {tr("Nuevo agente")}
                      </Button>
                    </div>
                  ) : null
                }
              />
              {agentsQuery.isLoading ? (
                <div className="grid gap-px p-4">
                  <Skeleton className="h-16 bg-surface-sunk" />
                  <Skeleton className="h-16 bg-surface-sunk" />
                </div>
              ) : !agents.length ? (
                <p className="px-4 py-8 text-ui text-ink-muted">{tr("Este pack todavía no trae agentes.")}</p>
              ) : (
                <ul className={cn("grid sm:grid-cols-2", !isPanel && "xl:grid-cols-3")}>
                  {agents.map((a) => {
                    const b = pack.bindings[a.id];
                    return (
                      <li key={a.id} className="border-b border-r border-line">
                        <Link href={`/packs/${pack.id}/agents/${a.id}`} className="group flex h-full gap-3 px-4 py-3 hover:bg-surface-hover">
                          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-sunk text-ink-muted group-hover:text-accent">
                            <Bot size={16} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate font-mono text-ui font-medium text-ink">{a.id}</span>
                              <ArrowRight size={14} aria-hidden className="ml-auto shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" />
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-meta text-ink-muted">{agentSummary(a.description)}</span>
                            <span className="mt-1.5 flex flex-wrap gap-1.5">
                              {b ? (
                                <>
                                  <Chip icon={Puzzle}>{b.skills.length} {tr("skills")}</Chip>
                                  <Chip icon={FileText}>{b.rules.length} {tr("rules")}</Chip>
                                </>
                              ) : (
                                <span className="text-[11px] text-ink-faint">{tr("sin skills asignadas")}</span>
                              )}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

          </div>

          <PackReadmeSection packName={pack.name} />
        </div>
      </div>

      <ImportPackDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          queryClient.invalidateQueries({ queryKey: ["pack", packId] });
          queryClient.invalidateQueries({ queryKey: ["packs"] });
          queryClient.invalidateQueries({ queryKey: ["pack-readme", packId] });
        }}
      />
    </div>
  );
}
