import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  cpSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { c } from "./ui.mjs";
import { corePackNames, migratePanelPacks, packContentDir, packDisplayName, readPackMeta, resolvePackRoot } from "./pack.mjs";
import { installPackTeamIfMissing, packTeamIds, pinTeamsToPacks, rebuildTeamIfPresent } from "../team/build.mjs";
import { addPackProjectSections, projectIdentityProblem } from "./project-identity.mjs";
import { LIBRARY, migrateLegacyLibrary } from "./library.mjs";
import { PACK_KINDS, frameworkFilesOf, installPackLibrary, installedPacks } from "./pack-library.mjs";
import { extractPackArchive, isPackArchivePath } from "./pack-zip.mjs";
import {
  AGENTS_IN_PACK_ERROR,
  conflictingPackAgents,
  applyOpencodeMergePatch,
  applyPackMarker,
  applyTrainingBindings,
  normalizePackBindings,
  packArea,
} from "./pack-merge.mjs";

/** Por dónde cuenta lo que hace la instalación en curso (lo usan también las funciones de abajo). */
let say = () => {};

/**
 * Instala un pack (.zip o .rar) en un proyecto: su biblioteca (agentes base, skills, reglas, plantillas y equipos)
 * en .opensoma/library/packs/<pack>/, lo demás en la biblioteca común, sus training-bindings, su equipo si el proyecto
 * no tiene uno, y vuelve a compilar el equipo. Lo que hace lo cuenta con `log` (por línea).
 *
 * @param {string} targetDir  el proyecto (ya preparado: con .opensoma/library)
 * @param {string} packPathArg  el .zip o .rar del pack
 * @param {{ force?: boolean, log?: (line: string) => void }} [opts]
 */
export async function installPackArchive(targetDir, packPathArg, { force: forceOpt = false, log = () => {} } = {}) {
  const force = Boolean(forceOpt);
  say = (line = "") => log(String(line));
  if (!isPackArchivePath(packPathArg)) {
    throw new Error(`Solo se aceptan archivos .zip o .rar (no carpetas). Recibido: ${packPathArg}`);
  }

  const absArchive = resolve(packPathArg);
  if (!existsSync(absArchive) || !statSync(absArchive).isFile()) {
    throw new Error(`Archivo no encontrado: ${absArchive}`);
  }

  say("");
  say(c.bold("  add") + `  ${c.dim("archivo →")} ${c.cyan(packPathArg)}`);

  let packRoot;
  let cleanup = null;
  const extracted = await extractPackArchive(absArchive);
  packRoot = extracted.packRoot;
  cleanup = extracted.cleanup;

  try {
    installPackDir(targetDir, packRoot, { force, source: absArchive });
  } finally {
    if (cleanup) cleanup();
  }
}

/**
 * Instala un pack desde su carpeta ya abierta (la de un archivo recién extraído, o un pack que trae opensoma: ver
 * core-packs.mjs). `team: false` no instala su equipo aunque el proyecto no tenga ninguno y `rebuild: false` no vuelve
 * a compilar el equipo (lo hace quien llama).
 * @param {string} targetDir
 * @param {string} packRoot  la carpeta del pack (con PACK.json y .opensoma/)
 * @param {{ force?: boolean, source?: string, log?: (line: string) => void, team?: boolean, rebuild?: boolean }} [opts]
 */
