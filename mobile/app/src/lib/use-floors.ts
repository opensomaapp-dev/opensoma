import { boardSummary, buildLevels, pickProject, pulseSummary, versionsOf, type Board } from '@/lib/floors';
import { loadFloorSources, rememberOfficeLooks } from '@/lib/office-colors';
import { useSession } from '@/lib/session';
import type { PersonQuestion } from '@/lib/types';
import { usePoll } from '@/lib/use-poll';

/**
 * El proyecto en todas las PCs vinculadas, listo para mostrar: los pisos (cada PC con lo que hace su equipo) y el
 * tablero que comparten, con los pedidos y las charlas entre oficinas. Lo usan Pisos y Meet, para que digan lo mismo.
 * Lo de cada PC se lee de esa PC (por el puente); el tablero, de la que se está mirando.
 */
export function useFloors() {
  const { api, link, links, project } = useSession();

  // Cada PC vinculada: si está conectada y el resumen de sus proyectos (las que no contestan quedan con su motivo)
  const floors = usePoll(() => loadFloorSources(links), 20_000);
  // El tablero del proyecto (lo comparten todas las PCs por el repositorio: alcanza con leerlo de una)
  const board = usePoll(() => api<Board>('GET', '/api/shared-board'), 15_000);
  // Las consultas sin responder de esa PC: un pedido a otra oficina puede ir atado a una
  const questions = usePoll(() => api<{ items: PersonQuestion[] }>('GET', '/api/questions'), 30_000);

  const sources = floors.data ?? [];
  const mine = pickProject(sources.find((s) => s.pc === link?.pc)?.items ?? null, project?.id ?? null);
  const levels = link ? buildLevels(link.pc, mine, sources, board.data?.shared ? board.data.tasks : []) : [];
  const ground = boardSummary(board.data);
  const pulse = pulseSummary(board.data ?? null);
  const versions = versionsOf(levels);
  const withProject = levels.filter((l) => l.project);
  // El color de cada oficina (su punto en las listas): el mismo que en las PCs
  rememberOfficeLooks(levels);

  return { floors, board, questions, sources, mine, levels, ground, pulse, versions, withProject };
}
