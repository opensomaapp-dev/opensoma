import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join, normalize, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { loadRunTeam } from "../team/build.mjs";
import { loadRun, planTeam, runsDir } from "./engine.mjs";
import { requestChanges as defaultRequestChanges } from "./review.mjs";
import * as versions from "./workspace/versions.mjs";
import { TOOL_CONFIG_PATHS } from "./git.mjs";

/**
 * Revisor: lo que una persona necesita para revisar la entrega de una corrida como si corrigiera documentos.
 * Lista de archivos con su estado, contenido de antes y de después, comentarios (borradores hasta que se envían),
 * edición directa y "enviar al equipo": una tarea por archivo para el rol que lo hizo.
 * Funciona igual con git o con las versiones propias de opensoma (proyectos sin git).
 */

/**
 * Lo que no es parte del trabajo: config de opensoma y de las herramientas (la misma lista que queda fuera de los
 * commits, así no se desincronizan) y compilados.
 */
const HIDDEN = [
  ...TOOL_CONFIG_PATHS.map((p) => `:(exclude)${p}`),
  ":(exclude,glob)**/target/**",
  ":(exclude,glob)**/build/**",
  ":(exclude,glob)**/node_modules/**",
  ":(exclude,glob)**/.npm-cache/**",
  ":(exclude,glob)**/npm-cache/**",
  ":(exclude,glob)**/.npm/**",
  ":(exclude,glob)**/_cacache/**",
  ":(exclude,glob)**/.yarn/**",
  ":(exclude,glob)**/.pnpm-store/**",
  ":(exclude,glob)**/.cache/**",
  ":(exclude,glob)**/.venv/**",
  ":(exclude,glob)**/venv/**",
  ":(exclude,glob)**/.pip-cache/**",
  ":(exclude,glob)**/*.class",
  ":(exclude,glob)**/*.jar",
];

const MAX_TEXT = 2 * 1024 * 1024;

const KINDS = [
  ["markdown", /\.(md|markdown|mdx)$/i],
  ["image", /\.(png|jpe?g|gif|webp|svg|bmp)$/i],
  ["office", /\.(docx?|xlsx?|pptx?|odt|ods|pdf)$/i],
  ["email", /\.(eml|msg)$/i],
  ["code", /\.(java|kt|ts|tsx|js|jsx|mjs|cjs|py|go|rs|cs|php|rb|swift|c|cc|cpp|h|hpp|sql|sh|ps1|bat|ya?ml|json|xml|html?|css|scss|gradle|properties|toml|ini|cfg|dockerfile|tf)$/i],
  ["text", /\.(txt|csv|tsv|log|rtf)$/i],
];

/** Qué tipo de archivo es, para saber cómo mostrarlo. */
export function fileKind(rel, buf = null) {
  const name = rel.split("/").pop() ?? rel;
  if (/^dockerfile$/i.test(name)) return "code";
  for (const [kind, re] of KINDS) if (re.test(name)) return kind;
  if (buf && buf.includes(0)) return "binary";
  return "text";
}

const git = (dir, args, encoding = "utf8") => spawnSync("git", args, { cwd: dir, encoding, windowsHide: true, maxBuffer: 50 * 1024 * 1024 });

/** Desde dónde se compara: el inicio de la corrida. */
function baseOf(state) {
  if (state.versioning === "carpeta") return state.startSha ?? null;
  if (state.mode !== "worktrees" && state.startSha) return state.startSha;
  const mb = git(state.integrationDir, ["merge-base", state.baseBranch, "HEAD"]).stdout?.trim();
  return mb || state.baseBranch;
}

/** Ruta relativa segura dentro de la carpeta de trabajo (sin salirse con ..). */
export function safeRel(dir, rel) {
  const r = String(rel ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!r || isAbsolute(r) || r.split("/").includes("..")) throw new Error(`Ruta inválida: ${rel}`);
  const abs = resolve(dir, normalize(r));
  if (abs !== resolve(dir) && !abs.startsWith(resolve(dir) + sep)) throw new Error(`Ruta inválida: ${rel}`);
  return r;
}

/**
 * Archivos que cambió la corrida (desde que arrancó hasta la carpeta tal cual está).
 * @returns {{ path: string, status: "nuevo"|"cambiado"|"borrado", added: number, removed: number, kind: string }[]}
 */
