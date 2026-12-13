/**
 * **Los repositorios de opensoma** de esta PC: los repositorios de git donde va lo que opensoma comparte entre las
 * PCs (el backlog, los sprints, las decisiones, la memoria), aparte de donde está el trabajo
 * (planificacion/01-donde-se-guarda-el-trabajo.md, docs/es/arquitectura/22-repositorios-de-opensoma.md).
 *
 * - **Conectar** uno (`addRepo`) lo **prueba** antes (`probeRepo`): que se llega, que es **privado**, que se puede
 *   escribir y que rechaza una subida cuando otra llegó antes (lo que evita que dos PCs se pisen). Uno público no se
 *   conecta: lo de opensoma es interno de la organización.
 * - La lista queda en `~/.opensoma/repositorios.json` (sin claves: solo la dirección). De cada uno hay una copia
 *   local sin archivos de trabajo en `~/.opensoma/repositorios/<id>.git`, donde se arman los commits.
 * - Cada **proyecto** queda anotado en el repositorio (`opensoma/proyectos`), con una identidad que es la misma en
 *   todas las PCs. `linkProject` conecta la carpeta de esta PC con ese proyecto (`repos/link.mjs`).
 * - Cada tanto se vuelve a mirar que siga privado (`assertPrivate`): si alguien lo hizo público, no se sube nada más.
 *
 * Se entra con la cuenta de git que ya tiene la PC. Corre `git` contra la red: llamarlo desde un proceso aparte.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { NO_CREDENTIALS, OfflineError, hostOf, refStore } from "../board/ref-store.mjs";
import { normalizeRemote, workRepo } from "../lib/shared-project.mjs";
import { gitRemote as g, NETWORK_MS } from "../run/relay.mjs";
import { accountsInfo, checkAccount, removeAccount, saveAccount, withAccount } from "./credentials.mjs";
import { MOVED_COPY, MOVED_FILE, MOVED_REF, PROJECT_ID, REPO_ID, linkIsOff, parseMoved, projectLink, removeLink, turnLinkOff, writeLink } from "./link.mjs";

// En los tests (node --test) nunca se toca la carpeta real de la persona
const home = () => process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? join(tmpdir(), `opensoma-test-${process.pid}`) : join(homedir(), ".opensoma"));
const registryFile = () => join(home(), "repositorios.json");
const mirrorDir = (id) => join(home(), "repositorios", `${id}.git`);

/** La rama con la lista de proyectos del repositorio, y su última copia. */
const PROJECTS_REF = "refs/heads/opensoma/proyectos";
const PROJECTS_COPY = "refs/opensoma/remoto/proyectos";
const PROJECTS_FILE = "proyectos.json";
/** Cada cuánto se vuelve a mirar que el repositorio siga privado. */
export const PRIVACY_CHECK_MS = 6 * 60 * 60_000;
const MAX_PROJECTS = 500;
/** Lo que el proyecto ya compartía por su propio remoto, y cómo se llama en un repositorio de opensoma. */
const OWN_REFS = [
  ["refs/opensoma/tablero", "tablero"],
  ["refs/opensoma/memoria", "memoria"],
];

const text = (v, max) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
};

// ─── La lista de esta PC ────────────────────────────────────────────────────────────────────────────────────────

function readRegistry() {
  try {
    const d = JSON.parse(readFileSync(registryFile(), "utf8"));
    return (Array.isArray(d?.repos) ? d.repos : []).filter((r) => REPO_ID.test(String(r?.id)) && typeof r.url === "string" && r.url);
  } catch {
    return [];
  }
}
function writeRegistry(repos) {
  mkdirSync(home(), { recursive: true });
  const file = registryFile();
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ repos }, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
function update(id, change) {
  const repos = readRegistry();
  const i = repos.findIndex((r) => r.id === id);
  if (i < 0) return null;
  repos[i] = { ...repos[i], ...change };
  writeRegistry(repos);
  return repos[i];
}

/**
 * Borra una carpeta temporal **sin tirar**. En Windows, git a veces deja un proceso suyo unos segundos más (el
 * administrador de credenciales, su mantenimiento) y la carpeta todavía no se deja borrar: que quede basura en la
 * carpeta temporal no puede hacer fallar una conexión que salió bien.
 */
