// Copiado de panel/src/lib/office/minimap.ts por scripts/copy-office.mjs: no editar acá.
/**
 * El minimapa de la Oficina (equipos grandes, `docs/es/arquitectura/oficina/MAPA-GRANDE.md`): la sala entera en chiquito, con sus zonas, los puestos, un punto
 * por robot (de su color; amarillo si te necesita, rojo si se trabó), el pizarrón, tu puerta y el recuadro de lo que
 * muestra la cámara. Tocar un lugar lleva la cámara ahí. Sin React (lo dibuja el lienzo en cada cuadro).
 */
import { iso, looksOf, roomBounds, zoneColor } from "./draw";
import { lookAt, type Cam } from "./camera";
import type { OfficeWorld, Pt } from "./engine";

/** Ancho del minimapa en pantalla; el alto sale de la forma de la sala. */
export const MINI_W = 200;
const PAD = 6;

/** Escala y corrimiento del minimapa (de píxeles de arte a píxeles de pantalla del minimapa). */
function miniView(world: OfficeWorld, width = MINI_W) {
  const b = roomBounds(world);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const s = (width - PAD * 2) / w;
  return { s, b, cssH: Math.round(h * s + PAD * 2) };
}

/** Dibuja el minimapa en su lienzo, de `width` píxeles de ancho en pantalla (en el celular, más chico). */
export function drawMinimap(canvas: HTMLCanvasElement, world: OfficeWorld, cam: Cam, width = MINI_W) {
  const { s, b, cssH } = miniView(world, width);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(width * dpr);
  const H = Math.round(cssH * dpr);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
    canvas.style.height = `${cssH}px`;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, cssH);
  const at = (p: Pt) => ({ x: PAD + (p.x - b.minX) * s, y: PAD + (p.y - b.minY) * s });
  const { gx, gy } = world.room;

  // El piso
  const corners = [iso(0, 0), iso(gx, 0), iso(gx, gy), iso(0, gy)].map(at);
  ctx.beginPath();
  corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
  ctx.closePath();
  ctx.fillStyle = "rgba(22, 40, 70, 0.7)";
  ctx.fill();
  ctx.strokeStyle = "rgba(62, 230, 240, 0.45)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Las zonas (equipos grandes), cada una con su color
  const zones = world.room.zones ?? [];
  zones.forEach((z, i) => {
    const band = [iso(z.x0, z.y0), iso(z.x1, z.y0), iso(z.x1, z.y1), iso(z.x0, z.y1)].map(at);
    ctx.beginPath();
    band.forEach((c, k) => (k ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = zoneColor(world, i);
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  // El pizarrón y tu puerta (en la pared de la derecha)
  const mark = (p: Pt, color: string) => {
    const q = at(iso(p.x, p.y));
    ctx.fillStyle = color;
    ctx.fillRect(q.x - 3, q.y - 2, 6, 3);
  };
  mark(world.room.board, "#3ee6f0");
  mark(world.room.door, "#e6a83a");

  // Los puestos
  ctx.fillStyle = "rgba(120, 150, 200, 0.35)";
  for (const d of world.desks) {
    const q = at(iso(d.x + 1, d.y + 1));
    ctx.fillRect(q.x - 3, q.y - 1.5, 6, 3);
  }

  // Los robots: lo que te necesita, más grande y latiendo
  const pulse = 0.5 + 0.5 * Math.sin(world.t / 250);
  for (const a of world.actors) {
    if (a.away) continue;
    const q = at(iso(a.x, a.y));
    const needs = a.state === "door" || a.asking > 0;
    const color = needs ? "#f6c945" : a.state === "blocked" ? "#ff6b6b" : looksOf(world, a.role).body;
    const r = needs || a.state === "blocked" ? 2.6 + pulse : 2;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (cam.mode === "robot" && cam.key === a.key) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  // Lo que se ve
  const hw = cam.w / 2 / cam.z;
  const hh = cam.h / 2 / cam.z;
  const tl = at({ x: cam.cx - hw, y: cam.cy - hh });
  ctx.strokeStyle = "rgba(216, 251, 255, 0.9)";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(tl.x, tl.y, hw * 2 * s, hh * 2 * s);
}

/** Tocaste el minimapa en `x, y` (en pantalla, relativo a él): la cámara va ahí. */
export function minimapPoint(world: OfficeWorld, cam: Cam, x: number, y: number, width = MINI_W) {
  const { s, b } = miniView(world, width);
  lookAt(cam, world, { x: b.minX + (x - PAD) / s, y: b.minY + (y - PAD) / s });
}
