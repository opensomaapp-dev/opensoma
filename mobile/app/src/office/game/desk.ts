// Copiado de panel/src/lib/office/desk.ts por scripts/copy-office.mjs: no editar acá.
/**
 * El puesto de cada agente: una **cabina holográfica**. En el piso, la consola (un riel bajo en arco con el proyector
 * al medio: la pieza `puesto` de `art/blender/muebles.py`) y el aro de luz del emisor; encima, **tres paneles en arco**
 * que envuelven al robot (el robot ya trae su teclado: el puesto no tiene escritorio ni asiento). Los dos paneles
 * grandes muestran, animado, lo que está haciendo: un IDE si edita código, una consola si corre comandos o pruebas,
 * documentación si lee; en espera, trabado o sin cupo, otra cosa. El tercero, angosto (se ve casi de canto), son sus
 * signos vitales. Los paneles, el aro y la energía van con código, en "píxeles de arte" como el resto del dibujo, del
 * color del estado: así el puesto se lee de lejos aunque no se vea el detalle.
 *
 * Cada puesto es **del oficio de su rol** (`stationOf`): mientras el agente espera, sus paneles muestran lo suyo (un
 * tablerito quien planifica, una lista de pruebas quien prueba, un diff con su lupa quien revisa, el paquete quien
 * entrega), con la cabecera del color del oficio. Y mientras hay una **consulta o una devolución pendiente** con otro
 * agente, el panel del medio pasa a ser una **videollamada** con él (`DeskCall`, `videoCall`): cada uno ve al otro,
 * como en una reunión. Trabajando, mandan lo que hace. (Hubo un emblema flotando en la
 * punta del arco: se sacó, sumaba ruido.)
 */
import { RIPPLE_MS, type Actor, type OfficeWorld } from "./engine";
import { camOf } from "./camera";
import { piece, type Art } from "./sprites";

type Ctx = CanvasRenderingContext2D;

export type ScreenKind = "ide" | "consola" | "docs" | "pruebas" | "espera" | "error" | "apagada" | "carga" | "conflicto";

/** Qué muestran las dos pantallas según el estado del agente y lo último que hizo. */
export function screensOf(actor: Actor | null, world: OfficeWorld): [ScreenKind, ScreenKind] {
  if (!actor || actor.away) return ["apagada", "apagada"];
  // opensoma le prepara la copia de trabajo (todavía no arrancó el agente), o le trajo una rama con conflictos
  if (actor.phase === "preparando") return ["carga", "carga"];
  if (actor.phase === "conflicto") return ["conflicto", "ide"];
  if (actor.state === "blocked") return ["error", "consola"];
  if (actor.state === "sleep") return ["apagada", "apagada"];
  if (actor.state !== "work") return ["espera", "espera"];
  const last = (actor.last ?? "").toLowerCase();
  // Corre algo: consola (y si es la verificación, los resultados al lado)
  if (/\b(npm|pnpm|yarn|npx|pytest|jest|vitest|mvn|gradle|cargo|go test|make|docker|git|bash|sh)\b|corre|ejecut|build|compil|lint|instal|comando|terminal|prueba|test/.test(last))
    return world.rack.state === "busy" || /prueba|test/.test(last) ? ["consola", "pruebas"] : ["consola", "ide"];
  // Lee: documentación (y el código que está mirando)
  if (/\blee\b|leer|lectura|revisa|read|docs?\b|\.md\b|document|spec|investig|busca|search|analiza|plan/.test(last)) return ["docs", "ide"];
  // Edita o escribe (o no se sabe): el IDE y una consola al lado
  return ["ide", "consola"];
}

/**
 * El oficio de un puesto: quien **planifica**, quien **prueba**, quien **revisa**, quien **entrega** y quien hace el
 * trabajo (la **obra**: lo de siempre). Sale de las etapas del equipo y, si no alcanza, del nombre del rol (en
 * castellano o en inglés). No supone que el equipo sea de software: un rol que no se reconoce es de obra.
 */
export type Station = "plan" | "pruebas" | "revision" | "entrega" | "obra";

