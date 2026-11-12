import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { TEAM_FILE, buildTeam, installTeam, loadTeam, projectContext } from "../team/build.mjs";
import { libraryDir } from "../lib/library.mjs";

/**
 * Ensayo de una propuesta: antes de mostrarla, se instala en una **copia** del proyecto (su biblioteca, sus packs y
 * sus equipos; sin el código) y se compila todo junto, como lo haría "Instalar". Valida lo que el team.yaml solo no
 * muestra:
 *  - que compile con los packs y equipos que ya hay (avisos nuevos del build);
 *  - que cada equipo nuevo reciba **sus** skills: si una se llama como otra del proyecto o de un pack, el equipo
 *    recibiría la otra sin que nadie se entere;
 *  - que no cambie lo que se genera para los equipos que ya existían.
 * El proyecto real no se toca. Lo que encuentra vuelve al arquitecto como cualquier otro problema.
 */

/** Carpetas donde cada herramienta recibe agentes y skills generados. */
const TOOL_DIRS = [".claude", ".codex", ".cursor", ".github", ".kiro", ".agents", ".opencode", ".kilo"];

/** Lo generado que importa comparar: instrucciones de agentes y skills (los JSON de configuración se combinan). */
function snapshot(root) {
  const out = new Map();
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (/\.md$/i.test(e)) out.set(relative(root, p).replace(/\\/g, "/"), readFileSync(p, "utf8"));
    }
  };
  for (const d of TOOL_DIRS) walk(join(root, d));
  return out;
}

/** Contenido de una skill sin su `name:` (se reescribe si la instalación le pone el pack adelante). */
const skillBody = (text) => String(text ?? "").replace(/\r\n/g, "\n").replace(/^name:.*$/m, "").trim();

/**
 * @param {string} projectRoot
 * @param {string} dir  carpeta de la propuesta
 * @param {string[]} files  equipos de la propuesta (rutas relativas a dir)
 * @param {{ frameworkPackRoot?: string|null }} [opts]
 * @returns {{ problems: string[], warnings: string[] }}
 */
export function rehearseProposal(projectRoot, dir, files, { frameworkPackRoot = null } = {}) {
  const problems = [];
  const warnings = [];
  const tmp = mkdtempSync(join(tmpdir(), "osm-ensayo-"));
  try {
    // La copia: biblioteca (packs, skills, reglas), equipos y datos del proyecto; el código no hace falta
    for (const rel of [join(".opensoma", "library"), join(".opensoma", "equipos"), TEAM_FILE, "project.yaml"]) {
      const src = join(projectRoot, rel);
      if (existsSync(src)) cpSync(src, join(tmp, rel), { recursive: true });
    }
    // installedTools: null → todas las herramientas (el resultado no depende de lo instalado en esta PC)
    const build = () => buildTeam(tmp, { frameworkPackRoot, force: true, installedTools: null });
    const before = existsSync(join(tmp, TEAM_FILE)) ? build() : { warnings: [] };
    const generated = snapshot(tmp);

    // Instalar como lo hace applyProposal
    const lib = libraryDir(tmp);
    for (const kind of ["skills", "rules"]) {
      if (!existsSync(join(dir, kind))) continue;
      mkdirSync(join(lib, kind), { recursive: true });
      cpSync(join(dir, kind), join(lib, kind), { recursive: true });
    }
    const names = files.map((f) => installTeam(tmp, readFileSync(join(dir, f), "utf8"), { asDefault: false }).name);
    const after = build();

    const old = new Set(before.warnings);
    for (const w of after.warnings) if (!old.has(w)) warnings.push(`Al instalarla: ${w}`);
    for (const c of after.conflicts ?? []) problems.push(`ensayo: al instalarla choca con un archivo del proyecto (${c})`);

    // Cada equipo nuevo recibe sus skills, no otras con el mismo nombre
    for (const name of names) {
      const team = loadTeam(tmp, name);
      const ctx = projectContext(tmp, frameworkPackRoot, { packs: team.packs });
      for (const role of team.roles) {
        for (const s of role.skills) {
          const own = join(dir, "skills", s, "SKILL.md");
          if (!existsSync(own)) continue;
          if (skillBody(ctx.skillContent(s)) !== skillBody(readFileSync(own, "utf8"))) {
            problems.push(`ensayo: la skill "${s}" se llama igual que otra del proyecto o de un pack, y ${name}.${role.id} recibiría esa en vez de la tuya: cambiale el nombre`);
          }
        }
      }
    }

    // Lo de los equipos que ya existían no cambia
    const now = snapshot(tmp);
    const changed = [...generated.keys()].filter((p) => now.get(p) !== generated.get(p));
    for (const p of changed.slice(0, 10)) problems.push(`ensayo: instalarla cambia lo que reciben los equipos que ya existen (${p}); usá otros nombres para lo nuevo`);
  } catch (err) {
    problems.push(`ensayo: no se pudo instalar y compilar la propuesta en una copia del proyecto: ${err.message}`);
  } finally {
    // Con reintentos: en Windows la copia recién compilada puede quedar tomada un momento
    try {
      rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      /* queda en la carpeta temporal del sistema */
    }
  }
  return { problems, warnings };
}
