const { app, BrowserWindow, Menu, Notification, dialog, ipcMain, nativeTheme, safeStorage, shell } = require("electron");
const { randomBytes } = require("node:crypto");
const { spawn } = require("node:child_process");
const { registerIdentity } = require("./lib/app-identity.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { firstTime, forgetRecent, listRecent, projectInfo, touchRecent } = require("./lib/projects.cjs");
const { TOKEN_HEADER, buildPanel, hasNewBuild, isPanelStale, startPanel: startPanelServer, startRoute, useNewBuild } = require("./lib/server.cjs");
const { sameOrigin, opensOutside, isOwnScreen } = require("./lib/links.cjs");
/**
 * La carpeta de datos de la app (los proyectos recientes, el idioma, la vinculación con el celular, los registros).
 * Electron la nombra como la app, y la app se llamaba «opensoma Studio»: al pasar a llamarse «opensoma» la carpeta
 * sería otra y la persona arrancaría sin nada. Si están los datos de antes y todavía no los nuevos, se llevan a la
 * carpeta nueva; si no se puede (otra copia de la app los está usando), se siguen usando donde están. Va antes de
 * cualquier `getPath("userData")`.
 */
(() => {
  const current = app.getPath("userData");
  const legacy = path.join(app.getPath("appData"), ["opensoma", "Studio"].join(" "));
  if (current === legacy || !fs.existsSync(legacy)) return;
  if (fs.existsSync(path.join(current, "studio.json"))) return; // ya hay datos nuevos: mandan
  try {
    // Una carpeta vacía que Electron haya creado recién no cuenta
    if (fs.existsSync(current) && fs.readdirSync(current).length === 0) fs.rmdirSync(current);
    if (!fs.existsSync(current)) return fs.renameSync(legacy, current);
  } catch {
    /* no se pudo mover: se usa la de antes */
  }
  app.setPath("userData", legacy);
})();

/**
 * Los paneles que levantó opensoma (el del proyecto abierto y los de segundo plano) y la credencial de cada uno, por
 * su origen. La API de un panel solo atiende a quien traiga la suya: la ventana no la conoce, se la agrega acá el
 * proceso principal a cada pedido que va a uno de esos orígenes (`sendPanelTokens`).
 */
const panelTokens = new Map();
async function startPanel(opts) {
  const p = await startPanelServer(opts);
  const origin = new URL(p.url).origin;
  panelTokens.set(origin, p.token);
  return {
    ...p,
    stop: () => {
      panelTokens.delete(origin);
      p.stop();
    },
  };
}
/** Quién usa esta PC, para los pedidos al panel: la cuenta de opensoma (si entró) y el nombre de la PC. */
function personHeaders() {
  const out = { "x-opensoma-piso": encodeURIComponent(require("node:os").hostname()) };
  try {
    const cuenta = mobile.status().cuenta;
    if (cuenta) out["x-opensoma-cuenta"] = encodeURIComponent(String(cuenta));
  } catch {
    /* todavía sin el enlace con el puente: sin cuenta */
  }
  return out;
}
/** Agrega la credencial a los pedidos de la ventana (y de sus marcos) hacia un panel de opensoma. Nunca a otro lado. */
function sendPanelTokens(ses) {
  ses.webRequest.onBeforeSendHeaders((details, done) => {
    let token = null;
    try {
      token = panelTokens.get(new URL(details.url).origin) ?? null;
    } catch {
      /* una dirección rara: sin credencial */
    }
    // Con la credencial va quién pide: la cuenta de opensoma de esta PC (si entró) y el nombre de la PC. El panel lo guarda
    // con cada acción sobre una sesión (`panel/src/lib/who.ts`). Codificado: un encabezado no lleva acentos.
    done(token ? { requestHeaders: { ...details.requestHeaders, [TOKEN_HEADER]: token, ...personHeaders() } } : {});
  });
}
const { createTerminals } = require("./lib/terminals.cjs");
const { liveRuns, byProject, stopRuns } = require("./lib/live-runs.cjs");
const { createRunWatch } = require("./lib/run-watch.cjs");
const { createBoardWatch } = require("./lib/board-watch.cjs");
const { createMobileLink } = require("./lib/mobile.cjs");
const { loadIdentity } = require("./lib/mobile-identity.cjs");
const { newKeys: newE2eKeys } = require("./lib/e2e.cjs");
const { startDictation } = require("./lib/dictation.cjs");
const { queryAgents, cachedQuery, forgetQuery } = require("./lib/agents.cjs");
const { loadShellPath } = require("./lib/shell-path.cjs");
const { createProjectPanels, projectId } = require("./lib/project-panels.cjs");
const { createProject, defaultProjectsRoot } = require("./lib/new-project.cjs");
const i18n = require("./lib/i18n.cjs");
const { tr } = i18n;

/**
 * opensoma: la ventana de escritorio. Elige un proyecto, levanta el panel de opensoma para ese proyecto
 * (Next, en un puerto libre) y lo muestra. El motor (CLI) y el panel viajan con la app.
 */

// Empaquetada, opensoma va en resources/opensoma; en desarrollo es la carpeta de arriba. Adentro, igual que en el
// repositorio: el motor en engine/ y el panel en panel/
const ROOT = app.isPackaged ? path.join(process.resourcesPath, "opensoma") : path.resolve(__dirname, "..");
const OPENSOMA_ROOT = path.join(ROOT, "engine");
const PANEL_ROOT = path.join(ROOT, "panel");
const CLI = path.join(OPENSOMA_ROOT, "bin", "opensoma.mjs");
const settingsFile = () => path.join(app.getPath("userData"), "studio.json");
const logFile = () => path.join(app.getPath("userData"), "logs", "panel.log");

let win = null;
let panel = null; // { url, stop, projectRoot }
const terminals = createTerminals({ opensomaRoot: OPENSOMA_ROOT });
let watchTimer = null;

// ─── Celular (app de opensoma) por el puente ────────────────────────────────
// La PC tiene un id y un secreto propios (el secreto, cifrado con el sistema: DPAPI en Windows). Por defecto usa el
// puente de opensoma (con cuentas: se entra con email y código); en la pantalla Mobile se puede poner uno propio.
const DEFAULT_PUENTE = (process.env.OPENSOMA_PUENTE || require("./package.json").opensomaPuente || "").replace(/\/+$/, "") || null;
const mobileFile = () => path.join(app.getPath("userData"), "movil.json");
const seal = (v) => (safeStorage.isEncryptionAvailable() ? `enc:${safeStorage.encryptString(v).toString("base64")}` : v);
const unseal = (v) => (v && String(v).startsWith("enc:") ? safeStorage.decryptString(Buffer.from(String(v).slice(4), "base64")) : v);
function mobileConfig() {
  // Si el secreto guardado no se puede descifrar (Linux: otro llavero), la PC arranca con una identidad nueva
  const { file: c, secret, sesion, reset } = loadIdentity({ file: mobileFile(), seal, unseal });
  if (reset) pcKeysCache = null;
  const url = c.url || DEFAULT_PUENTE;
  return { url, oficial: Boolean(url) && url === DEFAULT_PUENTE, pcId: c.pcId, secret, sesion };
}
/**
 * El par de claves de esta PC para el cifrado de punta a punta (se crea la primera vez). La privada queda cifrada con
 * la protección del sistema, como el secreto de la PC; se recuerda en memoria para no descifrarla en cada pedido.
 */
let pcKeysCache = null;
function pcKeys() {
  if (pcKeysCache) return pcKeysCache;
  try {
    const f = readMobileFile();
    if (f.claves?.pub && f.claves?.sec) return (pcKeysCache = { pub: f.claves.pub, sec: unseal(f.claves.sec) });
    const k = newE2eKeys();
    saveMobileConfig({ ...f, claves: { pub: k.pub, sec: seal(k.sec) } });
    return (pcKeysCache = k);
  } catch {
    return null; // sin claves no se cifra: los vínculos siguen andando como antes
  }
}
function readMobileFile() {
  try {
    return JSON.parse(fs.readFileSync(mobileFile(), "utf8"));
  } catch {
    return {};
  }
}
function saveMobileConfig(c) {
  fs.mkdirSync(path.dirname(mobileFile()), { recursive: true });
  fs.writeFileSync(mobileFile(), JSON.stringify(c, null, 2));
}
// El celular puede mirar cualquier proyecto reciente: los que no están abiertos en la ventana tienen su panel en
// segundo plano (se apaga solo sin uso)
const recentProjects = () => listRecent(settingsFile()).filter((r) => r.initialized);
const projectPanels = createProjectPanels({
  start: (projectRoot) => startPanel({ panelRoot: PANEL_ROOT, projectRoot, logFile: logFile() }),
  recent: recentProjects,
  openPanel: () => (panel ? { url: panel.url, projectRoot: panel.projectRoot, token: panel.token } : null),
  log: (l) => {
    try {
      fs.appendFileSync(logFile(), `[${new Date().toISOString()}] ${l}\n`);
    } catch {
      /* sin registro */
    }
  },
});
const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
// Carpeta donde se crean los proyectos nuevos que se piden desde el celular (se elige en opensoma → Mobile)
function readStudioSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
  } catch {
    return {};
  }
}
const projectsRoot = () => readStudioSettings().carpetaProyectos || defaultProjectsRoot(listRecent(settingsFile()));
function saveProjectsRoot(dir) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify({ ...readStudioSettings(), carpetaProyectos: dir }, null, 2) + "\n");
}
// El tema del inicio de opensoma: claro, oscuro o el de la PC. Vale solo para la app (no toca la configuración del
// sistema): el inicio se dibuja según lo que la app le dice que es el tema. El panel tiene el suyo, en su Configuración
const THEMES = { claro: "light", oscuro: "dark", sistema: "system" };
const readTheme = () => (readStudioSettings().tema in THEMES ? readStudioSettings().tema : "sistema");
function applyTheme(tema = readTheme()) {
  nativeTheme.themeSource = THEMES[tema] ?? "system";
}
function saveTheme(tema) {
  if (!(tema in THEMES)) throw new Error("Tema desconocido");
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify({ ...readStudioSettings(), tema }, null, 2) + "\n");
  applyTheme(tema);
  return tema;
}
/** Proyecto nuevo pedido desde el celular: carpeta adentro de la de proyectos, preparada y en los recientes. */
async function createProjectFromPhone(nombre) {
  const root = projectsRoot();
  fs.mkdirSync(root, { recursive: true });
  const { dir, nombre: name } = await createProject({ root, nombre, init: initProject });
  touchRecent(settingsFile(), dir);
  buildMenu();
  return { id: projectId(dir), nombre: name, ruta: dir, abierto: false, equipo: false };
}
const mobile = createMobileLink({
  getPanel: () => (panel ? { url: panel.url, projectRoot: panel.projectRoot, token: panel.token } : null),
  getTeam: () => (panel && openTeam.root === panel.projectRoot ? openTeam.name : null),
  getConfig: mobileConfig,
  listProjects: () =>
    recentProjects().map((r) => ({ id: projectId(r.path), nombre: r.name, ruta: r.path, abierto: Boolean(panel && sameDir(panel.projectRoot, r.path)), equipo: r.hasTeam })),
  panelFor: (id) => projectPanels.panelFor(id),
  projectsRoot,
  createProject: createProjectFromPhone,
  getSession: () => mobileConfig().sesion ?? null,
  // Cifrado de punta a punta: el par de claves de esta PC y las claves fijas de los dispositivos vinculados
  getKeys: pcKeys,
  trust: {
    get: (id) => readMobileFile().confianza?.[id] ?? null,
    set: (id, v) => {
      const f = readMobileFile();
      const confianza = { ...(f.confianza ?? {}) };
      if (v) confianza[id] = v;
      else delete confianza[id];
      saveMobileConfig({ ...f, confianza });
    },
  },
  // El estado de esta PC, para la pantalla Pisos de las otras: su versión y qué herramientas tiene sin cupo ahora
  health: () => ({ version: app.getVersion(), sistema: process.platform, sinCupo: require("./lib/quota.cjs").outOfQuota() }),
  // Otra PC cambió algo (el tablero del proyecto): que el panel lo vuelva a leer
  onNews: (n) => {
    if (win && !win.isDestroyed()) win.webContents.send("studio:piso-novedad", n);
  },
  // Meet: otra PC le habla a esta (la llama, le escribe, le manda un mensaje de voz, corta). Va derecho a la pantalla
  onMeet: (m) => {
    if (!win || win.isDestroyed()) return false;
    win.webContents.send("studio:meet", m);
    return true;
  },
  // El mismo resumen del tablero de inicio (en un proceso hijo), con el id que usa el celular para elegir proyecto
  projectsSummary: async () => {
    const list = await queryAgents(OPENSOMA_ROOT, ["proyectos", JSON.stringify(recentProjects().map((r) => r.path))]);
    return list.filter((o) => !o.error).map((o) => ({ ...o, id: projectId(o.path) }));
  },
  log: (l) => {
    try {
      fs.appendFileSync(logFile(), `[${new Date().toISOString()}] ${l}\n`);
    } catch {
      /* sin registro */
    }
  },
});

