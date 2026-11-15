// Copiado de panel/src/lib/office/building-draw.ts por scripts/copy-office.mjs: no editar acá.
/**
 * El dibujo del **edificio** (ver `building.ts`): apila las piezas hechas en Blender (planta baja, los pisos,
 * terraza), pone en cada ala **la oficina de verdad** de ese equipo (la dibuja `drawOffice`, la misma de la pantalla
 * Oficina, en un lienzo aparte que acá se pega achicado) y por delante los ascensores con quien viaja. Todo en
 * píxeles del juego, con el origen del modelo en (0, 0): quien llama ya dejó el lienzo corrido y a escala
 * (`BuildingScene.tsx`).
 */
import { boxOutline, floorsFor, floorZ, FRONT_SIZE, frontCapacity, frontSpot, groundZ, officeFaces, project, riderAlpha, roomPlace, slotOf, wingX, type BuildingAtlas, type BuildingFront, type BuildingOffice, type BuildingState, type Point, type Vec3 } from "./building";
import { drawOffice, roomBounds, viewFor } from "./draw";
import type { OfficeWorld } from "./engine";
import { robot, type Art } from "./sprites";

type Ctx = CanvasRenderingContext2D;

export type BuildingArt = { img: HTMLImageElement; atlas: BuildingAtlas };

let loading: Promise<BuildingArt | null> | null = null;

/** Carga el arte del edificio una sola vez (en su propio pedazo de código: solo lo baja quien ve un edificio). */
export function loadBuildingArt(): Promise<BuildingArt | null> {
  loading ??= import("./art/building-atlas")
    .then(
      ({ BUILDING }) =>
        new Promise<BuildingArt | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ img, atlas: BUILDING });
          img.onerror = () => resolve(null);
          img.src = BUILDING.src;
        }),
    )
    .catch(() => null);
  return loading;
}

const CYAN = "62, 230, 240";
const AMBER = "246, 201, 69";

/** La sala de una oficina ya dibujada: su lienzo, dónde quedó la baldosa (0, 0) y con cuántos píxeles por píxel del juego. */
export type RoomShot = { canvas: HTMLCanvasElement; ox: number; oy: number; s: number; gx: number; gy: number };

/**
 * Dibuja la oficina de `world` en su lienzo aparte, con unos `px` píxeles por cada píxel del juego (lo justo para
 * que, pegada en su ala, se vea nítida). Es la sala entera, con sus paredes, sus puestos y su equipo, sin fondo.
 */
export function renderRoom(shot: RoomShot | null, world: OfficeWorld, art: Art | null, px: number): RoomShot {
  const b = roomBounds(world);
  const cw = Math.max(8, Math.ceil((b.maxX - b.minX) * px));
  const ch = Math.max(8, Math.ceil((b.maxY - b.minY) * px));
  const canvas = shot?.canvas ?? document.createElement("canvas");
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext("2d");
  const out: RoomShot = { canvas, ox: 0, oy: 0, s: px, gx: world.room.gx, gy: world.room.gy };
  if (!ctx) return out;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  drawOffice(ctx, world, cw, ch, { art, compact: true, bare: true });
  const v = viewFor(world, cw, ch);
  return { ...out, ox: v.ox, oy: v.oy, s: v.s };
}

function piece(ctx: Ctx, b: BuildingArt, name: keyof BuildingAtlas["piezas"], at: Vec3) {
  const r = b.atlas.piezas[name];
  const p = project(b.atlas, at);
  const k = b.atlas.escala;
  ctx.drawImage(b.img, r.x, r.y, r.w, r.h, p.x - r.ox, p.y - r.oy, r.w / k, r.h / k);
}

