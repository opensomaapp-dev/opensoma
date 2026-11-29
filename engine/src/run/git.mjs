import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { CATALOG } from "../tools/catalog.mjs";

/**
 * Git para el orquestador: todo pasa en worktrees propios, nunca en la copia de trabajo del usuario.
 */

/** Config de herramientas que se copia a cada worktree pero nunca se commitea desde una corrida. */
export const TOOL_CONFIG_PATHS = [
  ".claude",
  ".cursor",
  ".kiro",
  ".codex",
  ".agents",
  ".opencode",
  // Copilot: solo lo que genera opensoma (.github/workflows y demás son del proyecto)
  ".github/agents",
  ".github/skills",
  ".mcp.json",
  "opencode.json",
  ".opensoma",
  "AGENTS.md",
  "backlog",
  "team.yaml",
  "project.yaml",
  "packs",
];
// Las carpetas o archivos de MCP de las herramientas del catálogo (.gemini, .qwen, .factory, kilo.json…)
for (const f of CATALOG.map((t) => t.mcp?.file).filter(Boolean)) {
  const top = f.includes("/") ? f.split("/")[0] : f;
  if (!TOOL_CONFIG_PATHS.includes(top)) TOOL_CONFIG_PATHS.push(top);
}

export function git(cwd, args, { allowFail = false } = {}) {
  // Salidas grandes (un status o un diff con miles de archivos): con el límite de Node (1 MB) spawnSync falla con
  // ENOBUFS y la tarea se bloqueaba con "git no disponible"
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true, maxBuffer: 512 * 1024 * 1024 });
  if (r.error) throw new Error(`git no disponible: ${r.error.message}`);
  if (r.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(" ")} falló:\n${(r.stderr || r.stdout).trim()}`);
  }
  return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
}

/**
 * Quién firma los commits de una sesión: la identidad de git de la persona (como si los hubiera hecho ella). Solo si no
 * tiene una configurada, una genérica: sin identidad git no commitea. Antes todo salía como "opensoma
 * <opensoma@localhost>" y el repositorio quedaba lleno de rastros de la herramienta.
 */
export function identityArgs(dir) {
  const get = (k) => git(dir, ["config", k], { allowFail: true }).out.trim();
  const name = get("user.name");
  const email = get("user.email");
  return name && email ? [] : ["-c", `user.name=${name || "equipo"}`, "-c", `user.email=${email || "equipo@localhost"}`];
}

/**
 * Lo último de la rama principal en el repositorio remoto (lo trae antes de mirar). Es de donde arranca una sesión
 * de un frente del proyecto: de lo que ya entregaron las otras PCs, no de donde haya quedado parada esta carpeta.
 * @returns {{ branch: string, ref: string }|null}  ej. { branch: "main", ref: "origin/main" }; null si no hay remoto
 *   o no se pudo saber cuál es su rama principal
 */
export function freshRemoteBase(root) {
  const names = git(root, ["remote"], { allowFail: true }).out.split(/\r?\n/).filter(Boolean);
  if (!names.length) return null;
  const remote = names.includes("origin") ? "origin" : names.sort()[0];
  // Sin terminal y con tope de tiempo: si el remoto pide una clave o no responde, se sigue con lo que ya se tenía
  spawnSync("git", ["fetch", "--no-tags", remote], { cwd: root, encoding: "utf8", windowsHide: true, timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  const head = git(root, ["symbolic-ref", "--quiet", "--short", `refs/remotes/${remote}/HEAD`], { allowFail: true });
  for (const ref of [head.ok ? head.out : null, `${remote}/main`, `${remote}/master`].filter(Boolean)) {
    if (git(root, ["rev-parse", "--verify", "--quiet", `refs/remotes/${ref}^{commit}`], { allowFail: true }).ok) return { branch: ref.slice(remote.length + 1), ref };
  }
  return null;
}

/** ¿Está el commit `sha` en esta copia? Si no, lo baja del remoto (todas sus ramas). true si quedó. */
export function fetchCommit(root, sha) {
  const has = () => git(root, ["cat-file", "-e", `${sha}^{commit}`], { allowFail: true }).ok;
  if (has()) return true;
  const names = git(root, ["remote"], { allowFail: true }).out.split(/\r?\n/).filter(Boolean);
  for (const remote of names.includes("origin") ? ["origin", ...names.filter((n) => n !== "origin")] : names) {
    spawnSync("git", ["fetch", "--no-tags", remote], { cwd: root, encoding: "utf8", windowsHide: true, timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    if (has()) return true;
  }
  return false;
}

export function assertGitRepo(root) {
  const r = git(root, ["rev-parse", "--show-toplevel"], { allowFail: true });
  if (!r.ok) throw new Error(`${root} no es un repositorio git. Las sesiones trabajan con ramas y worktrees.`);
  const head = git(root, ["rev-parse", "--verify", "HEAD"], { allowFail: true });
  if (!head.ok) throw new Error("El repositorio no tiene commits todavía. Hacé un commit inicial.");
}

export function currentBranch(root) {
  return git(root, ["rev-parse", "--abbrev-ref", "HEAD"]).out;
}

/** Crea (o reutiliza) un worktree en `dir` con la rama `branch` partiendo de `from`. */
/**
 * Lo compilado y las cachés de dependencias no se agregan nunca (ni se listan en `git status`): se anotan en el
 * `info/exclude` del repositorio, que vale para todas sus copias de trabajo y no toca el .gitignore del proyecto
 * (solo afecta a archivos sin seguimiento: lo que el proyecto ya versiona sigue igual). Sin esto, una caché de
 * miles de archivos hacía lentísimo cada guardado.
 */
export function ensureRunExcludes(dir) {
  const common = git(dir, ["rev-parse", "--git-common-dir"], { allowFail: true });
  if (!common.ok || !common.out) return;
  const file = join(isAbsolute(common.out) ? common.out : join(dir, common.out), "info", "exclude");
  const start = "# >>> opensoma: compilados y cachés (no se agregan desde una sesión) >>>";
  let text = "";
  try {
    text = existsSync(file) ? readFileSync(file, "utf8") : "";
  } catch {
    return;
  }
  if (text.includes(start)) return;
  const dirs = BUILD_OUTPUT_GLOBS.filter((g) => g.endsWith("/**")).map((g) => g.replace(/^\*\*\//, "").replace(/\/\*\*$/, "/"));
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${text.replace(/\s*$/, text ? "\n" : "")}${start}\n${dirs.join("\n")}\n# <<< opensoma <<<\n`);
  } catch {
    /* sin permiso: queda el filtro de commitAll */
  }
}

