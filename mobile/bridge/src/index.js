/**
 * Puente de opensoma: conecta opensoma (que corre en la PC de la persona) con la app del celular, sin abrir puertos
 * en la PC. La PC se conecta hacia afuera por WebSocket; el celular hace pedidos HTTP que el puente le pasa a la PC
 * y le devuelve la respuesta. Los avisos que manda la PC salen como notificaciones push (Expo Push) a los celulares
 * vinculados.
 *
 * Una PC = un Durable Object (PcHub), identificado por el id que eligió la PC. Seguridad:
 *  - La PC se identifica con un secreto propio; la primera conexión lo registra (se guarda solo el hash).
 *  - Un celular se vincula con un código de un solo uso que genera la PC (vence en 10 minutos, pocos intentos) y
 *    recibe un token propio (se guarda solo el hash). Sin token válido no hay pedidos.
 *  - Qué pedidos acepta lo decide la PC (lista cerrada); el puente solo transporta.
 *  - **Cifrado de punta a punta.** La PC y cada celular (u otra PC) tienen su par de claves; el puente guarda y
 *    reparte solo las **públicas**. Un pedido cifrado llega como `{ cifrado: { n, c } }` y se pasa tal cual, y la
 *    respuesta vuelve igual: el puente no ve qué se pide ni qué se contesta, solo quién le habla a quién y cuánto pesa.
 *    Como el puente reparte las claves públicas, podría cambiarlas: por eso el código QR lleva la de la PC y un
 *    secreto que no pasa por acá (con él la PC comprueba la del celular), y cada lado muestra un código de seguridad
 *    para comparar. Los avisos (push) van sin cifrar: son el título y un texto corto.
 *
 * Rutas:
 *   GET  /salud                                 → { ok }
 *   GET  /pc/conectar?pc=ID   (WebSocket)        Authorization: Bearer <secreto de la PC>
 *   POST /celular/vincular?pc=ID                 { codigo, nombre, push? } → { token, celular, pc }
 *   GET  /celular/estado?pc=ID                   Bearer <token> → { enLinea, pc, proyecto }
 *   POST /celular/pedido?pc=ID                   Bearer <token>  { metodo, ruta, cuerpo? } → respuesta de la PC
 *   POST /celular/push?pc=ID                     Bearer <token>  { push } → actualiza a dónde mandar los avisos
 *   POST /celular/desvincular?pc=ID              Bearer <token> → el celular se desvincula solo (se borra su token)
 *   POST /celular/clave?pc=ID                    Bearer <token>  { clave } → un vínculo de antes sube su clave pública
 *
 * Cuentas (entrar con email y código, sin contraseñas; ver account.js):
 *   POST /cuenta/codigo                          { email } → manda el código por email
 *   POST /cuenta/entrar                          { email, codigo, tipo: pc|celular, nombre, pc?, secreto? } → { sesion }
 *   GET  /cuenta/pcs                             Bearer <sesión> → PCs de la cuenta
 *   POST /cuenta/vincular                        Bearer <sesión del celular> { pc } → { token, celular, pc, proyecto }
 *   POST /cuenta/salir                           Bearer <sesión> → cierra la sesión (una PC deja la cuenta)
 *   GET  /cuenta/organizacion                    Bearer <sesión> → { organizacion: { nombre, admin, miembros, yo } | null }
 *   POST /cuenta/organizacion                    Bearer <sesión> { nombre } → la crea (esta cuenta queda como dueña)
 *   POST /cuenta/organizacion/miembro            Bearer <sesión> { email, permiso, oficina? } → suma o cambia (administrar)
 *   POST /cuenta/organizacion/quitar             Bearer <sesión> { email } → lo quita (administrar, o uno mismo)
 *
 * La PC también manda `{ tipo: "novedad", tema, proyecto }` por su conexión: el puente se lo pasa a las otras PCs de
 * la cuenta y de la organización (sin contenido: solo que algo cambió).
 */

import { ACCOUNT_ID, CORS, Cuenta, accountIdFor, bearer, json, randomToken, sameText, sha256 } from "./account.js";

