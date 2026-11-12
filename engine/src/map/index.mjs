import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { spawnSync } from "node:child_process";

/**
 * Mapa del proyecto: un índice liviano de la carpeta para que los agentes se ubiquen sin explorar ni abrir archivos
 * enteros (eso es lo que más contexto gasta y se repite en cada paso). Por archivo: tamaño, líneas, tipo y lo que
 * define — funciones, clases y métodos en el código; títulos en los documentos —, con su número de línea.
 *
 * Sirve para cualquier proyecto: código, documentos (Markdown, texto), configuración. Se guarda en
 * .opensoma/mapa.json y se actualiza solo con lo que cambió (tamaño y fecha de cada archivo).
 */

const VERSION = 1;
const MAX_FILE = 1024 * 1024; // más grande: se lista, pero no se lee
const MAX_SYMBOLS = 200;

// Carpetas que nunca son del proyecto (dependencias, compilados, cachés, configuración de las herramientas de IA)
const SKIP_DIR =
  /^(\.git|\.opensoma|node_modules|\.next[\w-]*|dist|build|out|target|coverage|vendor|\.venv|venv|__pycache__|\.gradle|\.m2[\w-]*|\.idea|\.vscode|\.cursor|\.codex|\.claude|\.kiro|\.agents|\.gemini|\.qwen|\.expo|\.turbo|\.cache|\.npm-cache|\.npm|\.yarn|\.pnpm-store|bin|obj|Pods)$/i;
const SKIP_PATH = /(^|\/)(\.github\/(agents|skills)|\.codebase-memory)(\/|$)/i;
const BINARY = /\.(png|jpe?g|gif|webp|ico|bmp|svgz|pdf|zip|gz|tgz|7z|rar|jar|war|class|exe|dll|so|dylib|bin|woff2?|ttf|otf|eot|mp[34]|mov|avi|wav|ogg|psd|ai|sketch|fig|docx?|xlsx?|pptx?|odt|ods|lock|db|sqlite)$/i;

const LANG = {
  ".ts": "ts", ".tsx": "ts", ".mts": "ts", ".cts": "ts", ".js": "js", ".jsx": "js", ".mjs": "js", ".cjs": "js",
  ".py": "py", ".java": "java", ".kt": "kotlin", ".kts": "kotlin", ".cs": "cs", ".go": "go", ".rs": "rust",
  ".php": "php", ".rb": "ruby", ".swift": "swift", ".c": "c", ".h": "c", ".cpp": "cpp", ".hpp": "cpp", ".cc": "cpp",
  ".md": "md", ".mdx": "md", ".markdown": "md", ".txt": "texto", ".rst": "texto", ".adoc": "texto",
  ".yml": "yaml", ".yaml": "yaml", ".json": "json", ".toml": "toml", ".xml": "xml", ".html": "html", ".css": "css",
  ".scss": "css", ".sql": "sql", ".sh": "shell", ".ps1": "shell", ".bat": "shell", ".cmd": "shell", ".tf": "terraform",
  ".vue": "vue", ".svelte": "svelte", ".dart": "dart", ".scala": "scala", ".lua": "lua", ".r": "r",
};
const kindOfLang = (lang) => (["md", "texto"].includes(lang) ? "documento" : ["yaml", "json", "toml", "xml"].includes(lang) ? "configuración" : lang ? "código" : "otro");