// El identificador de la app para Windows (agrupa sus ventanas en la barra de tareas y les pone nombre a los avisos).
// Abierta desde el código usa otro: con el de la app instalada, Windows le pone en la barra de tareas el ícono del
// acceso directo que tenga ese identificador (el de una instalación o un armado viejo) o el que le quedó guardado, y no
// el de la ventana.
const APP_ID = app.isPackaged ? "app.opensoma.studio" : "app.opensoma.dev";

/** El ícono de opensoma dentro de cada aviso (Windows y Linux lo muestran; macOS usa el de la app). */
const noticeIcon = () => path.join(__dirname, "resources", "icon.png");

function createWindow() {
  const icon = path.join(__dirname, "resources", process.platform === "win32" ? "icon.ico" : "icon.png");
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: "opensoma",
    // El ícono de la ventana y de la barra de tareas. Instalada en Windows ya lo trae el .exe, pero abierta desde el
    // código (y en Linux) sin esto se ve el de Electron. macOS lo ignora: usa el del paquete.
    icon,
    backgroundColor: "#0b0b0f",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true },
  });
  // Windows, abierta desde el código: se le dice a la barra de tareas cuál es el ícono (si no, puede mostrar el del
  // programa que la abrió, Electron). Instalada lo saca del acceso directo.
  if (process.platform === "win32" && !app.isPackaged) win.setAppDetails({ appId: APP_ID, appIconPath: icon, appIconIndex: 0 });
  sendPanelTokens(win.webContents.session);
  // Links de afuera (Notion, GitHub, docs) en el navegador del sistema, y solo si son web o un correo: lo que se
  // muestra en el panel puede traer enlaces escritos por otros (ver `lib/links.cjs`)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isPanelUrl(url)) return { action: "allow" };
    openOutside(url);
    return { action: "deny" };
  });
  // La ventana solo navega al panel y a las pantallas propias de opensoma (el inicio, la de carga)
  win.webContents.on("will-navigate", (e, url) => {
    if (isPanelUrl(url) || isOwnScreen(url, path.join(__dirname, "ui"))) return;
    e.preventDefault();
    openOutside(url);
  });
  win.on("focus", () => win.flashFrame(false));
  showHome();
}