export function ensureWorktree(root, dir, branch, from) {
  ensureRunExcludes(root);
  if (existsSync(dir)) return;
  const exists = git(root, ["rev-parse", "--verify", `refs/heads/${branch}`], { allowFail: true }).ok;
  const args = exists ? ["worktree", "add", dir, branch] : ["worktree", "add", "-b", branch, dir, from];
  git(root, args);
}

export function removeWorktree(root, dir) {
  git(root, ["worktree", "remove", "--force", dir], { allowFail: true });
}

/**
 * Resultados de compilación y dependencias: nunca se commitean desde una corrida,
 * aunque el proyecto no tenga .gitignore (Maven, Gradle, Node, Python, .NET…).
 */
export const BUILD_OUTPUT_GLOBS = [
  "**/target/**",
  "**/build/**",
  "**/out/**",
  "**/dist/**",
  "**/.gradle/**",
  // Cachés de dependencias que un agente puede crear dentro del proyecto (ej. mvn -Dmaven.repo.local=.m2-local)
  "**/.m2/**",
  "**/.m2-*/**",
  "**/.npm/**",
  "**/.pnpm-store/**",
  "**/.yarn/cache/**",
  "**/.pytest_cache/**",
  "**/.mypy_cache/**",
  "**/.tox/**",
  "**/.turbo/**",
  "**/node_modules/**",
  "**/.next/**",
  "**/__pycache__/**",
  "**/.venv/**",
  "**/bin/Debug/**",
  "**/bin/Release/**",
  "**/obj/**",
  "**/*.class",
  "**/*.jar",
  "**/*.war",
  "**/*.log",
];