// Lo que define cada lenguaje: [expresión, tipo]. Una línea por definición (lo común: no hace falta un parser).
const ID = "([A-Za-z_$][\\w$]*)";
const RULES = {
  ts: [
    [new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?function\\*?\\s+${ID}`), "función"],
    [new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:abstract\\s+)?class\\s+${ID}`), "clase"],
    [new RegExp(`^\\s*(?:export\\s+)?interface\\s+${ID}`), "interfaz"],
    [new RegExp(`^\\s*(?:export\\s+)?type\\s+${ID}\\s*(?:<[^=]*>)?\\s*=`), "tipo"],
    [new RegExp(`^\\s*(?:export\\s+)?(?:const\\s+)?enum\\s+${ID}`), "enum"],
    [new RegExp(`^(?:export\\s+)?const\\s+${ID}\\s*(?::[^=]+)?=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*(?::[^=]+)?=>`), "función"],
    [new RegExp(`^export\\s+(?:const|let)\\s+${ID}`), "constante"],
    [new RegExp(`^\\s{2,4}(?:public\\s+|private\\s+|protected\\s+|static\\s+|async\\s+|readonly\\s+|get\\s+|set\\s+)*${ID}\\s*\\([^)]*\\)\\s*(?::\\s*[^{]+)?\\{\\s*$`), "método"],
  ],
  py: [
    [new RegExp(`^(\\s*)(?:async\\s+)?def\\s+${ID}`), "función"],
    [new RegExp(`^\\s*class\\s+${ID}`), "clase"],
  ],
  java: [
    [/^\s*(?:public\s+|protected\s+|private\s+|abstract\s+|final\s+|static\s+|sealed\s+)*(class|interface|enum|record|@interface)\s+(\w+)/, "clase"],
    [/^\s+(?:public|protected|private)\s+(?:static\s+|final\s+|abstract\s+|synchronized\s+|default\s+)*(?:<[^>]+>\s+)?[\w<>[\],.?\s]+?\s+(\w+)\s*\([^;]*$/, "método"],
  ],
  kotlin: [
    [/^\s*(?:(?:public|private|internal|protected|data|sealed|abstract|open|enum|inner|value)\s+)*(?:class|interface|object)\s+(\w+)/, "clase"],
    [/^\s*(?:(?:public|private|internal|protected|override|suspend|inline|open)\s+)*fun\s+(?:<[^>]+>\s+)?(?:[\w.]+\.)?(\w+)\s*\(/, "función"],
  ],
  cs: [
    [/^\s*(?:(?:public|internal|private|protected|static|sealed|abstract|partial|readonly)\s+)*(class|interface|enum|record|struct)\s+(\w+)/, "clase"],
    [/^\s+(?:public|protected|private|internal)\s+(?:static\s+|async\s+|virtual\s+|override\s+|abstract\s+)*[\w<>[\],.?\s]+?\s+(\w+)\s*\([^;]*$/, "método"],
  ],
  go: [
    [/^func\s+(?:\([^)]*\)\s*)?(\w+)/, "función"],
    [/^type\s+(\w+)/, "tipo"],
  ],
  rust: [
    [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(\w+)/, "función"],
    [/^\s*(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|type)\s+(\w+)/, "tipo"],
    [/^\s*impl(?:<[^>]*>)?\s+(?:[\w:<>]+\s+for\s+)?([\w:]+)/, "impl"],
  ],
  php: [
    [/^\s*(?:(?:public|private|protected|static|abstract|final)\s+)*function\s+(\w+)/, "función"],
    [/^\s*(?:abstract\s+|final\s+)?(class|interface|trait|enum)\s+(\w+)/, "clase"],
  ],
  ruby: [
    [/^\s*def\s+(?:self\.)?(\w+[?!=]?)/, "función"],
    [/^\s*(class|module)\s+([\w:]+)/, "clase"],
  ],
  swift: [
    [/^\s*(?:(?:public|private|internal|open|fileprivate|static|final|override)\s+)*func\s+(\w+)/, "función"],
    [/^\s*(?:(?:public|private|internal|open|final)\s+)*(class|struct|enum|protocol|extension)\s+(\w+)/, "clase"],
  ],
  dart: [
    [/^\s*(?:abstract\s+)?class\s+(\w+)/, "clase"],
    [/^\s*(?:static\s+)?(?:Future<[^>]*>|void|[\w<>?]+)\s+(\w+)\s*\([^;]*\)\s*(?:async\s*)?\{/, "función"],
  ],
  c: [[/^(?:static\s+|inline\s+|extern\s+)*[\w*\s]+?\b(\w+)\s*\([^;]*\)\s*\{?\s*$/, "función"]],
  sql: [[/^\s*create\s+(?:or\s+replace\s+)?(table|view|function|procedure|index)\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i, "tabla"]],
  shell: [[/^\s*(?:function\s+)?([\w-]+)\s*\(\)\s*\{/, "función"]],
  terraform: [[/^(resource|module|data|variable|output)\s+"([^"]+)"(?:\s+"([^"]+)")?/, "recurso"]],
  md: [[/^(#{1,6})\s+(.+?)\s*#*\s*$/, "título"]],
  yaml: [[/^([\w.-]+):(?:\s|$)/, "clave"]],
  toml: [[/^\[([^\]]+)\]/, "sección"]],
};
RULES.js = RULES.ts;
RULES.cpp = RULES.c;
RULES.vue = RULES.ts;
RULES.svelte = RULES.ts;
RULES.scala = RULES.kotlin;
// Palabras que las reglas de métodos confunden con nombres (if (…) {, for (…) {)
const NOT_A_NAME = new Set(["if", "for", "while", "switch", "catch", "return", "new", "else", "do", "try", "synchronized", "function", "await", "typeof", "sizeof", "foreach", "using", "lock"]);

/** Lo que define un archivo de texto: [{ n: nombre, k: tipo, l: línea }]. */
export function extractSymbols(text, lang) {
  const rules = RULES[lang];
  if (!rules) return [];
  const out = [];
  const lines = text.split(/\r?\n/);
  let fence = false;
  for (let i = 0; i < lines.length && out.length < MAX_SYMBOLS; i++) {
    const line = lines[i];
    // En Markdown, lo que está dentro de un bloque de código no es un título (ej. un comentario # de consola)
    if (lang === "md" && /^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence || line.length > 400) continue;
    for (const [re, kind] of rules) {
      const m = line.match(re);
      if (!m) continue;
      // El nombre es el último grupo con valor (en algunas reglas el primero es la palabra clave)
      const groups = m.slice(1).filter((g) => g !== undefined && g.trim() !== "");
      let name = groups.at(-1);
      if (lang === "md") name = m[2];
      if (lang === "py" && kind === "función") name = m[2];
      if (lang === "terraform") name = [m[2], m[3]].filter(Boolean).join(".");
      if (!name || NOT_A_NAME.has(name)) continue;
      let k = kind;
      if (lang === "py" && kind === "función" && m[1]) k = "método";
      if (lang === "md") k = `título ${m[1].length}`;
      if (["java", "cs", "rust", "php", "ruby", "swift", "sql"].includes(lang) && groups.length > 1 && /^[a-z@]/.test(groups[0])) k = groups[0].replace("@interface", "anotación");
      if (lang === "yaml" && /^\s/.test(line)) continue;
      out.push({ n: name.slice(0, 120), k, l: i + 1 });
      break;
    }
  }
  return out;
}

/** Archivos del proyecto: los de git (respeta .gitignore) o, sin git, recorriendo la carpeta. */
function listFiles(root) {
  // git es un .exe: se lanza directo (sin cmd.exe, que en Windows le cambiaría los argumentos)
  const r = spawnSync("git", ["-C", root, "ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8", windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 });
  let files;
  if (r.status === 0 && r.stdout) files = r.stdout.split("\0").filter(Boolean);
  else {
    files = [];
    const walk = (dir, depth) => {
      if (depth > 12 || files.length > 50_000) return;
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.isDirectory()) {
          if (!SKIP_DIR.test(e.name)) walk(join(dir, e.name), depth + 1);
        } else if (e.isFile()) files.push(relative(root, join(dir, e.name)).replace(/\\/g, "/"));
      }
    };
    walk(root, 0);
  }
  return files.filter((f) => !f.split("/").slice(0, -1).some((d) => SKIP_DIR.test(d)) && !SKIP_PATH.test(f));
}

const mapFile = (root) => join(root, ".opensoma", "mapa.json");

/**
 * Arma (o actualiza) el mapa. Solo vuelve a leer los archivos que cambiaron desde la última vez.
 * @param {string} root
 * @returns {{ version: number, builtAt: string, files: Record<string, { size: number, mtimeMs: number, lines: number, lang: string|null, kind: string, symbols: { n: string, k: string, l: number }[] }> }}
 */
export function buildMap(root) {
  let prev = null;
  try {
    prev = JSON.parse(readFileSync(mapFile(root), "utf8"));
  } catch {
    /* primera vez */
  }
  const old = prev?.version === VERSION ? prev.files : {};
  const files = {};
  let changed = !prev || prev.version !== VERSION;
  for (const rel of listFiles(root)) {
    let st;
    try {
      st = statSync(join(root, rel));
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    const hit = old[rel];
    if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) {
      files[rel] = hit;
      continue;
    }
    changed = true;
    const lang = LANG[extname(rel).toLowerCase()] ?? (/(^|\/)(Dockerfile|Makefile|Jenkinsfile)$/.test(rel) ? "texto" : null);
    const entry = { size: st.size, mtimeMs: st.mtimeMs, lines: 0, lang, kind: kindOfLang(lang), symbols: [] };
    if (!BINARY.test(rel) && st.size <= MAX_FILE) {
      try {
        const buf = readFileSync(join(root, rel));
        if (!buf.subarray(0, 8000).includes(0)) {
          const text = buf.toString("utf8");
          entry.lines = text.split("\n").length;
          entry.symbols = extractSymbols(text, lang);
        } else entry.kind = "binario";
      } catch {
        /* sin permiso: queda sin detalle */
      }
    } else entry.kind = BINARY.test(rel) ? "binario" : entry.kind;
    files[rel] = entry;
  }
  if (Object.keys(old).length !== Object.keys(files).length) changed = true;
  const map = { version: VERSION, builtAt: changed ? new Date().toISOString() : prev.builtAt, files };
  if (changed) {
    try {
      mkdirSync(dirname(mapFile(root)), { recursive: true });
      writeFileSync(mapFile(root), JSON.stringify(map));
    } catch {
      /* sin escritura: se arma de nuevo la próxima vez */
    }
  }
  return map;
}

const KB = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const NOTABLE = /(^|\/)(README[^/]*|AGENTS\.md|CONTRIBUTING\.md|package\.json|pom\.xml|build\.gradle(\.kts)?|go\.mod|Cargo\.toml|pyproject\.toml|requirements\.txt|composer\.json|Gemfile|docker-compose[^/]*\.ya?ml|compose\.ya?ml|Dockerfile|Makefile|project\.yaml|team\.yaml|\.env\.example|tsconfig\.json|next\.config\.\w+|app\.json)$/i;

/**
 * Vista general (herramienta `mapa`): carpetas con cuántos archivos y de qué tipo, archivos clave y lenguajes.
 * Con `carpeta`, lo mismo dentro de esa carpeta (un nivel más de detalle).
 */
export function overview(map, carpeta = "") {
  const base = String(carpeta ?? "").replace(/\\/g, "/").replace(/^\.?\/+|\/+$/g, "");
  const inside = Object.entries(map.files).filter(([p]) => !base || p === base || p.startsWith(`${base}/`));
  if (!inside.length) return base ? noFolder(map, base) : "El proyecto está vacío.";
  const langs = new Map();
  for (const [, f] of inside) if (f.lang) langs.set(f.lang, (langs.get(f.lang) ?? 0) + 1);
  // Carpetas hasta dos niveles debajo de la base
  const dirs = new Map();
  for (const [p, f] of inside) {
    const rest = (base ? p.slice(base.length + 1) : p).split("/");
    const key = rest.length > 2 ? rest.slice(0, 2).join("/") : rest.length === 2 ? rest[0] : ".";
    const d = dirs.get(key) ?? { files: 0, size: 0, symbols: 0, kinds: new Map() };
    d.files += 1;
    d.size += f.size;
    d.symbols += f.symbols.length;
    d.kinds.set(f.kind, (d.kinds.get(f.kind) ?? 0) + 1);
    dirs.set(key, d);
  }
  const lines = [];
  lines.push(`${base ? `Carpeta ${base}` : "Proyecto"}: ${inside.length} archivos · ${[...langs].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, n]) => `${l} ${n}`).join(", ")}`);
  lines.push("", "Carpetas (archivos · tamaño · qué hay):");
  for (const [d, x] of [...dirs].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 80)) {
    const kinds = [...x.kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(", ");
    lines.push(`  ${d === "." ? "(raíz)" : `${base ? `${base}/` : ""}${d}/`} — ${x.files} · ${KB(x.size)} · ${kinds}`);
  }
  if (dirs.size > 80) lines.push(`  … y ${dirs.size - 80} carpetas más (pedí mapa con una carpeta)`);
  const notable = inside.filter(([p]) => NOTABLE.test(p)).slice(0, 30);
  if (notable.length) {
    lines.push("", "Archivos clave:");
    for (const [p, f] of notable) lines.push(`  ${p} (${f.lines} líneas)`);
  }
  // Los archivos con más definiciones: suelen ser el centro del código
  const central = inside.filter(([, f]) => f.kind === "código" && f.symbols.length).sort((a, b) => b[1].symbols.length - a[1].symbols.length).slice(0, 12);
  if (central.length) {
    lines.push("", "Archivos de código con más definiciones:");
    for (const [p, f] of central) lines.push(`  ${p} — ${f.symbols.length} (${f.symbols.slice(0, 4).map((s) => s.n).join(", ")}${f.symbols.length > 4 ? "…" : ""})`);
  }
  lines.push("", "Para buscar algo: buscar. Para ver qué define un archivo y en qué línea: simbolos. Quién usa un nombre: donde_se_usa.");
  return lines.join("\n");
}

/** Índice de un archivo (herramienta `simbolos`): lo que define, con su línea, para leer solo esa parte. */
export function fileSymbols(map, archivo) {
  const want = String(archivo ?? "").replace(/\\/g, "/").replace(/^\.?\//, "");
  const key = map.files[want] ? want : Object.keys(map.files).find((p) => p.toLowerCase() === want.toLowerCase() || p.toLowerCase().endsWith(`/${want.toLowerCase()}`));
  if (!key) return `No encuentro ${want} en el mapa. Probá con buscar para ubicarlo.`;
  const f = map.files[key];
  if (!f.symbols.length) return `${key}: ${f.lines} líneas, ${KB(f.size)} (${f.kind}). No tiene definiciones reconocibles: leelo por partes.`;
  return [`${key}: ${f.lines} líneas, ${KB(f.size)}. Lo que define (línea · tipo · nombre):`, ...f.symbols.map((s) => `  ${s.l} · ${s.k} · ${s.n}`)].join("\n");
}

/**
 * Búsqueda (herramienta `buscar`): primero nombres definidos y rutas que coinciden, después el texto de los archivos
 * (solo las líneas que coinciden). Devuelve ubicaciones, no archivos enteros.
 */
export function search(root, map, texto, { carpeta = "", max = 30 } = {}) {
  const q = String(texto ?? "").trim();
  if (!q) return "Decime qué buscar (texto).";
  const ql = q.toLowerCase();
  const base = String(carpeta ?? "").replace(/\\/g, "/").replace(/^\.?\/+|\/+$/g, "");
  const files = Object.entries(map.files).filter(([p]) => !base || p.startsWith(`${base}/`));
  if (base && !files.length) return noFolder(map, base);
  const out = [];
  const defs = [];
  for (const [p, f] of files) for (const s of f.symbols) if (s.n.toLowerCase().includes(ql)) defs.push(`  ${p}:${s.l} · ${s.k} · ${s.n}`);
  if (defs.length) out.push(`Definiciones (${defs.length}):`, ...defs.slice(0, 25), ...(defs.length > 25 ? [`  … y ${defs.length - 25} más`] : []));
  const paths = files.filter(([p]) => p.toLowerCase().includes(ql)).map(([p, f]) => `  ${p} (${f.lines} líneas)`);
  if (paths.length) out.push("", `Archivos con ese nombre (${paths.length}):`, ...paths.slice(0, 15));
  const hits = textHits(root, files, (line) => line.toLowerCase().includes(ql), max);
  if (hits.lines.length) out.push("", `Texto (${hits.total}${hits.total > hits.lines.length ? `, se muestran ${hits.lines.length}` : ""}):`, ...hits.lines);
  return out.length ? out.join("\n") : `No encontré «${q}»${base ? ` en ${base}` : ""}.`;
}

/** Quién usa un nombre (herramienta `donde_se_usa`): las líneas que lo nombran como palabra, sin su definición. */
export function usages(root, map, nombre, { max = 40 } = {}) {
  const name = String(nombre ?? "").trim();
  if (!name) return "Decime qué nombre buscar.";
  const re = new RegExp(`(^|[^\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w$]|$)`);
  const definedAt = new Set();
  for (const [p, f] of Object.entries(map.files)) for (const s of f.symbols) if (s.n === name) definedAt.add(`${p}:${s.l}`);
  const files = Object.entries(map.files).filter(([, f]) => f.kind === "código" || f.kind === "documento" || f.kind === "configuración");
  const hits = textHits(root, files, (line, where) => re.test(line) && !definedAt.has(where), max);
  const head = definedAt.size ? `Definido en: ${[...definedAt].join(", ")}` : `No encontré dónde se define «${name}» (puede venir de una dependencia).`;
  if (!hits.lines.length) return `${head}\nNo encontré usos de «${name}».`;
  return [head, `Usos (${hits.total}${hits.total > hits.lines.length ? `, se muestran ${hits.lines.length}` : ""}):`, ...hits.lines].join("\n");
}

/**
 * Dónde se usa un nombre, como datos: [{ path, line, text }] (sin su definición). `cache` (opcional) guarda el
 * contenido leído para varias búsquedas seguidas (ej. el impacto de un cambio busca varios nombres).
 */
export function usageList(root, map, name, { max = 40, exclude = null, cache = null, langs = null } = {}) {
  const re = new RegExp(`(^|[^\\w$])${String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w$]|$)`);
  const definedAt = new Set();
  for (const [p, f] of Object.entries(map.files)) for (const s of f.symbols) if (s.n === name) definedAt.add(`${p}:${s.l}`);
  const out = [];
  for (const [p, f] of Object.entries(map.files)) {
    if (out.length >= max) break;
    if (p === exclude || !["código", "documento", "configuración"].includes(f.kind) || !f.lines || f.size > MAX_FILE) continue;
    if (langs && !langs.has(f.lang)) continue;
    const ls = readLines(root, p, cache);
    for (let i = 0; i < ls.length && out.length < max; i++) if (re.test(ls[i]) && !definedAt.has(`${p}:${i + 1}`)) out.push({ path: p, line: i + 1, text: ls[i].trim().slice(0, 160) });
  }
  return out;
}

function readLines(root, p, cache) {
  if (cache?.has(p)) return cache.get(p);
  let ls = [];
  try {
    ls = readFileSync(join(root, p), "utf8").split(/\r?\n/);
  } catch {
    /* no se pudo leer */
  }
  cache?.set(p, ls);
  return ls;
}

/** Líneas que cumplen `test` en los archivos de texto del mapa (como mucho 3 por archivo y `max` en total). */
function textHits(root, files, test, max) {
  const lines = [];
  let total = 0;
  for (const [p, f] of files) {
    if (f.kind === "binario" || !f.lines || f.size > MAX_FILE) continue;
    let text;
    try {
      text = readFileSync(join(root, p), "utf8");
    } catch {
      continue;
    }
    let inFile = 0;
    const ls = text.split(/\r?\n/);
    for (let i = 0; i < ls.length; i++) {
      if (!test(ls[i], `${p}:${i + 1}`)) continue;
      total += 1;
      if (inFile < 3 && lines.length < max) {
        lines.push(`  ${p}:${i + 1}: ${ls[i].trim().slice(0, 160)}`);
        inFile += 1;
      }
    }
  }
  return { lines, total };
}

/** La carpeta pedida no existe: las que hay (para que el agente no adivine de nuevo). */
function noFolder(map, base) {
  const top = new Map();
  for (const p of Object.keys(map.files)) {
    const parts = p.split("/");
    if (parts.length < 2) continue;
    const k = parts.length > 2 ? parts.slice(0, 2).join("/") : parts[0];
    top.set(k, (top.get(k) ?? 0) + 1);
  }
  const near = [...top.keys()].filter((d) => d.toLowerCase().includes(base.toLowerCase().split("/").pop()));
  return [
    `No hay una carpeta ${base}.`,
    ...(near.length ? [`Parecidas: ${near.join(", ")}`] : []),
    `Carpetas del proyecto: ${[...top].sort((a, b) => a[0].localeCompare(b[0])).map(([d, n]) => `${d}/ (${n})`).join(", ")}`,
  ].join("\n");
}

export const mapExists = (root) => existsSync(mapFile(root));
