// Copiado de panel/src/lib/office/building-draw.ts por scripts/copy-office.mjs: no editar acá.
/**
 * El dibujo del **edificio** (ver `building.ts`): apila las piezas hechas en Blender (planta baja, los pisos,
 * terraza), pone en cada ala **la oficina de verdad** de ese equipo (la dibuja `drawOffice`, la misma de la pantalla
 * Oficina, en un lienzo aparte que acá se pega achicado) y por delante los ascensores con quien viaja. Todo en
 * píxeles del juego, con el origen del modelo en (0, 0): quien llama ya dejó el lienzo corrido y a escala
 * (`BuildingScene.tsx`).
 */
import { deliveryPose, hueRgb, type Delivery, type VosLook, boxOutline, floorsFor, floorZ, FRONT_SIZE, frontCapacity, frontOrder, frontRoom, frontSlot, frontSpot, groundZ, officeFaces, onSidewalk, project, riderAlpha, roomPlace, slotOf, wingX, type BuildingAtlas, type BuildingFront, type BuildingOffice, type BuildingState, type Point, type Vec3 } from "./building";
import { drawOffice, roomBounds, viewFor, vosLook } from "./draw";
import type { OfficeWorld } from "./engine";
import { person, type Look } from "./people";
import { robot, type Art } from "./sprites";

type Ctx = CanvasRenderingContext2D;

export type BuildingArt = { img: HTMLImageElement; atlas: BuildingAtlas };

const loading: { dark?: Promise<BuildingArt | null>; light?: Promise<BuildingArt | null> } = {};

/**
 * Carga el arte del edificio una sola vez (en su propio pedazo de código: solo lo baja quien ve un edificio). Con
 * `light`, el de la oficina clara: el edificio de día, más hondo (cada sala trae su cocina).
 */
export function loadBuildingArt(light = false): Promise<BuildingArt | null> {
  const which = light ? "light" : "dark";
  loading[which] ??= (light ? import("./art/building-atlas-clara") : import("./art/building-atlas"))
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
  return loading[which]!;
}

// El color de las luces del edificio. De noche, el cian de siempre; en el edificio de la oficina clara (`DAY`), un azul
// que se lee sobre el blanco. Se eligen al empezar cada dibujo (`drawBuilding`), según el arte que llega.
let CYAN = "62, 230, 240";
let DAY = false;
const AMBER = "246, 201, 69";

/**
 * Lo que se mueve en la terraza, dibujado encima del arte (que es una foto quieta): los ventiladores de los equipos de
 * aire girando, los equipos de comunicaciones (`roofGear`) y unos drones que van y vienen entre los dos helipuertos (otros recorren
 * el edificio entero por fuera: `patrolDrones`).
 * Las posiciones son las de `art/blender/edificio.py` (los equipos de aire y los helipuertos): si se mueven ahí, acá
 * también. Todo sale de `t`, así se ve igual en el panel y en el celular.
 */
/** A qué tamaño se dibuja el dron de Blender (1 = el del modelo). */
const DRONE_SIZE = 1;
const ROOF_FANS: [number, number][] = [
  [-9.0, 2.2],
  [-7.2, 2.2],
  [6.4, 2.2],
  [8.2, 2.2],
];
/** Cada cuánto da una vuelta el radar (ms), y hasta dónde «ve» más allá del edificio (para su pantalla). */
const RADAR_TURN_MS = 5200;
const RADAR_REACH = 5;

/**
 * Lo que se mueve en los equipos de comunicaciones de la terraza (la torre, el radar, el radomo, el plato y los
 * mástiles están en la foto de Blender; las medidas vienen en `medidas.terraza`): la antena del radar girando con su
 * haz, y arriba su **pantalla holográfica**, que marca de verdad a los drones (`drones`: los de la terraza y los
 * vigilantes) cuando el barrido les pasa por encima; las ondas que emite la torre y las luces de su plataforma; el
 * radomo que late y se escanea; la señal que sube del plato; y la baliza de cada mástil.
 */