/** Archivos más grandes que esto no se commitean (binarios, dumps, artefactos). */
const MAX_COMMIT_FILE_BYTES = 5 * 1024 * 1024;

/** Commitea lo que hizo un agente, sin config de herramientas ni resultados de compilación. Devuelve true si hubo cambios. */
export function commitAll(dir, message) {
  // Se agrega todo (git saltea solo lo del .gitignore) y después se saca la config de soma y lo compilado.
  // No se usa `add -- :(exclude)…`: si esas rutas están en el .gitignore, git falla con "paths are ignored".
  const keepOut = [
    ...TOOL_CONFIG_PATHS,
    ...TOOL_CONFIG_PATHS.map((p) => `:(glob)**/${p}/**`),
    ...BUILD_OUTPUT_GLOBS.map((g) => `:(glob)${g}`),
  ];
  git(dir, ["add", "-A", "--", "."]);
  git(dir, ["reset", "-q", "--", ...keepOut], { allowFail: true });
  stageRemovedBuildOutput(dir);

  // Red de seguridad: sacar del commit cualquier archivo enorme que se haya colado
  const staged = git(dir, ["diff", "--cached", "--name-only", "--diff-filter=AM", "-z"], { allowFail: true }).out;
  for (const rel of staged.split("\0").filter(Boolean)) {
    try {
      if (statSync(join(dir, rel)).size > MAX_COMMIT_FILE_BYTES) git(dir, ["reset", "-q", "--", rel], { allowFail: true });
    } catch {
      /* borrado entre medio */
    }
  }

  const nothing = git(dir, ["diff", "--cached", "--quiet"], { allowFail: true });
  if (nothing.ok) return false;
  git(dir, [...identityArgs(dir), "commit", "-q", "--no-verify", "-m", message]);
  return true;
}

/**
 * Lo compilado y las cachés quedan afuera del commit, pero si ya estaban en el repositorio (ej. un .m2-local que se
 * commiteó antes de excluirlo) y el agente los borró, el borrado sí se guarda. Si no, siguen en git para siempre y
 * el agente intenta sacarlos con `git rm --cached`, que el sandbox de Codex no le deja (.git es de solo lectura).
 * Van de a tandas: pueden ser miles y la línea de comandos de Windows tiene un límite.
 */
function stageRemovedBuildOutput(dir) {
  const globs = BUILD_OUTPUT_GLOBS.map((g) => `:(glob)${g}`);
  const removed = git(dir, ["diff", "--name-only", "--diff-filter=D", "-z", "--", ...globs], { allowFail: true }).out;
  const files = removed.split("\0").filter(Boolean);
  for (let i = 0; i < files.length; i += 200) {
    git(dir, ["rm", "--cached", "-q", "--ignore-unmatch", "--", ...files.slice(i, i + 200).map((f) => `:(top)${f}`)], { allowFail: true });
  }
}

/** Diff de la rama respecto de su base (para el reviewer). */
export function diffAgainst(dir, base) {
  return git(dir, ["diff", `${base}...HEAD`, "--stat", "--patch", "--no-color"], { allowFail: true }).out;
}

export function headSha(dir) {
  return git(dir, ["rev-parse", "HEAD"]).out;
}

/** Vuelve la rama de `dir` al commit `sha` (deshace un merge que rompió la verificación). */
export function resetTo(dir, sha, { keepLocal = false } = {}) {
  if (!keepLocal) return void git(dir, ["reset", "--hard", "-q", sha]);
  // Carpeta del usuario: nunca se pisan sus cambios sin commitear. Si --keep no puede, se revierte el merge.
  if (git(dir, ["reset", "--keep", "-q", sha], { allowFail: true }).ok) return;
  git(dir, [...identityArgs(dir), "revert", "--no-edit", "-m", "1", "HEAD"], { allowFail: true });
}

