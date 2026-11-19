// Copiado de panel/src/lib/office/building.ts por scripts/copy-office.mjs: no editar acá.
/**
 * El **edificio**: cuando un proyecto se trabaja en varias oficinas (una por PC), el juego las muestra como un
 * edificio en corte. Cada piso tiene **dos alas, una oficina en cada una**, con el hall y los tres ascensores en el
 * medio: así el edificio es ancho y no una torre. En cada ala se ve **su oficina de verdad** (la misma sala del juego,
 * achicada: `roomPlace`) y por el frente suben y bajan los ascensores con el Vos de cada oficina. Tocando un ala se
 * entra a esa oficina.
 *
 * Acá está todo lo que no es dibujo: dónde va cada cosa (`project`, con los ejes que dejó Blender en
 * `art/building-atlas.ts`), qué oficina se tocó (`officeAt`) y la vida del edificio (`stepBuilding`: los ascensores y
 * las personas). Sin React ni nada del navegador: se prueba suelto y se copia al celular como el resto de la Oficina.
 * El dibujo está en `building-draw.ts`; el modelo, en `art/blender/edificio.py`.
 *
 * Las oficinas se numeran de abajo hacia arriba y, en cada piso, primero el ala de la izquierda (`slotOf`).
 */

export type BuildingPiece = { x: number; y: number; w: number; h: number; ox: number; oy: number };

/** Lo que arma `art/building.mjs`. Las medidas están en unidades del modelo; `ejes`, en píxeles del juego por unidad. */
export type BuildingAtlas = {
  src: string;
  escala: number;
  /** El edificio de la oficina clara (de día): lo que se dibuja encima usa sus colores. */
  claro?: boolean;
  ejes: { x: [number, number]; y: [number, number]; z: [number, number] };
  piezas: Record<"base" | "piso" | "techo" | "cabina" | "dron", BuildingPiece>;
  medidas: {
    ancho: number;
    fondo: number;
    alto: number;
    losa: number;
    base: number;
    /** Lo que mide el hall del medio a lo largo de X (va centrado en X = 0, entre las dos alas). */
    hall: number;
    /** El centro de cada cabina (x, y): están sobre el frente, delante del hall. */
    cabinas: number[][];
    cabina: number[];
    /** La sala de la Oficina que entra justa en un ala: baldosas a lo largo de X y de Y, y a qué escala va. */
    sala: number[];
    /** La punta de la antena de la terraza (desde la losa de la terraza): ahí va la baliza. */
    antena: number[];
    /**
     * Los equipos de la terraza (medidos desde su losa, como `antena`): la plataforma de la torre (a qué altura y
     * cuánto mide), el plato giratorio del radar (x, y, z), el radomo (x, y, z del centro y su radio), el plato
     * satelital (dónde está su receptor y hacia dónde mira) y la punta de cada mástil.
     */
    terraza: { torre: { plataforma: number; radio: number }; radar: number[]; radomo: number[]; plato: { foco: number[]; dir: number[] }; mastiles: number[][] };
    /** El dron de la terraza: dónde van sus rotores (x, y), a qué altura giran, cuánto mide una hélice y a qué altura van sus luces. */
    dron: { rotores: number[][]; rotorZ: number; helice: number; luzZ: number; balizaZ: number };
    /** La playa de los frentes, en la vereda: dónde va el primer cubo (x, y), cada cuánto van los demás, cuántos entran y el alto de la tarima. */
    frentes: { x: number; y: number; dx: number; dy: number; columnas: number; filas: number; alto: number };
  };
};

// ── El color de cada oficina ───────────────────────────────────────────────────────────────────────────────────
// Con varias oficinas en un proyecto, cada una tiene su color: el traje de su Vos (en su sala y en el edificio), su
// cartel y su punto en las listas. Así se sabe de quién es el Vos que cruza a entregar un pedido.

/** Los tonos de traje que se reparten entre las oficinas de un proyecto (el primero es el azul de siempre). */
export const OFFICE_HUES = [218, 0, 135, 280, 42, 175, 322, 20];

/**
 * Qué tono le toca a cada oficina, por su nombre (el de su PC). Sale del nombre, así cada PC y el celular llegan al
 * mismo color sin ponerse de acuerdo; si dos nombres caen en el mismo, la que va después en orden alfabético toma el
 * siguiente libre (con más oficinas que tonos, se repiten).
 */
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