export { Cuenta };

const PC_ID = /^[a-z0-9]{16,64}$/;
const CODE_TTL_MS = 10 * 60_000;
const MAX_PAIR_TRIES = 5;
const RPC_TIMEOUT_MS = 25_000;
const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";

/** Código para escribir o escanear: sin letras que se confunden (0/O, 1/I). */
function pairingCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const a = crypto.getRandomValues(new Uint8Array(8));
  return [...a].map((b) => alphabet[b % alphabet.length]).join("");
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });
    if (url.pathname === "/salud") return json({ ok: true, servicio: "opensoma-puente" });
    // Las rutas internas son solo entre objetos del puente
    if (url.pathname.startsWith("/interno")) return json({ error: "Ruta desconocida" }, 404);
    if (url.pathname.startsWith("/cuenta/")) return toAccount(req, env, url);
    const pc = url.searchParams.get("pc") ?? "";
    if (!PC_ID.test(pc)) return json({ error: "Falta el id de la PC (o es inválido)" }, 400);
    return env.PC.get(env.PC.idFromName(pc)).fetch(req);
  },
};

/**
 * Las cuentas: entrar va a la cuenta del email; lo demás, a la cuenta del token de sesión ("<cuenta>.<token>").
 * La app también corre en un navegador: no hay cookies, todo va con el token, así que CORS abierto no expone nada.
 */
async function toAccount(req, env, url) {
  let id;
  if (url.pathname === "/cuenta/codigo" || url.pathname === "/cuenta/entrar") {
    const body = await req.clone().json().catch(() => ({}));
    if (!body?.email) return json({ error: "Escribí tu email" }, 400);
    id = await accountIdFor(body.email);
  } else {
    id = bearer(req).split(".")[0];
    if (!ACCOUNT_ID.test(id)) return json({ error: "Tu sesión venció: volvé a entrar con tu email" }, 401);
  }
  return env.CUENTA.get(env.CUENTA.idFromName(id)).fetch(req);
}

/**
 * Lo que opensoma sabe de cada dispositivo vinculado (sin el token): `visor` si es otra PC; `miembro`, de quién (si es
 * de otra cuenta de la organización); `clave`, su clave pública (y `firma`, con la que la PC la comprueba si se
 * vinculó por QR).
 */
const listed = (p) => ({ id: p.id, nombre: p.nombre, desde: p.desde, ...(p.visor ? { visor: true } : {}), ...(p.miembro ? { miembro: p.miembro } : {}), ...(p.clave ? { clave: p.clave } : {}), ...(p.firma ? { firma: p.firma } : {}) });
/** Una clave pública (32 bytes en base64) o null. */
const publicKey = (v) => (typeof v === "string" && /^[A-Za-z0-9+/]{43}=$/.test(v) ? v : null);
/** Algo cifrado: `{ n, c }` en base64, con un tope de tamaño. */
const sealed = (v) => (v && typeof v.n === "string" && typeof v.c === "string" && /^[A-Za-z0-9+/=]{20,60}$/.test(v.n) && v.c.length <= 4_000_000 && /^[A-Za-z0-9+/=]+$/.test(v.c) ? { n: v.n, c: v.c } : null);
const MAX_NEWS_PER_MINUTE = 30;
const TOPIC = /^[a-z][a-z-]{1,30}$/;