function roofGear(ctx: Ctx, a: BuildingAtlas, roofZ: number, t: number, drones: Drone[]) {
  const m = a.medidas;
  const g = m.terraza;
  const at = (x: number, y: number, z: number) => project(a, { x, y, z: roofZ + z });
  // Un círculo en el espacio: el centro y los dos ejes de su plano (acostado: u = X, v = Y)
  const ring = (c: number[], r: number, u = [1, 0, 0], v = [0, 1, 0], from = 0, to = Math.PI * 2) => {
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const ang = from + ((to - from) * i) / 28;
      const [cu, sv] = [Math.cos(ang) * r, Math.sin(ang) * r];
      const p = at(c[0] + u[0] * cu + v[0] * sv, c[1] + u[1] * cu + v[1] * sv, c[2] + u[2] * cu + v[2] * sv);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
  };
  const glow = (color: string, blur: number) => {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
  };
  const light = (p: Point, color: string, on: boolean, r = 1.2) => {
    ctx.globalAlpha = on ? 1 : 0.3;
    ctx.fillStyle = color;
    glow(color, on ? 6 : 0);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };
  ctx.lineCap = "round";

  // ── El radomo: late por dentro y un aro lo recorre de abajo arriba ──
  {
    const [x, y, z, r] = g.radomo;
    const c = at(x, y, z);
    const px = Math.abs(at(x, y, z + r).y - c.y);
    const pulse = 0.5 + 0.5 * Math.sin(t / 900);
    const halo = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, px * 1.5);
    halo.addColorStop(0, `rgba(${CYAN}, ${0.16 + 0.14 * pulse})`);
    halo.addColorStop(1, `rgba(${CYAN}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(c.x, c.y, px * 1.5, 0, Math.PI * 2);
    ctx.fill();
    const f = (t / 2600) % 1;
    const lat = -0.55 + f * 1.45;
    // Solo la mitad de adelante del aro (la que da a la cámara)
    ring([x, y, z + Math.sin(lat) * r], Math.cos(lat) * r * 1.02, [1, 0, 0], [0, 1, 0], -Math.PI * 0.75, Math.PI * 0.25);
    ctx.strokeStyle = `rgba(${CYAN}, ${0.85 * Math.sin(f * Math.PI)})`;
    ctx.lineWidth = 0.7;
    glow(`rgb(${CYAN})`, 3);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // ── El plato satelital: la señal sube por donde mira, en aros que se abren y se apagan ──
  {
    const { foco, dir } = g.plato;
    // Dos ejes cualquiera perpendiculares a la dirección
    const len = Math.hypot(dir[0], dir[1]) || 1;
    const u = [-dir[1] / len, dir[0] / len, 0];
    const v = [dir[1] * u[2] - dir[2] * u[1], dir[2] * u[0] - dir[0] * u[2], dir[0] * u[1] - dir[1] * u[0]];
    const end = at(foco[0] + dir[0] * 3.4, foco[1] + dir[1] * 3.4, foco[2] + dir[2] * 3.4);
    const start = at(foco[0], foco[1], foco[2]);
    const beam = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
    beam.addColorStop(0, `rgba(${CYAN}, 0.5)`);
    beam.addColorStop(1, `rgba(${CYAN}, 0)`);
    ctx.strokeStyle = beam;
    ctx.lineWidth = 0.5;
    ctx.setLineDash([1.5, 2]);
    ctx.lineDashOffset = -t / 60;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 4; i++) {
      const f = (t / 2200 + i / 4) % 1;
      const s = 0.15 + f * 3;
      ring([foco[0] + dir[0] * s, foco[1] + dir[1] * s, foco[2] + dir[2] * s], 0.12 + f * 0.55, u, v);
      ctx.closePath();
      ctx.strokeStyle = `rgba(${CYAN}, ${0.8 * (1 - f)})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    light(start, `rgb(${CYAN})`, Math.floor(t / 450) % 2 === 0, 0.9);
  }

  // ── El radar: la antena que gira, su haz, y arriba la pantalla holográfica ──
  {
    const [x, y, z] = g.radar;
    const ang = (t / RADAR_TURN_MS) * Math.PI * 2;
    // Hacia dónde mira la antena, y a lo largo de qué va
    const [fx, fy] = [Math.cos(ang), Math.sin(ang)];
    const [sx, sy] = [-fy, fx];
    // El haz: una cuña acostada que barre la terraza
    const hub = at(x, y, z + 0.45);
    const reach = 3.6;
    const wedge = ctx.createRadialGradient(hub.x, hub.y, 0, hub.x, hub.y, Math.hypot(at(x + reach, y, z + 0.45).x - hub.x, at(x + reach, y, z + 0.45).y - hub.y));
    wedge.addColorStop(0, `rgba(${CYAN}, 0.3)`);
    wedge.addColorStop(1, `rgba(${CYAN}, 0)`);
    ctx.fillStyle = wedge;
    ctx.beginPath();
    ctx.moveTo(hub.x, hub.y);
    for (const d of [-0.2, 0, 0.2]) {
      const p = at(x + Math.cos(ang + d) * reach, y + Math.sin(ang + d) * reach, z + 0.45);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    // El poste y el reflector: un panel parado que se ve de frente (claro, con su grilla) o de atrás (oscuro)
    const foot = at(x, y, z);
    const neck = at(x, y, z + 0.24);
    ctx.strokeStyle = "#0b1322";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(neck.x, neck.y);
    ctx.stroke();
    const half = 0.82;
    // (un poco curvo: las puntas se adelantan)
    const edge = (k: number, h: number) => at(x + sx * half * k + fx * 0.16 * k * k, y + sy * half * k + fy * 0.16 * k * k, z + h);
    const ks = [-1, -0.5, 0, 0.5, 1];
    const facing = fx - fy > 0; // la cámara mira desde +X −Y
    ctx.beginPath();
    ks.forEach((k, i) => {
      const p = edge(k, 0.24);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    [...ks].reverse().forEach((k) => {
      const p = edge(k, 0.72);
      ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = facing ? "rgba(201, 212, 238, 0.95)" : "#39456b";
    ctx.strokeStyle = "#0b1322";
    ctx.lineWidth = 0.6;
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = facing ? "rgba(40, 60, 110, 0.7)" : "rgba(140, 160, 210, 0.5)";
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    for (const k of [-0.5, 0, 0.5]) {
      const [p, q] = [edge(k, 0.24), edge(k, 0.72)];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    const [l, r] = [edge(-1, 0.48), edge(1, 0.48)];
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(edge(0, 0.48).x, edge(0, 0.48).y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
    // El emisor, delante del reflector
    light(at(x + fx * 0.3, y + fy * 0.3, z + 0.48), `rgb(${AMBER})`, true, 0.8);

    // La pantalla: un disco de luz que flota sobre el radar, proyectado desde el pedestal
    const R = 1.25;
    const c = [x - 0.2, y, z + 2.35];
    for (const side of [-1, 1]) {
      const p = at(c[0] + side * R * 0.7, c[1] + side * R * 0.7, c[2]);
      const beam = ctx.createLinearGradient(0, neck.y, 0, p.y);
      beam.addColorStop(0, `rgba(${CYAN}, 0.35)`);
      beam.addColorStop(1, `rgba(${CYAN}, 0.05)`);
      ctx.strokeStyle = beam;
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(neck.x, neck.y - 4);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ring(c, R);
    ctx.closePath();
    ctx.fillStyle = "rgba(4, 22, 34, 0.55)";
    ctx.fill();
    // La estela del barrido: unas cuñas cada vez más apagadas detrás de la línea
    for (let i = 0; i < 12; i++) {
      const [a0, a1] = [ang - (i + 1) * 0.09, ang - i * 0.09];
      const o = at(c[0], c[1], c[2]);
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      for (const d of [a0, a1]) {
        const p = at(c[0] + Math.cos(d) * R, c[1] + Math.sin(d) * R, c[2]);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${CYAN}, ${0.34 * (1 - i / 12)})`;
      ctx.fill();
    }
    glow(`rgb(${CYAN})`, 4);
    ctx.strokeStyle = `rgba(${CYAN}, 0.95)`;
    ctx.lineWidth = 0.8;
    ring(c, R);
    ctx.closePath();
    ctx.stroke();
    const o = at(c[0], c[1], c[2]);
    const tip = at(c[0] + fx * R, c[1] + fy * R, c[2]);
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(${CYAN}, 0.35)`;
    ctx.lineWidth = 0.35;
    for (const f of [0.33, 0.66]) {
      ring(c, R * f);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      const [p, q] = [at(c[0] - dx * R, c[1] - dy * R, c[2]), at(c[0] + dx * R, c[1] + dy * R, c[2])];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
    // El edificio, en el medio de la pantalla, y cada dron donde está de verdad: se enciende cuando el barrido le
    // pasa por encima y se va apagando hasta la vuelta siguiente
    const range = m.ancho / 2 + RADAR_REACH;
    const k = R / range;
    ctx.strokeStyle = `rgba(${CYAN}, 0.6)`;
    ctx.beginPath();
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].forEach(([ex, ey], i) => {
      const p = at(c[0] + (ex * m.ancho * k) / 2, c[1] + (ey * m.fondo * k) / 2, c[2]);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();
    for (const d of drones) {
      const far = Math.hypot(d.x, d.y);
      const cut = far > range ? range / far : 1;
      const seen = (((ang - Math.atan2(d.y, d.x)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const fresh = 1 - seen / (Math.PI * 2);
      const p = at(c[0] + d.x * cut * k, c[1] + d.y * cut * k, c[2]);
      ctx.globalAlpha = 0.2 + 0.8 * fresh ** 2;
      ctx.fillStyle = d.color;
      glow(d.color, 5 * fresh);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.9 + 0.5 * fresh, 0, Math.PI * 2);
      ctx.fill();
      // Recién detectado: un aro que se abre
      if (seen < 0.9) {
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 0.4;
        ctx.globalAlpha = 1 - seen / 0.9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.2 + seen * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }

  // ── Los mástiles: su baliza ──
  g.mastiles.forEach(([x, y, z], i) => light(at(x, y, z + 0.04), i % 2 ? `rgb(${CYAN})` : `rgb(${AMBER})`, Math.floor(t / (1100 + i * 400)) % 2 === 0));

  // ── La torre: las luces de la plataforma se persiguen, y de la punta salen las ondas de lo que transmite ──
  {
    const [x, y, z] = m.antena;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
    ];
    corners.forEach(([dx, dy], i) => light(at(x + dx * g.torre.radio, y + dy * g.torre.radio, g.torre.plataforma + 0.05), "#ff5d6c", Math.floor(t / 260) % corners.length === i, 0.9));
    for (let i = 0; i < 3; i++) {
      const f = (t / 2400 + i / 3) % 1;
      ring([x, y, z - 0.15], 0.15 + f * 1.5);
      ctx.closePath();
      ctx.strokeStyle = `rgba(255, 93, 108, ${0.7 * (1 - f)})`;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }
}

function roofLife(ctx: Ctx, b: BuildingArt, roofZ: number, t: number) {
  const a = b.atlas;
  const m = a.medidas;
  const top = roofZ + m.losa;
  const at = (x: number, y: number, z: number) => project(a, { x, y, z });
  // Un círculo acostado sobre la terraza (en perspectiva queda una elipse)
  const ring = (x: number, y: number, z: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const p = at(x + Math.cos((i / 20) * Math.PI * 2) * r, y + Math.sin((i / 20) * Math.PI * 2) * r, z);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    ctx.closePath();
  };

  // Los ventiladores: se tapan las aspas quietas de la foto y se dibujan girando (cada uno a su ritmo)
  ROOF_FANS.forEach(([x, y], i) => {
    const z = top + 0.56;
    ring(x, y, z, 0.38);
    ctx.fillStyle = "#0a2c46";
    ctx.fill();
    const turn = (t / (150 + i * 23)) % (Math.PI * 2);
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(170, 244, 255, 0.95)";
    ctx.shadowColor = `rgba(${CYAN}, 0.9)`;
    ctx.shadowBlur = 3;
    ctx.lineWidth = 0.9;
    for (let k = 0; k < 3; k++) {
      const ang = turn + (k * Math.PI) / 3;
      const p0 = at(x - Math.cos(ang) * 0.33, y - Math.sin(ang) * 0.33, z);
      const p1 = at(x + Math.cos(ang) * 0.33, y + Math.sin(ang) * 0.33, z);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // El aire que sale: un aro que sube y se apaga
    const puff = (t / 1100 + i * 0.27) % 1;
    ring(x, y, z + puff * 0.7, 0.2 + puff * 0.3);
    ctx.strokeStyle = `rgba(${CYAN}, ${0.3 * (1 - puff)})`;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  });

  // Los drones de la terraza: van de un helipuerto al otro, bajan, esperan y vuelven (los que recorren el edificio
  // por fuera van aparte: `patrolDrones`)
  const padX = m.hall / 2 + (m.ancho - m.hall) / 4;
  const pads: [number, number][] = [
    [-padX, -1.2],
    [padX, -1.2],
  ];
  const ease = (u: number) => u * u * (3 - 2 * u);
  const drones: Drone[] = [];
  for (const [k, period, shift] of [
    [0, 40_000, 0],
    [1, 52_000, 0.45],
  ] as const) {
    // Un viaje: despega, cruza, aterriza y se queda cargando (casi la mitad del tiempo); y después lo mismo de vuelta
    const u = ((t / period + shift) % 1) * 2;
    const back = u >= 1;
    const v = back ? u - 1 : u;
    const from = pads[back ? 1 - k : k];
    const to = pads[back ? k : 1 - k];
    const fly = Math.min(1, Math.max(0, (v - 0.08) / 0.42));
    const up = v < 0.08 ? ease(v / 0.08) : v > 0.5 ? ease(Math.max(0, 1 - (v - 0.5) / 0.08)) : 1;
    const cruise = 1.9 + k * 0.7;
    drones.push({
      x: from[0] + (to[0] - from[0]) * ease(fly),
      y: from[1] + (to[1] - from[1]) * ease(fly) + Math.sin(fly * Math.PI) * (k ? 1.6 : -0.9),
      z: top + 0.38 + up * cruise + (up === 1 ? Math.sin(t / 420 + k) * 0.08 : 0),
      color: k ? `rgb(${AMBER})` : `rgb(${CYAN})`,
      flying: up > 0.03,
      // Apoyado en el helipuerto después del viaje: carga la batería hasta que le toca salir de nuevo
      charge: v >= 0.58 ? Math.min(1, (v - 0.58) / 0.4) : undefined,
    });
  }
  const tint = (color: string, alpha: number) => color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
  // La carga, detrás del dron: el helipuerto se enciende y proyecta un tubo de luz (unos haces que suben desde el aro)
  const chargeBack = (d: Drone) => {
    const pulse = 0.5 + 0.5 * Math.sin(t / 260);
    ring(d.x, d.y, top + 0.03, 1.06);
    ctx.fillStyle = tint(d.color, 0.1 + 0.08 * pulse);
    ctx.fill();
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + t / 2600;
      const foot = at(d.x + Math.cos(ang) * 1.06, d.y + Math.sin(ang) * 1.06, top + 0.03);
      const head = at(d.x + Math.cos(ang) * 1.06, d.y + Math.sin(ang) * 1.06, top + 1.5);
      const g = ctx.createLinearGradient(0, foot.y, 0, head.y);
      g.addColorStop(0, tint(d.color, 0.45));
      g.addColorStop(1, tint(d.color, 0));
      ctx.strokeStyle = g;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(foot.x, foot.y);
      ctx.lineTo(head.x, head.y);
      ctx.stroke();
    }
  };
  // Y delante: los aros de energía que suben y se cierran sobre él, y arriba la batería llenándose
  const chargeFront = (d: Drone) => {
    const charge = d.charge ?? 0;
    for (let i = 0; i < 4; i++) {
      const f = (t / 1500 + i / 4) % 1;
      ring(d.x, d.y, top + 0.05 + f * 1.5, 1.06 - f * 0.45);
      ctx.strokeStyle = tint(d.color, 0.75 * (1 - f));
      ctx.lineWidth = 0.7;
      ctx.shadowColor = d.color;
      ctx.shadowBlur = 3;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // La batería: el contorno, lo que lleva cargado (el último tramo titila) y el borne
    const c = at(d.x, d.y, top + 2.15);
    const [w, h] = [13, 5];
    ctx.fillStyle = "rgba(2, 8, 14, 0.75)";
    ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
    const full = charge >= 0.99;
    const lit = full || Math.floor(t / 350) % 2 === 0;
    const cells = 5;
    const done = Math.floor(charge * cells);
    for (let i = 0; i < cells; i++) {
      if (i > done || (i === done && (!lit || full))) continue;
      ctx.fillStyle = tint(d.color, i === done ? 0.6 : 1);
      ctx.fillRect(c.x - w / 2 + 1 + i * ((w - 2) / cells), c.y - h / 2 + 1, (w - 2) / cells - 0.5, h - 2);
    }
    ctx.strokeStyle = tint(d.color, 0.95);
    ctx.lineWidth = 0.6;
    ctx.shadowColor = d.color;
    ctx.shadowBlur = full ? 6 : 3;
    ctx.strokeRect(c.x - w / 2, c.y - h / 2, w, h);
    ctx.shadowBlur = 0;
    ctx.fillStyle = tint(d.color, 0.95);
    ctx.fillRect(c.x + w / 2, c.y - 1.2, 1.3, 2.4);
  };
  // De atrás para adelante (en esta vista, lo que tiene más «y − x» queda detrás)
  // Los equipos de comunicaciones, antes que los drones (que les pasan por delante); el radar marca a todos
  roofGear(ctx, a, roofZ, t, [...drones, ...patrolDrones(a, roofZ, t)]);
  drones.sort((p, q) => q.y - q.x - (p.y - p.x));
  for (const d of drones) {
    if (d.charge !== undefined) chargeBack(d);
    drawDrone(ctx, b, d, t, top);
    if (d.charge !== undefined) chargeFront(d);
  }
}

/**
 * Los drones **vigilantes**, que recorren todo el edificio por fuera: dos le dan vueltas en espiral (suben hasta pasar
 * la terraza y bajan hasta la vereda, cada uno para su lado) y otro revisa el frente, yendo y viniendo a lo ancho
 * mientras cambia de altura. Hacen la ronda **por paradas**: avanzan un tramo, se quedan quietos frente al edificio y
 * lo barren con su reflector (`look` y `scan`), y siguen. Nunca pisan la planta del edificio: así, para saber si uno
 * queda tapado alcanza con mirar de qué lado está (`droneHidden`).
 */
function patrolDrones(a: BuildingAtlas, roofZ: number, t: number): Drone[] {
  const m = a.medidas;
  const low = groundZ(a) + 1.4;
  const high = roofZ + m.losa + 2.8;
  const ease = (u: number) => u * u * (3 - 2 * u);
  // De 0 a 1 y de vuelta a 0, frenando en las puntas
  const wave = (u: number) => {
    const f = ((u % 1) + 1) % 1;
    return ease(f < 0.5 ? f * 2 : 2 - f * 2);
  };
  // La ronda por paradas: de cada tramo, el primer 62 % es viaje y el resto, quieto vigilando. Devuelve por dónde va
  // (la misma vuelta de 0 a 1, pero a los saltos) y cuánto está vigilando (0 viajando; sube y baja suave en la parada)
  const beat = (u: number, stops: number) => {
    const f = (((u * stops) % 1) + 1) % 1;
    const go = Math.min(1, f / 0.62);
    const still = f <= 0.62 ? 0 : (f - 0.62) / 0.38;
    return { at: (Math.floor(u * stops) + ease(go)) / stops, scan: Math.sin(still * Math.PI) ** 0.5 };
  };
  // Una vuelta alrededor: un rectángulo de puntas redondas (con una elipse cortaría las esquinas del edificio)
  const round = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
  // Adónde apunta el reflector: al punto del edificio que tiene enfrente, un poco más abajo; vigilando, lo barre a lo
  // largo de esa cara
  const watch = (x: number, y: number, z: number, scan: number, k: number) => {
    const sweep = Math.sin(t / 430 + k * 2) * 1.6 * scan;
    const side = Math.abs(x) > m.ancho / 2 && Math.abs(y) <= m.fondo / 2 + 1;
    const lim = (v: number, half: number) => Math.max(-half, Math.min(half, v));
    return { x: lim(x + (side ? 0 : sweep), m.ancho / 2), y: lim(y + (side ? sweep : 0), m.fondo / 2), z: Math.max(groundZ(a) + 0.3, Math.min(roofZ + m.losa, z - 0.9)) };
  };
  const out: Drone[] = [];
  for (const [k, dir, lapMs, climbMs, shift, far, color] of [
    [0, 1, 46_000, 150_000, 0, 0, "rgb(255, 93, 108)"],
    [1, -1, 58_000, 190_000, 0.5, 1, "rgb(178, 120, 255)"],
  ] as const) {
    const lap = beat(t / lapMs, 8);
    const ang = (dir * lap.at + shift) * Math.PI * 2;
    const x = round(Math.cos(ang)) * (m.ancho / 2 + 2.2 + far);
    const y = round(Math.sin(ang)) * (m.fondo / 2 + 3.2 + far);
    const z = low + (high - low) * wave(t / climbMs + shift) + Math.sin(t / 600 + shift * 9) * 0.12;
    out.push({ x, y, z, color, flying: true, look: watch(x, y, z, lap.scan, k), scan: lap.scan });
  }
  const pass = beat(t / 40_000, 6);
  const x = Math.cos(pass.at * Math.PI * 2) * (m.ancho / 2 + 0.8);
  const y = -m.fondo / 2 - 3.6;
  const z = low + (high - 2.2 - low) * wave(t / 200_000 + 0.3) + Math.sin(t / 520) * 0.1;
  out.push({ x, y, z, color: "rgb(110, 231, 168)", flying: true, look: watch(x, y, z, pass.scan, 2), scan: pass.scan });
  return out;
}

/** Si un dron de los que andan por fuera queda detrás del edificio (la cámara mira desde +X −Y: se ven el frente y el costado derecho). */
function droneHidden(a: BuildingAtlas, d: Drone): boolean {
  return !(d.y < -a.medidas.fondo / 2 || d.x > a.medidas.ancho / 2);
}

/** Un dron. `look` y `scan`: adónde apunta su reflector (los vigilantes) y cuánto está vigilando en este momento (0 a 1). */
type Drone = { x: number; y: number; z: number; color: string; flying: boolean; look?: Vec3; scan?: number; /** Cargando en su helipuerto: cuánto lleva (0 a 1). */ charge?: number };

/** Un dron: la pieza de Blender, con sus hélices y sus luces. `top`: la terraza, si le da sombra (null: anda por fuera). */
function drawDrone(ctx: Ctx, b: BuildingArt, d: Drone, t: number, top: number | null) {
  const a = b.atlas;
  const m = a.medidas;
  const at = (x: number, y: number, z: number) => project(a, { x, y, z });
  // Su sombra, solo mientras vuela sobre la terraza (los que andan por fuera no dan sombra en nada)
  if (top !== null && Math.abs(d.x) < m.ancho / 2 && Math.abs(d.y) < m.fondo / 2) {
    const s = at(d.x, d.y, top + 0.02);
    const high = Math.min(1, (d.z - top) / 3);
    ctx.fillStyle = `rgba(0, 4, 12, ${0.4 - 0.25 * high})`;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 13 - high * 4, 6.5 - high * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // El dron, hecho en Blender (`edificio-dron`): el juego le pone encima lo que se mueve y lo que es de su color
  const r = a.piezas.dron;
  const dm = m.dron;
  const c = at(d.x, d.y, d.z);
  const on = (dx: number, dy: number, dz: number) => {
    const o = project(a, { x: dx * DRONE_SIZE, y: dy * DRONE_SIZE, z: dz * DRONE_SIZE });
    return { x: c.x + o.x, y: c.y + o.y };
  };
  // La luz de la panza, que alumbra hacia abajo mientras vuela
  const belly = on(0, 0, dm.luzZ);
  if (d.flying) {
    const glow = ctx.createRadialGradient(belly.x, belly.y + 3, 0, belly.x, belly.y + 3, 9);
    glow.addColorStop(0, d.color.replace("rgb(", "rgba(").replace(")", ", 0.35)"));
    glow.addColorStop(1, d.color.replace("rgb(", "rgba(").replace(")", ", 0)"));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(belly.x, belly.y + 3, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // El reflector de los vigilantes: un haz desde la cámara hasta el edificio, con la marca de lo que mira; cuando se
  // para a vigilar, se enciende y la marca late
  if (d.look) {
    const tint = (alpha: number) => d.color.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
    const scan = d.scan ?? 0;
    const to = at(d.look.x, d.look.y, d.look.z);
    const len = Math.hypot(to.x - belly.x, to.y - belly.y) || 1;
    const w = 5 + 5 * scan;
    const nx = (-(to.y - belly.y) / len) * w;
    const ny = ((to.x - belly.x) / len) * w;
    const beam = ctx.createLinearGradient(belly.x, belly.y, to.x, to.y);
    beam.addColorStop(0, tint(0.16 + 0.5 * scan));
    beam.addColorStop(1, tint(0.04 + 0.16 * scan));
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(belly.x, belly.y);
    ctx.lineTo(to.x + nx, to.y + ny);
    ctx.lineTo(to.x - nx, to.y - ny);
    ctx.closePath();
    ctx.fill();
    const pulse = 0.5 + 0.5 * Math.sin(t / 140);
    ctx.strokeStyle = tint(0.2 + scan * (0.35 + 0.35 * pulse));
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.ellipse(to.x, to.y, w, w * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (scan > 0.05) {
      ctx.fillStyle = tint(0.1 * scan);
      ctx.fill();
      // (la mira: una cruz chiquita en el centro)
      ctx.beginPath();
      ctx.moveTo(to.x - 1.6, to.y);
      ctx.lineTo(to.x + 1.6, to.y);
      ctx.moveTo(to.x, to.y - 1.2);
      ctx.lineTo(to.x, to.y + 1.2);
      ctx.stroke();
    }
  }
  ctx.drawImage(b.img, r.x, r.y, r.w, r.h, c.x - r.ox * DRONE_SIZE, c.y - r.oy * DRONE_SIZE, (r.w / a.escala) * DRONE_SIZE, (r.h / a.escala) * DRONE_SIZE);
  // Las hélices: en vuelo, un disco tenue con dos palas que giran; apoyado, las palas quietas
  dm.rotores.forEach(([rx, ry], i) => {
    const hub = on(rx, ry, dm.rotorZ);
    const blade = (ang: number, alpha: number) => {
      const p0 = on(rx - Math.cos(ang) * dm.helice, ry - Math.sin(ang) * dm.helice, dm.rotorZ);
      const p1 = on(rx + Math.cos(ang) * dm.helice, ry + Math.sin(ang) * dm.helice, dm.rotorZ);
      ctx.strokeStyle = `rgba(225, 246, 255, ${alpha})`;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    };
    ctx.lineCap = "round";
    ctx.lineWidth = 0.7;
    if (d.flying) {
      ctx.fillStyle = "rgba(200, 240, 255, 0.2)";
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const p = on(rx + Math.cos((k / 16) * Math.PI * 2) * dm.helice, ry + Math.sin((k / 16) * Math.PI * 2) * dm.helice, dm.rotorZ);
        if (k) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      }
      ctx.fill();
      // (cada rotor a su vuelta, y los vecinos al revés, como en un dron de verdad)
      const turn = (t / 26) * (i % 2 ? -1 : 1) + i * 0.8;
      blade(turn, 0.75);
      blade(turn + Math.PI / 2, 0.35);
    } else blade(0.6 + i * 1.1, 0.8);
    ctx.fillStyle = "#0b1322";
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, 0.7, 0, Math.PI * 2);
    ctx.fill();
  });
  // Sus luces: la de la cámara, fija, y la baliza de arriba, que parpadea
  ctx.fillStyle = d.color;
  ctx.shadowColor = d.color;
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.arc(belly.x, belly.y + 0.6, 1.2, 0, Math.PI * 2);
  ctx.fill();
  const blink = Math.floor(t / 300) % 3 !== 0;
  const tip = on(-0.1, 0.1, dm.balizaZ);
  ctx.shadowBlur = blink ? 5 : 0;
  ctx.globalAlpha = blink ? 1 : 0.3;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

/** La sala de una oficina ya dibujada: su lienzo, dónde quedó la baldosa (0, 0) y con cuántos píxeles por píxel del juego. */
export type RoomShot = { canvas: HTMLCanvasElement; ox: number; oy: number; s: number; gx: number; gy: number };

/**
 * Dibuja la oficina de `world` en su lienzo aparte, con unos `px` píxeles por cada píxel del juego (lo justo para
 * que, pegada en su ala, se vea nítida). Es la sala entera, con sus paredes, sus puestos y su equipo, sin fondo.
 */
export function renderRoom(shot: RoomShot | null, world: OfficeWorld, art: Art | null, px: number, vos: VosLook | null = null, looks: Record<string, Partial<Look> | null | undefined> | null = null): RoomShot {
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
  drawOffice(ctx, world, cw, ch, { art, compact: true, bare: true, vos, looks });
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
function sprite(ctx: Ctx, art: Art, name: string, f: { row: number; col: number; flip: boolean }, p: Point, scale: number, suit: number | null = null) {
  if (art.clara) {
    // En la oficina clara, Vos es una persona de saco (del color de su oficina), como en su sala
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(scale, scale);
    // (las filas de la hoja de Vos no son las de las personas: ahí la 2 es sentada frente al escritorio, de espaldas.
    // Caminar de frente es la 3, de espaldas la 4, y quien entrega algo lo lleva adelante: la 5)
    const row = f.row === 2 ? 3 : f.row === 3 ? 4 : f.row === 4 ? 5 : 1;
    const ok = person(ctx, art.clara, vosLook(suit), { ...f, row }, 0, 0);
    ctx.restore();
    return ok;
  }
  const sheet = art.atlas.robots[name];
  if (!sheet) return false;
  const row = sheet.filas.includes(f.row) ? f.row : 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(scale, scale);
  const ok = robot(ctx, art, name, { ...f, row }, 0, 0, 0, suit);
  ctx.restore();
  return ok;
}

function shadow(ctx: Ctx, p: Point, w: number) {
  ctx.fillStyle = DAY ? "rgba(40, 60, 100, 0.16)" : "rgba(0, 4, 12, 0.45)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w / 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function tag(ctx: Ctx, text: string, p: Point, color: string) {
  ctx.font = "600 6px ui-sans-serif, system-ui, sans-serif";
  const w = ctx.measureText(text).width + 7;
  ctx.fillStyle = DAY ? "rgba(255, 255, 255, 0.94)" : "rgba(2, 6, 12, 0.86)";
  ctx.strokeStyle = color;
  ctx.lineWidth = DAY ? 0.8 : 0.5;
  ctx.beginPath();
  ctx.roundRect(p.x - w / 2, p.y - 9.5, w, 9.5, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = DAY ? "#1f2a44" : "#d8fbff";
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
  // (de día, las baldosas claras de la oficina clara: `L_FLOOR` en `draw.ts`)
  glass.addColorStop(0, DAY ? "#eef2f8" : "rgba(22, 34, 66, 0.75)");
  glass.addColorStop(1, DAY ? "#dfe6f0" : "rgba(10, 16, 34, 0.55)");
  path(ctx, [q(x0, y0), q(x1, y0), q(x1, y1), q(x0, y1)]);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.lineWidth = 0.6 * tile;
  const line = (p: Point, r: Point, strong: boolean) => {
    ctx.strokeStyle = DAY ? (strong ? "rgba(120, 140, 172, 0.30)" : "rgba(120, 140, 172, 0.16)") : strong ? `rgba(${CYAN}, 0.22)` : `rgba(${CYAN}, 0.09)`;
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
    light.addColorStop(0, DAY ? `rgba(255, 255, 255, ${0.85 * open})` : `rgba(190, 248, 255, ${0.75 * open})`);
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
    ctx.fillStyle = DAY ? "#cfd8e6" : "#232a4a";
    ctx.fill();
    ctx.strokeStyle = DAY ? "rgba(120, 136, 164, 0.9)" : "rgba(10, 14, 30, 0.9)";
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
      ctx.fillStyle = DAY ? "rgba(150, 196, 246, 0.95)" : "rgba(20, 90, 140, 0.9)";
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
 * Los frentes del tablero del proyecto, en la playa de los frentes (la tarima de la vereda, con un lugar marcado para
 * cada uno): un cubo por frente. Encendido y con un haz hacia arriba el que se puede empezar, apagado el que espera a
 * otro, ámbar y con su lugar latiendo el que tiene una oficina, y verde con su tilde el terminado.
 */
/**
 * Los cubos de los frentes. `picked`: el que alguien fue a buscar (su id): mientras lo va a buscar late, y cuando se lo
 * lleva ya no está en la vereda. `afterRow`: se llama al terminar cada fila (la de atrás primero), para dibujar entre
 * una y otra a quien camina por ahí.
 */
function drawFronts(ctx: Ctx, a: BuildingAtlas, fronts: BuildingFront[], hover: number | null, t: number, picked: { id: string; gone: boolean } | null = null, afterRow: (y: number) => void = () => {}) {
  const shown = Math.min(fronts.length, frontRoom(a));
  const h = FRONT_SIZE / 2;
  // Si no entran de a uno van apilados; se dibujan de atrás para adelante y cada pila de abajo para arriba
  let lastY: number | null = null;
  for (const i of frontOrder(a, shown)) {
    const f = fronts[i];
    const at = frontSpot(a, i, shown);
    // Si tiene otro encima: no flota, ni proyecta su haz, ni se le ve la cara de arriba
    const onTop = i < frontCapacity(a);
    const onDeck = frontSlot(a, i, shown).level === 0;
    // Cambia la fila: lo que camina entre las dos va acá
    if (lastY !== null && lastY !== at.y) afterRow(at.y);
    lastY = at.y;
    const wanted = picked?.id === f.id;
    if (wanted && picked?.gone) continue;
    // El que se puede empezar flota apenas; el que se señala (o el que van a buscar), sube un poco más
    const lift = (hover === i ? 0.22 : 0) + (wanted ? 0.16 + 0.1 * Math.sin(t / 160) : 0) + (f.state === "ready" && onTop ? 0.06 + 0.05 * Math.sin(t / 520 + i) : 0);
    const q = (dx: number, dy: number, dz: number) => project(a, { x: at.x + dx, y: at.y + dy, z: at.z + dz + lift });
    const [top, left, right, glow] = FRONT_COLORS[f.state];
    if (onDeck) shadow(ctx, project(a, at), 6);
    // El que está en curso: su lugar de la playa late
    if (f.state === "doing" && onDeck) {
      const g = FRONT_SIZE / 2 + 0.07 + 0.05 * Math.sin(t / 300 + i);
      path(ctx, [project(a, { x: at.x - g, y: at.y - g, z: at.z }), project(a, { x: at.x + g, y: at.y - g, z: at.z }), project(a, { x: at.x + g, y: at.y + g, z: at.z }), project(a, { x: at.x - g, y: at.y + g, z: at.z })]);
      ctx.strokeStyle = `rgba(${glow}, ${0.55 + 0.35 * Math.sin(t / 300 + i)})`;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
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
    // Los filos de la cara de arriba, con luz (los que esperan, apenas)
    ctx.strokeStyle = f.state === "blocked" ? "rgba(140, 160, 210, 0.35)" : "rgba(255, 255, 255, 0.7)";
    ctx.lineWidth = 0.4;
    ctx.stroke();
    path(ctx, [q(h, -h, 0), q(h, -h, FRONT_SIZE)]);
    ctx.stroke();
    if (f.state === "ready" && onTop) {
      // El que se puede empezar proyecta un haz hacia arriba: se lo ve de lejos
      const foot = q(0, 0, FRONT_SIZE);
      const head = q(0, 0, FRONT_SIZE + 1.0 + 0.15 * Math.sin(t / 700 + i));
      const beam = ctx.createLinearGradient(0, foot.y, 0, head.y);
      beam.addColorStop(0, `rgba(${glow}, 0.5)`);
      beam.addColorStop(1, `rgba(${glow}, 0)`);
      ctx.fillStyle = beam;
      ctx.fillRect(foot.x - 2.2, head.y, 4.4, foot.y - head.y);
    } else if (f.state === "done" && onTop) {
      // El terminado lleva su tilde en la cara de arriba
      const tick = [q(-0.14, 0.02, FRONT_SIZE), q(-0.02, -0.12, FRONT_SIZE), q(0.18, 0.16, FRONT_SIZE)];
      ctx.beginPath();
      ctx.moveTo(tick[0].x, tick[0].y);
      ctx.lineTo(tick[1].x, tick[1].y);
      ctx.lineTo(tick[2].x, tick[2].y);
      ctx.strokeStyle = "#0d4a2c";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (hover === i || wanted) {
      path(ctx, [q(-h, -h, FRONT_SIZE), q(-h, h, FRONT_SIZE), q(h, h, FRONT_SIZE), q(h, h, 0), q(h, -h, 0), q(-h, -h, 0)]);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }
  afterRow(Number.NEGATIVE_INFINITY);
  // Los que no entraron ni apilados
  if (fronts.length > shown) tag(ctx, `+${fronts.length - shown}`, project(a, { ...frontSpot(a, frontCapacity(a) - 1), z: groundZ(a) + FRONT_SIZE * 3 + 1.2 }), `rgba(${CYAN}, 0.8)`);
}

/** El cubo de un frente, chico, que alguien lleva en alto: su base está en `p` (en pantalla). */
function carriedCube(ctx: Ctx, a: BuildingAtlas, p: Point, t: number) {
  const h = 0.17;
  const bob = Math.sin(t / 180) * 0.6;
  const q = (dx: number, dy: number, dz: number) => {
    const d = project(a, { x: dx, y: dy, z: dz });
    return { x: p.x + d.x, y: p.y + d.y + bob };
  };
  const [top, left, right, glow] = FRONT_COLORS.doing;
  ctx.shadowColor = `rgba(${glow}, 0.95)`;
  ctx.shadowBlur = 6;
  path(ctx, [q(-h, -h, 0), q(h, -h, 0), q(h, -h, 2 * h), q(-h, -h, 2 * h)]);
  ctx.fillStyle = left;
  ctx.fill();
  ctx.shadowBlur = 0;
  path(ctx, [q(h, -h, 0), q(h, h, 0), q(h, h, 2 * h), q(h, -h, 2 * h)]);
  ctx.fillStyle = right;
  ctx.fill();
  path(ctx, [q(-h, -h, 2 * h), q(h, -h, 2 * h), q(h, h, 2 * h), q(-h, h, 2 * h)]);
  ctx.fillStyle = top;
  ctx.fill();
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
  /** Las entregas entre oficinas en curso: alguien le lleva a otra oficina lo que le pidió (`deliveryPose`). */
  deliveries?: Delivery[];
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
  // Los colores de lo que se dibuja encima: los del edificio de día o los de siempre
  DAY = Boolean(a.claro);
  CYAN = DAY ? "47, 111, 237" : "62, 230, 240";
  // Si se sabe cuál es la oficina de esta PC, su ala va iluminada y las demás, más oscuras
  const anyMine = offices.some((o) => o.mine);
  // Las personas, un poco más grandes que en su sala (es lo que se mira) y del mismo tamaño caminando que viajando
  const small = m.sala[2] * 1.2;
  // Los drones vigilantes, que recorren el edificio por fuera: los que pasan por detrás van primero (el edificio los tapa)
  const patrol = patrolDrones(a, floorZ(a, floors), t);
  for (const d of patrol) if (droneHidden(a, d)) drawDrone(ctx, b, d, t, null);
  piece(ctx, b, "base", { x: 0, y: 0, z: 0 });

  // Quien fue a buscar el cubo de un frente (un mandado): lo lleva en alto desde que lo levanta
  const job = state.errand ?? null;
  // A qué altura de la persona va el cubo que lleva (píxeles del juego sobre sus pies)
  const overHead = 36 * small;
  // Cada oficina, con su color: el traje de su Vos y su cartel (sin color, el azul y el ámbar de siempre)
  const suitOf = (i: number) => offices[i]?.hue ?? null;
  const colorOf = (i: number, alpha: number) => `rgba(${suitOf(i) === null ? AMBER : hueRgb(suitOf(i)!)}, ${alpha})`;
  const drawPerson = (i: number) => {
    const p = state.people[i];
    if (!art || !p) return;
    const at = project(a, p.pos);
    shadow(ctx, at, 6 * small);
    const row = p.walking ? (p.back ? 3 : 2) : 1;
    const col = p.walking ? Math.floor(t / 140) % 4 : Math.floor(t / 500) % 4;
    const flip = p.walking ? (p.back ? !p.flip : p.flip) : false;
    // (solo el traje, del color de su oficina: girar todos los tonos de una persona le deja la piel verde)
    sprite(ctx, art, "vos-hoja", { row, col, flip }, at, small, suitOf(i));
    if (job?.office === i && job.carrying && !job.done) carriedCube(ctx, a, { x: at.x, y: at.y - overHead }, t);
  };

  // La vereda: los cubos de los frentes y, entre sus filas, quien salió a buscar uno
  const walkers = state.people.map((_, i) => i).filter((i) => onSidewalk(state, i));
  const drawn = new Set<number>();
  const walkersBehind = (y: number) => {
    for (const i of walkers) {
      if (drawn.has(i) || state.people[i].pos.y <= y) continue;
      drawn.add(i);
      drawPerson(i);
      if (offices[i]) tag(ctx, offices[i].person, project(a, { ...state.people[i].pos, z: state.people[i].pos.z + 2.6 }), colorOf(i, 0.9));
    }
  };
  if (view.fronts?.length) drawFronts(ctx, a, view.fronts, view.hoverFront ?? null, t, job && !job.done ? { id: job.front, gone: job.carrying } : null, walkersBehind);
  walkersBehind(Number.NEGATIVE_INFINITY);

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
        // (de día, en vez de oscurecer se vela: un vidrio esmerilado sobre la que no tiene oficina, no contesta o es de otra PC)
        ctx.fillStyle = DAY
          ? !office
            ? "rgba(214, 224, 238, 0.45)"
            : off
              ? "rgba(196, 206, 222, 0.86)"
              : dim
                ? `rgba(226, 233, 244, ${hover ? 0.1 : 0.4})`
                : `rgba(${CYAN}, ${hover ? 0.1 : office?.mine ? 0.03 : 0.02})`
          : !office
            ? "rgba(2, 5, 10, 0.4)"
            : off
              ? "rgba(2, 5, 10, 0.78)"
              : dim
                ? `rgba(2, 6, 14, ${hover ? 0.18 : 0.52})`
                : `rgba(${CYAN}, ${hover ? 0.12 : office?.mine ? 0.06 : 0.035})`;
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
  roofLife(ctx, b, floorZ(a, floors), t);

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
      const feet = project(a, { ...base, z: c.z + 0.1 });
      sprite(ctx, art, "vos-hoja", { row: 1, col: Math.floor(t / 500) % 4, flip: false }, feet, small, suitOf(c.rider));
      if (job?.office === c.rider && job.carrying && !job.done) carriedCube(ctx, a, { x: feet.x, y: feet.y - overHead }, t);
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
    if (c.rider !== null && offices[c.rider] && seen > 0.5) tag(ctx, offices[c.rider].person, q(0, 0, ch + 0.6), colorOf(c.rider, 0.9));
  });

  // Las entregas entre oficinas: quien le lleva a otra oficina lo que le pidió. Va con el cubo en alto (a la ida), por
  // el hueco del ascensor sobre una plataforma de luz, y con su nombre para que se sepa de qué oficina sale
  for (const d of view.deliveries ?? []) {
    const pose = art ? deliveryPose(a, d, t) : null;
    if (!pose || !art) continue;
    const at = project(a, { ...pose.pos, z: pose.pos.z + (pose.riding ? 0.1 : 0) });
    if (pose.riding) {
      // La plataforma: un rombo de luz bajo los pies y su haz hacia abajo
      const r = 0.55;
      const corners = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ].map(([dx, dy]) => project(a, { x: pose.pos.x + dx, y: pose.pos.y + dy, z: pose.pos.z + 0.05 }));
      path(ctx, corners);
      ctx.fillStyle = colorOf(d.from, 0.35);
      ctx.fill();
      ctx.strokeStyle = colorOf(d.from, 0.95);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else shadow(ctx, at, 6 * small);
    const row = pose.walking ? (pose.back ? 3 : 2) : pose.giving ? 4 : 1;
    const col = pose.walking ? Math.floor(t / 110) % 4 : Math.floor(t / 400) % 4;
    sprite(ctx, art, "vos-hoja", { row, col, flip: pose.walking ? (pose.back ? !pose.flip : pose.flip) : false }, at, small, suitOf(d.from));
    if (pose.carrying) carriedCube(ctx, a, { x: at.x, y: at.y - overHead }, t);
    if (offices[d.from]) tag(ctx, offices[d.from].person, project(a, { ...pose.pos, z: pose.pos.z + 2.6 }), colorOf(d.from, 0.95));
    // Al entregar: un destello en el ala que lo recibe
    if (pose.giving) {
      for (const f of officeFaces(a, d.to)) {
        path(ctx, f);
        ctx.strokeStyle = `rgba(74, 222, 128, ${0.5 + 0.4 * Math.sin(t / 120)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
  }

  // Los drones que pasan por delante del edificio
  for (const d of patrol) if (!droneHidden(a, d)) drawDrone(ctx, b, d, t, null);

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