// El panel, por su origen exacto (no por cómo empieza la dirección: ver `lib/links.cjs`)
const isPanelUrl = (url) => Boolean(panel && sameOrigin(url, panel.url));
/** Abre un enlace en el navegador del sistema, si es web o un correo; lo demás (file:, protocolos de otros programas) no se abre. */
const openOutside = (url) => {
  if (opensOutside(url)) shell.openExternal(url);
};

function showHome(message) {
  win.setTitle("opensoma");
  win.loadFile(path.join(__dirname, "ui", "home.html"), message ? { query: { aviso: message } } : undefined);
}

// A qué pantalla del panel ir al abrir (ej. una sesión desde «Lo que necesita tu atención» del inicio). Solo rutas del
// panel con letras, números, guiones y barras: nada que pueda salir del panel.
// Una pantalla del panel, con parámetros simples si hace falta (ej. /office?piso=…&run=…, desde Otros pisos)
const safeRoute = (route) => (typeof route === "string" && /^\/[\w\-/]{0,200}(\?[\w\-=&%.]{0,300})?$/.test(route) && !route.includes("//") ? route : null);

async function openProject(dir, route = null) {
  const projectRoot = path.resolve(dir);
  if (!fs.existsSync(projectRoot)) throw new Error(`No existe la carpeta ${projectRoot}`);
  touchRecent(settingsFile(), projectRoot);
  buildMenu();
  stopPanel();
  projectPanels.opened(projectRoot);
  win.loadFile(path.join(__dirname, "ui", "loading.html"), { query: { proyecto: path.basename(projectRoot) } });
  try {
    // Una versión nueva del panel que se armó antes y quedó esperando: se pone en uso ahora (instantáneo)
    if (projectPanels.size() === 0 && !panelBuild && hasNewBuild(PANEL_ROOT)) useNewBuild(PANEL_ROOT);
    const p = await startPanel({ panelRoot: PANEL_ROOT, projectRoot, logFile: logFile() });
    panel = { ...p, projectRoot };
    watchRuns(projectRoot);
    watchBoard(projectRoot);
    refreshCoreTeams(projectRoot);
    mobile.projectChanged();
    win.setTitle(`${path.basename(projectRoot)} — opensoma`);
    // Inicio: el tablero del proyecto (la primera vez muestra cómo prepararlo)
    firstTime(settingsFile());
    await win.loadURL(`${p.url}${safeRoute(route) ?? startRoute(PANEL_ROOT)}`);
    if (process.env.STUDIO_CAPTURE) setTimeout(capture, 2500); // solo para probar la app sin mirarla
  } catch (err) {
    showHome(tr("No se pudo abrir el proyecto: {error}", { error: err.message }));
    return;
  }
  // Fuera del `try`: el proyecto ya abrió. Si rearmar el panel falla, no se vuelve al inicio por eso.
  try {
    updatePanelInBackground();
  } catch {
    /* sin versión nueva: se sigue con la que está */
  }
}

let panelBuild = null;

/**
 * Si opensoma se actualizó, la versión nueva del panel se arma en segundo plano (en otra carpeta) mientras se sigue
 * usando la actual. Se pone en uso sola al volver a abrir opensoma (instantáneo), o antes desde Ver en el menú.
 */
function updatePanelInBackground() {
  // La app instalada trae su panel armado: solo se rearma corriendo desde el código
  if (app.isPackaged || panelBuild || !isPanelStale(PANEL_ROOT)) return;
  // Sin cartel: la versión nueva se usa sola la próxima vez que se abra opensoma (o antes, desde Ver en el menú)
  panelBuild = buildPanel({ panelRoot: PANEL_ROOT, logFile: logFile() }).then((r) => {
    panelBuild = null;
    if (!r.ok) return;
    buildMenu();
    // Aviso dentro del panel (sin cartel que bloquee): "Usar ahora"
    if (panel && win && !win.isDestroyed()) win.webContents.send("studio:panel-nuevo");
  });
}

/** Apaga los paneles, pone en uso la versión nueva y vuelve a la misma pantalla. */
async function reloadWithNewBuild() {
  const projectRoot = panel.projectRoot;
  let route = "/";
  try {
    const u = new URL(win.webContents.getURL());
    route = u.pathname + u.search;
  } catch {}
  stopPanel();
  projectPanels.stopAll();
  useNewBuild(PANEL_ROOT);
  buildMenu();
  win.loadFile(path.join(__dirname, "ui", "loading.html"), { query: { proyecto: path.basename(projectRoot) } });
  try {
    const p = await startPanel({ panelRoot: PANEL_ROOT, projectRoot, logFile: logFile() });
    panel = { ...p, projectRoot };
    watchRuns(projectRoot);
    watchBoard(projectRoot);
    mobile.projectChanged();
    await win.loadURL(`${p.url}${route}`);
  } catch (err) {
    showHome(tr("No se pudo abrir el proyecto: {error}", { error: err.message }));
  }
}

/** Guarda una imagen de la ventana en STUDIO_CAPTURE (pruebas automáticas). */
async function capture() {
  const img = await win.webContents.capturePage();
  fs.writeFileSync(process.env.STUDIO_CAPTURE, img.toPNG());
}

/**
 * Avisos de escritorio de las corridas del proyecto abierto (aprobación pendiente, fin, herramienta sin sesión,
 * paso sin novedades). Tocar el aviso abre esa corrida.
 */
function watchRuns(projectRoot) {
  const watch = createRunWatch(projectRoot);
  watchTimer = setInterval(() => {
    let notices = [];
    try {
      notices = watch.tick();
    } catch {
      return; // una lectura fallida no corta nada: se reintenta en el próximo tick
    }
    for (const n of notices) {
      fs.appendFileSync(logFile(), `[${new Date().toISOString()}] aviso: ${n.title} — ${n.body}
`);
      if (!win.isFocused()) win.flashFrame(true);
      if (!Notification.isSupported()) continue;
      const note = new Notification({ title: n.title, body: n.body, icon: noticeIcon() });
      note.on("click", () => {
        if (win.isMinimized()) win.restore();
        win.focus();
        if (panel) win.loadURL(`${panel.url}/sessions/${encodeURIComponent(n.runId)}`);
      });
      note.show();
    }
  }, 3000);
}