/** El color de una oficina para dibujar (su cartel, el aro a los pies de su Vos): `r, g, b` suelto, para armar un `rgba(…)`. */
export function hueRgb(hue: number): string {
  const c = 0.72;
  const l = 0.62;
  const k = (1 - Math.abs(2 * l - 1)) * c;
  const x = k * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - k / 2;
  const [r, g, b] = hue < 60 ? [k, x, 0] : hue < 120 ? [x, k, 0] : hue < 180 ? [0, k, x] : hue < 240 ? [0, x, k] : hue < 300 ? [x, 0, k] : [k, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255)).join(", ");
}

/** Cómo se ve el Vos de una oficina: el tono de su traje y lo que dice su cartel (su equipo por defecto, o el nombre de su PC). */
export type VosLook = { hue: number | null; label?: string | null };

/** Una oficina del proyecto (una PC): el ala que le toca en el edificio. */
export type BuildingOffice = {
  key: string;
  name: string;
  /** Quién es la persona de esa oficina (lo que dice el cartel del ascensor). */
  person: string;
  /** El tono de esta oficina (`officeHues`): el traje de su Vos y su cartel. Sin él, el azul y el ámbar de siempre. */
  hue?: number | null;
  /** Sin conexión: el ala queda a oscuras y no se entra. */
  offline?: boolean;
  /** Es la oficina de esta PC: su ala va iluminada y las demás, más oscuras. */
  mine?: boolean;
  /**
   * Su equipo de verdad (lo que informa esa PC): los roles, quiénes trabajan ahora y cómo va su sesión. Sin esto (la
   * demo), el ala muestra una oficina de muestra.
   */
  team?: BuildingTeam;
};

export type BuildingTeam = {
  roles: { id: string; tool: string | null }[];
  /** Los roles que trabajan ahora. */
  working: string[];
  /** El título de su sesión en curso, o null si no tiene ninguna. */
  title: string | null;
  status: string | null;
  /** Espera a una persona (una aprobación, una consulta). */
  waiting: boolean;
  tasksDone: number;
  tasksTotal: number;
  /** El frente del tablero del proyecto que tiene tomado. */
  front: { id: string; title: string | null } | null;
};

/**
 * Un frente del tablero del proyecto, como se ve en la planta baja: un cubo.
 *  · ready: se puede empezar · blocked: espera a otro frente · doing: lo tiene una oficina · done: terminado
 */
export type BuildingFront = {
  id: string;
  title: string;
  state: "ready" | "blocked" | "doing" | "done";
  /** A qué oficina le toca o quién lo tiene (su nombre), si se sabe. */
  office: string | null;
  /** A cuáles espera (sus ids). */
  waitingFor: string[];
  /** Qué entrega. */
  deliverables: string | null;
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
  desks: { x: number; y: number; seat: { x: number; y: number } }[];
  actors: { role: string; desk: number; x: number; y: number; state: string; away: boolean; path: unknown[]; plan: unknown[]; bubble: unknown; carrying: string | null; asking: number }[];
};

/**
 * Deja al equipo de una oficina **quieto, repartido al azar por su sala**: en el edificio no se anima a los agentes
 * (con varias oficinas a la vez era muy lento); se ven dónde quedaron y lo que se mueve son las pantallas. Cada uno
 * va a una baldosa libre (lejos de las paredes, fuera de los muebles y de los puestos, sin encimarse con otro).
 *
 * `working`: los roles que trabajan de verdad. Esos van **sentados en su puesto**, trabajando, y el resto descansa
 * repartido por la sala. Sin ese dato (la demo), la mitad, más o menos, queda trabajando donde cayó.
 */
