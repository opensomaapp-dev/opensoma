import { existsSync, mkdirSync, readdirSync, statSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { c } from "../lib/ui.mjs";
import { migratePanelPacks, packContentDir, resolvePackRoot } from "../lib/pack.mjs";
import { initWorkflowTools } from "../lib/workflow-tools.mjs";
import { resolveProjectTarget } from "../lib/resolve-target.mjs";
import { ensureGitignore, trackedSomaFiles } from "../team/build.mjs";
import { LIBRARY, migrateLegacyLibrary } from "../lib/library.mjs";
import { ensureCorePacks } from "../lib/core-packs.mjs";


/**
 * Prepara la carpeta donde corre (cwd) como proyecto de opensoma: la biblioteca (.opensoma/library), project.yaml,
 * AGENTS.md y las exclusiones de git. Lo lanza opensoma al abrir un proyecto por primera vez.
 */
export async function runInit(opts = {}) {
  const force = Boolean(opts.force);
  const targetDir = resolveProjectTarget();
  const packRoot = resolvePackRoot();
  const srcContent = packContentDir(packRoot);
  const srcTemplates = join(packRoot, "templates");

  console.log("");
  console.log(c.bold("  init") + c.dim("  → directorio actual"));
  console.log(c.dim(`  opensoma ${readOpensomaVersion()}`));
  console.log(c.dim(`  cwd     ${targetDir}`));
  console.log(c.dim(`  pack    ${packRoot}`));
  console.log("");

  if (!existsSync(srcContent) || !existsSync(srcTemplates)) {
    throw new Error(`Framework pack incomplete under ${packRoot} (need .opensoma/ + templates/).`);
  }


  // La biblioteca de opensoma (plantillas, skills y rules) va en .opensoma/library, no en la carpeta de una
  // herramienta: .claude, .codex, .cursor, .kiro y .opencode se crean solo si algún rol del equipo las usa.
  if (migrateLegacyLibrary(targetDir)) {
    console.log(c.green("  ✓") + ` biblioteca movida de .opencode/ a ${LIBRARY}/  ${c.dim("(.opencode queda solo para los agentes de OpenCode del equipo)")}`);
  }
  // Las copias de los packs que guardaba el panel en packs/ (raíz del proyecto) van a .opensoma/packs/
  const movedPacks = migratePanelPacks(targetDir);
  if (movedPacks.length) console.log(c.green("  ✓") + ` copias de los packs movidas de packs/ a .opensoma/packs/ (${movedPacks.join(", ")})`);
  const library = join(targetDir, LIBRARY);
  // opensoma no trae agentes, skills ni reglas: los crea el usuario o llegan con los packs (Equipos)
  copyTree(srcContent, library, { label: LIBRARY });
  for (const dir of ["agents", "skills", "rules", "templates", "teams"]) mkdirSync(join(library, dir), { recursive: true });
  console.log(c.dim("  · agentes, skills y reglas: los creás en la app o llegan con un pack (Equipos)"));

  // Always in cwd — never elsewhere (opencode.json lo genera team build si algún rol trabaja con OpenCode)
  writeProjectFile({
    targetDir,
    destName: "project.yaml",
    srcPath: join(srcTemplates, "project.yaml.example"),
    force,
  });
  writeAgentsMd({
    targetDir,
    srcPath: join(srcTemplates, "AGENTS.template.md"),
    force,
  });

  const meta = readProjectPlaceholders(join(targetDir, "project.yaml"));
  try {
    initWorkflowTools(targetDir, meta);
  } catch (err) {
    // Se relanza (no process.exit) para que el shell interactivo siga vivo.
    throw new Error(`init falló: ${err.message}`, { cause: err });
  }

  writeMarker(targetDir, packRoot);

  // Soma y los agentes no van al repositorio: el repo queda solo con el producto
  if (ensureGitignore(targetDir)) {
    console.log(c.green("  ✓") + ` .gitignore  ${c.dim("(se sacó el bloque viejo: agentes y config de soma van en .git/info/exclude, que no se sube)")}`);
  }
  warnTrackedSomaFiles(targetDir);

  // Los equipos que trae opensoma (scrum): instalados y al día en cada proyecto
  for (const ch of ensureCorePacks(targetDir)) console.log(c.green("  ✓") + ` equipo ${ch.team}  ${c.dim(`(viene con opensoma, v${ch.version})`)}`);

  console.log("");
  console.log(c.bold(c.green("  Listo.")) + c.dim(`  todo en ${targetDir}`));
  console.log("");
}

function readOpensomaVersion() {
  try {
    const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"), "utf8"));
    return `v${pkg.version}`;
  } catch {
    return "v?";
  }
}

function writeProjectFile({ targetDir, destName, srcPath, force }) {
  const dest = join(targetDir, destName);
  if (!existsSync(srcPath)) {
    console.log(c.yellow("  !") + ` missing template ${srcPath}`);
    return;
  }
  if (existsSync(dest) && !force) {
    console.log(c.dim(`  · ${destName} ya existe (kept)  ${dest}`));
    return;
  }
  writeFileSync(dest, readFileSync(srcPath, "utf8"));
  console.log(c.green("  ✓") + ` ${destName}  ${c.dim(dest)}`);
}

/** AGENTS.template.md → AGENTS.md (placeholders from project.yaml if present). */
function writeAgentsMd({ targetDir, srcPath, force }) {
  const destName = "AGENTS.md";
  const dest = join(targetDir, destName);
  if (!existsSync(srcPath)) {
    console.log(c.yellow("  !") + ` missing template ${srcPath}`);
    return;
  }
  if (existsSync(dest) && !force) {
    console.log(c.dim(`  · ${destName} ya existe (kept)  ${dest}`));
    return;
  }

  const vars = readProjectPlaceholders(join(targetDir, "project.yaml"));
  let body = readFileSync(srcPath, "utf8");
  body = body
    .replaceAll("{{PROJECT_NAME}}", vars.name)
    .replaceAll("{{DESCRIPTION}}", vars.description)
    .replaceAll("{{WORKFLOW_CHAIN}}", vars.chain);

  writeFileSync(dest, body);
  console.log(c.green("  ✓") + ` ${destName}  ${c.dim(dest)}`);
}

function readProjectPlaceholders(projectYamlPath) {
  const defaults = {
    name: "mi-proyecto",
    description: "Qué hace este proyecto — reemplazar en project.yaml",
    chain: "",
    sourceName: "Notion",
    sourceUrl: "",
  };
  if (!existsSync(projectYamlPath)) return defaults;
  const text = readFileSync(projectYamlPath, "utf8");
  return {
    name: yamlScalar(text, "name") || defaults.name,
    description: yamlScalar(text, "description") || defaults.description,
    chain: yamlScalar(text, "chain") || defaults.chain,
    sourceName: yamlScalar(text, "source_name") || defaults.sourceName,
    sourceUrl: yamlScalar(text, "source_url") || defaults.sourceUrl,
  };
}

/** Tiny YAML scalar grabber (no dependency). First `key: value` wins. */
function yamlScalar(text, key) {
  const re = new RegExp(`^\\s*${key}:\\s*(.+?)\\s*$`, "m");
  const m = text.match(re);
  if (!m) return null;
  return m[1].replace(/^["']|["']$/g, "").trim();
}

function copyTree(src, dest, { label }) {
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, {
    recursive: true,
    force: true,
    filter: (source) => {
      const base = source.split(/[/\\]/).pop();
      return base !== "node_modules" && base !== "package-lock.json";
    },
  });
  console.log(c.green("  ✓") + ` ${label}/  ${c.dim(dest)}`);
}

function countFiles(dir) {
  let n = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) n += countFiles(p);
    else n += 1;
  }
  return n;
}

function writeMarker(targetDir, packRoot) {
  writeFileSync(
    join(targetDir, LIBRARY, ".opensoma-pack"),
    JSON.stringify(
      {
        tool: "opensoma",
        profile: "framework-core",
        cwd: targetDir,
        installedAt: new Date().toISOString(),
        packRoot,
      },
      null,
      2,
    ) + "\n",
  );
}

/** Si soma ya estaba commiteado (proyecto de antes de este .gitignore), explica cómo sacarlo del repo. */
export function warnTrackedSomaFiles(targetDir) {
  const tracked = trackedSomaFiles(targetDir);
  if (!tracked.length) return;
  const top = [...new Set(tracked.map((f) => f.split("/")[0]))];
  console.log(
    c.yellow("  !") +
      ` ${tracked.length} archivo(s) de soma ya estaban en el repositorio (${top.slice(0, 6).join(", ")}${top.length > 6 ? "…" : ""}).\n` +
      c.dim("    El .gitignore no los saca solo. Para dejar de versionarlos (quedan en tu disco):\n") +
      `      git rm -r --cached -q -- ${top.join(" ")}\n` +
      `      git commit -m "Sacar soma y agentes del repositorio"`,
  );
}
