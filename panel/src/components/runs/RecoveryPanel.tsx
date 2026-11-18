"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, MessageSquareText, Pencil, RotateCcw, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getRecovery, runAction, type Recovery } from "@/lib/api/runs";
import type { RunState } from "@/types/run";
import { ChangeRoleDialog } from "./ChangeRoleDialog";
import type { RoleLive } from "./use-run-stream";
import { tr } from "@/i18n/text";

/**
 * Sesión frenada: qué pasó, dónde (rol o tareas) y cómo destrabarla sin perder lo hecho. Las acciones salen del
 * diagnóstico del motor (src/run/recovery.mjs), así valen igual para cualquier área de trabajo.
 */
export function RecoveryPanel({ state, roles, onDone }: { state: RunState; roles: RoleLive[]; onDone: (wait?: boolean) => void }) {
  const q = useQuery({
    queryKey: ["run-recovery", state.id, state.status, state.updatedAt],
    queryFn: () => getRecovery(state.id),
  });
  const r = q.data;
  if (!r) {
    // Mientras carga (o si no hay diagnóstico): el motivo tal cual
    return state.reason ? <p className="rounded border border-danger bg-danger-tint px-3 py-2 text-ui text-danger">{state.reason}</p> : null;
  }
  return <Panel r={r} state={state} roles={roles} onDone={onDone} />;
}

