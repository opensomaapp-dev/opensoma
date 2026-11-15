/**
 * El dibujo del **edificio** (ver `building.ts`): apila las piezas hechas en Blender (planta baja, un piso por
 * oficina, terraza), pone en cada piso los robots de su equipo y a su persona, y por delante los ascensores con quien
 * viaja. Todo en píxeles del juego, con el origen del modelo en (0, 0): quien llama ya dejó el lienzo corrido y a
 * escala (`BuildingScene.tsx`).
 */
import { boxOutline, depthOf, floorFaces, floorZ, groundZ, project, robotSpots, type BuildingAtlas, type BuildingOffice, type BuildingState, type Point, type Vec3 } from "./building";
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
/** A qué tamaño van los robots y las personas dentro del edificio (un piso mide menos que una sala de la Oficina). */
const ROBOT_SCALE = 0.78;
const VOS_SCALE = 0.72;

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

/** Un dibujo de la hoja de un robot (o de Vos), achicado, con el centro de su base en `p`. */
function sprite(ctx: Ctx, art: Art, name: string, f: { row: number; col: number; flip: boolean }, p: Point, scale: number, variant: number) {
  const sheet = art.atlas.robots[name];
  if (!sheet) return false;
  const row = sheet.filas.includes(f.row) ? f.row : 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(scale, scale);
  const ok = robot(ctx, art, name, { ...f, row }, 0, 0, variant);
  ctx.restore();
  return ok;
}

/** La sombra de quien está parado en un piso. */
function shadow(ctx: Ctx, p: Point, w: number) {
  ctx.fillStyle = "rgba(0, 4, 12, 0.45)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function tag(ctx: Ctx, text: string, p: Point, color: string) {
  ctx.font = "600 5px ui-sans-serif, system-ui, sans-serif";
  const w = ctx.measureText(text).width + 6;
  ctx.fillStyle = "rgba(2, 6, 12, 0.86)";
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, p.y - 8, w, 8, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#d8fbff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, p.x, p.y - 3.8);
}

export type BuildingView = {
  /** El piso bajo el puntero (0 = el de más abajo), o null. */
  hover: number | null;
};

/**
 * Dibuja el edificio entero. `t`: milisegundos (para las animaciones); `art`: el arte de la Oficina (los robots y
 * Vos); si falta, el edificio se ve igual, sin ellos.
 */
export function drawBuilding(ctx: Ctx, b: BuildingArt, art: Art | null, offices: BuildingOffice[], state: BuildingState, t: number, view: BuildingView) {
  const a = b.atlas;
  const m = a.medidas;
  const n = offices.length;
  piece(ctx, b, "base", { x: 0, y: 0, z: 0 });

  // Quien camina por la vereda, detrás de las cabinas pero delante de la planta baja
  const drawPerson = (i: number) => {
    const p = state.people[i];
    if (!art || !p || p.stage === "away") return;
    const at = project(a, p.pos);
    if (p.stage !== "up" && p.stage !== "down") shadow(ctx, at, 5.5);
    const row = p.walking ? (p.back ? 3 : 2) : 1;
    const col = p.walking ? Math.floor(t / 140) % 4 : Math.floor(t / 500) % 4;
    const flip = p.walking ? (p.back ? !p.flip : p.flip) : false;
    // (sin cambiarle el color: girar los tonos de una persona le deja la piel verde; se la reconoce por su cartel)
    sprite(ctx, art, "vos-hoja", { row, col, flip }, at, VOS_SCALE, 0);
  };
  state.people.forEach((p, i) => {
    if (p.stage === "arriving" || p.stage === "waiting" || p.stage === "going") drawPerson(i);
  });

  for (let i = 0; i < n; i++) {
    const office = offices[i];
    const z = floorZ(a, i);
    piece(ctx, b, "piso", { x: 0, y: 0, z });
    const off = office.state === "offline";
    // Lo que hay en el piso, de atrás hacia adelante: los robots y la persona de esa oficina
    const things: { depth: number; draw: () => void }[] = [];
    if (art && !off) {
      for (const r of robotSpots(a, office)) {
        const at = project(a, { x: r.x, y: r.y, z: z + m.losa });
        const model = art.robots.length ? art.robots[r.index % art.robots.length] : null;
        if (!model) continue;
        const variant = Math.floor(r.index / art.robots.length);
        things.push({
          depth: depthOf(r),
          draw: () => {
            shadow(ctx, at, 6.5);
            // Trabajando: de espaldas, frente a su pantalla; descansando: flotando de frente
            const bob = r.working ? 0 : Math.sin(t / 420 + r.index) * 0.8;
            sprite(ctx, art, model, { row: r.working ? 2 : 1, col: Math.floor(t / (r.working ? 150 : 400) + r.index) % 4, flip: false }, { x: at.x, y: at.y - 3 + bob }, ROBOT_SCALE, variant);
          },
        });
      }
    }
    const person = state.people[i];
    if (person && (person.stage === "entering" || person.stage === "inside" || person.stage === "leaving" || person.stage === "calling")) {
      things.push({ depth: depthOf(person.pos), draw: () => drawPerson(i) });
    }
    things.sort((p, q) => p.depth - q.depth).forEach((x) => x.draw());

    // El vidrio de las dos caras que dan a la cámara, y cómo está el piso
    const faces = floorFaces(a, i);
    const hover = view.hover === i;
    const pulse = 0.5 + 0.5 * Math.sin(t / 380);
    for (const f of [faces.front, faces.side]) {
      path(ctx, f);
      ctx.fillStyle = off ? "rgba(2, 5, 10, 0.62)" : `rgba(${CYAN}, ${hover ? 0.16 : office.state === "idle" ? 0.03 : 0.07})`;
      ctx.fill();
      if (office.state === "waiting") {
        ctx.strokeStyle = `rgba(${AMBER}, ${0.35 + 0.6 * pulse})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (hover) {
        ctx.strokeStyle = `rgba(${CYAN}, 0.95)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    // Un reflejo en el vidrio del frente
    if (!off) {
      const [p0, p1, p2, p3] = faces.front;
      const mix = (u: Point, v: Point, k: number) => ({ x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k });
      path(ctx, [mix(p3, p2, 0.08), mix(p3, p2, 0.16), mix(p0, p1, 0.06), mix(p0, p1, -0.0)]);
      ctx.fillStyle = `rgba(${CYAN}, 0.05)`;
      ctx.fill();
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
  ctx.arc(beacon.x, beacon.y, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Los ascensores, por delante de todo: la cabina, quien viaja, y su vidrio
  const [cw, cd, ch] = m.cabina;
  state.cabins.forEach((c, ci) => {
    const base = { x: m.cabinaX, y: c.y, z: c.z };
    // El resplandor del hueco, de la planta baja a la terraza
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
    if (c.rider !== null) {
      const i = c.rider;
      const p = state.people[i];
      if (art && p) sprite(ctx, art, "vos-hoja", { row: 1, col: Math.floor(t / 500) % 4, flip: false }, project(a, { ...base, z: c.z + 0.1 }), VOS_SCALE, 0);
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
    if (c.rider !== null && offices[c.rider]) tag(ctx, offices[c.rider].person, q(0, 0, ch + 0.5), `rgba(${AMBER}, 0.9)`);
  });
}

/** El contorno del piso `i` en pantalla (para poner su cartel al costado). */
export function floorAnchor(a: BuildingAtlas, i: number): Point {
  const o = boxOutline(a, floorZ(a, i), floorZ(a, i + 1));
  // La esquina de la izquierda, a media altura
  return { x: o[0].x, y: (o[0].y + o[5].y) / 2 };
}
