/**
 * El **edificio**: cuando un proyecto se trabaja en varias oficinas (una por PC), el juego las muestra como un
 * edificio en corte, un piso por oficina. En cada piso se ve **su oficina de verdad** (la misma sala del juego, con
 * su equipo trabajando, achicada: `roomPlace`) y por el costado suben y bajan los ascensores con el Vos de cada
 * oficina. Tocando un piso se entra a esa oficina.
 *
 * Acá está todo lo que no es dibujo: dónde va cada cosa (`project`, con los ejes que dejó Blender en
 * `art/building-atlas.ts`), qué piso se tocó (`floorAt`) y la vida del edificio (`stepBuilding`: los ascensores y las
 * personas). Sin React ni nada del navegador: se prueba suelto y se copia al celular como el resto de la Oficina. El
 * dibujo está en `building-draw.ts`; el modelo, en `art/blender/edificio.py`.
 */

export type BuildingPiece = { x: number; y: number; w: number; h: number; ox: number; oy: number };

/** Lo que arma `art/building.mjs`. Las medidas están en unidades del modelo; `ejes`, en píxeles del juego por unidad. */
export type BuildingAtlas = {
  src: string;
  escala: number;
  ejes: { x: [number, number]; y: [number, number]; z: [number, number] };
  piezas: Record<"base" | "piso" | "techo" | "cabina", BuildingPiece>;
  medidas: {
    ancho: number;
    fondo: number;
    alto: number;
    losa: number;
    base: number;
    cabinaX: number;
    cabinasY: number[];
    cabina: number[];
    /** La sala de la Oficina que entra justa en un piso: baldosas a lo largo de X y de Y, y a qué escala va. */
    sala: number[];
    /** La punta de la antena de la terraza (desde la losa de la terraza): ahí va la baliza. */
    antena: number[];
  };
};

/** Una oficina del proyecto (una PC): el piso que le toca en el edificio. */
export type BuildingOffice = {
  key: string;
  name: string;
  /** Quién es la persona de esa oficina (lo que dice el cartel del ascensor). */
  person: string;
  /** Sin conexión: el piso queda a oscuras y no se entra. */
  offline?: boolean;
  /** Es la oficina de esta PC: su piso va iluminado y los demás, más oscuros. */
  mine?: boolean;
};

/** Un azar que se puede repetir (con la misma semilla da siempre lo mismo): para que cada oficina quede como estaba. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lo mínimo de una oficina que hace falta para repartir a su equipo por la sala. */
type RoomLike = {
  room: { gx: number; gy: number; furniture: { box: { x: number; y: number; w: number; h: number } }[] };
  desks: { x: number; y: number }[];
  actors: { x: number; y: number; state: string; away: boolean; path: unknown[]; plan: unknown[]; bubble: unknown; carrying: string | null; asking: number }[];
};

/**
 * Deja al equipo de una oficina **quieto, repartido al azar por su sala**: en el edificio no se anima a los agentes
 * (con varias oficinas a la vez era muy lento); se ven dónde quedaron y lo que se mueve son las pantallas. Cada uno
 * va a una baldosa libre (lejos de las paredes, fuera de los muebles y de los puestos, sin encimarse con otro) y la
 * mitad, más o menos, queda trabajando (su puesto, encendido).
 */
export function scatterTeam(world: RoomLike, rand: () => number) {
  const { gx, gy, furniture } = world.room;
  const taken: { x: number; y: number }[] = [];
  const free = (x: number, y: number) =>
    !furniture.some((f) => x > f.box.x - 1 && x < f.box.x + f.box.w + 1 && y > f.box.y - 1 && y < f.box.y + f.box.h + 1) &&
    !world.desks.some((d) => Math.abs(d.x + 1 - x) < 1.6 && Math.abs(d.y + 1 - y) < 1.6) &&
    !taken.some((p) => Math.hypot(p.x - x, p.y - y) < 1.4);
  for (const a of world.actors) {
    let spot = { x: 2 + rand() * (gx - 4), y: 2 + rand() * (gy - 4) };
    for (let i = 0; i < 40 && !free(spot.x, spot.y); i++) spot = { x: 2 + rand() * (gx - 4), y: 2 + rand() * (gy - 4) };
    taken.push(spot);
    a.x = spot.x;
    a.y = spot.y;
    a.path = [];
    a.plan = [];
    a.bubble = null;
    a.carrying = null;
    a.asking = 0;
    a.away = false;
    a.state = rand() < 0.55 ? "work" : "idle";
  }
}

