/**
 * Dibujo de la Oficina en un `<canvas>`, en vista isométrica. El piso del motor (en baldosas) se proyecta a "píxeles
 * de arte" (una baldosa mide 32 × 16) y la cámara escala todo para que la sala entera entre en el lienzo: si el equipo
 * crece, la sala crece y la cámara se aleja, hasta que deja de leerse: ahí (en la pantalla Oficina) manda la cámara de
 * `camera.ts`, que se acerca y se mueve por la sala (`viewFor`). Los textos (nombres, globitos) van a la resolución real del lienzo.
 *
 * La sala es de día: el piso, las paredes y lo que cuelga de ellas van con código; los muebles y las **personas** salen
 * del arte hecho en Blender (`people.ts`, `art/atlas-clara.ts`). Lo que cambia con la sesión (tarjetas del pizarrón,
 * pantallas, luces, lo que muestran los monitores, las carpetas) siempre va con código encima. Mientras el arte carga
 * (o si no se pudo cargar) se ve la sala vacía: el piso y las paredes.
 */
import { L, gameLocale, isAtRack, kitchenAt, bossLounge, cabinetOf, elevationAt, MEZZ_H, meetingRoomOf, meetingSeatAt, type KitchenItem, type KitchenSpot, tl, linkActor, lookShift, BEAM_MS, CARD_FX_MS, CARRY_COLOR, FADE_MS, SPARK_MS, SUCK_MS, TUBE_FADE_MS, ambientOf, cleanerOf, codeMap, dockOf, portalOf, toolOut, FLIGHT_MS, LINK_DONE_MS, RIPPLE_MS, boardCounts, pendingLinks, zoneBoards, short, shownStatus, windowSpots, type Actor, type CarryKind, type CodeBlock, type Hit, type OfficeWorld, type Pt, type Tone, type WallItem, onCall, callSeat } from "./engine";
import { bossRow, frameOf, myVos, type Art } from "./sprites";
import { hueRgb, type VosLook } from "./building";
import { lightPiece, person, personSheet, portrait, resolveLook, type LightArt, type Look, type Rect, VOS_KEY } from "./people";
import { compact as statCompact, type OfficeStats } from "./stats";
import { camOf, camView, visibleRect } from "./camera";

/** Alto / ancho del lienzo. */
export const ASPECT = 216 / 384;
const WALL_H = 80;

// Paleta de lo que se dibuja con código (fija: es una escena, no parte de la interfaz)
const C = { muted: "#8a93a8" };

const ROLE_COLORS = ["#4f8ff7", "#e0644f", "#3fb67a", "#c27be8", "#e6a83a", "#2fb9c4", "#e2577f", "#8aa04a", "#7a7ff0", "#d0884e"];
const TONE_COLOR: Record<Tone, string> = { info: "#f4f6fb", ok: "#d9f7e2", warn: "#fff1c9", bad: "#ffd9d9" };
const COLUMN_COLORS = ["#f6d365", "#7cc4ff", "#8be0a4", "#ff9a9a"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * El color de un rol según su orden en el equipo (así no se repiten en la misma oficina): el de su punto en el
 * minimapa, su ficha y el círculo que se ve mientras carga su retrato.
 */
export function looksOf(world: OfficeWorld, role: string) {
  const roles = [...new Set(world.actors.map((a) => a.role))];
  // (la persona le cambió la herramienta: otro color, ver `lookShift`)
  const i = Math.max(0, roles.indexOf(role)) + lookShift(world, role) * 3;
  return { body: ROLE_COLORS[i % ROLE_COLORS.length] };
}

type Ctx = CanvasRenderingContext2D;

// ── El arte ──────────────────────────────────────────────────────────────────────────────────────────────────────
// La sala de día: piso y paredes claros, escritorios con monitores y sillas, y personas (`people.ts`).

/** El arte de lo que se está dibujando ahora (lo anota `drawOffice` al empezar; null: todavía carga, o no se pudo cargar). */
let LIGHT: LightArt | null = null;
/** Cómo vistió la persona a cada rol (lo que falte, lo que le toca por defecto). */
let LOOKS: Record<string, Partial<Look> | null | undefined> | null = null;

const L_FLOOR = { a: "#eef2f8", b: "#dfe6f0", line: "rgba(120, 140, 172, 0.16)", strong: "rgba(120, 140, 172, 0.30)" };
const L_WALL = { right: "#f6f8fc", left: "#e6ebf3", cap: "#c3cddc", base: "#d3dbe8" };

/** El aspecto de un rol en la oficina clara: el que le eligieron o el que le toca por su nombre y su lugar en el equipo. */
export function lookFor(world: OfficeWorld, role: string, looks: Record<string, Partial<Look> | null | undefined> | null = LOOKS, art: LightArt | null = LIGHT): Look {
  const order = Math.max(0, [...new Set(world.actors.map((x) => x.role))].indexOf(role));
  return resolveLook(looks?.[role], role, order, art?.atlas.personas ?? null);
}

/** Vos en la oficina clara: de saco, con el color de su oficina si el proyecto tiene varias. */
export function vosLook(suit: number | null, looks: Record<string, Partial<Look> | null | undefined> | null = LOOKS, art: LightArt | null = LIGHT): Look {
  const base: Look = { body: "a", top: "saco", bottom: "pantalon", hair: "corto", skin: "#eebd98", hairColor: "#1d1b22", topColor: "#1f3a6b", bottomColor: "#3a4150", shoes: "#2b2f3a" };
  // Como lo vistió la persona (`VOS_KEY`), sobre el de siempre
  const saved = looks?.[VOS_KEY];
  const look = saved ? resolveLook({ ...base, ...saved }, VOS_KEY, 0, art?.atlas.personas ?? null) : base;
  // Con el proyecto en varias oficinas, la prenda de arriba lleva el color de la suya (así se sabe de quién es)
  if (suit !== null) look.topColor = `#${hueRgb(suit).split(", ").map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
  return look;
}

/** Una sombra suave en el piso (la oficina clara no tiene resplandores: las cosas se apoyan con su sombra). */
function softShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.16) {
  ctx.save();
  ctx.fillStyle = `rgba(40, 60, 100, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Los colores de las líneas de lo que se ve en un monitor. */
const MONITOR_LINES = ["#7cc4ff", "#8be0a4", "#f6d365", "#c9a4ff"];

/**
 * El puesto en la oficina clara: el escritorio con sus tres monitores (lo que muestran depende de qué hace su agente:
 * escribiendo, frenado, o en reposo; y, cuando habla con otro agente por una consulta o una devolución, el del medio
 * muestra la videollamada: `drawMeet`) y la silla. `chair`: solo la silla (va después de quien está sentado, que mira a su
 * escritorio: el respaldo lo tapa).
 */
function drawLightDesk(ctx: Ctx, light: LightArt, d: { x: number; y: number; seat: Pt }, owner: Actor | null, t: number, chair: boolean, world: OfficeWorld | null = null) {
  if (chair) {
    const s = iso(d.seat.x, d.seat.y);
    softShadow(ctx, s.x, s.y + 1, 9, 4.5);
    lightPiece(ctx, light, "silla", s.x, s.y);
    return;
  }
  const o = iso(d.x + 1, d.y + 1.75);
  // La sombra del escritorio: un rombo corrido apenas hacia adelante
  ctx.save();
  ctx.fillStyle = "rgba(40, 60, 100, 0.10)";
  const sh = [iso(d.x + 0.1, d.y + 1.35), iso(d.x + 1.95, d.y + 1.35), iso(d.x + 1.95, d.y + 2.25), iso(d.x + 0.1, d.y + 2.25)];
  ctx.beginPath();
  sh.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y + 2) : ctx.moveTo(p.x, p.y + 2)));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  lightPiece(ctx, light, "escritorio", o.x, o.y);
  const here = owner && !owner.away ? owner : null;
  const state = !here ? "off" : here.state === "blocked" ? "error" : here.state === "work" ? "work" : "idle";
  const seed = hash(owner?.key ?? `${d.x},${d.y}`);
  const screens = light.atlas.piezas.escritorio?.pantallas ?? [];
  // La llamada con otro agente (una consulta o una devolución) va en el monitor del medio, el de la cámara
  const call = world ? deskCall(world, owner) : null;
  const callAt = call ? Math.min(1, screens.length - 1) : -1;
  screens.forEach((q, i) => {
    const [p0, p1, , p3] = q;
    ctx.save();
    // La pantalla como un cuadro de 1 × 1: de la esquina de arriba a la izquierda, hacia la derecha y hacia abajo
    ctx.transform(p1[0] - p0[0], p1[1] - p0[1], p3[0] - p0[0], p3[1] - p0[1], o.x + p0[0], o.y + p0[1]);
    if (call && world && i === callAt) {
      drawMeet(ctx, light, world, owner!, call, t, seed);
      ctx.restore();
      return;
    }
    ctx.fillStyle = state === "off" ? "#1a2233" : state === "error" ? "#3a1420" : "#10203c";
    ctx.fillRect(0, 0, 1, 1);
    if (state === "work" || state === "idle") {
      // Renglones de colores (escribiendo, se van corriendo hacia arriba)
      const shift = state === "work" ? Math.floor(t / 260) : 0;
      for (let r = 0; r < 7; r++) {
        const n = (seed + i * 7 + r + shift) % 97;
        ctx.fillStyle = MONITOR_LINES[n % MONITOR_LINES.length];
        ctx.globalAlpha = state === "work" ? 0.95 : 0.4;
        ctx.fillRect(0.07 + (n % 3) * 0.06, 0.09 + r * 0.125, 0.25 + ((n * 13) % 50) / 100, 0.06);
      }
      if (state === "work" && i === 0 && Math.floor(t / 300) % 2) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0.82, 0.8, 0.06, 0.1);
      }
    } else if (state === "error") {
      ctx.fillStyle = Math.floor(t / 400) % 2 ? "#ff6b6b" : "#b83a4a";
      ctx.fillRect(0.42, 0.18, 0.16, 0.42);
      ctx.fillRect(0.42, 0.7, 0.16, 0.14);
    }
    ctx.restore();
  });
  // La lucecita de la cámara, encendida durante la llamada
  if (call && screens[callAt]) {
    const [p0, p1] = screens[callAt];
    ctx.fillStyle = call.done ? "#5ef2a0" : Math.floor(t / 450) % 2 ? "#ff5a5a" : "#7a2a2a";
    ctx.fillRect(o.x + (p0[0] + p1[0]) / 2 - 0.6, o.y + (p0[1] + p1[1]) / 2 - 2.6, 1.2, 1.2);
  }
}

/**
 * La llamada del puesto de `owner` con otro agente del equipo (la consulta o la devolución pendiente, o recién resuelta,
 * más nueva entre los dos; lo que viene del rack, de opensoma o de la persona no es una llamada): con quién, qué es y
 * quién habla. La muestra el monitor del medio de cada uno (`drawMeet`).
 */
export function deskCall(world: OfficeWorld, owner: Actor | null): { other: string; kind: "question" | "return"; incoming: boolean; done: boolean } | null {
  if (!owner || owner.away) return null;
  const links = pendingLinks(world);
  for (let i = links.length - 1; i >= 0; i--) {
    const l = links[i];
    const mineTo = l.toKey ? l.toKey === owner.key : l.to === owner.role;
    const mineFrom = l.fromKey ? l.fromKey === owner.key : l.from === owner.role;
    const other = mineTo ? l.from : mineFrom ? l.to : null;
    if (!other || other === owner.role || !world.actors.some((a) => a.role === other)) continue;
    return { other, kind: l.kind, incoming: mineTo, done: l.done !== null };
  }
  return null;
}

/** La cara de una persona (de frente, parada) en un recuadro de la pantalla: `x, y, w, h` en partes de la pantalla. */
function meetFace(ctx: Ctx, light: LightArt, look: Look, x: number, y: number, w: number, h: number, bob: number) {
  const sheet = personSheet(light, look);
  const [cw, ch] = light.atlas.personas.celda;
  const k = light.atlas.escala;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  // La cabeza y los hombros del primer cuadro (parada, de frente)
  if (sheet) ctx.drawImage(sheet, cw * k * 0.27, ch * k * 0.3, cw * k * 0.46, ch * k * 0.36, x + w * 0.12, y + h * (0.1 + bob), w * 0.76, h * 0.98);
  ctx.restore();
}

/**
 * Una videollamada en el monitor (un cuadro de 1 × 1): el otro agente en grande, uno mismo en un recuadro chico, la
 * barra de botones abajo y el borde del color de lo que es (celeste una consulta, naranja una devolución, verde cuando
 * se resolvió). Quien habla (el que hizo la consulta o la devolución) tiene su recuadro resaltado y las barritas de la
 * voz moviéndose.
 */
function drawMeet(ctx: Ctx, light: LightArt, world: OfficeWorld, owner: Actor, call: NonNullable<ReturnType<typeof deskCall>>, t: number, seed: number) {
  const tint = call.done ? "94, 242, 160" : call.kind === "question" ? "62, 190, 255" : "255, 159, 67";
  ctx.fillStyle = "#171b26";
  ctx.fillRect(0, 0, 1, 1);
  // El otro, en grande
  const otherTalks = call.incoming && !call.done;
  const g = ctx.createLinearGradient(0, 0, 0, 0.8);
  g.addColorStop(0, `rgba(${tint}, 0.5)`);
  g.addColorStop(1, `rgba(${tint}, 0.16)`);
  ctx.fillStyle = g;
  ctx.fillRect(0.04, 0.06, 0.92, 0.72);
  meetFace(ctx, light, lookFor(world, call.other), 0.2, 0.06, 0.6, 0.72, otherTalks ? Math.sin(t / 240 + seed) * 0.012 : 0);
  ctx.lineWidth = 0.025;
  ctx.strokeStyle = `rgba(${tint}, ${otherTalks ? 1 : 0.45})`;
  ctx.strokeRect(0.04, 0.06, 0.92, 0.72);
  // Uno mismo, en el recuadro de abajo a la derecha
  ctx.fillStyle = "#2a3142";
  ctx.fillRect(0.7, 0.5, 0.24, 0.26);
  meetFace(ctx, light, lookFor(world, owner.role), 0.72, 0.5, 0.2, 0.26, 0);
  ctx.lineWidth = 0.018;
  ctx.strokeStyle = !otherTalks && !call.done ? `rgba(${tint}, 1)` : "rgba(255, 255, 255, 0.5)";
  ctx.strokeRect(0.7, 0.5, 0.24, 0.26);
  // Las barritas de la voz de quien habla
  for (let k = 0; k < 4; k++) {
    const v = call.done ? 0.2 : 0.25 + 0.75 * Math.abs(Math.sin(t / (150 + k * 37) + seed + k * 2.1));
    ctx.fillStyle = `rgba(${tint}, 0.95)`;
    ctx.fillRect((otherTalks ? 0.07 : 0.73) + k * 0.035, 0.72 - 0.1 * v, 0.022, 0.1 * v);
  }
  // La barra de botones: micrófono, cámara y cortar
  const dots = ["#5b6478", "#5b6478", call.done ? "#5ef2a0" : "#ff5a5a"];
  dots.forEach((c, k) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(0.38 + k * 0.12, 0.89, 0.04, 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  // «En vivo»
  if (call.done || Math.floor(t / 500) % 2) {
    ctx.fillStyle = call.done ? "#5ef2a0" : "#ff5a5a";
    ctx.fillRect(0.07, 0.1, 0.04, 0.06);
  }
}

// ── La cocina (la oficina clara) ─────────────────────────────────────────────────────────────────────────────────
// Donde descansa el equipo (`setKitchen` en engine.ts): acá va su piso, sus muebles y qué hace cada uno en su lugar.

/** Cuánto dura lo primero que hace quien llega a un lugar de la cocina (usar la cafetera, la heladera…) antes de tomar o comer. */
const KITCHEN_USE_MS: Partial<Record<KitchenSpot["kind"], number>> = { cafe: 3600, heladera: 3000, micro: 4600, agua: 2400, gaseosa: 3400, snack: 3400 };

/**
 * Qué cuadro va para quien descansa en un lugar de la cocina: usando lo que hay ahí (de espaldas), tomando café,
 * comiendo, sentado de frente o charlando. `lift`: cuánto más alto va (sentado en una banqueta).
 */
function kitchenFrame(spot: KitchenSpot, since: number, t: number, alone: boolean): { row: number; col: number; flip: boolean; lift: number } {
  const age = t - since;
  const col = (ms: number) => Math.floor(age / ms) % 4;
  const use = KITCHEN_USE_MS[spot.kind];
  // Contra la pared: primero de espaldas, usándolo; después se da vuelta con lo que sacó
  if (use !== undefined) return age < use ? { row: 14, col: col(350), flip: true, lift: 0 } : { row: spot.kind === "cafe" || spot.kind === "agua" || spot.kind === "gaseosa" ? 10 : 11, col: col(520), flip: true, lift: 0 };
  // Jugando: sentado de espaldas, mirando la tele, con el mando en las manos
  if (spot.kind === "juego") return { row: 15, col: col(260), flip: false, lift: 1 };
  const flip = spot.face === "right";
  if (spot.kind === "charla") return { row: alone ? 10 : 13, col: col(alone ? 520 : 380), flip, lift: 0 };
  return { row: 12, col: col(640), flip, lift: spot.kind === "barra" ? 5 : spot.kind === "sillon" ? -1 : 0 };
}

/** El globito de quien habla en la cocina: tres puntitos que van apareciendo. */
function chatDots(ctx: Ctx, x: number, y: number, t: number) {
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
  ctx.strokeStyle = "rgba(90, 110, 150, 0.55)";
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.roundRect(x - 7, y - 5, 14, 8, 3.5);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 2, y + 3);
  ctx.lineTo(x - 4, y + 6);
  ctx.lineTo(x + 1, y + 3);
  ctx.fill();
  const n = 1 + (Math.floor(t / 300) % 3);
  ctx.fillStyle = "#4a5a78";
  for (let i = 0; i < n; i++) ctx.fillRect(x - 4 + i * 3.2, y - 1.6, 1.6, 1.6);
  ctx.restore();
}

/** El piso de la cocina: tablas de madera clara, con su borde donde empieza. */
// ── El entrepiso de la sala de reuniones ───────────────────────────────────────────────────────────────────────────────
// Una losa elevada `MEZZ_H` píxeles sobre cuatro columnas, con baranda de vidrio, a la que se sube por una escalera de
// frente. Se dibuja con código, en la planta (`isoG`) y subiendo a mano: la sombra en el piso, lo que queda debajo, la
// losa con la escalera y la baranda del fondo (antes de quien está arriba) y la baranda de adelante (después).

const fillQuad = (ctx: Ctx, pts: Pt[], color: string) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
};
/** Un punto de la planta, subido `z` píxeles. */
const lifted = (x: number, y: number, z: number): Pt => ({ x: isoG(x, y).x, y: isoG(x, y).y - z });

function drawMezzShadow(ctx: Ctx, world: OfficeWorld) {
  const { deck: d, stairs: s } = meetingRoomOf(world);
  fillQuad(ctx, [isoG(d.x, d.y), isoG(d.x + d.w, d.y), isoG(d.x + d.w, d.y + d.h), isoG(d.x, d.y + d.h)], "rgba(40, 60, 100, 0.13)");
  fillQuad(ctx, [isoG(s.x, s.y), isoG(s.x + s.w, s.y), isoG(s.x + s.w, s.y + s.h), isoG(s.x, s.y + s.h)], "rgba(40, 60, 100, 0.1)");
}

/** Lo de la planta que queda bajo el entrepiso: las columnas y un rincón de archivo con plantas (de adorno: ahí no se camina). */
function mezzUnder(world: OfficeWorld): { depth: number; draw: (ctx: Ctx, light: LightArt) => void }[] {
  const { deck: d } = meetingRoomOf(world);
  const column = (x: number, y: number) => ({
    depth: x + y,
    draw: (ctx: Ctx) => {
      const p = isoG(x, y);
      ctx.fillStyle = "#b9c3d3";
      ctx.fillRect(p.x - 1.6, p.y - MEZZ_H + 4, 3.2, MEZZ_H - 4);
      ctx.fillStyle = "#96a2b6";
      ctx.fillRect(p.x + 0.4, p.y - MEZZ_H + 4, 1.2, MEZZ_H - 4);
      ctx.fillStyle = "#8894a9";
      ctx.fillRect(p.x - 2.6, p.y - 1.5, 5.2, 1.5);
    },
  });
  const piece = (name: string, x: number, y: number) => ({
    depth: x + y,
    draw: (ctx: Ctx, light: LightArt) => {
      const p = isoG(x, y);
      softShadow(ctx, p.x, p.y + 2, 12, 6, 0.1);
      lightPiece(ctx, light, name, p.x, p.y);
    },
  });
  return [
    column(d.x + d.w - 0.25, d.y + 0.25),
    column(d.x + 1.9, d.y + d.h - 0.25),
    column(d.x + d.w - 0.25, d.y + d.h - 0.25),
    piece("archivero", d.x + d.w - 2.3, d.y + d.h - 1.0),
    piece("planta", d.x + 2.7, d.y + d.h - 0.8),
    piece("planta", d.x + d.w - 0.7, d.y + d.h - 2.6),
  ];
}

/** La losa (su cara de arriba y sus dos cantos), la escalera y la baranda del fondo y del costado izquierdo. */
function drawMezzDeck(ctx: Ctx, world: OfficeWorld) {
  const { deck: d, stairs: s } = meetingRoomOf(world);
  const H = MEZZ_H;
  const T = 5;
  const [x0, y0, x1, y1] = [d.x, d.y, d.x + d.w, d.y + d.h];
  // Los cantos: el de adelante (hacia la cocina) y el del costado derecho
  fillQuad(ctx, [lifted(x0, y1, H), lifted(x1, y1, H), lifted(x1, y1, H - T), lifted(x0, y1, H - T)], "#c2ccdb");
  fillQuad(ctx, [lifted(x1, y0, H), lifted(x1, y1, H), lifted(x1, y1, H - T), lifted(x1, y0, H - T)], "#aeb9cb");
  // La cara de arriba: el piso claro, con su filo
  fillQuad(ctx, [lifted(x0, y0, H), lifted(x1, y0, H), lifted(x1, y1, H), lifted(x0, y1, H)], "#f3f6fa");
  ctx.strokeStyle = "rgba(120, 140, 172, 0.45)";
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // La baranda de vidrio del fondo y del costado izquierdo (quedan detrás de quien está arriba)
  mezzRail(ctx, x0, y0, x1, y0, H);
  mezzRail(ctx, x0, y0, x0, y1, H);
  // La escalera: de arriba (pegada a la losa) hacia abajo; cada escalón, su huella y su contrahuella
  const n = 8;
  const run = s.h / n;
  for (let i = 0; i < n; i++) {
    const ya = s.y + i * run;
    const z = H - (i + 1) * (H / n) + H / n;
    const zb = z - H / n;
    fillQuad(ctx, [lifted(s.x, ya, z), lifted(s.x + s.w, ya, z), lifted(s.x + s.w, ya + run, z), lifted(s.x, ya + run, z)], i % 2 ? "#e7ecf4" : "#f1f4f9");
    fillQuad(ctx, [lifted(s.x, ya + run, z), lifted(s.x + s.w, ya + run, z), lifted(s.x + s.w, ya + run, zb), lifted(s.x, ya + run, zb)], "#c5cfde");
    // (el costado derecho de la escalera, hasta el piso)
    fillQuad(ctx, [lifted(s.x + s.w, ya, z), lifted(s.x + s.w, ya + run, z), lifted(s.x + s.w, ya + run, 0), lifted(s.x + s.w, ya, 0)], "#b3bed0");
  }
}

/** Un tramo de baranda de vidrio sobre la losa, de un punto a otro: el vidrio, el pasamanos y sus parantes. */
function mezzRail(ctx: Ctx, xa: number, ya: number, xb: number, yb: number, z: number) {
  const R = 12;
  fillQuad(ctx, [lifted(xa, ya, z), lifted(xb, yb, z), lifted(xb, yb, z + R), lifted(xa, ya, z + R)], "rgba(170, 206, 244, 0.28)");
  ctx.strokeStyle = "#8894a9";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lifted(xa, ya, z + R).x, lifted(xa, ya, z + R).y);
  ctx.lineTo(lifted(xb, yb, z + R).x, lifted(xb, yb, z + R).y);
  ctx.stroke();
  const len = Math.hypot(xb - xa, yb - ya);
  const posts = Math.max(1, Math.round(len / 1.5));
  ctx.lineWidth = 0.8;
  for (let i = 0; i <= posts; i++) {
    const x = xa + ((xb - xa) * i) / posts;
    const y = ya + ((yb - ya) * i) / posts;
    ctx.beginPath();
    ctx.moveTo(lifted(x, y, z).x, lifted(x, y, z).y);
    ctx.lineTo(lifted(x, y, z + R).x, lifted(x, y, z + R).y);
    ctx.stroke();
  }
}

