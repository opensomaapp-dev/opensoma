/**
 * Lo que comparten el dibujo de la sala (`draw.ts`) y el del edificio (`building-draw.ts`): el arte (los muebles y las
 * personas, hechos en Blender: ver `people.ts`), qué cuadro de la hoja de una persona va según lo que hace, y el Vos
 * de esta PC.
 */
import type { Actor, OfficeWorld } from "./engine";
import type { VosLook } from "./building";
import { loadLightPack, type LightArt } from "./people";

/** El arte de la Oficina ya cargado: el atlas de los muebles y las hojas de las personas. */
export type Art = LightArt;

/** Carga el arte una sola vez (en su propio pedazo de código: el panel no lo baja si nadie abre la Oficina). `null` si no se pudo. */
export function loadLightArt(): Promise<Art | null> {
  return loadLightPack();
}

/**
 * Qué cuadro de la hoja de una persona usar: fila (una animación de 4 cuadros cada una; las hace
 * `art/blender/persona.py`), columna y si va espejado. Si falta una animación, usa la más parecida que haya.
 *
 * 1 parado · 2 trabajando (sentado, de espaldas) · 3 caminando hacia adelante · 4 caminando hacia atrás · 5 llevando
 * una carpeta · 6 levantando la mano · 7 festejando · 8 dormido (0-1) y descansando (2-3) · 9 trabado. (Las filas 10 a
 * 20 son las de la cocina, la sala de reuniones, el archivador y el rack —con 17 leyendo, 18 hablando por celular y 19
 * y 20 escribiendo en el celular, parado y sentado—: las elige `draw.ts`.)
 */
export function frameOf(a: Actor, t: number, seated: boolean, filas: number[]): { row: number; col: number; flip: boolean } | null {
  const pick = (...rows: number[]) => rows.find((r) => filas.includes(r)) ?? null;
  const loop = (ms: number, from = 0, n = 4) => from + (Math.floor(t / ms) % n);
  const at = (row: number | null, col: number, flip = false) => (row === null ? null : { row, col, flip });
  if (a.path.length) {
    const next = a.path[0];
    // La dirección en la pantalla (la vista es isométrica): `sx` a la derecha, `sy` hacia abajo
    const sx = next.x - a.x - (next.y - a.y);
    const sy = next.x - a.x + (next.y - a.y);
    const step = Math.floor(a.walkPhase / 120) % 4;
    // El arte mira abajo a la izquierda (de frente) o arriba a la derecha (de espaldas); la otra diagonal, espejada
    // Con una carpeta (de cualquier color): la animación de llevarla con las dos manos; la carpeta la dibuja `draw.ts` ahí
    // (con un libro de la biblioteca, también: lo lleva al sillón con las dos manos)
    if (a.carrying || a.book) return at(pick(5, 3, 1), step, sx > 0);
    if (sy < 0) return at(pick(4, 2, 1), step, sx < 0);
    return at(pick(3, 1), step, sx > 0);
  }
  if (seated) {
    // Esperando cupo en su puesto: se duerme
    if (a.state === "sleep") return at(pick(8, 2, 1), filas.includes(8) ? loop(900, 0, 2) : 0);
    if (a.asking > 0) return at(pick(6, 1), loop(220));
    if (a.state === "blocked") return at(pick(9, 2, 1), loop(140));
    if (a.state === "work") return at(pick(2, 1), loop(150));
    return at(pick(2, 1), filas.includes(2) ? 0 : loop(400));
  }
  // Parado con una carpeta (esperando en el rack, por darla): la sigue sosteniendo
  if (a.carrying && filas.includes(5)) return at(5, loop(160));
  if (a.state === "party") return at(pick(7, 1), loop(180));
  if (a.state === "blocked") return at(pick(9, 1), loop(140));
  if (a.asking > 0) return at(pick(6, 1), loop(220));
  // Descansando (`tick` le pone idleSince infinito mientras está en su lugar de descanso)
  if (a.state === "idle" && a.idleSince === Number.POSITIVE_INFINITY) return at(pick(8, 1), filas.includes(8) ? loop(500, 2, 2) : loop(400));
  if (a.facing === "back") return at(pick(4, 2, 1), 0);
  return at(pick(1), loop(400));
}

/**
 * Qué hace Vos, como número de animación: 1 quieto · 4 escribiendo (chateás con un agente) · 9 pensando (hay
 * consultas). Si esa no está entre `filas`, quieto. `draw.ts` lo usa para saber si Vos está pensando una consulta.
 */
export function bossRow(world: OfficeWorld, filas: number[]): number {
  const want = world.actors.some((a) => a.chatting) ? 4 : world.questions > 0 ? 9 : 1;
  return filas.includes(want) ? want : 1;
}

// ── El Vos de esta PC ───────────────────────────────────────────────────────────────────────────────────────────
// En un proyecto con varias oficinas (una por PC), el Vos de cada una lleva la prenda de arriba del color de la suya
// (`vosLook` en draw.ts): así se sabe de quién es cuando cruza el edificio, y es el mismo adentro de su sala.

let mine: VosLook | null = null;
/** El Vos de esta PC (lo anota la pantalla que conoce las oficinas del proyecto): así se dibuja en toda sala que no diga otra cosa. */
export function setMyVos(look: VosLook | null) {
  mine = look;
}
export function myVos(): VosLook | null {
  return mine;
}
