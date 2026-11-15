/**
 * El dibujo del **edificio** (ver `building.ts`): apila las piezas hechas en Blender (planta baja, un piso por
 * oficina, terraza), pone en cada piso **la oficina de verdad** de ese equipo (la dibuja `drawOffice`, la misma de la
 * pantalla Oficina, en un lienzo aparte que acá se pega achicado) y por delante los ascensores con quien viaja. Todo
 * en píxeles del juego, con el origen del modelo en (0, 0): quien llama ya dejó el lienzo corrido y a escala
 * (`BuildingScene.tsx`).
 */
import { boxOutline, floorFaces, floorZ, groundZ, project, riderAlpha, roomPlace, type BuildingAtlas, type BuildingOffice, type BuildingState, type Point, type Vec3 } from "./building";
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
 * que, pegada en su piso, se vea nítida). Es la sala entera, con sus paredes, sus puestos y su equipo, sin fondo.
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
 * El piso del hall (entre la sala y los ascensores): el mismo vidrio con baldosas que el de la Oficina (`drawFloor` en
 * `draw.ts`), siguiendo su cuadrícula, para que el piso de cada oficina se vea entero hasta los ascensores.
 */
function hallFloor(ctx: Ctx, a: BuildingAtlas, i: number) {
  const m = a.medidas;
  const tile = m.sala[2];
  const z = floorZ(a, i) + m.losa + 0.02;
  const x0 = -m.ancho / 2 + m.sala[0] * tile;
  const x1 = m.ancho / 2 - 0.08;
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
  // Las mismas líneas que la sala: una por baldosa, una de cada cuatro un poco más marcada
  for (let k = m.sala[0] + 1; -m.ancho / 2 + k * tile < x1; k++) line(q(-m.ancho / 2 + k * tile, y0), q(-m.ancho / 2 + k * tile, y1), k % 4 === 0);
  for (let k = 1; m.fondo / 2 - k * tile > y0; k++) line(q(x0, m.fondo / 2 - k * tile), q(x1, m.fondo / 2 - k * tile), k % 4 === 0);
}

export type BuildingView = {
  /** El piso bajo el puntero (0 = el de más abajo), o null. */
  hover: number | null;
  /** Qué pisos esperan a una persona (laten en ámbar). */
  waiting: boolean[];
};

/**
 * Dibuja el edificio entero. `t`: milisegundos (para las animaciones); `rooms`: la oficina de cada piso ya dibujada
 * (`renderRoom`), o null si no hay; `art`: el arte de la Oficina (para quien viaja en el ascensor).
 */
export function drawBuilding(ctx: Ctx, b: BuildingArt, art: Art | null, offices: BuildingOffice[], rooms: (RoomShot | null)[], state: BuildingState, t: number, view: BuildingView) {
  const a = b.atlas;
  const m = a.medidas;
  const n = offices.length;
  // Si se sabe cuál es la oficina de esta PC, su piso va iluminado y los demás, más oscuros
  const anyMine = offices.some((o) => o.mine);
  // Las personas, un poco más grandes que en su sala (es lo que se mira) y del mismo tamaño caminando que viajando
  const small = m.sala[2] * 1.2;
  piece(ctx, b, "base", { x: 0, y: 0, z: 0 });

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
  for (let i = 0; i < n; i++) {
    const office = offices[i];
    piece(ctx, b, "piso", { x: 0, y: 0, z: floorZ(a, i) });
    const off = Boolean(office.offline);
    hallFloor(ctx, a, i);
    // La oficina de verdad de ese equipo, apoyada en la losa
    const room = rooms[i];
    if (room && !off) {
      const place = roomPlace(a, i, room.gx, room.gy);
      const k = place.scale / room.s;
      ctx.drawImage(room.canvas, place.at.x - room.ox * k, place.at.y - room.oy * k, room.canvas.width * k, room.canvas.height * k);
    }
    // Quien va del ascensor a la sala o vuelve
    const person = state.people[i];
    if (person && (person.stage === "entering" || person.stage === "leaving" || person.stage === "calling")) drawPerson(i);

    // El vidrio de las dos caras que dan a la cámara, y cómo está el piso
    const faces = floorFaces(a, i);
    const hover = view.hover === i;
    const waiting = Boolean(view.waiting[i]) && !off;
    const pulse = 0.5 + 0.5 * Math.sin(t / 380);
    const dim = anyMine && !office.mine;
    for (const f of [faces.front, faces.side]) {
      path(ctx, f);
      // Sin conexión, a oscuras; el de otra PC, apagado (se aclara al pasar por él); el de esta, con su luz
      ctx.fillStyle = off ? "rgba(2, 5, 10, 0.78)" : dim ? `rgba(2, 6, 14, ${hover ? 0.18 : 0.52})` : `rgba(${CYAN}, ${hover ? 0.12 : office.mine ? 0.06 : 0.035})`;
      ctx.fill();
      if (office.mine && !off && !waiting) {
        ctx.strokeStyle = `rgba(${CYAN}, ${hover ? 1 : 0.75})`;
        ctx.lineWidth = 1.4;
        ctx.shadowColor = `rgba(${CYAN}, 0.9)`;
        ctx.shadowBlur = 5;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      if (waiting) {
        ctx.strokeStyle = `rgba(${AMBER}, ${0.35 + 0.6 * pulse})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (hover) {
        ctx.strokeStyle = `rgba(${CYAN}, 0.95)`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }
  piece(ctx, b, "techo", { x: 0, y: 0, z: floorZ(a, n) });
  // La baliza de la antena
  const beacon = project(a, { x: m.antena[0], y: m.antena[1], z: floorZ(a, n) + m.antena[2] });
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
    const base = { x: m.cabinaX, y: c.y, z: c.z };
    // La luz que recorre el hueco, de la planta baja a la terraza
    const foot = project(a, { x: m.ancho / 2 + 0.12, y: c.y, z: groundZ(a) });
    const head = project(a, { x: m.ancho / 2 + 0.12, y: c.y, z: floorZ(a, n) });
    const g = ctx.createLinearGradient(0, head.y, 0, foot.y);
    const run = (t / 1800 + ci * 0.5) % 1;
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

    piece(ctx, b, "cabina", { x: 0, y: c.y - m.cabinasY[0], z: c.z });
    // Quien viaja, parado en el piso de la cabina. En la planta baja entra y sale por el hall: aparece y se va adentro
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
}

/** Dónde poner el cartel del piso `i`: su esquina de la izquierda, a media altura. */
export function floorAnchor(a: BuildingAtlas, i: number): Point {
  const o = boxOutline(a, floorZ(a, i), floorZ(a, i + 1));
  return { x: o[0].x, y: (o[0].y + o[5].y) / 2 };
}