export class PcHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.pending = new Map(); // id de pedido → { resolve, timer }
    this.seq = 0;
    // El ping de opensoma (cada 30 s) lo contesta Cloudflare sin despertar al objeto
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"tipo":"ping"}', '{"tipo":"pong"}'));
  }

  /**
   * La conexión de la PC. Va con la API de hibernación: entre mensajes el objeto se duerme y la conexión sigue abierta.
   * Con `accept()` común el objeto quedaba despierto todo el día por cada opensoma abierto y el plan gratis de Cloudflare
   * se quedaba sin tiempo ("Exceeded allowed duration in Durable Objects free tier"): el puente dejaba de andar para
   * todos hasta el otro día. Al despertarse no queda nada en memoria: la conexión se pide al runtime.
   */
  get socket() {
    const open = this.state.getWebSockets("pc").filter((ws) => ws.readyState === 1);
    return open[open.length - 1] ?? null;
  }

  async fetch(req) {
    const url = new URL(req.url);
    const route = `${req.method} ${url.pathname}`;
    // El cuerpo se lee siempre antes de responder: si se responde antes (ej. PC desconectada) sin leerlo, el runtime
    // se queja de que el pedido quedó a medio leer
    if (req.method === "POST") req = new Request(req.url, { method: "POST", headers: req.headers, body: await req.text() });
    try {
      if (url.pathname.startsWith("/interno/")) return await this.internal(req, url.pathname);
      if (url.pathname === "/pc/conectar") return await this.connectPc(req);
      if (route === "POST /celular/vincular") return await this.pair(req);
      // Lo demás es del celular: con su token
      const phone = await this.phoneFor(req);
      if (!phone) return json({ error: "Este celular no está vinculado a esa PC" }, 401);
      if (route === "GET /celular/estado") {
        const info = (await this.state.storage.get("pc")) ?? {};
        return json({ enLinea: Boolean(this.socket), pc: info.nombre ?? null, proyecto: info.proyecto ?? null, equipo: info.equipo ?? null, celular: phone.nombre, ...(info.clave ? { clavePc: info.clave } : {}) });
      }
      if (route === "POST /celular/clave") {
        // Un vínculo de antes del cifrado sube su clave pública. Una vez puesta no se cambia: para eso se vincula de nuevo.
        const clave = publicKey((await req.json().catch(() => ({}))).clave);
        if (!clave) return json({ error: "Clave inválida" }, 400);
        if (phone.clave && phone.clave !== clave) return json({ error: "Este dispositivo ya tiene otra clave: vinculalo de nuevo" }, 409);
        if (!phone.clave) {
          await this.updatePhone(phone.id, { clave });
          this.tellPc(JSON.stringify({ tipo: "celulares", celulares: ((await this.state.storage.get("phones")) ?? []).map(listed) }));
        }
        const info = (await this.state.storage.get("pc")) ?? {};
        return json({ ok: true, clavePc: info.clave ?? null });
      }
      if (route === "POST /celular/push") {
        const { push } = await req.json();
        await this.updatePhone(phone.id, { push: typeof push === "string" ? push.slice(0, 300) : null });
        return json({ ok: true });
      }
      if (route === "POST /celular/pedido") return await this.forward(req, phone);
      if (route === "POST /celular/desvincular") {
        const phones = ((await this.state.storage.get("phones")) ?? []).filter((p) => p.id !== phone.id);
        await this.state.storage.put("phones", phones);
        this.tellPc(JSON.stringify({ tipo: "celulares", celulares: phones.map(listed) }));
        return json({ ok: true });
      }
      return json({ error: "Ruta desconocida" }, 404);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }

  // ─── Cuentas (solo desde el objeto Cuenta) ───────────────────────────────────

  async internal(req, path) {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const owner = await this.state.storage.get("cuenta");
    if (path === "/interno/info") {
      const info = (await this.state.storage.get("pc")) ?? {};
      return json({ cuenta: owner?.id ?? null, enLinea: Boolean(this.socket), nombre: info.nombre ?? null, proyecto: info.proyecto ?? null, equipo: info.equipo ?? null });
    }
    if (path === "/interno/reclamar") {
      // La PC prueba que es ella con su secreto (el mismo con el que se conecta)
      const secret = String(body.secreto ?? "");
      if (secret.length < 32) return json({ error: "Falta el secreto de la PC" }, 401);
      const hash = await sha256(secret);
      const known = await this.state.storage.get("secretHash");
      if (!known) await this.state.storage.put("secretHash", hash);
      else if (!sameText(known, hash)) return json({ error: "Secreto de la PC inválido" }, 401);
      await this.state.storage.put("cuenta", { id: body.cuenta, email: body.email });
      this.tellPc(JSON.stringify({ tipo: "cuenta", email: body.email }));
      return json({ ok: true });
    }
    if (path === "/interno/soltar") {
      if (owner?.id === body.cuenta) {
        await this.state.storage.delete("cuenta");
        this.tellPc(JSON.stringify({ tipo: "cuenta", email: null }));
      }
      return json({ ok: true });
    }
    if (path === "/interno/celular") {
      if (!owner || owner.id !== body.cuenta) return json({ error: "Esa PC ya no es de tu cuenta" }, 403);
      return json(await this.addPhone(body.nombre, body.push, body.visor === true, { opera: body.opera === true, miembro: typeof body.miembro === "string" ? body.miembro.slice(0, 200) : null, clave: body.clave }));
    }
    if (path === "/interno/avisar") {
      // Otra PC de la cuenta (o de la organización) cambió algo: que esta lo vuelva a leer
      this.tellPc(JSON.stringify({ tipo: "novedad", tema: String(body.tema ?? ""), proyecto: body.proyecto ?? null }));
      return json({ ok: true });
    }
    return json({ error: "Ruta desconocida" }, 404);
  }

  // ─── PC ───────────────────────────────────────────────────────────────────

  async connectPc(req) {
    if (req.headers.get("Upgrade") !== "websocket") return json({ error: "Se espera un WebSocket" }, 426);
    const secret = bearer(req);
    if (secret.length < 32) return json({ error: "Falta el secreto de la PC" }, 401);
    const hash = await sha256(secret);
    const known = await this.state.storage.get("secretHash");
    if (!known) await this.state.storage.put("secretHash", hash); // primera conexión: queda registrada
    else if (!sameText(known, hash)) return json({ error: "Secreto de la PC inválido" }, 401);

    // Una sola conexión por PC: la nueva reemplaza a la vieja
    for (const old of this.state.getWebSockets("pc")) {
      try {
        old.close(4000, "Otra conexión de la misma PC");
      } catch {
        /* ya estaba cerrada */
      }
    }
    // Su propio id (para decir de quién es una novedad): el objeto no lo sabe de otra forma
    await this.state.storage.put("id", new URL(req.url).searchParams.get("pc"));
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server, ["pc"]);
    return new Response(null, { status: 101, webSocket: client });
  }

  // Eventos de la conexión de la PC (API de hibernación: el runtime despierta al objeto para cada uno)
  async webSocketMessage(ws, raw) {
    await this.fromPc(ws, raw).catch(() => {});
  }

  async webSocketClose(ws, code) {
    // La conexión vieja que reemplazó una nueva no corta los pedidos de la nueva
    if (!this.socket || this.socket === ws) this.pcGone();
    // Se contesta el cierre (si no, el runtime da la conexión por perdida)
    try {
      ws.close(code === 1005 ? 1000 : code, "chau");
    } catch {
      /* ya cerrada */
    }
  }

  async webSocketError(ws) {
    if (!this.socket || this.socket === ws) this.pcGone();
  }

  /** Los pedidos que esperaban a la PC no van a tener respuesta. */
  pcGone() {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.resolve({ status: 503, body: { error: "La PC se desconectó" } });
      this.pending.delete(id);
    }
  }

  async fromPc(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (msg.tipo === "hola") {
      await this.state.storage.put("pc", { nombre: String(msg.nombre ?? "").slice(0, 80), proyecto: String(msg.proyecto ?? "").slice(0, 200), equipo: typeof msg.equipo === "string" ? msg.equipo.slice(0, 80) : null, clave: publicKey(msg.clave) });
      const phones = (await this.state.storage.get("phones")) ?? [];
      const owner = await this.state.storage.get("cuenta");
      ws.send(JSON.stringify({ tipo: "bienvenida", cuenta: owner?.email ?? null, celulares: phones.map(listed) }));
    } else if (msg.tipo === "pedir-codigo") {
      const codigo = pairingCode();
      const vence = Date.now() + CODE_TTL_MS;
      await this.state.storage.put("pairing", { codigo, vence, intentos: 0 });
      ws.send(JSON.stringify({ tipo: "codigo", codigo, vence }));
    } else if (msg.tipo === "respuesta" && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id);
      clearTimeout(p.timer);
      this.pending.delete(msg.id);
      // Una respuesta cifrada pasa tal cual (el estado de verdad va adentro)
      const secret = sealed(msg.cifrado);
      p.resolve(secret ? { status: 200, body: { cifrado: secret } } : { status: Number(msg.status) || 200, body: msg.cuerpo ?? null });
    } else if (msg.tipo === "aviso") {
      await this.push({ title: String(msg.titulo ?? "opensoma").slice(0, 120), body: String(msg.texto ?? "").slice(0, 500), data: msg.datos ?? {} });
    } else if (msg.tipo === "desvincular" && typeof msg.celular === "string") {
      const phones = ((await this.state.storage.get("phones")) ?? []).filter((p) => p.id !== msg.celular);
      await this.state.storage.put("phones", phones);
      ws.send(JSON.stringify({ tipo: "celulares", celulares: phones.map(listed) }));
    } else if (msg.tipo === "novedad" && TOPIC.test(String(msg.tema ?? ""))) {
      // «Cambió el tablero»: a las otras PCs de la cuenta y de la organización. Sin cuenta no hay a quién avisar.
      const owner = await this.state.storage.get("cuenta");
      const now = Date.now();
      this.news = (this.news ?? []).filter((t) => now - t < 60_000);
      if (!owner?.id || this.news.length >= MAX_NEWS_PER_MINUTE) return;
      this.news.push(now);
      await this.env.CUENTA.get(this.env.CUENTA.idFromName(owner.id)).fetch("https://interno/interno/novedad", {
        method: "POST",
        body: JSON.stringify({ de: await this.state.storage.get("id"), tema: msg.tema, proyecto: typeof msg.proyecto === "string" ? msg.proyecto.slice(0, 80) : null }),
      });
    } else if (msg.tipo === "ping") {
      ws.send(JSON.stringify({ tipo: "pong" }));
    }
  }

  // ─── Celular ──────────────────────────────────────────────────────────────

  async pair(req) {
    const { codigo, nombre, push, clave, firma } = await req.json().catch(() => ({}));
    const p = await this.state.storage.get("pairing");
    if (!p || Date.now() > p.vence) return json({ error: "No hay un código de vinculación vigente: generá uno nuevo en opensoma" }, 410);
    if (p.intentos >= MAX_PAIR_TRIES) {
      await this.state.storage.delete("pairing");
      return json({ error: "Demasiados intentos: generá un código nuevo en opensoma" }, 429);
    }
    if (!sameText(String(codigo ?? "").toUpperCase().replace(/\s|-/g, ""), p.codigo)) {
      await this.state.storage.put("pairing", { ...p, intentos: p.intentos + 1 });
      return json({ error: "Código incorrecto" }, 401);
    }
    await this.state.storage.delete("pairing"); // un solo uso
    return json(await this.addPhone(nombre, push, false, { clave, firma }));
  }

  /**
   * Celular nuevo (por código QR o por la cuenta): token propio, del que se guarda solo el hash. `visor`: otra PC
   * (sin avisos). `opera`: ese visor puede pedir algo más que leer (la PC decide qué, según quién sea);
   * `miembro`: el email de quien pide, si es de otra cuenta de la organización.
   */
  async addPhone(nombre, push, visor = false, { opera = false, miembro = null, clave = null, firma = null } = {}) {
    const token = randomToken();
    const phone = {
      id: randomToken(8),
      nombre: String(nombre ?? "Celular").slice(0, 60),
      tokenHash: await sha256(token),
      push: !visor && typeof push === "string" ? push.slice(0, 300) : null,
      desde: new Date().toISOString(),
      ...(visor ? { visor: true } : {}),
      ...(visor && opera ? { opera: true } : {}),
      ...(visor && miembro ? { miembro } : {}),
      // Su clave pública y, si se vinculó por QR, la prueba de que es suya (la comprueba la PC, no el puente)
      ...(publicKey(clave) ? { clave: publicKey(clave) } : {}),
      ...(publicKey(clave) && sealed(firma) ? { firma: sealed(firma) } : {}),
    };
    const phones = (await this.state.storage.get("phones")) ?? [];
    await this.state.storage.put("phones", [...phones, phone]);
    this.tellPc(JSON.stringify({ tipo: "vinculado", celular: listed(phone) }));
    const info = (await this.state.storage.get("pc")) ?? {};
    return { token, celular: phone.id, pc: info.nombre ?? null, proyecto: info.proyecto ?? null, clavePc: info.clave ?? null };
  }

  async phoneFor(req) {
    const token = bearer(req);
    if (token.length < 32) return null;
    const hash = await sha256(token);
    const phones = (await this.state.storage.get("phones")) ?? [];
    return phones.find((p) => sameText(p.tokenHash, hash)) ?? null;
  }

  async updatePhone(id, patch) {
    const phones = (await this.state.storage.get("phones")) ?? [];
    await this.state.storage.put(
      "phones",
      phones.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  }

  /** Mensaje a la PC si está conectada (una conexión que se está cerrando no corta lo que hace el celular). */
  tellPc(text) {
    try {
      if (this.socket && this.socket.readyState === 1) this.socket.send(text);
    } catch {
      /* se perdió la conexión: opensoma pide el estado al reconectarse */
    }
  }

  /** Pasa el pedido del celular a la PC y espera su respuesta. */
  async forward(req, phone) {
    if (!this.socket) return json({ error: "La PC no está conectada (¿opensoma está abierto?)" }, 503);
    const { metodo, ruta, cuerpo, cifrado } = await req.json().catch(() => ({}));
    // Cifrado de punta a punta: se pasa tal cual. El puente no sabe qué se pide: qué se permite lo controla la PC.
    const secret = sealed(cifrado);
    if (secret) {
      const id = `${Date.now().toString(36)}-${++this.seq}`;
      const result = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          resolve({ status: 504, body: { error: "La PC no respondió a tiempo" } });
        }, RPC_TIMEOUT_MS);
        this.pending.set(id, { resolve, timer });
        this.socket.send(JSON.stringify({ tipo: "pedido", id, cifrado: secret, celular: phone.id, ...(phone.visor ? { visor: true, visorNombre: phone.nombre, miembro: phone.miembro ?? null } : {}) }));
      });
      return json(result.body, result.status);
    }
    if (typeof ruta !== "string" || !ruta.startsWith("/")) return json({ error: "Pedido inválido" }, 400);
    // Otra PC vinculada como visor: las de antes solo miran; las nuevas pueden pedir más, y la PC decide qué les deja
    // según quién sea (el puente solo dice quién pide)
    const method = String(metodo ?? "GET").toUpperCase();
    if (phone.visor && method !== "GET" && !phone.opera) return json({ error: "Desde otra PC solo se puede mirar" }, 403);
    const id = `${Date.now().toString(36)}-${++this.seq}`;
    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ status: 504, body: { error: "La PC no respondió a tiempo" } });
      }, RPC_TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      this.socket.send(JSON.stringify({ tipo: "pedido", id, metodo: method, ruta, cuerpo: cuerpo ?? null, celular: phone.id, ...(phone.visor ? { visor: true, visorNombre: phone.nombre, miembro: phone.miembro ?? null } : {}) }));
    });
    return json(result.body, result.status);
  }

  /** Avisos de la PC → notificaciones push a los celulares vinculados (Expo Push). */
  async push(notice) {
    const phones = ((await this.state.storage.get("phones")) ?? []).filter((p) => p.push);
    if (!phones.length) return;
    const messages = phones.map((p) => ({ to: p.push, title: notice.title, body: notice.body, data: notice.data, sound: "default", priority: "high", channelId: "avisos" }));
    try {
      await fetch(this.env.EXPO_PUSH_URL ?? EXPO_PUSH, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(messages) });
    } catch {
      /* sin conexión con el servicio de avisos: se pierde este aviso, la app igual lo ve al abrirse */
    }
  }
}
