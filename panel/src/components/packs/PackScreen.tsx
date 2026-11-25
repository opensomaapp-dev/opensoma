"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bot, Boxes, CheckCircle2, Download, FileCode2, FileText, Plus, Puzzle, Settings2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/feedback";
import { NEW_PACK_AGENT, PackAgentDialog } from "@/components/packs/PackAgentDialog";
import { PackEditDialog } from "@/components/packs/PackEditDialog";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { Skeleton } from "@/components/ui/skeleton";
import { type Pack, exportPack, getPack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { type PackFileListItem, listPackAgents, listPackRules, listPackSkills, listPackTeams } from "@/lib/api/pack-files";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

const bare = (id: string) => id.replace(/\.md$/i, "");

/** Qué agentes usan cada skill, regla o plantilla del pack (lo que el pack les asigna). */
function usedBy(pack: Pack, kind: "skills" | "rules" | "templates"): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [agent, b] of Object.entries(pack.bindings)) {
    for (const x of b[kind] ?? []) out.set(bare(x), [...(out.get(bare(x)) ?? []), agent]);
  }
  return out;
}

/**
 * **Un pack**, en una sola pantalla: arriba sus datos (con «Editar pack» para cambiarlos) y abajo lo que trae, en
 * bloques de tarjetas —agentes, skills, reglas, plantillas y equipos listos—. Los agentes se crean y se editan en una
 * ventana, donde también se elige qué skills, reglas y plantillas usa cada uno; cada skill, regla y plantilla muestra
 * qué agentes la usan (o que nadie la usa todavía).
 */
