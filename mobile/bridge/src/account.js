/**
 * Cuentas de opensoma en el puente: la persona entra con su email y un código de un solo uso (sin contraseñas), en
 * opensoma y en el celular. Así el celular ve las PCs de su cuenta y se vincula sin escanear nada.
 *
 * Una cuenta = un Durable Object (Cuenta), identificado por el hash del email. Guarda:
 *  - el código de entrada vigente (solo su hash; vence en 10 minutos, pocos intentos, pocos envíos por hora);
 *  - las sesiones de cada dispositivo (solo el hash del token);
 *  - las PCs de la cuenta (la PC prueba que es suya con su secreto, que verifica su PcHub).
 *
 * El token de sesión es "<id de cuenta>.<aleatorio>": el puente sabe a qué cuenta ir sin guardar índices aparte.
 */

const CODE_TTL_MS = 10 * 60_000;
const MAX_TRIES = 5;
const MAX_SENDS_PER_HOUR = 5;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const ACCOUNT_ID = /^[a-f0-9]{32}$/;

export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization" };
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS } });
export const bearer = (req) => (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Comparación que no deja adivinar por tiempos. */
export function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export const normalizeEmail = (e) => String(e ?? "").trim().toLowerCase();
export const accountIdFor = async (email) => (await sha256(`opensoma-cuenta:${normalizeEmail(email)}`)).slice(0, 32);

/** Código de 6 dígitos. */
function loginCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}

/** Manda el código por email (Resend). En modo prueba no se manda: se devuelve en la respuesta. */
async function sendCode(env, email, code) {
  if (env.MODO_PRUEBA === "1") {
    // Para probar en la PC: el código se ve en la terminal del puente local
    console.log(`[modo prueba] código para ${email}: ${code}`);
    return { ok: true };
  }
  if (!env.RESEND_API_KEY) return { ok: false, error: "El puente no tiene configurado el envío de emails (falta RESEND_API_KEY)" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_DESDE || "opensoma <onboarding@resend.dev>",
      to: [email],
      subject: `Tu código de opensoma: ${code}`,
      text: `Tu código para entrar a opensoma es ${code}\n\nVence en 10 minutos. Si no lo pediste, ignorá este email.`,
      html: `<p>Tu código para entrar a opensoma es</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p style="color:#666">Vence en 10 minutos. Si no lo pediste, ignorá este email.</p>`,
    }),
  }).catch((err) => ({ ok: false, statusText: String(err) }));
  if (!res.ok) {
    const detail = typeof res.text === "function" ? await res.text().catch(() => "") : res.statusText;
    return { ok: false, error: `No se pudo mandar el email (${res.status ?? "sin conexión"}): ${String(detail).slice(0, 200)}` };
  }
  return { ok: true };
}

export class Cuenta {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(req) {
    const url = new URL(req.url);
    const route = `${req.method} ${url.pathname}`;
    // Igual que en PcHub: el cuerpo se lee antes de responder
    if (req.method === "POST") req = new Request(req.url, { method: "POST", headers: req.headers, body: await req.text() });
    try {
      if (route === "POST /cuenta/codigo") return await this.requestCode(req);
      if (route === "POST /cuenta/entrar") return await this.signIn(req);
      const session = await this.sessionFor(req);
      if (!session) return json({ error: "Tu sesión venció: volvé a entrar con tu email" }, 401);
      if (route === "GET /cuenta/pcs") return json({ email: (await this.state.storage.get("cuenta"))?.email ?? null, pcs: await this.pcsWithState() });
      if (route === "POST /cuenta/vincular") return await this.linkPhone(req, session);
      if (route === "POST /cuenta/salir") return await this.signOut(session);
      return json({ error: "Ruta desconocida" }, 404);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }

  async requestCode(req) {
    const { email } = await req.json().catch(() => ({}));
    const mail = normalizeEmail(email);
    if (!EMAIL.test(mail)) return json({ error: "Escribí un email válido" }, 400);
    const now = Date.now();
    const sends = ((await this.state.storage.get("envios")) ?? []).filter((t) => now - t < 3_600_000);
    if (sends.length >= MAX_SENDS_PER_HOUR) return json({ error: "Pediste muchos códigos: esperá un rato y probá de nuevo" }, 429);
    const code = loginCode();
    const sent = await sendCode(this.env, mail, code);
    if (!sent.ok) return json({ error: sent.error }, 502);
    await this.state.storage.put("envios", [...sends, now]);
    await this.state.storage.put("codigo", { hash: await sha256(code), vence: now + CODE_TTL_MS, intentos: 0 });
    return json({ ok: true, vence: now + CODE_TTL_MS, ...(this.env.MODO_PRUEBA === "1" ? { codigo: code } : {}) });
  }

