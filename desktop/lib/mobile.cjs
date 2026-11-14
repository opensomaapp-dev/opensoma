const os = require("node:os");
const path = require("node:path");

/**
 * Conexión de opensoma con el puente de opensoma (para la app del celular). opensoma se conecta hacia afuera por
 * WebSocket (no abre puertos); el celular le hace pedidos a través del puente y opensoma los contesta con el panel
 * del proyecto abierto. Solo se aceptan los pedidos de una lista cerrada: ver corridas y actuar sobre ellas
 * (aprobar, pedir cambios, retomar, detener, nueva orden) y el arquitecto. Nada del Revisor, archivos, claves ni
 * terminales. Los avisos de las corridas (aprobación pendiente, fin, etc.) salen como notificaciones al celular.
 *
 * Otras PCs de la misma cuenta (los «pisos» de la Oficina): esta PC puede mirar las sesiones de otra (`floors`,
 * `floorRequest`) y otra puede mirar las de esta. El puente las vincula como **visor**: solo leer, con la misma lista
 * cerrada (este archivo rechaza todo lo que no sea GET de un visor, aunque el puente ya lo haga).
 */

// Actuar sobre una sesión. guide/skip/role son los de «Cómo seguir» (indicación al rol, saltear una tarea, otra
// herramienta solo para esa sesión): la Oficina del celular destraba igual que la de la PC
const RUN_ACTIONS = new Set(["approve", "reject", "resume", "stop", "guide", "skip", "role"]);
const ARCHITECT_ACTIONS = new Set(["changes", "retry", "install"]);
const RUN_ID = "[A-Za-z0-9][A-Za-z0-9-]{2,80}";
const CHAT_ID = "[a-z0-9]{10}";
/** Chat con un agente de una sesión (el de la Oficina y la pantalla de la sesión): `chat.mjs` le da 8 caracteres. */
const RUN_CHAT_ID = "[a-f0-9]{8}";

/**
 * La especificación de una orden desde el celular: un link (Notion u otra URL), texto o archivos **del proyecto**.
 * Desde la PC se pueden elegir archivos de cualquier carpeta (se copian al proyecto); desde el celular no, así nadie
 * con el celular vinculado lee otros archivos de la PC: solo rutas relativas, sin "..".
 */
