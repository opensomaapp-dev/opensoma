const os = require("node:os");
const path = require("node:path");
const e2e = require("./e2e.cjs");

/**
 * Conexión de opensoma con el puente de opensoma (para la app del celular). opensoma se conecta hacia afuera por
 * WebSocket (no abre puertos); el celular le hace pedidos a través del puente y opensoma los contesta con el panel
 * del proyecto abierto. Solo se aceptan los pedidos de una lista cerrada: ver corridas y actuar sobre ellas
 * (aprobar, pedir cambios, retomar, detener, nueva orden) y el arquitecto. Nada del Revisor, archivos, claves ni
 * terminales. Los avisos de las corridas (aprobación pendiente, fin, etc.) salen como notificaciones al celular.
 *
 * Otras PCs (los «pisos»): las de la misma cuenta y las de los otros miembros de la **organización**. Esta PC puede
 * mirar las sesiones de otra (`floors`, `floorRequest`) y otra las de esta; el puente las vincula como **visor**.
 * Además de mirar, otra PC puede **dirigir** una sesión de esta, pero solo lo de una lista cerrada más corta que la del
 * celular (`allowedRemote`) y según el **permiso** de quien pide: mirar, lanzar, aprobar o administrar. El puente dice
 * quién pide; qué se le deja lo decide esta PC. Otra PC de la misma cuenta es la misma persona: puede todo lo de esa
 * lista. Un miembro que ya no está en la organización no puede nada, ni mirar.
 *
 * **Cifrado de punta a punta** (`e2e.cjs`): si el celular (o la otra PC) tiene clave, lo que pide y lo que se le
 * contesta va cifrado entre las dos puntas; el puente lo transporta sin leerlo. La clave de cada dispositivo queda
 * **fija** en esta PC la primera vez que se ve (`trust`): si después el puente informa otra, no se le contesta. Un
 * dispositivo con clave ya no puede pedir sin cifrar (el puente no puede «bajarlo» a texto plano). Cada pedido lleva
 * su hora y no se acepta dos veces. Los vínculos de antes, sin clave, siguen andando sin cifrar hasta que la app se
 * actualiza.
 *
 * **Novedades**: cuando esta PC cambia el tablero del proyecto, avisa por el puente (`announce`) y las otras lo
 * vuelven a leer (`onNews`). El aviso no lleva contenido.
 *
 * **Meet** (`/api/meet`, `onMeet`): la línea directa entre dos PCs para hablarse: llamar, atender, mensajes de texto y
 * de voz, cortar. Es un pedido más de otra PC (cifrado de punta a punta, por la conexión en vivo con el puente), pero
 * no va al panel ni al repositorio: se le entrega a la pantalla en el momento. Qué puede traer lo dice `meetProblem`.
 * El **celular** usa la misma línea para hablar con el Vos de una PC: manda con `POST /api/meet` y, como no tiene una
 * conexión abierta por la que la PC le pueda escribir, recoge lo que la PC le dejó con `GET /api/meet` (`meetOutbox`).
 */

// Actuar sobre una sesión. guide/skip/role son los de «Cómo seguir» (indicación al rol, saltear una tarea, otra
// herramienta solo para esa sesión): la Oficina del celular destraba igual que la de la PC
const RUN_ACTIONS = new Set(["approve", "reject", "resume", "stop", "guide", "skip", "role"]);
const ARCHITECT_ACTIONS = new Set(["changes", "retry", "install"]);
// Del tablero del proyecto, lo único que cambia el celular: los pedidos entre oficinas
// («auto»: prender o apagar que esa PC conteste sola los pedidos que ya puede resolver; «say»: un mensaje en la charla
// de un pedido, la videollamada entre las dos oficinas)
const REQUEST_OPS = new Set(["ask", "hold", "answer", "cancel", "say", "auto"]);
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

