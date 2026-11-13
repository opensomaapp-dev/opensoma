"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { studioTerminal } from "@/lib/studio";
import { TOOL_NAMES } from "@/lib/tools";
import type { Tool } from "@/types/run";
import { tr } from "@/i18n/text";

/**
 * Una sesión abierta: la consola nativa de una herramienta, sola o como el agente de un rol, o el login de la
 * herramienta en una integración (`login`: ej. figma).
 */
export type ConsoleSession = { key: string; tool: Tool; role: string | null; title: string; login?: string | null };

type State = { sessions: ConsoleSession[]; active: string | null; seq: number };

type Ctx = {
  sessions: ConsoleSession[];
  active: string | null;
  setActive: (key: string) => void;
  /** Abre una sesión. Con `fresh`, siempre una nueva; si no, vuelve a la que ya había de esa herramienta y rol. */
  openConsole: (tool: Tool, role: string | null, opts?: { fresh?: boolean; navigate?: boolean; login?: string | null }) => void;
  close: (key: string) => void;
};

const ConsoleCtx = createContext<Ctx>({ sessions: [], active: null, setActive: () => {}, openConsole: () => {}, close: () => {} });

/** Sesiones de consola de las herramientas (pantalla Consolas), desde cualquier lugar del panel. */
export const useConsoles = () => useContext(ConsoleCtx);

export { TOOL_NAMES };

// ── Lista de sesiones: vive fuera de las pantallas y se guarda en la pestaña del navegador (sessionStorage), así sobrevive
//    a navegar y a recargar; las terminales en sí las mantiene opensoma y cada pestaña se vuelve a enganchar.
const STORAGE = "opensoma.consolas";
const EMPTY: State = { sessions: [], active: null, seq: 0 };
let state: State = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load(): State {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      const s = JSON.parse(sessionStorage.getItem(STORAGE) ?? "null");
      if (s && Array.isArray(s.sessions)) state = { sessions: s.sessions, active: s.active ?? null, seq: Number(s.seq) || 0 };
    } catch {
      /* sin almacenamiento: empieza vacío */
    }
  }
  return state;
}

function update(next: State) {
  state = next;
  try {
    sessionStorage.setItem(STORAGE, JSON.stringify(next));
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

/**
 * Sin opensoma, cada consola se abre en una ventana de terminal del sistema.
 */
export function ConsoleProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const current = useSyncExternalStore(subscribe, load, () => EMPTY);

  const openConsole = useCallback<Ctx["openConsole"]>(
    async (tool, role, { fresh = false, navigate = true, login = null } = {}) => {
      if (!studioTerminal()) {
        try {
          const res = await fetch("/api/console", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool, role, login }) });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message ?? tr("No se pudo abrir la consola"));
          toast.success(tr("Se abrió una terminal: {title}", { title: data.title }));
        } catch (err) {
          toast.error(err instanceof Error ? err.message : String(err));
        }
        return;
      }
      const s = load();
      // El login se abre siempre de nuevo: el de antes ya terminó (o quedó a medias)
      const same = !fresh && !login ? s.sessions.find((x) => x.tool === tool && x.role === role && !x.login) : undefined;
      if (same) update({ ...s, active: same.key });
      else {
        const seq = s.seq + 1;
        const key = `${tool}.${login ? `login-${login}` : (role ?? "libre")}.${seq}`;
        const n = s.sessions.filter((x) => x.tool === tool && x.role === role && (x.login ?? null) === login).length;
        const base = login ? `${login} · ${TOOL_NAMES[tool] ?? tool}` : role ? `${role} · ${TOOL_NAMES[tool] ?? tool}` : (TOOL_NAMES[tool] ?? tool);
        update({ sessions: [...s.sessions, { key, tool, role, login, title: n ? `${base} (${n + 1})` : base }], active: key, seq });
      }
      if (navigate) router.push("/consoles");
    },
    [router],
  );

  const close = useCallback((key: string) => {
    studioTerminal()?.close(`console:${key}`);
    const s = load();
    const rest = s.sessions.filter((x) => x.key !== key);
    update({ ...s, sessions: rest, active: s.active === key ? (rest.at(-1)?.key ?? null) : s.active });
  }, []);

  const setActive = useCallback((key: string) => update({ ...load(), active: key }), []);

  return (
    <ConsoleCtx.Provider value={{ sessions: current.sessions, active: current.active, setActive, openConsole, close }}>{children}</ConsoleCtx.Provider>
  );
}