export function revisionFiles(projectRoot, runId) {
  const state = loadRun(projectRoot, runId);
  const dir = state.integrationDir;
  if (!existsSync(dir)) return [];
  const base = baseOf(state);
  if (state.versioning === "carpeta") {
    if (!base) return [];
    return versions.numstat(dir, base).map((f) => ({ path: f.path, status: f.status, added: f.added, removed: f.removed, kind: fileKind(f.path) }));
  }
  const out = new Map();
  for (const line of (git(dir, ["diff", "--relative", "--name-status", "-M", base, "--", ".", ...HIDDEN]).stdout ?? "").split("\n")) {
    const [code, a, b] = line.split("\t");
    if (!code || !a) continue;
    const p = b ?? a;
    out.set(p, { path: p, status: code.startsWith("A") ? "nuevo" : code.startsWith("D") ? "borrado" : "cambiado", added: 0, removed: 0, kind: fileKind(p) });
  }
  for (const line of (git(dir, ["diff", "--relative", "--numstat", "-M", base, "--", ".", ...HIDDEN]).stdout ?? "").split("\n")) {
    const [a, r, p] = line.split("\t");
    const f = p && out.get(p.includes(" => ") ? p.replace(/.*=> /, "").replace(/}$/, "") : p);
    if (f) Object.assign(f, { added: Number(a) || 0, removed: Number(r) || 0 });
  }
  for (const p of (git(dir, ["ls-files", "--others", "--exclude-standard", "--", ".", ...HIDDEN]).stdout ?? "").split("\n").filter(Boolean)) {
    let added = 0;
    try {
      const buf = readFileSync(join(dir, p));
      added = buf.includes(0) ? 0 : buf.toString("utf8").split("\n").length;
    } catch {
      /* se borró justo */
    }
    out.set(p, { path: p, status: "nuevo", added, removed: 0, kind: fileKind(p) });
  }
  return [...out.values()].sort((x, y) => x.path.localeCompare(y.path));
}

/** Contenido de un archivo al inicio de la corrida (null si no existía). */
function before(state, rel) {
  const base = baseOf(state);
  if (!base) return null;
  if (state.versioning === "carpeta") return versions.fileAt(state.integrationDir, base, rel);
  const r = git(state.integrationDir, ["show", `${base}:./${rel}`], "buffer");
  return r.status === 0 ? r.stdout : null;
}

const asText = (buf) => (buf === null ? null : buf.includes(0) || buf.length > MAX_TEXT ? undefined : buf.toString("utf8"));

/**
 * Un archivo para el Revisor: tipo, texto de antes y de ahora (si es texto) y las filas del diff completo
 * (para resaltar lo nuevo en la vista legible y para la vista de cambios).
 */
export function revisionFile(projectRoot, runId, relIn) {
  const state = loadRun(projectRoot, runId);
  const dir = state.integrationDir;
  const rel = safeRel(dir, relIn);
  const abs = join(dir, rel);
  const afterBuf = existsSync(abs) ? readFileSync(abs) : null;
  let beforeBuf = before(state, rel);
  // Sin historial (git lo ignora, ej. .env, o las versiones no lo siguen) pero ya estaba antes de la corrida: no es nuevo
  if (beforeBuf === null && afterBuf !== null && state.createdAt) {
    const st = statSync(abs);
    if (Math.min(st.birthtimeMs || Infinity, st.mtimeMs) < Date.parse(state.createdAt)) beforeBuf = afterBuf;
  }
  const kind = fileKind(rel, afterBuf ?? beforeBuf);
  const beforeText = asText(beforeBuf);
  const afterText = asText(afterBuf);
  const textual = !["image", "office", "binary"].includes(kind) && beforeText !== undefined && afterText !== undefined;
  const rows = textual ? diffRows(beforeText ?? "", afterText ?? "") : null;
  return {
    path: rel,
    kind,
    // "igual": un archivo del proyecto que la corrida no tocó (se abre desde el explorador)
    status: afterBuf === null ? "borrado" : beforeBuf === null ? "nuevo" : beforeBuf.equals(afterBuf) ? "igual" : "cambiado",
    size: afterBuf?.length ?? 0,
    before: textual ? beforeText : null,
    after: textual ? afterText : null,
    rows,
    editable: textual && afterBuf !== null,
  };
}

/** Bytes de un archivo (para imágenes y "abrir con la aplicación"). */
export function revisionRaw(projectRoot, runId, relIn, side = "after") {
  const state = loadRun(projectRoot, runId);
  const rel = safeRel(state.integrationDir, relIn);
  if (side === "before") return before(state, rel);
  const abs = join(state.integrationDir, rel);
  return existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs) : null;
}