  /** Entra con el código. Una PC además prueba que es suya con su secreto; un celular recibe la lista de PCs. */
  async signIn(req) {
    const { email, codigo, tipo, nombre, pc, secreto } = await req.json().catch(() => ({}));
    const mail = normalizeEmail(email);
    if (!["pc", "celular"].includes(tipo)) return json({ error: "Tipo de dispositivo inválido" }, 400);
    const c = await this.state.storage.get("codigo");
    if (!c || Date.now() > c.vence) return json({ error: "El código venció: pedí uno nuevo" }, 410);
    if (c.intentos >= MAX_TRIES) {
      await this.state.storage.delete("codigo");
      return json({ error: "Demasiados intentos: pedí un código nuevo" }, 429);
    }
    if (!sameText(await sha256(String(codigo ?? "").replace(/\D/g, "")), c.hash)) {
      await this.state.storage.put("codigo", { ...c, intentos: c.intentos + 1 });
      return json({ error: "Código incorrecto" }, 401);
    }
    await this.state.storage.delete("codigo"); // un solo uso
    const id = await accountIdFor(mail);
    if (!(await this.state.storage.get("cuenta"))) await this.state.storage.put("cuenta", { id, email: mail, desde: new Date().toISOString() });

    if (tipo === "pc") {
      if (!/^[a-z0-9]{16,64}$/.test(String(pc ?? ""))) return json({ error: "Falta el id de la PC" }, 400);
      const claim = await this.hub(pc).fetch("https://interno/interno/reclamar", {
        method: "POST",
        body: JSON.stringify({ secreto, cuenta: id, email: mail }),
      });
      if (!claim.ok) return json(await claim.json(), claim.status);
      const pcs = ((await this.state.storage.get("pcs")) ?? []).filter((p) => p.id !== pc);
      await this.state.storage.put("pcs", [...pcs, { id: pc, nombre: String(nombre ?? "PC").slice(0, 80), desde: new Date().toISOString() }]);
    }

    const token = randomToken();
    const sessions = (await this.state.storage.get("sesiones")) ?? [];
    // Una PC tiene una sola sesión (la nueva reemplaza a la anterior)
    const keep = tipo === "pc" ? sessions.filter((s) => s.pc !== pc) : sessions;
    await this.state.storage.put("sesiones", [
      ...keep.slice(-49),
      { id: randomToken(8), tipo, nombre: String(nombre ?? "").slice(0, 80), tokenHash: await sha256(token), pc: tipo === "pc" ? pc : null, desde: new Date().toISOString() },
    ]);
    return json({ sesion: `${id}.${token}`, email: mail, ...(tipo === "celular" ? { pcs: await this.pcsWithState() } : {}) });
  }

  async sessionFor(req) {
    const [, token] = bearer(req).split(".");
    if (!token || token.length < 32) return null;
    const hash = await sha256(token);
    return ((await this.state.storage.get("sesiones")) ?? []).find((s) => sameText(s.tokenHash, hash)) ?? null;
  }

  hub(pc) {
    return this.env.PC.get(this.env.PC.idFromName(pc));
  }

  /** PCs de la cuenta con su estado (en línea, proyecto abierto). Las que ya no son de la cuenta se quitan. */
  async pcsWithState() {
    const account = (await this.state.storage.get("cuenta"))?.id;
    const pcs = (await this.state.storage.get("pcs")) ?? [];
    const out = [];
    for (const p of pcs) {
      const info = await this.hub(p.id)
        .fetch("https://interno/interno/info")
        .then((r) => r.json())
        .catch(() => null);
      if (!info || info.cuenta !== account) continue;
      out.push({ id: p.id, nombre: info.nombre || p.nombre, proyecto: info.proyecto ?? null, enLinea: info.enLinea, desde: p.desde });
    }
    if (out.length !== pcs.length) await this.state.storage.put("pcs", pcs.filter((p) => out.some((o) => o.id === p.id)));
    // Las conectadas primero (puede haber varias con el mismo nombre: la que tiene opensoma abierto es la que sirve)
    return out.sort((a, b) => Number(b.enLinea) - Number(a.enLinea));
  }

  /**
   * El celular elige una PC de la cuenta: la PC le da un token propio (como con el código QR). Otra PC de la cuenta
   * también se puede vincular, pero como **visor**: solo mira (la PC que la recibe rechaza todo lo que no sea leer) y
   * no recibe avisos. Así, desde opensoma se ven las sesiones de las otras PCs (los «pisos» de la Oficina).
   */
  async linkPhone(req, session) {
    if (!["celular", "pc"].includes(session.tipo)) return json({ error: "Solo un celular u otra PC se vinculan a una PC" }, 400);
    const { pc, push } = await req.json().catch(() => ({}));
    const pcs = (await this.state.storage.get("pcs")) ?? [];
    if (!pcs.some((p) => p.id === pc)) return json({ error: "Esa PC no es de tu cuenta" }, 403);
    const visor = session.tipo === "pc";
    if (visor && session.pc === pc) return json({ error: "Una PC no se vincula consigo misma" }, 400);
    const account = (await this.state.storage.get("cuenta"))?.id;
    const res = await this.hub(pc).fetch("https://interno/interno/celular", {
      method: "POST",
      body: JSON.stringify({ cuenta: account, nombre: session.nombre || (visor ? "PC" : "Celular"), push: visor ? null : (push ?? null), visor }),
    });
    return json(await res.json(), res.status);
  }

  /** Cerrar sesión en este dispositivo. Si es una PC, deja de ser de la cuenta. */
  async signOut(session) {
    const sessions = ((await this.state.storage.get("sesiones")) ?? []).filter((s) => s.id !== session.id);
    await this.state.storage.put("sesiones", sessions);
    if (session.tipo === "pc" && session.pc) {
      const account = (await this.state.storage.get("cuenta"))?.id;
      await this.hub(session.pc).fetch("https://interno/interno/soltar", { method: "POST", body: JSON.stringify({ cuenta: account }) });
      await this.state.storage.put("pcs", ((await this.state.storage.get("pcs")) ?? []).filter((p) => p.id !== session.pc));
    }
    return json({ ok: true });
  }
}
