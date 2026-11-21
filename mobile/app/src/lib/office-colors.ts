import { pcStatus, request, teamTitle } from './api';
import type { ProjectOverview } from './dashboard';
import type { FloorSource, Level } from './floors';
import type { Link } from './link';

/** El tono de una oficina y lo que dice su cartel (su equipo por defecto, o el nombre de su PC). */
export type VosLook = { hue: number | null; label?: string | null };

// Estas tres cosas son las mismas que en las PCs (`panel/src/lib/office/building.ts`): si cambian allá, cambian acá,
// o el celular le pone a cada oficina otro color que su PC.
/** Los tonos que se reparten entre las oficinas de un proyecto (el primero es el azul de siempre). */
const OFFICE_HUES = [218, 0, 135, 280, 42, 175, 322, 20];

/** Qué tono le toca a cada oficina, por su nombre (el de su PC): sale del nombre, así cada PC y el celular llegan al mismo. */
export function officeHues(names: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  const n = OFFICE_HUES.length;
  for (const name of [...new Set(names)].sort()) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    let k = h % n;
    if (used.size < n) while (used.has(k)) k = (k + 1) % n;
    used.add(k);
    out.set(name, OFFICE_HUES[k]);
  }
  return out;
}

/** El color de un tono, como `r, g, b` suelto (para armar un `rgb(…)`). */
export function hueRgb(hue: number): string {
  const c = 0.72;
  const l = 0.62;
  const k = (1 - Math.abs(2 * l - 1)) * c;
  const x = k * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - k / 2;
  const [r, g, b] = hue < 60 ? [k, x, 0] : hue < 120 ? [x, k, 0] : hue < 180 ? [0, k, x] : hue < 240 ? [0, x, k] : hue < 300 ? [x, 0, k] : [k, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255)).join(', ');
}

/**
 * **El color de cada oficina** en el celular. Con el proyecto en dos o más PCs, cada una tiene su color: su punto en
 * Pisos y su círculo en Meet. Sale del nombre de cada PC (`officeHues`), así es el mismo color acá y en las PCs. Es la versión del celular de `panel/src/lib/floor-names.ts`.
 *
 * Pisos y Meet leen todas las PCs y lo anotan (`rememberOfficeLooks`).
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