// ── Meet: lo que una PC le puede decir a otra por la línea directa ────────────────────────────────────────────────
// ring: te llama · accept: atendió · busy: no puede atender · say: un mensaje · voice: un mensaje de voz ·
// end: cortó · auto: su Vos contestó solo (sin una persona) · typing: está escribiendo · recording: está grabando un
// mensaje de voz · idle: dejó de escribir o de grabar (estos tres son solo un aviso: no llevan nada más) ·
// file: un pedazo de un archivo que una persona le manda a la otra oficina (un contrato, un documento)
const MEET_TYPES = new Set(["ring", "accept", "busy", "say", "voice", "end", "auto", "typing", "recording", "idle", "file"]);
// Un archivo viaja en pedazos chicos (cada uno entra en un mensaje de la línea), de a uno. Solo tipos conocidos de
// documentos, con un nombre sin carpetas, y hasta 4 MB. Quien lo recibe lo guarda donde elige: nunca se escribe solo
const MEET_FILE_NAME = /^[^\\/:*?"<>|\u0000-\u001f]{1,120}\.(md|txt|json|yaml|yml|xml|csv|pdf|png|jpg|jpeg|proto|graphql|sql|wsdl|xsd|docx|xlsx|log)$/i;
const MEET_FILE_CHUNK = 240_000;
const MEET_FILE_PARTS = 32;
const MEET_FILE_MAX = 4 * 1024 * 1024;
const MEET_FILE_KEYS = ["archivo", "nombre", "datos", "parte", "partes", "tamano"];
const MEET_SIGNALS = new Set(["typing", "recording", "idle"]);
const MEET_ID = /^[A-Za-z0-9][A-Za-z0-9-]{5,47}$/;
const MEET_AUDIO = /^audio\/(webm|ogg|mp4)(;codecs=[a-z0-9.]+)?$/;
/** Un mensaje de voz: hasta ~90 segundos (en base64). Más que eso no entra por la conexión con el puente. */
const MEET_AUDIO_MAX = 420_000;
const MEET_TEXT_MAX = 2000;

/**
 * ¿Ese mensaje de Meet se puede mandar o recibir? Devuelve el motivo si no. Lista cerrada: el tipo, a qué llamada
 * pertenece y, según el tipo, un texto corto o un audio chico. Nada más pasa (ni rutas, ni archivos, ni HTML).
 */
function meetProblem(body) {
  const b = body && typeof body === "object" ? body : null;
  if (!b || !MEET_TYPES.has(b.tipo)) return "Mensaje de Meet desconocido";
  if (!MEET_ID.test(String(b.llamada ?? ""))) return "Falta a qué llamada pertenece";
  const extra = Object.keys(b).filter((k) => !["tipo", "llamada", "texto", "audio", "mime", "segundos", "proyecto", "aspecto", ...MEET_FILE_KEYS].includes(k));
  if (extra.length) return `Meet no lleva «${extra[0]}»`;
  if (MEET_SIGNALS.has(b.tipo) && Object.keys(b).some((k) => k !== "tipo" && k !== "llamada")) return "Ese aviso de Meet no lleva nada más";
  if (b.tipo === "file") {
    if (Object.keys(b).some((k) => k !== "tipo" && k !== "llamada" && !MEET_FILE_KEYS.includes(k))) return "Un archivo de Meet no lleva nada más";
    if (!MEET_ID.test(String(b.archivo ?? ""))) return "Falta de qué archivo es el pedazo";
    if (typeof b.nombre !== "string" || !MEET_FILE_NAME.test(b.nombre) || b.nombre.startsWith(".") || b.nombre.includes("..")) return "Ese tipo de archivo no se puede mandar por Meet";
    if (!Number.isInteger(b.partes) || b.partes < 1 || b.partes > MEET_FILE_PARTS || !Number.isInteger(b.parte) || b.parte < 0 || b.parte >= b.partes) return "El archivo llegó mal partido";
    if (!Number.isInteger(b.tamano) || b.tamano < 1 || b.tamano > MEET_FILE_MAX) return "El archivo es muy grande (hasta 4 MB)";
    if (typeof b.datos !== "string" || !b.datos || b.datos.length > MEET_FILE_CHUNK || !/^[A-Za-z0-9+/=]+$/.test(b.datos)) return "El pedazo del archivo es muy grande o no se entiende";
    return null;
  }
  if (MEET_FILE_KEYS.some((k) => b[k] != null)) return "Solo un archivo lleva esos datos";
  if (b.texto != null && (typeof b.texto !== "string" || b.texto.length > MEET_TEXT_MAX)) return "El mensaje es muy largo";
  if ((b.tipo === "say" || b.tipo === "auto") && !String(b.texto ?? "").trim()) return "Escribí el mensaje";
  if (b.proyecto != null && (typeof b.proyecto !== "string" || b.proyecto.length > 120)) return "Proyecto inválido";
  if (b.tipo === "voice") {
    if (typeof b.audio !== "string" || !b.audio || b.audio.length > MEET_AUDIO_MAX || !/^[A-Za-z0-9+/=]+$/.test(b.audio)) return "El mensaje de voz es muy largo o no se entiende";
    if (!MEET_AUDIO.test(String(b.mime ?? ""))) return "Ese formato de audio no se acepta";
    if (!(Number(b.segundos) > 0 && Number(b.segundos) <= 120)) return "El mensaje de voz no dice cuánto dura";
  } else if (b.audio != null || b.mime != null || b.segundos != null) return "Solo un mensaje de voz lleva audio";
  // (cómo está vestido el Vos de quien llama: solo palabras y colores cortos)
  if (b.aspecto != null) {
    const a = b.aspecto;
    if (typeof a !== "object" || Array.isArray(a) || Object.keys(a).length > 12 || Object.values(a).some((v) => v !== null && (typeof v !== "string" || !/^[#\w-]{1,24}$/.test(v)))) return "Aspecto inválido";
  }
  return null;
}

/** Lo que puede cada permiso, de menos a más: cada uno incluye lo de los anteriores. */
const PERMISSIONS = ["mirar", "lanzar", "aprobar", "administrar"];
const can = (have, need) => PERMISSIONS.indexOf(have) >= PERMISSIONS.indexOf(need) && PERMISSIONS.includes(have);
// Lo que otra PC puede hacer sobre una sesión de esta, y qué permiso pide cada cosa
const REMOTE_RUN_ACTIONS = { approve: "aprobar", reject: "aprobar", resume: "lanzar", stop: "lanzar", guide: "lanzar", skip: "lanzar" };

/**
 * ¿Este pedido de **otra PC** está permitido? Devuelve el motivo si no. Mirar es lo mismo que puede el celular (más el
 * tablero del proyecto, que ya comparten). Cambiar algo es una lista más corta: actuar sobre una sesión, responder una
 * consulta del equipo y lanzar una orden; nada de chats, arquitecto, adjuntos ni borrar.
 * @param {string|null} permiso  el de quien pide (null: ya no es de la organización)
 */
function allowedRemote(method, route, body, permiso) {
  const [p] = String(route).split("?");
  const m = String(method).toUpperCase();
  const is = (re) => new RegExp(`^${re}$`).test(p);
  const need = (level, what) => (can(permiso, level) ? null : `Para ${what} en esta PC hace falta el permiso «${level}» (tenés «${permiso}»)`);
  if (!PERMISSIONS.includes(permiso)) return "Ya no sos parte de la organización de esta PC";
  if (m === "GET") {
    // (lo que se le deja dicho a un celular lo recoge ese celular: otra PC recibe por su propia conexión)
    if (is("/api/meet")) return "No permitido desde otra PC";
    const why = allowed("GET", route, body);
    return why ? why.replace("desde el celular", "desde otra PC") : null;
  }
  if (m === "POST") {
    if (is(`/api/runs/${RUN_ID}`)) {
      const level = REMOTE_RUN_ACTIONS[body?.action];
      return level ? need(level, level === "aprobar" ? "aprobar o pedir cambios" : "retomar, detener o destrabar una sesión") : "Esa acción no se puede hacer desde otra PC";
    }
    if (is("/api/questions")) return need("aprobar", "responder una consulta del equipo");
    // Meet: hablarle a esta PC (cualquiera que la pueda mirar le puede hablar); qué lleva el mensaje, lista cerrada
    if (is("/api/meet")) return need("mirar", "hablar por Meet") ?? meetProblem(body);
    if (is("/api/runs")) return need("lanzar", "lanzar una sesión") ?? (body?.projectTask ? "Las tareas del proyecto las toma y las lanza cada PC" : specFromPhone(body?.spec)?.replace("Desde el celular", "Desde otra PC") ?? null);
    return "No permitido desde otra PC";
  }
  return "Desde otra PC eso no se puede";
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
    // El tablero del proyecto y sus costos: solo verlo (es lo que ya comparten todas las PCs por el repositorio).
    // Cambiarlo, la propuesta del director y la integración siguen siendo de cada PC.
    if (is("/api/shared-board")) return null;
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
    // Cómo está vestido cada agente en la oficina clara: solo verlo (se los viste en la PC)
    if (is("/api/office/looks")) return null;
    // Meet: lo que esta PC le dejó dicho a ese celular (lo contesta opensoma, no el panel)
    if (is("/api/meet")) return null;
    return "No permitido desde el celular";
  }
  if (m === "POST") {
    if (is("/api/mobile/projects")) return null; // proyecto nuevo (solo el nombre: opensoma decide dónde)
    if (is("/api/runs")) return body?.projectTask ? "Las tareas del proyecto se toman y se lanzan desde la PC" : specFromPhone(body?.spec); // nueva orden (con su equipo y de qué sesión parte)
    if (is(`/api/runs/${RUN_ID}`)) return RUN_ACTIONS.has(body?.action) ? null : "Esa acción no se puede hacer desde el celular";
    if (is("/api/architect")) return null;
    if (is(`/api/architect/${RUN_ID}`)) return ARCHITECT_ACTIONS.has(body?.action) ? null : "Esa acción no se puede hacer desde el celular";
    if (is("/api/questions")) return null; // responder una consulta del equipo
    // Meet: hablarle al Vos de esta PC (llamar, escribir, un mensaje de voz, cortar): la misma lista cerrada que entre PCs
    if (is("/api/meet")) return meetProblem(body);
    // Del tablero del proyecto, solo los pedidos entre oficinas: pedirle algo a otra, responder lo que le piden a
    // esta PC, dejarlo en espera de un frente o retirarlo. Los frentes (tomar, terminar, mover) siguen siendo de la PC.
    if (is("/api/shared-board")) return REQUEST_OPS.has(body?.op) ? null : "No permitido desde el celular: del tablero solo se manejan los pedidos entre oficinas";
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

/** Dónde quedan fijas las claves de los dispositivos, si quien usa esto no da dónde guardarlas (las pruebas). */
function memoryTrust() {
  const m = new Map();
  return { get: (id) => m.get(id) ?? null, set: (id, v) => (v ? m.set(id, v) : m.delete(id)) };
}
/** El nombre de un equipo (el mismo formato que usa el motor): lo único que se acepta de otra PC como su equipo. */
const TEAM_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** El nombre de un equipo, para leer: `backend-java` → «Backend Java» (lo mismo que `teamTitle` del panel y del celular). */
const teamTitle = (team) =>
  String(team)
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

/** Cuánto puede atrasar o adelantar el reloj de quien pide, y cuánto se recuerda un pedido para no aceptarlo dos veces. */
const CLOCK_SKEW_MS = 5 * 60_000;

/**
 * @param {{
 *   getPanel: () => ({ url: string, projectRoot: string } | null),
 *   getTeam?: () => string | null,
 *   getConfig: () => ({ url: string|null, pcId: string, secret: string }),
 *   listProjects?: () => { id: string, nombre: string, ruta: string, abierto: boolean, equipo: boolean }[],
 *   panelFor?: (projectId: string) => Promise<{ url: string, projectRoot: string } | null>,
 *   projectsRoot?: () => string | null,
 *   createProject?: (nombre: string) => Promise<{ id: string, nombre: string, ruta: string }>,
 *   projectsSummary?: () => Promise<object[]>,
 *   getSession?: () => string | null,
 *   health?: () => object,
 *   onNews?: (n: { tema: string, proyecto: string | null }) => void,
 *   onMeet?: (m: { de: string, celular?: string, cuenta: string | null, equipo: string | null, cifrado: boolean, mensaje: object }) => boolean,
 *   getKeys?: () => ({ pub: string, sec: string } | null),
 *   trust?: { get: (id: string) => ({ clave: string, qr: boolean } | null), set: (id: string, v: { clave: string, qr: boolean } | null) => void },
 *   WebSocketImpl?: typeof WebSocket, fetchImpl?: typeof fetch, log?: (s: string) => void,
 * }} deps
 */
function createMobileLink({ onMeet = null, getPanel, getTeam = () => null, getConfig, listProjects = () => [], panelFor = async () => null, projectsRoot = () => null, createProject = null, projectsSummary = null, getSession = () => null, health = () => ({}), onNews = () => {}, getKeys = () => null, trust = memoryTrust(), WebSocketImpl = globalThis.WebSocket, fetchImpl = globalThis.fetch, log = () => {} }) {
  let ws = null;
  let state = "desconectado"; // desconectado | conectando | conectado | error
  let lastError = null;
  let phones = [];
  let account = null; // email de la cuenta de opensoma de esta PC (si inició sesión)
  let retry = 0;
  let retryTimer = null;
  let pingTimer = null;
  let stopped = true;
  // Meet con un celular: lo que esta PC tiene para decirle y él todavía no recogió (celular → mensajes). Un celular
  // no tiene una conexión abierta con la PC: pregunta cada poco. Se guarda poco y por poco tiempo.
  const meetOutbox = new Map();
  const MEET_KEEP_MS = 3 * 60_000;
  const MEET_KEEP = 60;
  const meetTake = (phone) => {
    const now = Date.now();
    const items = (meetOutbox.get(phone) ?? []).filter((x) => now - x.at < MEET_KEEP_MS);
    meetOutbox.delete(phone);
    return items.map((x) => x.mensaje);
  };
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

  /** El secreto del código QR vigente: con él se comprueba que la clave del celular que se vincula es la suya. */
  let pairingSecret = null;
  /** Los pedidos cifrados ya atendidos (por su número de un solo uso): el mismo no se atiende dos veces. */
  const seen = new Map();

  /**
   * Deja fija la clave de cada dispositivo la primera vez que se la ve, y olvida las de los que ya no están. Si llega
   * con la firma del QR vigente, queda como comprobada.
   */
  function pinKeys() {
    for (const p of phones) {
      if (!e2e.isKey(p.clave) || trust.get(p.id)) continue;
      const qr = Boolean(pairingSecret && Date.now() < pairingSecret.vence && p.firma && e2e.verify(pairingSecret.secreto, p.firma, p.clave));
      if (qr) pairingSecret = null; // un solo uso
      trust.set(p.id, { clave: p.clave, qr });
    }
  }
  /** La clave fija de un dispositivo, o por qué no se le puede contestar. null: no tiene (vínculo de antes, sin cifrar). */
  function deviceKey(id) {
    const pinned = trust.get(String(id ?? ""));
    if (!pinned) return { clave: null };
    const now = phones.find((p) => p.id === id);
    if (now?.clave && now.clave !== pinned.clave) return { error: "La clave de este dispositivo cambió: desvinculalo en opensoma y vinculalo de nuevo" };
    return { clave: pinned.clave };
  }

  function status() {
    const c = getConfig();
    const keys = getKeys();
    // Lo que ve la pantalla de cada dispositivo: si va cifrado, si su clave se comprobó con el QR y su código de seguridad
    const celulares = phones.map(({ clave: _c, firma: _f, ...p }) => {
      const pinned = trust.get(p.id);
      return { ...p, cifrado: Boolean(pinned && keys), ...(pinned && keys ? { comprobado: pinned.qr, codigoSeguridad: e2e.safetyCode(keys.pub, pinned.clave) } : {}) };
    });
    return { estado: state, error: lastError, puente: c.url, oficial: Boolean(c.oficial), pcId: c.pcId, celulares, cuenta: account, cifrado: Boolean(keys) };
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function hello() {
    const panel = getPanel();
    // (`equipo`: el equipo por defecto del proyecto abierto; en el celular una PC se reconoce por lo que hace, no
    // por su nombre de red)
    send({ tipo: "hola", nombre: os.hostname(), proyecto: panel ? path.basename(panel.projectRoot) : null, equipo: getTeam(), clave: getKeys()?.pub ?? null });
  }

  // La organización de esta cuenta (quién tiene qué permiso), recordada un minuto para no preguntarle al puente por
  // cada pedido. Si el puente no contesta, vale lo último que se supo.
  let orgCache = { at: 0, org: null };
  async function organization(fresh = false) {
    const sesion = getSession();
    if (!sesion) return null;
    if (!fresh && Date.now() - orgCache.at < 60_000) return orgCache.org;
    try {
      const { status, data } = await bridgeCall("/cuenta/organizacion", { method: "GET", token: sesion });
      if (status === 200) orgCache = { at: Date.now(), org: data.organizacion ?? null };
    } catch {
      /* sin puente: lo último que se supo */
    }
    return orgCache.org;
  }
  /** El permiso de quien pide desde otra PC: la misma cuenta es la misma persona; un miembro, el que le dieron. */
  async function permissionOf(member) {
    if (!member) return "administrar";
    const find = (org) => org?.miembros?.find((x) => x.email === member)?.permiso ?? null;
    // Si no figura, se pregunta de nuevo antes de decirle que no (lo pudieron sumar recién)
    return find(await organization()) ?? find(await organization(true));
  }

  async function answer(wire) {
    const plainReply = (status, cuerpo) => send({ tipo: "respuesta", id: wire.id, status, cuerpo });
    // Cifrado de punta a punta: el pedido se abre con la clave fija de ese dispositivo y la respuesta se le cifra a él
    const keys = getKeys();
    const device = deviceKey(wire.celular);
    if (device.error) return plainReply(403, { error: device.error });
    let msg = wire;
    let reply = plainReply;
    if (wire.cifrado) {
      const plain = keys && device.clave ? e2e.open(wire.cifrado, device.clave, keys.sec) : undefined;
      if (!plain || typeof plain !== "object") return plainReply(400, { error: "No se pudo abrir el pedido cifrado: vinculá de nuevo este dispositivo" });
      // Ni viejo ni repetido: un pedido guardado en el camino no se puede volver a mandar
      const now = Date.now();
      for (const [n, at] of seen) if (now - at > 2 * CLOCK_SKEW_MS) seen.delete(n);
      if (typeof plain.t !== "number" || Math.abs(now - plain.t) > CLOCK_SKEW_MS) return plainReply(400, { error: "El pedido llegó con una hora que no sirve: revisá la fecha y la hora del dispositivo" });
      if (seen.has(wire.cifrado.n)) return plainReply(409, { error: "Ese pedido ya se atendió" });
      seen.set(wire.cifrado.n, now);
      // (`equipo`: el equipo por defecto de la PC que pide; solo viene dentro del pedido cifrado, y solo se muestra)
      msg = { ...wire, metodo: plain.metodo, ruta: plain.ruta, cuerpo: plain.cuerpo ?? null, equipo: TEAM_NAME.test(String(plain.equipo ?? "")) ? plain.equipo : null };
      // La respuesta nombra el pedido que contesta (`re`): no se puede cruzar con la de otro
      reply = (status, cuerpo) => send({ tipo: "respuesta", id: wire.id, status: 200, cifrado: e2e.seal({ status, cuerpo, re: wire.cifrado.n }, device.clave, keys.sec) });
    } else if (device.clave) {
      return plainReply(426, { error: "Este vínculo va cifrado: actualizá la app, o vinculá de nuevo este dispositivo" });
    }
    // Otra PC (visor): su propia lista cerrada, según el permiso de quien pide
    const why = msg.visor ? allowedRemote(msg.metodo, msg.ruta, msg.cuerpo, await permissionOf(msg.miembro ?? null)) : allowed(msg.metodo, msg.ruta, msg.cuerpo);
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
        // Con el estado de esta PC (versión de opensoma, herramientas listas): lo muestra Pisos en cada piso
        return reply(200, { items: await projectsSummary(), salud: health() });
      } catch (err) {
        return reply(500, { error: err instanceof Error ? err.message : String(err) });
      }
    }
    // Meet: la línea directa. No va al panel ni toca el proyecto: se le entrega a la pantalla, que es quien sabe si
    // hay alguien y en qué llamada está. Llega de otra PC o de un celular vinculado a esta
    if (url.pathname === "/api/meet") {
      // El celular recoge lo que esta PC le dejó dicho
      if (String(msg.metodo).toUpperCase() === "GET") return reply(200, { items: meetTake(String(msg.celular ?? "")) });
      if (!onMeet) return reply(501, { error: "Esa PC tiene un opensoma anterior: todavía no tiene Meet" });
      let taken = false;
      try {
        // De otra PC (el puente dice su nombre) o de un celular vinculado a esta (su nombre lo sabe esta PC)
        const from = msg.visor
          ? { de: String(msg.visorNombre ?? "otra PC").slice(0, 80) }
          : { de: String(phones.find((p) => p.id === msg.celular)?.nombre ?? "Celular").slice(0, 80), celular: String(msg.celular ?? "") };
        taken = Boolean(onMeet({ ...from, cuenta: msg.miembro ?? account ?? null, equipo: msg.equipo ?? null, cifrado: Boolean(wire.cifrado), mensaje: msg.cuerpo }));
      } catch {
        taken = false;
      }
      return reply(taken ? 200 : 503, taken ? { ok: true } : { error: "Esa PC no tiene el proyecto abierto en opensoma" });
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
          // Desde otra PC: de qué PC viene y de quién es (un miembro de la organización, o la misma cuenta)
          ...(msg.visor
            ? { "x-opensoma-otra-pc": encodeURIComponent(`${String(msg.visorNombre ?? "otra PC")}${wire.cifrado && msg.equipo ? ` · equipo ${teamTitle(msg.equipo)}` : ""}`.slice(0, 80)), ...(msg.miembro || account ? { "x-opensoma-cuenta": encodeURIComponent(String(msg.miembro ?? account)) } : {}) }
            : {
                "X-Opensoma-Celular": String(msg.celular ?? ""),
                "x-opensoma-celular-nombre": encodeURIComponent(String(phones.find((p) => p.id === msg.celular)?.nombre ?? "")),
                ...(account ? { "x-opensoma-cuenta": encodeURIComponent(String(account)) } : {}),
              }),
          "x-opensoma-piso": encodeURIComponent(os.hostname()),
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
    if (msg.tipo === "novedad") {
      try {
        onNews({ tema: String(msg.tema ?? ""), proyecto: typeof msg.proyecto === "string" ? msg.proyecto : null });
      } catch {
        /* una pantalla que falla no corta nada */
      }
      return;
    }
    if (msg.tipo === "bienvenida" || msg.tipo === "celulares") phones = msg.celulares ?? [];
    if (msg.tipo === "bienvenida" || msg.tipo === "cuenta") account = msg.cuenta ?? msg.email ?? null;
    if (msg.tipo === "vinculado") phones = [...phones.filter((p) => p.id !== msg.celular.id), msg.celular];
    if (["bienvenida", "celulares", "vinculado"].includes(msg.tipo)) pinKeys();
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
    clearTimeout(retryTimer);
    let c;
    try {
      c = getConfig();
    } catch (err) {
      // Que no quede en «Esperando…» sin motivo: lo que impide conectar se muestra
      return fail(err, false);
    }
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
    allowedRemote,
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
      // Para el QR: la clave pública de esta PC y un secreto de un solo uso que no pasa por el puente. Con ellos el
      // celular le cifra a esta PC y prueba que su clave es la suya, aunque el puente quisiera cambiarlas.
      const keys = getKeys();
      pairingSecret = keys ? { secreto: e2e.newSecret(), vence: m.vence } : null;
      return { codigo: m.codigo, vence: m.vence, puente: c.url, pcId: c.pcId, ...(keys ? { clave: keys.pub, secreto: pairingSecret.secreto } : {}) };
    },
    unlink(phoneId) {
      send({ tipo: "desvincular", celular: String(phoneId) });
      trust.set(String(phoneId), null);
    },
    /**
     * Las otras PCs de la cuenta (los «pisos»), con su estado: `{ id, nombre, proyecto, enLinea }`. Sin cuenta, ninguna.
     */
    async floors(sesion) {
      if (!sesion) return [];
      const r = await accountCall("/cuenta/pcs", null, sesion, "GET");
      const me = getConfig().pcId;
      const row = (p) => ({ id: String(p.id), nombre: p.nombre ?? "PC", proyecto: p.proyecto ?? null, equipo: TEAM_NAME.test(String(p.equipo ?? "")) ? p.equipo : null, enLinea: Boolean(p.enLinea), ...(p.de ? { de: String(p.de) } : {}) });
      // Las de la cuenta y, si hay organización, las de los otros miembros (`de`: de quién es)
      return [...(r.pcs ?? []).filter((p) => p.id !== me).map(row), ...(r.deLaOrganizacion ?? []).map(row)];
    },
    /**
     * Meet: le deja dicho algo a un celular vinculado (lo recoge en su próxima consulta, cada 1 o 2 segundos mientras
     * tiene la charla abierta). Devuelve el motivo si no se puede.
     */
    meetToPhone(phone, mensaje) {
      const why = meetProblem(mensaje);
      if (why) return why;
      // (los archivos son entre PCs: el celular pasa a buscar lo suyo y no tiene dónde guardarlos)
      if (mensaje.tipo === "file") return "Al celular no se le pueden mandar archivos";
      const id = String(phone ?? "");
      if (!phones.some((p) => p.id === id && !p.visor)) return "Ese celular ya no está vinculado a esta PC";
      const now = Date.now();
      meetOutbox.set(id, [...(meetOutbox.get(id) ?? []).filter((x) => now - x.at < MEET_KEEP_MS), { at: now, mensaje }].slice(-MEET_KEEP));
      return null;
    },
    /** Les avisa a las otras PCs (de la cuenta y de la organización) que algo cambió. Sin contenido: el tema y qué proyecto. */
    announce(tema, proyecto = null) {
      if (/^[a-z][a-z-]{1,30}$/.test(String(tema))) send({ tipo: "novedad", tema, proyecto: proyecto ? String(proyecto).slice(0, 80) : null });
    },
    /** La organización de esta cuenta: `{ nombre, admin, miembros: [{ email, permiso, oficina }], yo }` o null. */
    organization: () => organization(true),
    /** Crear la organización, sumar o cambiar un miembro, o quitarlo. Devuelve cómo quedó. */
    async organizationChange(accion, body) {
      const sesion = getSession();
      if (!sesion) throw new Error("Entrá con tu cuenta de opensoma (Configuración → Mobile)");
      const path = { crear: "/cuenta/organizacion", miembro: "/cuenta/organizacion/miembro", quitar: "/cuenta/organizacion/quitar" }[accion];
      if (!path) throw new Error("Acción desconocida");
      const { status, data } = await bridgeCall(path, { body, token: sesion });
      // Un puente anterior no conoce estas rutas
      if (status === 404 && data.error === "Ruta desconocida") throw new Error("El puente todavía no tiene las organizaciones: hay que publicar su versión nueva");
      if (status < 200 || status >= 300) throw new Error(data.error ?? `Error ${status}`);
      orgCache = { at: Date.now(), org: data.organizacion ?? null };
      return orgCache.org;
    },
    /**
     * Lee algo de otra PC, o le pide que haga algo sobre una de sus sesiones (`metodo: "POST"`, con su `cuerpo`):
     * solo lo de la lista cerrada de otra PC. Acá se corta lo que no está en esa lista; si el permiso alcanza lo
     * decide la otra PC. La primera vez esta PC se vincula como visor (`/cuenta/vincular`) y guarda su token con
     * `saveToken`; si el token ya no sirve (la otra PC lo desvinculó), se vincula de nuevo una vez. Devuelve
     * `{ status, body }`, como le respondería el panel de esa PC.
     */
    async floorRequest({ sesion, pc, ruta, metodo = "GET", cuerpo = null, getToken, saveToken }) {
      if (!sesion) return { status: 401, body: { error: "Entrá con tu cuenta de opensoma (Configuración → Mobile) para ver otras PCs" } };
      if (!/^[A-Za-z0-9]{4,64}$/.test(String(pc ?? ""))) return { status: 400, body: { error: "PC inválida" } };
      const method = String(metodo).toUpperCase();
      const why = allowedRemote(method, ruta, cuerpo, "administrar");
      if (why) return { status: 403, body: { error: why } };
      const keys = getKeys();
      for (let attempt = 0; attempt < 2; attempt++) {
        // Lo guardado es el token y, si la otra PC cifra, su clave pública (queda fija desde que se vinculó)
        let saved = parseSaved(getToken(pc));
        if (!saved) {
          const link = await bridgeCall("/cuenta/vincular", { body: { pc, ...(keys ? { clave: keys.pub } : {}) }, token: sesion });
          if (link.status !== 200 || !link.data.token) return { status: link.status, body: link.data };
          saved = { t: link.data.token, k: keys && e2e.isKey(link.data.clavePc) ? link.data.clavePc : null };
          saveToken(pc, saved.k ? JSON.stringify(saved) : saved.t);
        }
        const request = { metodo: method, ruta, ...(method === "GET" ? {} : { cuerpo }) };
        // Con el equipo por defecto de esta PC: la otra lo anota junto a su nombre («desde otra PC (… · equipo backend)»)
        const team = getTeam();
        const sealed = saved.k && keys ? e2e.seal({ t: Date.now(), ...request, ...(team ? { equipo: team } : {}) }, saved.k, keys.sec) : null;
        const r = await bridgeCall(`/celular/pedido?pc=${encodeURIComponent(pc)}`, { body: sealed ? { cifrado: sealed } : request, token: saved.t });
        if (r.status === 401 && attempt === 0) {
          saveToken(pc, null);
          continue;
        }
        if (sealed && r.data?.cifrado) {
          const plain = e2e.open(r.data.cifrado, saved.k, keys.sec);
          if (!plain || plain.re !== sealed.n) return { status: 502, body: { error: "No se pudo abrir la respuesta de la otra PC: desvinculala y probá de nuevo" } };
          return { status: Number(plain.status) || 200, body: plain.cuerpo ?? null };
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
      // (adelante, el equipo por defecto del proyecto abierto: «Backend Java · DESKTOP-… · Aprobación»)
      const team = getTeam();
      send({ tipo: "aviso", titulo: `${team ? `${teamTitle(team)} · ` : ""}${pc} · ${n.title}`, texto: n.body, datos: { equipo: team, corrida: n.runId ?? null, tipo: n.kind ?? null, consulta: n.question ?? null, proyecto: n.project ?? null, proyectoNombre: n.projectName ?? null, pc: getConfig().pcId, pcNombre: pc } });
    },
  };
}

/** Lo que se guardó de otra PC al vincularse: el token solo (vínculo de antes) o `{ t: token, k: su clave pública }`. */
function parseSaved(v) {
  if (!v) return null;
  try {
    const d = JSON.parse(v);
    if (d && typeof d.t === "string") return { t: d.t, k: e2e.isKey(d.k) ? d.k : null };
  } catch {
    /* es el token solo */
  }
  return { t: String(v), k: null };
}

module.exports = { createMobileLink, allowed, allowedRemote, meetProblem, PERMISSIONS };