function discard(dir) {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    /* queda en la carpeta temporal: la limpia el sistema */
  }
}

/** Una carpeta de esta PC o de la red (no un servidor): `C:\…`, `/…`, `\\servidor\…`, `file://…`. */
const isLocal = (url) => /^file:\/\//i.test(url) || !normalizeRemote(url);

/** Lo que identifica al repositorio: servidor y ruta, sin protocolo ni usuario (o la carpeta, si es local). */
function whereOf(url) {
  return normalizeRemote(url) ?? resolve(url.replace(/^file:\/\//i, "")).replace(/\\/g, "/").toLowerCase();
}
const idOf = (url) => createHash("sha256").update(`opensoma-repositorio:${whereOf(url)}`).digest("hex").slice(0, 12);
/** El id que tiene (o va a tener) en esta PC el repositorio de esa dirección: con él se guarda su cuenta. */
export const repoIdOf = (url) => idOf(cleanUrl(url));

/** Una dirección que trae una clave (`https://usuario:clave@…`): no se guarda, las claves no van en archivos. */
const carriesSecret = (url) => /^[a-z][a-z0-9+.-]*:\/\/[^/@\s]*:[^/@\s]+@/i.test(url);

function cleanUrl(raw) {
  const url = String(raw ?? "").trim();
  if (!url || /[\r\n\0]/.test(url) || url.startsWith("-")) throw new Error("Falta la dirección del repositorio");
  if (carriesSecret(url)) throw new Error("La dirección trae una clave escrita: sacala (queda solo https://servidor/ruta). La clave se carga aparte, en su casilla, o se entra con la cuenta de git de esta PC");
  return url;
}

/**
 * Los repositorios de opensoma conectados en esta PC.
 * @returns {{ id: string, name: string, url: string, where: string, visibility: "private"|"public"|"local", addedAt: string, checkedAt: string|null, account: string|null }[]}
 *   `account`: el usuario con el que entra, si la persona cargó una cuenta o inició sesión en opensoma (null: la
 *   cuenta de git de la PC) · `signIn`: con qué inició sesión («github», «gitlab»; null: usuario y clave) ·
 *   `signInAgain`: la sesión venció o la revocaron
 */
export function listRepos() {
  const accounts = accountsInfo();
  return readRegistry().map((r) => ({ id: r.id, name: r.name ?? r.where ?? r.id, url: r.url, where: r.where ?? whereOf(r.url), visibility: r.visibility ?? "private", addedAt: r.addedAt ?? null, checkedAt: r.checkedAt ?? null, account: accounts[r.id]?.user ?? null, signIn: accounts[r.id]?.provider ?? null, signInAgain: Boolean(accounts[r.id]?.invalid) }));
}

function repoOf(id) {
  const repo = REPO_ID.test(String(id)) ? readRegistry().find((r) => r.id === id) : null;
  if (!repo) throw new Error("Ese repositorio de opensoma no está conectado en esta PC: conectalo desde el inicio de opensoma");
  return repo;
}

/** La dirección de un repositorio de opensoma de esta PC (tira si no está conectado). */
export function repoUrl(id) {
  return repoOf(id).url;
}

/**
 * La copia local del repositorio (sin archivos de trabajo), donde se arman los commits. La crea si no está.
 * @returns {string}  la carpeta
 */
export function mirrorOf(id) {
  const repo = repoOf(id);
  const dir = mirrorDir(repo.id);
  if (!existsSync(join(dir, "HEAD"))) {
    mkdirSync(dir, { recursive: true });
    g(dir, ["init", "-q", "--bare"]);
  }
  const current = g(dir, ["remote", "get-url", "origin"], { allowFail: true });
  if (!current.ok) g(dir, ["remote", "add", "origin", repo.url]);
  else if (current.out !== repo.url) g(dir, ["remote", "set-url", "origin", repo.url]);
  return dir;
}

// ─── ¿Es privado? ───────────────────────────────────────────────────────────────────────────────────────────────

const NETWORK_DOWN = /could not resolve host|timed out|failed to connect|connection refused|network is unreachable|couldn't connect|connection reset|SSL|certificate/i;

/**
 * Intenta leer el repositorio **sin ninguna cuenta**: sin la configuración de git de la persona ni del sistema (ahí
 * están las cuentas guardadas) y sin nada que pueda contestar una clave. Si igual se puede leer, es público.
 * Por ssh siempre hace falta una llave, así que se prueba la misma dirección por https, que es por donde lee cualquiera.
 * @returns {{ ok: boolean, err: string }}
 */
function anonymousRead(url) {
  const where = normalizeRemote(url);
  const scheme = /^http:\/\//i.test(url) ? "http" : "https";
  const tmp = mkdtempSync(join(tmpdir(), "opensoma-anonimo-"));
  try {
    const empty = join(tmp, "gitconfig");
    writeFileSync(empty, "");
    const env = { ...process.env, GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
    for (const k of ["GIT_ASKPASS", "SSH_ASKPASS", "GIT_SSH", "GIT_SSH_COMMAND"]) delete env[k];
    const r = spawnSync("git", ["-c", "credential.helper=", "ls-remote", `${scheme}://${where}`], { cwd: tmp, encoding: "utf8", windowsHide: true, timeout: 30_000, env });
    return { ok: r.status === 0, err: String(r.stderr ?? r.error?.message ?? "").trim() };
  } finally {
    discard(tmp);
  }
}

/**
 * ¿Quién puede leer el repositorio?
 * @returns {"private"|"public"|"local"|"unknown"}  `local`: una carpeta (la protege quien da acceso a esa carpeta) ·
 *   `unknown`: no se pudo saber ahora (sin red)
 */
export function visibility(url, { anonymous = anonymousRead } = {}) {
  if (isLocal(url)) return "local";
  const r = anonymous(url);
  if (r.ok) return "public";
  return NETWORK_DOWN.test(r.err) && !NO_CREDENTIALS.test(r.err) ? "unknown" : "private";
}

/**
 * Antes de subir algo: el repositorio tiene que seguir privado. Se vuelve a mirar cada `PRIVACY_CHECK_MS`.
 * Si quedó público tira `OfflineError`: lo que se quería subir queda en la cola de la PC, como sin conexión, y las
 * sesiones siguen.
 */
export function assertPrivate(id, { now = Date.now(), anonymous } = {}) {
  let repo = repoOf(id);
  const checked = Date.parse(repo.checkedAt ?? "");
  if (!Number.isFinite(checked) || now - checked > PRIVACY_CHECK_MS) {
    const v = visibility(repo.url, { anonymous });
    // Sin red no se sabe: vale lo último que se vio, y se vuelve a mirar la próxima vez
    if (v !== "unknown") repo = update(id, { visibility: v, checkedAt: new Date(now).toISOString() }) ?? repo;
  }
  if (repo.visibility === "public") {
    throw new OfflineError(`El repositorio de opensoma «${repo.name ?? repo.where}» quedó público: cualquiera podría leer el backlog y las decisiones. opensoma no sube nada más ahí. Volvelo privado en ${hostOf(repo.url)} (o conectá otro): lo que quedó sin subir se sube solo.`);
  }
}

// ─── La prueba de conexión ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Prueba un repositorio antes de usarlo para lo de opensoma, con datos de prueba que después borra.
 * @returns {{ ok: boolean, visibility: string, steps: { id: "llega"|"privado"|"escribe"|"arbitra"|"borra", ok: boolean, detail: string|null }[] }}
 *   Los pasos, en orden; si uno falla, los siguientes no se hacen.
 */
export function probeRepo(rawUrl, { anonymous, account = null } = {}) {
  // Con una cuenta todavía sin guardar: toda la prueba entra con ella
  return withAccount(account, () => probeSteps(rawUrl, { anonymous, account }));
}

function probeSteps(rawUrl, { anonymous, account }) {
  const url = cleanUrl(rawUrl);
  const steps = [];
  const step = (id, ok, detail = null) => (steps.push({ id, ok, detail: ok ? null : text(detail, 600) }), ok);
  const done = (v = "unknown") => ({ ok: steps.every((s) => s.ok) && steps.length === 5, visibility: v, steps });
  const tmp = mkdtempSync(join(tmpdir(), "opensoma-prueba-"));
  try {
    g(tmp, ["init", "-q", "--bare"]);
    const reach = g(tmp, ["ls-remote", url], { allowFail: true, timeoutMs: NETWORK_MS });
    let branch = `${reach.out.trim() ? "refs/heads" : "refs"}/opensoma/prueba-${randomBytes(4).toString("hex")}`;
    if (!step("llega", reach.ok, NO_CREDENTIALS.test(reach.err) ? (account ? `${hostOf(url)} no aceptó ese usuario y esa clave de acceso. La contraseña con la que entrás a la página muchas veces no sirve para git: usá «Iniciar sesión» de arriba, o creá una clave de acceso (token) en el servidor y pegala acá. Lo que contestó el servidor: ${reach.err.replace(/\s+/g, " ").trim()}` : `esta PC no tiene una cuenta que pueda entrar a ${hostOf(url)}: iniciá sesión arriba, o cargá un usuario y una clave de acceso`) : reach.err || reach.out)) return done();
    const v = visibility(url, { anonymous });
    if (!step("privado", v !== "public", "cualquiera puede leerlo sin cuenta")) return done(v);
    const commit = (content, parent) => {
      const blob = g(tmp, ["hash-object", "-w", "--stdin"], { input: content }).out;
      const tree = g(tmp, ["mktree"], { input: `100644 blob ${blob}\tprueba.txt\n` }).out;
      return g(tmp, ["-c", "user.name=opensoma", "-c", "user.email=prueba@localhost", "commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", "Prueba de conexión de opensoma"]).out;
    };
    // Un repositorio recién creado, vacío: la primera rama que recibe queda como la principal, y GitLab y GitHub no
    // dejan borrar la principal: la de la prueba quedaría ahí para siempre. Por eso en uno vacío la prueba va en una
    // referencia que no es una rama (no puede quedar de principal y se borra igual). Conectar no deja nada adentro
    const empty = !reach.out.trim();
    const first = commit("uno\n");
    const push = (ref) => g(tmp, ["push", url, `${first}:${ref}`], { allowFail: true, timeoutMs: NETWORK_MS });
    let wrote = push(branch);
    // Un servidor que no acepte referencias que no son ramas: se prueba con una rama, como en cualquier otro
    if (!wrote.ok && empty && !NO_CREDENTIALS.test(wrote.err)) wrote = push((branch = `refs/heads/${branch.slice("refs/".length)}`));
    if (!step("escribe", wrote.ok, NO_CREDENTIALS.test(wrote.err) ? `${account ? "esa cuenta" : "la cuenta de git de esta PC"} puede leer en ${hostOf(url)} pero no tiene permiso para escribir` : wrote.err || wrote.out)) return done(v);
    // Otra PC que no vio lo anterior: su subida no continúa lo que hay, y git la tiene que rechazar
    const stale = g(tmp, ["push", url, `${commit("otro\n")}:${branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
    step("arbitra", !stale.ok, "aceptó una subida que pisaba a otra: dos PCs se podrían pisar");
    const removed = g(tmp, ["push", url, `:${branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
    step("borra", removed.ok, removed.err || removed.out);
    return done(v);
  } finally {
    discard(tmp);
  }
}

// ─── Conectar y quitar ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Conecta un repositorio de opensoma en esta PC, después de probarlo. Si la prueba falla no se conecta.
 * @returns {{ ok: boolean, steps: object[], repo: object|null }}
 */
export function addRepo({ url: rawUrl, name = null, user = null, secret = null }, { anonymous, now = Date.now() } = {}) {
  const url = cleanUrl(rawUrl);
  // Con usuario y clave: se prueba con esa cuenta, y se guarda (cifrada) recién si la prueba dio bien
  const account = user || secret ? checkAccount(url, user, secret) : null;
  const probe = probeRepo(url, { anonymous, account });
  if (!probe.ok) return { ok: false, steps: probe.steps, repo: null };
  const id = idOf(url);
  if (account) saveAccount(id, url, account.user, account.secret);
  const where = whereOf(url);
  const at = new Date(now).toISOString();
  const repos = readRegistry();
  const prev = repos.find((r) => r.id === id);
  const entry = { id, name: text(name, 80) ?? prev?.name ?? where.split("/").filter(Boolean).at(-1) ?? where, url, where, visibility: probe.visibility === "unknown" ? "private" : probe.visibility, addedAt: prev?.addedAt ?? at, checkedAt: at };
  writeRegistry([...repos.filter((r) => r.id !== id), entry]);
  mirrorOf(id);
  return { ok: true, steps: probe.steps, repo: listRepos().find((r) => r.id === id) };
}

/** Saca un repositorio de la lista de esta PC (no borra nada en el servidor). Los proyectos conectados a él dejan de compartir hasta conectarlo de nuevo. */
export function removeRepo(id) {
  const repo = repoOf(id);
  writeRegistry(readRegistry().filter((r) => r.id !== repo.id));
  removeAccount(repo.id);
  discard(mirrorDir(repo.id));
  return listRepos();
}

// ─── Los proyectos de un repositorio ────────────────────────────────────────────────────────────────────────────

function projectsStore(id, projectRoot = null) {
  return refStore({ cwd: mirrorOf(id), remote: "origin", ref: PROJECTS_REF, localCopy: PROJECTS_COPY, file: PROJECTS_FILE, what: "la lista de proyectos del repositorio de opensoma", identityDir: projectRoot ?? undefined, guard: () => assertPrivate(id) });
}

function parseProjects(raw) {
  let d = null;
  try {
    d = raw ? JSON.parse(raw) : null;
  } catch {
    /* archivo dañado: se empieza de nuevo */
  }
  return (Array.isArray(d?.projects) ? d.projects : [])
    .filter((p) => PROJECT_ID.test(String(p?.id)))
    .slice(0, MAX_PROJECTS)
    .map((p) => ({ id: p.id, name: text(p.name, 120) ?? p.id, work: text(p.work, 300), at: text(p.at, 40), by: text(p.by, 200) }));
}

/**
 * Los proyectos anotados en un repositorio de opensoma.
 * @returns {{ id: string, name: string, work: string|null, at: string|null, by: string|null }[]}  `work`: dónde está
 *   su trabajo, si es un repositorio de git en un servidor (servidor y ruta)
 */
export function repoProjects(id) {
  const store = projectsStore(id);
  const { tip } = store.fetch();
  return parseProjects(tip ? store.show(tip) : null);
}

/**
 * Conecta la carpeta de un proyecto de esta PC con un repositorio de opensoma.
 *
 * - Qué proyecto es: el que se indica (`project`), o el que ya está anotado con el mismo repositorio de trabajo, o uno
 *   nuevo.
 * - Si el proyecto ya compartía su backlog o su memoria por su propio remoto, se **llevan** al repositorio de opensoma
 *   (si ahí todavía no hay nada), con toda su historia.
 * @param {{ project?: string|null, name?: string|null, by?: string|null }} [opts]
 * @returns {{ link: object, created: boolean, moved: string[] }}  `moved`: lo que se llevó («tablero», «memoria»)
 */
export function linkProject(projectRoot, repoId, { project = null, name = null, by = null } = {}) {
  const repo = repoOf(repoId);
  const work = workRepo(projectRoot)?.repo ?? null;
  let created = false;
  const entry = projectsStore(repoId, projectRoot).apply(`Proyecto: ${text(name, 120) ?? basename(projectRoot)}`, (raw) => {
    const projects = parseProjects(raw);
    let p = project ? projects.find((x) => x.id === project) : work ? projects.find((x) => x.work === work) : null;
    if (project && !p) throw new Error("Ese proyecto no está en el repositorio de opensoma");
    created = !p;
    if (!p) {
      if (projects.length >= MAX_PROJECTS) throw new Error("El repositorio de opensoma ya tiene demasiados proyectos");
      p = { id: randomBytes(8).toString("hex"), name: text(name, 120) ?? basename(projectRoot), work, at: new Date().toISOString(), by: text(by, 200) };
      projects.push(p);
    }
    return { text: `${JSON.stringify({ projects }, null, 2)}\n`, result: p };
  });
  const moved = [];
  for (const [own, kind] of OWN_REFS) {
    try {
      if (moveOwnRef(projectRoot, repo.url, own, `refs/heads/opensoma/${entry.id}/${kind}`)) moved.push(kind);
    } catch {
      /* no se pudo llevar: el proyecto queda conectado igual, con lo que haya en el repositorio de opensoma */
    }
  }
  const link = { repo: repo.id, project: entry.id, name: entry.name, where: repo.where ?? whereOf(repo.url) };
  writeLink(projectRoot, link);
  try {
    markMoved(projectRoot, { where: link.where, name: link.name, by: text(by, 200) });
  } catch {
    /* no se pudo dejar el aviso: el proyecto queda conectado igual */
  }
  return { link, created, moved };
}

/**
 * Deja en el remoto del trabajo **el aviso de mudanza**, para las PCs que todavía no conectaron el repositorio de
 * opensoma. Solo si el proyecto ya compartía algo por ese remoto (si no, ahí no hay nada de opensoma y no se suma
 * nada) y si el aviso todavía no está.
 * @returns {boolean}  si lo dejó
 */
function markMoved(projectRoot, to) {
  const names = g(projectRoot, ["remote"], { allowFail: true });
  const remotes = names.ok ? names.out.split(/\r?\n/).filter(Boolean) : [];
  if (!remotes.length) return false;
  const remote = remotes.includes("origin") ? "origin" : remotes.sort()[0];
  const listed = g(projectRoot, ["ls-remote", remote, MOVED_REF, ...OWN_REFS.map(([own]) => own)], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!listed.ok || !listed.out) return false;
  if (listed.out.split(/\r?\n/).some((l) => l.split(/\s+/)[1] === MOVED_REF)) return false;
  const note = { where: to.where ?? null, name: to.name ?? null, by: to.by ?? null, at: new Date().toISOString() };
  refStore({ cwd: projectRoot, remote, ref: MOVED_REF, localCopy: MOVED_COPY, file: MOVED_FILE, what: "el aviso de mudanza" }).apply("El backlog se mudó a un repositorio de opensoma", () => ({ text: `${JSON.stringify(note, null, 2)}\n`, result: true }));
  return true;
}

/** El aviso de mudanza que esta PC ya vio (sin ir a la red), o null. */
function seenMoved(projectRoot) {
  const raw = g(projectRoot, ["show", `${MOVED_COPY}:${MOVED_FILE}`], { allowFail: true });
  return raw.ok ? parseMoved(raw.out) : null;
}

/** Lleva lo que el proyecto compartía por su remoto al repositorio de opensoma, si ahí todavía no hay nada. */
function moveOwnRef(projectRoot, url, own, target) {
  const names = g(projectRoot, ["remote"], { allowFail: true });
  const remotes = names.ok ? names.out.split(/\r?\n/).filter(Boolean) : [];
  if (!remotes.length) return false;
  const remote = remotes.includes("origin") ? "origin" : remotes.sort()[0];
  const there = g(projectRoot, ["ls-remote", url, target], { allowFail: true, timeoutMs: NETWORK_MS });
  if (!there.ok || there.out) return false;
  const tmpRef = `refs/opensoma/llevar/${target.split("/").at(-1)}`;
  if (!g(projectRoot, ["fetch", "--no-tags", remote, `+${own}:${tmpRef}`], { allowFail: true, timeoutMs: NETWORK_MS }).ok) return false;
  const pushed = g(projectRoot, ["push", url, `${tmpRef}:${target}`], { allowFail: true, timeoutMs: NETWORK_MS });
  g(projectRoot, ["update-ref", "-d", tmpRef], { allowFail: true });
  return pushed.ok;
}

/** Desconecta la carpeta del repositorio de opensoma (el proyecto sigue anotado ahí, para las otras PCs). */
export function unlinkProject(projectRoot) {
  // Queda anotado que fue a propósito: si no, se conectaría solo de nuevo (`autoLink`)
  turnLinkOff(projectRoot);
}

// Un intento que falló hace poco (sin red, el servidor caído): no se repite en cada consulta
const failedAt = new Map();
const RETRY_MS = 60_000;

/** ¿Esta PC tiene un repositorio de opensoma al que este proyecto se conecta solo? (sin ir a la red) */
export function linksItself(projectRoot) {
  return !projectLink(projectRoot) && !linkIsOff(projectRoot) && readRegistry().length > 0;
}

/**
 * La conexión del proyecto con su repositorio de opensoma, **conectándolo solo** si hace falta.
 *
 * Es la regla entera, sin nada que configurar: si la PC tiene conectado un repositorio de opensoma, todo proyecto lo
 * usa (lo de opensoma no va junto al trabajo); si no tiene ninguno, el proyecto comparte por su propio remoto, como
 * siempre. Lo que el proyecto ya compartía por su remoto se lleva, con su historia (`linkProject`).
 *
 * Con más de un repositorio conectado va al que ya tiene anotado este proyecto (por su repositorio de trabajo) y, si
 * ninguno lo tiene, al primero que se conectó. Se puede cambiar o desconectar en la Configuración del proyecto.
 *
 * @returns {object|null}  la conexión, o null si no hay ningún repositorio conectado o la persona lo desconectó
 * @throws {OfflineError}  hay un repositorio pero no se pudo llegar: lo que se quiso hacer queda en la cola de la PC
 */
export function autoLink(projectRoot) {
  const link = projectLink(projectRoot);
  if (link) return link;
  if (linkIsOff(projectRoot)) return null;
  const repos = readRegistry().sort((a, b) => String(a.addedAt ?? "").localeCompare(String(b.addedAt ?? "")));
  if (!repos.length) return null;
  const last = failedAt.get(projectRoot);
  if (last && Date.now() - last.at < RETRY_MS) throw new OfflineError(last.why);
  try {
    let repo = repos[0];
    const work = workRepo(projectRoot)?.repo ?? null;
    if (repos.length > 1 && work) repo = repos.find((r) => repoProjects(r.id).some((p) => p.work === work)) ?? repo;
    // Un proyecto cuyo trabajo no está en un servidor se reconoce por su nombre (el de su carpeta) entre los que tampoco lo tienen
    const same = work ? null : repoProjects(repo.id).find((p) => !p.work && p.name === basename(projectRoot));
    const done = linkProject(projectRoot, repo.id, { project: same?.id ?? null }).link;
    failedAt.delete(projectRoot);
    return done;
  } catch (err) {
    const why = `No se pudo usar el repositorio de opensoma de esta PC: ${err?.message ?? err}`;
    failedAt.set(projectRoot, { at: Date.now(), why });
    throw new OfflineError(why);
  }
}

/**
 * Cómo está conectado un proyecto, para su pantalla de configuración.
 * @returns {{ link: object|null, connected: boolean, repos: object[], work: string|null, movedTo: object|null }}
 *   `connected`: el repositorio de su conexión sigue en la lista de esta PC · `work`: su repositorio de trabajo
 *   (servidor y ruta) · `movedTo`: sin conectar, adónde llevó otra PC el backlog de este proyecto (si esta PC ya se enteró)
 */
export function projectRepoStatus(projectRoot) {
  const link = projectLink(projectRoot);
  const repos = listRepos();
  return { link, connected: Boolean(link && repos.some((r) => r.id === link.repo)), repos, work: workRepo(projectRoot)?.repo ?? null, movedTo: link ? null : seenMoved(projectRoot) };
}

/**
 * Lo mismo, **conectando el proyecto solo** si la PC tiene un repositorio de opensoma y todavía no lo usa: la pantalla
 * no le pide nada a la persona (ni elegir, ni un botón). Va a la red.
 * @param {{ again?: boolean }} [opts]  `again`: la persona lo había desconectado a mano y quiere que vuelva a usarlo
 * @returns {object}  el estado, más `off` (lo desconectó la persona) y `pending` (por qué todavía no se pudo conectar)
 */
export function projectRepoAuto(projectRoot, { again = false } = {}) {
  if (again && linkIsOff(projectRoot)) {
    removeLink(projectRoot);
    failedAt.delete(projectRoot);
  }
  let pending = null;
  try {
    autoLink(projectRoot);
  } catch (err) {
    pending = String(err?.message ?? err);
  }
  return { ...projectRepoStatus(projectRoot), off: linkIsOff(projectRoot), pending };
}