/** Ruta absoluta de un archivo de la entrega (para abrirlo con la aplicación del sistema). */
export function revisionPath(projectRoot, runId, relIn) {
  const state = loadRun(projectRoot, runId);
  return join(state.integrationDir, safeRel(state.integrationDir, relIn));
}

/**
 * Diff completo línea por línea: cada fila con su tipo y sus números de línea de antes y de ahora.
 * @returns {{ type: "ctx"|"add"|"del", old: number|null, new: number|null, text: string }[] | null}  null: archivo grande
 */
export function diffRows(a, b) {
  // El salto de línea final no es una línea más (igual que git)
  const lines = (s) => {
    const t = (s ?? "").replace(/\r\n/g, "\n").replace(/\n$/, "");
    return t ? t.split("\n") : [];
  };
  const x = lines(a);
  const y = lines(b);
  // Lo igual al principio y al final no entra en la comparación (archivos grandes con cambios chicos)
  let pre = 0;
  while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre++;
  let suf = 0;
  while (suf < x.length - pre && suf < y.length - pre && x[x.length - 1 - suf] === y[y.length - 1 - suf]) suf++;
  const xs = x.slice(pre, x.length - suf);
  const ys = y.slice(pre, y.length - suf);
  const n = xs.length;
  const m = ys.length;
  if (n * m > 4_000_000) return null;
  const lcs = new Int32Array((n + 1) * (m + 1));
  const at = (i, j) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[at(i, j)] = xs[i] === ys[j] ? lcs[at(i + 1, j + 1)] + 1 : Math.max(lcs[at(i + 1, j)], lcs[at(i, j + 1)]);
  }
  const rows = [];
  let o = 0;
  let nn = 0;
  const ctx = (t) => rows.push({ type: "ctx", old: ++o, new: ++nn, text: t });
  for (let k = 0; k < pre; k++) ctx(x[k]);
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && xs[i] === ys[j]) {
      ctx(xs[i]);
      i++;
      j++;
    } else if (i < n && (j >= m || lcs[at(i + 1, j)] >= lcs[at(i, j + 1)])) rows.push({ type: "del", old: ++o, new: null, text: xs[i++] });
    else rows.push({ type: "add", old: null, new: ++nn, text: ys[j++] });
  }
  for (let k = x.length - suf; k < x.length; k++) ctx(x[k]);
  return rows;
}

// ─── Comentarios ────────────────────────────────────────────────────────────

const storeFile = (projectRoot, runId) => join(runsDir(projectRoot), runId, "revision.json");

function readStore(projectRoot, runId) {
  const p = storeFile(projectRoot, runId);
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return { comments: [], reviewed: {}, edits: [] };
  }
}

function writeStore(projectRoot, runId, doc) {
  const p = storeFile(projectRoot, runId);
  mkdirSync(join(runsDir(projectRoot), runId), { recursive: true });
  writeFileSync(p, JSON.stringify(doc, null, 2));
  return doc;
}

/**
 * La revisión de la corrida: comentarios (con su estado al día: un comentario enviado cuya tarea ya se hizo queda
 * "respondido"), archivos marcados como revisados y ediciones hechas por la persona.
 */
export function readRevision(projectRoot, runId) {
  const doc = readStore(projectRoot, runId);
  let tasks = {};
  try {
    tasks = loadRun(projectRoot, runId).tasks ?? {};
  } catch {
    /* sin estado todavía */
  }
  const replies = (doc.comments ?? []).some((c) => c.task) ? taskReplies(projectRoot, runId, tasks) : {};
  const comments = (doc.comments ?? []).map((c) => {
    const reply = c.task ? (replies[c.task] ?? null) : null;
    if (c.status === "enviado" && c.task && tasks[c.task]?.status === "done") return { ...c, status: "respondido", reply };
    if (c.status === "enviado" && c.task && tasks[c.task]?.status === "blocked") return { ...c, status: "bloqueado", reason: tasks[c.task].reason ?? null, reply };
    return reply ? { ...c, reply } : c;
  });
  return { comments, reviewed: doc.reviewed ?? {}, edits: doc.edits ?? [] };
}

/**
 * Lo que respondió el equipo en cada tarea de la revisión: el resumen del último paso del rol que la hizo
 * (el que corrigió, no el que revisó después).
 * @returns {Record<string, { role: string, text: string, at: string }>}
 */
