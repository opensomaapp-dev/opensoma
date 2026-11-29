import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { parse as parseYaml, stringify } from "yaml";
import { libraryDir } from "../lib/library.mjs";
import { installedPacks, packLibraryDir } from "../lib/pack-library.mjs";
import { zipPackDirectory } from "../lib/pack-zip.mjs";
import { PACK_CONTENT, panelPacksDir } from "../lib/pack.mjs";

/**
 * Guarda una propuesta del arquitecto como **pack reutilizable** (el mismo formato que los packs que se importan):
 * cada rol pasa a ser un agente del pack con sus instrucciones, sus skills y reglas le llegan por los bindings, el pack
 * tiene su especialidad (`area`, para no mezclarse con otros packs) y trae también las skills y reglas del proyecto que
 * la propuesta reutiliza (así funciona solo en otro proyecto). Queda en `packs/<nombre>/` (lo que edita el panel en
 * Equipos) con su `.zip` al lado, listo para importar en cualquier proyecto.
 */

const NAME = /^[a-z0-9][a-z0-9-]{1,40}$/;

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** Primera línea de comentario de un equipo (dice para qué es). */
const aboutOf = (text) => String(text).match(/^#\s*([^\n]+)/)?.[1]?.trim() ?? "";

/** Dónde está una skill o regla para copiarla: la propuesta, la biblioteca del proyecto o un pack instalado. */
function sourceOf(projectRoot, proposalDir, kind, name) {
  const rel = kind === "skills" ? join(name, "SKILL.md") : name;
  const dirs = [join(proposalDir, kind), join(libraryDir(projectRoot), kind), ...installedPacks(projectRoot).map((p) => join(packLibraryDir(projectRoot, p), kind))];
  const hit = dirs.find((d) => existsSync(join(d, rel)));
  return hit ? join(hit, name) : null;
}

/**
 * @param {string} projectRoot
 * @param {string} proposalDir  carpeta de la propuesta
 * @param {string[]} teamFiles  equipos de la propuesta (rutas relativas a proposalDir)
 * @param {{ name: string, version?: string, area?: string, description?: string, packsRoot?: string, zipDir?: string }} opts
 *   `zipDir`: la carpeta que eligió la persona para el `.zip` (sin ella, al lado del pack)
 * @returns {Promise<{ dir: string, zip: string, name: string, version: string, agents: string[], skills: string[], rules: string[], teams: string[] }>}
 */
export async function exportProposalAsPack(projectRoot, proposalDir, teamFiles, opts) {
  const name = String(opts.name ?? "").trim();
  if (!NAME.test(name)) throw new Error("El nombre del pack va en minúsculas, números y guiones (ej. canal-ia)");
  const version = String(opts.version ?? "1.0").trim();
  if (!/^\d+(\.\d+){0,2}$/.test(version)) throw new Error("La versión va como 1.0 o 1.2.3");
  const area = String(opts.area ?? name).trim();
  if (!NAME.test(area)) throw new Error("La especialidad va en minúsculas, números y guiones");
  if (!teamFiles.length) throw new Error("La propuesta no tiene equipos");
  const packsRoot = opts.packsRoot ?? panelPacksDir(projectRoot);
  const zipDir = opts.zipDir ? String(opts.zipDir) : packsRoot;
  if (opts.zipDir && (!isAbsolute(zipDir) || !isDir(zipDir))) throw new Error(`No se encuentra la carpeta ${zipDir}: elegí otra`);
  const out = join(packsRoot, name);
  const zip = join(zipDir, `${name}-v${version}.zip`);
  if (existsSync(out)) throw new Error(`Ya hay un pack "${name}" en ${packsRoot}: elegí otro nombre`);
  if (existsSync(zip)) throw new Error(`Ya hay un ${name}-v${version}.zip en ${zipDir}: cambiá la versión o elegí otra carpeta`);

  // Equipos → agentes del pack (uno por rol; con el nombre del equipo si dos equipos tienen un rol igual)
  const parsed = teamFiles.map((f) => {
    const text = readFileSync(join(proposalDir, f), "utf8");
    return { file: f, text, raw: parseYaml(text) };
  });
  const roleIds = parsed.flatMap((t) => Object.keys(t.raw?.roles ?? {}));
  const agents = [];
  const bindings = {};
  const skills = new Set();
  const rules = new Set();
  mkdirSync(join(out, PACK_CONTENT, "agents"), { recursive: true });
  mkdirSync(join(out, PACK_CONTENT, "teams"), { recursive: true });
  const teams = [];
  for (const t of parsed) {
    const raw = t.raw;
    for (const [rid, role] of Object.entries(raw.roles ?? {})) {
      const agent = roleIds.filter((x) => x === rid).length > 1 ? `${name}-${raw.name}-${rid}` : `${name}-${rid}`;
      agents.push(agent);
      const front = {
        description: role.description ?? rid,
        mode: "primary",
        temperature: 0.2,
        tools: { skill: true },
        // Cómo se suma este agente a un equipo (el panel lo ofrece al agregar un rol)
        team: [
          {
            label: rid,
            id: rid,
            stage: role.stage ?? "task",
            access: role.access ?? "write",
            area,
            tools: [role.tool, ...(role.fallback ?? [])].filter(Boolean),
            ...(role.description ? { description: role.description } : {}),
          },
        ],
      };
      writeFileSync(join(out, PACK_CONTENT, "agents", `${agent}.md`), `---\n${stringify(front)}---\n\n# ${rid}\n\n${String(role.prompt ?? "").trim()}\n`);
      const roleSkills = role.skills ?? [];
      const roleRules = role.rules ?? [];
      for (const s of roleSkills) skills.add(s);
      for (const r of roleRules) rules.add(r);
      // Skills y reglas por los bindings del pack (un binding necesita al menos una skill: si no tiene, las reglas
      // quedan en el rol)
      if (roleSkills.length) {
        bindings[agent] = { skills: roleSkills, ...(roleRules.length ? { rules: roleRules } : {}) };
        delete role.skills;
        delete role.rules;
      }
      delete role.prompt;
      role.base = agent;
      role.area = area;
    }
    const about = aboutOf(t.text);
    writeFileSync(join(out, PACK_CONTENT, "teams", `${raw.name}.yaml`), `${about ? `# ${about}\n` : ""}${stringify(raw)}`);
    teams.push(raw.name);
  }

  // Skills y reglas: las de la propuesta y las del proyecto que reutiliza
  for (const [kind, names] of [["skills", skills], ["rules", rules]]) {
    for (const n of names) {
      const src = sourceOf(projectRoot, proposalDir, kind, n);
      if (!src) throw new Error(`No se encuentra la ${kind === "skills" ? "skill" : "regla"} "${n}"`);
      cpSync(src, join(out, PACK_CONTENT, kind, n), { recursive: true });
    }
  }

  const description = String(opts.description ?? "").trim();
  writeFileSync(
    join(out, "PACK.json"),
    `${JSON.stringify(
      {
        name,
        version,
        profile: `training-${name}`,
        owner: "user",
        kind: "training-pack",
        area,
        requires: [],
        contains: ["skills", "rules", "teams", "agents"],
        notContains: [],
        skills: [...skills],
        rules: [...rules],
        agents,
        targets: agents,
        teams,
        note: `v${version}: ${description || `armado con el arquitecto de opensoma (${teams.join(", ")})`}`,
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    join(out, "agent-bindings.json"),
    `${JSON.stringify({ pack: name, area, description: `Qué skills y reglas recibe cada agente del pack ${name}.`, bindings }, null, 2)}\n`,
  );
  const readme = readFileSync(join(proposalDir, "PROPUESTA.md"), "utf8");
  writeFileSync(join(out, "README.md"), `# Pack ${name} (v${version})\n\n${readme.replace(/^#[^\n]*\n+/, "")}`);
  // El manual de uso viaja con el equipo: se ve en Equipos después de instalarlo (y en otro proyecto, si se importa)
  if (existsSync(join(proposalDir, "MANUAL.md"))) cpSync(join(proposalDir, "MANUAL.md"), join(out, "MANUAL.md"));

  await zipPackDirectory(out, zip);
  return { dir: out, zip, name, version, agents, skills: [...skills], rules: [...rules], teams };
}
