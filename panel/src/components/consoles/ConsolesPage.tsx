"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, SquareTerminal, X } from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { getTeam } from "@/lib/api/team";
import { studioTerminal } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { TOOL_CATALOG } from "@/lib/tools";
import type { Tool } from "@/types/run";
import { TOOL_NAMES, useConsoles } from "./ConsoleSessions";
import { tr } from "@/i18n/text";

const ORDER: Tool[] = ["claude-code", "codex", "cursor", "copilot", "opencode", "kiro"];
// Las demás del catálogo (experimentales y de solo consola)
const OTHERS: Tool[] = TOOL_CATALOG.map((t) => t.id).filter((id) => !ORDER.includes(id) && id !== "ollama");

/**
 * Consolas: sesiones de las herramientas instaladas (la consola de siempre de cada una), en pestañas. Sirven para
 * iniciar sesión, probar o pedirle cosas como un agente del equipo, mientras el equipo trabaja. Son independientes
 * de los pasos de las corridas (para entrar a un paso en curso está "Tomar el control").
 */
export function ConsolesPage() {
  const { sessions, active, setActive, openConsole, close } = useConsoles();
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: 60_000 });
  const installed = team.data?.available.tools;
  const roles = Object.entries(team.data?.team?.roles ?? {}) as [string, { tool?: string }][];
  const inStudio = Boolean(studioTerminal());
  const current = sessions.find((s) => s.key === active) ?? null;

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-panel p-4" aria-label={tr("Abrir una sesión")}>
        <section>
          <h2 className="text-meta font-medium uppercase text-ink-faint">{tr("Nueva sesión")}</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {/* Solo las instaladas (mientras carga, las probadas): las demás se instalan desde el inicio de Studio */}
            {(installed ? [...ORDER, ...OTHERS].filter((t) => installed[t]) : ORDER).map((t) => {
              const ok = installed ? Boolean(installed[t]) : true;
              return (
                <li key={t}>
                  <button
                    type="button"
                    disabled={!ok}
                    onClick={() => openConsole(t, null, { fresh: true, navigate: false })}
                    title={ok ? tr("Abrir una sesión nueva de {v1}", { v1: TOOL_NAMES[t] }) : tr("{v1} no está instalada (Primeros pasos)", { v1: TOOL_NAMES[t] })}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-ui text-ink hover:bg-surface-hover disabled:opacity-40"
                  >
                    <ToolIcon tool={t} size={16} />
                    <span className="flex-1">{TOOL_NAMES[t]}</span>
                    <Plus size={14} className="text-ink-faint" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {roles.length ? (
          <section>
            <h2 className="text-meta font-medium uppercase text-ink-faint">{tr("Como un agente del equipo")}</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {roles.map(([id, r]) => {
                const tool = (r.tool === "ollama" ? "opencode" : r.tool) as Tool;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => openConsole(tool, id, { navigate: false })}
                      title={tr("Abrir {v1} como {id}", { v1: TOOL_NAMES[tool] ?? tool, id })}
                      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-ui text-ink hover:bg-surface-hover"
                    >
                      <ToolIcon tool={tool} size={14} />
                      <span className="flex-1 truncate">{id}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <p className="text-meta text-ink-faint">
          {tr("Cada sesión es independiente: no ve ni toca los pasos que corre el equipo. Para entrar a un paso en curso, usá Tomar el control en la sesión.")}
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {sessions.length ? (
          <>
            <div className="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface px-2" role="tablist">
              {sessions.map((s) => (
                <div
                  key={s.key}
                  role="tab"
                  aria-selected={s.key === active}
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-1.5 rounded-t border-b-2 pl-3 pr-1 text-ui",
                    s.key === active ? "border-accent bg-surface-hover text-ink" : "border-transparent text-ink-muted hover:bg-surface-hover",
                  )}
                >
                  <button type="button" className="flex items-center gap-1.5" onClick={() => setActive(s.key)}>
                    <ToolIcon tool={s.tool} size={14} />
                    {s.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => close(s.key)}
                    className="grid size-6 place-items-center rounded text-ink-faint hover:bg-surface hover:text-ink"
                    aria-label={tr("Cerrar {title}", { title: s.title })}
                    title={tr("Cerrar (termina la sesión)")}
                  >
                    <X size={13} aria-hidden />
                  </button>
                </div>
              ))}
            </div>
            <div className="relative min-h-0 flex-1 bg-black">
              {sessions.map((s) => (
                <div key={s.key} className={cn("absolute inset-0 p-3", s.key !== active && "invisible")}>
                  <ConsoleTerminal sessionKey={s.key} tool={s.tool} role={s.role} login={s.login ?? null} visible={s.key === active} />
                </div>
              ))}
            </div>
            {current ? <p className="sr-only">{tr("Sesión activa:")} {current.title}</p> : null}
          </>
        ) : (
          <div className="grid flex-1 place-items-center p-8">
            <div className="max-w-md text-center">
              <SquareTerminal size={32} className="mx-auto text-ink-faint" aria-hidden />
              <h2 className="mt-3 text-[18px] font-semibold text-ink">{tr("Consolas")}</h2>
              <p className="mt-1 text-ui text-ink-muted">
                {inStudio
                  ? tr("Abrí una sesión de cualquiera de tus herramientas (o como un agente del equipo) desde la izquierda. Podés tener varias, y siguen abiertas aunque vayas a otra pantalla.")
                  : tr("Desde el navegador, cada sesión se abre en una ventana de terminal de tu sistema. En opensoma Studio se abren acá, en pestañas.")}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Una sesión: xterm.js enganchado a la terminal de Studio (node-pty). Al volver a la pantalla, retoma lo que mostró. */
function ConsoleTerminal({
  sessionKey,
  tool,
  role,
  login,
  visible,
}: {
  sessionKey: string;
  tool: Tool;
  role: string | null;
  login: string | null;
  visible: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fitRef = useRef<(() => void) | null>(null);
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
      if (el.offsetWidth) fit.fit();
      cleanups.push(() => term.dispose());
      try {
        const r = await api.openConsole(tool, role, sessionKey, term.cols, term.rows, login);
        if (disposed) return;
        if (r.buffer) term.write(r.buffer);
        else term.write(`\x1b[2m${r.title}${r.asRole ? " " + tr("(con el agente del rol)") : ""}${r.hint ? ` · ${r.hint}` : ""}\x1b[0m\r\n`);
        cleanups.push(api.onData((p) => p.id === r.id && term.write(p.data)));
        cleanups.push(api.onExit((p) => p.id === r.id && term.write(" " + tr("\u001b[33m[La sesión terminó. Cerrá la pestaña o abrí otra desde la izquierda.]\u001b[0m") + " ")));
        const input = term.onData((d) => api.input(r.id, d));
        cleanups.push(() => input.dispose());
        const refit = () => {
          if (!el.offsetWidth || !el.offsetHeight) return; // pestaña oculta
          fit.fit();
          api.resize(r.id, term.cols, term.rows);
        };
        fitRef.current = () => (refit(), term.focus());
        const ro = new ResizeObserver(refit);
        ro.observe(el);
        cleanups.push(() => ro.disconnect());
        refit();
        term.focus();
      } catch (err) {
        term.write(`\x1b[31m${err instanceof Error ? err.message : String(err)}\x1b[0m\r\n`);
      }
    })();
    // Al salir de la pantalla se suelta la vista; la sesión sigue viva en Studio
    return () => {
      disposed = true;
      for (const c of cleanups.reverse()) c();
    };
  }, [sessionKey, tool, role, login]);
  useEffect(() => {
    if (visible) requestAnimationFrame(() => fitRef.current?.());
  }, [visible]);
  return <div ref={box} className="h-full w-full overflow-hidden" />;
}