function Panel({ r, state, roles, onDone }: { r: Recovery; state: RunState; roles: RoleLive[]; onDone: (wait?: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState<{ task: string | null } | null>(null);
  const [text, setText] = useState("");
  const [changing, setChanging] = useState<string | null>(null);
  const has = (a: Recovery["actions"][number]) => r.actions.includes(a);
  const rerun = has("rerun");
  const soft = r.kind === "nada_pendiente";

  async function act(body: Parameters<typeof runAction>[1], ok: string) {
    setBusy(true);
    try {
      await runAction(state.id, body);
      toast.success(ok);
      setGuide(null);
      setText("");
      // ¿Lo que elegiste pone a la sesión a trabajar? Entonces la pantalla queda bloqueada hasta que arranca
      // (`onDone(true)`): el equipo tarda unos segundos, y en ese rato se podía retomar dos veces. Los botones siguen
      // apagados hasta ese momento, sin hueco para un segundo toque
      const waits = body.action === "resume" || (body.action === "guide" && (body.resume || body.rerun));
      setTimeout(() => {
        onDone(waits);
        setBusy(false);
      }, 800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const roleLive = (id: string | null) => (id ? roles.find((x) => x.id === id) : undefined);
  const target = guide?.task ? r.tasks.find((t) => t.id === guide.task) : null;

  const guideForm = guide ? (
    <div className="mt-3 flex flex-col gap-2 rounded border border-line bg-panel p-2.5">
      <label className="text-meta text-ink-muted" htmlFor="indicacion">
        {target
          ? tr("Indicación para {id} ({v2})", { id: target.id, v2: target.owner ?? "quien la trabaja" })
          : r.tasks.length
            ? tr("Indicación para todas las tareas sin terminar")
            : tr("Indicación para {role}", { role: r.role })}
      </label>
      <Textarea
        id="indicacion"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder={tr("Lo que le falta para seguir: un dato, una decisión, dónde está algo, qué hacer distinto…")}
        autoFocus
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy || text.trim().length < 3}
          onClick={() =>
            act(
              {
                action: "guide",
                text,
                task: guide.task,
                role: guide.task || r.tasks.length ? null : r.role,
                resume: !rerun,
                rerun,
              },
              rerun ? tr("Vuelve a correr desde {role}", { role: r.role }) : tr("Indicación enviada: retomando la sesión"),
            )
          }
        >
          {rerun ? tr("Enviar y volver a correr") : tr("Enviar y retomar")}
        </Button>
        {!rerun ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || text.trim().length < 3}
            onClick={() =>
              act(
                {
                  action: "guide",
                  text,
                  task: guide.task,
                  role: guide.task || r.tasks.length ? null : r.role,
                  resume: false,
                  rerun: false,
                },
                tr("Indicación guardada"),
              )
            }
          >
            {tr("Solo guardar")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => setGuide(null)}>
          {tr("Cancelar")}
        </Button>
      </div>
    </div>
  ) : null;

  const changeDialog =
    changing && roleLive(changing) ? (
      <ChangeRoleDialog
        runId={state.id}
        role={roleLive(changing)!}
        planning={r.stage === "planificacion" && changing === r.role}
        open
        onOpenChange={(o) => !o && setChanging(null)}
        onDone={onDone}
      />
    ) : null;

  // «Nada pendiente» no es una falla: la sesión terminó bien. Se muestra en verde con lo que verificó el agente, y
  // volver a correr queda como opción por si sí faltaba algo.
  if (soft) {
    const detail = String(state.reason ?? "")
      .replace(/^[^\n]*no hay nada pendiente[^\n]*\n?/i, "")
      .replace(/\s*RESULTADO:\s*nada_pendiente\s*$/i, "")
      .trim();
    return (
      <section aria-label={tr("Resultado")} className="rounded border border-ok bg-ok-tint px-3 py-3 text-ui">
        <div className="flex items-start gap-2">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ok">{r.title}</p>
            <p className="mt-0.5 text-ink">{r.explanation}</p>
            {detail ? <p className="mt-2 whitespace-pre-wrap text-ink">{detail}</p> : null}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ok/30 pt-2">
          <span className="text-meta text-ink-muted">{tr("¿Sí faltaba algo?")}</span>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setGuide({ task: null })}>
            <MessageSquareText aria-hidden /> {tr("Decirle qué falta y volver a correr")}
          </Button>
          {r.role && roleLive(r.role) ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setChanging(r.role)}>
              <Pencil aria-hidden /> {tr("Probar con otra herramienta")}
            </Button>
          ) : null}
        </div>
        {guideForm}
        {changeDialog}
      </section>
    );
  }

  return (
    <section aria-label={tr("Cómo seguir")} className="rounded border border-danger bg-danger-tint px-3 py-3 text-ui">
      <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-danger">{r.title}</p>
          <p className="mt-0.5 text-ink">{r.explanation}</p>
          <p className="mt-1 text-meta text-ink-muted">{tr("Lo hecho hasta ahora está guardado: nada se pierde.")}</p>
          {state.reason ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-meta text-ink-muted">{tr("Ver el motivo completo")}</summary>
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-surface-sunk p-2 font-mono text-[11px] text-ink-muted">
                {state.reason}
              </pre>
            </details>
          ) : null}
        </div>
      </div>

      {r.tasks.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {r.tasks.map((t) => (
            <li key={t.id} className="rounded border border-line bg-panel px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink">{t.id}</span>
                <span className="min-w-0 flex-1 truncate text-ink">{t.title}</span>
                {t.owner ? <span className="text-meta text-ink-faint">{t.owner}</span> : null}
              </div>
              {t.reason ? (
                <p className="mt-1 line-clamp-3 text-meta text-ink-muted" title={t.reason}>
                  {t.reason}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => setGuide({ task: t.id })}>
                  <MessageSquareText aria-hidden /> {tr("Indicación")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  title={tr("Cuenta como terminada (ya no hace falta, o la resolviste a mano) y la sesión puede seguir")}
                  onClick={() => {
                    const why = window.prompt(tr("¿Por qué salteás {id}? (queda anotado)", { id: t.id }), tr("ya no hace falta"));
                    if (why !== null) act({ action: "skip", task: t.id, reason: why }, tr("{id} salteada. Retomá para seguir.", { id: t.id }));
                  }}
                >
                  <SkipForward aria-hidden /> {tr("Saltear")}
                </Button>
                {t.owner && roleLive(t.owner) ? (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setChanging(t.owner)}>
                    <Pencil aria-hidden /> {tr("Otra herramienta para")} {t.owner}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {has("resume") ? (
          <Button size="sm" disabled={busy} onClick={() => act({ action: "resume" }, tr("Retomando la sesión"))}>
            <RotateCcw aria-hidden /> {tr("Retomar")}
          </Button>
        ) : null}
        {has("guide") && !r.tasks.length && r.role ? (
          <Button size="sm" variant={has("resume") ? "secondary" : "default"} disabled={busy} onClick={() => setGuide({ task: null })}>
            <MessageSquareText aria-hidden /> {rerun ? tr("Indicarle a {role} y volver a correr", { role: r.role }) : tr("Indicación para {role} y retomar", { role: r.role })}
          </Button>
        ) : null}
        {has("guide") && r.tasks.length > 1 ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setGuide({ task: null })}>
            <MessageSquareText aria-hidden /> {tr("Indicación para todas")}
          </Button>
        ) : null}
        {has("change_tool") && r.role && roleLive(r.role) ? (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setChanging(r.role)}>
            <Pencil aria-hidden /> {tr("Otra herramienta para")} {r.role}
          </Button>
        ) : null}
        {has("reconnect") ? (
          <Link href="/integrations" className={buttonVariants({ size: "sm", variant: "secondary" })}>
            {tr("Reconectar")} {r.integration ?? tr("la integración")}
          </Link>
        ) : null}
        {has("login") ? (
          <Link href="/consoles" className={buttonVariants({ size: "sm", variant: "secondary" })}>
            {tr("Iniciar sesión (Consolas)")}
          </Link>
        ) : null}
        {has("budget") ? (
          <Link href="/teams/build" className={buttonVariants({ size: "sm", variant: "secondary" })}>
            {tr("Subir el tope de pasos (Límites)")}
          </Link>
        ) : null}
      </div>

      {guideForm}
      {changeDialog}
    </section>
  );
}