function path(ctx: Ctx, pts: Point[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

/** Un dibujo de la hoja de Vos, achicado, con el centro de su base en `p`. */
function sprite(ctx: Ctx, art: Art, name: string, f: { row: number; col: number; flip: boolean }, p: Point, scale: number) {
  const sheet = art.atlas.robots[name];
  if (!sheet) return false;
  const row = sheet.filas.includes(f.row) ? f.row : 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(scale, scale);
  const ok = robot(ctx, art, name, { ...f, row }, 0, 0, 0);
  ctx.restore();
  return ok;
}

function shadow(ctx: Ctx, p: Point, w: number) {
  ctx.fillStyle = "rgba(0, 4, 12, 0.45)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function tag(ctx: Ctx, text: string, p: Point, color: string) {
  ctx.font = "600 6px ui-sans-serif, system-ui, sans-serif";
  const w = ctx.measureText(text).width + 7;
  ctx.fillStyle = "rgba(2, 6, 12, 0.86)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, p.y - 9.5, w, 9.5, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#d8fbff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, p.x, p.y - 4.5);
}

/**
 * Un tramo de piso entre dos X: el mismo vidrio con baldosas que el de la Oficina (`drawFloor` en `draw.ts`),
 * siguiendo su cuadrícula. Es el piso del hall, y el de un ala que todavía no tiene oficina.
 */
function tiledFloor(ctx: Ctx, a: BuildingAtlas, floor: number, x0: number, x1: number) {
  const m = a.medidas;
  const tile = m.sala[2];
  const z = floorZ(a, floor) + m.losa + 0.02;
  const y0 = -m.fondo / 2 + 0.08;
  const y1 = m.fondo / 2 - 0.12;
  const q = (x: number, y: number) => project(a, { x, y, z });
  const back = q(x0, y1);
  const front = q(x1, y0);
  const glass = ctx.createLinearGradient(back.x, back.y, front.x, front.y);
  glass.addColorStop(0, "rgba(22, 34, 66, 0.75)");
  glass.addColorStop(1, "rgba(10, 16, 34, 0.55)");
  path(ctx, [q(x0, y0), q(x1, y0), q(x1, y1), q(x0, y1)]);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.lineWidth = 0.6 * tile;
  const line = (p: Point, r: Point, strong: boolean) => {
    ctx.strokeStyle = strong ? `rgba(${CYAN}, 0.22)` : `rgba(${CYAN}, 0.09)`;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
  };
  // Una línea por baldosa; una de cada cuatro, un poco más marcada
  for (let k = 1; x0 + k * tile < x1; k++) line(q(x0 + k * tile, y0), q(x0 + k * tile, y1), k % 4 === 0);
  for (let k = 1; m.fondo / 2 - k * tile > y0; k++) line(q(x0, m.fondo / 2 - k * tile), q(x1, m.fondo / 2 - k * tile), k % 4 === 0);
}

/**
 * La puerta de una cabina, en su cara del fondo (la que da al edificio; se ve a través del vidrio): dos hojas que se
 * corren hacia los costados, como la puerta de la Oficina (`DOOR_LEAVES` en `draw.ts`), y detrás la luz del piso.
 */
function cabinDoor(ctx: Ctx, a: BuildingAtlas, c: BuildingState["cabins"][number]) {
  const [cw, cd, ch] = a.medidas.cabina;
  const w = cw / 2 - 0.1;
  const z0 = c.z + 0.12;
  const z1 = c.z + ch - 0.08;
  const y = c.y + cd / 2 - 0.06;
  const q = (dx: number, z: number) => project(a, { x: c.x + dx, y, z });
  const quad = (x0: number, x1: number) => [q(x0, z0), q(x1, z0), q(x1, z1), q(x0, z1)];
  const open = Math.max(0, Math.min(1, c.door));
  // El vano: la luz del piso que se ve cuando las hojas se corren
  if (open > 0.02) {
    const gap = w * open;
    const top = q(0, z1);
    const bottom = q(0, z0);
    const light = ctx.createLinearGradient(0, top.y, 0, bottom.y);
    light.addColorStop(0, `rgba(190, 248, 255, ${0.75 * open})`);
    light.addColorStop(1, `rgba(${CYAN}, ${0.45 * open})`);
    path(ctx, quad(-gap, gap));
    ctx.fillStyle = light;
    ctx.shadowColor = `rgba(${CYAN}, 0.9)`;
    ctx.shadowBlur = 6 * open;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Las dos hojas: cada una se corre hacia su costado y se va angostando contra el marco
  for (const side of [-1, 1]) {
    const inner = side * w * open;
    const outer = side * w;
    if (Math.abs(outer - inner) < 0.02) continue;
    path(ctx, quad(Math.min(inner, outer), Math.max(inner, outer)));
    ctx.fillStyle = "#232a4a";
    ctx.fill();
    ctx.strokeStyle = "rgba(10, 14, 30, 0.9)";
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // El filo de luz de cada hoja, donde se encuentran
    const e0 = q(inner, z0 + 0.1);
    const e1 = q(inner, z1 - 0.1);
    ctx.strokeStyle = `rgba(${CYAN}, ${0.55 + 0.4 * open})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(e0.x, e0.y);
    ctx.lineTo(e1.x, e1.y);
    ctx.stroke();
    // Una ventanita en cada hoja
    const mid = (inner + outer) / 2;
    const half = Math.abs(outer - inner) * 0.22;
    if (half > 0.03) {
      const zc = c.z + ch * 0.62;
      path(ctx, [q(mid - half, zc - 0.22), q(mid + half, zc - 0.22), q(mid + half, zc + 0.22), q(mid - half, zc + 0.22)]);
      ctx.fillStyle = "rgba(20, 90, 140, 0.9)";
      ctx.fill();
    }
  }
}

/** De qué color es el cubo de un frente según cómo está: la cara de arriba, la de la izquierda y la de la derecha. */
const FRONT_COLORS: Record<BuildingFront["state"], [string, string, string, string]> = {
  ready: ["#7ff4fb", "#22a9c4", "#167f98", CYAN],
  blocked: ["#39446a", "#262e4c", "#1c2340", "120, 140, 190"],
  doing: ["#ffe08a", "#e0a428", "#b17f17", AMBER],
  done: ["#8df0b6", "#2fae6c", "#208352", "63, 210, 138"],
};

/**
 * Los frentes del tablero del proyecto, en la vereda de la planta baja: un cubo por cada uno. Encendido el que se
 * puede empezar, apagado el que espera a otro, ámbar el que tiene una oficina y verde el terminado.
 */
function drawFronts(ctx: Ctx, a: BuildingAtlas, fronts: BuildingFront[], hover: number | null, t: number) {
  const shown = Math.min(fronts.length, frontCapacity(a));
  const h = FRONT_SIZE / 2;
  for (let i = 0; i < shown; i++) {
    const f = fronts[i];
    const at = frontSpot(a, i);
    // El que se puede empezar flota apenas; el que se señala, sube un poco más
    const lift = (hover === i ? 0.22 : 0) + (f.state === "ready" ? 0.06 + 0.05 * Math.sin(t / 520 + i) : 0);
    const q = (dx: number, dy: number, dz: number) => project(a, { x: at.x + dx, y: at.y + dy, z: at.z + dz + lift });
    const [top, left, right, glow] = FRONT_COLORS[f.state];
    shadow(ctx, project(a, at), 6);
    if (f.state !== "blocked") {
      ctx.shadowColor = `rgba(${glow}, 0.9)`;
      ctx.shadowBlur = hover === i ? 9 : f.state === "ready" ? 5 : 3;
    }
    // La cara que da al frente (−Y), la del costado (+X) y la de arriba
    path(ctx, [q(-h, -h, 0), q(h, -h, 0), q(h, -h, FRONT_SIZE), q(-h, -h, FRONT_SIZE)]);
    ctx.fillStyle = left;
    ctx.fill();
    ctx.shadowBlur = 0;
    path(ctx, [q(h, -h, 0), q(h, h, 0), q(h, h, FRONT_SIZE), q(h, -h, FRONT_SIZE)]);
    ctx.fillStyle = right;
    ctx.fill();
    path(ctx, [q(-h, -h, FRONT_SIZE), q(h, -h, FRONT_SIZE), q(h, h, FRONT_SIZE), q(-h, h, FRONT_SIZE)]);
    ctx.fillStyle = top;
    ctx.fill();
    if (hover === i) {
      path(ctx, [q(-h, -h, FRONT_SIZE), q(-h, h, FRONT_SIZE), q(h, h, FRONT_SIZE), q(h, h, 0), q(h, -h, 0), q(-h, -h, 0)]);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }
  // Los que no entraron en la vereda
  if (fronts.length > shown) tag(ctx, `+${fronts.length - shown}`, project(a, { ...frontSpot(a, shown - 1), z: groundZ(a) + FRONT_SIZE + 0.9 }), `rgba(${CYAN}, 0.8)`);
}

export type BuildingView = {
  /** La oficina bajo el puntero (su número), o null. */
  hover: number | null;
  /** Qué oficinas esperan a una persona (laten en ámbar). */
  waiting: boolean[];
  /** Los frentes del tablero del proyecto (los cubos de la planta baja) y cuál está bajo el puntero. */
  fronts?: BuildingFront[];
  hoverFront?: number | null;
  /** Escribir el nombre de cada oficina sobre su ala (el celular: ahí no hay puntero para pasar por encima). */
  labels?: boolean;
};

/**
 * Dibuja el edificio entero. `t`: milisegundos (para las animaciones); `rooms`: la oficina de cada ala ya dibujada
 * (`renderRoom`), o null si no hay; `art`: el arte de la Oficina (para quien viaja en el ascensor).
 */
export function drawBuilding(ctx: Ctx, b: BuildingArt, art: Art | null, offices: BuildingOffice[], rooms: (RoomShot | null)[], state: BuildingState, t: number, view: BuildingView) {
  const a = b.atlas;
  const m = a.medidas;
  const n = offices.length;
  const floors = floorsFor(n);
  // Si se sabe cuál es la oficina de esta PC, su ala va iluminada y las demás, más oscuras
  const anyMine = offices.some((o) => o.mine);
  // Las personas, un poco más grandes que en su sala (es lo que se mira) y del mismo tamaño caminando que viajando
  const small = m.sala[2] * 1.2;
  piece(ctx, b, "base", { x: 0, y: 0, z: 0 });
  if (view.fronts?.length) drawFronts(ctx, a, view.fronts, view.hoverFront ?? null, t);

  const drawPerson = (i: number) => {
    const p = state.people[i];
    if (!art || !p) return;
    const at = project(a, p.pos);
    shadow(ctx, at, 6 * small);
    const row = p.walking ? (p.back ? 3 : 2) : 1;
    const col = p.walking ? Math.floor(t / 140) % 4 : Math.floor(t / 500) % 4;
    const flip = p.walking ? (p.back ? !p.flip : p.flip) : false;
    // (sin cambiarle el color: girar los tonos de una persona le deja la piel verde; se la reconoce por su cartel)
    sprite(ctx, art, "vos-hoja", { row, col, flip }, at, small);
  };

  const pulse = 0.5 + 0.5 * Math.sin(t / 380);
  for (let floor = 0; floor < floors; floor++) {
    piece(ctx, b, "piso", { x: 0, y: 0, z: floorZ(a, floor) });
    tiledFloor(ctx, a, floor, -m.hall / 2, m.hall / 2);
    // Las dos alas: primero la de la izquierda (queda detrás), después la de la derecha
    for (const wing of [0, 1] as const) {
      const k = floor * 2 + wing;
      const office = offices[k];
      if (!office) {
        // Un ala sin oficina: su piso vacío, a oscuras
        const [x0, x1] = wingX(a, wing);
        tiledFloor(ctx, a, floor, x0 + 0.1, x1 - 0.1);
        continue;
      }
      const room = rooms[k];
      if (room && !office.offline) {
        const place = roomPlace(a, k, room.gx, room.gy);
        const s = place.scale / room.s;
        ctx.drawImage(room.canvas, place.at.x - room.ox * s, place.at.y - room.oy * s, room.canvas.width * s, room.canvas.height * s);
      }
    }
    // Quien cruza el hall entre el ascensor y su sala
    state.people.forEach((p, i) => {
      if (slotOf(i).floor === floor && (p.stage === "entering" || p.stage === "leaving" || p.stage === "calling")) drawPerson(i);
    });
    // El vidrio de cada ala, y cómo está
    for (const wing of [0, 1] as const) {
      const k = floor * 2 + wing;
      const office = offices[k];
      const off = !office || Boolean(office.offline);
      const hover = view.hover === k;
      const waiting = Boolean(view.waiting[k]) && !off;
      const dim = anyMine && !office?.mine;
      for (const f of officeFaces(a, k)) {
        path(ctx, f);
        // Sin oficina o sin conexión, a oscuras; la de otra PC, apagada (se aclara al pasar por ella); la de esta, con su luz
        ctx.fillStyle = !office ? "rgba(2, 5, 10, 0.4)" : off ? "rgba(2, 5, 10, 0.78)" : dim ? `rgba(2, 6, 14, ${hover ? 0.18 : 0.52})` : `rgba(${CYAN}, ${hover ? 0.12 : office?.mine ? 0.06 : 0.035})`;
        ctx.fill();
        if (off || !office) continue;
        if (waiting) {
          ctx.strokeStyle = `rgba(${AMBER}, ${0.35 + 0.6 * pulse})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (office.mine) {
          ctx.strokeStyle = `rgba(${CYAN}, ${hover ? 1 : 0.75})`;
          ctx.lineWidth = 1.4;
          ctx.shadowColor = `rgba(${CYAN}, 0.9)`;
          ctx.shadowBlur = 5;
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else if (hover) {
          ctx.strokeStyle = `rgba(${CYAN}, 0.95)`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }
    }
  }
  piece(ctx, b, "techo", { x: 0, y: 0, z: floorZ(a, floors) });
  // La baliza de la antena
  const beacon = project(a, { x: m.antena[0], y: m.antena[1], z: floorZ(a, floors) + m.antena[2] });
  const on = Math.floor(t / 700) % 2 === 0;
  ctx.fillStyle = on ? "#ff5d6c" : "#7a2630";
  ctx.shadowColor = "#ff5d6c";
  ctx.shadowBlur = on ? 6 : 0;
  ctx.beginPath();
  ctx.arc(beacon.x, beacon.y, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Los ascensores, por delante de todo: la cabina, quien viaja, y su vidrio
  const [cw, cd, ch] = m.cabina;
  state.cabins.forEach((c, ci) => {
    const base = { x: c.x, y: c.y, z: c.z };
    // La luz que recorre el hueco, de la planta baja a la terraza
    const foot = project(a, { x: c.x, y: -m.fondo / 2 - 0.12, z: groundZ(a) });
    const head = project(a, { x: c.x, y: -m.fondo / 2 - 0.12, z: floorZ(a, floors) });
    const g = ctx.createLinearGradient(0, head.y, 0, foot.y);
    const run = (t / 1800 + ci * 0.33) % 1;
    g.addColorStop(0, `rgba(${CYAN}, 0)`);
    g.addColorStop(Math.max(0.01, 1 - run - 0.08), `rgba(${CYAN}, 0)`);
    g.addColorStop(1 - run, `rgba(${CYAN}, 0.55)`);
    g.addColorStop(Math.min(0.99, 1 - run + 0.08), `rgba(${CYAN}, 0)`);
    g.addColorStop(1, `rgba(${CYAN}, 0)`);
    ctx.strokeStyle = g;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();

    piece(ctx, b, "cabina", { x: c.x - m.cabinas[0][0], y: c.y - m.cabinas[0][1], z: c.z });
    cabinDoor(ctx, a, c);
    // Quien viaja, parado en el piso de la cabina. En la planta baja entra y sale por dentro: aparece y se va adentro
    const seen = riderAlpha(a, c);
    if (c.rider !== null && art && seen > 0) {
      ctx.globalAlpha = seen;
      sprite(ctx, art, "vos-hoja", { row: 1, col: Math.floor(t / 500) % 4, flip: false }, project(a, { ...base, z: c.z + 0.1 }), small);
      ctx.globalAlpha = 1;
    }
    const q = (dx: number, dy: number, dz: number) => project(a, { x: base.x + dx, y: base.y + dy, z: base.z + dz });
    const moving = c.target !== null && c.pause <= 0;
    for (const f of [
      [q(-cw / 2, -cd / 2, 0.1), q(cw / 2, -cd / 2, 0.1), q(cw / 2, -cd / 2, ch), q(-cw / 2, -cd / 2, ch)],
      [q(cw / 2, -cd / 2, 0.1), q(cw / 2, cd / 2, 0.1), q(cw / 2, cd / 2, ch), q(cw / 2, -cd / 2, ch)],
    ]) {
      path(ctx, f);
      ctx.fillStyle = `rgba(${CYAN}, ${moving ? 0.2 : 0.12})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${CYAN}, ${moving ? 0.9 : 0.5})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (c.rider !== null && offices[c.rider] && seen > 0.5) tag(ctx, offices[c.rider].person, q(0, 0, ch + 0.6), `rgba(${AMBER}, 0.9)`);
  });

  // El nombre de cada oficina, arriba de su ala, del lado de afuera
  if (view.labels) {
    offices.forEach((office, k) => {
      const { floor, wing } = slotOf(k);
      const [x0, x1] = wingX(a, wing);
      const at = project(a, { x: wing === 0 ? x0 + 1.9 : x1 - 1.9, y: -m.fondo / 2, z: floorZ(a, floor + 1) - 0.25 });
      tag(ctx, office.name, at, office.offline ? "rgba(120, 140, 190, 0.8)" : view.waiting[k] ? `rgba(${AMBER}, 0.95)` : office.mine ? `rgba(${CYAN}, 1)` : `rgba(${CYAN}, 0.5)`);
    });
  }
}

/** Dónde poner el cartel de la oficina `k` cuando se la elige con el teclado: el medio del frente de su ala. */
export function officeAnchor(a: BuildingAtlas, k: number): Point {
  const { floor, wing } = slotOf(k);
  const [x0, x1] = wingX(a, wing);
  const o = boxOutline(a, floorZ(a, floor), floorZ(a, floor + 1), x0, x1);
  return { x: (o[0].x + o[4].x) / 2, y: (o[0].y + o[4].y) / 2 };
}