export function installPackDir(targetDir, packRoot, { force = false, source = packRoot, log = null, team: withTeam = true, rebuild = true, core = false } = {}) {
  if (log) say = (line = "") => log(String(line));
  // Un pack que ya viene con opensoma (scrum) no se importa: si no, una copia vieja pisaría la de opensoma
  if (!core && corePackNames().includes(packDisplayName(packRoot))) {
    say(c.dim(`  · ${packDisplayName(packRoot)} ya viene con opensoma y se mantiene al día solo: no hace falta importarlo`));
    return;
  }
  const meta = readPackMeta(packRoot);
  const name = packDisplayName(packRoot);

  say("");
  say(c.bold("  add") + `  ${c.cyan(name)}`);
  say(c.dim(`  pack    ${packRoot}`));
  say(c.dim(`  into    ${targetDir}`));
  say("");

  // Proyecto con la biblioteca vieja en .opencode/: se pasa a .opensoma/library
  if (migrateLegacyLibrary(targetDir)) say(c.green("  ✓") + ` biblioteca movida de .opencode/ a ${LIBRARY}/`);
  // Las copias de los packs que guardaba el panel en packs/ (raíz del proyecto) van a .opensoma/packs/
  const movedPacks = migratePanelPacks(targetDir);
  if (movedPacks.length) say(c.green("  ✓") + ` copias de los packs movidas de packs/ a .opensoma/packs/ (${movedPacks.join(", ")})`);
  const library = join(targetDir, LIBRARY);
  if (!existsSync(library)) {
    throw new Error(
      `Este proyecto todavía no está preparado para opensoma (${targetDir}): abrilo en opensoma.`,
    );
  }

  // Un pack puede traer agentes propios (de su rubro), pero no reemplazar los del framework
  const content = packContentDir(packRoot);
  const packAgents = join(content, "agents");
  if (existsSync(packAgents)) {
    const frameworkAgents = join(packContentDir(resolvePackRoot()), "agents");
    const clash = conflictingPackAgents(readdirSync(packAgents), existsSync(frameworkAgents) ? readdirSync(frameworkAgents) : []);
    if (clash.length) throw new Error(`${AGENTS_IN_PACK_ERROR} (${clash.join(", ")})`);
  }

  // Skills, rules y equipos del pack → biblioteca de opensoma (cada herramienta recibe después solo lo de sus roles)
  // Los equipos que no dicen qué packs usan quedan con los que ya estaban (no reciben lo del pack nuevo sin decidirlo)
  const pinned = pinTeamsToPacks(targetDir, installedPacks(targetDir).filter((p) => p !== name));
  if (pinned.length) say(c.dim(`  · ${pinned.length} equipo(s) quedan con sus packs de antes; para sumarle ${name} a uno: Equipo → Packs de este equipo`));
  // Agentes base, skills, reglas, plantillas y equipos del pack: en su carpeta (no se mezclan con los de otros packs)
  const { removedFromCommon } = installPackLibrary(targetDir, name, content, frameworkFilesOf(resolvePackRoot()));
  say(c.green("  ✓") + ` ${LIBRARY}/packs/${name}` + (removedFromCommon.length ? c.dim(` (se ordenaron ${removedFromCommon.length} archivos que estaban mezclados)`) : ""));
  // Lo demás del pack (comandos, requisitos…): a la biblioteca común, como antes
  mergeTree(content, library, {
    label: `${LIBRARY} (resto del pack)`,
    skip: PACK_KINDS,
  });

  // Pack templates/ stay in the pack (opencode.merge.json, examples).
  // Never copy them into the project — framework templates live in opensoma/pack/templates/.

  mergeOpencodeJson(targetDir, packRoot, { force });
  mergeTrainingBindings(targetDir, packRoot, name, source);
  maybeNotePackTemplates(packRoot);
  updateMarker(targetDir, name, meta, source);

  // El pack trae equipos listos: si el proyecto no tiene uno, se instala el primero
  const packTeams = packTeamIds(content);
  const installedTeam = withTeam ? installPackTeamIfMissing(targetDir, packTeams, name) : null;
  if (installedTeam) {
    say(c.green("  ✓") + ` equipo ${c.cyan(installedTeam)} creado desde el pack  ${c.dim("(team.yaml)")}`);
  } else if (packTeams.length && withTeam) {
    say(
      c.dim(`  · el pack trae ${packTeams.length} equipo(s) listo(s): ${packTeams.join(", ")}. Ya tenés un equipo; los demás están en Equipos → Equipos de tus packs`),
    );
  }

  // Los agentes del equipo (team-*.md) tienen las skills/rules adentro: se regeneran con el pack nuevo
  const team = rebuild ? rebuildTeamIfPresent(targetDir, resolvePackRoot()) : null;
  if (team?.error) {
    say(c.yellow("  !") + ` equipo: ${team.error}`);
  } else if (team) {
    say(c.green("  ✓") + ` equipo actualizado  ${c.dim(`${team.written.length} agente(s)/skill(s) regenerados`)}`);
    for (const p of team.conflicts) say(c.yellow("  !") + ` no se tocó ${p}`);
  }

  // Identidad que pide el pack (ej. java.group_id / java.base_package): se agrega a project.yaml para completar
  const sections = addPackProjectSections(targetDir, packRoot);
  if (sections.length) say(c.green("  ✓") + ` project.yaml: se agregó ${sections.join(", ")} ${c.dim("(completalo con los datos reales)")}`);
  const identity = projectIdentityProblem(targetDir);
  if (identity) say("\n" + c.yellow("  ! ") + identity.split("\n").join("\n  "));

  say("");
  say(c.bold(c.green("  Done.")) + ` ${c.cyan(name)} → ${targetDir}`);
  say(c.dim(`  bindings → ${join(library, "training-bindings.json")}`));
}

