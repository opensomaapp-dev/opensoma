import { resolve, join } from "node:path";
import {
  assertGitRepo,
  commitAll,
  commitFiles,
  dirtyTracked,
  restoreUnchanged,
  currentBranch,
  diffAgainst,
  ensureWorktree,
  freshRemoteBase,
  fetchCommit,
  git,
  headSha,
  mergeBranch,
  mergeForResolution,
  onlyCombined,
  removeWorktree,
  resetTo,
  TOOL_CONFIG_PATHS,
} from "../git.mjs";
import * as versions from "./versions.mjs";

/**
 * Espacio de trabajo de una corrida: dónde escribe el equipo y cómo se guarda y se deshace lo que hace cada paso.
 * El motor no sabe de git: le pide estas operaciones a un proveedor.
 *
 *  - git:     el proyecto es un repositorio. Cada corrida en su rama, un commit por paso, copias en paralelo
 *             (worktrees) y merges. Es lo que usan los equipos de software.
 *  - carpeta: cualquier carpeta, sin git. opensoma guarda versiones propias de los archivos (.opensoma/versions)
 *             para ver qué cambió y volver atrás. Las tareas van de a una (no hay copias en paralelo).
 *
 * Se elige con `versioning:` en team.yaml (git | carpeta); si no se indica, git cuando la carpeta es un
 * repositorio con commits y carpeta si no.
 */

/** @returns {"git"|"carpeta"} */
export function chooseKind(projectRoot, wanted = null) {
  if (wanted === "git" || wanted === "carpeta") return wanted;
  try {
    return git(projectRoot, ["rev-parse", "--verify", "HEAD"], { allowFail: true }).ok ? "git" : "carpeta";
  } catch {
    return "carpeta"; // git no está instalado
  }
}

/**
 * @param {string} projectRoot
 * @param {"git"|"carpeta"} kind
 */
export function createWorkspace(projectRoot, kind) {
  return kind === "git" ? gitWorkspace(projectRoot) : folderWorkspace(projectRoot);
}

// ─── git ─────────────────────────────────────────────────────────────────────