export type Vec3 = { x: number; y: number; z: number };
export type Point = { x: number; y: number };

/** Un punto del modelo, en píxeles del juego desde el origen del modelo (el centro del primer piso, a ras de su losa). */
export function project(a: BuildingAtlas, p: Vec3): Point {
  const { x, y, z } = a.ejes;
  return { x: p.x * x[0] + p.y * y[0] + p.z * z[0], y: p.x * x[1] + p.y * y[1] + p.z * z[1] };
}

/** A qué altura (del modelo) está la losa del piso `i` (0 = el de más abajo). */
export const floorZ = (a: BuildingAtlas, i: number) => i * a.medidas.alto;
/** La planta baja: el nivel de la vereda. */
export const groundZ = (a: BuildingAtlas) => -a.medidas.base;

/** El contorno en pantalla de una caja del ancho y el fondo del edificio, entre dos alturas (los seis puntos que se ven). */
export function boxOutline(a: BuildingAtlas, z0: number, z1: number): Point[] {
  const w = a.medidas.ancho / 2;
  const d = a.medidas.fondo / 2;
  return [
    project(a, { x: -w, y: -d, z: z1 }),
    project(a, { x: -w, y: d, z: z1 }),
    project(a, { x: w, y: d, z: z1 }),
    project(a, { x: w, y: d, z: z0 }),
    project(a, { x: w, y: -d, z: z0 }),
    project(a, { x: -w, y: -d, z: z0 }),
  ];
}

/** Las dos caras que dan a la cámara de un piso (el frente abierto y el costado de los ascensores): para el vidrio. */
export function floorFaces(a: BuildingAtlas, i: number): { front: Point[]; side: Point[] } {
  const w = a.medidas.ancho / 2;
  const d = a.medidas.fondo / 2;
  const z0 = floorZ(a, i) + a.medidas.losa;
  const z1 = floorZ(a, i + 1);
  const q = (x: number, y: number, z: number) => project(a, { x, y, z });
  return {
    front: [q(-w, -d, z0), q(w, -d, z0), q(w, -d, z1), q(-w, -d, z1)],
    side: [q(w, -d, z0), q(w, d, z0), q(w, d, z1), q(w, -d, z1)],
  };
}

const inside = (poly: Point[], p: Point) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

/**
 * Qué piso se tocó (0 = el de más abajo), o -1 si es la planta baja, o null si no se tocó el edificio. Se prueba de
 * arriba hacia abajo: el piso de arriba tapa la parte de atrás del de abajo.
 */
export function floorAt(a: BuildingAtlas, floors: number, p: Point): number | null {
  for (let i = floors - 1; i >= 0; i--) if (inside(boxOutline(a, floorZ(a, i), floorZ(a, i + 1)), p)) return i;
  if (inside(boxOutline(a, groundZ(a), 0), p)) return -1;
  return null;
}

/**
 * Dónde va la sala de una oficina (de `gx × gy` baldosas) dentro del piso `i`: en qué punto del dibujo cae su esquina
 * del fondo (la baldosa 0, 0 del juego) y a qué escala. La vista del edificio y la de la Oficina son la misma (2 a 1):
 * la X del juego es la X del modelo y su Y va al revés. Una sala más grande que el piso se achica hasta entrar.
 */
export function roomPlace(a: BuildingAtlas, i: number, gx: number, gy: number): { at: Point; scale: number } {
  const m = a.medidas;
  const scale = Math.min(m.sala[2], m.ancho / gx, m.fondo / gy);
  return { at: project(a, { x: -m.ancho / 2, y: m.fondo / 2, z: floorZ(a, i) + m.losa }), scale };
}

/** Lo que ocupa el edificio de `floors` pisos, en píxeles del juego desde el origen del modelo (con algo de aire). */
export function sceneBounds(a: BuildingAtlas, floors: number): { x: number; y: number; w: number; h: number } {
  const b = a.piezas.base;
  const t = a.piezas.techo;
  const top = project(a, { x: 0, y: 0, z: floorZ(a, floors) });
  const k = a.escala;
  const x0 = -b.ox;
  const x1 = -b.ox + b.w / k;
  const y0 = top.y - t.oy - 34;
  const y1 = -b.oy + b.h / k;
  return { x: x0 - 4, y: y0, w: x1 - x0 + 8, h: y1 - y0 + 6 };
}

// ── La vida del edificio ───────────────────────────────────────────────────────────────────────────────────────────

