"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Hand, SquareTerminal, Undo2 } from "lucide-react";
import { toast } from "sonner";
import "@xterm/xterm/css/xterm.css";
import { Button } from "@/components/ui/button";
import { getStepHandoff, stepAction } from "@/lib/api/runs";
import type { RunEvent, Tool } from "@/types/run";
import { studioTerminal } from "@/lib/studio";
import { ToolBadge } from "./run-parts";
import { tr } from "@/i18n/text";


// Herramientas que retoman una sesión por id (src/run/handoff.mjs)
const HANDOFF_TOOLS: Tool[] = ["claude-code", "codex", "cursor", "opencode", "ollama", "kiro", "copilot"];

// Sin novedades este tiempo: puede estar trabado (opensoma avisa en el escritorio con el mismo umbral, run-watch.cjs)
const QUIET_MS = 10 * 60 * 1000;

type OpenStep = {
  step: number;
  role: string;
  task: string | null;
  tool: Tool;
  label: string;
  human: boolean;
  /** Cuántas veces pasó a manos de una persona (para saber si un pedido de control ya se atendió). */
  handoffs: number;
  /** Hora del último evento del paso y qué estaba haciendo. */
  lastAt: number;
  now: string | null;
};

/** Pasos que están corriendo ahora, qué hace cada uno y si alguno está en manos de una persona. */
function openSteps(events: RunEvent[]): OpenStep[] {
  const m = new Map<number, OpenStep>();
  for (const e of events) {
    if (e.type === "step_started") {
      m.set(e.step, { step: e.step, role: e.role, task: e.task, tool: e.tool, label: e.label, human: false, handoffs: 0, lastAt: Date.parse(e.at), now: null });
      continue;
    }
    if (e.type === "step_finished") {
      m.delete(e.step);
      continue;
    }
    const s = "step" in e && typeof e.step === "number" ? m.get(e.step) : undefined;
    if (!s) continue;
    s.lastAt = Date.parse(e.at);
    if (e.type === "activity") s.now = e.kind === "tool" ? e.text : e.text.split("\n")[0];
    if (e.type === "step_handoff" || e.type === "step_returned") s.human = e.type === "step_handoff";
    if (e.type === "step_handoff") s.handoffs++;
  }
  return [...m.values()];
}

const ago = (ms: number) => (ms < 60_000 ? tr("recién") : tr("hace {v1} min", { v1: Math.floor(ms / 60_000) }));