export function stationOf(world: Pick<OfficeWorld, "stages">, role: string | null | undefined): Station {
  // Una copia en paralelo («dev·2») es del oficio de su rol
  const id = (role ?? "").split("·")[0];
  const name = id.toLowerCase();
  if (!name) return "obra";
  if (world.stages.plan.includes(id)) return "plan";
  if (/test|qa\b|prueb|verific|calidad|quality/.test(name)) return "pruebas";
  if (/review|revis|audit|critic|crític|control/.test(name)) return "revision";
  if (world.stages.publish.includes(id) || /deploy|release|entreg|publi|devops|deliver|ship/.test(name)) return "entrega";
  if (/lead|l[ií]der|plan|arquitect|architect|analist|analyst|manager|\bpm\b|product/.test(name)) return "plan";
  return "obra";
}

/** El color de cada oficio (el de la cabecera de sus paneles en espera), en «r, g, b». */
const STATION_TINT: Record<Station, string> = {
  plan: "246, 201, 69",
  pruebas: "94, 242, 160",
  revision: "195, 140, 255",
  entrega: "255, 159, 67",
  obra: "124, 243, 255",
};

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Proyección isométrica de una baldosa (la misma de `draw.ts`). */
const iso = (x: number, y: number) => ({ x: (x - y) * 16, y: (x + y) * 8 });

const CODE = ["#7cc4ff", "#8be08b", "#f6c945", "#c38cff", "#ff9ac1", "#7cf3ff"];

/**
 * El arco de los tres paneles, en baldosas desde el emisor del puesto (`x` a lo ancho del puesto, `y` hacia el robot):
 * dos alas que se cierran hacia él y el tramo del medio. Es el mismo arco del riel de la consola (`ARCO` en
 * `art/blender/muebles.py`): si cambia uno, cambia el otro.
 */
const ARC: [number, number][] = [
  [-1.25, 0.25],
  [-0.45, 0],
  [0.45, 0],
  [1.25, 0.25],
];
/**
 * Una llamada en curso en un puesto: con quién (su robot, recortado de su hoja: `face`, o su color si no hay arte), si
 * es una consulta o una devolución, si la recibe o la hizo este puesto, y si recién se resolvió (queda en verde un
 * momento). La arma `draw.ts` con las consultas y devoluciones pendientes (`pendingLinks`).
 */
export type DeskCall = {
  face: { src: CanvasImageSource; x: number; y: number; w: number; h: number } | null;
  color: string;
  kind: "question" | "return";
  incoming: boolean;
  done: boolean;
};
/** El robot dentro de su cuadro (en partes de su celda): entero, con un poco de aire, como en una cámara. */
const FACE = { x: 0.2, y: 0.14, w: 0.6, h: 0.6 };
/** La pantalla de la llamada: más ancha y más alta que un panel común (con la medida de un panel, el otro agente se
 * veía cortado por la mitad). Va centrada sobre el tramo del medio, por delante de los otros paneles. */
const CALL = { w: 23, h: 28 };

/** Dónde va la pieza `puesto` (su esquina de arriba a la izquierda) desde el emisor, en píxeles de arte. */
const CONSOLE_AT = { x: -27, y: -16 };
/** Alto de los paneles y a qué altura flotan sobre el riel. */
const PANEL = { h: 20, elev: 9 };

/**
 * Dibuja el puesto de 2 × 2 baldosas con su esquina en `d`: la consola, el emisor y los tres paneles (mirando al
 * robot, que trabaja del lado de abajo a la izquierda). `seed` varía el contenido entre agentes.
 */
