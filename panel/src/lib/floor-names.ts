/**
 * Cómo se nombra una PC («piso», «oficina») en las pantallas: por su **equipo por defecto**, que dice qué hace
 * («Backend Java»), y entre paréntesis su nombre de red (`DESKTOP-…`), que solo no le dice nada a nadie.
 *
 * El equipo de cada PC llega con lo que ya leen Pisos y la Oficina (el resumen de cada PC por el puente); esas dos
 * pantallas lo anotan acá con `rememberFloorTeams` y cualquier texto lo usa con `floorLabel`, sin pasarlo de componente
 * en componente (los nombres salen en frases, opciones de listas y textos para copiar).
 */
import { hueRgb, officeHues, type VosLook } from "./office/building";
import { setMyVos } from "./office/sprites";

const teams = new Map<string, string>();
/** El tono de cada oficina del proyecto (`officeHues`), por el nombre de su PC. Vacío con una sola oficina. */
let hues = new Map<string, number>();
/** Con qué nombre figura esta PC entre las oficinas (en las listas va como «Esta PC»). */
let mineName: string | null = null;

/** El nombre de un equipo, para leer: `backend-java` → «Backend Java». */
export function teamTitle(team: string): string {
  return team
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/** Anota (o saca) el equipo por defecto de cada PC, por su nombre. Las que no vienen quedan como estaban. */
export function rememberFloorTeams(rows: { name: string | null | undefined; team: string | null | undefined }[]) {
  for (const r of rows) {
    if (!r.name) continue;
    if (r.team) teams.set(r.name, r.team);
    else teams.delete(r.name);
  }
}

/** El equipo por defecto de cada PC que se conoce, tal como se llama: `[PC, equipo]`. */
export function floorTeamNames(): [string, string][] {
  return [...teams];
}

/** El equipo por defecto de una PC, para leer; null si no se sabe. */
export function floorTeam(name: string | null | undefined): string | null {
  const team = name ? teams.get(name) : undefined;
  return team ? teamTitle(team) : null;
}

/**
 * Anota las oficinas del proyecto (las PCs que lo tienen), para darle a cada una **su color**: el traje de su Vos en
 * la Oficina y en el edificio, su cartel y su punto en las listas. `mine`: el nombre de esta PC (su Vos es el que se
 * ve en sus salas). Con una sola oficina no hay nada que distinguir: Vos queda como siempre.
 */
export function rememberFloorColors(names: (string | null | undefined)[], mine: string | null | undefined) {
  const list = names.filter((n): n is string => Boolean(n));
  hues = list.length >= 2 ? officeHues(list) : new Map();
  mineName = mine ?? null;
  setMyVos(mine && hues.has(mine) ? vosOf(mine) : null);
}

/** El tono de una oficina (0 a 360), o null si no se distingue (una sola oficina, o no es de este proyecto). */
export function floorHue(name: string | null | undefined): number | null {
  return name ? (hues.get(name) ?? null) : null;
}

/** El color de una oficina, para un punto o un borde en una lista (`rgb(…)`); null si no tiene. `mine`: es esta PC. */
export function floorColor(name: string | null | undefined, mine = false): string | null {
  const hue = floorHue(mine ? mineName : name);
  return hue === null ? null : `rgb(${hueRgb(hue)})`;
}

/** El Vos de una oficina: el color de su traje y su cartel (su equipo por defecto o, si no se sabe, el nombre de su PC). */
export function vosOf(name: string): VosLook {
  return { hue: floorHue(name), label: floorTeam(name) ?? name };
}

/** Una PC, con su equipo adelante: «Backend Java (DESKTOP-…)»; sin equipo conocido, su nombre solo. */
export function floorLabel(name: string | null | undefined): string {
  if (!name) return "";
  const team = floorTeam(name);
  return team ? `${team} (${name})` : name;
}