/** La baranda de adelante y la del costado derecho (por delante de quien está arriba), y el pasamanos de la escalera. */
function drawMezzFront(ctx: Ctx, world: OfficeWorld) {
  const { deck: d, stairs: s } = meetingRoomOf(world);
  const [x1, y1] = [d.x + d.w, d.y + d.h];
  mezzRail(ctx, x1, d.y, x1, y1, MEZZ_H);
  // (adelante, desde donde termina la escalera)
  mezzRail(ctx, s.x + s.w, y1, x1, y1, MEZZ_H);
  // El pasamanos de la escalera, del lado derecho: baja con ella
  ctx.strokeStyle = "#8894a9";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lifted(s.x + s.w, s.y, MEZZ_H + 12).x, lifted(s.x + s.w, s.y, MEZZ_H + 12).y);
  ctx.lineTo(lifted(s.x + s.w, s.y + s.h, 12).x, lifted(s.x + s.w, s.y + s.h, 12).y);
  ctx.stroke();
  ctx.lineWidth = 0.8;
  for (const k of [0, 0.5, 1]) {
    const y = s.y + s.h * k;
    const z = MEZZ_H * (1 - k);
    ctx.beginPath();
    ctx.moveTo(lifted(s.x + s.w, y, z).x, lifted(s.x + s.w, y, z).y);
    ctx.lineTo(lifted(s.x + s.w, y, z + 12).x, lifted(s.x + s.w, y, z + 12).y);
    ctx.stroke();
  }
}

/** La alfombra de la sala de reuniones: un paño azulado con su borde, que marca el lugar sobre el piso de la oficina. */
function drawMeetingFloor(ctx: Ctx, world: OfficeWorld) {
  const b = meetingRoomOf(world).box;
  const quad = (m: number) => [iso(b.x + m, b.y + m), iso(b.x + b.w - m, b.y + m), iso(b.x + b.w - m, b.y + b.h - m), iso(b.x + m, b.y + b.h - m)];
  const fill = (pts: Pt[], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  };
  fill(quad(0), "#b9cdf0");
  fill(quad(0.12), "#d6e2f7");
  fill(quad(0.3), "#c9d9f4");
}

/**
 * La videollamada con otra oficina, en la pantalla de la sala de reuniones (`world.visit`): suena, se ve al Vos de la
 * otra oficina como por su cámara (vestido como lo vistieron allá, con el saco del color de su oficina), con su nombre y
 * «en vivo», y al cortar la pantalla se apaga. `o`: el pie de la pantalla en la pantalla del juego.
 */