export function drawWorkstation(ctx: Ctx, d: { x: number; y: number }, owner: Actor | null, world: OfficeWorld, t: number, art?: Art | null, call?: DeskCall | null) {
  const [a, b] = screensOf(owner, world);
  const station = stationOf(world, owner?.role ?? (d as { owner?: string }).owner);
  const seed = hash(owner?.key ?? `${d.x},${d.y}`);
  const on = a !== "apagada";
  const tint = a === "error" ? "255, 90, 90" : "62, 230, 240";

  // El emisor en el piso: un aro de luz que late suave
  const ex = d.x + 1;
  const ey = d.y + 1.15;
  const c = iso(ex, ey);
  const pulse = on ? 0.55 + 0.25 * Math.sin(t / 600 + seed) : 0.2;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = `rgba(${tint}, 0.18)`;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 22, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${tint}, 0.85)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 17, 8.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // La consola: el riel en arco con el proyector (sin el arte, queda el aro solo, como antes)
  piece(ctx, art, "puesto", c.x + CONSOLE_AT.x, c.y + CONSOLE_AT.y);

  // Trabajando: el puesto se carga de energía (más luz en el emisor, ondas, una columna de luz y chispas que suben)
  const working = Boolean(owner && !owner.away && owner.state === "work");
  if (working) energy(ctx, c, tint, t, seed);

  // Los tres paneles, en arco sobre el riel: el ala izquierda (la que más se ve) y el del medio muestran lo que hace;
  // el ala derecha, que desde acá se ve casi de canto, sus signos vitales
  const kinds: (ScreenKind | "vitales")[] = [a, b, on ? "vitales" : "apagada"];
  for (let i = 0; i < 3; i++) {
    const kind = kinds[i];
    // En llamada, el panel del medio lo reemplaza la pantalla de la llamada (más grande: va después, por delante)
    if (call && i === 1 && on) continue;
    const [x0, y0] = ARC[i];
    const [x1, y1] = ARC[i + 1];
    // Un respiro entre panel y panel (y con los postes del riel)
    const gap = 0.045;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const w = (len - gap * 2) * 16;
    const h = PANEL.h;
    const elev = PANEL.elev + Math.sin(t / 900 + seed + i) * 0.8;
    const base = iso(ex + x0 + ux * gap, ey + y0 + uy * gap);
    // Un paso a lo largo del panel, en la pantalla (la proyección de su dirección sobre el piso)
    const ax = ux - uy;
    const ay = (ux + uy) / 2;
    // Haz de luz del proyector al panel
    if (on) {
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = `rgb(${tint})`;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 5);
      ctx.lineTo(base.x + ax * 1.5, base.y - elev + ay * 1.5);
      ctx.lineTo(base.x + ax * (w - 1.5), base.y - elev + ay * (w - 1.5));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    // Parado sobre su tramo del riel y de frente al robot
    ctx.transform(ax, ay, 0, 1, base.x, base.y - elev - h);
    // Trabajando, las pantallas brillan más (late con la energía del puesto)
    // (Con un equipo grande, cuando manda la cámara, sin brillo: con muchos puestos trabajando a la vez, la sombra
    // difusa de cada pantalla bajaba el dibujo a 20 cuadros por segundo)
    if (working && !camOf(world)?.on) {
      ctx.shadowColor = `rgb(${tint})`;
      ctx.shadowBlur = 7 + 3 * Math.sin(t / 300 + seed + i);
    }
    if (kind === "vitales") vitals(ctx, owner, w, h, t, seed, tint);
    else screen(ctx, kind, w, h, t, seed + i * 7919, station, i);
    // Le llegó una consulta o una devolución: las pantallas parpadean en ese color (cian o naranja) un momento
    const r = world.ripples?.[world.desks.indexOf(d as (typeof world.desks)[number])];
    if (r && world.t - r.start < RIPPLE_MS && Math.floor((world.t - r.start) / 180) % 2 === 0) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = r.color === "question" ? "#3ee6f0" : "#ff9f43";
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  // En llamada con otro agente (una consulta o una devolución pendiente): la pantalla del medio lo muestra a él
  if (call && on) {
    const elev = PANEL.elev + Math.sin(t / 900 + seed + 1) * 0.8;
    // El haz del proyector, del color de la llamada
    const beam = call.done ? "94, 242, 160" : call.kind === "question" ? "62, 230, 240" : "255, 159, 67";
    const x0 = c.x - CALL.w / 2;
    const y0 = c.y - CALL.w / 4 - elev;
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = `rgb(${beam})`;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 5);
    ctx.lineTo(x0 + 1.5, y0 + 0.75);
    ctx.lineTo(x0 + CALL.w - 1.5, y0 + (CALL.w - 1.5) / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    // Sobre el tramo del medio del riel, como el panel al que reemplaza
    ctx.transform(1, 0.5, 0, 1, x0, y0 - CALL.h);
    videoCall(ctx, call, CALL.w, CALL.h, t, seed);
    ctx.restore();
  }
}