function gitWorkspace(projectRoot) {
  let sub = null;
  const subdir = () => {
    if (sub === null) {
      // --show-prefix y no --show-toplevel: en Windows las rutas cortas (PC-LAP~1) no se comparan bien
      sub = git(projectRoot, ["rev-parse", "--show-prefix"], { allowFail: true }).out.replace(/[\\/]+$/, "");
    }
    return sub;
  };
  return {
    kind: "git",
    supportsCopies: true,
    check: () => assertGitRepo(projectRoot),
    assertClean: () => assertCleanProject(projectRoot),
    /**
     * Cambios que había sin guardar al empezar: se guardan como primer commit de la corrida (en su rama, si tiene).
     * Así el equipo arranca desde lo que había en la carpeta y nadie tiene que hacer commits a mano.
     * @returns {number} cuántos cambios se guardaron
     */
    savePending: (message) => {
      const n = projectChanges(projectRoot).length;
      if (n) commitAll(projectRoot, message);
      return n;
    },
    /** Rama actual (de la que parte la corrida). */
    currentRef: () => currentBranch(projectRoot),
    /** La corrida trabaja en su propia rama, en la misma carpeta. */
    startBranch: (name) => void git(projectRoot, ["checkout", "-q", "-b", name]),
    /** Lo último de la rama principal del repositorio remoto (null si no hay remoto). */
    freshBase: () => freshRemoteBase(projectRoot),
    /**
     * Baja del remoto lo que haga falta para tener un commit (la rama que prestó otra oficina): true si quedó. Sin
     * terminal y con tope de tiempo, como `freshBase`.
     */
    fetchCommit: (sha) => fetchCommit(projectRoot, sha),
    /**
     * La rama de la corrida, partiendo de otra referencia (lo último del remoto). Lo que haya sin guardar en la carpeta
     * viaja con el cambio de rama; si choca con lo que trae esa referencia, git no cambia nada y avisa.
     * Sin seguimiento: que un `git push` de la sesión no apunte a la rama principal.
     */
    startBranchFrom: (name, ref) => void git(projectRoot, ["checkout", "-q", "--no-track", "-b", name, ref]),
    /** Antes de seguir una corrida: volver a su rama si el usuario se cambió. */
    ensureOn: (branch) => {
      if (currentBranch(projectRoot) === branch) return;
      assertCleanProject(projectRoot);
      git(projectRoot, ["checkout", "-q", branch]);
    },
    head: (dir) => headSha(dir),
    save: (dir, message) => commitAll(dir, message),
    resetTo: (dir, ref, opts) => resetTo(dir, ref, opts),
    diffSince: (dir, ref) => diffAgainst(dir, ref),
    /** Lo que se está escribiendo y todavía no se guardó (cambios y archivos nuevos). */
    pending: (dir) => {
      const working = git(dir, ["diff", "HEAD", "--no-color", "--", "."], { allowFail: true }).out;
      const untracked = git(dir, ["ls-files", "--others", "--exclude-standard", "--", "."], { allowFail: true })
        .out.split("\n")
        .filter(Boolean);
      return { working, untracked };
    },
    subdir,
    cwdIn: (root) => (subdir() ? join(root, subdir()) : root),
    rootOf: (cwd) => (subdir() ? resolve(cwd, ...subdir().split(/[\\/]/).filter(Boolean).map(() => "..")) : cwd),
    prepareCopy: (root, branch, from) => ensureWorktree(projectRoot, root, branch, from),
    removeCopy: (root, branch) => {
      removeWorktree(projectRoot, root);
      if (branch) git(projectRoot, ["branch", "-D", branch], { allowFail: true });
    },
    pruneCopies: () => void git(projectRoot, ["worktree", "prune"], { allowFail: true }),
    // opts.regenerable: archivos que regenera la verificación (sus conflictos se resuelven solos)
    merge: (dir, branch, message, opts) => mergeBranch(dir, branch, message, opts),
    mergeForResolution: (dir, branch, message, opts) => mergeForResolution(dir, branch, message, opts),
    onlyCombined: (dir, files) => onlyCombined(dir, files),
    // Ramas de GitHub que una tarea pide integrar (ej. la de un PR): sin red o sin remoto sigue con las locales
    fetch: (dir) => void git(dir, ["fetch", "--quiet", "--all", "--prune"], { allowFail: true }),
    // ¿Lo de `ref` ya está en la rama de esta carpeta?
    contains: (dir, ref) => git(dir, ["merge-base", "--is-ancestor", ref, "HEAD"], { allowFail: true }).ok,
    // Archivos que cambiaron desde un commit, guardados o no (rutas desde la raíz del repositorio)
    changedSince: (dir, ref) => {
      if (!ref) return [];
      const out = (args) => git(dir, args, { allowFail: true }).out.split("\n").map((f) => f.trim()).filter(Boolean);
      // La config de opensoma y de las herramientas (team.yaml, .claude/…) está en la carpeta pero no es trabajo
      const own = (f) => TOOL_CONFIG_PATHS.some((p) => f === p || f.startsWith(`${p}/`));
      return [...new Set([...out(["diff", "--name-only", ref]), ...out(["ls-files", "--others", "--exclude-standard", "--full-name"])])].filter((f) => !own(f));
    },
    /** Archivos con seguimiento cambiados sin guardar (rutas desde la raíz del repositorio). */
    dirty: (dir) => dirtyTracked(dir),
    /** Guardar solo esos archivos. */
    saveFiles: (dir, files, message) => commitFiles(dir, files, message),
    /** Restaurar los que figuran modificados sin cambio de contenido (finales de línea). */
    restoreUnchanged: (dir, files) => restoreUnchanged(dir, files),
    /** Cómo seguir después de la corrida (para el informe). */
    nextSteps: (state) => gitNextSteps(state),
  };
}

/**
 * El equipo escribe en la carpeta del usuario, así que no puede haber cambios sin commitear (se mezclarían con
 * los del equipo). La config de opensoma no cuenta.
 */
export function assertCleanProject(projectRoot) {
  const changes = projectChanges(projectRoot);
  if (!changes.length) return;
  const list = (items) =>
    items.slice(0, 6).map((c) => `    ${c.path}`).join("\n") + (items.length > 6 ? `\n    … y ${items.length - 6} más` : "");
  // Solo se usa al volver a la rama de una corrida (el usuario se cambió de rama y dejó cambios en la otra)
  throw new Error(
    `Para seguir la corrida hay que volver a su rama, pero la rama en la que estás tiene ${changes.length} cambio(s) sin guardar:\n` +
      list(changes) +
      "\n  Guardalos o descartalos en tu herramienta de git y retomá la corrida.",
  );
}

/**
 * Cambios sin guardar (en git) dentro de la carpeta del proyecto, sin contar la config de opensoma.
 * @returns {{ code: string, path: string }[]}
 */
