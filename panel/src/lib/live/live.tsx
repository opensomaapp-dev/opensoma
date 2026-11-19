"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/*
 * El panel en vivo: una sola conexión (Server-Sent Events, `/api/events`) por la que el servidor avisa qué cambió en
 * el proyecto (ver `watcher.ts`). Con cada aviso se vuelven a pedir **solo las pantallas de ese tema** (React Query
 * `invalidateQueries`), en vez de que cada pantalla pregunte todo cada pocos segundos.
 *
 * - Freno: con una sesión trabajando llegan varios avisos por segundo; cada tema se vuelve a pedir a lo sumo cada
 *   1,5 s, y siempre una última vez al final (así no se pierde el último cambio).
 * - Si se corta (el panel se reinicia), `EventSource` se reconecta solo; al volver, el servidor manda las versiones
 *   (`hola`) y se vuelve a pedir lo que cambió mientras tanto.
 * - Sin conexión, las pantallas siguen preguntando cada tanto como antes (`useIntervalo`).
 */

type Tema = "sesiones" | "consumo" | "tablero" | "equipo" | "chats" | "integraciones" | "planes" | "herramientas" | "git" | "specs" | "memoria";

/** Qué consultas de React Query muestran cada tema (por el comienzo de su `queryKey`). */
const CONSULTAS: Record<Tema, string[][]> = {
  sesiones: [["runs"], ["inicio"], ["oficina", "runs"], ["run-recovery"], ["consultas"], ["pisos", "local"]],
  consumo: [["inicio"], ["observabilidad"], ["consumo-sesion"], ["pisos", "local"]],
  tablero: [["board"], ["inicio"]],
  equipo: [["installed-teams"], ["team"], ["inicio"], ["onboarding"]],
  chats: [["agent-chats"], ["inicio"], ["oficina", "chat"], ["oficina", "chats"], ["chat"], ["chats"]],
  integraciones: [["inicio"], ["secrets"]],
  planes: [["tool-limits"]],
  herramientas: [["onboarding"], ["tool-limits"]],
  git: [["inicio"], ["code-git"]],
  specs: [["specs"]],
  memoria: [["memoria"], ["cerebro"]],
};

const FRENO_MS = 1500;

const VivoContext = createContext(false);

/** ¿Está conectado el aviso de cambios? (Las pantallas preguntan menos seguido.) */
export function useVivo() {
  return useContext(VivoContext);
}

/**
 * Cada cuánto preguntar: `ms` sin la conexión de avisos; con ella, solo de respaldo (por si algo cambia sin dejar
 * rastro, como una sesión cuyo proceso se cortó), cada minuto o más.
 */
export function useIntervalo(ms: number): number {
  return useVivo() ? Math.max(ms * 6, 60_000) : ms;
}

/** Lo mismo, para una pantalla con varias consultas: `const cada = useCada(); … refetchInterval: cada(5000)`. */
export function useCada(): (ms: number) => number {
  const vivo = useVivo();
  return (ms) => (vivo ? Math.max(ms * 6, 60_000) : ms);
}

export function VivoProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [conectado, setConectado] = useState(false);
  const ultimas = useRef<Partial<Record<Tema, number>>>({});

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const ultimo = new Map<Tema, number>();
    const pendientes = new Map<Tema, ReturnType<typeof setTimeout>>();
    const refrescar = (tema: Tema) => {
      ultimo.set(tema, Date.now());
      for (const queryKey of CONSULTAS[tema] ?? []) void qc.invalidateQueries({ queryKey });
    };
    // A lo sumo cada FRENO_MS por tema, con un último pedido al final de la ráfaga
    const pedir = (tema: Tema) => {
      if (pendientes.has(tema)) return;
      const espera = FRENO_MS - (Date.now() - (ultimo.get(tema) ?? 0));
      if (espera <= 0) return refrescar(tema);
      pendientes.set(
        tema,
        setTimeout(() => {
          pendientes.delete(tema);
          refrescar(tema);
        }, espera),
      );
    };
    const es = new EventSource("/api/events");
    es.addEventListener("hola", (ev) => {
      setConectado(true);
      // Reconectado: lo que cambió mientras no había conexión
      try {
        const versiones = JSON.parse((ev as MessageEvent).data) as Record<Tema, number>;
        const antes = ultimas.current;
        if (Object.keys(antes).length) for (const [t, v] of Object.entries(versiones) as [Tema, number][]) if (antes[t] !== v) pedir(t);
        ultimas.current = { ...versiones };
      } catch {}
    });
    es.onmessage = (ev) => {
      try {
        const { tema, v } = JSON.parse(ev.data) as { tema: Tema; v: number };
        ultimas.current[tema] = v;
        pedir(tema);
      } catch {}
    };
    es.onerror = () => setConectado(false);
    return () => {
      es.close();
      for (const t of pendientes.values()) clearTimeout(t);
    };
  }, [qc]);

  return <VivoContext.Provider value={conectado}>{children}</VivoContext.Provider>;
}
