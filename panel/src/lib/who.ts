/**
 * Quién hace un pedido al panel: por dónde llegó (la ventana de opensoma o el celular), desde qué celular, con qué
 * cuenta de opensoma y en qué PC. Lo arma opensoma en encabezados que agrega el proceso principal (`desktop/main.cjs`
 * para la ventana, `desktop/lib/mobile.cjs` para lo que reenvía del celular): las pantallas no los eligen.
 *
 * Se guarda con cada acción sobre una sesión (`recordPersonAction` del motor), para saber quién decidió qué cuando
 * hay más de una persona o más de una PC (docs/es/arquitectura/18-propuesta-varias-oficinas.md, etapa 0).
 *
 * Sin opensoma (el panel abierto con `next dev`) no hay encabezados: queda «panel», sin cuenta ni PC.
 */
export type Who = {
  /** Por dónde llegó: la ventana de esta PC, el celular, u otra PC (de la cuenta o de la organización) */
  via: "panel" | "celular" | "pc";
  /** El id del celular vinculado (si vino del celular). */
  device: string | null;
  deviceName: string | null;
  /** El email de la cuenta de opensoma de esta PC (si inició sesión). */
  account: string | null;
  /** El nombre de la PC que atendió el pedido. */
  floor: string | null;
  /** El nombre de la PC desde la que se pidió (si vino de otra PC). */
  fromFloor?: string | null;
};

// Los valores viajan codificados (un encabezado no lleva acentos ni eñes)
function header(req: Request, name: string, max: number): string | null {
  const raw = req.headers.get(name);
  if (!raw) return null;
  let v = raw;
  try {
    v = decodeURIComponent(raw);
  } catch {
    /* vino sin codificar: se usa tal cual */
  }
  v = v.trim().slice(0, max);
  return v || null;
}

export function whoFrom(req: Request): Who {
  const device = header(req, "x-opensoma-celular", 80);
  const fromFloor = header(req, "x-opensoma-otra-pc", 80);
  return {
    via: fromFloor ? "pc" : device ? "celular" : "panel",
    ...(fromFloor ? { fromFloor } : {}),
    device,
    deviceName: header(req, "x-opensoma-celular-nombre", 80),
    account: header(req, "x-opensoma-cuenta", 200),
    floor: header(req, "x-opensoma-piso", 80),
  };
}