/**
 * Trae `branch` a la copia `dir` DEJANDO los conflictos marcados (<<<<<<< ======= >>>>>>>) para que un
 * agente los resuelva; el siguiente commitAll cierra el merge. Si falla por otra cosa, aborta.
 * @returns {{ ok: true } | { ok: false, conflicts: string[], detail: string }}
 */
export function mergeForResolution(dir, branch, message, { regenerable = [] } = {}) {
  const r = git(
    dir,
    [...identityArgs(dir), "merge", "--no-ff", "--no-verify", "-m", message, branch],
    { allowFail: true },
  );
  if (r.ok) return { ok: true };
  // Archivos que regenera la verificación (ej. un openapi.json generado): se queda lo ya integrado y la
  // verificación los vuelve a generar; no hace falta que nadie los combine a mano
  const auto = resolveRegenerable(dir, regenerable, "--theirs", message);
  if (auto) return { ok: true, autoResolved: auto };
  const conflicts = git(dir, ["diff", "--name-only", "--diff-filter=U", "--relative"], { allowFail: true }).out.split("\n").filter(Boolean);
  if (!conflicts.length) git(dir, ["merge", "--abort"], { allowFail: true });
  return { ok: false, conflicts, detail: r.out || r.err };
}

/**
 * ¿Quien resolvió un merge a medias (ver mergeForResolution) solo juntó las dos versiones? Cada archivo en conflicto
 * quedó sin marcadores y con todas las líneas de los dos lados, y no tocó ningún otro archivo. Vale para cualquier tipo
 * de archivo (un README, un contrato, un brief). Si ya hizo `git add` o commit, las dos versiones no están más para
 * comparar: devuelve false y la tarea sigue su recorrido completo.
 * @param {string} dir
 * @param {string[]} conflicts  rutas relativas a dir, como las devuelve mergeForResolution
 */
export function onlyCombined(dir, conflicts) {
  if (!conflicts?.length) return false;
  if (!git(dir, ["rev-parse", "-q", "--verify", "MERGE_HEAD"], { allowFail: true }).ok) return false;
  // La config de las herramientas está en la copia pero nunca se commitea: no cuenta como algo que tocó
  const own = (f) => TOOL_CONFIG_PATHS.some((p) => f === p || f.startsWith(`${p}/`));
  const edited = [
    ...git(dir, ["diff", "--name-only", "--relative"], { allowFail: true }).out.split("\n"),
    ...git(dir, ["ls-files", "--others", "--exclude-standard"], { allowFail: true }).out.split("\n"),
  ]
    .map((f) => f.trim())
    .filter((f) => f && !own(f));
  const set = new Set(conflicts);
  if (edited.some((f) => !set.has(f))) return false;
  const lines = (s) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const f of conflicts) {
    const ours = git(dir, ["show", `:2:./${f}`], { allowFail: true });
    const theirs = git(dir, ["show", `:3:./${f}`], { allowFail: true });
    if (!ours.ok || !theirs.ok) return false;
    let text;
    try {
      text = readFileSync(join(dir, f), "utf8");
    } catch {
      return false;
    }
    // Solo <<<<<<< y >>>>>>>: una línea de ======= puede ser un título subrayado de Markdown
    if (/^(<<<<<<<|>>>>>>>)( |$)/m.test(text)) return false;
    const have = new Set(lines(text));
    if (![...lines(ours.out), ...lines(theirs.out)].every((l) => have.has(l))) return false;
  }
  return true;
}

/**
 * Un merge a medias cuyos conflictos están todos en archivos que regenera la verificación: se elige una de las dos
 * versiones (`side`: --ours / --theirs) y se termina el merge. Devuelve los archivos resueltos, o null si hay algún
 * conflicto en otro archivo (ese lo resuelve una persona o un agente). Rutas desde la raíz del repositorio.
 */
function resolveRegenerable(dir, regenerable, side, message) {
  if (!regenerable?.length) return null;
  const conflicts = git(dir, ["diff", "--name-only", "--diff-filter=U"], { allowFail: true }).out.split("\n").map((x) => x.trim()).filter(Boolean);
  const set = new Set(regenerable);
  if (!conflicts.length || !conflicts.every((f) => set.has(f))) return null;
  for (const f of conflicts) {
    git(dir, ["checkout", side, "--", `:(top)${f}`], { allowFail: true });
    git(dir, ["add", "--", `:(top)${f}`], { allowFail: true });
  }
  const done = git(dir, [...identityArgs(dir), "commit", "-q", "--no-verify", "-m", message], { allowFail: true });
  return done.ok ? conflicts : null;
}