export function projectChanges(projectRoot) {
  const ignore = [...TOOL_CONFIG_PATHS, "team.yaml", ".gitignore"].map((p) => `:(exclude)${p}`);
  // -c status.relativePaths: rutas relativas a la carpeta del proyecto aunque el repo empiece más arriba
  const r = git(projectRoot, ["-c", "status.relativePaths=true", "status", "--porcelain", "--untracked-files=normal", "--", ".", ...ignore], {
    allowFail: true,
  });
  // git status --porcelain muestra rutas desde la raíz del repo: se recortan a la carpeta del proyecto
  const prefix = git(projectRoot, ["rev-parse", "--show-prefix"], { allowFail: true }).out;
  const changes = r.out
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^\s*(\S{1,2})\s+(.+)$/);
      const path = (m?.[2] ?? l).replace(/^"|"$/g, "");
      return { code: m?.[1] ?? "?", path: prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path };
    });
  return changes;
}

function gitNextSteps(state) {
  if (state.mode === "worktrees") {
    return [
      "```bash",
      `git diff ${state.baseBranch}...${state.branch}   # revisar los cambios`,
      `git merge ${state.branch}                         # integrarlos a ${state.baseBranch}`,
      "```",
      "",
      `Copia con todo integrado: \`${state.integrationDir}\``,
    ];
  }
  if (state.branch !== state.baseBranch) {
    return [
      `El trabajo ya está en tu proyecto (\`${state.projectRoot}\`), en la rama \`${state.branch}\` (un commit por cada paso del equipo). ` +
        `\`${state.baseBranch}\` quedó intacta.`,
      "",
      "```bash",
      `git log --oneline ${state.baseBranch}..${state.branch}   # qué hizo el equipo, paso a paso`,
      `git diff ${state.baseBranch}...${state.branch}           # todos los cambios`,
      `git checkout ${state.baseBranch} && git merge ${state.branch}   # integrarlo`,
      "```",
    ];
  }
  return [
    `El trabajo ya está en tu proyecto (\`${state.projectRoot}\`), rama \`${state.branch}\`: un commit por cada paso del equipo.`,
    "",
    "```bash",
    `git log --oneline ${state.startSha.slice(0, 8)}..HEAD   # qué hizo el equipo, paso a paso`,
    `git diff ${state.startSha.slice(0, 8)}..HEAD            # todos los cambios`,
    `git reset --hard ${state.startSha.slice(0, 8)}          # deshacer todo lo de esta corrida`,
    "```",
  ];
}

// ─── carpeta (sin git) ───────────────────────────────────────────────────────

function folderWorkspace(projectRoot) {
  const noCopies = () => {
    throw new Error("Sin git no hay copias en paralelo: las tareas se hacen de a una en la carpeta del proyecto.");
  };
  return {
    kind: "carpeta",
    supportsCopies: false,
    check: () => {},
    // Sin git no se distingue lo tuyo de lo del equipo: se guarda una versión al empezar para poder volver
    assertClean: () => {},
    // Sin git: la primera versión de la corrida ya guarda la carpeta tal cual estaba
    savePending: () => 0,
    currentRef: () => null,
    startBranch: () => {},
    freshBase: () => null,
    fetchCommit: () => false,
    startBranchFrom: () => {},
    ensureOn: () => {},
    head: () => versions.head(projectRoot) ?? versions.save(projectRoot, "inicio").id,
    save: (_dir, message) => versions.save(projectRoot, message).changed,
    resetTo: (_dir, ref) => versions.restore(projectRoot, ref),
    diffSince: (_dir, ref) => versions.diff(projectRoot, ref),
    pending: () => {
      const from = versions.head(projectRoot);
      return { working: from ? versions.diff(projectRoot, from) : "", untracked: [] };
    },
    subdir: () => "",
    cwdIn: (root) => root,
    rootOf: (cwd) => cwd,
    prepareCopy: noCopies,
    removeCopy: () => {},
    pruneCopies: () => {},
    merge: noCopies,
    mergeForResolution: noCopies,
    onlyCombined: () => false,
    fetch: () => {},
    contains: () => true,
    changedSince: () => [],
    // Sin git: lo que cambia la verificación queda en la próxima versión que guarda opensoma
    dirty: () => [],
    saveFiles: () => false,
    restoreUnchanged: () => [],
    nextSteps: (state) => [
      `El trabajo ya está en tu carpeta (\`${state.projectRoot}\`). opensoma guardó una versión por cada paso del equipo:`,
      "lo que hizo cada paso se ve en la sesión → **Revisión**.",
    ],
  };
}