function taskReplies(projectRoot, runId, tasks) {
  let lines = [];
  try {
    lines = readFileSync(join(runsDir(projectRoot), runId, "events.jsonl"), "utf8").split("\n");
  } catch {
    return {};
  }
  const byTask = {};
  for (const l of lines) {
    if (!l.includes('"step_finished"')) continue;
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (e.type !== "step_finished" || !e.task || !tasks[e.task] || !e.ok) continue;
    (byTask[e.task] ??= []).push(e);
  }
  const out = {};
  for (const [id, steps] of Object.entries(byTask)) {
    const t = tasks[id];
    const fixer = t.startAt ?? t.role;
    const e = steps.filter((s) => s.role === fixer).at(-1) ?? steps.at(-1);
    const text = String(e.summary ?? "").trim();
    if (text) out[id] = { role: e.role, text: text.slice(0, 1500), at: e.at };
  }
  return out;
}

/**
 * Lo que cambió una tarea en un archivo (de su inicio a su fin): para "ver qué cambió" cuando el equipo responde.
 * @returns {{ rows: ReturnType<typeof diffRows>, task: string } | null}
 */
export function taskFileDiff(projectRoot, runId, relIn, taskId) {
  const state = loadRun(projectRoot, runId);
  const dir = state.integrationDir;
  const rel = safeRel(dir, relIn);
  const t = state.tasks?.[taskId];
  if (!t?.startSha) throw new Error(`La tarea ${taskId} todavía no empezó`);
  const at = (sha) => {
    if (!sha) return existsSync(join(dir, rel)) ? readFileSync(join(dir, rel)) : null;
    if (state.versioning === "carpeta") return versions.fileAt(dir, sha, rel);
    const r = git(dir, ["show", `${sha}:./${rel}`], "buffer");
    return r.status === 0 ? r.stdout : null;
  };
  const a = asText(at(t.startSha));
  const b = asText(at(t.endSha ?? null));
  if (a === undefined || b === undefined) return { rows: null, task: taskId, binary: true };
  return { rows: diffRows(a ?? "", b ?? ""), task: taskId, binary: false };
}

/**
 * Agrega un comentario (borrador) sobre un archivo; anchor dice dónde: una línea (con el texto que se comentó)
 * o el archivo entero.
 * @param {{ file: string, text: string, line?: number|null, excerpt?: string|null, anchor?: string|null }} c
 *   anchor: un lugar con nombre en documentos que no son texto (ej. "párrafo 12", "Liquidación!C12", "página 3")
 */
export function addComment(projectRoot, runId, c) {
  const state = loadRun(projectRoot, runId);
  const text = String(c.text ?? "").trim();
  if (!text) throw new Error("Escribí el comentario");
  const doc = readStore(projectRoot, runId);
  // Respuesta a lo que hizo el equipo: otra ronda sobre el mismo lugar del mismo archivo
  const parent = c.replyTo ? (doc.comments ?? []).find((x) => x.id === c.replyTo) : null;
  if (c.replyTo && !parent) throw new Error("No existe el comentario que querés responder");
  if (parent?.status === "borrador") throw new Error("Ese comentario todavía no se envió: editalo en vez de responderlo");
  const file = parent ? parent.file : safeRel(state.integrationDir, c.file);
  const comment = {
    id: randomUUID().slice(0, 8),
    file,
    line: parent ? parent.line : Number.isInteger(c.line) && c.line > 0 ? c.line : null,
    excerpt: parent ? parent.excerpt : c.excerpt ? String(c.excerpt).slice(0, 2000) : null,
    anchor: parent ? (parent.anchor ?? null) : c.anchor ? String(c.anchor).slice(0, 120) : null,
    text,
    status: "borrador",
    task: null,
    at: new Date().toISOString(),
    ...(parent ? { replyTo: parent.id, round: (parent.round ?? 1) + 1 } : {}),
  };
  if (parent) parent.followedUp = true;
  writeStore(projectRoot, runId, { ...doc, comments: [...(doc.comments ?? []), comment] });
  return comment;
}

