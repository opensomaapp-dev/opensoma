"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ChevronRight, Clock, LoaderCircle, Server, XCircle } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Pager, usePaged } from "@/components/ui/pager";
import type { OfficeWorld, Verif } from "@/lib/office/engine";
import { AgentAvatar } from "./AgentAvatar";
import { HOLO, HOLO_BOX } from "./holo";
import { duration } from "@/lib/office/stats";
import { tr, intlLocale } from "@/i18n/text";

/*
 * Lo de adentro de la ventana del rack (va en un `HoloDialog`): la verificación que está corriendo (de qué tarea, quién
 * la llevó, con qué comando y hace cuánto), cuántas pasaron y fallaron en la sesión, y el historial con el final de lo
 * que devolvió cada una. Sale de `world.verifs` (lo arma el motor con `verify_started` y `verify`).
 */

const OK = "#16a34a";
const BAD = "#ff6b7a";

export function Verificacion({ world }: { world: OfficeWorld }) {
  const list = world.verifs ?? [];
  const running = list.find((v) => v.ok === null) ?? null;
  const past = list.filter((v) => v !== running);
  const { rows, pager } = usePaged(past, 5);
  const last = past[0] ?? null;

  return (
    <div className="oficina-holo-scroll relative min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-4 p-5 pr-12">
        <header>
          <DialogTitle className="oficina-holo-glow flex items-center gap-2 text-[18px] font-bold" style={{ color: HOLO.text }}>
            <Server size={18} aria-hidden /> {tr("Verificación")}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-meta" style={{ color: HOLO.muted }}>
            {tr("El rack corre las pruebas del proyecto cada vez que una tarea se integra, y una última al final.")}
          </DialogDescription>
        </header>

        {/* Ahora */}
        {running ? (
          <Ahora world={world} v={running} />
        ) : (
          <div className="flex items-center gap-3 rounded-md p-3" style={HOLO_BOX}>
            {last ? <Estado ok={last.ok} size={22} /> : <Clock size={22} style={{ color: HOLO.muted }} aria-hidden />}
            <p className="text-ui">
              {!last ? tr("Todavía no corrió ninguna verificación.") : last.ok ? tr("La última pasó{v1}.", { v1: last.task ? ` (${last.task})` : " (la final)" }) : tr("La última falló{v1}: abrila abajo para ver qué devolvió.", { v1: last.task ? ` (${last.task})` : " (la final)" })}
            </p>
          </div>
        )}

        {/* En la sesión */}
        <div className="grid grid-cols-2 gap-3">
          <Cuenta label={tr("Pasaron")} value={world.checks.ok} color={OK} />
          <Cuenta label={tr("Fallaron")} value={world.checks.fail} color={world.checks.fail ? BAD : HOLO.muted} />
        </div>

        {/* El historial */}
        {past.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="font-mono text-meta tracking-[0.2em] uppercase" style={{ color: HOLO.muted }}>
              {tr("Historial")}
            </h3>
            <ol className="flex flex-col gap-1.5">
              {rows.map((v, i) => (
                <li key={`${pager.page}-${i}`} className="oficina-holo-item" style={{ animationDelay: `${i * 40}ms` }}>
                  <Fila world={world} v={v} open={pager.page === 0 && i === 0 && v.ok === false} />
                </li>
              ))}
            </ol>
            <Pager {...pager} label={tr("Páginas del historial de verificaciones")} />
          </section>
        )}
      </div>
    </div>
  );
}