function specFromPhone(spec) {
  if (spec == null || spec.kind !== "file") return null;
  const files = String(spec.value ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Absoluta en Windows (C:\…, \\servidor) o en Linux/macOS (/…, ~), o que sube de carpeta
  const outside = files.find((f) => path.isAbsolute(f) || /^[a-z]:/i.test(f) || f.startsWith("\\") || f.startsWith("~") || f.split(/[\\/]/).includes(".."));
  return outside ? `Desde el celular la especificación tiene que ser un archivo del proyecto (no ${outside})` : null;
}

/** ¿Este pedido del celular está permitido? Devuelve el motivo si no. */
function allowed(method, route, body) {
  const [p] = String(route).split("?");
  const m = String(method).toUpperCase();
  const is = (re) => new RegExp(`^${re}$`).test(p);
  // El relevo entre PCs (buscar sesiones publicadas y traerlas) habla con el repositorio remoto y baja ramas: se hace
  // sentado en la PC. Va primero porque «published» tiene forma de id de sesión y entraría por esas rutas.
  if (is("/api/runs/published")) return "Las sesiones de otras PCs se buscan y se traen desde la PC";
  if (m === "GET") {
    if (is("/api/mobile/projects")) return null; // los proyectos de opensoma (lo contesta opensoma, no el panel)
    if (is("/api/mobile/summary")) return null; // consumo, sesiones y tareas de todos los proyectos (lo contesta opensoma)
    // Consumo de IA del proyecto o de una sesión: con ?pagina=N la lista de llamadas viene de a 25 (sin, vendrían todas)
    if (is("/api/observability")) return /[?&]pagina=\d+/.test(String(route)) ? null : "Desde el celular el consumo se pide por páginas (pagina)";
    if (is("/api/runs") || is(`/api/runs/${RUN_ID}`)) return null;
    if (is("/api/team") || is("/api/onboarding") || is("/api/tools/limits") || is("/api/board") || is("/api/project")) return null;
    if (is("/api/teams")) return null; // los equipos instalados, para elegir con cuál trabajar (instalar o quitar, solo en la PC)
    // Integraciones: solo ver qué tiene cada agente y si está conectada (sin claves; no se editan desde el celular)
    if (is("/api/tools") || is("/api/tools/flows")) return null;
    // Adjuntos de los chats: solo la imagen achicada (?ancho=N), que entra en un mensaje del puente
    if (is("/api/attachments/[a-z0-9]{16}")) return /[?&]ancho=\d+/.test(String(route)) ? null : "Desde el celular los adjuntos se ven achicados (ancho)";
    if (is("/api/architect") || is(`/api/architect/${RUN_ID}`)) return null;
    if (is("/api/questions")) return null;
    if (is("/api/agent-chats") || is(`/api/agent-chats/${CHAT_ID}`)) return null; // chat con una herramienta
    if (is(`/api/runs/${RUN_ID}/chat`) || is(`/api/runs/${RUN_ID}/chat/${RUN_CHAT_ID}`)) return null; // chat con un agente de la sesión (Oficina)
    // Las cartas de los agentes de una sesión (su herramienta, sus skills y sus integraciones, sin claves): solo verlas
    if (is(`/api/runs/${RUN_ID}/cards`)) return null;
    return "No permitido desde el celular";
  }
  if (m === "POST") {
    if (is("/api/mobile/projects")) return null; // proyecto nuevo (solo el nombre: opensoma decide dónde)
    if (is("/api/runs")) return body?.projectTask ? "Las tareas del proyecto se toman y se lanzan desde la PC" : specFromPhone(body?.spec); // nueva orden (con su equipo y de qué sesión parte)
    if (is(`/api/runs/${RUN_ID}`)) return RUN_ACTIONS.has(body?.action) ? null : "Esa acción no se puede hacer desde el celular";
    if (is("/api/architect")) return null;
    if (is(`/api/architect/${RUN_ID}`)) return ARCHITECT_ACTIONS.has(body?.action) ? null : "Esa acción no se puede hacer desde el celular";
    if (is("/api/questions")) return null; // responder una consulta del equipo
    if (is("/api/agent-chats") || is(`/api/agent-chats/${CHAT_ID}`)) return null; // chatear con una herramienta
    // Chat con un agente de la sesión (Oficina): empezarlo, mandar un mensaje o reintentar (nada más)
    if (is(`/api/runs/${RUN_ID}/chat`)) return null;
    if (is(`/api/runs/${RUN_ID}/chat/${RUN_CHAT_ID}`)) return ["send", "retry"].includes(body?.action) ? null : "Esa acción del chat no se puede hacer desde el celular";
    if (is("/api/attachments")) return null; // subir un adjunto del chat, en partes (cada una entra en un mensaje del puente)
    return "No permitido desde el celular";
  }
  if (m === "DELETE") {
    // Eliminar una sesión: desde el celular nunca borra la rama de git (eso solo desde la PC)
    if (is(`/api/runs/${RUN_ID}`)) return /[?&]rama=/.test(String(route)) ? "Desde el celular no se borra la rama" : null;
    if (is(`/api/agent-chats/${CHAT_ID}`)) return null; // eliminar un chat con una herramienta
    return "No permitido desde el celular";
  }
  return "Método no permitido";
}

/**
 * @param {{
 *   getPanel: () => ({ url: string, projectRoot: string } | null),
 *   getConfig: () => ({ url: string|null, pcId: string, secret: string }),
 *   listProjects?: () => { id: string, nombre: string, ruta: string, abierto: boolean, equipo: boolean }[],
 *   panelFor?: (projectId: string) => Promise<{ url: string, projectRoot: string } | null>,
 *   projectsRoot?: () => string | null,
 *   createProject?: (nombre: string) => Promise<{ id: string, nombre: string, ruta: string }>,
 *   projectsSummary?: () => Promise<object[]>,
 *   WebSocketImpl?: typeof WebSocket, fetchImpl?: typeof fetch, log?: (s: string) => void,
 * }} deps
 */
function createMobileLink({ getPanel, getConfig, listProjects = () => [], panelFor = async () => null, projectsRoot = () => null, createProject = null, projectsSummary = null, WebSocketImpl = globalThis.WebSocket, fetchImpl = globalThis.fetch, log = () => {} }) {
  let ws = null;
  let state = "desconectado"; // desconectado | conectando | conectado | error
  let lastError = null;
  let phones = [];
  let account = null; // email de la cuenta de opensoma de esta PC (si inició sesión)
  let retry = 0;
  let retryTimer = null;
  let pingTimer = null;
  let stopped = true;
  const waiting = new Map(); // tipo → [resolve]
  const listeners = new Set();
  const emit = () => {
    for (const l of listeners) {
      try {
        l(status());
      } catch {
        /* una vista que falla no corta nada */
      }
    }
  };

  function status() {
    const c = getConfig();
    return { estado: state, error: lastError, puente: c.url, oficial: Boolean(c.oficial), pcId: c.pcId, celulares: phones, cuenta: account };
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function hello() {
    const panel = getPanel();
    send({ tipo: "hola", nombre: os.hostname(), proyecto: panel ? path.basename(panel.projectRoot) : null });
  }

  async function answer(msg) {
    const reply = (status, cuerpo) => send({ tipo: "respuesta", id: msg.id, status, cuerpo });
    // Otra PC de la cuenta (visor): solo mira
    if (msg.visor && String(msg.metodo).toUpperCase() !== "GET") return reply(403, { error: "Desde otra PC solo se puede mirar" });
    const why = allowed(msg.metodo, msg.ruta, msg.cuerpo);
    if (why) return reply(403, { error: why });
    // ?proyecto=<id>: el celular puede mirar cualquier proyecto reciente de opensoma, no solo el abierto
    const url = new URL(String(msg.ruta), "http://celular");
    const project = url.searchParams.get("proyecto");
    url.searchParams.delete("proyecto");
    const route = url.pathname + url.search;
    if (url.pathname === "/api/mobile/projects") {
      if (String(msg.metodo).toUpperCase() === "GET") return reply(200, { items: listProjects(), carpeta: projectsRoot() });
      if (!createProject) return reply(501, { error: "Esta versión de opensoma no crea proyectos desde el celular" });
      try {
        return reply(201, { proyecto: await createProject(String(msg.cuerpo?.nombre ?? "")) });
      } catch (err) {
        return reply(400, { error: err instanceof Error ? err.message : String(err) });
      }
    }
    if (url.pathname === "/api/mobile/summary") {
      if (!projectsSummary) return reply(501, { error: "Esta versión de opensoma no tiene el resumen de los proyectos" });
      try {
        return reply(200, { items: await projectsSummary() });
      } catch (err) {
        return reply(500, { error: err instanceof Error ? err.message : String(err) });
      }
    }
    let panel;
    try {
      panel = project ? await panelFor(project) : getPanel();
      // opensoma sin proyecto abierto (en su pantalla de inicio) y el celular sin uno elegido: se usa el último que se
      // abrió (el primero de los recientes), en vez de dejar al celular sin sesiones, consultas ni herramientas
      const last = !project && !panel ? listProjects()[0] : null;
      if (last) panel = await panelFor(last.id);
    } catch (err) {
      return reply(502, { error: `No se pudo abrir ese proyecto: ${err instanceof Error ? err.message : String(err)}` });
    }
    if (!panel) return reply(project ? 404 : 503, { error: project ? "Ese proyecto ya no está entre los recientes de opensoma" : "opensoma no tiene proyectos: abrí uno en tu PC" });
    try {
      const res = await fetchImpl(`${panel.url}${route}`, {
        method: msg.metodo,
        // Con la credencial de ese panel (si la tiene): su API no atiende a quien no la traiga
        // Quién pide: el celular (su id y su nombre), la cuenta de esta PC y la PC. El panel lo guarda con cada acción
        headers: {
          "Content-Type": "application/json",
          "X-Opensoma-Celular": String(msg.celular ?? ""),
          "x-opensoma-celular-nombre": encodeURIComponent(String(phones.find((p) => p.id === msg.celular)?.nombre ?? "")),
          "x-opensoma-piso": encodeURIComponent(os.hostname()),
          ...(account ? { "x-opensoma-cuenta": encodeURIComponent(String(account)) } : {}),
          ...(panel.token ? { "x-opensoma-token": panel.token } : {}),
        },
        body: msg.metodo === "GET" || msg.metodo === "DELETE" ? undefined : JSON.stringify(msg.cuerpo ?? {}),
      });
      const text = await res.text();
      let body;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = { texto: text.slice(0, 2000) };
      }
      reply(res.status, body);
    } catch (err) {
      reply(502, { error: `El panel no respondió: ${err instanceof Error ? err.message : String(err)}` });
    }
  }

  function onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : raw.toString());
    } catch {
      return;
    }
    if (msg.tipo === "pedido") return void answer(msg);
    if (msg.tipo === "bienvenida" || msg.tipo === "celulares") phones = msg.celulares ?? [];
    if (msg.tipo === "bienvenida" || msg.tipo === "cuenta") account = msg.cuenta ?? msg.email ?? null;
    if (msg.tipo === "vinculado") phones = [...phones.filter((p) => p.id !== msg.celular.id), msg.celular];
    const w = waiting.get(msg.tipo);
    if (w?.length) w.shift()(msg);
    if (["bienvenida", "celulares", "vinculado", "cuenta"].includes(msg.tipo)) emit();
  }

  function next(tipo, timeoutMs = 10_000) {
    return new Promise((resolve, reject) => {
      const list = waiting.get(tipo) ?? [];
      const timer = setTimeout(() => reject(new Error("El puente no respondió")), timeoutMs);
      list.push((m) => (clearTimeout(timer), resolve(m)));
      waiting.set(tipo, list);
    });
  }

  function connect() {
    const c = getConfig();
    clearTimeout(retryTimer);
    if (!c.url) {
      state = "desconectado";
      lastError = null;
      return emit();
    }
    state = "conectando";
    emit();
    const url = `${c.url.replace(/\/+$/, "").replace(/^http/, "ws")}/pc/conectar?pc=${c.pcId}`;
    let socket;
    try {
      socket = new WebSocketImpl(url, { headers: { Authorization: `Bearer ${c.secret}` } });
    } catch (err) {
      return fail(err);
    }
    ws = socket;
    socket.addEventListener("open", () => {
      if (ws !== socket) return;
      state = "conectado";
      lastError = null;
      retry = 0;
      hello();
      clearInterval(pingTimer);
      pingTimer = setInterval(() => send({ tipo: "ping" }), 30_000);
      emit();
      log("puente: conectado");
    });
    socket.addEventListener("message", (e) => ws === socket && onMessage(e.data));
    socket.addEventListener("close", (e) => {
      if (ws !== socket) return;
      ws = null;
      clearInterval(pingTimer);
      if (e?.code === 4000) return fail(new Error("Otra ventana de opensoma se conectó con esta misma PC"), false);
      fail(new Error(e?.reason || "Se cortó la conexión con el puente"));
    });
    socket.addEventListener("error", () => {
      /* el cierre trae el detalle */
    });
  }

  function fail(err, again = true) {
    state = "error";
    lastError = err instanceof Error ? err.message : String(err);
    emit();
    if (stopped || !again) return;
    // Reintento con espera creciente (hasta 1 minuto)
    retry = Math.min(retry + 1, 6);
    retryTimer = setTimeout(connect, Math.min(60_000, 1000 * 2 ** retry));
  }

  /** Pedido al puente: devuelve `{ status, data }` (sin lanzar si el puente contesta un error). */
  async function bridgeCall(pathname, { method = "POST", body, token } = {}) {
    const c = getConfig();
    if (!c.url) throw new Error("opensoma no tiene un puente configurado");
    let res;
    try {
      res = await fetchImpl(`${c.url}${pathname}`, {
        method,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
      });
    } catch {
      throw new Error("No hay conexión con el puente");
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }

  /** Pedido a las cuentas del puente (entrar con email y código). */
  async function accountCall(pathname, body, token, method = "POST") {
    const { status, data } = await bridgeCall(pathname, { method, body, token });
    if (status < 200 || status >= 300) throw new Error(data.error ?? `Error ${status}`);
    return data;
  }

  return {
    allowed,
    status,
    /** Manda el código de entrada al email. */
    requestCode: (email) => accountCall("/cuenta/codigo", { email }),
    /** Entra con el código: la PC queda en la cuenta (prueba que es ella con su secreto). Devuelve { sesion, email }. */
    async signIn(email, codigo) {
      const c = getConfig();
      const r = await accountCall("/cuenta/entrar", { email, codigo, tipo: "pc", nombre: os.hostname(), pc: c.pcId, secreto: c.secret });
      account = r.email;
      emit();
      return r;
    },
    /** Cierra la sesión: la PC deja la cuenta. */
    async signOut(sesion) {
      if (sesion) await accountCall("/cuenta/salir", {}, sesion).catch(() => {});
      account = null;
      emit();
    },
    onChange: (l) => (listeners.add(l), () => listeners.delete(l)),
    start() {
      stopped = false;
      connect();
    },
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      try {
        ws?.close(1000, "opensoma se cerró");
      } catch {
        /* ya estaba cerrado */
      }
      ws = null;
      state = "desconectado";
      emit();
    },
    /** Se cambió el proyecto abierto: avisarle al puente. */
    projectChanged: () => hello(),
    /** Código para vincular un celular (vence en 10 minutos). */
    async pairingCode() {
      if (state !== "conectado") throw new Error("opensoma no está conectado al puente");
      const got = next("codigo");
      send({ tipo: "pedir-codigo" });
      const m = await got;
      const c = getConfig();
      return { codigo: m.codigo, vence: m.vence, puente: c.url, pcId: c.pcId };
    },
    unlink(phoneId) {
      send({ tipo: "desvincular", celular: String(phoneId) });
    },
    /**
     * Las otras PCs de la cuenta (los «pisos»), con su estado: `{ id, nombre, proyecto, enLinea }`. Sin cuenta, ninguna.
     */
    async floors(sesion) {
      if (!sesion) return [];
      const r = await accountCall("/cuenta/pcs", null, sesion, "GET");
      const me = getConfig().pcId;
      return (r.pcs ?? []).filter((p) => p.id !== me).map((p) => ({ id: String(p.id), nombre: p.nombre ?? "PC", proyecto: p.proyecto ?? null, enLinea: Boolean(p.enLinea) }));
    },
    /**
     * Lee algo de otra PC de la cuenta (solo GET y de la lista cerrada). La primera vez esta PC se vincula como visor
     * (`/cuenta/vincular`) y guarda su token con `saveToken`; si el token ya no sirve (la otra PC lo desvinculó), se
     * vincula de nuevo una vez. Devuelve `{ status, body }`, como le respondería el panel de esa PC.
     */
    async floorRequest({ sesion, pc, ruta, getToken, saveToken }) {
      if (!sesion) return { status: 401, body: { error: "Entrá con tu cuenta de opensoma (Configuración → Mobile) para ver otras PCs" } };
      if (!/^[A-Za-z0-9]{4,64}$/.test(String(pc ?? ""))) return { status: 400, body: { error: "PC inválida" } };
      const why = allowed("GET", ruta);
      if (why) return { status: 403, body: { error: why.replace("desde el celular", "desde otra PC") } };
      for (let attempt = 0; attempt < 2; attempt++) {
        let token = getToken(pc);
        if (!token) {
          const link = await bridgeCall("/cuenta/vincular", { body: { pc }, token: sesion });
          if (link.status !== 200 || !link.data.token) return { status: link.status, body: link.data };
          token = link.data.token;
          saveToken(pc, token);
        }
        const r = await bridgeCall(`/celular/pedido?pc=${encodeURIComponent(pc)}`, { body: { metodo: "GET", ruta }, token });
        if (r.status === 401 && attempt === 0) {
          saveToken(pc, null);
          continue;
        }
        return { status: r.status, body: r.data };
      }
      return { status: 401, body: { error: "No se pudo vincular con esa PC" } };
    },
    /**
     * Aviso de una corrida → notificación en los celulares vinculados. Un celular puede tener varias PCs: el título
     * dice de cuál es y `pc` le dice a la app a qué PC pasar al tocarlo.
     */
    notify(n) {
      const pc = os.hostname();
      send({ tipo: "aviso", titulo: `${pc} · ${n.title}`, texto: n.body, datos: { corrida: n.runId ?? null, tipo: n.kind ?? null, consulta: n.question ?? null, proyecto: n.project ?? null, proyectoNombre: n.projectName ?? null, pc: getConfig().pcId, pcNombre: pc } });
    },
  };
}

module.exports = { createMobileLink, allowed };