function drawCallScreen(ctx: Ctx, light: LightArt, world: OfficeWorld, o: Pt, t: number) {
  const v = world.visit;
  if (!v) return;
  // Un punto de la pantalla (de su arte, `pizarra_sala` en oficina_clara.py: mira hacia +X; la hoja va de −0,72 a 0,72
  // de ancho y, debajo del encabezado, de 0,79 a 1,76 de alto)
  const at = (dy: number, z: number) => ({ x: o.x + (0.06 - dy) * 16, y: o.y + (0.06 + dy) * 8 - z * 19.6 });
  const [tl, tr, bl] = [at(0.72, 1.76), at(-0.72, 1.76), at(0.72, 0.79)];
  const [W, H] = [148, 98];
  ctx.save();
  ctx.transform((tr.x - tl.x) / W, (tr.y - tl.y) / W, (bl.x - tl.x) / H, (bl.y - tl.y) / H, tl.x, tl.y);
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  const suit = v.hue === null ? "47, 111, 237" : hueRgb(v.hue);
  if (v.stage === "ringing") {
    // Llamando: la pantalla oscura con el aviso y unos anillos que laten
    ctx.fillStyle = "#0f1b33";
    ctx.fillRect(0, 0, W, H);
    const k = (t / 900) % 1;
    for (const d of [0, 0.5]) {
      const r = 10 + ((k + d) % 1) * 22;
      ctx.strokeStyle = `rgba(${suit}, ${0.8 * (1 - ((k + d) % 1))})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2 - 8, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = `rgb(${suit})`;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 - 8, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(v.dir === "in" ? L`${v.from} llama` : L`Llamando a ${v.from}…`, W / 2, H - 14);
  } else if (v.stage === "leaving" && world.t - v.since > 1400) {
    // Cortaron: la pantalla se apaga
    ctx.fillStyle = "#0b1222";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.font = "500 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(L`Llamada terminada`, W / 2, H / 2 + 3);
  } else {
    // En la llamada: el fondo de su oficina (una pared clara con el color de su oficina) y su Vos, de la cintura para arriba
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#e9eef7");
    bg.addColorStop(1, `rgba(${suit}, 0.35)`);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fillRect(10, 8, 34, 22);
    ctx.fillRect(W - 44, 8, 34, 22);
    const look = v.look ? vosLook(v.hue, { [VOS_KEY]: v.look }) : { ...vosLook(v.hue, null), hairColor: "#6b4226", skin: "#d9a37c" };
    // (respira apenas, y al hablar se mueve un poco)
    const talking = Boolean(v.say && v.say.until > world.t);
    const bob = Math.sin(t / (talking ? 160 : 900)) * (talking ? 1.2 : 0.6);
    ctx.save();
    ctx.translate(W / 2 - 34, 10 + bob);
    portrait(ctx, light, look, 68, 190);
    ctx.restore();
    // Abajo, su nombre en una franja; arriba, «en vivo»
    ctx.fillStyle = "rgba(10, 16, 32, 0.72)";
    ctx.fillRect(0, H - 18, W, 18);
    ctx.fillStyle = `rgb(${suit})`;
    ctx.fillRect(0, H - 18, 4, 18);
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(v.from, 9, H - 6);
    ctx.fillStyle = "rgba(10, 16, 32, 0.6)";
    ctx.fillRect(6, 6, 44, 13);
    ctx.fillStyle = Math.floor(t / 600) % 2 ? "#ff4d4d" : "#c62828";
    ctx.beginPath();
    ctx.arc(13, 12.5, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 8px system-ui, sans-serif";
    ctx.fillText(L`EN VIVO`, 19, 15.5);
    // Tu cámara, chiquita en una esquina (como en una reunión): tu Vos
    const mine = vosLook(null);
    ctx.fillStyle = "#cdd7e8";
    ctx.fillRect(W - 34, H - 46, 30, 26);
    ctx.save();
    ctx.translate(W - 34, H - 44);
    ctx.beginPath();
    ctx.rect(0, -2, 30, 26);
    ctx.clip();
    portrait(ctx, light, mine, 30, 84);
    ctx.restore();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 1;
    ctx.strokeRect(W - 34, H - 46, 30, 26);
  }
  ctx.restore();
}

function drawKitchenFloor(ctx: Ctx, gx: number, y0: number, gy: number) {
  const a = iso(0, y0);
  const b = iso(gx, y0);
  const c = iso(gx, gy);
  const d = iso(0, gy);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fillStyle = "#ead9bf";
  ctx.fill();
  ctx.clip();
  // Las tablas, a lo largo
  ctx.lineWidth = 0.5;
  ctx.strokeStyle = "rgba(150, 118, 80, 0.28)";
  for (let y = y0 + 0.5; y < gy; y += 0.5) {
    const p = iso(0, y);
    const q = iso(gx, y);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(150, 118, 80, 0.16)";
  for (let y = y0, r = 0; y < gy; y += 0.5, r++)
    for (let x = (r % 3) * 1.1; x < gx; x += 3.3) {
      const p = iso(x, y);
      const q = iso(x, y + 0.5);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
  ctx.restore();
  // El umbral
  ctx.strokeStyle = "#c7b08e";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/**
 * El juego de la tele del rincón de juegos: un juego de plataformas **propio** (un personaje que corre y salta
 * obstáculos, junta monedas y pasa por bloques, con sus nubes y sus cerros). Se dibuja en un cuadro de 1 × 1 (la
 * pantalla ya está inclinada como la tele); `t` lo anima. Con la tele apagada, el vidrio oscuro y su lucecita.
 */
function drawTvGame(ctx: Ctx, t: number, on: boolean) {
  if (!on) {
    ctx.fillStyle = "#101826";
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = "#3b4a66";
    ctx.fillRect(0.94, 0.9, 0.025, 0.05);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 1, 1);
  ctx.clip();
  // El cielo
  ctx.fillStyle = "#7cc8ff";
  ctx.fillRect(0, 0, 1, 1);
  const scroll = t / 4200;
  const wrap = (x: number) => ((x % 1) + 1) % 1;
  // Nubes y cerros, que pasan más despacio
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 3; i++) {
    const x = wrap(i * 0.37 - scroll * 0.3) * 1.3 - 0.15;
    const y = 0.12 + (i % 2) * 0.1;
    ctx.fillRect(x, y, 0.14, 0.05);
    ctx.fillRect(x + 0.03, y - 0.035, 0.08, 0.05);
  }
  ctx.fillStyle = "#58b368";
  for (let i = 0; i < 2; i++) {
    const x = wrap(i * 0.55 - scroll * 0.5) * 1.4 - 0.2;
    ctx.beginPath();
    ctx.moveTo(x, 0.78);
    ctx.lineTo(x + 0.16, 0.5);
    ctx.lineTo(x + 0.32, 0.78);
    ctx.fill();
  }
  // El piso: pasto y tierra, con sus bloques
  ctx.fillStyle = "#4caf50";
  ctx.fillRect(0, 0.78, 1, 0.05);
  ctx.fillStyle = "#b5733c";
  ctx.fillRect(0, 0.83, 1, 0.17);
  ctx.fillStyle = "#94592a";
  for (let i = 0; i < 9; i++) ctx.fillRect(wrap(i / 8 - scroll) * 1.125 - 0.06, 0.83, 0.008, 0.17);
  // Lo que viene: un obstáculo, una plataforma de bloques y monedas (se repite cada vuelta)
  const lap = wrap(scroll);
  const ox = 1.1 - lap * 1.4;
  ctx.fillStyle = "#2e7d32";
  ctx.fillRect(ox, 0.62, 0.07, 0.16);
  ctx.fillRect(ox - 0.012, 0.6, 0.094, 0.045);
  const bx = wrap(0.55 - scroll) * 1.4 - 0.2;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 1 ? "#ffd54a" : "#d9843b";
    ctx.fillRect(bx + i * 0.075, 0.36, 0.07, 0.09);
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.fillRect(bx + i * 0.075, 0.43, 0.07, 0.02);
  }
  ctx.fillStyle = "#ffd54a";
  for (let i = 0; i < 3; i++) {
    const cx = wrap(0.2 + i * 0.09 - scroll) * 1.4 - 0.2;
    const spin = Math.abs(Math.sin(t / 180 + i));
    ctx.fillRect(cx + 0.02 * (1 - spin), 0.58, 0.04 * spin + 0.008, 0.07);
  }
  // El personaje: un bichito naranja con antena que corre en su lugar y salta cuando llega el obstáculo
  const near = Math.abs(ox - 0.2);
  const jump = near < 0.2 ? Math.sin(((0.2 - near) / 0.2) * (Math.PI / 2)) : 0;
  const py = 0.78 - 0.13 - jump * 0.24;
  const step = Math.floor(t / 110) % 2;
  ctx.fillStyle = "#ff7a3d";
  ctx.fillRect(0.16, py, 0.09, 0.1);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0.215, py + 0.02, 0.025, 0.03);
  ctx.fillStyle = "#1c2233";
  ctx.fillRect(0.228, py + 0.03, 0.012, 0.02);
  ctx.fillRect(0.2, py - 0.035, 0.01, 0.035);
  ctx.fillStyle = "#ffd54a";
  ctx.fillRect(0.193, py - 0.055, 0.025, 0.025);
  ctx.fillStyle = "#7a3a1a";
  if (jump > 0.05) ctx.fillRect(0.165, py + 0.1, 0.08, 0.025);
  else {
    ctx.fillRect(0.165 + step * 0.02, py + 0.1, 0.03, 0.03);
    ctx.fillRect(0.21 - step * 0.02, py + 0.1, 0.03, 0.03);
  }
  // El marcador: las monedas juntadas y las vidas
  ctx.fillStyle = "#ffd54a";
  ctx.fillRect(0.04, 0.05, 0.03, 0.05);
  ctx.fillStyle = "#ffffff";
  const score = Math.floor(t / 1400) % 100;
  for (let i = 0; i < 2; i++) ctx.fillRect(0.085 + i * 0.035, 0.05, 0.025, (((score >> i) & 1) ? 0.05 : 0.03));
  ctx.fillStyle = "#ff5a5a";
  for (let i = 0; i < 3; i++) ctx.fillRect(0.86 + i * 0.04, 0.05, 0.028, 0.045);
  ctx.restore();
}

const KITCHEN_PIECE: Record<KitchenItem["kind"], string> = { gaseosas: "maquina-gaseosas", snacks: "maquina-snacks", tv: "tv-juegos", "sillon-juegos": "sillon-juegos", heladera: "heladera", mesada: "mesada", dispenser: "dispenser", desayunador: "desayunador", banqueta: "banqueta", mesa: "mesa-cocina", silla: "silla-cocina", sillon: "sillon-cocina", mesita: "mesita", planta: "planta" };

/** Un mueble de la cocina (o, de los largos, uno de sus tramos). `using`: quién lo usa ahora y desde cuándo (abre la heladera, enciende la cafetera o el microondas). */
function drawKitchenItem(ctx: Ctx, light: LightArt, it: KitchenItem, t: number, using: Partial<Record<KitchenSpot["kind"], number>>, clip?: [number, number]) {
  const o = iso(it.x, it.y);
  const open = it.kind === "heladera" && using.heladera !== undefined;
  if (!clip && it.kind !== "banqueta" && it.kind !== "silla") softShadow(ctx, o.x, o.y + 2, Math.max(8, it.box.w * 9), Math.max(4, it.box.h * 5), 0.09);
  lightPiece(ctx, light, open ? "heladera-abierta" : KITCHEN_PIECE[it.kind], o.x, o.y, Boolean(it.flip), clip);
  if (it.kind === "gaseosas" || it.kind === "snacks") {
    // La máquina, mientras alguien compra: la boca se enciende y, al final, cae lo que eligió
    const since = it.kind === "gaseosas" ? using.gaseosa : using.snack;
    if (since !== undefined) {
      const k = Math.min(1, (t - since) / 3400);
      const mouth = { x: o.x + (0.37 + 0.1) * 16, y: o.y + (0.37 - 0.1) * 8 - 0.36 * 19.6 };
      ctx.save();
      ctx.fillStyle = `rgba(255, 236, 170, ${0.35 + 0.35 * Math.abs(Math.sin(t / 140))})`;
      ctx.beginPath();
      ctx.ellipse(mouth.x, mouth.y, 4.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      if (k > 0.6) {
        // Lo que cae: una lata o un paquete
        const fall = Math.min(1, (k - 0.6) / 0.25);
        ctx.fillStyle = it.kind === "gaseosas" ? "#e0383a" : "#f2b233";
        ctx.fillRect(mouth.x - 1.2, mouth.y - 9 + fall * 8, 2.4, it.kind === "gaseosas" ? 3.2 : 2.6);
      }
      ctx.restore();
    }
    return;
  }
  if (it.kind === "tv") {
    // La tele: con alguien jugando, el juego; si no, apagada
    const q = light.atlas.piezas["tv-juegos"]?.pantallas?.[0];
    if (q) {
      const [p0, p1, , p3] = q;
      ctx.save();
      ctx.transform(p1[0] - p0[0], p1[1] - p0[1], p3[0] - p0[0], p3[1] - p0[1], o.x + p0[0], o.y + p0[1]);
      drawTvGame(ctx, t, using.juego !== undefined);
      ctx.restore();
    }
    return;
  }
  if (it.kind !== "mesada") return;
  // Un punto de la mesada (a `dy` baldosas del centro, a `z` de alto, sobre su frente) en la pantalla
  const at = (dx: number, dy: number, z: number) => ({ x: o.x + (dx - dy) * 16, y: o.y + (dx + dy) * 8 - z * 19.6 });
  if (using.cafe !== undefined) {
    // La cafetera trabajando: su luz y el vapor
    const m = at(0.1, -1.05, 1.36);
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 2; i++) {
      const k = (t / 1300 + i * 0.5) % 1;
      ctx.globalAlpha = 0.9 * (1 - k);
      ctx.beginPath();
      ctx.moveTo(m.x - 1 + i * 3, m.y - k * 9);
      ctx.quadraticCurveTo(m.x + 2 + i * 3, m.y - 3 - k * 9, m.x - 1 + i * 3, m.y - 6 - k * 9);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (using.micro !== undefined) {
    // El microondas andando: la luz adentro, que late
    const m = at(0.2, 1.12, 1.07);
    ctx.save();
    ctx.fillStyle = `rgba(255, 196, 86, ${0.55 + 0.3 * Math.sin(t / 160)})`;
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, 2.6, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ── Proyección y cámara ──────────────────────────────────────────────────────────────────────────────────────────

/** Una baldosa del piso a píxeles de arte (la esquina de arriba de la baldosa `x, y`). */
/**
 * Dónde cae un punto del piso en el dibujo. Tiene en cuenta la **altura** del piso ahí (el entrepiso de la sala de
 * reuniones y su escalera: `elevationAt`), así todo lo que se ubica por su baldosa —una persona, una silla, un globo,
 * un toque— sube solo al subir al entrepiso. `isoG`: lo mismo, pero siempre a la altura de la planta.
 */
let ELEV: ((x: number, y: number) => number) | null = null;
export const iso = (x: number, y: number): Pt => ({ x: (x - y) * 16, y: (x + y) * 8 - (ELEV ? ELEV(x, y) : 0) });
const isoG = (x: number, y: number): Pt => ({ x: (x - y) * 16, y: (x + y) * 8 });

/** Escala y corrimiento del lienzo. */
export type View = { s: number; ox: number; oy: number };

/**
 * La cámara encaja lo que hay en la sala (las paredes de punta a punta, los puestos con sus nombres, las bases de
 * carga y los muebles) a todo el ancho del lienzo, pegado arriba. La punta de adelante del piso, que es solo piso,
 * puede quedar afuera: así la oficina llena el lienzo en vez de dejar franjas vacías. No mira a los agentes (se mueven y
 * la cámara saltaría).
 */
export function viewOf(world: OfficeWorld, cw: number, ch: number): View {
  const { minX, maxX, minY, maxY } = roomBounds(world);
  const s = Math.min(cw / (maxX - minX), ch / (maxY - minY));
  return { s, ox: (cw - (maxX - minX) * s) / 2 - minX * s, oy: -minY * s };
}

/**
 * Lo que se ve: con la cámara de los equipos grandes (`camera.ts`), lo que ella mira; si no (equipo chico, la
 * ventanita, el celular), la sala entera (`viewOf`). Lo usan el dibujo, los toques y las terminales.
 */
export function viewFor(world: OfficeWorld, cw: number, ch: number): View {
  const cam = camOf(world);
  return cam?.on ? camView(cam, cw, ch) : viewOf(world, cw, ch);
}

/** El rectángulo (en píxeles de arte) de lo que hay en la sala: las paredes, los puestos, las bases y los muebles. */
export function roomBounds(world: OfficeWorld) {
  const { gx, gy, chargers, furniture } = world.room;
  const minX = -gy * 16 - 2;
  const maxX = gx * 16 + 2;
  // Arriba, lugar para el cartel de tu puerta (los globitos se acomodan solos dentro del lienzo)
  const minY = -WALL_H - 14;
  const lowest = [
    iso(0, gy).y,
    iso(gx, 0).y,
    ...world.desks.map((d) => iso(d.seat.x, d.seat.y).y + 20),
    ...chargers.slice(0, Math.max(1, world.actors.length)).map((c) => iso(c.x, c.y).y + 12),
    ...furniture.map((f) => iso(f.box.x + f.box.w, f.box.y + f.box.h).y + 4),
    // La base de la aspiradora, en el rincón de adelante: que entre entera
    iso(dockOf(world).x, dockOf(world).y).y + 10,
    // Con la cocina (la oficina clara), hasta la punta de adelante del piso: ahí hay cosas para ver
    ...(world.kitchen ? [iso(gx, gy).y + 8] : []),
  ];
  return { minX, maxX, minY, maxY: Math.max(...lowest) };
}

/**
 * Dónde están los monitores del puesto de un agente en un lienzo de `cw × ch` (en las mismas unidades: píxeles de
 * pantalla si se le pasa el tamaño en pantalla, porque la cámara es proporcional): de ahí sale el haz de su consola,
 * que queda unida al puesto y no al agente (que camina). `null` si el agente no está en la oficina.
 */
export function deskScreen(world: OfficeWorld, key: string, cw: number, ch: number): Pt | null {
  const a = world.actors.find((x) => x.key === key && !x.away);
  const d = a ? world.desks[a.desk] : null;
  if (!d) return null;
  const view = viewFor(world, cw, ch);
  // El centro de las 2 × 2 baldosas del puesto, a la altura de los monitores
  const p = iso(d.x + 1, d.y + 1.15);
  return { x: view.ox + p.x * view.s, y: view.oy + (p.y - 20) * view.s };
}

/** Dónde está la cabeza de un agente en un lienzo de `cw × ch`: para lo que se dibuja encima con HTML, como su consola mientras camina. */
export function actorScreen(world: OfficeWorld, key: string, cw: number, ch: number): Pt | null {
  const a = world.actors.find((x) => x.key === key && !x.away);
  if (!a) return null;
  const view = viewFor(world, cw, ch);
  const p = iso(a.x, a.y);
  return { x: view.ox + p.x * view.s, y: view.oy + (p.y - 44) * view.s };
}

// ── Paredes ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Cómo va cada cosa de la pared: su tamaño (en píxeles de arte) y a qué altura del piso. Con `fixed`, `h` es el alto en
 * píxeles sea cual sea su largo (las tiras largas, como el cartel de noticias); si no, crece con el largo.
 */
const WALL_ART: Record<WallItem["kind"], { w: number; h: number; elev: number; fixed?: boolean }> = {
  board: { w: 192, h: 80, elev: 8 },
  door: { w: 48, h: 80, elev: 0 },
  window: { w: 96, h: 56, elev: 18 },
  screen: { w: 64, h: 48, elev: 24 },
  zoneboard: { w: 64, h: 44, elev: 22 },
  progress: { w: 1, h: 38, elev: 14, fixed: true },
  ticker: { w: 1, h: 11, elev: 58, fixed: true },
};

/** Dónde queda algo de la pared: su borde de abajo a la izquierda (`bx, by`), su tamaño y la inclinación de la pared. */
function wallBox(it: Pick<WallItem, "wall" | "from" | "len">, h: number, elev: number) {
  const w = it.len * 16;
  const b = it.wall === "R" ? iso(it.from, 0) : iso(0, it.from + it.len);
  return { bx: b.x, by: b.y - elev, w, h, dir: it.wall === "R" ? 0.5 : -0.5 };
}

const itemBox = (it: WallItem) => {
  const spec = WALL_ART[it.kind];
  const w = it.len * 16;
  return wallBox(it, spec.fixed ? spec.h : (spec.h * w) / spec.w, spec.elev);
};

/** Dibuja de frente (en `0..w × 0..h`) sobre la pared: el lienzo se inclina como ella. */
function onWall(ctx: Ctx, box: ReturnType<typeof wallBox>, draw: (w: number, h: number) => void) {
  ctx.save();
  ctx.transform(1, box.dir, 0, 1, box.bx, box.by - box.h);
  draw(box.w, box.h);
  ctx.restore();
}

// ── Estado del dibujo (solo para animar; no es parte del mundo) ─────────────────────────────────────────────────

/** Dónde está dibujada cada tarjeta del pizarrón (en fracciones del pizarrón), para que se deslicen al cambiar. */
const cards = new WeakMap<OfficeWorld, Map<string, { x: number; y: number }>>();

// ── El dibujo ────────────────────────────────────────────────────────────────────────────────────────────────────

export function drawOffice(
  ctx: Ctx,
  world: OfficeWorld,
  cw: number,
  ch: number,
  /** `bare`: solo la sala, sin lo que tiñe el lienzo entero (la luz de ambiente, el velo de pausa, el encendido): para pegarla en un piso del edificio. */
  /** `vos`: el Vos de la oficina que se dibuja (el color de su traje y su cartel); sin decirlo, el de esta PC (`setMyVos`). */
  opts: { selected?: string | null; compact?: boolean; art?: Art | null; stats?: OfficeStats | null; bare?: boolean; vos?: VosLook | null; /** En la oficina clara: cómo se vistió a cada rol. */ looks?: Record<string, Partial<Look> | null | undefined> | null } = {},
) {
  const t = world.t;
  const light = opts.art ?? null;
  LIGHT = light;
  // La altura del piso en cada baldosa (el entrepiso de la sala de reuniones y su escalera)
  ELEV = (x, y) => elevationAt(world, x, y);
  LOOKS = opts.looks ?? null;
  const vos = opts.vos === undefined ? myVos() : opts.vos;
  const view = viewFor(world, cw, ch);
  const { gx, gy } = world.room;
  // Con la cámara (equipos grandes), los puestos y los agentes que quedan fuera de cuadro no se dibujan
  const cam = camOf(world);
  const vis = cam?.on ? visibleRect(cam) : null;
  const seen = (x: number, y: number) => {
    if (!vis) return true;
    const p = iso(x, y);
    return p.x >= vis.minX && p.x <= vis.maxX && p.y >= vis.minY && p.y <= vis.maxY + 60;
  };

  // La oficina va sobre un fondo de día (pintado acá: así se ve igual en cualquier pantalla que la muestre)
  if (!opts.bare) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, ch);
    sky.addColorStop(0, "#edf2fa");
    sky.addColorStop(1, "#d6dfec");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }
  ctx.save();
  ctx.setTransform(view.s, 0, 0, view.s, view.ox, view.oy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  drawFloor(ctx, gx, gy);
  // Sin el arte (todavía carga, o no se pudo cargar): la sala vacía —el piso y las paredes—, sin muebles ni personas
  if (!light) {
    drawWalls(ctx, gx, gy);
    ctx.restore();
    return;
  }
  const kitchen = world.kitchen ?? null;
  if (kitchen) drawKitchenFloor(ctx, gx, kitchen.y0, gy);
  // La sombra del entrepiso sobre el piso de la planta
  drawMezzShadow(ctx, world);
  drawZones(ctx, world, t);
  drawWalls(ctx, gx, gy);
  for (const it of world.room.wall) drawWallItem(ctx, world, it, t, opts.compact, opts.stats ?? null);

  // Nadie se carga: descansan en la cocina (y si la sala no la tiene, cada uno en su alfombrita)
  if (!kitchen)
    world.room.chargers.forEach((c, i) => {
      if (i >= world.actors.length) return;
      const p = iso(c.x, c.y);
      ctx.fillStyle = "rgba(47, 111, 237, 0.10)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 1, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  // La onda en el piso del puesto que recibe una consulta o una devolución
  drawRipples(ctx, world);
  // La base de la aspiradora y los papelitos de las tareas cerradas: también van pegados al piso
  drawDock(ctx, world);
  drawScraps(ctx, world);

  // Puestos, muebles y personas, de atrás hacia adelante
  type Item = { depth: number; draw: () => void };
  const items: Item[] = [];
  // Lo que está en el entrepiso o en su escalera se dibuja después de todo lo de la planta (ver más abajo)
  const UP = 1000;
  const up = (x: number, y: number) => (ELEV && ELEV(x, y) > 0 ? UP : 0);
  // Con la sesión frenada, las pantallas de los puestos quedan en pausa (F18)
  const paused = ["stopped", "failed", "blocked"].includes(world.status);
  world.desks.forEach((d, i) => {
    if (!seen(d.x + 1, d.y + 1)) return;
    const owner = world.actors.find((a) => a.desk === i && !a.away) ?? world.actors.find((a) => a.desk === i) ?? null;
    // El escritorio va con lo de atrás; la silla, justo después de quien está sentado en ella
    items.push({ depth: d.x + d.y + 2.6, draw: () => drawLightDesk(ctx, light, d, owner, paused ? 1000 : t, false, world) });
    items.push({ depth: d.seat.x + d.seat.y + 0.02, draw: () => drawLightDesk(ctx, light, d, owner, t, true) });
    // La alarma de consumo gira sobre el puesto (F19)
    if (owner && owner.alarm > t) items.push({ depth: d.x + d.y + 2.05, draw: () => drawAlarm(ctx, d, t) });
  });
  for (const f of world.room.furniture) {
    const b = f.box;
    // (la sala de reuniones se dibuja aparte, más abajo: su mesa va por tramos y sus sillas, una por asiento)
    if (f.kind === "mesa-sala" || f.kind === "pizarra-sala" || f.kind === "borde") continue;
    if (f.kind === "mesa") {
      // El archivador (para el juego, «la mesa»): con un cajón abierto mientras alguien saca o guarda una carpeta; y
      // encima, el informe final cuando está (F18)
      const o = iso(b.x + b.w / 2, b.y + b.h / 2);
      const open = Boolean(world.cabinet && world.cabinet.until > t && light.atlas.piezas["archivador-abierto"]);
      items.push({ depth: b.x + b.y + b.h * 0.5 - 0.4, draw: () => (softShadow(ctx, o.x + 5, o.y + 5, 20, 9, 0.1), void lightPiece(ctx, light, open ? "archivador-abierto" : "archivador", o.x, o.y)) });
      items.push({ depth: b.x + b.y + b.h * 0.5 - 0.35, draw: () => drawTable(ctx, world, b, t) });
      continue;
    }
    items.push({ depth: b.x + b.y + (b.w + b.h) / 2, draw: () => drawFurniture(ctx, world, f.kind, b, t) });
  }
  // La biblioteca, de adorno: baja, contra la pared izquierda, debajo de las pantallas
  if (light.atlas.piezas.biblioteca) {
    const at = { x: 0.3, y: world.room.zones ? 3.4 : 8.2 };
    const o = iso(at.x, at.y);
    items.push({ depth: at.x + at.y - 0.6, draw: () => (softShadow(ctx, o.x + 4, o.y + 4, 16, 7, 0.09), void lightPiece(ctx, light, "biblioteca", o.x, o.y)) });
  }
  // La cocina: sus muebles (los largos, por tramos: quien pasa por delante o se sienta detrás queda bien)
  if (kitchen) {
    // Lo que alguien está usando ahora (recién llegó a ese lugar): abre la heladera, enciende la cafetera…
    const using: Partial<Record<KitchenSpot["kind"], number>> = {};
    // (Vos también: en su rato libre usa la cocina como cualquiera)
    const vosAt = bossLounge(world);
    if (vosAt?.seated) {
      const ms = KITCHEN_USE_MS[vosAt.spot.kind];
      if ((ms !== undefined && t - vosAt.since < ms) || vosAt.spot.kind === "juego") using[vosAt.spot.kind] = vosAt.since;
    }
    for (const a of world.actors) {
      const r = kitchenAt(world, a);
      const ms = r ? KITCHEN_USE_MS[r.spot.kind] : undefined;
      if (r && ms !== undefined && t - r.since < ms) using[r.spot.kind] = r.since;
      // (la tele está prendida mientras haya alguien sentado a jugar)
      if (r?.spot.kind === "juego") using.juego = r.since;
    }
    for (const it of kitchen.items) {
      if (it.kind === "desayunador") {
        for (let x = it.box.x; x < it.box.x + it.box.w; x += 1) {
          const p0 = iso(x - (x === it.box.x ? 0.4 : 0), it.y).x;
          const p1 = iso(x + 1 + (x + 1 >= it.box.x + it.box.w ? 0.4 : 0), it.y).x;
          items.push({ depth: x + 0.5 + it.box.y + it.box.h + 0.25, draw: () => drawKitchenItem(ctx, light, it, t, using, [p0, p1]) });
        }
        continue;
      }
      // Los asientos van justo antes de quien se sienta; lo de contra la pared, detrás de quien lo usa
      // (el sillón de juegos se ve de atrás: va después de los que están sentados en él)
      const depth = it.kind === "sillon-juegos" ? it.x + it.y + 0.9 : it.kind === "banqueta" || it.kind === "silla" ? it.x + it.y - 0.02 : it.kind === "sillon" ? it.x + it.y - 0.6 : it.kind === "mesada" || it.kind === "heladera" || it.kind === "dispenser" || it.kind === "gaseosas" || it.kind === "snacks" ? it.box.x + it.box.w / 2 + it.box.y : it.x + it.y;
      items.push({ depth, draw: () => drawKitchenItem(ctx, light, it, t, using) });
    }
  }
  // La sala de reuniones: la pantalla, la mesa (por tramos: los del fondo quedan detrás y los de adelante, delante) y
  // una silla por asiento (la del fondo va antes de quien se sienta; la de adelante, que se ve de espaldas, después)
  if (light.atlas.piezas["mesa-sala"]) {
    const room = meetingRoomOf(world);
    // El entrepiso: lo de la planta que queda debajo (columnas y su rincón de archivo) va con el resto de la planta;
    // la losa con su escalera y todo lo de arriba se dibuja después de la planta (`UP`), y la baranda de adelante, al final
    const { deck } = room;
    for (const it of mezzUnder(world)) items.push({ depth: it.depth, draw: () => it.draw(ctx, light) });
    items.push({ depth: UP + deck.x + deck.y - 1, draw: () => (drawMezzDeck(ctx, world), drawMeetingFloor(ctx, world)) });
    items.push({ depth: UP + deck.x + deck.w + deck.y + deck.h + 6, draw: () => drawMezzFront(ctx, world) });
    const bo = iso(room.board.x, room.board.y);
    items.push({
      depth: UP + room.board.x + room.board.y - 0.3,
      draw: () => {
        softShadow(ctx, bo.x, bo.y + 3, 16, 7, 0.1);
        lightPiece(ctx, light, "pizarra-sala", bo.x, bo.y);
        // (con una videollamada con otra oficina, la pantalla la muestra)
        if (world.visit) drawCallScreen(ctx, light, world, bo, t);
      },
    });
    const c = { x: room.table.x + room.table.w / 2, y: room.table.y + room.table.h / 2 };
    const o = iso(c.x, c.y);
    const cuts = [-1e4, iso(c.x - 0.6, c.y).x, iso(c.x + 0.6, c.y).x, 1e4];
    [-1.2, 0, 1.2].forEach((dx, i) =>
      items.push({
        depth: UP + c.x + dx + c.y,
        draw: () => {
          if (i === 1) softShadow(ctx, o.x, o.y + 4, 44, 20, 0.1);
          lightPiece(ctx, light, "mesa-sala", o.x, o.y, false, [cuts[i], cuts[i + 1]]);
        },
      }),
    );
    const colors = ["verde", "amarilla", "azul"];
    room.seats.forEach((s, i) => {
      const p = iso(s.x, s.y);
      const name = `silla-sala-${colors[i % 3]}${s.side === "near" ? "-atras" : ""}`;
      items.push({ depth: UP + s.x + s.y + (s.side === "near" ? 0.03 : -0.03), draw: () => (softShadow(ctx, p.x, p.y + 1, 9, 4.5, 0.1), void lightPiece(ctx, light, name, p.x, p.y)) });
    });
  }
  // Vos: cuando hace algo (entra, deja la orden, responde, festeja) o cuando el equipo te necesita (F1, F10, F16…)
  if (bossVisible(world)) {
    const v = { x: world.boss.x, y: world.boss.y };
    items.push({ depth: up(v.x, v.y) + v.x + v.y, draw: () => drawBoss(ctx, world, v, t, vos?.hue ?? null) });
  }
  for (const a of world.actors) {
    if (!seen(a.x, a.y)) continue;
    const d = world.desks[a.desk];
    const seated = !a.path.length && a.x === d.seat.x && a.y === d.seat.y;
    items.push({ depth: up(a.x, a.y) + a.x + a.y + 0.01, draw: () => drawAgent(ctx, world, a, t, seated, opts.selected === a.key) });
  }
  const cleaner = cleanerOf(world);
  items.push({ depth: cleaner.x + cleaner.y, draw: () => drawCleaner(ctx, world, t) });
  // El ascensor, en dos capas: la cabina detrás de quien viaja y, por delante, las hojas de la puerta, el marco y su
  // indicador. Solo con alguien adentro: quien está parado frente a la puerta va por delante de ella
  const portal = portalOf(world);
  items.push({ depth: portal.x + portal.y - 0.05, draw: () => drawLiftCabin(ctx, world, t) });
  const inside = world.actors.some((a) => !a.away && a.beam != null && t - a.beam < BEAM_MS && liftTrip((t - a.beam) / BEAM_MS).inside > 0.7);
  items.push({ depth: portal.x + portal.y + (inside ? 0.05 : -0.04), draw: () => drawLiftDoor(ctx, world, t) });
  items.sort((a, b) => a.depth - b.depth);
  for (const it of items) it.draw();

  drawDrone(ctx, world, t);
  drawFlight(ctx, world, t);
  drawTubes(ctx, world, t);
  drawLinks(ctx, world, t);
  drawSucked(ctx, world);
  drawSparks(ctx, world, t);
  for (const p of world.fx) {
    const q = iso(p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillRect(q.x, q.y - p.z * 16, 2, 2);
  }
  ctx.restore();

  if (!opts.bare) drawAmbient(ctx, world, cw, ch, t);
  if (paused && !opts.bare) {
    ctx.fillStyle = "rgba(5, 8, 14, 0.35)";
    ctx.fillRect(0, 0, cw, ch);
  }
  drawLabels(ctx, world, view, cw, ch, t, opts.compact, opts.bare ? null : vos);
  if (opts.bare) return;
  // Las luces se encienden de atrás hacia adelante (al abrir y al retomar, F0)
  const k = (t - world.entrance) / ENTRANCE_MS;
  if (k >= 0 && k < 1) {
    const g = ctx.createLinearGradient(0, 0, 0, ch);
    const edge = Math.max(0.001, Math.min(0.999, k * 1.3));
    g.addColorStop(0, `rgba(3, 6, 12, ${0.1 * (1 - k)})`);
    g.addColorStop(edge, `rgba(3, 6, 12, ${0.15 * (1 - k)})`);
    g.addColorStop(Math.min(1, edge + 0.001), `rgba(3, 6, 12, ${0.9 * (1 - k)})`);
    g.addColorStop(1, `rgba(3, 6, 12, ${0.9 * (1 - k)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
  }
}

/** Qué tan fuerte tiñe cada luz de ambiente (las que piden atención, más). */
const AMBIENT_ALPHA: Record<ReturnType<typeof ambientOf>["mood"], number> = { done: 0.2, fail: 0.22, stop: 0.08, you: 0.2, quota: 0.16, work: 0.12, calm: 0.07 };
/** La luz que se ve ahora en cada oficina: va hacia la que corresponde de a poco (un cambio de golpe encandila). */
const ambientNow = new WeakMap<OfficeWorld, { r: number; g: number; b: number; a: number; t: number }>();

/**
 * La luz de ambiente según cómo va la sesión (`ambientOf`): un resplandor de color desde los bordes y el techo, sobre
 * la escena. Las que piden atención laten despacio. Al cambiar, el color pasa de uno a otro en medio segundo.
 */
function drawAmbient(ctx: Ctx, world: OfficeWorld, cw: number, ch: number, t: number) {
  const want = ambientOf(world);
  const hex = parseInt(want.color.slice(1), 16);
  const target = { r: hex >> 16, g: (hex >> 8) & 255, b: hex & 255, a: AMBIENT_ALPHA[want.mood] };
  const now = ambientNow.get(world);
  let cur = target;
  if (now) {
    const k = 1 - Math.exp(-Math.max(0, t - now.t) / 450);
    cur = { r: now.r + (target.r - now.r) * k, g: now.g + (target.g - now.g) * k, b: now.b + (target.b - now.b) * k, a: now.a + (target.a - now.a) * k };
  }
  ambientNow.set(world, { ...cur, t });
  // (de día, la luz de ambiente es apenas un tinte en los bordes: no la suma de una luz en lo oscuro)
  const a = cur.a * (want.pulse ? 0.75 + 0.25 * Math.sin(t / 380) : 1) * 0.5;
  if (a <= 0.005) return;
  const rgb = `${Math.round(cur.r)}, ${Math.round(cur.g)}, ${Math.round(cur.b)}`;
  ctx.save();
  const r = Math.hypot(cw, ch) / 2;
  const edge = ctx.createRadialGradient(cw / 2, ch / 2, r * 0.45, cw / 2, ch / 2, r);
  edge.addColorStop(0, `rgba(${rgb}, 0)`);
  edge.addColorStop(1, `rgba(${rgb}, ${a})`);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, cw, ch);
  // La luz del techo
  const top = ctx.createLinearGradient(0, 0, 0, ch * 0.22);
  top.addColorStop(0, `rgba(${rgb}, ${a * 0.8})`);
  top.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, cw, ch * 0.22);
  ctx.restore();
}

/** Cuánto tarda en encenderse la oficina (F0). */
const ENTRANCE_MS = 1400;

/**
 * ¿Se ve Vos? Cuando está dentro de la oficina: entra por su puerta cuando hace algo o el equipo te necesita
 * (aprobación, consultas, chat) y sale por ella (`engine.ts`, `tickBoss`). Lo guardado antes de la puerta no tiene
 * `inside`: ahí, como antes.
 */
export function bossVisible(world: OfficeWorld): boolean {
  const b = world.boss;
  return b.inside ?? (b.busy || Boolean(world.gate) || world.questions > 0 || world.actors.some((a) => a.chatting));
}

/** El color de cada zona (equipos grandes): planificación violeta, el cierre verde, y los grupos que trabajan alternan. */
export function zoneColor(world: OfficeWorld, i: number): string {
  const z = world.room.zones?.[i];
  if (!z) return "#3ee6f0";
  if (z.kind === "plan") return "#b48cff";
  if (z.kind === "cierre") return "#5ef2a0";
  const work = world.room.zones!.slice(0, i).filter((x) => x.kind === "trabajo").length;
  return ["#3ee6f0", "#5fb3ff", "#f6c945", "#ff9f6b", "#e2577f", "#8aa04a"][work % 6];
}

/**
 * Las zonas de un equipo grande (`room.zones`), dibujadas con código:
 * - el área de los puestos, teñida de su color con su cuadrícula (una línea de cada dos más marcada) y lucecitas que
 *   titilan en los cruces;
 * - el pasillo de adelante (`yc` a `y1`), más oscuro, con el borde de su color;
 * - el borde de la zona, que late despacio.
 * El tablero de la zona va colgado en la pared izquierda, a la altura de su zona (`drawZoneWall`).
 */
function drawZones(ctx: Ctx, world: OfficeWorld, t: number) {
  const seg = (ax: number, ay: number, bx: number, by: number) => {
    const a = iso(ax, ay);
    const b = iso(bx, by);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  };
  world.room.zones?.forEach((z, i) => {
    const c = zoneColor(world, i);
    const x0 = Math.max(0.2, z.x0);
    const y0 = Math.max(0.2, z.y0);
    const w = z.x1 - x0;
    const h = z.y1 - y0;
    const yc = z.yc !== undefined && z.yc > y0 && z.yc < z.y1 ? z.yc : z.y1;
    const o = iso(x0, y0);
    ctx.save();
    ctx.strokeStyle = c;
    ctx.fillStyle = c;

    // El área de los puestos: tinte, cuadrícula y lucecitas en los cruces
    ctx.globalAlpha = 0.1;
    diamond(ctx, o.x, o.y, w, yc - y0, c);
    ctx.lineWidth = 0.6;
    for (const strong of [false, true]) {
      ctx.globalAlpha = strong ? 0.38 : 0.16;
      ctx.beginPath();
      for (let x = Math.ceil(x0); x < z.x1; x++) if ((x % 2 === 0) === strong) seg(x, y0, x, yc);
      for (let y = Math.ceil(y0); y < yc; y++) if ((y % 2 === 0) === strong) seg(x0, y, z.x1, y);
      ctx.stroke();
    }
    for (let x = Math.ceil(x0 / 2) * 2; x < z.x1; x += 2)
      for (let y = Math.ceil(y0 / 2) * 2; y < yc; y += 2) {
        ctx.globalAlpha = Math.max(0, Math.sin(t / 650 + x * 1.7 + y * 2.3)) * 0.9;
        const p = iso(x, y);
        ctx.fillRect(p.x - 0.75, p.y - 0.75, 1.5, 1.5);
      }

    // El pasillo de adelante: más oscuro, con su borde (sin líneas ni flechas en el piso: cargaban la vista)
    if (yc < z.y1) {
      const q = iso(x0, yc);
      ctx.globalAlpha = 1;
      diamond(ctx, q.x, q.y, w, z.y1 - yc, "rgba(2, 6, 14, 0.45)");
      ctx.globalAlpha = 0.06;
      diamond(ctx, q.x, q.y, w, z.y1 - yc, c);
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      ctx.beginPath();
      seg(x0, yc, z.x1, yc);
      ctx.stroke();
    }

    // El borde de la zona, que late despacio
    ctx.globalAlpha = 0.45 + 0.15 * Math.sin(t / 900 + i);
    ctx.lineWidth = 1;
    diamond(ctx, o.x, o.y, w, h, "rgba(0, 0, 0, 0)");
    ctx.stroke();
    ctx.restore();
  });
}

/** El piso: baldosas claras con la junta apenas marcada (una de cada cuatro, un poco más), y el borde con su espesor. */
function drawFloor(ctx: Ctx, gx: number, gy: number) {
  const back = iso(0, 0);
  const front = iso(gx, gy);
  const tone = ctx.createLinearGradient(back.x, back.y, front.x, front.y);
  tone.addColorStop(0, L_FLOOR.a);
  tone.addColorStop(1, L_FLOOR.b);
  const left = iso(0, gy);
  const right = iso(gx, 0);
  ctx.fillStyle = "#c9d3e2";
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(front.x, front.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(right.x, right.y + 5);
  ctx.lineTo(front.x, front.y + 5);
  ctx.lineTo(left.x, left.y + 5);
  ctx.closePath();
  ctx.fill();
  diamond(ctx, 0, 0, gx, gy, tone);
  ctx.save();
  ctx.clip();
  ctx.lineWidth = 0.5;
  const seam = (a: Pt, b: Pt, strong: boolean) => {
    ctx.strokeStyle = strong ? L_FLOOR.strong : L_FLOOR.line;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  for (let x = 1; x < gx; x++) seam(iso(x, 0), iso(x, gy), x % 4 === 0);
  for (let y = 1; y < gy; y++) seam(iso(0, y), iso(gx, y), y % 4 === 0);
  ctx.restore();
}

/** Las paredes: blancas, con su zócalo, el borde de arriba y de las puntas, y la línea donde tocan el piso. */
function drawWalls(ctx: Ctx, gx: number, gy: number) {
  const wall = (side: "L" | "R", len: number) => {
    for (let from = 0; from < len; from += 2) {
      const part = Math.min(2, len - from);
      const box = wallBox({ wall: side, from, len: part }, WALL_H, 0);
      onWall(ctx, box, (w, h) => {
        ctx.fillStyle = side === "R" ? L_WALL.right : L_WALL.left;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = L_WALL.base;
        ctx.fillRect(0, h - 4, w, 4);
      });
    }
  };
  wall("L", gy);
  wall("R", gx);
  const top = (p: Pt) => ({ x: p.x, y: p.y - WALL_H });
  const corner = iso(0, 0);
  const right = iso(gx, 0);
  const left = iso(0, gy);
  ctx.strokeStyle = L_WALL.cap;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(top(left).x, top(left).y);
  ctx.lineTo(top(corner).x, top(corner).y);
  ctx.lineTo(top(right).x, top(right).y);
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(top(left).x, top(left).y);
  ctx.moveTo(right.x, right.y);
  ctx.lineTo(top(right).x, top(right).y);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(corner.x, corner.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();
}

/** Cuánto está abierta tu puerta (0 cerrada, 1 abierta) en cada oficina: se abre y se cierra de a poco, no de golpe. */
const doorAnim = new WeakMap<OfficeWorld, { p: number; t: number }>();
const DOOR_MS = 420;

function doorProgress(world: OfficeWorld, open: boolean, t: number): number {
  const a = doorAnim.get(world) ?? { p: open ? 1 : 0, t };
  // El tiempo que pasó desde el cuadro anterior (acotado: si la pestaña estuvo en segundo plano, no pega un salto)
  const dt = Math.max(0, Math.min(100, t - a.t));
  a.p = Math.max(0, Math.min(1, a.p + (open ? dt : -dt) / DOOR_MS));
  a.t = t;
  doorAnim.set(world, a);
  return a.p;
}

// ── El pizarrón y las pantallas, de día ────────────────────────────────────────────────────────────────────────────────
// El pizarrón, las tres pantallas y los carteles de la pared están dibujados para un vidrio oscuro (letras y gráficos
// claros sobre negro). En la oficina van **claros**: un pizarrón blanco y pantallas de fondo claro. No se redibujan con
// otra paleta: cada uno se dibuja en un lienzo aparte, como siempre, y se pega **invertido y con los tonos girados**
// (`invert` + `hue-rotate`): lo oscuro pasa a claro y lo claro a oscuro, y cada color conserva su tono (el verde sigue
// verde, el rojo rojo). Si el navegador no sabe filtrar un lienzo, quedan oscuros como antes.

const dayLayers = new WeakMap<WallItem, HTMLCanvasElement>();
let dayOk: boolean | null = null;
/** ¿Se puede pegar un lienzo filtrado? (lo sabe el contexto: los navegadores viejos no tienen `filter`) */
function canDay(ctx: Ctx): boolean {
  dayOk ??= typeof ctx.filter === "string" && typeof document !== "undefined";
  return dayOk;
}

/** Dibuja `draw` (pensado para fondo oscuro) en `w × h`, de día: invertido, sobre lo que ya haya en el lienzo. */
function dayLayer(ctx: Ctx, it: WallItem, w: number, h: number, draw: (g: Ctx) => void) {
  const K = 4;
  let c = dayLayers.get(it);
  if (!c) dayLayers.set(it, (c = document.createElement("canvas")));
  const [cw, ch] = [Math.max(1, Math.round(w * K)), Math.max(1, Math.round(h * K))];
  if (c.width !== cw || c.height !== ch) {
    c.width = cw;
    c.height = ch;
  }
  const g = c.getContext("2d");
  if (!g) return draw(ctx);
  g.setTransform(K, 0, 0, K, 0, 0);
  g.clearRect(0, 0, w, h);
  draw(g);
  ctx.save();
  ctx.filter = "invert(1) hue-rotate(180deg) saturate(1.25)";
  ctx.drawImage(c, 0, 0, w, h);
  ctx.restore();
}

function drawWallItem(ctx: Ctx, world: OfficeWorld, it: WallItem, t: number, compact: boolean | undefined, stats: OfficeStats | null) {
  const box = itemBox(it);
  if (it.kind === "zoneboard" || it.kind === "progress" || it.kind === "ticker") {
    const content = (g: Ctx, w: number, h: number) => (it.kind === "zoneboard" ? drawZoneWall(g, world, it, w, h, t) : it.kind === "progress" ? drawProgressWall(g, world, w, h, t) : drawTickerWall(g, world, w, h, t));
    onWall(ctx, box, (w, h) => (canDay(ctx) ? dayLayer(ctx, it, w, h, (g) => content(g, w, h)) : content(ctx, w, h)));
    return;
  }
  // Abierta mientras Vos entra, está o sale (la cierra al irse), o mientras un agente espera tu aprobación
  const open = it.kind === "door" && (Boolean(world.gate) || Boolean(world.boss.doorOpen));
  const blink = it.kind === "door" && Boolean(world.gate);
  const opening = it.kind === "door" ? doorProgress(world, open, t) : 0;
  onWall(ctx, box, (w, h) => {
    // Lo de encima (tarjetas, números) va dentro del marco. Todo va con marcos lisos
    let area: Rect = { x: 0, y: 0, w, h };
    if (it.kind === "door") {
      // Una puerta de oficina moderna, a la medida de una persona: de vidrio, corrediza, con su marco fino de
      // aluminio oscuro, un paño fijo al lado, la barra para abrirla y el lector de tarjetas en la pared. Va
      // apoyada en el piso y no ocupa todo el alto de la pared; abierta, la hoja se corre detrás del paño fijo y
      // se ve el pasillo
      const dh = Math.min(h, 51);
      const top = h - dh;
      const side = 13;
      const leafW = 22;
      const x0 = Math.round((w - side - leafW) / 2);
      const F = 1.4;
      // El pasillo, detrás del vidrio: más oscuro hacia el fondo, con la luz del techo
      const hall = ctx.createLinearGradient(0, top, 0, h);
      hall.addColorStop(0, "#8fa0ba");
      hall.addColorStop(0.55, "#b9c6d8");
      hall.addColorStop(1, "#d6deea");
      ctx.fillStyle = hall;
      ctx.fillRect(x0, top, side + leafW, dh);
      ctx.fillStyle = "#fff4cf";
      ctx.fillRect(x0 + 3, top + 4, side + leafW - 6, 1.6);
      const glass = (x: number, gw: number) => {
        const g = ctx.createLinearGradient(x, top, x + gw, h);
        g.addColorStop(0, "rgba(214, 234, 255, 0.92)");
        g.addColorStop(0.45, "rgba(170, 206, 244, 0.86)");
        g.addColorStop(1, "rgba(198, 224, 250, 0.9)");
        ctx.fillStyle = g;
        ctx.fillRect(x, top + F, gw, dh - F);
        // La franja esmerilada a media altura y un reflejo en diagonal
        ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
        ctx.fillRect(x, top + dh * 0.42, gw, dh * 0.2);
        ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
        ctx.fillRect(x + gw * 0.18, top + F + 1, 1.4, dh * 0.34);
      };
      // El paño fijo, a la izquierda
      glass(x0 + F, side - F);
      // La hoja: se corre hacia la izquierda, detrás del paño fijo
      const lx = x0 + side - (leafW - 2) * opening;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, top, side + leafW, dh);
      ctx.clip();
      glass(lx, leafW - F);
      ctx.fillStyle = "#2b3344";
      ctx.fillRect(lx, top + F, F, dh - F);
      ctx.fillRect(lx + leafW - F - F, top + F, F, dh - F);
      ctx.fillRect(lx, h - 2.2, leafW - F, 2.2);
      // (la barra para abrirla)
      ctx.fillStyle = "#e9eef5";
      ctx.fillRect(lx + leafW - 6.2, top + dh * 0.34, 1.5, dh * 0.34);
      ctx.fillStyle = "#8c98ac";
      ctx.fillRect(lx + leafW - 6.2, top + dh * 0.34, 1.5, 1);
      ctx.fillRect(lx + leafW - 6.2, top + dh * 0.68 - 1, 1.5, 1);
      ctx.restore();
      // El marco: los parantes, el dintel (con el riel) y el parante entre el paño y la hoja
      ctx.fillStyle = "#2b3344";
      ctx.fillRect(x0, top, F, dh);
      ctx.fillRect(x0 + side + leafW - F, top, F, dh);
      ctx.fillRect(x0 + side - F / 2, top, F, dh);
      ctx.fillRect(x0 - 1, top - 2.4, side + leafW + 2, 3.6);
      ctx.fillStyle = "#566179";
      ctx.fillRect(x0 - 1, top - 2.4, side + leafW + 2, 0.9);
      // El lector de tarjetas: verde con la puerta abierta, ámbar si alguien espera tu aprobación
      const rx = x0 + side + leafW + 3.5;
      ctx.fillStyle = "#3a4458";
      ctx.fillRect(rx, h - 30, 3.6, 6.4);
      ctx.fillStyle = blink ? (Math.floor(t / 400) % 2 ? "#f6c945" : "#7a6420") : opening > 0.05 ? "#4ade80" : "#7d8aa3";
      ctx.fillRect(rx + 1.1, h - 28.8, 1.4, 1.4);
      // (lo de encima —el aviso que late— va sobre la puerta, no sobre todo el tramo de pared)
      area = { x: x0 - 1, y: top - 2.4, w: side + leafW + 2, h: dh + 2.4 };
    } else if (it.kind === "window") {
      // El marco blanco; el cielo de esta hora lo pone `drawSky`, y los parantes van encima (más abajo)
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      area = { x: 0, y: 0, w, h };
    } else {
      // Un pizarrón blanco o una pantalla de fondo claro, con un marco fino de aluminio (si no se puede invertir
      // lo que va adentro, el vidrio oscuro de antes)
      ctx.fillStyle = it.kind === "board" ? "#aeb9cb" : "#2b3344";
      roundRect(ctx, 0, 0, w, h, 2.5);
      ctx.fillStyle = canDay(ctx) ? (it.kind === "board" ? "#fbfcfe" : "#f1f5fb") : "#0d1528";
      roundRect(ctx, 1.5, 1.5, w - 3, h - 3, 1.5);
      area = { x: 1.5, y: 1.5, w: w - 3, h: h - 3 };
    }
    // La ventana: el cielo y la ciudad de esta hora, y encima los parantes
    if (it.kind === "window") {
      drawSky(ctx, { x: 2, y: 2, w: w - 4, h: h - 4 }, world.hour ?? hourNow(), t);
      ctx.fillStyle = "#ffffff";
      for (const k of [1 / 3, 2 / 3]) ctx.fillRect(w * k - 0.75, 2, 1.5, h - 4);
      ctx.fillRect(2, h * 0.5 - 0.75, w - 4, 1.5);
    }
    ctx.save();
    ctx.translate(area.x, area.y);
    if (it.kind === "board") {
      if (canDay(ctx)) dayLayer(ctx, it, area.w, area.h, (g) => drawBoard(g, world, area.w, area.h, compact));
      else drawBoard(ctx, world, area.w, area.h, compact);
    } else if (it.kind === "screen") {
      if (canDay(ctx)) dayLayer(ctx, it, area.w, area.h, (g) => drawScreen(g, world, stats, it.index, area.w, area.h, t, compact));
      else drawScreen(ctx, world, stats, it.index, area.w, area.h, t, compact);
    }
    else if (blink && Math.floor(t / 400) % 2) {
      ctx.strokeStyle = "#f6c945";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0, 0, area.w, area.h);
    }
    ctx.restore();
  });
}

/** La hora de la PC, de 0 a 24 (con los minutos). */
const hourNow = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const rgb = (c: RGB, alpha = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${alpha})`;
const smooth = (a: number, b: number, v: number) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** El cielo a cada hora: el color de arriba y el del horizonte. Entre una y otra se mezclan. */
const SKY: { h: number; top: RGB; low: RGB }[] = [
  { h: 0, top: [5, 8, 26], low: [36, 22, 82] },
  { h: 5, top: [6, 10, 32], low: [42, 26, 90] },
  { h: 6.3, top: [36, 40, 110], low: [255, 150, 105] },
  { h: 7.6, top: [70, 140, 215], low: [255, 220, 170] },
  { h: 10, top: [48, 128, 226], low: [176, 222, 255] },
  { h: 16, top: [50, 126, 220], low: [190, 226, 250] },
  { h: 18.2, top: [62, 110, 200], low: [255, 205, 140] },
  { h: 19.3, top: [58, 42, 118], low: [255, 118, 72] },
  { h: 20.4, top: [20, 20, 66], low: [110, 46, 110] },
  { h: 21.5, top: [5, 8, 26], low: [36, 22, 82] },
  { h: 24, top: [5, 8, 26], low: [36, 22, 82] },
];

/** La ciudad de la ventana (en fracciones del vidrio), siempre la misma: dos filas de edificios con sus ventanitas. */
const buildCity = () => {
  const out: { layer: number; x: number; w: number; h: number; antenna: boolean; tone: number; lights: { x: number; y: number; on: number; late: boolean }[] }[] = [];
  let n = 1;
  const rnd = () => hash01(n++ * 3.71);
  for (const layer of [0, 1]) {
    let x = -0.01;
    while (x < 1) {
      const w = 0.06 + rnd() * 0.07;
      const h = layer ? 0.18 + rnd() * 0.3 : 0.3 + rnd() * 0.36;
      const lights: { x: number; y: number; on: number; late: boolean }[] = [];
      const cols = Math.max(1, Math.floor(w / 0.026));
      const rows = Math.floor(h / 0.085);
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++)
          if (rnd() < (layer ? 0.42 : 0.3)) lights.push({ x: x + 0.012 + (i * (w - 0.024)) / cols, y: 1 - h + 0.04 + j * 0.085, on: 0.1 + rnd() * 0.8, late: rnd() < 0.45 });
      out.push({ layer, x, w, h, antenna: rnd() < 0.3, tone: Math.floor(rnd() * 4), lights });
      x += w + rnd() * 0.012;
    }
  }
  return out;
};
let city: ReturnType<typeof buildCity> | null = null;
const CITY_LIGHTS: RGB[] = [
  [255, 209, 89],
  [51, 230, 255],
  [255, 102, 217],
  [255, 209, 89],
];

/**
 * Lo que se ve por la ventana a la hora `hour` (0 a 24, la de la PC): el cielo en franjas que cambia de color
 * (noche, amanecer, día, atardecer), las estrellas que se apagan al aclarar, el sol y la luna que cruzan en arco y se
 * esconden detrás de los edificios, nubes que pasan de día, y la ciudad, que de noche es una silueta con las ventanitas
 * prendidas (se van prendiendo al atardecer y de madrugada quedan menos) y de día se aclara. Todo con rectángulos, en
 * píxeles de arte (`g` es el vidrio dentro del dibujo de la ventana).
 */
function drawSky(ctx: Ctx, g: Rect, hour: number, t: number) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < SKY.length - 2 && SKY[i + 1].h <= h) i++;
  const k = (h - SKY[i].h) / (SKY[i + 1].h - SKY[i].h);
  const top = mix(SKY[i].top, SKY[i + 1].top, k);
  const low = mix(SKY[i].low, SKY[i + 1].low, k);
  // Cuánto de noche es (1 de noche cerrada, 0 a pleno día)
  const night = h < 12 ? 1 - smooth(5.4, 7.4, h) : smooth(18.6, 20.8, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(g.x, g.y, g.w, g.h);
  ctx.clip();
  ctx.translate(g.x, g.y);
  const W = g.w;
  const H = g.h;

  // El cielo, en franjas (como el arte): más claro contra el horizonte
  const BANDS = 7;
  for (let b = 0; b < BANDS; b++) {
    ctx.fillStyle = rgb(mix(top, low, (b / (BANDS - 1)) ** 1.5));
    ctx.fillRect(0, (b * H) / BANDS - 0.2, W, H / BANDS + 0.4);
  }
  // Las estrellas, que titilan y se apagan al aclarar
  if (night > 0.05)
    for (let s = 0; s < 26; s++) {
      const tw = 0.55 + 0.45 * Math.sin(t / (500 + hash01(s) * 900) + s);
      ctx.fillStyle = rgb([217, 230, 255], night * tw);
      const big = hash01(s + 50) > 0.7 ? 1 : 0.6;
      ctx.fillRect(hash01(s + 9) * W, hash01(s + 21) * H * 0.55, big, big);
    }
  // El sol (de 6 a 19:30) y la luna (de 19 a 6:30) cruzan en arco, de izquierda a derecha
  const orb = (u: number, r: number, c: RGB, halo: RGB, lift: number) => {
    const x = W * (0.06 + 0.88 * u);
    const y = H * (0.92 - lift * Math.sin(u * Math.PI));
    ctx.fillStyle = rgb(halo, 0.16);
    ctx.beginPath();
    ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgb(halo, 0.28);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgb(c);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    return { x, y };
  };
  const sunU = (h - 6) / 13.5;
  if (sunU > 0 && sunU < 1) {
    const high = Math.sin(sunU * Math.PI);
    orb(sunU, H * 0.075, mix([255, 150, 80], [255, 246, 214], high), mix([255, 120, 60], [255, 240, 190], high), 0.78);
  }
  const moonU = ((h - 19 + 24) % 24) / 11.5;
  if (moonU > 0 && moonU < 1) {
    const m = orb(moonU, H * 0.062, [242, 237, 204], [200, 210, 255], 0.74);
    ctx.fillStyle = "rgba(170, 168, 150, 0.7)";
    ctx.fillRect(m.x - H * 0.03, m.y - H * 0.02, H * 0.022, H * 0.022);
    ctx.fillRect(m.x + H * 0.012, m.y + H * 0.012, H * 0.016, H * 0.016);
  }
  // Las nubes, de día: pasan despacio, teñidas por el horizonte
  if (night < 0.9) {
    const cloud = mix([255, 255, 255], low, 0.35);
    for (let c = 0; c < 3; c++) {
      const x = (((t / (52000 + c * 17000) + hash01(c + 3)) % 1) * 1.4 - 0.2) * W;
      const y = H * (0.12 + 0.13 * c);
      const s = W * (0.11 + 0.03 * c);
      ctx.fillStyle = rgb(cloud, 0.7 * (1 - night));
      ctx.fillRect(x, y, s, H * 0.045);
      ctx.fillRect(x + s * 0.18, y - H * 0.035, s * 0.5, H * 0.04);
      ctx.fillRect(x + s * 0.45, y + H * 0.04, s * 0.4, H * 0.025);
    }
  }
  // La ciudad: atrás más clara y azulada, adelante casi negra de noche; de día las dos se aclaran con la bruma
  const day = 1 - night;
  for (const b of (city ??= buildCity())) {
    const body = b.layer ? mix([8, 10, 31], [52, 70, 104], day) : mix([26, 28, 77], mix([120, 150, 192], low, 0.3), day);
    ctx.fillStyle = rgb(body);
    ctx.fillRect(b.x * W, (1 - b.h) * H, b.w * W + 0.3, b.h * H + 1);
    if (b.antenna) ctx.fillRect((b.x + b.w / 2) * W - 0.3, (1 - b.h - 0.08) * H, 0.6, 0.08 * H);
    // Sus ventanitas: se prenden de a una al atardecer; de madrugada (1 a 5) quedan menos
    const small = h > 1 && h < 5.5;
    for (const l of b.lights) {
      const lit = night > l.on * 0.9 && !(small && l.late);
      if (lit) ctx.fillStyle = rgb(CITY_LIGHTS[b.tone], Math.min(1, night * 1.3));
      else if (day > 0.3) ctx.fillStyle = rgb(mix(body, [200, 230, 255], 0.28), day);
      else continue;
      ctx.fillRect(l.x * W, l.y * H, Math.max(0.8, W * 0.011), Math.max(1, H * 0.024));
    }
  }
  // El reflejo del vidrio y el parante del medio (el del arte quedó tapado)
  ctx.fillStyle = `rgba(255, 255, 255, ${0.04 + 0.05 * day})`;
  ctx.beginPath();
  ctx.moveTo(W * 0.12, 0);
  ctx.lineTo(W * 0.24, 0);
  ctx.lineTo(W * 0.06, H);
  ctx.lineTo(-W * 0.06, H);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W * 0.64, 0);
  ctx.lineTo(W * 0.69, 0);
  ctx.lineTo(W * 0.51, H);
  ctx.lineTo(W * 0.46, H);
  ctx.fill();
  ctx.fillStyle = "#292e4d";
  ctx.fillRect(W / 2 - W * 0.008, 0, W * 0.016, H);
  ctx.restore();
}

/**
 * El tablero de una zona (equipos grandes), colgado en la pared izquierda a la altura de su zona, con código: una
 * pantalla de vidrio con el marco del color de la zona y sus tareas en las cuatro columnas del pizarrón (`zoneBoards`:
 * una rayita de su color y un cuadradito por tarea), con una línea que la barre. El marco late y titila en rojo si hay
 * alguna trabada. En la pared no tapa ni puestos ni agentes. Sin `shadowBlur`: con muchas zonas, es lo que más baja los
 * cuadros por segundo.
 */
function drawZoneWall(ctx: Ctx, world: OfficeWorld, it: WallItem, w: number, h: number, t: number) {
  const i = it.index;
  const c = zoneColor(world, i);
  const board = (it.zone && zoneBoards(world)?.get(it.zone)) || null;
  const pulse = 0.5 + 0.5 * Math.sin(t / 700 + i);
  const alarm = (board?.blocked ?? 0) > 0;
  ctx.save();
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, w, h);
  const glass = ctx.createLinearGradient(0, 0, 0, h);
  glass.addColorStop(0, c);
  glass.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.globalAlpha = 0.22 + 0.08 * pulse;
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, w, h);
  const counts = board ? [board.pending, board.running, board.done, board.blocked] : [0, 0, 0, 0];
  const pad = 3;
  const colW = (w - pad * 2) / 4;
  const cube = Math.max(2.5, Math.min(4, colW / 2 - 1.5));
  const rowsFit = Math.max(1, Math.floor((h - 10) / (cube + 1.6)));
  const MAX = rowsFit * 2;
  counts.forEach((n, k) => {
    const cx = pad + k * colW;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = COLUMN_COLORS[k];
    ctx.fillRect(cx + 1, 3, colW - 2, 1.5);
    for (let j = 0; j < Math.min(n, MAX); j++) {
      // Más de las que entran: el último cubito titila (hay más)
      const more = j === MAX - 1 && n > MAX;
      ctx.globalAlpha = more ? 0.45 + 0.55 * pulse : 0.95;
      ctx.fillStyle = more ? "#ffffff" : COLUMN_COLORS[k];
      ctx.fillRect(cx + 1 + (j % 2) * (cube + 1.2), 7 + Math.floor(j / 2) * (cube + 1.6), cube, cube);
    }
  });
  // La línea que la barre
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, (t / 45 + i * 7) % h, w, 1);
  // El marco, del color de la zona (rojo y titilando si hay una trabada)
  const blink = Math.floor(t / 300 + i) % 2 === 0;
  ctx.globalAlpha = alarm ? (blink ? 1 : 0.35) : 0.6 + 0.35 * pulse;
  ctx.strokeStyle = alarm ? "#ff5a5a" : c;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(0.6, 0.6, w - 1.2, h - 1.2);
  ctx.restore();
}

/**
 * El avance por zona (equipos grandes, en la pared derecha): una barra por zona, en el orden de la sala y con su color,
 * que se llena con lo hecho; lo que está en curso, del mismo color más tenue y latiendo, y lo trabado, en rojo al
 * final. Se ve de un vistazo qué zona va adelantada y cuál está frenada.
 */
function drawProgressWall(ctx: Ctx, world: OfficeWorld, w: number, h: number, t: number) {
  const zones = world.room.zones ?? [];
  const boards = zoneBoards(world);
  ctx.save();
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, w, h);
  ctx.font = "600 4.2px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = C.muted;
  ctx.fillText(L`avance por zona`, w / 2, 5);
  const x0 = 5;
  const iw = w - 10;
  const top = 10;
  const rowH = Math.min(6, (h - top - 3) / Math.max(1, zones.length));
  const bar = Math.max(1.2, rowH * 0.6);
  const pulse = 0.5 + 0.5 * Math.sin(t / 500);
  zones.forEach((z, i) => {
    const b = boards?.get(z.key);
    const total = b ? b.pending + b.running + b.done + b.blocked : 0;
    const y = top + i * rowH + (rowH - bar) / 2;
    const c = zoneColor(world, i);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#1d2a44";
    ctx.fillRect(x0, y, iw, bar);
    if (!b || !total) return;
    const part = (n: number) => (iw * n) / total;
    let x = x0;
    ctx.fillStyle = c;
    ctx.fillRect(x, y, part(b.done), bar);
    x += part(b.done);
    ctx.globalAlpha = 0.35 + 0.35 * pulse;
    ctx.fillRect(x, y, part(b.running), bar);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ff5a5a";
    ctx.fillRect(x0 + iw - part(b.blocked), y, part(b.blocked), bar);
  });
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = "#9a6cff";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.restore();
}

/**
 * El cartel de noticias (equipos grandes, en la pared derecha, arriba): una tira de LED por la que pasa lo último del
 * diario de la oficina (`world.feed`), de lo más viejo a lo más nuevo, cada noticia con el color de lo que pasó.
 */
function drawTickerWall(ctx: Ctx, world: OfficeWorld, w: number, h: number, t: number) {
  const items = world.feed.slice(0, 8).reverse();
  ctx.save();
  ctx.fillStyle = "#070b16";
  ctx.fillRect(0, 0, w, h);
  ctx.beginPath();
  ctx.rect(1, 1, w - 2, h - 2);
  ctx.clip();
  ctx.font = "700 6px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (!items.length) {
    ctx.fillStyle = "#3ee6f0";
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t / 600);
    ctx.fillText("· · ·", 4, h / 2);
  } else {
    const gap = "   ◆   ";
    const parts = items.map((it) => ({ text: short(it.text, 90) + gap, color: BUBBLE_TONE[it.tone] ?? BUBBLE_TONE.info }));
    const total = parts.reduce((sum, p) => sum + ctx.measureText(p.text).width, 0);
    // Corre de derecha a izquierda sin cortes: se dibuja dos veces seguidas
    const off = (t / 40) % Math.max(1, total);
    for (const start of [w - off, w - off + total]) {
      let x = start;
      for (const p of parts) {
        const pw = ctx.measureText(p.text).width;
        if (x < w && x + pw > 0) {
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, x, h / 2 + 0.5);
        }
        x += pw;
      }
    }
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = "#3ee6f0";
  ctx.lineWidth = 0.8;
  ctx.strokeRect(0.4, 0.4, w - 0.8, h - 0.8);
  ctx.restore();
}

/**
 * El pizarrón: cuatro columnas con una tarjeta por tarea, que se desliza a su columna nueva cuando cambia. Con un
 * equipo grande (zonas), el resumen: cada zona muestra sus tareas en su tablero de la pared (`drawZoneWall`).
 */
function drawBoard(ctx: Ctx, world: OfficeWorld, w: number, h: number, compact?: boolean) {
  const x0 = w * 0.06;
  const cw = (w * 0.88) / 4;
  const labels = [L`Por hacer`, L`En curso`, L`Hechas`, L`Trabadas`];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (!compact) {
    ctx.font = "700 5px ui-sans-serif, system-ui, sans-serif";
    labels.forEach((l, i) => {
      ctx.fillStyle = COLUMN_COLORS[i];
      ctx.fillText(l, x0 + cw * (i + 0.5), h * 0.15);
    });
  }
  const col = (s: string) => (s === "done" ? 2 : s === "running" ? 1 : s === "blocked" ? 3 : 0);
  // Equipo grande: cada zona tiene su tablero en la pared izquierda; este queda como resumen de toda la sesión (cuántas hay en
  // cada columna y una barra con su parte del total), no una tarjeta por tarea, que con 50 agentes era un nido
  if (world.room.zones?.length) {
    const n = [0, 0, 0, 0];
    for (const id of Object.keys(world.tasks)) {
      const shown = shownStatus(world, id);
      if (shown !== "hidden") n[col(shown)]++;
    }
    const total = Math.max(1, n[0] + n[1] + n[2] + n[3]);
    n.forEach((v, i) => {
      const cx = x0 + cw * (i + 0.5);
      ctx.fillStyle = COLUMN_COLORS[i];
      ctx.font = "800 13px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(String(v), cx, h * 0.45);
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(cx - cw * 0.36, h * 0.68, cw * 0.72, 3);
      ctx.fillStyle = COLUMN_COLORS[i];
      ctx.fillRect(cx - cw * 0.36, h * 0.68, (cw * 0.72 * v) / total, 3);
    });
    return;
  }
  const per = 4;
  const rows = 6;
  const cardW = cw / per - 2;
  const cardH = (h * 0.66) / rows - 1.5;
  const used = [0, 0, 0, 0];
  let pos = cards.get(world);
  if (!pos) cards.set(world, (pos = new Map()));
  for (const id of Object.keys(world.tasks)) {
    // La columna que se ve: la anterior mientras un agente va a moverla (ver `shownStatus`); las que todavía no se
    // pegaron (F3), no se ven
    const shown = shownStatus(world, id);
    if (shown === "hidden") continue;
    const c = col(shown);
    const j = used[c]++;
    if (j >= per * rows) continue;
    const target = { x: (x0 + c * cw + (j % per) * (cardW + 2) + 1) / w, y: (h * 0.24 + Math.floor(j / per) * (cardH + 1.5)) / h };
    const cur = pos.get(id) ?? { ...target };
    cur.x += (target.x - cur.x) * 0.08;
    cur.y += (target.y - cur.y) * 0.08;
    pos.set(id, cur);
    const info = world.taskInfo[id];
    const x = cur.x * w;
    const y = cur.y * h;
    // Brillo al moverse de columna
    const g = world.glow[id];
    if (g) {
      const k = Math.max(0, (g.until - world.t) / 1600);
      ctx.save();
      ctx.globalAlpha = 0.7 * k;
      ctx.fillStyle = g.color;
      ctx.fillRect(x - 1.5, y - 1.5, cardW + 3, cardH + 3);
      ctx.restore();
    }
    // Salteada: gris (cuenta como hecha, pero no se hizo)
    ctx.fillStyle = info?.skipped && c === 2 ? "#8a93a6" : COLUMN_COLORS[c];
    ctx.fillRect(x, y, cardW, cardH);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x + 1, y + cardH * 0.35, cardW * 0.7, 0.8);
    // Las marcas: cuántas veces se devolvió (↺) y si la verificación pasó (✓)
    if (!compact && info) {
      ctx.font = "700 3.2px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      if (info.returns > 0) {
        ctx.fillStyle = "#b34a00";
        ctx.fillText(`↺${info.returns}`, x + cardW - 0.5, y + cardH - 0.8);
      } else if (info.verified === true) {
        ctx.fillStyle = "#14532d";
        ctx.fillText("✓", x + cardW - 0.5, y + cardH - 0.8);
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    }
  }
  ctx.font = "700 5px ui-sans-serif, system-ui, sans-serif";
  used.forEach((n, i) => {
    if (n <= per * rows) return;
    ctx.fillStyle = COLUMN_COLORS[i];
    ctx.fillText(`+${n - per * rows}`, x0 + cw * (i + 0.85), h * 0.92);
  });
}

/** Las pantallas de la pared, en orden: consumo, tareas y calidad (sus nombres también los usa la ventana de detalle). */
export const SCREENS = ["consumo", "tareas", "calidad"] as const;

/**
 * Las tres pantallas de observabilidad de la pared: consumo (tokens y cómo crecieron), tareas (avance y tokens por
 * tarea) y calidad (pruebas, errores y retrabajo). Sin datos todavía, muestran lo que sabe la oficina.
 */
function drawScreen(ctx: Ctx, world: OfficeWorld, stats: OfficeStats | null, index: number, w: number, h: number, t: number, compact?: boolean) {
  const label = SCREENS[index] ?? "";
  const font = (size: number, weight = 700) => (ctx.font = `${weight} ${size}px ui-sans-serif, system-ui, sans-serif`);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (!compact) {
    font(4.2, 600);
    ctx.fillStyle = C.muted;
    ctx.fillText(tl(label), w / 2, h * 0.17);
  }
  const x0 = w * 0.12;
  const iw = w * 0.76;
  if (index === 0) {
    drawPowerPanel(ctx, world, stats, w, h, t, x0, iw);
  } else if (index === 1) {
    // Avance y las tareas que más consumieron, en barras (verde: hecha)
    const c = boardCounts(world);
    const total = c.pending + c.running + c.done + c.blocked;
    const pct = total ? Math.round((c.done / total) * 100) : 0;
    font(5.5, 800);
    ctx.fillStyle = "#8be0a4";
    ctx.fillText(total ? L`${pct}% hechas` : L`sin tareas`, w / 2, h * 0.32);
    const rows = (stats?.tasks ?? []).slice(0, 4);
    const max = Math.max(1, ...rows.map((r) => r.tokens));
    const rh = (h * 0.42) / 4;
    rows.forEach((r, i) => {
      const y = h * 0.44 + i * rh;
      ctx.fillStyle = "#1d2a44";
      ctx.fillRect(x0, y, iw, rh * 0.55);
      ctx.fillStyle = r.done ? "#3fb67a" : r.failed ? "#e0644f" : "#5fb3ff";
      ctx.fillRect(x0, y, Math.max(1, (iw * r.tokens) / max), rh * 0.55);
    });
    if (!rows.length) {
      ctx.fillStyle = "#1d2a44";
      ctx.fillRect(x0, h * 0.62, iw, 3);
      ctx.fillStyle = "#3fb67a";
      ctx.fillRect(x0, h * 0.62, (iw * pct) / 100, 3);
    }
  } else {
    // Calidad: pruebas que pasaron y fallaron, pasos con error y qué parte del consumo fue retrabajo
    const s = world.rack.state;
    const lamp = s === "ok" ? "#4ade80" : s === "fail" ? "#ff5a5a" : s === "busy" ? (Math.floor(t / 200) % 2 ? "#f6c945" : "#5a4a1a") : "#2c3a5c";
    ctx.fillStyle = lamp;
    ctx.beginPath();
    ctx.arc(w * 0.84, h * 0.17, 1.8, 0, Math.PI * 2);
    ctx.fill();
    const rows: [string, string, string][] = [
      ["pruebas", `✓${world.checks.ok}  ✗${world.checks.fail}`, world.checks.fail ? "#ff7a7a" : "#4ade80"],
      ["errores", String(stats?.failed ?? 0), stats?.failed ? "#ff7a7a" : "#8be0a4"],
      ["retrabajo", stats ? `${Math.round(stats.rework.share * 100)}%` : "—", (stats?.rework.share ?? 0) > 0.2 ? "#f6c945" : "#8be0a4"],
    ];
    // Arriba las pruebas, a lo ancho; abajo errores y retrabajo en dos columnas (número grande y su nombre abajo): la
    // pantalla es angosta y así nada se pisa
    const spots: [number, number, number][] = [
      [w / 2, h * 0.36, 5],
      [x0 + iw * 0.25, h * 0.66, 5.5],
      [x0 + iw * 0.75, h * 0.66, 5.5],
    ];
    rows.forEach(([k, v, color], i) => {
      const [x, y, size] = spots[i];
      font(size, 800);
      ctx.fillStyle = color;
      ctx.fillText(v, x, y);
      font(3.1, 600);
      ctx.fillStyle = C.muted;
      ctx.fillText(tl(k), x, y + h * 0.15);
    });
  }
}

/** Cuánto muestra ahora cada barra del panel de consumo (suben de a poco hasta lo leído, no de golpe). */
const powerNow = new WeakMap<OfficeWorld, { t: number; bars: Map<string, number> }>();
/** Cuánto suena la alarma de una herramienta que se quedó sin cupo. */
const OUT_ALARM_MS = 7000;

/**
 * El panel de consumo, como el tablero de una nave: arriba los tokens de la sesión; abajo, una barra por herramienta
 * del equipo que sube en vivo con lo que consumió y, al lado, su **reserva de energía**: llena mientras tiene cupo,
 * vacía y parpadeando cuando se quedó sin (las herramientas no dicen cuánto les queda, solo cuándo se acabó). Cuando
 * una se queda sin cupo, el borde titila en rojo y gira una alarma suave unos segundos.
 */
function drawPowerPanel(ctx: Ctx, world: OfficeWorld, stats: OfficeStats | null, w: number, h: number, t: number, x0: number, iw: number) {
  const font = (size: number, weight = 700) => (ctx.font = `${weight} ${size}px ui-sans-serif, system-ui, sans-serif`);
  font(5.5, 800);
  ctx.fillStyle = "#7cf3ff";
  ctx.fillText(stats ? `${statCompact(stats.tokens, gameLocale())} tokens` : "—", w / 2, h * 0.31);
  // Las herramientas del equipo (aunque todavía no consumieron) y las que aparecen en el consumo
  const team = [...new Set(world.actors.map((a) => a.tool).filter((v): v is string => Boolean(v)))];
  const used = new Map((stats?.byTool ?? []).map((b) => [b.tool, b.tokens]));
  const tools = [...new Set([...team, ...used.keys(), ...Object.keys(world.limits ?? {})])].sort((a, b) => (used.get(b) ?? 0) - (used.get(a) ?? 0)).slice(0, 4);
  const max = Math.max(1, ...tools.map((tl) => used.get(tl) ?? 0));
  // Las barras suben de a poco hasta lo leído
  const now = powerNow.get(world) ?? { t, bars: new Map<string, number>() };
  const k = 1 - Math.exp(-Math.max(0, t - now.t) / 600);
  for (const tl of tools) {
    const want = (used.get(tl) ?? 0) / max;
    const was = now.bars.get(tl) ?? 0;
    now.bars.set(tl, was + (want - was) * k);
  }
  now.t = t;
  powerNow.set(world, now);
  const top = h * 0.42;
  const bottom = h * 0.8;
  const slot = iw / Math.max(1, tools.length);
  const blink = Math.floor(t / 250) % 2 === 0;
  let alarm = false;
  tools.forEach((tl, i) => {
    const out = toolOut(world, tl);
    if (out && t - out.t < OUT_ALARM_MS) alarm = true;
    const bx = x0 + slot * i + slot * 0.12;
    const bw = slot * 0.42;
    const rx = bx + bw + slot * 0.08;
    const rw = slot * 0.2;
    const full = bottom - top;
    // La barra de tokens
    ctx.fillStyle = "#13203a";
    ctx.fillRect(bx, top, bw, full);
    const v = Math.max(0.02, now.bars.get(tl) ?? 0) * full;
    const grad = ctx.createLinearGradient(0, bottom, 0, bottom - full);
    grad.addColorStop(0, "#1f8fa8");
    grad.addColorStop(1, "#7cf3ff");
    ctx.fillStyle = out && !blink ? "#5a1a1a" : grad;
    ctx.fillRect(bx, bottom - v, bw, v);
    // La reserva: cuatro celdas, como una batería
    ctx.strokeStyle = out ? (blink ? "#ff5a5a" : "#7a2020") : "#3fb67a";
    ctx.lineWidth = 0.4;
    ctx.strokeRect(rx, top, rw, full);
    ctx.fillRect(rx + rw * 0.3, top - 0.8, rw * 0.4, 0.8);
    if (!out) {
      ctx.fillStyle = "#3fb67a";
      for (let c = 0; c < 4; c++) ctx.fillRect(rx + 0.4, bottom - (full / 4) * (c + 1) + 0.4, rw - 0.8, full / 4 - 0.8);
    }
    // El nombre, corto
    font(2.6, 600);
    ctx.fillStyle = out ? "#ff9a9a" : C.muted;
    ctx.fillText(tl.length > 8 ? `${tl.slice(0, 7)}…` : tl, bx + (bw + rw + slot * 0.08) / 2, h * 0.88);
  });
  if (!tools.length) {
    ctx.fillStyle = "#1d2a44";
    ctx.fillRect(x0, bottom - 1, iw, 1);
  }
  // Aviso de consumo alto o una herramienta que se acaba de quedar sin cupo: el borde titila en rojo
  if ((world.gauge.alert || alarm) && Math.floor(t / 300) % 2) {
    ctx.strokeStyle = "#ff5a5a";
    ctx.lineWidth = 1;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }
  // La alarma suave: una luz roja que gira arriba de la pantalla
  if (alarm) {
    const ax = w * 0.88;
    const ay = h * 0.12;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#ff3b3b";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.arc(ax, ay, w * 0.3, t / 140, t / 140 + 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = blink ? "#ff6b6b" : "#ff2020";
    ctx.beginPath();
    ctx.arc(ax, ay, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Un objeto de `w × h` baldosas con su esquina de arriba en `x, y`: dónde va su imagen (centrada y apoyada adelante). */
function anchor(x: number, y: number, w: number, h: number) {
  const center = iso(x + w / 2, y + h / 2);
  return { cx: center.x, bottom: iso(x + w, y + h).y };
}

/** Un mueble suelto de la sala: el rack de la verificación (con código: `drawRack`) o una planta. El archivador y la sala de reuniones van aparte (`drawOffice`). */
function drawFurniture(ctx: Ctx, world: OfficeWorld, kind: string, b: { x: number; y: number; w: number; h: number }, t: number) {
  if (kind === "rack") {
    drawRack(ctx, world, b, t);
    return;
  }
  // Los muebles se ubican por su origen (el centro de su lugar en el piso)
  const o = iso(b.x + b.w / 2, b.y + b.h / 2);
  softShadow(ctx, o.x, o.y + 2, 9, 4.5, 0.1);
  lightPiece(ctx, LIGHT, "planta", o.x, o.y);
}

/** El alto de los gabinetes del rack, en píxeles. */
const RACK_H = 58;

/** Un número entre 0 y 1 que depende solo de `n` (para que cada led titile a su ritmo, siempre igual). */
const hash01 = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * El rack de la verificación, con código: gabinetes blancos con la puerta de vidrio oscuro (uno por baldosa de ancho de `box`; lo guardado antes
 * tenía uno solo) con una columna de unidades por gabinete, cada una con su ranura y sus leds que titilan a su ritmo, y
 * una barra de luz arriba con el estado. Según `world.rack.state`:
 * - quieto: leds verdes que titilan lento, alguno ámbar;
 * - verificando: actividad rápida (ámbar y cian) y una luz que barre los gabinetes de arriba abajo;
 * - pasó: todos en verde, en una ola; falló: rojos que titilan.
 * Sin `shadowBlur` (baja los cuadros por segundo).
 */
function drawRack(ctx: Ctx, world: OfficeWorld, b: { x: number; y: number; w: number; h: number }, t: number) {
  const s = world.rack.state;
  const n = Math.max(1, Math.round(b.w));
  const step = b.w / n;
  const UNITS = 9;
  for (let k = 0; k < n; k++) {
    const x = b.x + k * step + 0.08;
    const y = b.y + 0.1;
    const w = step - 0.16;
    const d = b.h - 0.2;
    softShadow(ctx, iso(x + w / 2, y + d).x, iso(x + w / 2, y + d).y + 2, 16, 7, 0.1);
    isoBox(ctx, x, y, w, d, RACK_H, "#f6f8fc", "#e3e9f2", "#cdd6e4");
    // El frente (la cara que mira abajo a la izquierda): un punto de la cara, de 0..1 a lo ancho y 0..1 a lo alto
    const D = iso(x, y + d);
    const E = iso(x + w, y + d);
    const at = (u: number, v: number): Pt => ({ x: D.x + (E.x - D.x) * u, y: D.y + (E.y - D.y) * u - v * RACK_H });
    ctx.save();
    // El marco del frente: la puerta de vidrio oscuro (adentro se ven las unidades y sus leds)
    ctx.strokeStyle = "#9aa7bd";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    const corners = [at(0.06, 0.03), at(0.94, 0.03), at(0.94, 0.9), at(0.06, 0.9)];
    corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = "#172033";
    ctx.fill();
    ctx.stroke();
    for (let r = 0; r < UNITS; r++) {
      const v = 0.08 + r * (0.8 / UNITS);
      // La ranura de la unidad
      const a = at(0.12, v);
      const c = at(0.62, v);
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = "#060912";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      // Sus leds
      for (let j = 0; j < 3; j++) {
        const seed = k * 97 + r * 13 + j;
        const h = hash01(seed);
        let color = "#4ade80";
        let on: number;
        if (s === "busy") {
          color = h < 0.35 ? "#f6c945" : h < 0.6 ? "#3ee6f0" : "#4ade80";
          on = Math.sin(t / (60 + h * 80) + h * 40) > 0 ? 1 : 0.15;
          // La luz que barre los gabinetes de arriba abajo
          const sweep = ((t / 900) % 1) * UNITS;
          if (Math.abs(sweep - r) < 0.7) on = 1;
        } else if (s === "fail") {
          color = h < 0.7 ? "#ff5a5a" : "#f6c945";
          on = Math.sin(t / 220 + h * 20) > -0.2 ? 1 : 0.2;
        } else if (s === "ok") {
          on = 0.45 + 0.55 * Math.max(0, Math.sin(t / 260 - r * 0.6 - k));
        } else {
          color = h < 0.12 ? "#f6c945" : "#4ade80";
          on = Math.sin(t / (500 + h * 900) + h * 60) > 0.2 ? 0.95 : 0.25;
        }
        const p = at(0.7 + j * 0.09, v);
        ctx.globalAlpha = on;
        ctx.fillStyle = color;
        ctx.fillRect(p.x - 0.7, p.y - 0.7, 1.5, 1.5);
      }
    }
    // La barra de luz de arriba, con el estado (late mientras verifica)
    const bar = s === "ok" ? "#4ade80" : s === "fail" ? "#ff5a5a" : s === "busy" ? "#f6c945" : "#2f6fed";
    ctx.globalAlpha = s === "busy" ? 0.5 + 0.5 * Math.abs(Math.sin(t / 160)) : s === "quiet" ? 0.55 : 0.95;
    ctx.strokeStyle = bar;
    ctx.lineWidth = 1.4;
    const l = at(0.08, 0.95);
    const rr = at(0.92, 0.95);
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(rr.x, rr.y);
    ctx.stroke();
    // Las rejillas del costado
    const F = iso(x + w, y);
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = "#a9b5c8";
    ctx.lineWidth = 0.6;
    for (let r = 0; r < 6; r++) {
      const v = (0.15 + r * 0.12) * RACK_H;
      ctx.beginPath();
      ctx.moveTo(F.x + 2, F.y - v + 1);
      ctx.lineTo(E.x - 2, E.y - v - 1);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Los colores de una consulta (cian) y de una devolución (naranja), y el de lo resuelto. */
const LINK_COLOR = { question: "#3ee6f0", return: "#ff9f43", done: "#4ade80" } as const;

/** Dónde nace el hilo de un puesto: sobre el escritorio, a la altura de los monitores. */
const linkEnd = (world: OfficeWorld, role: string | null, who: Actor | null = null): Pt | null => {
  if (!role) {
    const r = world.room.rack;
    const p = iso(r.x - 0.6, r.y - 0.6);
    return { x: p.x, y: p.y - RACK_H * 0.8 };
  }
  const a = who ?? world.actors.find((x) => x.role === role && !x.away) ?? world.actors.find((x) => x.role === role);
  if (!a) return null;
  const d = world.desks[a.desk];
  const p = iso(d.x + 1, d.y + 1.15);
  return { x: p.x, y: p.y - 26 };
};

/**
 * Las consultas sin responder y las devoluciones sin corregir (`pendingLinks`): mientras siguen pendientes,
 * - un hilo de luz en arco entre los dos puestos (de quien pregunta o devuelve, o del rack si devolvió la verificación,
 *   a quien tiene que responder o corregir), punteado, que corre, con chispas que viajan por él y su ícono en el medio
 *   («?» cian si es una consulta, «↺» naranja si es una devolución);
 * - un ícono que late sobre el agente: «?» sobre quien preguntó y espera, «↺ N» (la vuelta) sobre quien corrige.
 * Al resolverse, el hilo se pone verde y se desvanece (`LINK_DONE_MS`). Sin `shadowBlur`.
 */
function drawLinks(ctx: Ctx, world: OfficeWorld, t: number) {
  const links = pendingLinks(world);
  if (!links.length) return;
  ctx.save();
  for (const [i, l] of links.entries()) {
    // Cada punta, en el puesto del agente que hizo la consulta o al que le toca (no en el del primero de su rol)
    const a = linkEnd(world, l.from, l.from ? linkActor(world, l, "from") : null);
    const b = linkEnd(world, l.to, linkActor(world, l, "to"));
    if (!a || !b) continue;
    const fade = l.done === null ? 1 : Math.max(0, 1 - (world.t - l.done) / LINK_DONE_MS);
    const color = l.done === null ? LINK_COLOR[l.kind] : LINK_COLOR.done;
    // El arco: sube más cuanto más lejos están
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 18 - dist * 0.18 };
    const at = (u: number): Pt => ({ x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * c.x + u * u * b.x, y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * c.y + u * u * b.y });
    ctx.globalAlpha = 0.18 * fade;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
    ctx.stroke();
    ctx.globalAlpha = 0.75 * fade;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -t / 40;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Las chispas que viajan hacia quien tiene que responder o corregir
    ctx.fillStyle = color;
    for (let k = 0; k < 3; k++) {
      const u = (t / 1800 + k / 3 + i * 0.17) % 1;
      const p = at(u);
      ctx.globalAlpha = fade * (0.5 + 0.5 * Math.sin(u * Math.PI));
      ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4);
    }
    // Su ícono, en lo alto del arco
    const m = at(0.5);
    ctx.globalAlpha = fade;
    ctx.fillStyle = "#0b1120";
    ctx.beginPath();
    ctx.arc(m.x, m.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = "800 7px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(l.done !== null ? "✓" : l.kind === "question" ? "?" : "↺", m.x, m.y + 0.5);
  }
  // Los íconos sobre los agentes (solo lo pendiente; uno por agente y por tipo)
  const marks = new Map<string, { kind: "question" | "return"; round: number }>();
  for (const l of links) {
    if (l.done !== null) continue;
    // Sobre el agente de esa punta (el que preguntó, o al que le toca corregir), no sobre el primero de su rol
    const who = l.kind === "question" ? (l.from ? linkActor(world, l, "from") : null) : linkActor(world, l, "to");
    if (!who || who.away) continue;
    const key = `${who.key}:${l.kind}`;
    const was = marks.get(key);
    if (!was || l.round > was.round) marks.set(key, { kind: l.kind, round: l.round });
  }
  let n = 0;
  for (const [key, mk] of marks) {
    const actorKey = key.slice(0, key.lastIndexOf(":"));
    const a = world.actors.find((x) => x.key === actorKey);
    if (!a) continue;
    const p = iso(a.x, a.y);
    const beat = 0.5 + 0.5 * Math.sin(t / 300 + n++);
    const color = LINK_COLOR[mk.kind];
    const text = mk.kind === "question" ? "?" : mk.round > 1 ? `↺${mk.round}` : "↺";
    const x = p.x + (mk.kind === "question" ? 12 : -12);
    const y = p.y - 50 - beat * 2;
    ctx.font = "800 7px ui-sans-serif, system-ui, sans-serif";
    const w = Math.max(11, ctx.measureText(text).width + 6);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#0b1120";
    roundRect(ctx, x - w / 2, y - 5.5, w, 11, 5.5);
    ctx.fill();
    ctx.globalAlpha = 0.6 + 0.4 * beat;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
  }
  ctx.restore();
}

/** La onda en el piso del puesto que recibe una consulta (cian) o una devolución (naranja): dos anillos que se abren. */
function drawRipples(ctx: Ctx, world: OfficeWorld) {
  if (!world.ripples) return;
  ctx.save();
  for (const [k, r] of Object.entries(world.ripples)) {
    const d = world.desks[Number(k)];
    if (!d) continue;
    const c = iso(d.x + 1, d.y + 1.15);
    const color = LINK_COLOR[r.color];
    for (let j = 0; j < 2; j++) {
      const p = (world.t - r.start) / RIPPLE_MS - j * 0.25;
      if (p < 0 || p > 1) continue;
      ctx.globalAlpha = 0.9 * (1 - p);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 - p;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 10 + p * 34, 5 + p * 17, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Dónde quedan las manos de quien lleva una carpeta, en píxeles de arte desde el punto del piso (`x` a la derecha, `y`
 * hacia arriba; espejado, `x` cambia de signo). Lo informa Blender al sacar esa fila («AGARRE», en
 * `art/blender/persona.py`): si se cambia la pose, se cambian estos números.
 */
const HOLD = { x: -7, y: 22 };

/** Vos: una persona más, de saco, con las mismas animaciones que el equipo. */
function drawBoss(ctx: Ctx, world: OfficeWorld, v: Pt, t: number, suit: number | null = null) {
  const light = LIGHT;
  if (!light) return;
  const b = world.boss;
  // Su rato libre es en la cocina: hace lo que se hace en ese lugar (el café, sentarse, jugar, comer algo)
  const rest = bossLounge(world);
  const lounging = Boolean(rest?.seated);
  const at = lounging ? rest!.spot : v;
  const p = iso(at.x, at.y);
  softShadow(ctx, p.x, p.y, 8, 4);
  if (suit !== null) {
    ctx.strokeStyle = `rgba(${hueRgb(suit)}, 0.9)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  let f = { row: 1, col: Math.floor(t / 500) % 4, flip: false };
  if (lounging && light.atlas.personas.filas.includes(14)) {
    const kf = kitchenFrame(rest!.spot, rest!.since, t, true);
    person(ctx, light, vosLook(suit), kf, p.x, p.y - kf.lift);
    return;
  }
  if (b.path.length) {
    const sx = b.dir.x - b.dir.y;
    const back = b.dir.x + b.dir.y < 0;
    f = { row: b.carrying && !back ? 5 : back ? 4 : 3, col: Math.floor(b.walkPhase / 140) % 4, flip: back ? sx < 0 : sx > 0 };
  } else if (b.anim === 7 || b.anim === 5) f = { row: 7, col: Math.floor(t / 180) % 4, flip: false };
  // Pide cambios (F16): le explica qué cambiar, moviendo las manos (la charla parada; sin esa fila, la mano levantada)
  else if (b.anim === 6) f = { row: light.atlas.personas.filas.includes(13) ? 13 : 6, col: Math.floor(t / 420) % 4, flip: false };
  else if (b.anim === 8 || b.anim === 9 || bossRow(world, [9]) === 9) f = { row: 6, col: Math.floor(t / 400) % 4, flip: false };
  else if (b.carrying) f = { row: 5, col: 0, flip: false };
  // En el archivador, con un cajón abierto: de espaldas, estirando las manos
  if (!b.path.length && world.cabinet && world.cabinet.by === "vos" && world.cabinet.until > t && light.atlas.personas.filas.includes(14)) f = { row: 14, col: Math.floor((t - world.cabinet.since) / 350) % 4, flip: true };
  // En la sala de reuniones, en la cabecera, junto a la pantalla: habla moviendo las manos, mirando hacia la mesa
  // (espejado: el dibujo mira abajo a la izquierda y la mesa le queda abajo a la derecha)
  else if (light.atlas.personas.filas.includes(13) && Math.hypot(b.x - meetingRoomOf(world).host.x, b.y - meetingRoomOf(world).host.y) < 0.2) f = { row: 13, col: Math.floor(t / 420) % 4, flip: true };
  // En la videollamada: sentado a la mesa como en un escritorio (la misma pose de los que trabajan: casi de espaldas,
  // de frente a la mesa), mirando su notebook y tecleando; la pantalla de la llamada le queda a un costado. Teclea más
  // rápido cuando escribe (cuando sale lo que dice)
  const call = !b.path.length && onCall(world) && Math.hypot(b.x - callSeat(world).x, b.y - callSeat(world).y) < 0.2;
  if (call) {
    const typing = Boolean(b.say && b.say.until > world.t);
    f = { row: 2, col: Math.floor(t / (typing ? 160 : 520)) % 4, flip: false };
    drawCallLaptop(ctx, world, t);
  }
  person(ctx, light, vosLook(suit), f, p.x, p.y);
  if (b.carrying) heldFolder(ctx, p.x + (f.row === 5 ? (f.flip ? -HOLD.x : HOLD.x) : 9), p.y - (f.row === 5 ? HOLD.y : 22), b.carrying, t);
}

/** La notebook de Vos en la videollamada: abierta sobre la mesa, adelante de su silla, con la pantalla encendida. */
function drawCallLaptop(ctx: Ctx, world: OfficeWorld, t: number) {
  const s = callSeat(world);
  // (sobre la mesa, justo adelante de su silla, a la altura de la tabla: la pantalla le queda de frente)
  const o = iso(s.x, s.y - 0.72);
  const top = 15;
  const at = (dx: number, dy: number, z: number) => ({ x: o.x + (dx - dy) * 16, y: o.y + (dx + dy) * 8 - z * 19.6 - top });
  const quad = (pts: { x: number; y: number }[], fill: string, stroke?: string) => {
    ctx.beginPath();
    pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
  };
  ctx.save();
  // La base (el teclado), apoyada en la mesa
  quad([at(-0.2, -0.14, 0), at(0.2, -0.14, 0), at(0.2, 0.14, 0), at(-0.2, 0.14, 0)], "#c9d1de", "rgba(40, 52, 80, 0.45)");
  quad([at(-0.16, -0.08, 0.005), at(0.16, -0.08, 0.005), at(0.16, 0.08, 0.005), at(-0.16, 0.08, 0.005)], "#9aa6ba");
  // La tapa, abierta hacia atrás (del lado de la pantalla de la sala), con su pantalla encendida mirando a Vos
  quad([at(-0.2, -0.14, 0), at(0.2, -0.14, 0), at(0.24, -0.16, 0.3), at(-0.16, -0.16, 0.3)], "#3a4458", "rgba(20, 28, 48, 0.6)");
  const glow = 0.75 + 0.25 * Math.sin(t / 700);
  quad([at(-0.17, -0.145, 0.03), at(0.17, -0.145, 0.03), at(0.205, -0.158, 0.27), at(-0.135, -0.158, 0.27)], `rgba(78, 140, 245, ${glow})`);
  ctx.restore();
}

/**
 * Sobre el archivador (para el juego, «la mesa»): el informe final cuando está (una hoja de luz que gira despacio;
 * tocándola se lee). Las carpetas de la orden quedan guardadas adentro: no se ven.
 */
function drawTable(ctx: Ctx, world: OfficeWorld, b: { x: number; y: number; w: number; h: number }, t: number) {
  const { cx, bottom } = anchor(b.x, b.y, b.w, b.h);
  if (world.table.report) {
    // El informe: una hoja de luz con renglones
    const y = bottom - tableStack(world) - 10 + Math.sin(t / 700) * 2;
    const w = 16 * (0.75 + 0.25 * Math.abs(Math.cos(t / 1400)));
    ctx.save();
    ctx.fillStyle = "rgba(124, 243, 255, 0.22)";
    ctx.strokeStyle = "rgba(124, 243, 255, 0.9)";
    ctx.lineWidth = 0.6;
    ctx.fillRect(cx - w / 2, y - 10, w, 20);
    ctx.strokeRect(cx - w / 2, y - 10, w, 20);
    ctx.fillStyle = "rgba(216, 251, 255, 0.85)";
    for (let i = 0; i < 5; i++) ctx.fillRect(cx - w / 2 + 2, y - 7 + i * 3.5, (w - 4) * (i === 0 ? 0.6 : 0.9), 0.8);
    ctx.restore();
  }
}

/** El mapa del código (ya no se dibuja en la sala: se ve en «La sesión»; acá queda cuánto lugar ocupaba, que es a qué altura flota el informe): hasta cuánto mide de punta a punta (en píxeles de arte) y el lado máximo de un bloque. */
const MAP_SPAN = 96;
const MAP_CELL = 9;
/** A qué altura sobre el archivador quedaba la punta de adelante de la placa. */
const MAP_LIFT = 14;

/** Las medidas del mapa para `n` archivos: columnas, filas y el lado de cada bloque. */
function mapGrid(n: number) {
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  return { cols, rows, c: Math.min(MAP_CELL, MAP_SPAN / (cols + rows)) };
}

/** Los bloques del mapa de este cuadro (lo piden el dibujo, los carteles y el toque: se arma una sola vez). */
const mapCache = new WeakMap<OfficeWorld, { t: number; files: OfficeWorld["files"]; n: number; blocks: CodeBlock[] }>();
function mapBlocks(world: OfficeWorld): CodeBlock[] {
  const was = mapCache.get(world);
  const n = world.files ? Object.keys(world.files).length : 0;
  if (was && was.t === world.t && was.files === world.files && was.n === n) return was.blocks;
  const blocks = codeMap(world);
  mapCache.set(world, { t: world.t, files: world.files, n, blocks });
  return blocks;
}

/**
 * Cuánto ocupa lo que flota sobre el archivador, en píxeles de arte desde su base (con la medida que tenía el mapa del
 * código cuando se dibujaba encima: así el informe no cambió de lugar). Arriba de eso van la hoja del informe y los carteles (`drawTable`, `drawLabels`, `hitOffice`).
 */
export function tableStack(world: OfficeWorld): number {
  const n = mapBlocks(world).length;
  if (!n) return 46;
  const { cols, rows, c } = mapGrid(n);
  return 30 + MAP_LIFT + ((cols + rows) * c) / 2 + c * 2.4 + 2;
}

/** A qué altura van los tubos (el techo) y desde dónde salen en cada puesto (arriba de las pantallas). */
const TUBE_TOP = 92;
const TUBE_LOW = 40;

/**
 * Los tubos neumáticos de luz: mientras viaja una cápsula, se enciende un tubo que sube del puesto de quien la manda,
 * cruza por el techo en arco y baja al de quien la recibe; la cápsula brillante lo recorre con una estela. El tubo
 * aparece solo durante el viaje (si quedaran todos dibujados, el techo sería una maraña).
 */
// ── La aspiradora ────────────────────────────────────────────────────────────────────────────────────────────────

/** Su base, en el rincón de adelante. */
function drawDock(ctx: Ctx, world: OfficeWorld) {
  const p = iso(dockOf(world).x, dockOf(world).y);
  lightPiece(ctx, LIGHT, "dock-limpieza", p.x, p.y);
}

/** Cuánto tarda en caer un fragmento, y cuánto dura el anillo que deja al tocar el piso. */
const SHARD_FALL_MS = 520;
const SHARD_LAND_MS = 240;

/**
 * Un fragmento de datos: una plaquita chata con canto, girada (la vista es isométrica: se aplasta a la mitad), con su
 * resplandor en el piso, un borde claro y un destello cada tanto. (x, y) es su centro; `z`, a qué altura va.
 */
function drawShard(ctx: Ctx, x: number, y: number, rot: number, color: string, t: number, z = 0, size = 1, alpha = 1) {
  const seed = rot * 7.3;
  ctx.save();
  // La luz que tira al piso (más chica y tenue cuanto más alto va)
  const near = 1 / (1 + z / 10);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha * (0.2 + 0.07 * Math.sin(t / 600 + seed)) * near;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y + 0.5, 8 * size * near, 4 * size * near, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  const face = (dy: number, draw: () => void) => {
    ctx.save();
    ctx.translate(x, y - z + dy);
    ctx.scale(size, 0.5 * size);
    ctx.rotate(rot);
    draw();
    ctx.restore();
  };
  ctx.globalAlpha = alpha;
  // El canto: la misma plaquita un poco más abajo, oscurecida
  face(1.5 * size, () => {
    ctx.fillStyle = color;
    ctx.fillRect(-3.5, -2.5, 7, 5);
    ctx.fillStyle = "rgba(4, 8, 18, 0.6)";
    ctx.fillRect(-3.5, -2.5, 7, 5);
  });
  face(0, () => {
    ctx.fillStyle = color;
    ctx.fillRect(-3.5, -2.5, 7, 5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fillRect(-3.5, -2.5, 7, 1);
    ctx.fillStyle = "rgba(4, 8, 18, 0.35)";
    ctx.fillRect(-2.2, 0.2, 3, 0.9);
    ctx.fillRect(1.4, 0.2, 1, 0.9);
  });
  // El destello: una estrellita en una punta, un instante cada varios segundos
  const g = (t / 1000 + seed) % 4.5;
  if (g < 0.3) {
    const k = Math.sin((g / 0.3) * Math.PI);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha * k;
    ctx.fillStyle = "#ffffff";
    const sx = x + Math.cos(rot) * 2.5 * size;
    const sy = y - z - 1 + Math.sin(rot) * 1.2 * size;
    ctx.fillRect(sx - 2.5 * k, sy - 0.4, 5 * k, 0.8);
    ctx.fillRect(sx - 0.4, sy - 2.5 * k, 0.8, 5 * k);
  }
  ctx.restore();
}

/**
 * Los fragmentos de datos que deja una tarea cerrada: caen girando (de a uno), quedan brillando en el piso y, cuando
 * la aspiradora los barre, van en espiral hacia ella achicándose (después sale la chispa al pizarrón: `drawSparks`).
 */
function drawScraps(ctx: Ctx, world: OfficeWorld) {
  const t = world.t;
  for (const s of world.scraps ?? []) {
    const p = iso(s.x, s.y);
    // Cada uno cae un poco después que el anterior (el orden sale de su giro, que es fijo)
    const age = s.born === undefined ? Infinity : t - s.born - (s.rot / Math.PI) * 260;
    if (age < 0) continue;
    const k = Math.min(1, age / SHARD_FALL_MS);
    const up = (1 - k) * (1 - k);
    drawShard(ctx, p.x, p.y, s.rot + up * 5, s.color, t, up * 30, 1, Math.min(1, k * 4));
    // Al tocar el piso: un anillo que se abre
    const land = (age - SHARD_FALL_MS) / SHARD_LAND_MS;
    if (land >= 0 && land < 1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.7 * (1 - land);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 4 + land * 8, 2 + land * 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Los fragmentos que se está tragando la aspiradora: se levantan del piso y dan una vuelta y media alrededor de ella,
 * cada vez más cerca y más chicos, con su estela. Van por encima de todo: si no, la aspiradora los tapa.
 */
function drawSucked(ctx: Ctx, world: OfficeWorld) {
  const t = world.t;
  for (const k of world.sparks ?? []) {
    if (!k.from || t >= k.start) continue;
    const q = Math.min(1, Math.max(0, 1 - (k.start - t) / SUCK_MS));
    let dx = k.from.x - k.x;
    let dy = k.from.y - k.y;
    // El que estaba justo debajo de ella igual hace su vuelta
    const d = Math.hypot(dx, dy);
    if (d < 0.8) [dx, dy] = d < 0.01 ? [0.8, 0] : [(dx / d) * 0.8, (dy / d) * 0.8];
    const at = (v: number) => {
      const turn = v * Math.PI * 3;
      const r = (1 - v) ** 1.3;
      const p = iso(k.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) * r, k.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) * r);
      return { x: p.x, y: p.y, z: Math.sin(Math.min(1, v * 1.4) * Math.PI * 0.5) * 9 + Math.sin(v * Math.PI) * 5 };
    };
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = k.color;
    for (let i = 6; i >= 1; i--) {
      const g = at(Math.max(0, q - i * 0.035));
      ctx.globalAlpha = 0.5 - i * 0.07;
      ctx.beginPath();
      ctx.arc(g.x, g.y - g.z, 1.5 - i * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    const p = at(q);
    drawShard(ctx, p.x, p.y, (k.rot ?? 0) + q * 9, k.color, t, p.z, 1 - q * 0.6, 1);
  }
}

/**
 * La aspiradora: despierta (sus cepillos giran mientras anda o barre), dormida en su base (con sus «z») o contenta
 * cuando termina. El dibujo mira abajo a la izquierda; hacia la derecha, espejado.
 */
function drawCleaner(ctx: Ctx, world: OfficeWorld, t: number) {
  const light = LIGHT;
  if (!light) return;
  const c = cleanerOf(world);
  const p = iso(c.x, c.y);
  const moving = c.path.length > 0;
  const sx = c.dir.x - c.dir.y;
  // Barriendo, va y viene un poquito; contenta, salta
  const dx = !moving && c.mode === "sweep" ? Math.sin(t / 70) * 0.8 : 0;
  const dy = !moving && c.mode === "happy" ? -Math.abs(Math.sin(t / 160)) * 3 : 0;
  const busy = moving || c.mode === "sweep";
  const name = c.mode === "happy" ? "aspiradora-feliz" : c.mode === "dock" ? "aspiradora-dormida" : busy && Math.floor(t / 110) % 2 ? "aspiradora-2" : "aspiradora";
  const x = p.x + dx;
  const y = p.y + dy - (c.mode === "dock" ? 1 : 0);
  softShadow(ctx, p.x, p.y + 1, 8, 4, 0.14);
  // (anda hacia donde va)
  lightPiece(ctx, light, name, x, y, moving ? sx > 0 : c.mode === "sweep" && Math.floor(t / 520) % 2 === 1);
  if (c.mode === "dock") {
    ctx.save();
    ctx.fillStyle = "#6f86b8";
    ctx.font = "600 5px ui-sans-serif, system-ui, sans-serif";
    const k = (t / 1600) % 1;
    ctx.globalAlpha = 1 - k;
    ctx.fillText("z", x + 6 + k * 3, y - 8 - k * 7);
    ctx.restore();
  }
}

/** Las chispas de lo barrido: vuelan en arco del piso a la columna «Hechas» del pizarrón y se apagan con un destello. */
function drawSparks(ctx: Ctx, world: OfficeWorld, t: number) {
  if (!world.sparks?.length) return;
  const board = world.room.wall.find((w) => w.kind === "board");
  if (!board) return;
  // La columna «Hechas» (la tercera de cuatro, ver `drawBoard`), a media altura del pizarrón
  const box = itemBox(board);
  const u = box.w * (0.06 + 0.22 * 2.5);
  const end = { x: box.bx + u, y: box.by - box.h + box.dir * u + box.h * 0.5 };
  ctx.save();
  for (const k of world.sparks) {
    // Todavía lo está tragando la aspiradora (lo dibuja `drawScraps`)
    if (t < k.start) continue;
    const q = Math.min(1, (t - k.start) / SPARK_MS);
    const from = iso(k.x, k.y);
    const at = (v: number) => {
      const e = v * v * (3 - 2 * v);
      return { x: from.x + (end.x - from.x) * e, y: from.y + (end.y - from.y) * e - Math.sin(v * Math.PI) * 40 };
    };
    if (q >= 0.92) {
      // El destello al llegar
      const r = 2 + (q - 0.92) * 60;
      ctx.globalAlpha = Math.max(0, 1 - (q - 0.92) / 0.08);
      ctx.strokeStyle = "#8be0a4";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(end.x, end.y, r, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    for (let i = 4; i >= 0; i--) {
      const s = at(Math.max(0, q - i * 0.03));
      ctx.globalAlpha = i === 0 ? 1 : 0.5 - i * 0.1;
      ctx.fillStyle = i === 0 ? "#ffffff" : k.color;
      ctx.shadowColor = "#8be0a4";
      ctx.shadowBlur = i === 0 ? 6 : 0;
      ctx.fillRect(s.x - 1, s.y - 1, i === 0 ? 2.4 : 2, i === 0 ? 2.4 : 2);
    }
  }
  ctx.restore();
}

function drawTubes(ctx: Ctx, world: OfficeWorld, t: number) {
  for (const c of world.tubes ?? []) {
    const a = world.desks[c.from];
    const b = world.desks[c.to];
    if (!a || !b) continue;
    const A = iso(a.x + 1, a.y + 1);
    const B = iso(b.x + 1, b.y + 1);
    const a0 = { x: A.x, y: A.y - TUBE_LOW };
    const a1 = { x: A.x, y: A.y - TUBE_TOP };
    const b1 = { x: B.x, y: B.y - TUBE_TOP };
    const b0 = { x: B.x, y: B.y - TUBE_LOW };
    const ctl = { x: (a1.x + b1.x) / 2, y: Math.min(a1.y, b1.y) - 26 };
    const age = t - c.start;
    // Se enciende rápido al salir y se apaga después de que llegó
    const alpha = Math.min(1, age / 200) * (age > c.ms ? Math.max(0, 1 - (age - c.ms) / TUBE_FADE_MS) : 1);
    if (alpha <= 0) continue;
    const color = c.carry === "question" ? "#3ee6f0" : CARRY_COLOR[c.carry];
    // El punto del recorrido en `k` (0 → 1): sube (15 %), cruza por el arco (70 %) y baja (15 %)
    const at = (k: number) => {
      if (k < 0.15) {
        const u = k / 0.15;
        return { x: a0.x, y: a0.y + (a1.y - a0.y) * u };
      }
      if (k > 0.85) {
        const u = (k - 0.85) / 0.15;
        return { x: b1.x, y: b1.y + (b0.y - b1.y) * u };
      }
      const u = (k - 0.15) / 0.7;
      const m = 1 - u;
      return { x: m * m * a1.x + 2 * m * u * ctl.x + u * u * b1.x, y: m * m * a1.y + 2 * m * u * ctl.y + u * u * b1.y };
    };
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.quadraticCurveTo(ctl.x, ctl.y, b1.x, b1.y);
      ctx.lineTo(b0.x, b0.y);
    };
    // El tubo: vidrio ancho y tenue, con dos filos de luz (los bordes del tubo) que brillan
    path();
    ctx.strokeStyle = `rgba(62, 230, 240, ${0.2 * alpha})`;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.shadowColor = "rgba(62, 230, 240, 0.9)";
    ctx.shadowBlur = 6;
    path();
    ctx.strokeStyle = `rgba(160, 248, 255, ${0.85 * alpha})`;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Las bocas del tubo en cada puesto
    for (const p of [a0, b0]) ellipse(ctx, p.x, p.y, 3.2, 1.4, "#7cf3ff", 0.6 * alpha);
    // La cápsula y su estela (con un arranque y una llegada más suaves)
    const k = Math.min(1, age / c.ms);
    if (k < 1) {
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      for (let i = 6; i >= 1; i--) {
        const q = at(Math.max(0, e - i * 0.018));
        ellipse(ctx, q.x, q.y, 1.6, 1.6, color, (0.35 * (7 - i)) / 7);
      }
      const p = at(e);
      ellipse(ctx, p.x, p.y, 7, 7, color, 0.35);
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.fillStyle = color;
      roundRect(ctx, p.x - 3.4, p.y - 2.3, 6.8, 4.6, 2.3);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(p.x - 1.6, p.y - 1.1, 2.2, 0.8);
      if (c.carry === "question") {
        ctx.fillStyle = "#04212a";
        ctx.font = "700 3px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("?", p.x + 0.6, p.y + 0.3);
      }
    } else {
      // Llegó: un destello en la boca del puesto que la recibe
      ellipse(ctx, b0.x, b0.y, 6 * (1 + (age - c.ms) / TUBE_FADE_MS), 3, color, alpha * 0.6);
    }
    ctx.restore();
  }
}

/** La alarma de consumo: una luz roja que gira sobre el puesto (F19). */
function drawAlarm(ctx: Ctx, d: { x: number; y: number }, t: number) {
  const p = iso(d.x + 1, d.y + 1);
  const y = p.y - 44;
  ctx.save();
  ctx.fillStyle = "#7a1010";
  ctx.fillRect(p.x - 2.5, y, 5, 3);
  const a = t / 140;
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = "#ff3b3b";
  ctx.beginPath();
  ctx.moveTo(p.x, y);
  ctx.arc(p.x, y, 26, a, a + 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = Math.floor(t / 200) % 2 ? "#ff6b6b" : "#ff2020";
  ctx.beginPath();
  ctx.arc(p.x, y, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** El paquete de la entrega que vuela por la ventana: hacia afuera (sale) o hacia adentro (volvió con cambios). */
function drawFlight(ctx: Ctx, world: OfficeWorld, t: number) {
  const f = world.flight;
  if (!f) return;
  const k = Math.min(1, (t - f.start) / FLIGHT_MS);
  const { inside, outside } = windowSpots(world);
  const [a, b] = f.out ? [inside, outside] : [outside, inside];
  const x = a.x + (b.x - a.x) * k;
  const y = a.y + (b.y - a.y) * k;
  const p = iso(x, y);
  const z = 30 + Math.sin(k * Math.PI) * 14;
  // La estela
  ctx.save();
  for (let i = 1; i <= 5; i++) {
    const kk = Math.max(0, k - i * 0.04);
    const q = iso(a.x + (b.x - a.x) * kk, a.y + (b.y - a.y) * kk);
    ctx.globalAlpha = 0.25 - i * 0.04;
    ctx.fillStyle = f.out ? "#b48cff" : "#ff9f43";
    ctx.beginPath();
    ctx.arc(q.x, q.y - 30 - Math.sin(kk * Math.PI) * 14, 3 - i * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawFolder(ctx, p.x, p.y - z, f.out ? "package" : "back", t);
}

/**
 * Un agente: una persona vestida como la eligieron (`lookFor`), con el cuadro según lo que hace (ver `frameOf`). Al
 * cambiar de herramienta usa el ascensor: entra caminando por la puerta, no se lo ve mientras el ascensor baja y vuelve
 * a subir, y sale caminando. (Una copia que llega o se va, aparece o se desvanece frente a la puerta abierta.)
 */
function drawAgent(ctx: Ctx, world: OfficeWorld, a: Actor, t: number, seated: boolean, selected: boolean) {
  if (a.away) return;
  const p = iso(a.x, a.y);
  // Una copia en paralelo aparece de a poco y se desvanece al terminar
  const fading = a.fade !== null ? Math.max(0, 1 - (t - a.fade) / FADE_MS) : 1;
  const born = a.spawn !== null ? Math.min(1, (t - a.spawn) / FADE_MS) : 1;
  // En el ascensor: cuánto va del viaje (0 a 1)
  const bk = a.beam != null && t - a.beam < BEAM_MS ? (t - a.beam) / BEAM_MS : null;
  const trip = bk === null ? null : liftTrip(bk);
  if (trip?.hidden) return;
  ctx.save();
  ctx.globalAlpha = Math.min(born, fading);
  let at = p;
  let force: { row: number; col: number; flip: boolean } | null = null;
  if (trip && trip.inside > 0) {
    at = iso(a.x, a.y - LIFT_DOOR.walk * trip.inside);
    // Pasada la puerta, solo se ve lo que deja ver el vano
    if (trip.inside > 0.7) {
      const [x0, x1] = liftOpening();
      const b0 = iso(x0, LIFT_DOOR.y);
      const b1 = iso(x1, LIFT_DOOR.y);
      ctx.beginPath();
      ctx.moveTo(b0.x, b0.y + 3);
      ctx.lineTo(b1.x, b1.y + 3);
      ctx.lineTo(b1.x, b1.y - LIFT_DOOR.h);
      ctx.lineTo(b0.x, b0.y - LIFT_DOOR.h);
      ctx.closePath();
      ctx.clip();
    }
    // Entrando, de espaldas; saliendo, de frente; adentro, parado mirando hacia la sala
    force = trip.inside >= 1 ? { row: 1, col: Math.floor(t / 500) % 4, flip: false } : { row: bk! < 0.5 ? 4 : 3, col: Math.floor(t / 140) % 4, flip: false };
  }
  drawAgentBody(ctx, world, a, t, seated, selected, at, force);
  ctx.restore();
}

/** Un color `#rrggbb` con transparencia (0 a 1), para los degradés de luz. */
const glowOf = (color: string, alpha: number) =>
  color + Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, "0");

/** El cuerpo de un agente en `p`: se apoya en el piso con su sombra, con lo que lleva en las manos y la carta que acaba de usar. `force`: el cuadro que va sí o sí (en el ascensor). */
function drawAgentBody(ctx: Ctx, world: OfficeWorld, a: Actor, t: number, seated: boolean, selected: boolean, p: Pt, force: { row: number; col: number; flip: boolean } | null = null) {
  const light = LIGHT;
  if (!light) return;
  softShadow(ctx, p.x, p.y, 8, 4);
  if (selected) {
    ctx.strokeStyle = "rgba(246, 201, 69, 0.95)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Descansando en la cocina: lo que se hace en ese lugar (y si tiene a alguien al lado, charlan de a uno)
  const rest = kitchenAt(world, a);
  const mate = rest && rest.spot.mate !== undefined ? world.actors.some((x) => x !== a && kitchenAt(world, x)?.index === rest.spot.mate) : false;
  const kf = rest && light.atlas.personas.filas.includes(14) ? kitchenFrame(rest.spot, rest.since, t, !mate) : null;
  // (un arte anterior, sin la animación de jugar: como si escribiera, que también es de espaldas)
  if (kf?.row === 15 && !light.atlas.personas.filas.includes(15)) kf.row = 2;
  // Sentado en la sala de reuniones: de frente (con su taza) del lado del fondo, de espaldas del lado de adelante
  // En el archivador, con un cajón abierto: de espaldas, estirando las manos
  if (!force && world.cabinet && world.cabinet.by === a.key && world.cabinet.until > t && !a.path.length && light.atlas.personas.filas.includes(14) && Math.hypot(a.x - cabinetOf(world).spot.x, a.y - cabinetOf(world).spot.y) < 0.2)
    force = { row: 14, col: Math.floor((t - world.cabinet.since) / 350) % 4, flip: true };
  // En el rack (verificando o integrando): de espaldas, con los pies quietos, tocando los equipos. Lo que traía ya está
  // adentro del rack: no lo sigue sosteniendo (antes «caminaba» en el lugar con la carpeta en las manos)
  const racking = !force && !kf && !a.path.length && isAtRack(world, a) && Math.hypot(a.x - a.meeting!.x, a.y - a.meeting!.y) < 0.2 && light.atlas.personas.filas.includes(16);
  if (racking) force = { row: 16, col: Math.floor((t + hash(a.key) * 53) / 520) % 4, flip: false };
  const meet = force || kf ? null : meetingSeatAt(world, a);
  const mf = meet ? { row: meet.side === "far" && light.atlas.personas.filas.includes(12) ? 12 : 2, col: Math.floor((t + hash(a.key) * 37) / 700) % 4, flip: false } : null;
  const f = force ?? kf ?? mf ?? frameOf(a, t, seated, light.atlas.personas.filas);
  if (f) person(ctx, light, lookFor(world, a.role), f, p.x, p.y - (kf?.lift ?? 0));
  if (rest && mate && (Math.floor(t / 2600) + (rest.index < rest.spot.mate! ? 0 : 1)) % 2 === 0) chatDots(ctx, p.x + (kf?.flip ? -7 : 7), p.y - 50 - (kf?.lift ?? 0), t);
  if (racking) {
    // (nada en las manos)
  } else if (a.carrying && f?.row === 5) heldFolder(ctx, p.x + (f.flip ? -HOLD.x : HOLD.x), p.y - HOLD.y, a.carryKind, t);
  else if (a.carrying && seated) drawFolder(ctx, p.x + 14, p.y - 1, a.carryKind, t);
  // (parado sin la pose de llevarla —en la cocina, en una reunión, en el archivador—: no se dibuja; una carpeta
  // flotando al lado del cuerpo se veía como un cartel pegado)
  else if (a.cup && a.cup > t) drawCup(ctx, p.x + 8, p.y - 20, t);
  if (a.cardFx && t - a.cardFx.t < CARD_FX_MS && t >= a.cardFx.t) drawCardFx(ctx, p.x + CARD_AT.x, p.y + CARD_AT.y, a.cardFx.kind, (t - a.cardFx.t) / CARD_FX_MS, t);
}

/** Dónde aparece la carta usada, desde el punto del piso del agente (a la izquierda de su cabeza), y su color. */
const CARD_AT = { x: -17, y: -40 };
const CARD_COLOR = { poder: "#b48cff", objeto: "#5ef2a0" } as const;

/**
 * Una carta chica que el agente «juega»: salta desde su cuerpo, queda flotando con un resplandor y unas chispas, y se
 * apaga subiendo. `k`: de 0 a 1, cuánto pasó de su tiempo. (x, y) es su centro. Su nombre lo escribe `drawLabels`.
 */
function drawCardFx(ctx: Ctx, x: number, y: number, kind: "poder" | "objeto", k: number, t: number) {
  const color = CARD_COLOR[kind];
  const pop = Math.min(1, k / 0.1);
  // Entra pasándose un poco de tamaño y vuelve; al final se va para arriba, apagándose
  const size = pop < 1 ? pop * (1.35 - 0.35 * pop) : 1;
  const out = Math.max(0, (k - 0.82) / 0.18);
  const alpha = Math.min(1, pop * 1.5) * (1 - out);
  const cy = y + (1 - pop) * 14 - out * 8 + Math.sin(t / 380) * 1.2;
  const W = 13 * size;
  const H = 18 * size;
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(Math.sin(t / 520) * 0.07 - 0.1 * (1 - pop));
  // El resplandor
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 17 * size);
  g.addColorStop(0, glowOf(color, 0.5 * alpha));
  g.addColorStop(1, glowOf(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 17 * size, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  // La carta: fondo oscuro, borde de su color y una franja arriba
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#060b16";
  ctx.fillRect(-W / 2, -H / 2, W, H);
  ctx.fillStyle = glowOf(color, 0.3);
  ctx.fillRect(-W / 2, -H / 2, W, H * 0.2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.strokeRect(-W / 2, -H / 2, W, H);
  ctx.fillStyle = color;
  if (kind === "poder") {
    // Un destello de cuatro puntas
    const r = 4.2 * size;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const d = i % 2 ? r * 0.32 : r;
      ctx.lineTo(Math.cos(a) * d, 1.5 * size + Math.sin(a) * d);
    }
    ctx.fill();
  } else {
    // Una cajita con su manija
    ctx.fillRect(-3.6 * size, -0.5 * size, 7.2 * size, 5.4 * size);
    ctx.fillStyle = "#060b16";
    ctx.fillRect(-3.6 * size, 1.3 * size, 7.2 * size, 0.9 * size);
    ctx.strokeRect(-1.6 * size, -2.4 * size, 3.2 * size, 2 * size);
  }
  // Las chispas del principio
  if (k < 0.3) {
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.4;
      const d = 8 + (k / 0.3) * 12;
      ctx.globalAlpha = alpha * (1 - k / 0.3);
      ctx.fillRect(Math.cos(a) * d - 0.6, Math.sin(a) * d - 0.6, 1.2, 1.2);
    }
  }
  ctx.restore();
}

/** Una taza de café humeante, con la base en (x, y). */
function drawCup(ctx: Ctx, x: number, y: number, t: number) {
  ctx.save();
  ctx.fillStyle = "#f4f1e6";
  ctx.fillRect(x - 2.5, y - 5, 5, 5);
  ctx.fillStyle = "#6b4a2b";
  ctx.fillRect(x - 2, y - 5, 4, 1);
  ctx.strokeStyle = "#f4f1e6";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x + 3, y - 2.6, 1.4, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  // El vapor
  ctx.strokeStyle = "rgba(230, 240, 255, 0.55)";
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 2; i++) {
    const k = ((t / 900 + i * 0.5) % 1);
    ctx.globalAlpha = 1 - k;
    ctx.beginPath();
    ctx.moveTo(x - 1 + i * 2, y - 6 - k * 6);
    ctx.quadraticCurveTo(x + (i ? 1 : -1) * 1.5, y - 8 - k * 6, x - 1 + i * 2, y - 10 - k * 6);
    ctx.stroke();
  }
  ctx.restore();
}

// ── El ascensor de la oficina: una puerta de ascensor en la pared, que se abre y se cierra ──────────────────────────────
// Quien cambia de herramienta va hasta la puerta, entra, la puerta se cierra, el ascensor baja y vuelve a subir (se ve
// en el indicador de arriba), la puerta se abre y sale. Todo sale del tiempo del viaje (`a.beam`, que dura `BEAM_MS`).

/** Arranca y frena suave (0 a 1). */
const soft = (x: number) => x * x * (3 - 2 * x);

/** La puerta, sobre la pared del fondo (la de y = 0): entre qué X, a qué distancia de la pared, su alto y el ancho del marco (píxeles), y cuánto camina quien entra. */
const LIFT_DOOR = { x0: 3.05, x1: 4.95, y: 0.08, h: 48, frame: 3, walk: 1.15 };
/** Entre qué X queda el vano (lo que dejan libre las jambas). */
const liftOpening = (): [number, number] => [LIFT_DOOR.x0 + LIFT_DOOR.frame / 16, LIFT_DOOR.x1 - LIFT_DOOR.frame / 16];

/**
 * Un momento del viaje (`k`: de 0 a 1): cuánto está abierta la puerta, cuánto entró quien viaja (0 = parado frente a la
 * puerta, 1 = adentro), si no se lo ve (la puerta cerrada, con él adentro) y hacia dónde va el ascensor.
 */
export function liftTrip(k: number): { door: number; inside: number; hidden: boolean; dir: -1 | 0 | 1 } {
  const S = { open: 0.1, in: 0.24, close: 0.34, mid: 0.5, back: 0.66, open2: 0.76, out: 0.9 };
  const lerp = (a: number, b: number) => Math.max(0, Math.min(1, (k - a) / (b - a)));
  const door = k < S.in ? lerp(0, S.open) : k < S.back ? 1 - lerp(S.in, S.close) : k < S.out ? lerp(S.back, S.open2) : 1 - lerp(S.out, 1);
  const inside = k < S.open2 ? lerp(S.open, S.in) : 1 - lerp(S.open2, S.out);
  const hidden = k >= S.close && k <= S.back;
  return { door: soft(door), inside, hidden, dir: !hidden ? 0 : k < S.mid ? -1 : 1 };
}

/** Cómo está el ascensor ahora: cuánto está abierta la puerta y hacia dónde va (con alguien adentro). */
function liftState(world: OfficeWorld, t: number): { door: number; dir: -1 | 0 | 1; k: number } {
  const at = portalOf(world);
  let door = 0;
  let dir: -1 | 0 | 1 = 0;
  let k = 0;
  for (const a of world.actors) {
    if (a.away) continue;
    if (a.beam != null && t - a.beam < BEAM_MS) {
      const trip = liftTrip((t - a.beam) / BEAM_MS);
      door = Math.max(door, trip.door);
      if (trip.dir) {
        dir = trip.dir;
        k = (t - a.beam) / BEAM_MS;
      }
    }
    // Una copia que llega o se va por el ascensor: la puerta abierta mientras aparece o se desvanece
    const near = Math.hypot(a.x - at.x, a.y - at.y) < 1.2;
    if (near && a.spawn !== null && t - a.spawn < FADE_MS * 1.6) door = Math.max(door, soft(Math.min(1, 2.2 * (1 - (t - a.spawn) / (FADE_MS * 1.6)))));
    if (near && a.fade !== null) door = Math.max(door, soft(Math.min(1, 2.2 * (1 - (t - a.fade) / FADE_MS))));
  }
  return { door, dir, k };
}

/** La cara de la puerta como un plano de píxeles: X a lo largo de la pared, Y hacia arriba (negativo), desde el pie de la jamba izquierda. */
function onLiftWall(ctx: Ctx, draw: (w: number) => void) {
  const o = iso(LIFT_DOOR.x0, LIFT_DOOR.y);
  ctx.save();
  ctx.transform(1, 0.5, 0, 1, o.x, o.y);
  draw((LIFT_DOOR.x1 - LIFT_DOOR.x0) * 16);
  ctx.restore();
}

/** Lo que va detrás de quien viaja: la cabina (se ve con la puerta abierta) y la luz que tira sobre el piso de la sala. */
function drawLiftCabin(ctx: Ctx, world: OfficeWorld, t: number) {
  const { door } = liftState(world, t);
  const { h, frame: F } = LIFT_DOOR;
  onLiftWall(ctx, (w) => {
    // La cabina: las paredes, el fondo con su panel y su pasamanos, la luz del techo y el piso
    const wall = ctx.createLinearGradient(F, 0, w - F, 0);
    wall.addColorStop(0, "#c2cbd9");
    wall.addColorStop(0.18, "#e6ebf3");
    wall.addColorStop(0.82, "#eef2f8");
    wall.addColorStop(1, "#cbd3e0");
    ctx.fillStyle = wall;
    ctx.fillRect(F, -h, w - 2 * F, h);
    ctx.fillStyle = "#d3dbe8";
    ctx.fillRect(F + 4, -h + 5, w - 2 * F - 8, h - 12);
    ctx.fillStyle = "#f4f7fb";
    ctx.fillRect(F + 6, -h + 8, w - 2 * F - 12, 14);
    ctx.fillStyle = "#8c99ae";
    ctx.fillRect(F + 4, -19, w - 2 * F - 8, 1.6);
    ctx.fillStyle = "#fff6d0";
    ctx.fillRect(F + 3, -h + 1, w - 2 * F - 6, 2.2);
    ctx.fillStyle = "#aab5c7";
    ctx.fillRect(F, -6, w - 2 * F, 6);
  });
  // La luz de la cabina sobre el piso de la sala, mientras la puerta está abierta
  if (door > 0.02) {
    const [x0, x1] = liftOpening();
    const q = [iso(x0, LIFT_DOOR.y), iso(x1, LIFT_DOOR.y), iso(x1 + 0.25, LIFT_DOOR.y + 1.5), iso(x0 - 0.25, LIFT_DOOR.y + 1.5)];
    const g = ctx.createLinearGradient(q[0].x, q[0].y, q[3].x, q[3].y);
    g.addColorStop(0, `rgba(255, 244, 196, ${0.5 * door})`);
    g.addColorStop(1, "rgba(255, 244, 196, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    q.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Lo que va por delante de quien viaja: las dos hojas de acero (se corren hacia los costados), el marco, el indicador
 * de arriba (la flecha hacia abajo mientras baja y hacia arriba mientras vuelve; quieto, el piso) y la botonera.
 */
function drawLiftDoor(ctx: Ctx, world: OfficeWorld, t: number) {
  const { door, dir } = liftState(world, t);
  const { h, frame: F } = LIFT_DOOR;
  const busy = door > 0.01 || dir !== 0;
  onLiftWall(ctx, (w) => {
    const half = (w - 2 * F) / 2;
    const leaf = half * (1 - door);
    // Las hojas: acero cepillado, con su canto más oscuro donde se encuentran
    for (const side of [0, 1]) {
      if (leaf < 0.3) continue;
      const x = side ? w - F - leaf : F;
      const steel = ctx.createLinearGradient(x, 0, x + leaf, 0);
      steel.addColorStop(0, side ? "#aeb9ca" : "#d9e0ea");
      steel.addColorStop(0.5, "#e9eef5");
      steel.addColorStop(1, side ? "#d9e0ea" : "#aeb9ca");
      ctx.fillStyle = steel;
      ctx.fillRect(x, -h, leaf, h);
      // (un recuadro apenas marcado en cada hoja, y el canto)
      if (leaf > 5) {
        ctx.fillStyle = "rgba(120, 136, 164, 0.22)";
        ctx.fillRect(x + 2, -h + 4, leaf - 4, 0.8);
        ctx.fillRect(x + 2, -5, leaf - 4, 0.8);
      }
      ctx.fillStyle = "#7c899e";
      ctx.fillRect(side ? x : x + leaf - 0.8, -h, 0.8, h);
    }
    // El marco: las jambas, el dintel y el umbral
    ctx.fillStyle = "#8894a9";
    ctx.fillRect(0, -h - 2, F, h + 2);
    ctx.fillRect(w - F, -h - 2, F, h + 2);
    ctx.fillStyle = "#aab4c5";
    ctx.fillRect(0.8, -h - 2, 1, h + 2);
    ctx.fillRect(w - F + 0.8, -h - 2, 1, h + 2);
    ctx.fillStyle = "#6c788f";
    ctx.fillRect(-1, -h - 11, w + 2, 10);
    ctx.fillStyle = "#59647a";
    ctx.fillRect(F, -1.2, w - 2 * F, 1.2);
    // El indicador: una pantallita con la flecha (o el piso)
    const cx = w / 2;
    ctx.fillStyle = "#0f1726";
    ctx.fillRect(cx - 8, -h - 9.5, 16, 7);
    if (dir) {
      // La flecha corre hacia donde va el ascensor
      const run = ((t / 260) % 1) * 2 - 1;
      ctx.fillStyle = "#ffb23e";
      const y = -h - 6 + (dir < 0 ? run : -run) * 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 3, y - dir * -1.6);
      ctx.lineTo(cx + 3, y - dir * -1.6);
      ctx.lineTo(cx, y - dir * 1.6 - dir * 0.4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = busy ? "#5ef2a0" : "#3d4b63";
      ctx.fillRect(cx - 1, -h - 8, 2, 4);
      ctx.fillRect(cx - 2, -h - 7, 1, 1);
    }
    // La botonera, en la pared, a la derecha de la puerta: su botón se enciende cuando lo llaman
    ctx.fillStyle = "#b4bdcc";
    ctx.fillRect(w + 3, -27, 4.5, 9);
    ctx.fillStyle = "#8894a9";
    ctx.fillRect(w + 3, -27, 4.5, 1);
    ctx.fillStyle = busy ? "#ffb23e" : "#5d6b84";
    ctx.beginPath();
    ctx.arc(w + 5.25, -21.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Lo que se lleva de un lado a otro es una **tablet**: fina, oscura, con la pantalla encendida del color de lo que es
 * —una tarea (celeste), una devolución (naranja), una tarea hecha (verde), una rama (violeta), la orden (dorado), tu
 * respuesta (blanca)— y unos renglones. El paquete de la entrega es un maletín fino, con su manija; una nota o una
 * herramienta, una tablet más chica. (x, y): el centro de su base.
 *
 * Antes era una carpeta de cartón, casi del tamaño del torso de quien la llevaba: tapaba al agente y era lo único
 * «viejo» de la oficina. La tablet ocupa la mitad y el color sigue diciendo qué es.
 */
/** Cuánto mide según lo que es (1 = la de una tarea). */
const folderSize = (kind: CarryKind) => (kind === "package" ? 1.25 : kind === "note" || kind === "chip" ? 0.8 : 1);

/** Agarrada con las dos manos: (x, y) es su centro (`drawFolder` la pide por la base). */
function heldFolder(ctx: Ctx, x: number, y: number, kind: CarryKind, t: number) {
  drawFolder(ctx, x, y + 2.6 * folderSize(kind), kind, t);
}

function drawFolder(ctx: Ctx, x: number, y: number, kind: CarryKind, t: number) {
  const c = CARRY_COLOR[kind];
  const k = folderSize(kind);
  const w = 6.8 * k;
  const h = 4.8 * k;
  const r = 0.7 * k;
  const body = "#1b2436";
  const edge = "rgba(10, 16, 32, 0.75)";
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 0.4;
  const box = (bx: number, by: number, bw: number, bh: number, br: number) => {
    ctx.beginPath();
    ctx.moveTo(bx + br, by);
    ctx.lineTo(bx + bw - br, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
    ctx.lineTo(bx + bw, by + bh - br);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
    ctx.lineTo(bx + br, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
    ctx.lineTo(bx, by + br);
    ctx.quadraticCurveTo(bx, by, bx + br, by);
    ctx.closePath();
  };
  if (kind === "package") {
    // El maletín de la entrega: la manija arriba, el cuerpo oscuro y una franja de su color con el cierre
    ctx.strokeStyle = body;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-w * 0.16, -h);
    ctx.lineTo(-w * 0.16, -h - 1.2 * k);
    ctx.lineTo(w * 0.16, -h - 1.2 * k);
    ctx.lineTo(w * 0.16, -h);
    ctx.stroke();
    ctx.lineWidth = 0.4;
    box(-w / 2, -h, w, h, r);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.stroke();
    ctx.fillStyle = c;
    ctx.fillRect(-w / 2 + 0.2, -h * 0.62, w - 0.4, 1.1 * k);
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.fillRect(-0.6 * k, -h * 0.62 - 0.1, 1.2 * k, 1.3 * k);
    ctx.restore();
    return;
  }
  // El cuerpo de la tablet
  box(-w / 2, -h, w, h, r);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.stroke();
  // La pantalla encendida, de su color (late apenas: se nota que está prendida sin distraer)
  const m = 0.55 * k;
  ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t / 420);
  ctx.fillStyle = c;
  ctx.fillRect(-w / 2 + m, -h + m, w - 2 * m, h - 2 * m);
  ctx.globalAlpha = 1;
  // Los renglones de lo que lleva
  ctx.fillStyle = kind === "answer" ? "rgba(47, 111, 237, 0.7)" : "rgba(12, 22, 46, 0.5)";
  const lx = -w / 2 + m + 0.6 * k;
  const lw = w - 2 * m - 1.2 * k;
  ctx.fillRect(lx, -h + m + 0.7 * k, lw * 0.6, 0.5 * k);
  ctx.fillRect(lx, -h + m + 1.7 * k, lw, 0.5 * k);
  ctx.fillRect(lx, -h + m + 2.7 * k, lw * 0.4, 0.5 * k);
  ctx.restore();
}

/** El dron de la oficina: da vueltas por arriba y, mientras corre una verificación, se queda sobre el rack. */
function drawDrone(ctx: Ctx, world: OfficeWorld, t: number) {
  const light = LIGHT;
  if (!light) return;
  const { gx, gy, rack } = world.room;
  const busy = world.rack.state === "busy";
  const trip = world.drone;
  let at = busy ? { x: rack.x + Math.cos(t / 500) * 0.6, y: rack.y + Math.sin(t / 500) * 0.6 } : { x: gx / 2 + Math.cos(t / 2600) * (gx / 4), y: gy / 2 + Math.sin(t / 1300) * (gy / 5) };
  let z = (busy ? 70 : 90) + Math.sin(t / 250) * 2;
  // La verificación final: una vuelta grande por toda la oficina y termina sobre el rack (F12)
  if (world.lap !== null) {
    const k = Math.min(1, (t - world.lap) / 9000);
    const ang = k * Math.PI * 2;
    const r = 1 - Math.max(0, k - 0.8) / 0.2;
    at = { x: rack.x + (gx / 2 - rack.x) * r + Math.cos(ang) * (gx / 3) * r, y: rack.y + (gy / 2 - rack.y) * r + Math.sin(ang) * (gy / 3) * r };
    z = 85 - 15 * k;
  }
  // De viaje: va del rack al puesto con la carpeta colgando y baja al llegar
  if (trip) {
    const k = Math.min(1, (t - trip.start) / trip.ms);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    at = { x: trip.from.x + (trip.to.x - trip.from.x) * e, y: trip.from.y + (trip.to.y - trip.from.y) * e };
    z = 80 - 40 * e + Math.sin(t / 250) * 2;
  }
  const p = iso(at.x, at.y);
  if (trip) {
    ctx.strokeStyle = "rgba(90, 110, 150, 0.7)";
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - z);
    ctx.lineTo(p.x, p.y - z + 9);
    ctx.stroke();
    if (trip.carry) drawFolder(ctx, p.x, p.y - z + 16, trip.carry, t);
    else {
      // Sin carpeta: va a escanear (un haz de luz hacia abajo)
      ctx.fillStyle = "rgba(47, 111, 237, 0.16)";
      ctx.beginPath();
      ctx.moveTo(p.x - 2, p.y - z + 2);
      ctx.lineTo(p.x + 2, p.y - z + 2);
      ctx.lineTo(p.x + 9, p.y - z + 40);
      ctx.lineTo(p.x - 9, p.y - z + 40);
      ctx.closePath();
      ctx.fill();
    }
  }
  // De cuatro hélices, con su sombra en el piso (más chica cuanto más alto vuela)
  softShadow(ctx, p.x, p.y, 7 - z / 40, 3.5 - z / 80, 0.16);
  lightPiece(ctx, light, "dron", p.x, p.y - z);
}

// ── Textos (a la resolución del lienzo) ─────────────────────────────────────────────────────────────────────────

function drawLabels(ctx: Ctx, world: OfficeWorld, view: View, cw: number, ch: number, t: number, compact?: boolean, vos: VosLook | null = null) {
  const at = (p: Pt, dy = 0) => ({ x: view.ox + p.x * view.s, y: view.oy + (p.y + dy) * view.s });
  const fs = Math.max(10, Math.min(18, cw / 95));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (!compact) drawSigns(ctx, world, at, fs, t);
  // Carteles sobre los puestos: «Vuelta 2» cuando le devolvieron el trabajo
  if (!compact)
    for (const [k, n] of Object.entries(world.deskNote)) {
      const d = world.desks[Number(k)];
      if (!d) continue;
      const q = at(iso(d.x + 1, d.y + 1), -44);
      const fadeIn = Math.min(1, (n.until - world.t) / 600);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fadeIn);
      pill(ctx, n.text, q.x, q.y, fs * 0.9, "rgba(40, 20, 6, 0.85)", TONE_COLOR[n.tone]);
      ctx.restore();
    }
  // La videollamada: lo que dice la otra oficina, en un globo sobre la pantalla de la sala
  if (world.visit && !compact) {
    const said = world.visit.say;
    const room = meetingRoomOf(world);
    const q = at(iso(room.board.x, room.board.y), -50);
    if (said && said.until > world.t) pill(ctx, said.text, q.x, q.y, fs * 0.9, "rgba(8, 12, 28, 0.9)", TONE_COLOR[said.tone]);
  }
  // Lo que dice Vos (en la reunión con la visita)
  if (world.boss.say && world.boss.say.until > world.t && !compact && bossVisible(world)) {
    // (sentado en la videollamada, más abajo: sobre su cabeza, no sobre la pantalla de al lado)
    const seated = onCall(world) && !world.boss.path.length && Math.hypot(world.boss.x - callSeat(world).x, world.boss.y - callSeat(world).y) < 0.2;
    const q = at(iso(world.boss.x, world.boss.y), seated ? -42 : -58);
    pill(ctx, world.boss.say.text, q.x, q.y, fs * 0.9, "rgba(8, 12, 28, 0.9)", TONE_COLOR[world.boss.say.tone]);
  }
  // Sin nombres en el piso: quién es cada uno se ve tocándolo (la ficha)
  for (const a of world.actors) {
    const head = at(iso(a.x, a.y), -54);
    if (a.bubble || a.away) continue;
    const icon = { x: head.x + 12 * view.s, y: head.y };
    const bob = Math.round(Math.sin(t / 260) * 2) * view.s * 0.5;
    if (a.asking > 0) bubbleIcon(ctx, icon.x, icon.y + bob, fs, "?", "#f6c945");
    else if (a.state === "blocked") bubbleIcon(ctx, icon.x, icon.y + bob, fs, "!", "#ff6b6b");
    else if (a.state === "sleep") {
      ctx.font = `600 ${fs}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = "#c9d3e6";
      ctx.fillText("z z", icon.x, icon.y - ((t / 400) % 3) * view.s * 2);
    }
  }
  // El nombre de la carta que acaba de usar un agente, debajo de ella
  for (const a of world.actors) {
    const c = a.cardFx;
    if (!c || a.away || t < c.t || t - c.t >= CARD_FX_MS) continue;
    const k = (t - c.t) / CARD_FX_MS;
    const q = at(iso(a.x, a.y), CARD_AT.y + 15);
    ctx.save();
    ctx.globalAlpha = Math.min(1, k / 0.12) * (1 - Math.max(0, (k - 0.82) / 0.18));
    pill(ctx, c.name.length > 22 ? `${c.name.slice(0, 21)}…` : c.name, q.x + CARD_AT.x * view.s, q.y, fs * 0.8, "rgba(6, 11, 22, 0.9)", CARD_COLOR[c.kind]);
    ctx.restore();
  }
  for (const a of world.actors) {
    if (!a.bubble || a.away) continue;
    const head = at(iso(a.x, a.y), -54);
    bubble(ctx, head.x, head.y, a.bubble.text, a.bubble.tone, fs, cw, t - (a.bubble.from ?? t - 10_000), compact);
  }
  // El cartel de Vos (con varias oficinas): de qué oficina es, con su color. Es el mismo que lleva en el edificio
  const b = world.boss;
  const reading = Boolean(b.reading && b.reading.until > t && b.busy);
  if (vos?.label && vos.hue !== null && !compact && !reading && bossVisible(world)) {
    const seated = Boolean(b.lounge?.seated && !b.path.length);
    const q = at(iso(b.x, b.y), seated ? -40 : -56);
    pill(ctx, vos.label.length > 24 ? `${vos.label.slice(0, 23)}…` : vos.label, q.x, q.y, fs * 0.8, "rgba(2, 6, 12, 0.86)", `rgb(${hueRgb(vos.hue)})`);
  }
  // Vos leyendo una tarjeta del pizarrón: globito con el texto «cargando» (como un esqueleto que brilla)
  const rd = world.boss.reading;
  if (rd && rd.until > t && world.boss.busy) {
    const head = at(iso(world.boss.x, world.boss.y), -58);
    readingBubble(ctx, head.x, head.y, rd.task, rd.status === "blocked" ? "bad" : "ok", fs, cw, t, rd.until);
  }
  void ch;
}

/** El nombre corto de cada herramienta, para la plaquita del puesto (las demás, con su id). */
const TOOL_NAME: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  opencode: "OpenCode",
  kiro: "Kiro",
  copilot: "Copilot",
  gemini: "Gemini",
  qwen: "Qwen",
  qoder: "Qoder",
  ollama: "Ollama",
};
const TOOL_COLOR: Record<string, string> = { "claude-code": "#e8956f", codex: "#3ee6b0", cursor: "#c5cce0", opencode: "#ffd27a", kiro: "#b48cff", copilot: "#8fb4ff", ollama: "#bfe3b4" };

/** Qué muestra la plaquita mientras dura cada cambio de herramienta (F11): un ícono, el color del borde y el fondo. */
const FX_LOOK: Record<string, { icon: string; border: string; bg: string }> = {
  limite: { icon: "0%", border: "#9aa4b8", bg: "rgba(40, 44, 56, 0.92)" },
  falla: { icon: "✕", border: "#ff6b6b", bg: "rgba(60, 12, 16, 0.92)" },
  sesion: { icon: "🔒", border: "#f6c945", bg: "rgba(40, 32, 8, 0.92)" },
  colgada: { icon: "⌛", border: "#f6c945", bg: "rgba(40, 32, 8, 0.92)" },
  consolas: { icon: "⚡", border: "#ff6b6b", bg: "rgba(60, 12, 16, 0.92)" },
  local: { icon: "↗", border: "#f6c945", bg: "rgba(40, 32, 8, 0.92)" },
  rescate: { icon: "⛑", border: "#7cf3ff", bg: "rgba(6, 30, 40, 0.92)" },
  escalar: { icon: "⬆", border: "#f6c945", bg: "rgba(48, 38, 6, 0.92)" },
  vos: { icon: "✎", border: "#f6c945", bg: "rgba(48, 38, 6, 0.92)" },
};
const FX_MS = 3200;

/**
 * Los carteles de la oficina (a la resolución del lienzo): la plaquita con la herramienta de cada puesto (F6, F11),
 * las consultas pegadas en tu puerta y el cartel de la aprobación (F10, F16), el reloj de quien espera cupo, los
 * carteles del pizarrón (F4, F15), la entrega en la ventana (F17) y el título de la orden sobre el archivador (F1, F9).
 */
function drawSigns(ctx: Ctx, world: OfficeWorld, at: (p: Pt, dy?: number) => Pt, fs: number, t: number) {
  // La plaquita de la herramienta: solo aparece sobre el puesto mientras la herramienta cambia o tiene un problema (sin
  // cupo, falla, rescate…); el resto del tiempo, la herramienta está en la ficha del agente
  world.desks.forEach((d, i) => {
    const a = world.actors.find((x) => x.desk === i && !x.away);
    if (!a?.tool) return;
    const fx = a.toolFx && t - a.toolFx.t < FX_MS ? a.toolFx : null;
    if (!fx) return;
    const q = at(iso(d.x + 1.5, d.y + 0.2), -38);
    const look = fx ? FX_LOOK[fx.kind] : null;
    const name = TOOL_NAME[a.tool] ?? a.tool;
    const color = TOOL_COLOR[a.tool] ?? "#7cf3ff";
    // Gira (se achica a lo ancho y vuelve) en la mitad del efecto: ahí cambia a la herramienta nueva
    const k = fx ? (t - fx.t) / FX_MS : 1;
    const flip = fx ? Math.abs(Math.cos(Math.min(1, Math.max(0, (k - 0.35) / 0.3)) * Math.PI)) : 1;
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.scale(Math.max(0.08, flip), 1);
    const label = look && k < 0.5 ? `${look.icon} ${name}` : name;
    ctx.font = `700 ${fs * 0.72}px ui-sans-serif, system-ui, sans-serif`;
    const w = ctx.measureText(label).width + fs * 0.9;
    const h = fs * 1.15;
    ctx.fillStyle = look ? look.bg : "rgba(6, 18, 30, 0.82)";
    roundRect(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.strokeStyle = look ? look.border : color;
    ctx.lineWidth = look ? 2 : 1;
    ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
    // Escalar y la que cambiaste vos: brillo dorado
    if (look && (fx!.kind === "escalar" || fx!.kind === "vos" || fx!.kind === "rescate")) {
      ctx.shadowColor = look.border;
      ctx.shadowBlur = 12;
      ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = look && k < 0.5 ? look.border : color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  });

  // Quien espera que se renueve el plan: un reloj con la hora sobre su base
  for (const a of world.actors) {
    if (a.away || a.state !== "sleep" || !a.sleepUntil) continue;
    const when = new Date(a.sleepUntil);
    if (Number.isNaN(when.getTime())) continue;
    const q = at(iso(a.x, a.y), -62);
    pill(ctx, `⏰ ${when.toLocaleTimeString(gameLocale(), { hour: "2-digit", minute: "2-digit" })}`, q.x, q.y, fs * 0.8, "rgba(20, 26, 44, 0.9)", "#f6c945");
  }

  // Tu puerta: las consultas que te dejaron (una burbuja «?» por cada una) y el cartel de la aprobación
  const door = world.room.wall.find((w) => w.kind === "door");
  if (door) {
    const box = itemBox(door);
    const top = at({ x: box.bx + box.w / 2, y: box.by - box.h * 0.55 + (box.w / 2) * box.dir });
    for (let i = 0; i < Math.min(world.questions, 6); i++) {
      const bob = Math.sin(t / 400 + i) * fs * 0.15;
      bubbleIcon(ctx, top.x - fs * 1.6 + (i % 3) * fs * 1.6, top.y + Math.floor(i / 3) * fs * 1.8 + bob, fs * 0.8, "?", "#f6c945");
    }
    if (world.gate) {
      // (sobre quien te espera en la sala de reuniones; si no había lugar y te espera en la puerta, sobre la puerta)
      const who = world.actors.find((a) => !a.away && a.state === "door" && a.room);
      const g = who ? at(iso(who.x, who.y), -78) : at({ x: box.bx + box.w / 2, y: box.by - box.h - 6 + (box.w / 2) * box.dir });
      pill(ctx, L`Espera tu aprobación`, g.x, g.y - (who ? 0 : fs * 1.4), fs * 0.85, "rgba(48, 38, 6, 0.92)", "#f6c945");
    }
  }

  // El pizarrón: la ruta de un pedido o «Cierre»
  if (world.boardNote) {
    const board = world.room.wall.find((w) => w.kind === "board");
    if (board) {
      const box = itemBox(board);
      const q = at({ x: box.bx + box.w / 2, y: box.by - box.h - 8 + (box.w / 2) * box.dir });
      pill(ctx, short(world.boardNote.text, 60), q.x, q.y, fs * 0.85, "rgba(6, 30, 40, 0.92)", "#7cf3ff");
    }
  }

  // La entrega: el holograma con lo que se entregó, junto a la ventana
  if (world.delivered && world.delivered.until !== Number.POSITIVE_INFINITY) {
    const { inside } = windowSpots(world);
    const q = at(iso(inside.x, inside.y), -70);
    pill(ctx, world.delivered.text, q.x + fs * 4, q.y, fs * 0.85, "rgba(30, 16, 50, 0.92)", "#d9c4ff");
  }

  // Sobre el archivador: el título de la orden al dejarla, o la pregunta de un arbitraje
  if (world.table.title && world.table.titleUntil > t) {
    const b = world.room.furniture.find((f) => f.kind === "mesa")?.box;
    if (b) {
      const q = at({ x: iso(b.x + b.w / 2, b.y + b.h / 2).x, y: iso(b.x + b.w, b.y + b.h).y }, -tableStack(world) - 8);
      pill(ctx, short(world.table.title, 50), q.x, q.y, fs * 0.85, "rgba(40, 32, 8, 0.92)", "#f6c945");
    }
  } else if (world.table.report) {
    const b = world.room.furniture.find((f) => f.kind === "mesa")?.box;
    if (b) {
      const q = at({ x: iso(b.x + b.w / 2, b.y + b.h / 2).x, y: iso(b.x + b.w, b.y + b.h).y }, -tableStack(world) - 30);
      pill(ctx, L`Informe final · tocá para leer`, q.x, q.y, fs * 0.75, "rgba(6, 30, 40, 0.92)", "#7cf3ff");
    }
  }
}

function pill(ctx: Ctx, s: string, x: number, y: number, size: number, bg: string, color: string) {
  ctx.font = `600 ${size}px ui-sans-serif, system-ui, sans-serif`;
  const w = ctx.measureText(s).width + size * 0.8;
  const h = size * 1.35;
  ctx.fillStyle = bg;
  roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.fillText(s, x, y + 0.5);
}

/** El color de cada tono en los globitos (borde, brillo e ícono). */
const BUBBLE_TONE: Record<Tone, string> = { info: "#3ee6f0", ok: "#4ade80", warn: "#f6c945", bad: "#ff6b6b" };
const BUBBLE_GLYPH: Record<Tone, string> = { info: "▸", ok: "✓", warn: "!", bad: "✕" };
const BUBBLE_FONT = "ui-monospace, 'Cascadia Mono', Consolas, 'Courier New', monospace";
/** Cuánto tarda en escribirse cada letra del globito (ms). */
const TYPE_MS = 22;

/** Un rectángulo con las esquinas recortadas en escalón, como en pixel art. */
function pixelRect(ctx: Ctx, x: number, y: number, w: number, h: number, n: number) {
  ctx.beginPath();
  ctx.moveTo(x + n, y);
  ctx.lineTo(x + w - n, y);
  ctx.lineTo(x + w - n, y + n);
  ctx.lineTo(x + w, y + n);
  ctx.lineTo(x + w, y + h - n);
  ctx.lineTo(x + w - n, y + h - n);
  ctx.lineTo(x + w - n, y + h);
  ctx.lineTo(x + n, y + h);
  ctx.lineTo(x + n, y + h - n);
  ctx.lineTo(x, y + h - n);
  ctx.lineTo(x, y + n);
  ctx.lineTo(x + n, y + n);
  ctx.closePath();
}

/** El cartelito «?» o «!» sobre un agente: un bloque pixelado con brillo, como el aviso de un juego. */
function bubbleIcon(ctx: Ctx, x: number, y: number, size: number, s: string, color: string) {
  const w = Math.round(size * 1.5);
  const n = Math.max(2, Math.round(size * 0.22));
  const bx = Math.round(x - w / 2);
  const by = Math.round(y - w / 2);
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.8;
  ctx.fillStyle = "rgba(6, 14, 24, 0.92)";
  pixelRect(ctx, bx, by, w, w, n);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = `900 ${size * 1.05}px ${BUBBLE_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(s, x, y + 1);
  ctx.restore();
}

/**
 * El globito de lo que dice un agente, como el cuadro de diálogo de un juego: vidrio oscuro con esquinas en escalón,
 * borde y brillo del color del tono, un ícono, la colita en escalones de píxeles, el texto que se escribe letra por
 * letra (`age`: hace cuánto lo empezó a decir) y la flechita ▼ que titila cuando terminó.
 */
function bubble(ctx: Ctx, x: number, y: number, s: string, tone: Tone, size: number, cw: number, age: number, compact?: boolean) {
  const color = BUBBLE_TONE[tone] ?? BUBBLE_TONE.info;
  const label = short(s, compact ? 22 : 34);
  const shown = Math.max(1, Math.min(label.length, Math.floor(age / TYPE_MS)));
  const done = shown >= label.length;
  const fsz = size * 0.92;
  ctx.save();
  ctx.font = `700 ${fsz}px ${BUBBLE_FONT}`;
  const pad = Math.round(size * 0.55);
  const glyphW = fsz * 1.1;
  // El ancho es el del texto completo desde el principio (que no "crezca" mientras se escribe)
  const w = Math.round(ctx.measureText(label).width + pad * 2 + glyphW + fsz * 0.6);
  const h = Math.round(fsz + pad * 1.4);
  const n = Math.max(2, Math.round(size * 0.25));
  // Aparece con un saltito (crece de 70 % a 100 % en 140 ms)
  const pop = Math.min(1, age / 140);
  const k = 0.7 + 0.3 * (1 - (1 - pop) * (1 - pop));
  const bx = Math.round(Math.max(2, Math.min(cw - w - 2, x - w / 2)));
  const by = Math.round(Math.max(2, y - h - n * 3));
  ctx.translate(x, by + h);
  ctx.scale(k, k);
  ctx.translate(-x, -(by + h));
  // Sombra pixelada abajo a la derecha
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  pixelRect(ctx, bx + n, by + n, w, h, n);
  ctx.fill();
  // El vidrio, con brillo del tono
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.9;
  ctx.fillStyle = "rgba(6, 14, 24, 0.9)";
  pixelRect(ctx, bx, by, w, h, n);
  ctx.fill();
  ctx.shadowBlur = 0;
  // La colita, en escalones de píxeles, apuntando al agente
  const tx = Math.round(Math.max(bx + n * 2, Math.min(bx + w - n * 5, x - n * 1.5)));
  ctx.fillStyle = color;
  ctx.fillRect(tx, by + h, n * 3, n);
  ctx.fillRect(tx + n, by + h + n, n * 2, n);
  ctx.fillRect(tx + n * 2, by + h + n * 2, n, n);
  ctx.fillStyle = "rgba(6, 14, 24, 0.95)";
  ctx.fillRect(tx + 2, by + h - 2, n * 3 - 4, n);
  ctx.fillRect(tx + n + 2, by + h + n - 2, n * 2 - 4, n - 1);
  // El borde y una línea de luz arriba
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  pixelRect(ctx, bx, by, w, h, n);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(bx + n, by + 3, w - n * 2, Math.max(1, Math.round(n * 0.4)));
  // Líneas de barrido, como los hologramas
  ctx.fillStyle = "rgba(62, 230, 240, 0.05)";
  for (let ly = by + 4; ly < by + h - 2; ly += 3) ctx.fillRect(bx + 2, ly, w - 4, 1);
  // El ícono del tono y el texto
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.font = `900 ${fsz}px ${BUBBLE_FONT}`;
  ctx.fillText(BUBBLE_GLYPH[tone] ?? "▸", bx + pad, by + h / 2 + 1);
  ctx.fillStyle = "#e8fbff";
  ctx.font = `700 ${fsz}px ${BUBBLE_FONT}`;
  ctx.fillText(label.slice(0, shown), bx + pad + glyphW, by + h / 2 + 1);
  // Terminó de escribir: la flechita ▼ titila en la esquina, como «seguir» en un diálogo
  if (done && Math.floor(age / 450) % 2 === 0) {
    ctx.fillStyle = color;
    const ax = bx + w - n * 2 - 1;
    const ay = by + h - n * 1.6;
    ctx.beginPath();
    ctx.moveTo(ax - n * 0.7, ay - n * 0.5);
    ctx.lineTo(ax + n * 0.7, ay - n * 0.5);
    ctx.lineTo(ax, ay + n * 0.4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * El globito de Vos leyendo una tarjeta: el mismo cuadro de diálogo de los agentes, con la tarea arriba y tres
 * renglones «esqueleto» (barras grises con un brillo que las recorre, como texto que se está cargando).
 */
function readingBubble(ctx: Ctx, x: number, y: number, task: string, tone: Tone, size: number, cw: number, t: number, until: number) {
  const color = BUBBLE_TONE[tone];
  const fsz = size * 0.78;
  const n = Math.max(2, Math.round(size * 0.25));
  const w = Math.round(size * 9);
  const h = Math.round(size * 4.1);
  const bx = Math.round(Math.max(2, Math.min(cw - w - 2, x - w / 2)));
  const by = Math.round(Math.max(2, y - h - n * 3));
  // Aparece con un saltito y se apaga al final
  const left = until - t;
  const alpha = Math.min(1, left / 300);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  pixelRect(ctx, bx + n, by + n, w, h, n);
  ctx.fill();
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.9;
  ctx.fillStyle = "rgba(6, 14, 24, 0.92)";
  pixelRect(ctx, bx, by, w, h, n);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Colita en escalones
  const tx = Math.round(Math.max(bx + n * 2, Math.min(bx + w - n * 5, x - n * 1.5)));
  ctx.fillStyle = color;
  ctx.fillRect(tx, by + h, n * 3, n);
  ctx.fillRect(tx + n, by + h + n, n * 2, n);
  ctx.fillRect(tx + n * 2, by + h + n * 2, n, n);
  ctx.fillStyle = "rgba(6, 14, 24, 0.95)";
  ctx.fillRect(tx + 2, by + h - 2, n * 3 - 4, n);
  ctx.fillRect(tx + n + 2, by + h + n - 2, n * 2 - 4, n - 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  pixelRect(ctx, bx, by, w, h, n);
  ctx.stroke();
  // La tarea que lee
  const pad = Math.round(size * 0.55);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.font = `800 ${fsz}px ${BUBBLE_FONT}`;
  ctx.fillText(`${tone === "bad" ? "✕" : "✓"} ${short(task, 14)}`, bx + pad, by + pad + fsz * 0.5);
  // Los renglones esqueleto, con un brillo que los recorre de izquierda a derecha
  const lineH = Math.max(3, Math.round(size * 0.42));
  const top = by + pad + fsz + Math.round(size * 0.35);
  const inner = w - pad * 2;
  const widths = [0.92, 0.78, 0.55];
  const sweep = ((t % 1300) / 1300) * (inner * 1.6) - inner * 0.3;
  widths.forEach((k, i) => {
    const ly = top + i * (lineH + Math.round(size * 0.3));
    const lw = Math.round(inner * k);
    ctx.fillStyle = "rgba(150, 190, 210, 0.22)";
    ctx.fillRect(bx + pad, ly, lw, lineH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + pad, ly, lw, lineH);
    ctx.clip();
    const g = ctx.createLinearGradient(bx + pad + sweep - inner * 0.25, 0, bx + pad + sweep + inner * 0.25, 0);
    g.addColorStop(0, "rgba(220, 250, 255, 0)");
    g.addColorStop(0.5, "rgba(220, 250, 255, 0.55)");
    g.addColorStop(1, "rgba(220, 250, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(bx + pad, ly, lw, lineH);
    ctx.restore();
  });
  ctx.restore();
}

// ── Formas ───────────────────────────────────────────────────────────────────────────────────────────────────────

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** El rombo de `w × h` baldosas con su esquina de arriba en la baldosa `x, y` (proyectada en px, py). */
function diamond(ctx: Ctx, px: number, py: number, w: number, h: number, color: string | CanvasGradient | CanvasPattern) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + w * 16, py + w * 8);
  ctx.lineTo(px + (w - h) * 16, py + (w + h) * 8);
  ctx.lineTo(px - h * 16, py + h * 8);
  ctx.closePath();
  ctx.fill();
}

/** Una caja isométrica de `w × h` baldosas y `z` de alto (para lo que no tiene arte). */
function isoBox(ctx: Ctx, x: number, y: number, w: number, h: number, z: number, top: string, left: string, right: string) {
  const A = iso(x, y);
  const B = iso(x + w, y);
  const Cc = iso(x + w, y + h);
  const D = iso(x, y + h);
  const poly = (pts: Pt[], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  };
  const up = (p: Pt) => ({ x: p.x, y: p.y - z });
  poly([up(D), up(Cc), Cc, D], left);
  poly([up(B), up(Cc), Cc, B], right);
  poly([up(A), up(B), up(Cc), up(D)], top);
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

// ── Tocar ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Qué hay en el punto `cx, cy` del lienzo (en sus píxeles): un agente, su puesto, la puerta, el pizarrón, una pantalla… */
export function hitOffice(world: OfficeWorld, cw: number, ch: number, cx: number, cy: number): Hit | null {
  const view = viewFor(world, cw, ch);
  const X = (cx - view.ox) / view.s;
  const Y = (cy - view.oy) / view.s;
  // El informe final (la hoja y su cartel flotan alto sobre el archivador, por delante de lo que haya atrás): gana el toque
  const mesa = world.table.report ? world.room.furniture.find((f) => f.kind === "mesa") : undefined;
  if (mesa) {
    const { cx: tx, bottom } = anchor(mesa.box.x, mesa.box.y, mesa.box.w, mesa.box.h);
    const stack = tableStack(world);
    const sheet = Math.abs(X - tx) <= 12 && Y >= bottom - stack - 22 && Y <= bottom - stack + 2;
    const sign = Math.abs(X - tx) <= 110 / view.s && Math.abs(Y - (bottom - stack - 30)) <= 16 / view.s;
    if (sheet || sign) return { kind: "table" };
  }
  // Los agentes, el de más adelante primero
  const actors = world.actors.filter((a) => !a.away).sort((a, b) => b.x + b.y - (a.x + a.y));
  for (const a of actors) {
    const p = iso(a.x, a.y);
    if (X >= p.x - 11 && X <= p.x + 11 && Y >= p.y - 48 && Y <= p.y + 4) return { kind: "actor", key: a.key };
  }
  for (const it of world.room.wall) {
    const b = itemBox(it);
    const u = X - b.bx;
    const v = Y - (b.by + u * b.dir);
    if (u < 0 || u > b.w || v > 0 || v < -b.h) continue;
    if (it.kind === "door") return { kind: "door" };
    if (it.kind === "board") return { kind: "board" };
    if (it.kind === "screen") return { kind: "stats", panel: SCREENS[it.index] ?? "consumo" };
    if (it.kind === "zoneboard") return { kind: "board", zone: it.zone };
    // El avance por zona y el cartel de noticias abren el pizarrón de toda la sesión (con su diario)
    if (it.kind === "progress" || it.kind === "ticker") return { kind: "board" };
  }
  // El puesto (el escritorio y sus monitores): la consola de su dueño. El agente se mira antes: tocarlo a él,
  // aunque esté parado delante de su escritorio, abre su ficha
  for (let i = 0; i < world.desks.length; i++) {
    const d = world.desks[i];
    const { cx: dx, bottom } = anchor(d.x, d.y, 2, 2);
    const owner = world.actors.find((a) => a.desk === i && !a.away);
    if (owner && X >= dx - 30 && X <= dx + 30 && Y >= bottom - 54 && Y <= bottom) return { kind: "desk", key: owner.key };
  }
  // Vos (cuando está) y el archivador
  if (bossVisible(world)) {
    const p = iso(world.boss.x, world.boss.y);
    if (X >= p.x - 11 && X <= p.x + 11 && Y >= p.y - 50 && Y <= p.y + 4) return { kind: "boss" };
  }
  const table = world.room.furniture.find((f) => f.kind === "mesa");
  if (table) {
    const { cx: tx, bottom } = anchor(table.box.x, table.box.y, table.box.w, table.box.h);
    // Con el informe, la hoja flota alto sobre el archivador y el cartel «Informe final · tocá para leer» todavía
    // más arriba (`drawTable`, `drawLabels`): los dos tienen que abrirlo, no solo el archivador. El cartel se mide en
    // píxeles de pantalla (no escala con la vista), por eso el margen va dividido por `view.s`.
    let top = bottom - Math.max(70, tableStack(world));
    let half = MAP_SPAN / 2 + 2;
    if (world.table.report) {
      top = Math.min(top, bottom - tableStack(world) - 30 - 16 / view.s);
      half = Math.max(half, 110 / view.s);
    }
    if (X >= tx - half && X <= tx + half && Y >= top && Y <= bottom) return { kind: "table" };
  }
  const rack = world.room.furniture.find((f) => f.kind === "rack");
  if (rack) {
    const { cx: rx, bottom } = anchor(rack.box.x, rack.box.y, rack.box.w, rack.box.h);
    const half = (rack.box.w + rack.box.h) * 8 + 2;
    if (X >= rx - half && X <= rx + half && Y >= bottom - RACK_H - 12 && Y <= bottom) return { kind: "rack" };
  }
  return null;
}