/**
 * El panel de una llamada: el otro agente «en cámara» (su robot, de frente), con el marco del color de lo que es (cian
 * una consulta, naranja una devolución, verde cuando se resolvió), la lucecita de «en vivo» y, abajo, las barras de la
 * voz: se mueven en el panel de quien escucha (habla el otro) y quedan bajas en el de quien habla.
 */
function videoCall(ctx: Ctx, call: DeskCall, w: number, h: number, t: number, seed: number) {
  const tint = call.done ? "94, 242, 160" : call.kind === "question" ? "62, 230, 240" : "255, 159, 67";
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(4, 10, 18, 0.92)";
  panelPath(ctx, w, h);
  ctx.fill();
  ctx.save();
  panelPath(ctx, w, h, 0.5);
  ctx.clip();
  // El fondo de la «cámara»: un degradé del color del otro agente
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(${tint}, 0.28)`);
  g.addColorStop(1, `rgba(${tint}, 0.05)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // El otro agente: su robot, recortado a la cara (o un círculo de su color, sin arte)
  const side = Math.min(w - 1.6, h - 6.5);
  const fx = (w - side) / 2;
  const fy = 2.6 + Math.sin(t / 520 + seed) * 0.35;
  if (call.face) {
    const f = call.face;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(f.src, f.x + f.w * FACE.x, f.y + f.h * FACE.y, f.w * FACE.w, f.h * FACE.h, fx, fy, side, side);
    ctx.imageSmoothingEnabled = smooth;
  } else {
    ctx.fillStyle = call.color;
    ctx.beginPath();
    ctx.arc(w / 2, fy + side / 2, side * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }
  // Las barras de la voz, abajo: habla quien hizo la consulta o la devolución
  const talking = call.incoming && !call.done;
  const n = 5;
  const bw = (w - 3) / n;
  for (let k = 0; k < n; k++) {
    const v = talking ? 0.25 + 0.75 * Math.abs(Math.sin(t / (150 + k * 37) + seed + k * 2.1)) : 0.2;
    ctx.fillStyle = `rgba(${tint}, ${talking ? 0.95 : 0.5})`;
    ctx.fillRect(1.5 + k * bw, h - 1.4 - 2.6 * v, Math.max(0.7, bw - 0.7), 2.6 * v);
  }
  // «En vivo»: una lucecita que titila arriba
  if (call.done || Math.floor(t / 500) % 2) {
    ctx.fillStyle = call.done ? "#5ef2a0" : "#ff5a5a";
    ctx.fillRect(1.3, 1.3, 1.3, 1.3);
  }
  // Líneas de barrido del holograma
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  for (let y = 0; y < h; y += 1.5) ctx.fillRect(0, y, w, 0.5);
  ctx.restore();
  ctx.strokeStyle = `rgba(${tint}, 1)`;
  ctx.lineWidth = 0.8;
  panelPath(ctx, w, h, 0.3);
  ctx.stroke();
  ctx.strokeStyle = `rgba(${tint}, 0.35)`;
  ctx.lineWidth = 1.8;
  panelPath(ctx, w, h, -0.7);
  ctx.stroke();
}

/**
 * La energía de un puesto con su agente trabajando, alrededor del emisor `c`: un resplandor fuerte en el piso, ondas
 * que se abren, una columna de luz y chispas (píxeles) que suben. Se suma a la luz de la escena (`lighter`).
 */
function energy(ctx: Ctx, c: { x: number; y: number }, tint: string, t: number, seed: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // Resplandor en el piso
  const beat = 0.75 + 0.25 * Math.sin(t / 260 + seed);
  const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 30);
  g.addColorStop(0, `rgba(${tint}, ${0.55 * beat})`);
  g.addColorStop(0.5, `rgba(${tint}, ${0.22 * beat})`);
  g.addColorStop(1, `rgba(${tint}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 30, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // El aro, más grueso y brillante
  ctx.strokeStyle = `rgba(${tint}, ${0.9 * beat})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 17, 8.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Dos ondas que se abren desde el aro y se apagan
  for (let k = 0; k < 2; k++) {
    const p = ((t / 1400 + seed * 0.001 + k / 2) % 1 + 1) % 1;
    ctx.strokeStyle = `rgba(${tint}, ${0.6 * (1 - p)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 17 + p * 14, 8.5 + p * 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // La columna de luz que sube del emisor
  const col = ctx.createLinearGradient(0, c.y, 0, c.y - 58);
  col.addColorStop(0, `rgba(${tint}, ${0.42 * beat})`);
  col.addColorStop(0.6, `rgba(${tint}, ${0.12 * beat})`);
  col.addColorStop(1, `rgba(${tint}, 0)`);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(c.x - 15, c.y);
  ctx.lineTo(c.x - 9, c.y - 58);
  ctx.lineTo(c.x + 9, c.y - 58);
  ctx.lineTo(c.x + 15, c.y);
  ctx.closePath();
  ctx.fill();
  // Chispas: píxeles que suben desde el aro, cada una con su ritmo
  for (let k = 0; k < 12; k++) {
    const r = hash(`${seed}-${k}`);
    const speed = 1100 + (r % 900);
    const p = ((t + (r % 5000)) % speed) / speed;
    const ang = ((r >> 3) % 628) / 100;
    const x = c.x + Math.cos(ang) * 14;
    const y = c.y + Math.sin(ang) * 7 - p * 52;
    ctx.fillStyle = `rgba(${k % 3 ? tint : "255, 255, 255"}, ${1 - p})`;
    const sz = k % 3 ? 2 : 1.4;
    ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
  }
  ctx.restore();
}

/** El contorno de un panel: un rectángulo con dos esquinas cortadas (arriba a la izquierda y abajo a la derecha). */
function panelPath(ctx: Ctx, w: number, h: number, inset = 0) {
  const k = Math.min(2.4, w / 4);
  ctx.beginPath();
  ctx.moveTo(inset + k, inset);
  ctx.lineTo(w - inset, inset);
  ctx.lineTo(w - inset, h - inset - k);
  ctx.lineTo(w - inset - k, h - inset);
  ctx.lineTo(inset, h - inset);
  ctx.lineTo(inset, inset + k);
  ctx.closePath();
}

/**
 * El panel angosto de los signos vitales del agente: una luz del color de su estado y unas barras que se mueven
 * mientras trabaja (quietas y bajas si espera). Se ve casi de canto: alcanza con que se lea el color.
 */
function vitals(ctx: Ctx, owner: Actor | null, w: number, h: number, t: number, seed: number, tint: string) {
  const working = owner?.state === "work";
  ctx.fillStyle = "rgba(6, 22, 36, 0.78)";
  panelPath(ctx, w, h);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.save();
  panelPath(ctx, w, h, 0.5);
  ctx.clip();
  // La luz del estado, arriba
  ctx.fillStyle = owner?.state === "blocked" ? "#ff6b6b" : working ? "#5ef2a0" : "#f6c945";
  ctx.fillRect(1.5, 2, w - 3, 1.6);
  // Cuatro barras: cada una sube y baja a su ritmo
  const n = 4;
  const bw = (w - 3) / n;
  for (let k = 0; k < n; k++) {
    const v = working ? 0.35 + 0.6 * Math.abs(Math.sin(t / (380 + k * 130) + seed + k * 1.7)) : 0.18;
    const bh = (h - 8) * v;
    ctx.fillStyle = `rgba(${tint}, ${working ? 0.85 : 0.4})`;
    ctx.fillRect(1.5 + k * bw, h - 2 - bh, Math.max(0.8, bw - 0.7), bh);
  }
  ctx.restore();
  ctx.strokeStyle = `rgba(${tint}, 0.95)`;
  ctx.lineWidth = 0.6;
  panelPath(ctx, w, h, 0.3);
  ctx.stroke();
}

/**
 * Un panel de `w × h`: el vidrio, el contenido animado, la pestaña de arriba y el marco con su brillo. `station` y
 * `slot` (0 el ala, 1 el del medio): lo que muestra el puesto de ese oficio mientras espera.
 */
function screen(ctx: Ctx, kind: ScreenKind, w: number, h: number, t: number, seed: number, station: Station = "obra", slot = 0) {
  const red = kind === "error";
  const off = kind === "apagada";
  ctx.fillStyle = off ? "rgba(10, 16, 24, 0.55)" : red ? "rgba(60, 10, 14, 0.72)" : "rgba(6, 22, 36, 0.78)";
  panelPath(ctx, w, h);
  ctx.fill();
  // El brillo (si trabaja) va solo en el fondo, no en cada rayita de adentro ni en el borde: la sombra difusa es cara
  // para la placa de video y, con un equipo grande, bajaba el dibujo a pocos cuadros por segundo
  ctx.shadowBlur = 0;
  if (!off) {
    ctx.save();
    panelPath(ctx, w, h, 0.5);
    ctx.clip();
    content(ctx, kind, w, h, t, seed, station, slot);
    // Líneas de barrido del holograma
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    for (let y = 0; y < h; y += 1.5) ctx.fillRect(0, y, w, 0.5);
    ctx.restore();
  }
  ctx.strokeStyle = off ? "rgba(62, 230, 240, 0.25)" : red ? "rgba(255, 110, 110, 0.95)" : "rgba(124, 243, 255, 0.95)";
  ctx.lineWidth = 0.6;
  panelPath(ctx, w, h, 0.3);
  ctx.stroke();
  if (!off) {
    ctx.strokeStyle = red ? "rgba(255, 110, 110, 0.3)" : "rgba(62, 230, 240, 0.3)";
    ctx.lineWidth = 1.6;
    panelPath(ctx, w, h, -0.6);
    ctx.stroke();
    // La pestaña de arriba y el canto de luz de abajo (por donde entra la proyección)
    ctx.fillStyle = red ? "rgba(255, 150, 150, 0.9)" : "rgba(190, 250, 255, 0.9)";
    ctx.fillRect(w * 0.3, -1.1, w * 0.4, 0.8);
    ctx.fillRect(0.5, h - 0.2, w - 3.4, 0.7);
  }
}

/** Lo que se ve adentro de la pantalla (líneas finitas: a este tamaño, el texto se sugiere). */
function content(ctx: Ctx, kind: ScreenKind, w: number, h: number, t: number, seed: number, station: Station = "obra", slot = 0) {
  const line = (x: number, y: number, len: number, color: string, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0.5, Math.min(len, w - x - 0.8)), 0.6);
    ctx.globalAlpha = 1;
  };
  const rnd = (n: number) => hash(`${seed}:${n}`);
  if (kind === "ide") {
    // Números de línea a la izquierda y código con sangría que va bajando; la línea del cursor resaltada
    const scroll = Math.floor(t / 420);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(0, 0, 2.2, h);
    for (let i = 0; i < 12; i++) {
      const n = scroll + i;
      const y = 1.2 + i * 1.5;
      const r = rnd(n);
      line(0.6, y, 1, "#5b6b85");
      const indent = (r % 4) * 1.2;
      line(3 + indent, y, 2 + (r % 6), CODE[r % CODE.length]);
      line(3 + indent + 3 + (r % 6), y, 1 + ((r >> 3) % 5), CODE[(r >> 5) % CODE.length], 0.8);
    }
    ctx.fillStyle = "rgba(124, 243, 255, 0.12)";
    ctx.fillRect(2.2, 1 + 6 * 1.5, w, 1.2);
    if (Math.floor(t / 450) % 2) line(9 + (seed % 4), 1.2 + 6 * 1.5, 0.6, "#ffffff");
  } else if (kind === "consola") {
    // Líneas que suben, con un prompt verde y el cursor que titila al final
    const step = Math.floor(t / 300);
    for (let i = 0; i < 11; i++) {
      const n = step + i;
      const y = 1.2 + i * 1.5;
      const r = rnd(n * 13);
      if (r % 3 === 0) {
        line(0.8, y, 1, "#4ade80");
        line(2.4, y, 3 + (r % 8), "#d8fbff");
      } else line(0.8, y, 2 + (r % 11), r % 7 === 0 ? "#f6c945" : "#9fb3c8", 0.85);
    }
    line(0.8, h - 1.6, 1, "#4ade80");
    if (Math.floor(t / 400) % 2) ctx.fillRect(2.6, h - 2.1, 1, 1.4);
  } else if (kind === "docs") {
    // Un título, párrafos y una imagen, que bajan despacio
    const off = (t / 120) % 24;
    ctx.save();
    ctx.translate(0, -off);
    for (let block = 0; block < 3; block++) {
      const y0 = 1 + block * 12;
      line(1, y0, 7 + (rnd(block) % 4), "#7cf3ff");
      for (let i = 0; i < 4; i++) line(1, y0 + 2 + i * 1.3, w - 3 - (rnd(block * 10 + i) % 5), "#c8d6e5", 0.7);
      ctx.fillStyle = "rgba(124, 196, 255, 0.35)";
      ctx.fillRect(1, y0 + 7.6, 6, 3);
    }
    ctx.restore();
  } else if (kind === "pruebas") {
    // Resultados que van apareciendo: verde si pasa, rojo si falla
    const shown = Math.floor(t / 350) % 12;
    for (let i = 0; i < Math.min(shown, 12); i++) {
      const y = 1.2 + i * 1.5;
      const ok = rnd(i + Math.floor(t / 4200) * 31) % 6 !== 0;
      ctx.fillStyle = ok ? "#4ade80" : "#ff6b6b";
      ctx.fillRect(0.9, y - 0.2, 1, 1);
      line(2.6, y, 4 + (rnd(i) % 7), "#c8d6e5", 0.75);
    }
  } else if (kind === "espera" && station !== "obra") {
    idle(ctx, station, slot, w, h, t, seed, line);
  } else if (kind === "espera") {
    // En espera: un pulso tenue que sube y baja, y el logo en el medio
    const a = 0.25 + 0.2 * Math.sin(t / 700 + seed);
    ctx.fillStyle = `rgba(62, 230, 240, ${a})`;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(62, 230, 240, ${a + 0.2})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 4 + ((t / 120) % 3), 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "carga") {
    // Preparando: una barra que se llena y tres puntos
    const p = ((t / 1800 + (seed % 7) / 7) % 1) * (w - 4);
    ctx.fillStyle = "rgba(62, 230, 240, 0.18)";
    ctx.fillRect(2, h / 2 - 1, w - 4, 2);
    ctx.fillStyle = "#7cf3ff";
    ctx.fillRect(2, h / 2 - 1, p, 2);
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = Math.floor(t / 300) % 3 === i ? 1 : 0.35;
      ctx.fillRect(w / 2 - 3 + i * 2.5, h / 2 + 3, 1, 1);
    }
    ctx.globalAlpha = 1;
  } else if (kind === "conflicto") {
    // Conflictos de una rama: archivos con sus marcas, en rojo y amarillo
    for (let i = 0; i < 6; i++) {
      const y = 1.5 + i * 2.6;
      line(1, y, 1.5, i % 2 ? "#f6c945" : "#ff6b6b");
      line(3.2, y, 4 + (rnd(i) % 8), "#ffd0d0", 0.75);
    }
  } else if (kind === "error") {
    // Trabado: un «!» que titila y líneas de error
    for (let i = 0; i < 4; i++) line(1, h - 5.5 + i * 1.3, 4 + (rnd(i) % 8), "#ff9a9a", 0.7);
    if (Math.floor(t / 300) % 2) {
      ctx.fillStyle = "#ff6b6b";
      ctx.fillRect(w / 2 - 0.6, 2, 1.2, 4.5);
      ctx.fillRect(w / 2 - 0.6, 7.3, 1.2, 1.2);
    }
  }
}

/**
 * Lo que muestra, mientras espera, el puesto de un oficio (tenue y lento: no es trabajo, es su mesa de siempre). El
 * ala (`slot` 0) lleva lo principal y el panel del medio, el resumen.
 */
function idle(ctx: Ctx, station: Station, slot: number, w: number, h: number, t: number, seed: number, line: (x: number, y: number, len: number, color: string, alpha?: number) => void) {
  const tint = STATION_TINT[station];
  const rnd = (n: number) => hash(`${seed}:e${n}`);
  const breath = 0.55 + 0.2 * Math.sin(t / 900 + seed);
  ctx.save();
  ctx.globalAlpha = breath;
  // La cabecera: el color del oficio
  ctx.fillStyle = `rgba(${tint}, 0.9)`;
  ctx.fillRect(1, 1.2, w * 0.45, 0.8);
  if (station === "plan") {
    // Un tablerito de tres columnas con sus tarjetas; una se enciende de a ratos
    const cw = (w - 2) / 3;
    const hot = Math.floor(t / 1600 + seed) % 6;
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.fillRect(1 + c * cw, 3.4, cw - 0.6, h - 5);
      const n = slot ? 1 + ((rnd(c) >> 2) % 2) : 2 + (rnd(c) % 3);
      for (let k = 0; k < n; k++) {
        ctx.fillStyle = c * 2 + (k % 2) === hot ? "#ffffff" : `rgba(${tint}, ${c === 2 ? 0.45 : 0.85})`;
        ctx.fillRect(1.4 + c * cw, 4.2 + k * 2.6, cw - 1.4, 1.7);
      }
    }
  } else if (station === "pruebas") {
    // La lista de pruebas con sus casilleros; una barrita la recorre
    const rows = slot ? 5 : 8;
    const scan = Math.floor(t / 500 + seed) % (rows + 4);
    for (let i = 0; i < rows; i++) {
      const y = 4 + i * (slot ? 2.6 : 1.8);
      ctx.fillStyle = i < scan ? `rgba(${tint}, 0.9)` : "rgba(160, 180, 200, 0.45)";
      ctx.fillRect(1.2, y - 0.3, 1.1, 1.1);
      line(3.2, y, 3 + (rnd(i) % 6), "#c8d6e5", 0.55);
    }
  } else if (station === "revision") {
    // Un diff: renglones con su marca verde o roja, y la lupa que lo recorre despacio
    for (let i = 0; i < 8; i++) {
      const y = 4 + i * 1.8;
      const r = rnd(i);
      const mark = r % 3;
      if (mark) {
        ctx.fillStyle = mark === 1 ? "rgba(74, 222, 128, 0.22)" : "rgba(255, 107, 107, 0.2)";
        ctx.fillRect(0.8, y - 0.5, w - 1.6, 1.5);
        line(1.2, y, 0.8, mark === 1 ? "#4ade80" : "#ff6b6b");
      }
      line(3, y, 3 + (r % 7), "#c8d6e5", 0.6);
    }
    if (!slot) {
      const ly = 5 + ((t / 260 + seed) % (h - 9));
      ctx.strokeStyle = `rgba(${tint}, 0.95)`;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(w * 0.62, ly, 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.62 + 1.4, ly + 1.4);
      ctx.lineTo(w * 0.62 + 2.8, ly + 2.8);
      ctx.stroke();
    }
  } else {
    // La entrega: el paquete (una caja con su cinta) y, abajo, la barra de lo que salió
    const cx = w / 2;
    const cy = h / 2 + (slot ? 0 : -1);
    ctx.strokeStyle = `rgba(${tint}, 0.95)`;
    ctx.lineWidth = 0.6;
    ctx.strokeRect(cx - 3, cy - 2.5, 6, 5);
    ctx.fillStyle = `rgba(${tint}, 0.85)`;
    ctx.fillRect(cx - 0.4, cy - 2.5, 0.8, 5);
    // La flecha que sube y se apaga
    const p = ((t / 1500 + (seed % 7) / 7) % 1 + 1) % 1;
    ctx.globalAlpha = breath * (1 - p);
    ctx.fillRect(cx - 0.3, cy - 4.5 - p * 3, 0.6, 1.6);
    ctx.fillRect(cx - 1.1, cy - 4.2 - p * 3, 2.2, 0.6);
    ctx.globalAlpha = breath;
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(1.5, h - 3, w - 3, 1);
    ctx.fillStyle = `rgba(${tint}, 0.8)`;
    ctx.fillRect(1.5, h - 3, (w - 3) * (0.3 + 0.1 * (seed % 5)), 1);
  }
  ctx.restore();
}
