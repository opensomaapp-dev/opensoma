import { pcStatus, request, teamTitle } from './api';
import type { ProjectOverview } from './dashboard';
import { buildLevels, pickProject, type FloorSource, type Level } from './floors';
import type { Link } from './link';
import { hueRgb, officeHues, type VosLook } from '../office/game/building';

/**
 * **El color de cada oficina** en el celular. Con el proyecto en dos o más PCs, cada una tiene su color: el traje de
 * su Vos (en su oficina y en el edificio), su cartel y su punto en Pisos. Sale del nombre de cada PC (`officeHues`,
 * del juego), así es el mismo color acá y en las PCs. Es la versión del celular de `panel/src/lib/floor-names.ts`.
 *
 * Pisos ya lee todas las PCs y lo anota (`rememberOfficeLooks`); la Oficina, si se abre sin haber pasado por Pisos,
 * las lee una vez (`loadFloorSources`).
 */
const looks = new Map<string, VosLook>();

/** El resumen de cada PC vinculada: si está conectada y sus proyectos (las que no contestan quedan con su motivo). */
export function loadFloorSources(links: Link[]): Promise<FloorSource[]> {
  type Summary = { items?: ProjectOverview[]; salud?: FloorSource['health'] };
  return Promise.all(
    links.map(async (l): Promise<FloorSource> => {
      const base = { pc: l.pc, name: l.pcNombre ?? 'PC' };
      try {
        const st = await pcStatus(l);
        if (!st.enLinea) return { ...base, name: st.pc ?? base.name, online: false, items: null };
        const s = await request<Summary>(l, 'GET', '/api/mobile/summary');
        return { ...base, name: st.pc ?? base.name, online: true, items: s.items ?? [], health: s.salud ?? null };
      } catch (err) {
        return { ...base, online: false, items: null, error: err instanceof Error ? err.message : String(err) };
      }
    }),
  );
}

/** El Vos de cada oficina del proyecto, por PC: su color y su cartel (su equipo por defecto, o el nombre de su PC). Con una sola, ninguno. */
export function officeLooks(levels: Pick<Level, 'pc' | 'name' | 'team' | 'project'>[]): Map<string, VosLook> {
  const withProject = levels.filter((l) => l.project);
  const out = new Map<string, VosLook>();
  if (withProject.length < 2) return out;
  const hues = officeHues(withProject.map((l) => l.name));
  for (const l of withProject) out.set(l.pc, { hue: hues.get(l.name) ?? null, label: l.team ? teamTitle(l.team) : l.name });
  return out;
}

/** Anota el Vos de cada oficina (lo llama quien acaba de leer las PCs). */
export function rememberOfficeLooks(levels: Pick<Level, 'pc' | 'name' | 'team' | 'project'>[]) {
  looks.clear();
  for (const [pc, look] of officeLooks(levels)) looks.set(pc, look);
}

/** El Vos de la oficina de una PC, o null si no se distingue (una sola oficina) o todavía no se leyó. */
export function officeLook(pc: string | null | undefined): VosLook | null {
  return pc ? (looks.get(pc) ?? null) : null;
}

/** El color de una oficina, para un punto en una lista; null si no tiene. */
export function officeColor(pc: string | null | undefined): string | null {
  const hue = officeLook(pc)?.hue ?? null;
  return hue === null ? null : `rgb(${hueRgb(hue)})`;
}

/** Lee las PCs y anota el Vos de cada oficina del proyecto que se mira (para la Oficina, si Pisos no lo hizo antes). */
export async function loadOfficeLooks(links: Link[], activePc: string, projectId: string | null): Promise<void> {
  const sources = await loadFloorSources(links);
  const mine = pickProject(sources.find((s) => s.pc === activePc)?.items ?? null, projectId);
  rememberOfficeLooks(buildLevels(activePc, mine, sources, []));
}
