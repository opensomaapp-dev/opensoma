"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquareShare, Plus, SquareTerminal, X } from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import { studioTerminal } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * Terminales del proyecto, abajo del Revisor (como en un editor): PowerShell en Windows, en la carpeta del proyecto,
 * para levantar la aplicación o correr los tests. Las mantiene Studio: siguen vivas al salir de la pantalla y se
 * vuelven a enganchar al volver.
 */

type Shell = { key: string; title: string };
type XTerm = { getSelection: () => string; buffer: { active: { length: number; getLine: (i: number) => { translateToString: (trim?: boolean) => string } | undefined } } };
/** Las terminales en pantalla (para tomar lo seleccionado o las últimas líneas y pasarlo al chat). */
const live = new Map<string, XTerm>();

/** Lo seleccionado en la terminal o, si no hay nada, las últimas líneas con texto. */
function terminalText(key: string, lines = 60) {
  const t = live.get(key);
  if (!t) return "";
  const sel = t.getSelection().trim();
  if (sel) return sel;
  const b = t.buffer.active;
  const out: string[] = [];
  for (let i = Math.max(0, b.length - 400); i < b.length; i++) out.push(b.getLine(i)?.translateToString(true) ?? "");
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.slice(-lines).join("\n").trim();
}
const storeKey = (runId: string) => `opensoma.revisor.${runId}.terminales`;

function load(runId: string): { shells: Shell[]; active: string | null; seq: number } {
  try {
    const s = JSON.parse(sessionStorage.getItem(storeKey(runId)) ?? "null");
    if (s && Array.isArray(s.shells)) return { shells: s.shells, active: s.active ?? null, seq: Number(s.seq) || s.shells.length };
  } catch {
    /* sin almacenamiento */
  }
  return { shells: [], active: null, seq: 0 };
}

