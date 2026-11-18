/**
 * Cómo se nombra una PC («piso», «oficina») en las pantallas: por su **equipo por defecto**, que dice qué hace
 * («Backend Java»), y entre paréntesis su nombre de red (`DESKTOP-…`), que solo no le dice nada a nadie.
 *
 * El equipo de cada PC llega con lo que ya leen Pisos y la Oficina (el resumen de cada PC por el puente); esas dos
 * pantallas lo anotan acá con `rememberFloorTeams` y cualquier texto lo usa con `floorLabel`, sin pasarlo de componente
 * en componente (los nombres salen en frases, opciones de listas y textos para copiar).
 */
const teams = new Map<string, string>();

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

/** El equipo por defecto de una PC, para leer; null si no se sabe. */
export function floorTeam(name: string | null | undefined): string | null {
  const team = name ? teams.get(name) : undefined;
  return team ? teamTitle(team) : null;
}

/** Una PC, con su equipo adelante: «Backend Java (DESKTOP-…)»; sin equipo conocido, su nombre solo. */
export function floorLabel(name: string | null | undefined): string {
  if (!name) return "";
  const team = floorTeam(name);
  return team ? `${team} (${name})` : name;
}