export function PackScreen({ packId }: { packId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [editing, setEditing] = useState(params.get("editar") === "1");
  const [agent, setAgent] = useState<string | null>(null);
  // Recién importado (o creado copiando otro): un aviso con lo que trajo
  const [welcome, setWelcome] = useState(params.get("nuevo") === "1");
  const detail = useQuery({ queryKey: ["pack", packId], queryFn: () => getPack(packId) });
  const name = detail.data?.name;
  const agents = useQuery({ queryKey: ["pack-agents", name, "todos"], queryFn: () => listPackAgents(name!, { por_pagina: 100 }), enabled: Boolean(name) });
  const skills = useQuery({ queryKey: ["pack-skills", name, "todos"], queryFn: () => listPackSkills(name!, { por_pagina: 100 }), enabled: Boolean(name) });
  const rules = useQuery({ queryKey: ["pack-rules", name, "todos"], queryFn: () => listPackRules(name!, { por_pagina: 100 }), enabled: Boolean(name) });
  const teams = useQuery({ queryKey: ["pack-teams", name], queryFn: () => listPackTeams(name!), enabled: Boolean(name) });

  if (detail.isLoading) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
        <Skeleton className="h-24 bg-surface-sunk" />
        <Skeleton className="h-48 bg-surface-sunk" />
      </div>
    );
  }
  if (detail.isError || !detail.data) {
    if (detail.error instanceof ApiError && detail.error.status === 404) {
      return <EmptyState title={tr("No se encontró el pack")} description={tr("Puede haber sido eliminado o el enlace es incorrecto.")} actionLabel={tr("Ir a Packs")} onAction={() => router.push("/packs")} />;
    }
    return <ErrorState description={tr("No se pudo cargar el pack. Reintentar")} onRetry={() => detail.refetch()} />;
  }

  const pack = detail.data;
  const bySkill = usedBy(pack, "skills");
  const byRule = usedBy(pack, "rules");
  const byTemplate = usedBy(pack, "templates");
  const describe = (items: PackFileListItem[] | undefined, id: string) => items?.find((x) => bare(x.id) === bare(id))?.description ?? "";

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <Link href="/packs" className="inline-flex w-fit items-center gap-1 text-meta text-ink-muted hover:text-ink">
          <ArrowLeft size={13} aria-hidden /> {tr("Packs")}
        </Link>

        {/* Los datos del pack */}
        <header className="flex flex-wrap items-start gap-4 rounded-container border border-line bg-panel p-4">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-sunk text-accent">
            <Boxes size={24} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[22px] font-semibold leading-7 text-ink">{pack.name}</h2>
              {pack.version ? <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[11px] text-ink-muted">v{pack.version.replace(/^v/i, "")}</span> : null}
              {pack.area ? <span className="rounded bg-surface-sunk px-1.5 py-0.5 text-[11px] text-ink-muted">{pack.area}</span> : null}
            </div>
            <p className="mt-1 text-ui text-ink-muted">{pack.description || <span className="text-ink-faint">{tr("Sin descripción: contá para qué sirve con Editar pack.")}</span>}</p>
            {pack.note.trim() ? <p className="mt-1 line-clamp-2 text-meta text-ink-faint">{pack.note.trim()}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              title={tr("Baja el pack como archivo para pasarlo a otro proyecto u otra persona")}
              onClick={async () => {
                try {
                  await exportPack(pack.id);
                  toast.success(tr("Pack exportado"));
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : tr("No se pudo exportar. Reintentar"));
                }
              }}
            >
              <Download aria-hidden /> {tr("Exportar")}
            </Button>
            <Button variant="primary" onClick={() => setEditing(true)}>
              <Settings2 aria-hidden /> {tr("Editar pack")}
            </Button>
          </div>
        </header>

        {welcome ? (
          <section className="flex flex-wrap items-center gap-3 rounded-container border border-accent bg-accent-tint p-4">
            <CheckCircle2 size={20} className="shrink-0 text-accent-text" aria-hidden />
            <div className="min-w-0 flex-1">
              <h3 className="text-ui font-semibold text-ink">{tr("El pack ya está en el proyecto")}</h3>
              <p className="text-ui text-ink-muted">
                {tr("Lo que trajo está abajo, cada cosa en su bloque: agentes, skills, reglas y plantillas.")}{" "}
                {pack.teams.length ? tr("También trae un equipo listo: instalalo para empezar a trabajar con sus agentes.") : ""}
              </p>
            </div>
            {pack.teams.length ? (
              <Button variant="primary" nativeButton={false} render={<Link href="/teams" />}>
                <Users aria-hidden /> {tr("Ir a instalar el equipo")}
              </Button>
            ) : null}
            <Button variant="ghost" size="icon-sm" aria-label={tr("Cerrar el aviso")} onClick={() => setWelcome(false)}>
              <X aria-hidden />
            </Button>
          </section>
        ) : null}

        <Block
          icon={Bot}
          title={tr("Agentes")}
          hint={tr("Los roles que trae el pack. Tocá uno para cambiar lo que hace y lo que usa.")}
          count={pack.agents.length}
          action={
            <Button size="sm" variant="secondary" onClick={() => setAgent(NEW_PACK_AGENT)}>
              <Plus aria-hidden /> {tr("Nuevo agente")}
            </Button>
          }
          empty={tr("Todavía no hay agentes. Creá el primero: decís qué hace y elegís qué skills y reglas usa.")}
          items={pack.agents}
          render={(id) => {
            const b = pack.bindings[id];
            return (
              <Card key={id} onClick={() => setAgent(id)} icon={Bot} title={id} text={describe(agents.data?.items, id)}>
                <Chip icon={Puzzle} text={tr("{n, plural, one {# skill} other {# skills}}", { n: b?.skills.length ?? 0 })} dim={!b?.skills.length} />
                <Chip icon={FileText} text={tr("{n, plural, one {# regla} other {# reglas}}", { n: b?.rules.length ?? 0 })} dim={!b?.rules.length} />
                <Chip icon={FileCode2} text={tr("{n, plural, one {# plantilla} other {# plantillas}}", { n: b?.templates?.length ?? 0 })} dim={!b?.templates?.length} />
              </Card>
            );
          }}
        />

        <Block
          icon={Puzzle}
          title={tr("Skills")}
          hint={tr("Cómo se hace cada cosa. Un agente trabaja con las skills que tiene asignadas.")}
          count={pack.skills.length}
          action={
            <Button size="sm" variant="secondary" nativeButton={false} render={<Link href={`/packs/${pack.id}/skills/new`} />}>
              <Plus aria-hidden /> {tr("Nueva skill")}
            </Button>
          }
          empty={tr("Todavía no hay skills. Una skill explica paso a paso cómo hacer un tipo de trabajo.")}
          items={pack.skills}
          render={(id) => (
            <Card key={id} href={`/packs/${pack.id}/skills/${id}`} icon={Puzzle} title={id} text={describe(skills.data?.items, id)}>
              <Users2 agents={bySkill.get(id)} />
            </Card>
          )}
        />

        <Block
          icon={FileText}
          title={tr("Reglas")}
          hint={tr("Lo que siempre se respeta: límites, formatos, lo que no se hace.")}
          count={pack.rules.length}
          action={
            <Button size="sm" variant="secondary" nativeButton={false} render={<Link href={`/packs/${pack.id}/rules/new`} />}>
              <Plus aria-hidden /> {tr("Nueva regla")}
            </Button>
          }
          empty={tr("Todavía no hay reglas. Una regla dice algo que los agentes tienen que cumplir siempre.")}
          items={pack.rules}
          render={(id) => (
            <Card key={id} href={`/packs/${pack.id}/rules/${id}`} icon={FileText} title={bare(id)} text={describe(rules.data?.items, id)}>
              <Users2 agents={byRule.get(bare(id))} />
            </Card>
          )}
        />

        <Block
          icon={FileCode2}
          title={tr("Plantillas")}
          hint={tr("Los documentos modelo que los agentes completan (un informe, una especificación, un acta).")}
          count={pack.templates.length}
          empty={tr("Este pack no trae plantillas.")}
          items={pack.templates}
          render={(id) => (
            <Card key={id} icon={FileCode2} title={id} text="">
              <Users2 agents={byTemplate.get(id)} />
            </Card>
          )}
        />

        <Block
          icon={Users}
          title={tr("Equipos listos")}
          hint={tr("Equipos ya armados con los agentes del pack, para instalar y usar.")}
          count={pack.teams.length}
          action={
            pack.teams.length ? (
              <Button size="sm" variant="secondary" nativeButton={false} render={<Link href="/teams" />}>
                <Users aria-hidden /> {tr("Instalar en Equipos")}
              </Button>
            ) : undefined
          }
          empty={tr("Este pack no trae equipos armados: sumá sus agentes a tu equipo desde Equipos → Nuevo agente.")}
          items={pack.teams}
          render={(id) => {
            const t = teams.data?.find((x) => x.id === id);
            return (
              <Card key={id} icon={Users} title={id} text={t?.description ?? ""}>
                <Chip icon={Bot} text={tr("{n, plural, one {# agente} other {# agentes}}", { n: t?.roles.length ?? 0 })} dim={!t?.roles.length} />
              </Card>
            );
          }}
        />
      </div>

      <PackEditDialog pack={pack} open={editing} onOpenChange={setEditing} />
      <PackAgentDialog pack={pack} agentId={agent} onClose={() => setAgent(null)} />
    </div>
  );
}