/** Cambia el texto de un borrador, lo borra, o marca un comentario respondido como resuelto. */
export function updateComment(projectRoot, runId, id, { text, remove = false, resolved = false } = {}) {
  const doc = readStore(projectRoot, runId);
  const c = (doc.comments ?? []).find((x) => x.id === id);
  if (!c) throw new Error("No existe ese comentario");
  if ((remove || text !== undefined) && c.status !== "borrador") throw new Error("Ese comentario ya se envió al equipo");
  if (remove) doc.comments = doc.comments.filter((x) => x.id !== id);
  else if (resolved) c.status = "resuelto";
  else if (text !== undefined) {
    if (!String(text).trim()) throw new Error("Escribí el comentario");
    c.text = String(text).trim();
  }
  writeStore(projectRoot, runId, doc);
  return readRevision(projectRoot, runId);
}

/** Marca (o desmarca) un archivo como revisado. */
export function setReviewed(projectRoot, runId, relIn, value) {
  const state = loadRun(projectRoot, runId);
  const rel = safeRel(state.integrationDir, relIn);
  const doc = readStore(projectRoot, runId);
  const reviewed = { ...(doc.reviewed ?? {}) };
  if (value) reviewed[rel] = new Date().toISOString();
  else delete reviewed[rel];
  writeStore(projectRoot, runId, { ...doc, reviewed });
  return reviewed;
}

/**
 * La persona corrige un archivo de texto ella misma. Sin git, queda guardado como una versión propia; con git queda
 * como cambio sin commitear (lo toma el próximo paso). El equipo se entera por la tarea de la revisión.
 */
export function saveEdit(projectRoot, runId, relIn, content) {
  const state = loadRun(projectRoot, runId);
  if (state.status === "running") {
    const working = Object.values(state.tasks ?? {}).some((t) => t.status === "running");
    if (working) throw new Error("El equipo está trabajando ahora: esperá a que termine el paso (o detené la corrida) para editar");
  }
  const dir = state.integrationDir;
  const rel = safeRel(dir, relIn);
  const abs = join(dir, rel);
  if (!existsSync(abs)) throw new Error("Ese archivo ya no existe");
  if (fileKind(rel, readFileSync(abs)) in { image: 1, office: 1, binary: 1 }) throw new Error("Este tipo de archivo se edita con su aplicación");
  writeFileSync(abs, String(content));
  if (state.versioning === "carpeta") versions.save(dir, `Edición de la persona: ${rel}`, { force: true });
  const doc = readStore(projectRoot, runId);
  writeStore(projectRoot, runId, { ...doc, edits: [...(doc.edits ?? []), { path: rel, at: new Date().toISOString() }] });
  return { path: rel };
}

/**
 * Explorador del proyecto (como el de un editor): lo que hay en una carpeta, carpetas primero. Sin .git; el resto se
 * muestra todo (también lo que git ignora, ej. .env), y las carpetas pesadas solo se leen si se abren.
 * @returns {{ name: string, path: string, type: "dir"|"file", kind: string|null }[]}
 */
export function listDir(projectRoot, runId, relDir = "") {
  const state = loadRun(projectRoot, runId);
  const dir = state.integrationDir;
  const rel = relDir ? safeRel(dir, relDir) : "";
  const abs = rel ? join(dir, rel) : dir;
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new Error(`No existe la carpeta ${rel || "del proyecto"}`);
  const out = [];
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push({ name: e.name, path, type: "dir", kind: null });
    else if (e.isFile()) out.push({ name: e.name, path, type: "file", kind: fileKind(e.name) });
  }
  return out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, "es", { sensitivity: "base" }) : a.type === "dir" ? -1 : 1));
}

/** Crea un archivo vacío o una carpeta en el proyecto (no pisa nada que ya exista). */
export function createEntry(projectRoot, runId, relIn, type = "file") {
  const state = loadRun(projectRoot, runId);
  const dir = state.integrationDir;
  const rel = safeRel(dir, relIn);
  const abs = join(dir, rel);
  if (existsSync(abs)) throw new Error(`Ya existe ${rel}`);
  if (type === "dir") mkdirSync(abs, { recursive: true });
  else {
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, "");
  }
  return { path: rel, type };
}

/**
 * Rol de un paso guardado: cada paso se guarda como "<rol>: …" ("opensoma(<rol>): …" en las sesiones de antes). Solo
 * vale un rol del equipo de la sesión: un commit de la persona ("feat: …") no es de ningún rol.
 */
const STEP_ROLE = /^(?:opensoma\(([a-z][a-z0-9-]*)\)|([a-z][a-z0-9-]*)):/;
const stepRole = (message, roles) => {
  const m = String(message ?? "").match(STEP_ROLE);
  if (m?.[1]) return m[1];
  return m?.[2] && roles.has(m[2]) ? m[2] : null;
};

