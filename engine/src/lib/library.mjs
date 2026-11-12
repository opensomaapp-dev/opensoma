import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Biblioteca de opensoma en el proyecto: plantillas de agentes del framework, skills y rules (del framework y de
 * los packs), equipos de los packs y training-bindings. Es de opensoma, no de ninguna herramienta: cada
 * herramienta recibe en su carpeta (.claude, .codex, .cursor, .kiro, .opencode) solo los agentes del equipo que
 * trabajan en ella y las skills de esos roles.
 *
 * Antes vivía en .opencode/ (opensoma nació sobre OpenCode); esos proyectos se migran solos.
 */
export const LIBRARY = ".opensoma/library";

/** Ruta de la biblioteca (o de la vieja en .opencode/ si el proyecto todavía no se migró). */
export function libraryDir(projectRoot) {
  const lib = join(projectRoot, LIBRARY);
  if (existsSync(lib)) return lib;
  return isLegacyLibrary(projectRoot) ? join(projectRoot, ".opencode") : lib;
}

/** Ruta relativa al proyecto (para mostrar o referenciar desde los agentes). */
export function libraryRel(projectRoot) {
  return existsSync(join(projectRoot, LIBRARY)) || !isLegacyLibrary(projectRoot) ? LIBRARY : ".opencode";
}

function isLegacyLibrary(projectRoot) {
  const oc = join(projectRoot, ".opencode");
  return existsSync(join(oc, "training-bindings.json")) || existsSync(join(oc, "agents", "delivery-orchestrator.md")) || existsSync(join(oc, "FRAMEWORK.md"));
}

/**
 * Proyecto con la biblioteca vieja en .opencode/: la mueve a .opensoma/library y deja en .opencode/ solo lo de
 * OpenCode (sus agentes team-*, plugins). Saca de opencode.json lo que apuntaba a la biblioteca vieja.
 * @returns {boolean} true si migró
 */
export function migrateLegacyLibrary(projectRoot) {
  const lib = join(projectRoot, LIBRARY);
  const oc = join(projectRoot, ".opencode");
  if (existsSync(lib) || !isLegacyLibrary(projectRoot)) return false;
  mkdirSync(lib, { recursive: true });
  const move = (rel) => {
    const from = join(oc, rel);
    if (!existsSync(from)) return;
    const to = join(lib, rel);
    try {
      renameSync(from, to);
    } catch {
      // Otro disco o archivo en uso: copiar y borrar
      cpSync(from, to, { recursive: true });
      rmSync(from, { recursive: true, force: true });
    }
  };
  for (const rel of ["skills", "rules", "commands", "teams", "training-bindings.json", ".opensoma-pack", "FRAMEWORK.md", "README.md", "skillforge.json"]) move(rel);
  // Agentes: las plantillas del framework a la biblioteca; los del equipo (team-*) quedan para OpenCode
  const agents = join(oc, "agents");
  if (existsSync(agents)) {
    mkdirSync(join(lib, "agents"), { recursive: true });
    for (const f of readdirSync(agents)) if (!f.startsWith("team-")) move(join("agents", f));
  }
  // opencode.json: fuera las reglas de la biblioteca vieja y los agentes del framework
  const cfgPath = join(projectRoot, "opencode.json");
  if (existsSync(cfgPath)) {
    try {
      const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
      if (Array.isArray(cfg.instructions)) cfg.instructions = cfg.instructions.filter((i) => !/^\.opencode\/rules\//.test(String(i).replace(/\\/g, "/")));
      if (cfg.instructions?.length === 0) delete cfg.instructions;
      const builtIn = new Set(["plan", "build", "general", "explore"]);
      for (const name of Object.keys(cfg.agent ?? {})) if (!builtIn.has(name) && !name.startsWith("team-")) delete cfg.agent[name];
      writeFileSync(cfgPath, `${JSON.stringify(cfg, null, 2)}\n`);
    } catch {
      /* opencode.json del usuario que no es JSON válido: no se toca */
    }
  }
  return true;
}
