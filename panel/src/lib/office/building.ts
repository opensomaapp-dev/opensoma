/**
 * El **edificio**: cuando un proyecto se trabaja en varias oficinas (una por PC), el juego las muestra como un
 * edificio en corte, un piso por oficina. En cada piso se ve su equipo (los que trabajan, en su puesto; los demás,
 * descansando) y por el costado suben y bajan los ascensores con el Vos de cada oficina. Tocando un piso se entra a
 * esa oficina.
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
    puestos: number[][];
    descanso: number[][];
    llegada: number[];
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
  roles: { id: string; tool: string | null }[];
  /** Los roles que están trabajando ahora. */
  working: string[];
  /** offline: no contesta · waiting: espera a una persona · working: hay una sesión trabajando · idle: nada en curso */
  state: "offline" | "waiting" | "working" | "idle";
  /** Qué está haciendo, en una línea (el título de la sesión). */
  doing?: string | null;
};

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

/** Lo que ocupa el edificio de `floors` pisos, en píxeles del juego desde el origen del modelo (con algo de aire). */
export function sceneBounds(a: BuildingAtlas, floors: number): { x: number; y: number; w: number; h: number } {
  const b = a.piezas.base;
  const t = a.piezas.techo;
  const top = project(a, { x: 0, y: 0, z: floorZ(a, floors) });
  const k = a.escala;
  const x0 = -b.ox;
  const x1 = -b.ox + b.w / k;
  const y0 = top.y - t.oy - 26;
  const y1 = -b.oy + b.h / k;
  return { x: x0 - 8, y: y0, w: x1 - x0 + 16, h: y1 - y0 + 10 };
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
 * La persona de una oficina. Va y viene sola: llega por la vereda, espera el ascensor, sube a su piso, se queda un
 * rato con su equipo, y vuelve a bajar.
 *  · arriving: camina por la vereda hasta la parada · waiting: espera la cabina abajo · up: sube en la cabina
 *  · entering: camina del ascensor a su lugar en el piso · inside: está con su equipo · leaving: camina al ascensor
 *  · calling: espera la cabina en su piso · down: baja · going: se va por la vereda · away: no está
 */
export type Person = {
  office: number;
  cabin: number;
  stage: "arriving" | "waiting" | "up" | "entering" | "inside" | "leaving" | "calling" | "down" | "going" | "away";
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

/** Dónde se para cada uno. */
function spots(a: BuildingAtlas, p: Person) {
  const m = a.medidas;
  const cy = m.cabinasY[p.cabin];
  const z = floorZ(a, p.office) + m.losa;
  const seat = m.descanso[m.descanso.length - 1];
  return {
    street: { x: m.cabinaX + 0.2, y: -m.fondo / 2 - 2.0, z: groundZ(a) },
    stop: { x: m.cabinaX + 1.0, y: cy - 0.1, z: groundZ(a) },
    cabinDown: { x: m.cabinaX, y: cy, z: groundZ(a) },
    cabinUp: { x: m.cabinaX, y: cy, z },
    // (bien adentro: los rieles del ascensor van por fuera y no tienen que quedar detrás de la persona)
    door: { x: m.ancho / 2 - 1.0, y: cy, z },
    seat: { x: seat[0] + 0.5 * (p.cabin ? 1 : -1), y: seat[1], z },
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
      p.pos = { ...s.street };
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
        if (p.wait <= 0) {
          p.stage = "arriving";
          p.pos = { ...sp.street };
        }
        break;
      case "arriving":
        if (walk(a, p, sp.stop, dt)) p.stage = "waiting";
        break;
      case "waiting":
        // Llama la cabina a la planta baja y se sube cuando llega vacía
        if (cabin.rider === null && cabin.calledBy === null) cabin.calledBy = p.office;
        if (cabin.calledBy !== p.office) {
          p.walking = false;
          break;
        }
        if (cabin.target === null && Math.abs(cabin.z - ground) > 0.01) cabin.target = ground;
        if (cabin.target === null && cabin.pause <= 0 && Math.abs(cabin.z - ground) <= 0.01) {
          if (walk(a, p, sp.cabinDown, dt)) {
            cabin.calledBy = null;
            cabin.rider = p.office;
            cabin.target = sp.cabinUp.z;
            cabin.pause = STOP;
            p.stage = "up";
            p.walking = false;
          }
        } else p.walking = false;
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
        if (mine && cabin.target === null && cabin.pause <= 0) {
          cabin.rider = null;
          p.stage = "going";
        }
        break;
      case "going":
        // De la cabina a la parada, y de ahí por la vereda
        if (walk(a, p, p.leg ? sp.street : sp.stop, dt)) {
          if (p.leg) {
            p.stage = "away";
            p.wait = 4 + ((p.office * 53) % 6);
            p.leg = 0;
          } else p.leg = 1;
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

/** Qué tan «adelante» está un punto del piso (más grande = más cerca de la cámara): para dibujar en orden. */
export const depthOf = (p: { x: number; y: number }) => p.x - p.y;

/** Dónde va cada robot de una oficina: los que trabajan en los puestos, los demás en los lugares de descanso. */
export function robotSpots(a: BuildingAtlas, office: BuildingOffice): { role: string; index: number; working: boolean; x: number; y: number }[] {
  const m = a.medidas;
  const out: { role: string; index: number; working: boolean; x: number; y: number }[] = [];
  let desk = 0;
  let rest = 0;
  office.roles.forEach((r, index) => {
    const working = office.state !== "offline" && office.working.includes(r.id);
    if (working && desk < m.puestos.length) {
      const [x, y] = m.puestos[desk++];
      out.push({ role: r.id, index, working: true, x, y });
    } else if (rest < m.descanso.length - 1) {
      // (el último lugar de descanso es el de la persona)
      const [x, y] = m.descanso[rest++];
      out.push({ role: r.id, index, working: false, x, y });
    }
  });
  return out.sort((p, q) => depthOf(p) - depthOf(q));
}