/** Un bloque de la pantalla: su título, cuántos hay, su botón y las tarjetas (con paginador si son muchas). */
function Block<T>({ icon: Icon, title, hint, count, action, empty, items, render }: { icon: typeof Bot; title: string; hint: string; count: number; action?: ReactNode; empty: string; items: T[]; render: (item: T) => ReactNode }) {
  const { rows, pager } = usePaged(items, 12);
  return (
    <section className="overflow-hidden rounded-container border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <Icon size={17} className="shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            {title} <span className="rounded-full bg-surface-sunk px-1.5 text-[11px] font-normal tabular-nums text-ink-muted">{count}</span>
          </h3>
          <p className="text-meta text-ink-faint">{hint}</p>
        </div>
        {action}
      </div>
      {!items.length ? (
        <p className="px-4 py-6 text-ui text-ink-muted">{empty}</p>
      ) : (
        <>
          <ul className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">{rows.map(render)}</ul>
          <Pager {...pager} label={title} className="border-t border-line px-4 py-2" />
        </>
      )}
    </section>
  );
}

function Card({ icon: Icon, title, text, href, onClick, children }: { icon: typeof Bot; title: string; text: string; href?: string; onClick?: () => void; children?: ReactNode }) {
  const inner = (
    <>
      <span className="flex items-center gap-2">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-sunk text-ink-muted">
          <Icon size={14} aria-hidden />
        </span>
        <span className="min-w-0 truncate font-mono text-ui font-medium text-ink">{title}</span>
      </span>
      {text ? <span className="line-clamp-2 text-meta text-ink-muted">{text}</span> : null}
      <span className="mt-auto flex flex-wrap gap-1.5 pt-1">{children}</span>
    </>
  );
  const cls = "flex h-full w-full flex-col gap-1.5 rounded-container border border-line bg-surface p-3 text-left";
  const live = "transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <li>
      {href ? (
        <Link href={href} className={cn(cls, live)}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn(cls, live)}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}

function Chip({ icon: Icon, text, dim }: { icon: typeof Bot; text: string; dim?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded border border-line bg-surface-sunk px-1.5 py-0.5 text-[11px] tabular-nums", dim ? "text-ink-faint" : "text-ink-muted")}>
      <Icon size={11} aria-hidden /> {text}
    </span>
  );
}

/** Quiénes la usan: los agentes (hasta tres a la vista) o el aviso de que nadie la usa todavía. */
function Users2({ agents }: { agents?: string[] }) {
  if (!agents?.length) return <span className="rounded border border-warn bg-warn-tint px-1.5 py-0.5 text-[11px] text-warn">{tr("sin usar")}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-[11px] text-ink-muted" title={agents.join(", ")}>
      <Bot size={11} aria-hidden />
      {agents.slice(0, 3).join(", ")}
      {agents.length > 3 ? ` +${agents.length - 3}` : ""}
    </span>
  );
}