export function TerminalPanel({
  runId,
  height,
  onResize,
  onHide,
  onSendToChat,
}: {
  runId: string;
  height: number;
  onResize: (h: number) => void;
  onHide: () => void;
  /** Pasar lo de la terminal (un error, por ejemplo) al chat con un agente */
  onSendToChat?: (text: string) => void;
}) {
  const [state, setState] = useState(() => load(runId));
  const api = studioTerminal();
  const save = (next: typeof state) => {
    setState(next);
    try {
      sessionStorage.setItem(storeKey(runId), JSON.stringify(next));
    } catch {
      /* queda en memoria */
    }
  };
  const add = () => {
    const seq = state.seq + 1;
    const key = `${runId}.${seq}`;
    save({ shells: [...state.shells, { key, title: tr("Terminal {seq}", { seq }) }], active: key, seq });
  };
  const close = (key: string) => {
    api?.close(`shell:${key}`);
    const rest = state.shells.filter((s) => s.key !== key);
    save({ ...state, shells: rest, active: state.active === key ? (rest.at(-1)?.key ?? null) : state.active });
  };
  // La primera vez que se abre el panel, una terminal lista
  const first = useRef(false);
  useEffect(() => {
    if (!first.current && api && !state.shells.length) {
      first.current = true;
      add();
    }
  });

  // Arrastrar el borde de arriba cambia el alto
  const drag = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const startH = height;
    const move = (ev: PointerEvent) => onResize(Math.min(Math.max(120, startH + startY - ev.clientY), window.innerHeight - 200));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <section aria-label={tr("Terminales")} className="flex shrink-0 flex-col border-t border-line bg-surface" style={{ height }}>
      <div onPointerDown={drag} className="h-1 cursor-row-resize bg-transparent hover:bg-accent/40" title={tr("Arrastrá para cambiar el alto")} />
      <div className="flex items-center gap-1 border-b border-line px-2">
        <span className="mr-2 inline-flex items-center gap-1 text-meta font-semibold text-ink">
          <SquareTerminal size={13} aria-hidden /> {tr("Terminal")}
        </span>
        {state.shells.map((s) => (
          <div
            key={s.key}
            className={cn("group flex items-center rounded-t border-b-2 text-meta", state.active === s.key ? "border-accent text-ink" : "border-transparent text-ink-muted hover:text-ink")}
          >
            <button type="button" onClick={() => save({ ...state, active: s.key })} onAuxClick={(e) => e.button === 1 && close(s.key)} className="px-2 py-1.5">
              {s.title}
            </button>
            <button type="button" onClick={() => close(s.key)} className="mr-1 rounded p-0.5 opacity-60 hover:bg-surface-hover hover:opacity-100" aria-label={tr("Cerrar {title}", { title: s.title })}>
              <X size={11} />
            </button>
          </div>
        ))}
        <button type="button" onClick={add} disabled={!api} className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-40" title={tr("Nueva terminal")} aria-label={tr("Nueva terminal")}>
          <Plus size={14} />
        </button>
        {onSendToChat && api ? (
          <button
            type="button"
            onClick={() => {
              const text = state.active ? terminalText(state.active) : "";
              if (!text) return;
              onSendToChat(`${tr("Revisá este error de la terminal y corregilo:")}\n\`\`\`\n${text}\n\`\`\``);
            }}
            disabled={!state.active}
            className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-meta font-medium text-accent hover:bg-surface-hover disabled:opacity-40"
            title={tr("Pasa lo seleccionado (o las últimas líneas) al chat con un agente")}
          >
            <MessageSquareShare size={13} aria-hidden /> {tr("Enviar al chat")}
          </button>
        ) : null}
        <button type="button" onClick={onHide} className={cn(onSendToChat && api ? "" : "ml-auto", "rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink")} title={tr("Ocultar (Ctrl+`)")} aria-label={tr("Ocultar las terminales")}>
          <X size={14} />
        </button>
      </div>
      <div className="relative min-h-0 flex-1 bg-black">
        {!api ? (
          <p className="p-4 text-ui text-ink-muted">{tr("Las terminales funcionan dentro de opensoma Studio (la app de escritorio).")}</p>
        ) : (
          state.shells.map((s) => (
            <div key={s.key} className={cn("absolute inset-0 p-1", state.active === s.key ? "" : "invisible")}>
              <ShellView sessionKey={s.key} visible={state.active === s.key} />
            </div>
          ))
        )}
      </div>
    </section>
  );
}

/** xterm.js enganchado a una terminal de Studio (node-pty). */
function ShellView({ sessionKey, visible }: { sessionKey: string; visible: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const fitRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const api = studioTerminal();
    const el = box.current;
    if (!api?.openShell || !el) return;
    let disposed = false;
    const cleanups: (() => void)[] = [];
    (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]);
      if (disposed) return;
      const term = new Terminal({ fontFamily: "Cascadia Mono, Consolas, monospace", fontSize: 13, cursorBlink: true, scrollback: 8000, theme: { background: "#000000" } });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(el);
      if (el.offsetWidth) fit.fit();
      live.set(sessionKey, term as unknown as XTerm);
      cleanups.push(() => (live.delete(sessionKey), term.dispose()));
      try {
        const r = await api.openShell!(sessionKey, term.cols, term.rows);
        if (disposed) return;
        if (r.buffer) term.write(r.buffer);
        cleanups.push(api.onData((p) => p.id === r.id && term.write(p.data)));
        cleanups.push(api.onExit((p) => p.id === r.id && term.write(" " + tr("\u001b[33m[La terminal terminó. Cerrala o abrí otra con +]\u001b[0m") + " ")));
        const input = term.onData((d) => api.input(r.id, d));
        cleanups.push(() => input.dispose());
        const refit = () => {
          if (!el.offsetWidth || !el.offsetHeight) return;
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
    return () => {
      disposed = true;
      for (const c of cleanups.reverse()) c();
    };
  }, [sessionKey]);
  useEffect(() => {
    if (visible) requestAnimationFrame(() => fitRef.current?.());
  }, [visible]);
  return <div ref={box} className="h-full w-full overflow-hidden" />;
}
