"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { call as readSharedBoard } from "@/components/floors/SharedBoard";
import { useFloorNews } from "@/lib/floor-news";
import { buildingLevels, type BuildingLevel } from "@/lib/floors-building";
import { floorsOfProject, type FloorHealth, type FloorInput, type FloorsSummary } from "@/lib/floors-project";
import type { ProjectOverview } from "@/lib/fs/project-overview";
import type { SharedTask } from "@/lib/fs/shared-board-fs";
import { useCada } from "@/lib/live/live";
import { studioPisos, type Piso } from "@/lib/studio";
import { tr } from "@/i18n/text";

/**
 * **Este proyecto en todas las PCs**: qué oficinas lo tienen, qué hace cada una y el tablero que comparten. Es lo que
 * leen la pantalla Pisos y el edificio del juego (Oficina), con las mismas consultas (comparten lo ya leído).
 *
 * Lo de esta PC sale del panel; lo de las otras llega resumido por el puente, cada tanto (no avisa cuando cambia), y
 * solo dentro de opensoma. Qué proyecto de cada PC es «el mismo» lo decide su identidad compartida
 * (`engine/src/lib/shared-project.mjs`).
 */
export type ProjectIdentity = { shared: { id: string; repo: string } | null };
export type OtherFloors = { cuenta: string | null; error: string | null; floors: FloorInput[] };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? tr("No se pudo leer"));
  return r.json() as Promise<T>;
}

/** El resumen de los proyectos de cada una de las otras PCs (las que no contestan quedan con su error). */
export async function readOtherFloors(): Promise<OtherFloors> {
  const api = studioPisos();
  if (!api) return { cuenta: null, error: null, floors: [] };
  const lista = await api.lista();
  const floors = await Promise.all(
    (lista.pisos ?? []).map(async (p: Piso): Promise<FloorInput> => {
      const base = { pc: p.id, name: p.nombre, online: p.enLinea, openProject: p.proyecto, openTeam: p.equipo ?? null, owner: p.de ?? null };
      if (!p.enLinea) return { ...base, items: null };
      try {
        const res = await api.pedir(p.id, "/api/mobile/summary");
        if (res.status !== 200) return { ...base, items: null, error: (res.body as { error?: string } | null)?.error ?? tr("La otra PC respondió {status}", { status: res.status }) };
        const body = res.body as { items?: ProjectOverview[]; salud?: FloorHealth } | null;
        return { ...base, items: (body?.items ?? []) as ProjectOverview[], health: body?.salud ?? null };
      } catch (e) {
        return { ...base, items: null, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  return { cuenta: lista.cuenta ?? null, error: lista.error ?? null, floors };
}

export type ProjectBuilding = {
  /** Todavía leyendo lo de esta PC. */
  loading: boolean;
  inStudio: boolean;
  shared: { id: string; repo: string } | null;
  summary: FloorsSummary;
  /** Las oficinas que tienen este proyecto, esta PC primero. */
  levels: BuildingLevel[];
  /** Los frentes del tablero del proyecto (vacío si no hay tablero compartido). */
  tasks: SharedTask[];
  /** Con qué nombre figura esta PC en el tablero. */
  myFloor: string | null;
  /** No se llegó al remoto: el tablero es la última copia y no se lanza desde un frente. */
  boardOffline: boolean;
};

export function useProjectBuilding({ enabled = true }: { enabled?: boolean } = {}): ProjectBuilding & { others: OtherFloors | undefined; local: ProjectOverview | undefined; localError: Error | null; board: Awaited<ReturnType<typeof readSharedBoard>> | undefined } {
  const cada = useCada();
  const inStudio = Boolean(studioPisos());
  const mine = useQuery({ queryKey: ["pisos", "proyecto"], queryFn: () => getJson<ProjectIdentity>("/api/project"), staleTime: 60_000, enabled });
  const local = useQuery({ queryKey: ["pisos", "local"], queryFn: () => getJson<ProjectOverview>("/api/project/overview"), refetchInterval: cada(15_000), enabled });
  // Lo de las otras PCs no avisa cuando cambia: se pregunta cada tanto (va por el puente, no conviene más seguido)
  const others = useQuery({ queryKey: ["pisos", "otros"], queryFn: readOtherFloors, refetchInterval: 20_000, enabled: enabled && inStudio });
  // El tablero del proyecto: qué frente tiene tomado cada oficina y lo que falta repartir
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => readSharedBoard(), refetchInterval: 30_000, enabled });
  // Otra PC avisó que el tablero cambió (una llamada, un mensaje, una respuesta): se lee en el momento y sin usar lo
  // que se recordaba. Sin esto la Oficina se enteraba recién en su próxima consulta: una llamada tardaba hasta medio
  // minuto en entrar y los mensajes llegaban tarde o parecía que no llegaban
  const queryClient = useQueryClient();
  useFloorNews("tablero", () => {
    if (!enabled) return;
    void readSharedBoard(undefined, true)
      .then((b) => queryClient.setQueryData(["pisos", "tablero"], b))
      .catch(() => {});
  });

  const shared = mine.data?.shared ?? null;
  const summary = floorsOfProject(shared?.id ?? null, [
    { pc: null, name: tr("Esta PC"), online: true, openProject: null, items: local.data ? [local.data] : null, error: local.error ? String((local.error as Error).message) : null },
    ...(others.data?.floors ?? []),
  ]);
  const tasks = board.data?.shared ? board.data.tasks : [];
  const myFloor = board.data?.floor ?? null;
  return {
    loading: mine.isLoading || local.isLoading,
    inStudio,
    shared,
    summary,
    levels: buildingLevels(summary.withProject, tasks, myFloor),
    tasks,
    myFloor,
    boardOffline: Boolean(board.data?.offline),
    others: others.data,
    local: local.data,
    localError: (local.error as Error | null) ?? null,
    board: board.data,
  };
}