/**
 * Avisos al celular de las corridas de TODOS los proyectos recientes (no solo el abierto): el celular puede estar
 * mirando cualquiera. El aviso lleva el proyecto, así tocarlo abre esa corrida en ese proyecto.
 */
function watchPhoneRuns() {
  const watchers = new Map(); // id → { watch, nombre, root }
  setInterval(() => {
    let projects = [];
    try {
      projects = recentProjects();
    } catch {
      return;
    }
    for (const r of projects) {
      const id = projectId(r.path);
      if (!watchers.has(id)) watchers.set(id, { watch: createRunWatch(r.path), nombre: r.name, root: r.path });
    }
    for (const [id, w] of watchers) {
      if (!projects.some((r) => projectId(r.path) === id)) {
        watchers.delete(id);
        continue;
      }
      let notices = [];
      try {
        notices = w.watch.tick();
      } catch {
        continue; // una lectura fallida no corta nada: se reintenta en el próximo tick
      }
      const open = panel && sameDir(panel.projectRoot, w.root);
      for (const n of notices) {
        mobile.notify({ ...n, title: open ? n.title : `${w.nombre} · ${n.title}`, kind: String(n.key ?? "").split(":")[1] ?? null, project: id, projectName: w.nombre });
      }
    }
  }, 3000);
}

/**
 * Los **pedidos entre oficinas** del proyecto abierto, sin que nadie esté mirando la pantalla: cada tanto se le pide
 * el tablero al panel (él habla con el repositorio, en un proceso aparte: acá es solo un pedido local). Con eso el
 * panel entrega a las sesiones las respuestas que llegaron y, si está prendido, contesta solo lo que esta oficina ya
 * tiene; y lo nuevo (te piden algo, te respondieron) se avisa en la PC y en el celular (`lib/board-watch.cjs`).
 * Así el trabajo entre oficinas sigue aunque la persona no esté en la PC.
 */
const BOARD_EVERY_MS = 60_000;
let boardTimer = null;
/** El equipo por defecto del proyecto abierto (lo que el celular muestra junto al nombre de esta PC). */
const openTeam = { root: null, name: null };

/** Lo lee de nuevo y, si cambió (otro proyecto, o elegiste otro equipo por defecto), se lo avisa al puente. */
async function refreshOpenTeam(projectRoot) {
  let name = null;
  try {
    name = (await engineModule("team/build.mjs")).defaultTeamName(projectRoot);
  } catch {
    /* sin equipo todavía */
  }
  if (!panel || !sameDir(panel.projectRoot, projectRoot)) return;
  if (openTeam.root === panel.projectRoot && openTeam.name === name) return;
  openTeam.root = panel.projectRoot;
  openTeam.name = name;
  mobile.projectChanged();
}

function watchBoard(projectRoot) {
  clearInterval(boardTimer);
  void refreshOpenTeam(projectRoot);
  const watch = createBoardWatch({ floor: require("node:os").hostname() });
  let busy = false;
  boardTimer = setInterval(async () => {
    const p = panel;
    if (busy || !p || !sameDir(p.projectRoot, projectRoot)) return;
    busy = true;
    void refreshOpenTeam(projectRoot);
    try {
      const res = await fetch(`${p.url}/api/shared-board`, { headers: { ...(p.token ? { [TOKEN_HEADER]: p.token } : {}), ...personHeaders() }, signal: AbortSignal.timeout(120_000) });
      if (!res.ok) return;
      for (const n of watch.tick(await res.json())) {
        fs.appendFileSync(logFile(), `[${new Date().toISOString()}] aviso: ${n.title} — ${n.body}\n`);
        mobile.notify({ ...n, kind: String(n.key).split(":")[1] ?? null, project: projectId(projectRoot), projectName: path.basename(projectRoot) });
        if (Notification.isSupported()) new Notification({ title: n.title, body: n.body, icon: noticeIcon() }).show();
      }
    } catch {
      /* sin panel o sin red: se intenta en la próxima vuelta */
    } finally {
      busy = false;
    }
  }, BOARD_EVERY_MS);
}

function stopPanel() {
  clearInterval(watchTimer);
  watchTimer = null;
  clearInterval(boardTimer);
  boardTimer = null;
  terminals.closeAll();
  if (panel) panel.stop();
  panel = null;
}

/**
 * Deja al día los equipos que trae opensoma (scrum) en un proyecto ya preparado: en otro proceso y sin esperarlo
 * (si no hay nada que cambiar, no escribe nada). Un proyecto sin preparar los recibe con `init`.
 */
function refreshCoreTeams(dir) {
  if (!fs.existsSync(path.join(dir, ".opensoma", "library"))) return;
  try {
    const child = spawn(process.execPath, [CLI, "core"], {
      cwd: dir,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NO_COLOR: "1" },
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", () => {});
  } catch {
    /* sin el motor a mano: se ponen al día antes de la próxima sesión */
  }
}

/** Prepara el proyecto con el ejecutor interno del motor (`init`). */
function initProject(dir) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, "init"], {
      cwd: dir,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", NO_COLOR: "1" },
      windowsHide: true,
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (err) => resolve({ ok: false, output: err.message }));
    child.on("close", (code) => resolve({ ok: code === 0, output: out.trim().split(/\r?\n/).slice(-12).join("\n") }));
  });
}

