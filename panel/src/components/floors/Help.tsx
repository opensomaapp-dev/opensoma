"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Handshake, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Pager, usePaged } from "@/components/ui/pager";
import { listInstalledTeams } from "@/lib/api/teams";
import type { BoardHelp, HelpConfig } from "@/lib/fs/shared-board-fs";
import { floorLabel } from "@/lib/floor-names";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { call } from "./SharedBoard";

/**
 * **La ayuda entre oficinas** (*swarming*): cuando una PC terminó lo suyo y no tiene qué tomar del sprint, ayuda a las
 * que siguen trabajando. La sesión de un ítem le presta tareas que todavía no empezó; la PC libre las hace con su
 * equipo y la dueña las junta y las revisa (`run/help.mjs` del motor). Acá se prende por PC (es el permiso para subir
 * las ramas de la ayuda), se elige el equipo (automático o manual) y se ve qué se prestó.
 */
const card = "rounded-container border border-line bg-panel";

/** Cómo va cada tarea prestada (con texto fijo para cada estado: así se traduce). */
function statusOf(status: BoardHelp["status"]): { label: string; cls: string } {
  switch (status) {
    case "open":
      return { label: tr("esperando quién la tome"), cls: "text-ink-muted" };
    case "doing":
      return { label: tr("en curso"), cls: "text-accent-text" };
    case "done":
      return { label: tr("terminada: la junta la dueña"), cls: "text-ink" };
    case "merged":
      return { label: tr("juntada"), cls: "text-ok" };
    case "failed":
      return { label: tr("no se pudo: la hace la dueña"), cls: "text-warn" };
    default:
      return { label: tr("la hizo la dueña"), cls: "text-ink-faint" };
  }
}

async function saveHelp(body: Partial<HelpConfig>): Promise<HelpConfig> {
  const r = await fetch("/api/shared-board/help", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? tr("No se pudo guardar"));
  return data as HelpConfig;
}