export function scatterTeam(world: RoomLike, rand: () => number, working?: ReadonlySet<string>) {
  const { gx, gy, furniture } = world.room;
  const taken: { x: number; y: number }[] = [];
  const free = (x: number, y: number) =>
    !furniture.some((f) => x > f.box.x - 1 && x < f.box.x + f.box.w + 1 && y > f.box.y - 1 && y < f.box.y + f.box.h + 1) &&
    !world.desks.some((d) => Math.abs(d.x + 1 - x) < 1.6 && Math.abs(d.y + 1 - y) < 1.6) &&
    !taken.some((p) => Math.hypot(p.x - x, p.y - y) < 1.4);
  for (const a of world.actors) {
    a.path = [];
    a.plan = [];
    a.bubble = null;
    a.carrying = null;
    a.asking = 0;
    a.away = false;
    const seat = world.desks[a.desk]?.seat;
    if (working?.has(a.role) && seat) {
      // Trabaja: sentado en su puesto, con la pantalla encendida
      a.x = seat.x;
      a.y = seat.y;
      a.state = "work";
      continue;
    }
    let spot = { x: 2 + rand() * (gx - 4), y: 2 + rand() * (gy - 4) };
    for (let i = 0; i < 40 && !free(spot.x, spot.y); i++) spot = { x: 2 + rand() * (gx - 4), y: 2 + rand() * (gy - 4) };
    taken.push(spot);
    a.x = spot.x;
    a.y = spot.y;
    a.state = working ? "idle" : rand() < 0.55 ? "work" : "idle";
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

/** Cuántos pisos hacen falta para `offices` oficinas (dos por piso). */
export const floorsFor = (offices: number) => Math.max(1, Math.ceil(offices / 2));

/** El lugar de la oficina `k`: en qué piso y en qué ala (0 = la de la izquierda en la pantalla, 1 = la de la derecha). */
export const slotOf = (k: number): { floor: number; wing: 0 | 1 } => ({ floor: Math.floor(k / 2), wing: (k % 2) as 0 | 1 });

/** Entre qué X del modelo está un ala. */
export function wingX(a: BuildingAtlas, wing: 0 | 1): [number, number] {
  const m = a.medidas;
  return wing === 0 ? [-m.ancho / 2, -m.hall / 2] : [m.hall / 2, m.ancho / 2];
}

/** El contorno en pantalla de una caja del fondo del edificio, entre dos X y dos alturas (los seis puntos que se ven). */
export function boxOutline(a: BuildingAtlas, z0: number, z1: number, x0 = -a.medidas.ancho / 2, x1 = a.medidas.ancho / 2): Point[] {
  const d = a.medidas.fondo / 2;
  return [
    project(a, { x: x0, y: -d, z: z1 }),
    project(a, { x: x0, y: d, z: z1 }),
    project(a, { x: x1, y: d, z: z1 }),
    project(a, { x: x1, y: d, z: z0 }),
    project(a, { x: x1, y: -d, z: z0 }),
    project(a, { x: x0, y: -d, z: z0 }),
  ];
}

/**
 * Las caras que dan a la cámara del ala de la oficina `k` (su parte del frente abierto y, en el ala de la derecha, el
 * costado del edificio): para el vidrio, y para iluminarla o apagarla.
 */
export function officeFaces(a: BuildingAtlas, k: number): Point[][] {
  const { floor, wing } = slotOf(k);
  const [x0, x1] = wingX(a, wing);
  const d = a.medidas.fondo / 2;
  const z0 = floorZ(a, floor) + a.medidas.losa;
  const z1 = floorZ(a, floor + 1);
  const q = (x: number, y: number, z: number) => project(a, { x, y, z });
  const front = [q(x0, -d, z0), q(x1, -d, z0), q(x1, -d, z1), q(x0, -d, z1)];
  return wing === 1 ? [front, [q(x1, -d, z0), q(x1, d, z0), q(x1, d, z1), q(x1, -d, z1)]] : [front];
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
 * Qué oficina se tocó (su número), o null si no se tocó ninguna (la planta baja, el hall, un ala vacía, afuera). Se
 * prueba de arriba hacia abajo y, en cada piso, primero el ala de la derecha: es lo que queda delante.
 */
export function officeAt(a: BuildingAtlas, offices: number, p: Point): number | null {
  for (let floor = floorsFor(offices) - 1; floor >= 0; floor--) {
    // De adelante hacia atrás: el ala de la derecha, el hall (no es de nadie, pero tapa el costado del ala de la
    // izquierda, que se ve a través de él) y el ala de la izquierda
    for (const wing of [1, null, 0] as const) {
      const [x0, x1] = wing === null ? [-a.medidas.hall / 2, a.medidas.hall / 2] : wingX(a, wing);
      if (!inside(boxOutline(a, floorZ(a, floor), floorZ(a, floor + 1), x0, x1), p)) continue;
      if (wing === null) return null;
      const k = floor * 2 + wing;
      return k < offices ? k : null;
    }
  }
  return null;
}

/**
 * Dónde va la sala de una oficina (de `gx × gy` baldosas) dentro de su ala: en qué punto del dibujo cae su esquina
 * del fondo (la baldosa 0, 0 del juego) y a qué escala. La vista del edificio y la de la Oficina son la misma (2 a 1):
 * la X del juego es la X del modelo y su Y va al revés. Una sala más grande que el ala se achica hasta entrar.
 */
export function roomPlace(a: BuildingAtlas, k: number, gx: number, gy: number): { at: Point; scale: number } {
  const m = a.medidas;
  const { floor, wing } = slotOf(k);
  const [x0, x1] = wingX(a, wing);
  const scale = Math.min(m.sala[2], (x1 - x0) / gx, m.fondo / gy);
  return { at: project(a, { x: x0, y: m.fondo / 2, z: floorZ(a, floor) + m.losa }), scale };
}

// ── Los frentes del proyecto, en la planta baja ────────────────────────────────────────────────────────────────────

/** Cuánto mide el cubo de un frente (unidades del modelo) y cuántos entran por fila en la vereda. */
export const FRONT_SIZE = 0.62;

/** Cuántos lugares tiene la playa de los frentes (un cubo en cada uno, sin apilar). */
export function frontCapacity(a: BuildingAtlas): number {
  return a.medidas.frentes.columnas * a.medidas.frentes.filas;
}

/** Hasta cuántos cubos se apilan en un lugar cuando los frentes no entran de a uno. */
const FRONT_LEVELS = 3;

/** Cuántos frentes entran en la playa apilando (los demás se cuentan aparte: «+N»). */
export function frontRoom(a: BuildingAtlas): number {
  return frontCapacity(a) * FRONT_LEVELS;
}

/**
 * En qué lugar de la playa y a qué altura de su pila va el frente `i` cuando hay `count`. Mientras entran, uno por
 * lugar. Si no, se apilan, y **los primeros de la lista quedan arriba** (son los que se pueden empezar: así siempre
 * están a la vista y a mano); debajo van los que siguen (en curso, esperando, terminados).
 */
export function frontSlot(a: BuildingAtlas, i: number, count = 1): { slot: number; level: number } {
  const slots = frontCapacity(a);
  const n = Math.min(Math.max(count, i + 1), frontRoom(a));
  const slot = i % slots;
  // Cuántos cubos tiene la pila de ese lugar, y a cuántos del de arriba está este
  const height = Math.floor(n / slots) + (slot < n % slots ? 1 : 0);
  return { slot, level: Math.max(0, height - 1 - Math.floor(i / slots)) };
}

/**
 * Dónde va el cubo del frente número `i` (el centro de su base): en su lugar de la playa de los frentes, la tarima
 * que está en la vereda delante del ala de la izquierda (del otro lado están la entrada y, en el medio, los
 * ascensores), en filas, la primera del lado del edificio. Los lugares los marca el arte (`medidas.frentes`). Con
 * `count` (cuántos frentes hay), si no entran de a uno van apilados (`frontSlot`).
 */
export function frontSpot(a: BuildingAtlas, i: number, count = 1): Vec3 {
  const f = a.medidas.frentes;
  const { slot, level } = frontSlot(a, i, count);
  return { x: f.x + (slot % f.columnas) * f.dx, y: f.y + Math.floor(slot / f.columnas) * f.dy, z: groundZ(a) + f.alto + level * FRONT_SIZE };
}

/**
 * En qué orden se dibujan los cubos de `count` frentes (sus lugares en la lista): de atrás para adelante y, en cada
 * pila, de abajo para arriba. El último es el que queda delante de todos.
 */
export function frontOrder(a: BuildingAtlas, count: number): number[] {
  const shown = Math.min(count, frontRoom(a));
  const key = (i: number) => {
    const { slot, level } = frontSlot(a, i, shown);
    return slot * FRONT_LEVELS + level;
  };
  return Array.from({ length: shown }, (_, i) => i).sort((p, q) => key(p) - key(q));
}

/** El contorno en pantalla del cubo de un frente parado en `at`. */
export function frontOutline(a: BuildingAtlas, at: Vec3): Point[] {
  const h = FRONT_SIZE / 2;
  const q = (dx: number, dy: number, dz: number) => project(a, { x: at.x + dx, y: at.y + dy, z: at.z + dz });
  return [q(-h, -h, FRONT_SIZE), q(-h, h, FRONT_SIZE), q(h, h, FRONT_SIZE), q(h, h, 0), q(h, -h, 0), q(-h, -h, 0)];
}

/** Qué frente se tocó (su lugar en la lista), o null. De adelante hacia atrás: el que tapa a los otros responde primero. */
export function frontAt(a: BuildingAtlas, count: number, p: Point): number | null {
  const order = frontOrder(a, count);
  for (let k = order.length - 1; k >= 0; k--) if (inside(frontOutline(a, frontSpot(a, order[k], order.length)), p)) return order[k];
  return null;
}

/** Lo que ocupa el edificio para `offices` oficinas, en píxeles del juego desde el origen del modelo (con algo de aire). */
export function sceneBounds(a: BuildingAtlas, offices: number): { x: number; y: number; w: number; h: number } {
  const b = a.piezas.base;
  const t = a.piezas.techo;
  const top = project(a, { x: 0, y: 0, z: floorZ(a, floorsFor(offices)) });
  const k = a.escala;
  const x0 = -b.ox;
  const x1 = -b.ox + b.w / k;
  const y0 = top.y - t.oy - 34;
  const y1 = -b.oy + b.h / k;
  return { x: x0 - 4, y: y0, w: x1 - x0 + 8, h: y1 - y0 + 6 };
}

// ── La vida del edificio ───────────────────────────────────────────────────────────────────────────────────────────

/** Una cabina: dónde está, a qué altura, a quién lleva y a dónde va. */
export type Cabin = {
  x: number;
  y: number;
  z: number;
  rider: number | null;
  target: number | null;
  pause: number;
  /** Quién la llamó (la oficina): hasta que se sube, nadie más se la lleva. */
  calledBy: number | null;
  /** Cuánto está abierta la puerta (0 cerrada, 1 abierta): dos hojas que se corren, como la puerta de la Oficina. */
  door: number;
};

/**
 * La persona de una oficina. Va y viene sola: toma el ascensor en la planta baja, sube a su piso, cruza el hall hasta
 * su ala, se queda un rato con su equipo, y vuelve a bajar. En la planta baja **no sale a la vereda**: entra a la
 * cabina desde el hall del edificio (que no se ve) y al volver se queda adentro; por eso abajo solo se la ve dentro de
 * la cabina, apareciendo o yéndose mientras la puerta está abierta (`riderAlpha`).
 *  · away: está en la planta baja, no se ve · waiting: espera la cabina abajo · up: sube en la cabina
 *  · entering: camina del ascensor a su sala · inside: está con su equipo (adentro lo muestra su oficina) · leaving: sale al ascensor
 *  · calling: espera la cabina en su piso · down: baja
 * Con un mandado (`Errand`: la persona eligió un frente para lanzarlo) sí sale a la vereda:
 *  · out: camina de la cabina al cubo · pick: lo levanta · back: vuelve a la cabina con el cubo, y sube como siempre
 */
export type Person = {
  office: number;
  cabin: number;
  stage: "waiting" | "up" | "entering" | "inside" | "leaving" | "calling" | "down" | "away" | "out" | "pick" | "back";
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

/**
 * Un mandado: la persona de una oficina baja a la vereda a buscar el cubo de un frente y lo sube a su piso (es lo que
 * se ve cuando se lanza una sesión desde un cubo de la planta baja). `spot`: dónde estaba el cubo al empezar (la lista
 * de frentes puede reordenarse mientras tanto); `carrying`: ya lo levantó; `done`: llegó con él a su oficina.
 */
export type Errand = { office: number; front: string; spot: Vec3; carrying: boolean; done: boolean };

export type BuildingState = { t: number; cabins: Cabin[]; people: Person[]; errand?: Errand | null };

/** Manda a la persona de `office` a buscar el cubo del frente `front`, que está en `spot`. */
export function startErrand(s: BuildingState, office: number, front: string, spot: Vec3) {
  s.errand = s.people[office] ? { office, front, spot: { ...spot }, carrying: false, done: false } : null;
}

/** Se cancela el mandado (no se pudo lanzar): si ya había salido a la vereda, vuelve a quedar adentro del edificio. */
export function cancelErrand(a: BuildingAtlas, s: BuildingState) {
  const job = s.errand;
  s.errand = null;
  const p = job ? s.people[job.office] : null;
  if (!p || (p.stage !== "out" && p.stage !== "pick" && p.stage !== "back")) return;
  p.stage = "away";
  p.walking = false;
  p.wait = 3;
  p.leg = 0;
  p.pos = { ...spots(a, p, s.cabins[p.cabin]).cabinDown };
}

/** ¿A esta persona hay que dibujarla en la planta baja? (Solo cuando hace un mandado: si no, abajo va por adentro.) */
export function onSidewalk(s: BuildingState, i: number): boolean {
  const p = s.people[i];
  if (!p || !s.errand || s.errand.office !== i) return false;
  return p.stage === "out" || p.stage === "pick" || p.stage === "back" || (p.stage === "waiting" && s.errand.carrying);
}

/** Dónde se para a levantar el cubo: delante de él (del lado de la calle). */
const pickSpot = (spot: Vec3): Vec3 => ({ x: spot.x, y: spot.y - 0.66, z: spot.z });
/** Con un mandado camina más rápido: lo están esperando. */
const ERRAND_HURRY = 1.6;

const CABIN_SPEED = 1.9; // unidades por segundo
const WALK_SPEED = 1.3;
const STOP = 0.5; // lo que tarda en abrir y cerrar
const BOARD = 0.9; // lo que tarda en subirse alguien en la planta baja
const DOOR = 0.28; // lo que tarda la puerta en abrirse o cerrarse

/**
 * Cuánto se ve quien viaja en la cabina (0 a 1). En la planta baja entra desde adentro y sale hacia adentro: aparece
 * mientras la puerta está abierta antes de subir y se va al llegar. En cualquier otro lado, entero.
 */
export function riderAlpha(a: BuildingAtlas, c: Cabin): number {
  if (c.rider === null) return 0;
  if (c.pause <= 0 || Math.abs(c.z - groundZ(a)) > 0.01) return 1;
  // Con destino: recién se subió (aparece). Sin destino: acaba de llegar (se va)
  return c.target !== null ? Math.max(0, Math.min(1, 1 - c.pause / BOARD)) : Math.max(0, Math.min(1, c.pause / STOP));
}

/** Dónde se para cada uno. */
function spots(a: BuildingAtlas, p: Person, cabin: Cabin) {
  const m = a.medidas;
  const { floor, wing } = slotOf(p.office);
  const z = floorZ(a, floor) + m.losa;
  // Del ascensor entra al hall, y de ahí va hasta el borde de su ala (adentro la muestra su oficina)
  const depth = -m.fondo / 2 + 1.5;
  return {
    cabinDown: { x: cabin.x, y: cabin.y, z: groundZ(a) },
    cabinUp: { x: cabin.x, y: cabin.y, z },
    door: { x: cabin.x, y: depth, z },
    seat: { x: (wing === 0 ? -1 : 1) * (m.hall / 2 + 0.4), y: depth + 0.9, z },
  };
}

/** El edificio recién abierto: cada persona en un momento distinto de su recorrido, así siempre hay movimiento. */
export function createBuilding(a: BuildingAtlas, offices: number): BuildingState {
  const cabins: Cabin[] = a.medidas.cabinas.map(([x, y]) => ({ x, y, z: groundZ(a), rider: null, target: null, pause: 0, calledBy: null, door: 0 }));
  const people: Person[] = [];
  for (let i = 0; i < offices; i++) {
    const p: Person = { office: i, cabin: i % cabins.length, stage: "away", pos: { x: 0, y: 0, z: 0 }, flip: false, back: false, walking: false, wait: 0, leg: 0 };
    const s = spots(a, p, cabins[p.cabin]);
    // Unos ya están arriba, otros llegan en un rato
    if (i % 3 === 1) {
      p.stage = "inside";
      p.pos = { ...s.seat };
      p.wait = 5 + i * 2.5;
    } else {
      p.pos = { ...s.cabinDown };
      p.wait = 0.6 + i * 1.7;
    }
    people.push(p);
  }
  return { t: 0, cabins, people };
}

/** Camina hacia `to`; devuelve true cuando llegó. */
function walk(a: BuildingAtlas, p: Person, to: Vec3, dt: number, hurry = 1): boolean {
  const dx = to.x - p.pos.x;
  const dy = to.y - p.pos.y;
  const dist = Math.hypot(dx, dy);
  const step = WALK_SPEED * hurry * dt;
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
    const cabin = s.cabins[p.cabin];
    const sp = spots(a, p, cabin);
    const mine = cabin.rider === p.office;
    // Su mandado, si tiene uno: ir a buscar el cubo de un frente (`fetching`: todavía no lo levantó)
    const job = s.errand && s.errand.office === p.office && !s.errand.done ? s.errand : null;
    const fetching = Boolean(job && !job.carrying);
    const hurry = job ? ERRAND_HURRY : 1;
    switch (p.stage) {
      case "away":
        p.walking = false;
        // Está abajo: sale a la vereda a buscar el cubo
        if (fetching) {
          p.stage = "out";
          p.leg = 0;
          p.pos = { ...sp.cabinDown };
          break;
        }
        p.wait -= dt;
        if (p.wait <= 0) p.stage = "waiting";
        break;
      case "out": {
        // Por la vereda: primero hasta la línea del cubo, después hasta él
        if (!job) {
          p.stage = "back";
          p.leg = 1;
          break;
        }
        const stand = pickSpot(job.spot);
        if (walk(a, p, p.leg ? stand : { x: sp.cabinDown.x, y: stand.y, z: stand.z }, dt, hurry)) {
          if (p.leg) {
            p.stage = "pick";
            p.wait = 0.7;
            p.walking = false;
            p.back = true;
          } else p.leg = 1;
        }
        break;
      }
      case "pick":
        p.walking = false;
        p.wait -= dt;
        if (p.wait <= 0) {
          if (job) job.carrying = true;
          p.stage = "back";
          p.leg = 0;
        }
        break;
      case "back": {
        // De vuelta a la cabina, con el cubo: por la misma línea y después hasta la puerta
        const lane = { x: sp.cabinDown.x, y: p.pos.y, z: sp.cabinDown.z };
        if (walk(a, p, p.leg ? sp.cabinDown : lane, dt, hurry)) {
          if (p.leg) {
            p.stage = "waiting";
            p.leg = 0;
            p.walking = false;
            p.back = true;
          } else p.leg = 1;
        }
        break;
      }
      case "waiting":
        // Abajo: llama la cabina a la planta baja y se sube cuando llega vacía
        p.walking = false;
        // Lo mandaron a buscar un cubo antes de subir: suelta la cabina y sale
        if (fetching) {
          if (cabin.calledBy === p.office) cabin.calledBy = null;
          p.stage = "out";
          p.leg = 0;
          p.pos = { ...sp.cabinDown };
          break;
        }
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
          p.leg = 0;
        }
        break;
      case "entering":
        // Del ascensor al hall, y de ahí a su ala
        if (walk(a, p, p.leg ? sp.seat : sp.door, dt, hurry)) {
          if (p.leg) {
            p.stage = "inside";
            // Llegó con el cubo: el mandado está hecho (quien mira el edificio entra ahora a esa oficina)
            if (job?.carrying) job.done = true;
            p.wait = 9 + ((p.office * 37) % 7);
            p.back = false;
            p.leg = 0;
          } else p.leg = 1;
        }
        break;
      case "inside":
        p.walking = false;
        // Lo mandaron a buscar un cubo: sale ya
        if (fetching) p.wait = 0;
        p.wait -= dt;
        if (p.wait <= 0) p.stage = "leaving";
        break;
      case "leaving":
        if (walk(a, p, sp.door, dt, hurry)) p.stage = "calling";
        break;
      case "calling":
        if (cabin.rider === null && cabin.calledBy === null) cabin.calledBy = p.office;
        if (cabin.calledBy !== p.office) {
          p.walking = false;
          break;
        }
        if (cabin.target === null && Math.abs(cabin.z - sp.cabinUp.z) > 0.01) cabin.target = sp.cabinUp.z;
        if (cabin.target === null && cabin.pause <= 0 && Math.abs(cabin.z - sp.cabinUp.z) <= 0.01) {
          if (walk(a, p, sp.cabinUp, dt, hurry)) {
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
        // Llegó abajo: se queda en el edificio
        if (mine && cabin.target === null && cabin.pause <= 0) {
          cabin.rider = null;
          p.stage = "away";
          p.wait = 4 + ((p.office * 53) % 6);
        }
        break;
    }
  }
  for (const c of s.cabins) {
    // La puerta: abierta mientras está parada en un piso (alguien sube o baja, o espera a quien la llamó); cerrada en viaje
    const open = c.pause > 0 || (c.target === null && c.calledBy !== null);
    c.door = Math.max(0, Math.min(1, c.door + ((open ? 1 : -1) * dt) / DOOR));
    if (c.pause > 0) {
      c.pause -= dt;
      continue;
    }
    if (c.target === null) continue;
    // No arranca hasta que la puerta terminó de cerrarse
    if (c.door > 0) continue;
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

/**
 * Una **entrega entre oficinas**: la persona de la oficina `from` le lleva a la de `to` lo que le pidió (un pedido
 * entre oficinas que se respondió: `board/requests.mjs` del motor). Sale de su sala con el cubo, cruza el hall, viaja
 * por el hueco de su ascensor hasta el piso de la otra, entra a su sala, se lo entrega y vuelve por el mismo camino.
 * `start`: cuándo salió, en el mismo reloj que el dibujo (milisegundos).
 *
 * No usa las cabinas de verdad ni a las personas del edificio (que siguen con lo suyo): es un recorrido fijo que sale
 * del tiempo, así se ve igual en el panel y en el celular y no puede trabar un ascensor.
 */
export type Delivery = { from: number; to: number; start: number };

/** Dónde se para alguien de la oficina `office` (su sala, la puerta del hall y el hueco del ascensor `shaft`). */
function officeStops(a: BuildingAtlas, office: number, shaft: number) {
  const m = a.medidas;
  const { floor, wing } = slotOf(office);
  const z = floorZ(a, floor) + m.losa;
  const depth = -m.fondo / 2 + 1.5;
  const [cx, cy] = m.cabinas[shaft % m.cabinas.length];
  return { seat: { x: (wing === 0 ? -1 : 1) * (m.hall / 2 + 0.4), y: depth + 0.9, z }, door: { x: cx, y: depth, z }, lift: { x: cx, y: cy, z } };
}

const DELIVERY_WALK = WALK_SPEED * 1.5;
const DELIVERY_RIDE = CABIN_SPEED * 1.2;
const DELIVERY_HANDOVER = 1.6; // segundos entregando

/** El recorrido de una entrega: cada tramo con a dónde va, cuánto tarda (segundos) y cómo se lo dibuja. */
function deliveryLegs(a: BuildingAtlas, d: Delivery) {
  const A = officeStops(a, d.from, d.from);
  const B = officeStops(a, d.to, d.from);
  const walk = (from: Vec3, to: Vec3) => ({ from, to, secs: Math.max(0.2, Math.hypot(to.x - from.x, to.y - from.y) / DELIVERY_WALK), kind: "walk" as const });
  const ride = (from: Vec3, to: Vec3) => ({ from, to, secs: Math.max(0.4, Math.abs(to.z - from.z) / DELIVERY_RIDE), kind: "ride" as const });
  const stay = (at: Vec3) => ({ from: at, to: at, secs: DELIVERY_HANDOVER, kind: "give" as const });
  const go = [walk(A.seat, A.door), walk(A.door, A.lift), ride(A.lift, B.lift), walk(B.lift, B.door), walk(B.door, B.seat)];
  const back = [walk(B.seat, B.door), walk(B.door, B.lift), ride(B.lift, A.lift), walk(A.lift, A.door), walk(A.door, A.seat)];
  return { go, give: stay(B.seat), back };
}

/** Cuánto dura una entrega entera, ida y vuelta (milisegundos). */
export function deliveryMs(a: BuildingAtlas, d: Delivery): number {
  const { go, give, back } = deliveryLegs(a, d);
  return [...go, give, ...back].reduce((n, l) => n + l.secs, 0) * 1000;
}

/**
 * Dónde está y cómo se dibuja quien hace una entrega en el momento `t` (null: todavía no salió o ya volvió).
 * `carrying`: todavía lleva el cubo (a la ida) · `riding`: va por el hueco del ascensor · `giving`: lo está entregando.
 */
export function deliveryPose(a: BuildingAtlas, d: Delivery, t: number): { pos: Vec3; walking: boolean; flip: boolean; back: boolean; carrying: boolean; riding: boolean; giving: boolean } | null {
  let left = (t - d.start) / 1000;
  if (left < 0) return null;
  const { go, give, back } = deliveryLegs(a, d);
  const legs = [...go.map((l) => ({ ...l, carrying: true })), { ...give, carrying: true }, ...back.map((l) => ({ ...l, carrying: false }))];
  for (const l of legs) {
    if (left > l.secs) {
      left -= l.secs;
      continue;
    }
    const u = l.secs ? left / l.secs : 1;
    const pos = { x: l.from.x + (l.to.x - l.from.x) * u, y: l.from.y + (l.to.y - l.from.y) * u, z: l.from.z + (l.to.z - l.from.z) * u };
    const dx = l.to.x - l.from.x;
    const dy = l.to.y - l.from.y;
    // En pantalla: hacia dónde va (como `walk`)
    const sx = dx * a.ejes.x[0] + dy * a.ejes.y[0];
    const sy = dx * a.ejes.x[1] + dy * a.ejes.y[1];
    return { pos, walking: l.kind === "walk", flip: sx > 0, back: sy < 0, carrying: l.carrying, riding: l.kind === "ride", giving: l.kind === "give" };
  }
  return null;
}