/**
 * Archivos que frenan un merge sin ser un conflicto: cambios sin guardar (o archivos nuevos sin seguimiento) en la
 * carpeta donde se integra, que el merge pisaría. Git los lista con sangría después de "would be overwritten by merge".
 * Rutas desde la raíz del repositorio.
 * @returns {string[]}
 */
export function mergeBlockers(output) {
  const files = [];
  let inList = false;
  for (const line of String(output ?? "").split(/\r?\n/)) {
    if (/would be overwritten by (merge|checkout)/i.test(line)) {
      inList = true;
      continue;
    }
    if (inList && /^\s+\S/.test(line)) files.push(line.trim());
    else if (inList) inList = false;
  }
  return [...new Set(files)];
}

/**
 * Mergea `branch` en el worktree `dir`. Si falla aborta y devuelve el detalle; `blockers`: archivos sin guardar en
 * `dir` que frenaron el merge (no es un conflicto entre tareas: no lo resuelve el dev).
 * @returns {{ ok: true } | { ok: false, detail: string, blockers: string[] }}
 */
export function mergeBranch(dir, branch, message, { regenerable = [] } = {}) {
  const r = git(
    dir,
    [...identityArgs(dir), "merge", "--no-ff", "--no-verify", "-m", message, branch],
    { allowFail: true },
  );
  if (r.ok) return { ok: true };
  const auto = resolveRegenerable(dir, regenerable, "--ours", message);
  if (auto) return { ok: true, autoResolved: auto };
  const detail = [r.out, r.err].filter(Boolean).join("\n");
  git(dir, ["merge", "--abort"], { allowFail: true });
  return { ok: false, detail, blockers: mergeBlockers(detail) };
}

/**
 * Archivos que git ve "modificados" pero sin cambio de contenido (solo finales de línea CRLF/LF o fecha): igual
 * frenan un merge. Se vuelven a sacar del repositorio; como el contenido es el mismo, no se pierde nada.
 * Devuelve los que restauró.
 */
export function restoreUnchanged(dir, files) {
  const done = [];
  for (const f of files) {
    const same = git(dir, ["diff", "--quiet", "HEAD", "--", `:(top)${f}`], { allowFail: true });
    const tracked = git(dir, ["ls-files", "--error-unmatch", "--", `:(top)${f}`], { allowFail: true });
    if (!same.ok || !tracked.ok) continue;
    if (git(dir, ["checkout", "-q", "HEAD", "--", `:(top)${f}`], { allowFail: true }).ok) done.push(f);
  }
  return done;
}

/** Archivos con seguimiento cambiados y sin guardar bajo `dir` (rutas desde la raíz del repositorio). */
export function dirtyTracked(dir) {
  return git(dir, ["diff", "--name-only", "HEAD", "--", "."], { allowFail: true }).out.split("\n").map((x) => x.trim()).filter(Boolean);
}

/**
 * Guarda solo esos archivos (rutas desde la raíz del repositorio), sin config de soma ni resultados de compilación.
 * Devuelve true si hubo algo para guardar.
 */
export function commitFiles(dir, files, message) {
  const keep = files.filter((f) => !TOOL_CONFIG_PATHS.some((p) => f === p || f.startsWith(`${p}/`) || f.includes(`/${p}/`) || f.endsWith(`/${p}`)));
  if (!keep.length) return false;
  git(dir, ["add", "-A", "--", ...keep.map((f) => `:(top)${f}`)], { allowFail: true });
  const nothing = git(dir, ["diff", "--cached", "--quiet"], { allowFail: true });
  if (nothing.ok) return false;
  git(dir, [...identityArgs(dir), "commit", "-q", "--no-verify", "-m", message]);
  return true;
}
