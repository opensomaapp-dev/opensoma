import { useMemo } from 'react';
import { boardSummary, buildLevels, pickProject, pulseSummary, versionsOf, type Board } from '@/lib/floors';
import { loadFloorSources, officeLook, rememberOfficeLooks } from '@/lib/office-colors';
import { useSession } from '@/lib/session';
import type { PersonQuestion } from '@/lib/types';
import { usePoll } from '@/lib/use-poll';
import type { BuildingFront, BuildingOffice } from '@/office/game/building';
import type { Look } from '@/office/game/people';

/**
 * El proyecto en todas las PCs vinculadas, listo para mostrar: los pisos (cada PC con lo que hace su equipo), el
 * tablero que comparten y **el edificio del juego** (las oficinas, los frentes de la vereda y las entregas entre
 * oficinas). Lo usan la pantalla Pisos (la lista) y la del edificio a pantalla completa, para que las dos digan lo
 * mismo. Lo de cada PC se lee de esa PC (por el puente); el tablero, de la que se está mirando.
 */
export function useBuilding() {
  const { api, link, links, project } = useSession();

  // Cada PC vinculada: si está conectada y el resumen de sus proyectos (las que no contestan quedan con su motivo)
  const floors = usePoll(() => loadFloorSources(links), 20_000);
  // El tablero del proyecto (lo comparten todas las PCs por el repositorio: alcanza con leerlo de una)
  const board = usePoll(() => api<Board>('GET', '/api/shared-board'), 30_000);
  // Cómo vistió la persona a su equipo en esta PC (para su sala en el edificio)
  const dressed = usePoll(() => api<{ roles?: Record<string, Partial<Look>> }>('GET', '/api/office/looks').catch(() => null), 60_000);
  // Las consultas sin responder de esa PC: un pedido a otra oficina puede ir atado a una
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', '/api/questions'), 30_000);

  const sources = floors.data ?? [];
  const mine = pickProject(sources.find((s) => s.pc === link?.pc)?.items ?? null, project?.id ?? null);
  const levels = link ? buildLevels(link.pc, mine, sources, board.data?.shared ? board.data.tasks : []) : [];
  const ground = boardSummary(board.data);
  const pulse = pulseSummary(board.data ?? null);
  const versions = versionsOf(levels);
  const withProject = levels.filter((l) => l.project);
  // El color de cada oficina (el traje de su Vos, su cartel, su punto en la lista): el mismo que en las PCs
  rememberOfficeLooks(levels);

  // El edificio del juego: las PCs que tienen el proyecto, la que se mira primero y las demás por nombre (siempre en
  // el mismo lugar), y los frentes del tablero para la planta baja (primero los que se pueden empezar)
  // (la lista se arma de nuevo en cada lectura: para no rehacer el edificio, se mira solo lo que la cambia)
  const changes = JSON.stringify(withProject.map((l) => [l.pc, l.name, l.team, l.state, l.sessions[0]?.id, l.sessions[0]?.status, l.sessions[0]?.working.map((w) => w.role), l.sessions[0]?.roles?.map((r) => r.id), l.tasks[0]?.id]));
  const inBuilding = useMemo(() => {
    const mineFirst = withProject.filter((l) => l.pc === link?.pc);
    const rest = withProject.filter((l) => l.pc !== link?.pc).sort((a, b) => a.name.localeCompare(b.name));
    return [...mineFirst, ...rest];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes, link?.pc]);
  const offices = useMemo<BuildingOffice[]>(
    () =>
      inBuilding.map((l) => {
        const session = l.sessions[0] ?? null;
        const roles = session?.roles?.length ? session.roles : (session?.working ?? []).map((w) => ({ id: w.role, tool: w.tool }));
        return {
          key: l.pc,
          name: l.name,
          // El cartel de su Vos (su equipo por defecto, que dice qué hace) y su color
          person: officeLook(l.pc)?.label ?? l.name,
          hue: officeLook(l.pc)?.hue ?? null,
          mine: l.pc === link?.pc,
          offline: l.state === 'offline',
          team: {
            roles,
            working: (session?.working ?? []).map((w) => w.role),
            title: session?.title ?? null,
            status: session?.status ?? null,
            waiting: l.state === 'waiting',
            tasksDone: session?.tasksDone ?? 0,
            tasksTotal: session?.tasksTotal ?? 0,
            front: session?.projectTask ?? (l.tasks[0] ? { id: l.tasks[0].id, title: l.tasks[0].title } : null),
          },
        };
      }),
    [inBuilding, link?.pc],
  );
  // Los pedidos entre oficinas que se respondieron: en el edificio, la persona de la oficina que respondió cruza a
  // entregarlo (cada oficina por su nombre en el tablero; la PC que se mira, por el suyo)
  const answered = JSON.stringify((board.data?.requests ?? []).filter((r) => r.status === 'answered' && r.answer).map((r) => [r.id, r.answer?.by.floor, r.from.floor, r.answer?.at ?? null]));
  const handovers = useMemo(() => {
    const myFloor = board.data?.floor ?? null;
    const indexOf = (floor: string | null) => (floor ? offices.findIndex((o) => o.name === floor || (o.mine && floor === myFloor)) : -1);
    return (JSON.parse(answered) as [string, string | null, string | null, string | null][])
      .map(([key, by, from, at]) => ({ key, from: indexOf(by), to: indexOf(from), at }))
      .filter((h) => h.from >= 0 && h.to >= 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, offices]);
  const boardTasks = board.data?.shared ? board.data.tasks : null;
  const fronts = useMemo<BuildingFront[]>(() => {
    const rank = { ready: 0, doing: 1, blocked: 2, done: 3 } as const;
    return (boardTasks ?? [])
      .map((t): BuildingFront => {
        const waitingFor = t.waitingFor ?? [];
        return { id: t.id, title: t.title, state: t.status === 'done' ? 'done' : t.status === 'doing' ? 'doing' : waitingFor.length ? 'blocked' : 'ready', office: t.claim?.floor ?? t.assignedTo ?? null, waitingFor, deliverables: null };
      })
      .sort((a, b) => rank[a.state] - rank[b.state]);
  }, [boardTasks]);

  return { floors, board, dressed, questions, sources, mine, levels, ground, pulse, versions, withProject, inBuilding, offices, handovers, fronts };
}