/** La que está corriendo: tarea, quién, comando y hace cuánto (se actualiza cada segundo). */
function Ahora({ world, v }: { world: OfficeWorld; v: Verif }) {
  const since = v.at ? Date.parse(v.at) : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const title = v.task ? world.taskInfo[v.task]?.title : null;
  return (
    <div className="flex items-center gap-3 rounded-md p-3" style={{ ...HOLO_BOX, border: `1px solid ${HOLO.line}`, boxShadow: "0 0 16px rgba(47, 111, 237,.18)" }}>
      {v.by ? <AgentAvatar world={world} role={v.by} size={44} active /> : <LoaderCircle size={28} className="animate-spin" style={{ color: "#2f6fed" }} aria-hidden />}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-ui font-semibold">
          <LoaderCircle size={14} className="shrink-0 animate-spin" style={{ color: "#2f6fed" }} aria-hidden />
          <span className="truncate">{v.task ? tr("Verificando {task}{v2}", { task: v.task, v2: title ? ` · ${title}` : "" }) : tr("Verificación final de la sesión")}</span>
        </p>
        <p className="mt-0.5 text-meta" style={{ color: HOLO.muted }}>
          {[v.by && tr("La llevó {by}", { by: v.by }), Number.isFinite(since) && tr("hace {v1}", { v1: duration(Math.max(0, now - since)) })].filter(Boolean).join(" · ") || tr("Corriendo…")}
        </p>
        {v.command && <Comando text={v.command} />}
      </div>
    </div>
  );
}

/** Una del historial: se abre para ver el final de lo que devolvió. */
function Fila({ world, v, open }: { world: OfficeWorld; v: Verif; open: boolean }) {
  const title = v.task ? world.taskInfo[v.task]?.title : null;
  const when = v.at ? new Date(v.at).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <details open={open} className="group rounded-md" style={HOLO_BOX}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-meta">
        <ChevronRight size={13} className="shrink-0 transition-transform group-open:rotate-90" style={{ color: HOLO.muted }} aria-hidden />
        <Estado ok={v.ok} size={15} />
        <span className="min-w-0 flex-1 truncate" title={title ?? undefined}>
          {v.task ? `${v.task}${title ? ` · ${title}` : ""}` : tr("Verificación final")}
        </span>
        {v.by && <span style={{ color: HOLO.muted }}>{v.by}</span>}
        {v.ms !== null && <span className="tabular-nums" style={{ color: HOLO.muted }}>{duration(v.ms)}</span>}
        {when && <span className="tabular-nums" style={{ color: HOLO.muted }}>{when}</span>}
      </summary>
      <div className="flex flex-col gap-2 px-3 pb-3">
        {v.command && <Comando text={v.command} />}
        {v.output ? (
          <pre className="oficina-holo-scroll max-h-56 overflow-auto rounded p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap" style={{ background: "rgba(28, 37, 64, 0.06)", border: `1px solid ${HOLO.soft}`, color: HOLO.text }}>
            {v.output}
          </pre>
        ) : (
          <p className="text-meta" style={{ color: HOLO.muted }}>
            {v.ok === null ? tr("Todavía corre.") : tr("No devolvió nada para mostrar.")}
          </p>
        )}
      </div>
    </details>
  );
}

function Estado({ ok, size }: { ok: boolean | null; size: number }) {
  if (ok === null) return <LoaderCircle size={size} className="shrink-0 animate-spin" style={{ color: "#2f6fed" }} aria-label={tr("Corriendo")} />;
  return ok ? <CheckCircle2 size={size} className="shrink-0" style={{ color: OK }} aria-label={tr("Pasó")} /> : <XCircle size={size} className="shrink-0" style={{ color: BAD }} aria-label={tr("Falló")} />;
}

function Comando({ text }: { text: string }) {
  return (
    <code className="mt-1 block truncate rounded px-1.5 py-0.5 font-mono text-[11px]" style={{ background: "rgba(28, 37, 64, 0.08)", color: HOLO.text }} title={text}>
      $ {text}
    </code>
  );
}

function Cuenta({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-md p-3" style={HOLO_BOX}>
      <p className="text-meta" style={{ color: HOLO.muted }}>
        {label}
      </p>
      <p className="text-[22px] font-bold tabular-nums" style={{ color, textShadow: `0 0 10px ${color}66` }}>
        {value}
      </p>
    </div>
  );
}