export function Help() {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const data = board.data;
  const config: HelpConfig = data?.help ?? { on: false, mode: "auto", team: null };
  const teams = useQuery({ queryKey: ["equipos", "instalados"], queryFn: listInstalledTeams, enabled: config.on && config.mode === "manual", staleTime: 60_000 });
  const [busy, setBusy] = useState(false);
  const helps = [...(data?.helps ?? [])].reverse();
  const paged = usePaged(helps, 6);
  if (!data?.shared) return null;

  const change = async (body: Partial<HelpConfig>) => {
    setBusy(true);
    try {
      await saveHelp(body);
      await queryClient.invalidateQueries({ queryKey: ["pisos", "tablero"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const offered = Object.keys(data.helpers ?? {});
  const meIdle = offered.includes(data.floor);
  const others = offered.filter((f) => f !== data.floor);

  return (
    <section className={cn(card)} aria-label={tr("Ayuda entre oficinas")} id="ayuda-entre-oficinas">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <Handshake size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Ayuda entre oficinas")}</h2>
          <p className="text-meta text-ink-muted">
            {tr("Cuando una oficina termina lo suyo y no tiene qué tomar del sprint, ayuda a las que siguen: la sesión de un ítem le presta tareas que todavía no empezó, la otra PC las hace y la dueña las junta y las revisa.")}
          </p>
        </div>
      </div>

      {/* El interruptor, a la vista: una fila propia que dice si está prendida o apagada y qué significa */}
      <div className={cn("flex flex-wrap items-center gap-3 border-b border-line px-4 py-3", config.on ? "bg-accent-tint" : "bg-surface-sunk")}>
        <button
          type="button"
          role="switch"
          aria-checked={config.on}
          aria-label={tr("Esta PC ayuda y presta tareas")}
          disabled={busy}
          onClick={() => void change({ on: !config.on })}
          className={cn(
            "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
            config.on ? "border-accent bg-accent" : "border-line-strong bg-line",
          )}
        >
          <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", config.on ? "translate-x-6" : "translate-x-1")} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-ui font-semibold text-ink">
            {tr("Esta PC ayuda y presta tareas")}{" "}
            <span className={cn("ml-1 rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase", config.on ? "bg-ok-tint text-ok" : "bg-surface text-ink-muted")}>
              {config.on ? tr("Prendida") : tr("Apagada")}
            </span>
          </p>
          <p className="text-meta text-ink-muted">
            {config.on
              ? tr("Presta tareas cuando otra PC está libre y ayuda cuando ella está libre. Puede subir al repositorio remoto las ramas de la ayuda (nunca la principal).")
              : tr("Prendela para que esta PC ayude cuando termine lo suyo. Hay que prenderla en cada PC.")}
          </p>
        </div>
      </div>

      {config.on ? (
        <div className="flex flex-col gap-2 border-b border-line px-4 py-3">
          <h3 className="text-ui font-semibold text-ink">{tr("Con qué equipo ayuda esta PC")}</h3>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={tr("Con qué equipo ayuda esta PC")}>
            {(
              [
                { mode: "auto", title: tr("Automático"), text: tr("Usa un equipo instalado que tenga el rol que hace falta. Si no hay ninguno, instala el de la otra oficina desde su pack (si ese pack está en este proyecto).") },
                { mode: "manual", title: tr("Manual"), text: tr("Elegís vos el equipo. Así podés cambiarle las herramientas (en Equipos) antes de que ayude.") },
              ] as const
            ).map((o) => {
              const on = config.mode === o.mode;
              return (
                <button
                  key={o.mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={busy}
                  onClick={() => void change({ mode: o.mode })}
                  className={cn(
                    "flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50",
                    on ? "border-accent bg-accent-tint" : "border-line bg-surface hover:bg-surface-hover",
                  )}
                >
                  <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2", on ? "border-accent" : "border-line-strong")} aria-hidden>
                    {on ? <span className="size-2 rounded-full bg-accent" /> : null}
                  </span>
                  <span>
                    <span className="block text-ui font-semibold text-ink">{o.title}</span>
                    <span className="block text-meta text-ink-muted">{o.text}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {config.mode === "manual" ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="h-8 rounded-md border border-line bg-panel px-2 text-ui text-ink"
                value={config.team ?? ""}
                disabled={busy || teams.isLoading}
                onChange={(e) => void change({ team: e.target.value || null })}
                aria-label={tr("Equipo con el que ayuda esta PC")}
              >
                <option value="">{tr("Elegí un equipo…")}</option>
                {(teams.data?.items ?? []).map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
              <Link href="/teams" className="text-meta text-accent-text hover:underline">
                {tr("Cambiar sus herramientas")}
              </Link>
            </div>
          ) : null}
          {data.helpNeeds ? (
            <p className="flex items-start gap-1.5 rounded-md border border-warn px-2 py-1.5 text-meta text-warn">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> {data.helpNeeds}
            </p>
          ) : null}
          <p className="text-meta text-ink-faint">
            {meIdle
              ? tr("Esta PC terminó lo suyo y se ofrece para ayudar: toma sola la próxima tarea que le presten.")
              : tr("Cuando esta PC no tenga nada para tomar del sprint, se ofrece sola para ayudar.")}
            {others.length ? ` ${tr("Libres para ayudar: {pcs}.", { pcs: others.map(floorLabel).join(", ") })}` : ""}
          </p>
        </div>
      ) : null}

      <div className="px-4 py-3">
        <h3 className="mb-1.5 text-meta font-medium text-ink-muted">{tr("Tareas prestadas")}</h3>
        {!helps.length ? <p className="text-meta text-ink-faint">{tr("Todavía ninguna sesión prestó una tarea.")}</p> : null}
        <ul className="flex flex-col gap-1.5">
          {paged.rows.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-ui">
              <span className="font-mono text-[11px] text-ink-faint">{h.id}</span>
              <span className="font-mono text-[11px] text-ink-muted">{h.item}</span>
              <span className="min-w-0 flex-1 truncate text-ink" title={h.title}>
                {h.task}: {h.title}
              </span>
              <span className="text-meta text-ink-muted">
                {tr("de {owner}", { owner: floorLabel(h.owner.floor) || tr("otra oficina") })}
                {h.helper?.floor ? ` → ${floorLabel(h.helper.floor)}` : ""}
              </span>
              <span className={cn("text-meta", statusOf(h.status).cls)}>{statusOf(h.status).label}</span>
            </li>
          ))}
        </ul>
        <Pager {...paged.pager} label={tr("Páginas de tareas prestadas")} className="pt-2" />
      </div>
    </section>
  );
}