function mergeTrainingBindings(targetDir, packRoot, packName, sourcePath) {
  const srcPath = join(packRoot, "agent-bindings.json");
  const destPath = join(targetDir, LIBRARY, "training-bindings.json");

  if (!existsSync(srcPath)) {
    say(
      c.yellow("  !") +
        ` pack sin agent-bindings.json — los agentes no sabrán qué skill usar.\n` +
        c.dim(`    Creá ${srcPath} (ver engine/pack/templates/agent-bindings.example.json)`),
    );
    return;
  }

  const raw = JSON.parse(readFileSync(srcPath, "utf8"));
  const bindings = normalizePackBindings(raw);
  const area = packArea(raw, readJsonIfExists(join(packRoot, "PACK.json")));
  if (area) say(c.green("  ✓") + ` especialidad ${c.cyan(area)}  ${c.dim("(solo llega a roles de esa especialidad o sin especialidad)")}`);
  const doc = applyTrainingBindings(readJsonIfExists(destPath), {
    area,
    packName,
    bindings,
    source: sourcePath ?? packRoot,
  });

  writeFileSync(destPath, JSON.stringify(doc, null, 2) + "\n");
  const agents = Object.keys(bindings);
  say(
    c.green("  ✓") +
      ` training-bindings.json  ${c.dim(`mapped ${agents.length} agents: ${agents.join(", ")}`)}`,
  );
}

function mergeTree(src, dest, { label, skip = [] }) {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, {
    recursive: true,
    force: true,
    filter: (source) => {
      const base = source.split(/[/\\]/).pop();
      // Las carpetas que van a la carpeta del pack (solo las de primer nivel)
      if (skip.includes(base) && resolve(source, "..") === resolve(src)) return false;
      return base !== "node_modules" && base !== "package-lock.json";
    },
  });
  say(c.green("  ✓") + ` ${label}` + c.dim(` ← ${countFiles(src)} files`));
}

function mergeOpencodeJson(targetDir, packRoot, { force }) {
  const mergePath = join(packRoot, "templates", "opencode.merge.json");
  const targetJsonPath = join(targetDir, "opencode.json");
  if (!existsSync(mergePath)) {
    say(c.dim("  · no opencode.merge.json (skipped)"));
    return;
  }
  if (!existsSync(targetJsonPath)) {
    // El proyecto no usa OpenCode (opencode.json lo crea team build si algún rol trabaja con OpenCode)
    say(c.dim("  · opencode.merge.json del pack: sin opencode.json en el proyecto (no aplica)"));
    return;
  }

  const target = applyOpencodeMergePatch(
    JSON.parse(readFileSync(targetJsonPath, "utf8")),
    JSON.parse(readFileSync(mergePath, "utf8")),
    { force },
  );
  writeFileSync(targetJsonPath, JSON.stringify(target, null, 2) + "\n");
  say(c.green("  ✓") + " opencode.json " + c.dim(`(merged) ${targetJsonPath}`));
}

function maybeNotePackTemplates(packRoot) {
  const mergePath = join(packRoot, "templates", "opencode.merge.json");
  if (existsSync(mergePath)) {
    say(c.dim(`  · pack templates/  (solo lectura en el pack, no se copia al proyecto)`));
  }
}

function updateMarker(targetDir, name, meta, packRoot) {
  const markerPath = join(targetDir, LIBRARY, ".opensoma-pack");
  const marker = applyPackMarker(readJsonIfExists(markerPath), {
    name,
    source: packRoot,
    profile: meta.profile || null,
    // Para mostrar qué versión de cada equipo está instalada (Equipos)
    version: meta.version === undefined || meta.version === null ? null : String(meta.version).trim() || null,
  });
  writeFileSync(markerPath, JSON.stringify(marker, null, 2) + "\n");
}

/** JSON del archivo, o null si no existe o está corrupto (se reescribe). */
function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function countFiles(dir) {
  let n = 0;
  if (!existsSync(dir)) return 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) n += countFiles(p);
    else n += 1;
  }
  return n;
}