/** Hora actual que se actualiza sola (para "hace N min"). */
function useClock(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/**
 * "Tomar el control": la persona entra a la sesión del agente en una terminal, trabaja con él y se la devuelve al equipo.
 * Dentro de opensoma la terminal se ve acá; en el navegador se abre una ventana de terminal del sistema.
 */
export function StepControl({ runId, events, active }: { runId: string; events: RunEvent[]; active: boolean }) {
  const steps = useMemo(() => openSteps(events), [events]);
  // Pedidos de control: paso → traspasos que tenía al pedirlo (se atiende cuando llega uno nuevo)
  const [asked, setAsked] = useState<Map<number, number>>(new Map());
  const [shown, setShown] = useState<number | null>(null);
  const inStudio = Boolean(studioTerminal());
  const now = useClock(15_000);

  if (!active || steps.length === 0) return null;

  const act = async (step: number, action: "takeover" | "return" | "terminal") => {
    try {
      if (action === "return") studioTerminal()?.close(`${runId}#${step}`);
      const r = await stepAction(runId, step, action);
      if (action === "takeover") setAsked((m) => new Map(m).set(step, steps.find((s) => s.step === step)?.handoffs ?? 0));
      if (action === "return") {
        setShown((v) => (v === step ? null : v));
        toast.success(tr("Devuelto al equipo: el agente cierra el paso"));
      }
      if (action === "terminal" && r.commandLine) toast.success(tr("Se abrió una terminal con la sesión"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const copy = async (step: number) => {
    try {
      const { handoff } = await getStepHandoff(runId, step);
      if (!handoff?.commandLine) throw new Error(tr("Todavía no hay sesión para retomar"));
      await navigator.clipboard.writeText(handoff.commandLine);
      toast.success(tr("Comando copiado"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section aria-label={tr("Pasos en curso")} className="rounded-container border border-line bg-panel p-4">
      <h2 className="text-[15px] font-semibold text-ink">{tr("Trabajando ahora")}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {steps.map((s) => {
          const canTake = HANDOFF_TOOLS.includes(s.tool);
          const waiting = asked.get(s.step) === s.handoffs && !s.human;
          return (
            <li key={s.step} className={s.human ? "rounded border border-warn bg-warn-tint p-3" : "rounded border border-line p-3"}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink">{s.role}</span>
                {s.task ? <span className="font-mono text-meta text-ink-muted">{s.task}</span> : null}
                <ToolBadge tool={s.tool} />
                {s.human ? <span className="rounded-full border border-warn px-2 text-meta text-warn">{tr("En tus manos")}</span> : null}
                <div className="ml-auto flex flex-wrap gap-2">
                  {s.human ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => (inStudio ? setShown((v) => (v === s.step ? null : s.step)) : act(s.step, "terminal"))}>
                        <SquareTerminal aria-hidden /> {inStudio && shown === s.step ? tr("Ocultar terminal") : tr("Abrir terminal")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => copy(s.step)} title={tr("Para pegarlo en tu propia terminal")}>
                        <Copy aria-hidden /> {tr("Copiar comando")}
                      </Button>
                      <Button size="sm" onClick={() => act(s.step, "return")}>
                        <Undo2 aria-hidden /> {tr("Devolver al equipo")}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canTake || waiting}
                      title={canTake ? tr("Pausa al agente y abre su sesión para que trabajes con él") : tr("Esta herramienta no permite retomar la sesión")}
                      onClick={() => act(s.step, "takeover")}
                    >
                      <Hand aria-hidden /> {waiting ? tr("Pidiendo el control…") : tr("Tomar el control")}
                    </Button>
                  )}
                </div>
              </div>
              {s.human ? (
                <p className="mt-1 text-meta text-ink-muted">
                  {tr("El agente está en pausa con su conversación guardada. Trabajá con él en la terminal; cuando termines, devolvé el paso y él lo cierra.")}
                </p>
              ) : (
                <p className="mt-1 truncate text-meta text-ink-muted" title={s.now ?? undefined}>
                  {s.now ? <span className="font-mono text-ink">{s.now}</span> : tr("arrancando…")}
                  <span className="text-ink-faint"> · {ago(Math.max(0, now - s.lastAt))}</span>
                </p>
              )}
              {!s.human && now - s.lastAt >= QUIET_MS ? (
                <p className="mt-1 text-meta text-warn" role="status">
                  {tr("Sin novedades hace")} {Math.floor((now - s.lastAt) / 60_000)} {tr("min: puede estar trabado (o esperando un comando largo). Podés tomar el control para ver qué pasa, o detener la sesión.")}
                </p>
              ) : null}
              {s.human && inStudio && shown === s.step ? <StepTerminal runId={runId} step={s.step} /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Terminal de opensoma enganchada a la sesión del paso (xterm.js ↔ node-pty en opensoma). */
function StepTerminal({ runId, step }: { runId: string; step: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const api = studioTerminal();
    const el = box.current;
    if (!api || !el) return;
    let disposed = false;
    const cleanups: (() => void)[] = [];
    (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]);
      if (disposed) return;
      const term = new Terminal({ fontFamily: "Cascadia Mono, Consolas, monospace", fontSize: 13, cursorBlink: true, scrollback: 5000, theme: { background: "#000000" } });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(el);
      fit.fit();
      cleanups.push(() => term.dispose());
      try {
        const { id, buffer } = await api.open(runId, step, term.cols, term.rows);
        if (disposed) return;
        if (buffer) term.write(buffer);
        cleanups.push(api.onData((p) => p.id === id && term.write(p.data)));
        cleanups.push(api.onExit((p) => p.id === id && term.write(" " + tr("\u001b[33m[La sesión se cerró. Devolvé el paso al equipo para que el agente lo termine.]\u001b[0m") + " ")));
        const input = term.onData((d) => api.input(id, d));
        cleanups.push(() => input.dispose());
        const ro = new ResizeObserver(() => {
          fit.fit();
          api.resize(id, term.cols, term.rows);
        });
        ro.observe(el);
        cleanups.push(() => ro.disconnect());
        term.focus();
      } catch (err) {
        term.write(`\x1b[31m${err instanceof Error ? err.message : String(err)}\x1b[0m\r\n`);
      }
    })();
    // Al ocultarla no se corta la sesión: sigue viva en opensoma y se vuelve a enganchar
    return () => {
      disposed = true;
      for (const c of cleanups.reverse()) c();
    };
  }, [runId, step]);
  return <div ref={box} className="mt-3 h-[420px] overflow-hidden rounded border border-line bg-black p-2" />;
}