/**
 * Qué rol hizo cada archivo: el último que lo modificó en la corrida (según los pasos guardados). Si ninguno lo
 * tocó (ej. lo hizo una persona), el que trabaja por tarea.
 */
export function ownerRoles(state, files, fallback) {
  const owner = {};
  const dir = state.integrationDir;
  const roles = new Set((state.teamSnapshot?.roles ?? []).map((r) => r.id));
  try {
    if (state.versioning === "carpeta") {
      // La cadena de versiones (cada una apunta a la anterior) desde la actual hasta el inicio de la corrida
      const byId = new Map(versions.list(dir).map((v) => [v.id, v]));
      const list = [];
      for (let id = versions.head(dir); id && byId.has(id); id = byId.get(id).parent) {
        list.unshift(byId.get(id));
        if (id === state.startSha) break;
      }
      for (let k = 1; k < list.length; k++) {
        const role = stepRole(list[k].message, roles);
        if (!role) continue;
        for (const f of versions.changesBetween(dir, list[k - 1].id, list[k].id)) owner[f] = role;
      }
    } else {
      const base = baseOf(state);
      const log = git(dir, ["log", "--reverse", "--relative", "--name-only", "--format=@@%s", `${base}..HEAD`, "--", "."]).stdout ?? "";
      let role = null;
      for (const line of log.split("\n")) {
        if (line.startsWith("@@")) role = stepRole(line.slice(2), roles);
        else if (line.trim() && role) owner[line.trim()] = role;
      }
    }
  } catch {
    /* sin historial legible: queda el de por defecto */
  }
  return Object.fromEntries(files.map((f) => [f, owner[f] ?? fallback]));
}

/**
 * Envía los borradores al equipo: una tarea por archivo (con todos sus comentarios) para el rol que lo hizo.
 * @returns {{ tasks: { taskId: string, role: string, file: string, comments: number }[], alive: boolean }}
 */
export function sendRevision(projectRoot, runId, { requestChanges = defaultRequestChanges } = {}) {
  const state = loadRun(projectRoot, runId);
  const doc = readStore(projectRoot, runId);
  const drafts = (doc.comments ?? []).filter((c) => c.status === "borrador");
  if (!drafts.length) throw new Error("No hay comentarios para enviar");
  const plan = planTeam(loadRunTeam(projectRoot, state));
  if (!plan.taskRole) throw new Error("El equipo no tiene roles que trabajen por tarea: no hay a quién pedirle los cambios");
  const byFile = new Map();
  for (const c of drafts) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c]);
  const owners = ownerRoles(state, [...byFile.keys()], plan.taskRole);
  const edited = new Set((doc.edits ?? []).map((e) => e.path));
  // Una respuesta (segunda ronda) lleva lo que se pidió antes y lo que respondió el equipo
  const known = new Map(readRevision(projectRoot, runId).comments.map((c) => [c.id, c]));
  const textOf = (c) => {
    const parent = c.replyTo ? known.get(c.replyTo) : null;
    if (!parent) return c.text;
    return [
      `Ronda ${c.round ?? 2} sobre este mismo punto.`,
      `Antes se pidió: ${parent.text}`,
      parent.reply ? `${parent.reply.role} respondió: ${parent.reply.text}` : null,
      `Ahora la persona pide: ${c.text}`,
    ]
      .filter(Boolean)
      .join("\n\n");
  };
  const tasks = [];
  let alive = false;
  for (const [file, list] of byFile) {
    // Lo hizo un rol por tarea: le llega a él (empieza en su lugar de la fila). Si no (planificación, cierre o una
    // persona), al que trabaja por tarea
    const role = plan.pipeline.has(owners[file]) ? owners[file] : plan.taskRole;
    const r = requestChanges(projectRoot, runId, {
      role,
      title: `Correcciones de la revisión: ${file}`,
      intro: edited.has(file) ? `La persona también editó ${file} ella misma: partí de cómo está ahora, no lo pises.` : null,
      comments: list.map((c) => ({ file, line: c.anchor ? null : c.line, anchor: c.anchor ?? null, code: c.excerpt ?? "", text: textOf(c) })),
    });
    alive ||= r.alive;
    tasks.push({ taskId: r.taskId, role: r.role, file, comments: list.length });
    for (const c of list) Object.assign(c, { status: "enviado", task: r.taskId, sentAt: new Date().toISOString() });
  }
  writeStore(projectRoot, runId, doc);
  return { tasks, alive };
}