async function pickFolder(title) {
  const r = await dialog.showOpenDialog(win, { title, properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
}

function buildMenu() {
  const recent = listRecent(settingsFile());
  const template = [
    {
      label: tr("Proyecto"),
      submenu: [
        { label: tr("Inicio"), accelerator: "CmdOrCtrl+Shift+H", click: () => (stopPanel(), showHome()) },
        {
          label: tr("Abrir carpeta…"),
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            const dir = await pickFolder(tr("Abrir proyecto"));
            if (dir) openProject(dir);
          },
        },
        {
          label: tr("Recientes"),
          submenu: recent.length ? recent.map((r) => ({ label: `${r.name}  —  ${r.path}`, click: () => openProject(r.path) })) : [{ label: tr("(ninguno)"), enabled: false }],
        },
        { type: "separator" },
        { label: tr("Mostrar la carpeta del proyecto"), enabled: Boolean(panel), click: () => panel && shell.openPath(panel.projectRoot) },
        { label: tr("Registro del panel"), click: () => shell.openPath(logFile()) },
        { type: "separator" },
        { role: "quit", label: tr("Salir") },
      ],
    },
    { label: tr("Editar"), submenu: [{ role: "undo", label: tr("Deshacer") }, { role: "redo", label: tr("Rehacer") }, { type: "separator" }, { role: "cut", label: tr("Cortar") }, { role: "copy", label: tr("Copiar") }, { role: "paste", label: tr("Pegar") }, { role: "selectAll", label: tr("Seleccionar todo") }] },
    {
      label: tr("Ver"),
      submenu: [
        { role: "reload", label: tr("Recargar") },
        ...(panel && !panelBuild && hasNewBuild(PANEL_ROOT) ? [{ label: tr("Usar la versión nueva del panel"), click: () => panel && reloadWithNewBuild() }] : []),
        { role: "toggleDevTools", label: tr("Herramientas de desarrollo") },
        { type: "separator" },
        { role: "resetZoom", label: tr("Tamaño normal") },
        { role: "zoomIn", label: tr("Agrandar") },
        { role: "zoomOut", label: tr("Achicar") },
        { type: "separator" },
        { role: "togglefullscreen", label: tr("Pantalla completa") },
        { type: "separator" },
        {
          label: tr("Idioma"),
          submenu: [
            ["es", "Español"],
            ["en", "English"],
            ["sistema", tr("El de la PC")],
          ].map(([id, label]) => ({ label, type: "radio", checked: i18n.readLanguage() === id, click: () => chooseLanguage(id) })),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/**
 * Cambia el idioma desde opensoma (el inicio o el menú Ver): lo guarda donde lo lee el panel, rearma el menú y vuelve a
 * dibujar lo que se está viendo (el panel se arma en el servidor con el idioma nuevo; el inicio se vuelve a cargar).
 */
function chooseLanguage(idioma) {
  i18n.setLanguage(idioma);
  buildMenu();
  if (!win || win.isDestroyed()) return;
  if (panel) restartPanel();
  else showHome();
}

/**
 * Vuelve a levantar el panel del proyecto abierto y vuelve a la misma pantalla. Se usa al cambiar el idioma: el
 * servidor del panel arma algunos textos una sola vez al cargar cada módulo, así quedan todos en el idioma nuevo.
 * Los paneles de fondo (los del celular) también se apagan: se vuelven a levantar cuando se los pide.
 */
async function restartPanel() {
  const projectRoot = panel.projectRoot;
  let route = null;
  try {
    const u = new URL(win.webContents.getURL());
    route = u.pathname + u.search;
  } catch {}
  stopPanel();
  projectPanels.stopAll();
  await openProject(projectRoot, route);
}

// Lo que puede pedir la pantalla de inicio (preload.cjs)
ipcMain.handle("studio:recent", () => listRecent(settingsFile()));
// El idioma y su diccionario para las pantallas propias (inicio, cargando): el preload lo pide al cargar, sincrónico,
// así la pantalla se dibuja ya traducida
ipcMain.on("studio:i18n", (e) => {
  e.returnValue = { locale: i18n.locale(), preference: i18n.readLanguage(), messages: i18n.messages() };
});
// El selector de tema del inicio (claro, oscuro o el de la PC)
ipcMain.handle("studio:tema", (e, tema) => {
  if (tema === undefined || tema === null) return readTheme();
  if (!fromHome(e)) throw new Error("Solo desde el inicio de opensoma");
  return saveTheme(String(tema));
});
// El selector de idioma del inicio
ipcMain.handle("studio:idioma", (e, idioma) => {
  if (!fromHome(e)) throw new Error("Solo desde el inicio de opensoma");
  chooseLanguage(String(idioma));
});
// El panel guardó otro idioma (Configuración): se rearma el menú; el panel ya se volvió a dibujar solo
ipcMain.handle("studio:idioma-cambiado", () => {
  i18n.reload();
  buildMenu();
  // Sin esperar: el panel que avisó se cierra y se vuelve a abrir en el idioma nuevo
  if (panel) restartPanel();
});
// Herramientas (agentes) que soporta opensoma: todo el catálogo del motor (src/tools/catalog.mjs), no solo las
// instaladas. Las que no tienen logo en ui/tools/ se dibujan con sus letras y el color de la marca.
const TOOL_LOGOS = {
  "claude-code": "claude-code.svg",
  codex: "codex.svg",
  cursor: "cursor.svg",
  opencode: "opencode.svg",
  kiro: "kiro.svg",
  copilot: "copilot.svg",
  ollama: "ollama.png",
};
// Las demás del catálogo: su logo si está en ui/tools/<id>.svg (ver el README de esa carpeta)
const toolLogo = (id) => TOOL_LOGOS[id] ?? (fs.existsSync(path.join(__dirname, "ui", "tools", `${id}.svg`)) ? `${id}.svg` : null);
// Dictado por voz en los chats del panel: el de Windows (Win+H) escribe en la caja con el foco
ipcMain.handle("studio:dictado", () => startDictation());
ipcMain.handle("studio:herramientas", async () => {
  const { CATALOG } = await import(require("node:url").pathToFileURL(path.join(OPENSOMA_ROOT, "src", "tools", "catalog.mjs")).href);
  return CATALOG.map((t) => ({
    id: t.id,
    nombre: t.name,
    de: t.vendor,
    logo: toolLogo(t.id),
    color: t.color,
    letras: t.mark,
    tipo: t.status,
    instalar: t.install,
    docs: t.docs,
    login: t.login,
    nota: t.note ?? null,
  }));
});
// Agente por defecto (pantalla de inicio): qué herramientas están listas, cuál eligió la persona y sus modelos
const engineModule = (rel) => import(require("node:url").pathToFileURL(path.join(OPENSOMA_ROOT, "src", ...rel.split("/"))).href);
// Lo que lanza programas (estado de las herramientas, modelos) corre en otro proceso: la ventana no se congela
// Revisar cada herramienta tarda ~20 s: se recuerda (también en disco) y se renueva por detrás cada 5 minutos, así el
// inicio la muestra al instante. La herramienta y el modelo por defecto se leen siempre al momento (los elige la persona).
// `fresh`: la persona pudo haber iniciado sesión o cambiado de cuenta en una herramienta (eso pasa por fuera de
// opensoma): se revisa de nuevo y se espera el resultado, sin lo recordado.
ipcMain.handle("studio:agentes-estado", async (_e, opts) => {
  const fresh = opts?.fresh === true;
  const base = await cachedQuery("agentes-estado", () => queryAgents(OPENSOMA_ROOT, fresh ? ["estado", "fresco"] : ["estado"]), { maxAgeMs: 5 * 60_000, fresh });
  try {
    const { readPreferences } = await engineModule("lib/preferences.mjs");
    return { ...base, ...readPreferences() };
  } catch {
    return base;
  }
});
ipcMain.handle("studio:agente-defecto", async (_e, { tool, model }) => {
  const { setDefaultAgent } = await engineModule("lib/preferences.mjs");
  return setDefaultAgent(tool ?? null, model ?? null);
});
ipcMain.handle("studio:modelos", (_e, tool) => queryAgents(OPENSOMA_ROOT, ["modelos", String(tool)]));
// Consumo, sesiones y tareas de los proyectos recientes (las rutas salen de la lista de opensoma, no de la pantalla)
// Uso de los planes (con a qué hora se termina al ritmo actual) para el inicio: en el proceso aparte
ipcMain.handle("studio:planes", () => queryAgents(OPENSOMA_ROOT, ["planes"]));
ipcMain.handle("studio:proyectos-resumen", () => queryAgents(OPENSOMA_ROOT, ["proyectos", JSON.stringify(recentProjects().map((r) => r.path))]));
// Los repositorios de opensoma de esta PC (el inicio: conectar uno antes de abrir un proyecto). Solo estas acciones,
// y una dirección con la clave escrita no llega ni a la línea de comandos del proceso aparte
const REPO_ACTIONS = new Set(["lista", "conectar", "quitar", "proyectos", "sesion-estado", "sesion-iniciar", "sesion-esperar", "sesion-cancelar", "sesion-cerrar", "app", "invitacion", "invitacion-abrir"]);
ipcMain.handle("studio:repositorios", async (_e, { accion, datos } = {}) => {
  if (!REPO_ACTIONS.has(accion)) throw new Error("Acción desconocida");
  const url = typeof datos?.url === "string" ? datos.url.trim().slice(0, 2000) : null;
  if (url && /^[a-z][a-z0-9+.-]*:\/\/[^/@\s]*:[^/@\s]+@/i.test(url)) throw new Error(tr("La dirección trae una clave escrita: sacala. La clave se carga aparte, en su casilla."));
  const limpio = { url, nombre: typeof datos?.nombre === "string" ? datos.nombre.trim().slice(0, 80) : null, id: typeof datos?.id === "string" ? datos.id.slice(0, 12) : null };
  // Iniciar sesión con el navegador: el registro propio de un servidor (tipo e identificador público, no es una clave)
  if (accion === "app") Object.assign(limpio, { tipo: typeof datos?.tipo === "string" ? datos.tipo.slice(0, 20) : null, cliente: typeof datos?.cliente === "string" ? datos.cliente.trim().slice(0, 200) : null });
  // La invitación de otra PC: un código sin claves (dirección, nombre y el registro del servidor)
  if (accion === "invitacion-abrir") Object.assign(limpio, { codigo: typeof datos?.codigo === "string" ? datos.codigo.trim().slice(0, 6000) : null });
  if (accion === "sesion-iniciar") {
    const r = await queryAgents(OPENSOMA_ROOT, ["repositorios", JSON.stringify({ accion, datos: limpio })], { timeoutMs: 60_000 });
    // La página donde la persona confirma: el motor ya comprobó que es del mismo servidor que el repositorio
    if (typeof r?.verificationUri === "string" && /^https?:\/\//i.test(r.verificationUri)) shell.openExternal(r.verificationUri);
    return r;
  }
  // Esperar a que confirme en el navegador dura lo que dura el código (unos minutos)
  if (accion === "sesion-esperar") return queryAgents(OPENSOMA_ROOT, ["repositorios", JSON.stringify({ accion, datos: limpio })], { timeoutMs: 20 * 60_000 });
  // La cuenta para entrar (usuario y clave de acceso), solo al conectar. La clave no va en la línea de comandos del
  // proceso aparte: le llega por su entrada. Tampoco se registra ni vuelve a la pantalla
  const usuario = accion === "conectar" && typeof datos?.usuario === "string" ? datos.usuario.trim().slice(0, 200) : "";
  const clave = accion === "conectar" && typeof datos?.clave === "string" ? datos.clave.trim().slice(0, 4000) : "";
  // Probar un repositorio hace varios viajes a la red
  if (usuario || clave) return queryAgents(OPENSOMA_ROOT, ["repositorios", "-"], { timeoutMs: 5 * 60_000, input: JSON.stringify({ accion, datos: { ...limpio, usuario, clave } }) });
  return queryAgents(OPENSOMA_ROOT, ["repositorios", JSON.stringify({ accion, datos: limpio })], { timeoutMs: 5 * 60_000 });
});
// Versión nueva del panel: el panel pregunta si hay una lista y puede pedir usarla
ipcMain.handle("studio:panel-hay-nuevo", () => Boolean(panel && !panelBuild && hasNewBuild(PANEL_ROOT)));
ipcMain.handle("studio:panel-usar-nuevo", () => {
  if (!panel || panelBuild || !hasNewBuild(PANEL_ROOT)) return false;
  setTimeout(() => reloadWithNewBuild(), 50);
  return true;
});
ipcMain.handle("studio:pick", (_e, title) => pickFolder(title ?? "Elegir carpeta"));
ipcMain.handle("studio:info", (_e, dir) => projectInfo(dir));
ipcMain.handle("studio:init", (_e, dir) => initProject(dir));
ipcMain.handle("studio:open", (_e, dir, route) => openProject(dir, route));
ipcMain.handle("studio:forget", (_e, dir) => (forgetRecent(settingsFile(), dir), buildMenu(), listRecent(settingsFile())));
ipcMain.handle("studio:version", () => app.getVersion());

// Terminales de los pasos que una persona tomó (solo del proyecto abierto y desde el panel)
const fromPanel = (e) => Boolean(panel && sameOrigin(e.senderFrame?.url ?? "", panel.url));
ipcMain.handle("studio:term-open", (e, { runId, step, cols, rows }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  return terminals.open({ projectRoot: panel.projectRoot, runId, step, cols, rows }, (event, payload) => {
    if (!e.sender.isDestroyed()) e.sender.send(`studio:term-${event}`, payload);
  });
});
// Consola nativa de una herramienta (para iniciar sesión o hablarle como un rol): el comando lo arma el motor
let toolConsole = null;
ipcMain.handle("studio:console-open", async (e, { tool, role, cols, rows, session, login }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  // Cada sesión tiene su id (se pueden abrir varias de la misma herramienta)
  if (!/^[\w:.-]{1,120}$/.test(String(session ?? ""))) throw new Error("Sesión inválida");
  toolConsole ??= await import(require("node:url").pathToFileURL(path.join(OPENSOMA_ROOT, "src", "run", "tool-console.mjs")).href);
  // login: la herramienta inicia sesión en una integración que no acepta el login de opensoma (ej. Figma). El
  // servidor lo busca el motor en los equipos del proyecto; de la página solo llega el nombre.
  if (login !== undefined && login !== null && !/^[a-z][a-z0-9_-]{0,63}$/.test(String(login))) throw new Error("Integración inválida");
  const c = login ? await toolConsole.loginConsoleCommand(panel.projectRoot, tool, login) : toolConsole.consoleCommand(panel.projectRoot, tool, role ?? null);
  const res = await terminals.openCommand({ id: `console:${session}`, exe: c.exe, args: c.args, cwd: c.cwd, cols, rows }, (event, payload) => {
    if (!e.sender.isDestroyed()) e.sender.send(`studio:term-${event}`, payload);
  });
  return { ...res, title: c.title, hint: c.hint, asRole: c.asRole };
});
// Terminal del sistema en la carpeta del proyecto (para levantar la aplicación, correr los tests…). La carpeta y el
// programa los decide opensoma, nunca la página.
ipcMain.handle("studio:shell-open", async (e, { session, cols, rows }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  if (!/^[\w:.-]{1,120}$/.test(String(session ?? ""))) throw new Error("Sesión inválida");
  const win32 = process.platform === "win32";
  const exe = win32 ? "powershell.exe" : process.env.SHELL || "/bin/bash";
  const args = win32 ? ["-NoLogo"] : ["-l"];
  const res = await terminals.openCommand({ id: `shell:${session}`, exe, args, cwd: panel.projectRoot, cols, rows }, (event, payload) => {
    if (!e.sender.isDestroyed()) e.sender.send(`studio:term-${event}`, payload);
  });
  return { ...res, title: win32 ? "PowerShell" : path.basename(exe), cwd: panel.projectRoot };
});
// El inicio de opensoma (sin proyecto abierto): puede vincular un celular, así no hace falta abrir un proyecto antes
const HOME_FILE = path.join(__dirname, "ui", "home.html");
const sameFile = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
const fromHome = (e) => {
  try {
    const u = new URL(e.senderFrame?.url ?? "");
    return u.protocol === "file:" && sameFile(path.normalize(require("node:url").fileURLToPath(u)), path.normalize(HOME_FILE));
  } catch {
    return false;
  }
};
// La ventanita de la Oficina en el inicio: la sesión que está trabajando en un proyecto que no está abierto. Se usa
// el panel en segundo plano de ese proyecto (el mismo que atiende al celular) y su pantalla mínima (`/mini`). Solo
// desde el inicio, solo para un proyecto de la lista de recientes y con un id de sesión bien formado.
ipcMain.handle("studio:oficina-mini", async (e, { dir, runId } = {}) => {
  if (!fromHome(e)) throw new Error("Solo desde el inicio de opensoma");
  if (typeof runId !== "string" || !/^[\w-]{4,64}$/.test(runId) || typeof dir !== "string") return null;
  const r = recentProjects().find((x) => sameDir(x.path, dir));
  if (!r) return null;
  try {
    // Hay una versión nueva del panel ya armada y ningún proyecto abierto: se pone en uso ahora (desde el inicio no
    // había otro momento: solo se cambiaba al abrir un proyecto)
    if (!panel && !panelBuild && hasNewBuild(PANEL_ROOT)) {
      projectPanels.stopAll();
      useNewBuild(PANEL_ROOT);
      buildMenu();
    }
    const p = await projectPanels.panelFor(projectId(r.path));
    if (!p) return null;
    const url = `${p.url}/mini?run=${encodeURIComponent(runId)}`;
    // El panel armado puede ser anterior a esta pantalla (opensoma se actualizó y todavía no se rearmó): en vez de
    // enmarcar un «404», no se muestra nada y se arma la versión nueva en segundo plano; el inicio vuelve a pedir
    const res = await fetch(url, { method: "GET", redirect: "manual", headers: p.token ? { [TOKEN_HEADER]: p.token } : {} }).catch(() => null);
    if (res?.status === 200) return url;
    updatePanelInBackground();
    return null;
  } catch {
    return null; // el panel no arrancó: el inicio queda sin la ventanita
  }
});
// Celular: estado de la conexión con el puente, configurarlo, vincular y desvincular celulares (desde el panel; el
// estado y el código QR, también desde el inicio)
ipcMain.handle("studio:movil-estado", (e) => {
  if (!fromPanel(e) && !fromHome(e)) throw new Error("Solo desde el panel del proyecto o el inicio de opensoma");
  return mobile.status();
});
// Código de vinculación con su QR ya dibujado (el inicio no tiene librerías: usa la del panel, que viaja con opensoma)
let qrLib = null;
ipcMain.handle("studio:movil-qr", async (e) => {
  if (!fromPanel(e) && !fromHome(e)) throw new Error("Solo desde el panel del proyecto o el inicio de opensoma");
  const c = await mobile.pairingCode();
  qrLib ??= require(path.join(PANEL_ROOT, "node_modules", "qrcode"));
  const qr = await qrLib.toDataURL(JSON.stringify({ v: 1, u: c.puente, p: c.pcId, c: c.codigo }), { margin: 2, width: 560, errorCorrectionLevel: "M" });
  return { ...c, qr };
});
ipcMain.handle("studio:movil-configurar", (e, { url }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  const clean = String(url ?? "").trim().replace(/\/+$/, "");
  if (clean && !/^https:\/\/[\w.-]+(:\d+)?$/.test(clean) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(clean)) {
    throw new Error("La dirección del puente tiene que ser https://… (la que te dio Cloudflare al publicarlo)");
  }
  // Vacío = vuelve al puente de opensoma
  saveMobileConfig({ ...readMobileFile(), url: clean || null });
  mobile.stop();
  if (mobileConfig().url) mobile.start();
  return mobile.status();
});
// Cuenta de opensoma: entrar con email y código (el celular entra con la misma cuenta y ve esta PC)
ipcMain.handle("studio:movil-cuenta-codigo", async (e, { email }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  return mobile.requestCode(String(email ?? ""));
});
ipcMain.handle("studio:movil-cuenta-entrar", async (e, { email, codigo }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  const r = await mobile.signIn(String(email ?? ""), String(codigo ?? ""));
  saveMobileConfig({ ...readMobileFile(), sesion: seal(r.sesion) });
  return mobile.status();
});
ipcMain.handle("studio:movil-cuenta-salir", async (e) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  await mobile.signOut(mobileConfig().sesion);
  // Sin cuenta, tampoco se miran las otras PCs: se olvidan sus tokens
  const { sesion, visores, ...rest } = readMobileFile();
  saveMobileConfig(rest);
  return mobile.status();
});
// Otras PCs de la cuenta (los «pisos» de la Oficina): solo mirar. Los tokens de visor, cifrados en movil.json
const floorToken = (pc) => {
  const v = readMobileFile().visores?.[pc];
  try {
    return v ? unseal(v) : null;
  } catch {
    return null; // no se puede leer: se pide uno nuevo
  }
};
const saveFloorToken = (pc, token) => {
  const f = readMobileFile();
  const visores = { ...(f.visores ?? {}) };
  if (token) visores[pc] = seal(token);
  else delete visores[pc];
  saveMobileConfig({ ...f, visores });
};
ipcMain.handle("studio:pisos", async (e) => {
  if (!fromPanel(e) && !fromHome(e)) throw new Error("Solo desde el panel del proyecto o el inicio de opensoma");
  const sesion = mobileConfig().sesion;
  if (!sesion) return { cuenta: null, pisos: [] };
  try {
    return { cuenta: mobile.status().cuenta, pisos: await mobile.floors(sesion) };
  } catch (err) {
    return { cuenta: mobile.status().cuenta, pisos: [], error: err instanceof Error ? err.message : String(err) };
  }
});
ipcMain.handle("studio:piso-pedido", async (e, { pc, ruta }) => {
  if (!fromPanel(e) && !fromHome(e)) throw new Error("Solo desde el panel del proyecto o el inicio de opensoma");
  try {
    return await mobile.floorRequest({ sesion: mobileConfig().sesion, pc: String(pc ?? ""), ruta: String(ruta ?? ""), getToken: floorToken, saveToken: saveFloorToken });
  } catch (err) {
    return { status: 502, body: { error: err instanceof Error ? err.message : String(err) } };
  }
});
// Pedirle a otra PC que haga algo sobre una de sus sesiones (aprobar, pedir cambios, detener…): solo lo de la lista
// cerrada de otra PC; si el permiso alcanza lo decide ella
ipcMain.handle("studio:piso-operar", async (e, { pc, ruta, cuerpo }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  try {
    return await mobile.floorRequest({ sesion: mobileConfig().sesion, pc: String(pc ?? ""), ruta: String(ruta ?? ""), metodo: "POST", cuerpo: cuerpo && typeof cuerpo === "object" ? cuerpo : {}, getToken: floorToken, saveToken: saveFloorToken });
  } catch (err) {
    return { status: 502, body: { error: err instanceof Error ? err.message : String(err) } };
  }
});
// Meet: hablarle a otra PC por la línea directa (la conexión en vivo con el puente, cifrada de punta a punta)
ipcMain.handle("studio:meet-enviar", async (e, { pc, mensaje }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  // A un celular vinculado: se le deja dicho y lo recoge en su próxima consulta
  const phone = /^celular:([A-Za-z0-9_-]{4,80})$/.exec(String(pc ?? ""))?.[1];
  if (phone) {
    const why = mobile.meetToPhone(phone, mensaje);
    return why ? { status: 409, body: { error: why } } : { status: 200, body: { ok: true } };
  }
  try {
    return await mobile.floorRequest({ sesion: mobileConfig().sesion, pc: String(pc ?? ""), ruta: "/api/meet", metodo: "POST", cuerpo: mensaje && typeof mensaje === "object" ? mensaje : null, getToken: floorToken, saveToken: saveFloorToken });
  } catch (err) {
    return { status: 502, body: { error: err instanceof Error ? err.message : String(err) } };
  }
});
// Avisarles a las otras PCs que cambió algo (sin contenido: el tema)
ipcMain.on("studio:piso-avisar", (e, { tema }) => {
  if (fromPanel(e)) mobile.announce(String(tema ?? ""));
});
// La organización de la cuenta: verla, crearla, y sumar, cambiar o quitar miembros (lo controla el puente)
ipcMain.handle("studio:organizacion", async (e) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  return { cuenta: mobile.status().cuenta, organizacion: await mobile.organization() };
});
ipcMain.handle("studio:organizacion-cambiar", async (e, { accion, datos }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  const d = datos && typeof datos === "object" ? datos : {};
  // Solo los campos que cada acción usa
  const body = accion === "crear" ? { nombre: String(d.nombre ?? "") } : accion === "miembro" ? { email: String(d.email ?? ""), permiso: String(d.permiso ?? ""), oficina: String(d.oficina ?? "") } : { email: String(d.email ?? "") };
  return { organizacion: await mobile.organizationChange(String(accion ?? ""), body) };
});
// Carpeta de proyectos nuevos desde el celular
ipcMain.handle("studio:movil-carpeta", (e) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  return projectsRoot();
});
ipcMain.handle("studio:movil-carpeta-elegir", async (e) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  const dir = await pickFolder("Carpeta donde se crean los proyectos nuevos desde el celular");
  if (dir) saveProjectsRoot(dir);
  return projectsRoot();
});
ipcMain.handle("studio:movil-codigo", async (e) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  return mobile.pairingCode();
});
ipcMain.handle("studio:movil-desvincular", (e, { id }) => {
  if (!fromPanel(e)) throw new Error("Solo desde el panel del proyecto");
  mobile.unlink(id);
  return true;
});
mobile.onChange((s) => {
  if (win && !win.isDestroyed()) win.webContents.send("studio:movil-cambio", s);
});

ipcMain.on("studio:term-input", (e, { id, data }) => fromPanel(e) && terminals.input(id, data));
ipcMain.on("studio:term-resize", (e, { id, cols, rows }) => fromPanel(e) && terminals.resize(id, cols, rows));
ipcMain.on("studio:term-close", (e, { id }) => fromPanel(e) && terminals.close(id));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  // Windows: sin esto los avisos de escritorio no salen con el nombre de la app
  app.setAppUserModelId(APP_ID);
  // …y abierta desde el código no hay acceso directo que le diga a Windows cómo se llama: los avisos decían
  // «Electron», con el ícono que le había quedado guardado. Se anota para esta cuenta (`lib/app-identity.cjs`)
  if (!app.isPackaged) registerIdentity(APP_ID, "opensoma", path.join(__dirname, "resources", "icon.png"));
  app.whenReady().then(() => {
    // macOS y Linux: abierta desde el menú, la app no trae el PATH de la terminal (nvm, ~/.local/bin…). Se suma acá,
    // sin frenar la ventana, y lo heredan el panel, las sesiones y las consultas de herramientas.
    loadShellPath().then(() => forgetQuery("agentes-estado"));
    // Con «El de la PC» en Configuración, el idioma de opensoma es el del sistema
    i18n.setSystemLocale(app.getLocale());
    applyTheme();
    buildMenu();
    createWindow();
    // Conexión con el puente del celular (si la persona ya cargó su dirección)
    try {
      if (mobileConfig().url) mobile.start();
    } catch {
      /* sin cifrado disponible todavía: se reintenta al configurar */
    }
    watchPhoneRuns();
    // `opensoma <carpeta>` (o "Abrir con…") abre ese proyecto directo
    const arg = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => !a.startsWith("-") && fs.existsSync(a) && fs.statSync(a).isDirectory());
    if (arg && projectInfo(arg).initialized) win.webContents.once("did-finish-load", () => openProject(arg));
  });
  // Las sesiones siguen trabajando aunque se cierre opensoma, y mientras tanto la carpeta del proyecto queda en uso:
  // se avisa cuáles son y se ofrece detenerlas (`lib/live-runs.cjs`). Se pregunta una sola vez por cierre.
  let quitAsked = false;
  app.on("before-quit", (e) => {
    if (!quitAsked) {
      const live = liveRuns(recentProjects().map((r) => r.path));
      if (live.length) {
        const open = win && !win.isDestroyed();
        const list = byProject(live)
          .map((p) => `• ${p.name}: ${tr("{n, plural, one {# sesión} other {# sesiones}}", { n: p.n })}`)
          .join("\n");
        const buttons = [tr("Dejarlas trabajando"), tr("Detenerlas y salir"), ...(open ? [tr("Cancelar")] : [])];
        const options = {
          type: "question",
          buttons,
          defaultId: 0,
          cancelId: open ? 2 : 0,
          noLink: true,
          message: tr("Hay sesiones trabajando en segundo plano"),
          detail: `${list}\n\n${tr("Si las dejás, siguen aunque cierres opensoma (también las que esperan una respuesta tuya), y la carpeta del proyecto queda en uso: no se puede borrar ni mover hasta que terminen o las detengas. Las que detengas se pueden retomar después.")}`,
        };
        const choice = open ? dialog.showMessageBoxSync(win, options) : dialog.showMessageBoxSync(options);
        if (open && choice === 2) return e.preventDefault();
        if (choice === 1) stopRuns(live);
      }
      quitAsked = true;
    }
    mobile.stop();
    projectPanels.stopAll();
    stopPanel();
  });
  app.on("window-all-closed", () => {
    stopPanel();
    app.quit();
  });
}