/** Una cabina: a qué altura está, a quién lleva y a dónde va. */
export type Cabin = {
  y: number;
  z: number;
  rider: number | null;
  target: number | null;
  pause: number;
  /** Quién la llamó (la oficina): hasta que se sube, nadie más se la lleva. */
  calledBy: number | null;
};

/**
 * La persona de una oficina. Va y viene sola: toma el ascensor en la planta baja, sube a su piso, se queda un rato
 * con su equipo, y vuelve a bajar. En la planta baja **no sale a la vereda**: entra a la cabina desde el hall del
 * edificio (que no se ve) y al volver se queda adentro; por eso abajo solo se la ve dentro de la cabina, apareciendo
 * o yéndose mientras la puerta está abierta (`riderAlpha`).
 *  · away: está en el hall, no se ve · waiting: espera la cabina en el hall · up: sube en la cabina
 *  · entering: camina del ascensor a la sala · inside: está con su equipo (adentro lo muestra su oficina) · leaving: sale al ascensor
 *  · calling: espera la cabina en su piso · down: baja
 */
export type Person = {
  office: number;
  cabin: number;
  stage: "waiting" | "up" | "entering" | "inside" | "leaving" | "calling" | "down" | "away";
  pos: Vec3;
  /** Para dónde mira al caminar (en pantalla): a la derecha o a la izquierda, de frente o de espaldas. */
  flip: boolean;
  back: boolean;
  walking: boolean;
  /** Cuánto le falta en la etapa (segundos), para las que son de esperar. */
  wait: number;
  /** En qué tramo del camino va (las etapas de caminar con una esquina tienen dos). */
  leg: number;
};

export type BuildingState = { t: number; cabins: Cabin[]; people: Person[] };

const CABIN_SPEED = 1.9; // unidades por segundo
const WALK_SPEED = 1.3;
const STOP = 0.5; // lo que tarda en abrir y cerrar
const BOARD = 0.9; // lo que tarda en subirse alguien en la planta baja

/**
 * Cuánto se ve quien viaja en la cabina (0 a 1). En la planta baja entra desde el hall y sale hacia él: aparece
 * mientras la puerta está abierta antes de subir y se va al llegar. En cualquier otro lado, entero.
 */
export function riderAlpha(a: BuildingAtlas, c: Cabin): number {
  if (c.rider === null) return 0;
  if (c.pause <= 0 || Math.abs(c.z - groundZ(a)) > 0.01) return 1;
  // Con destino: recién se subió (aparece). Sin destino: acaba de llegar (se va)
  return c.target !== null ? Math.max(0, Math.min(1, 1 - c.pause / BOARD)) : Math.max(0, Math.min(1, c.pause / STOP));
}

/** Dónde se para cada uno. */
function spots(a: BuildingAtlas, p: Person) {
  const m = a.medidas;
  const cy = m.cabinasY[p.cabin];
  const z = floorZ(a, p.office) + m.losa;
  return {
    cabinDown: { x: m.cabinaX, y: cy, z: groundZ(a) },
    cabinUp: { x: m.cabinaX, y: cy, z },
    // (bien adentro: los rieles del ascensor van por fuera y no tienen que quedar detrás de la persona)
    door: { x: m.ancho / 2 - 0.9, y: cy, z },
    // Hasta el borde de su sala (el hall queda entre la sala y los ascensores); adentro la muestra su oficina
    seat: { x: -m.ancho / 2 + m.sala[0] * m.sala[2] - 0.3, y: cy * 0.4, z },
  };
}

/** El edificio recién abierto: cada persona en un momento distinto de su recorrido, así siempre hay movimiento. */
export function createBuilding(a: BuildingAtlas, offices: number): BuildingState {
  const cabins: Cabin[] = a.medidas.cabinasY.map((y) => ({ y, z: groundZ(a), rider: null, target: null, pause: 0, calledBy: null }));
  const people: Person[] = [];
  for (let i = 0; i < offices; i++) {
    const p: Person = { office: i, cabin: i % cabins.length, stage: "away", pos: { x: 0, y: 0, z: 0 }, flip: false, back: false, walking: false, wait: 0, leg: 0 };
    const s = spots(a, p);
    // Unos ya están arriba, otros llegan en un rato
    if (i % 3 === 1) {
      p.stage = "inside";
      p.pos = { ...s.seat };
      p.wait = 5 + i * 2.5;
    } else {
      p.stage = "away";
      p.pos = { ...s.cabinDown };
      p.wait = 0.6 + i * 1.7;
    }
    people.push(p);
  }
  return { t: 0, cabins, people };
}

/** Camina hacia `to`; devuelve true cuando llegó. */
function walk(a: BuildingAtlas, p: Person, to: Vec3, dt: number): boolean {
  const dx = to.x - p.pos.x;
  const dy = to.y - p.pos.y;
  const dist = Math.hypot(dx, dy);
  const step = WALK_SPEED * dt;
  p.walking = dist > step;
  if (!p.walking) {
    p.pos = { ...to };
    return true;
  }
  p.pos = { x: p.pos.x + (dx / dist) * step, y: p.pos.y + (dy / dist) * step, z: to.z };
  // En pantalla: hacia dónde va
  const sx = dx * a.ejes.x[0] + dy * a.ejes.y[0];
  const sy = dx * a.ejes.x[1] + dy * a.ejes.y[1];
  p.flip = sx > 0;
  p.back = sy < 0;
  return false;
}

/** Avanza `dt` segundos. Cambia `s` y lo devuelve. */
export function stepBuilding(a: BuildingAtlas, s: BuildingState, dt: number): BuildingState {
  s.t += dt;
  const ground = groundZ(a);
  for (const p of s.people) {
    const sp = spots(a, p);
    const cabin = s.cabins[p.cabin];
    const mine = cabin.rider === p.office;
    switch (p.stage) {
      case "away":
        p.walking = false;
        p.wait -= dt;
        if (p.wait <= 0) p.stage = "waiting";
        break;
      case "waiting":
        // En el hall: llama la cabina a la planta baja y se sube cuando llega vacía
        p.walking = false;
        if (cabin.rider === null && cabin.calledBy === null) cabin.calledBy = p.office;
        if (cabin.calledBy !== p.office) break;
        if (cabin.target === null && Math.abs(cabin.z - ground) > 0.01) cabin.target = ground;
        if (cabin.target === null && cabin.pause <= 0 && Math.abs(cabin.z - ground) <= 0.01) {
          cabin.calledBy = null;
          cabin.rider = p.office;
          cabin.target = sp.cabinUp.z;
          // Un poco más que una parada común: es lo que tarda en verse entrar
          cabin.pause = BOARD;
          p.stage = "up";
        }
        break;
      case "up":
        p.pos = { x: sp.cabinUp.x, y: sp.cabinUp.y, z: cabin.z };
        if (mine && cabin.target === null && cabin.pause <= 0) {
          cabin.rider = null;
          p.stage = "entering";
        }
        break;
      case "entering":
        // Del ascensor a la puerta del piso, y de ahí a su lugar
        if (walk(a, p, p.leg ? sp.seat : sp.door, dt)) {
          if (p.leg) {
            p.stage = "inside";
            p.wait = 9 + ((p.office * 37) % 7);
            p.back = false;
            p.leg = 0;
          } else p.leg = 1;
        }
        break;
      case "inside":
        p.walking = false;
        p.wait -= dt;
        if (p.wait <= 0) p.stage = "leaving";
        break;
      case "leaving":
        if (walk(a, p, sp.door, dt)) p.stage = "calling";
        break;
      case "calling":
        if (cabin.rider === null && cabin.calledBy === null) cabin.calledBy = p.office;
        if (cabin.calledBy !== p.office) {
          p.walking = false;
          break;
        }
        if (cabin.target === null && Math.abs(cabin.z - sp.cabinUp.z) > 0.01) cabin.target = sp.cabinUp.z;
        if (cabin.target === null && cabin.pause <= 0 && Math.abs(cabin.z - sp.cabinUp.z) <= 0.01) {
          if (walk(a, p, sp.cabinUp, dt)) {
            cabin.calledBy = null;
            cabin.rider = p.office;
            cabin.target = ground;
            cabin.pause = STOP;
            p.stage = "down";
            p.walking = false;
          }
        } else p.walking = false;
        break;
      case "down":
        p.pos = { x: sp.cabinDown.x, y: sp.cabinDown.y, z: cabin.z };
        // Llegó abajo: se queda en el edificio (pasa al hall)
        if (mine && cabin.target === null && cabin.pause <= 0) {
          cabin.rider = null;
          p.stage = "away";
          p.wait = 4 + ((p.office * 53) % 6);
        }
        break;
    }
  }
  for (const c of s.cabins) {
    if (c.pause > 0) {
      c.pause -= dt;
      continue;
    }
    if (c.target === null) continue;
    const d = c.target - c.z;
    const step = CABIN_SPEED * dt;
    if (Math.abs(d) <= step) {
      c.z = c.target;
      c.target = null;
      c.pause = STOP;
    } else c.z += Math.sign(d) * step;
  }
  return s;
}
