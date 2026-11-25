import fs from "node:fs";
import path from "node:path";
import { stringify as toYaml, parse as parseYaml } from "yaml";
import { ApiError } from "@/lib/api/client";
import { agentFile, getProjectRoot, refreshTeamAgents, resolvePackName, syncPackFileToLibrary, writeTextFile } from "@/lib/fs/packs-fs";
import { TOOLS as ENGINE_TOOLS, TeamSpecError, normalizeTeam } from "@opensoma/team/spec.mjs";
import { ensureGitignore, listPackTeams, projectContext } from "@opensoma/team/build.mjs";
import { buildTeamAsync } from "@/lib/fs/team-build";
import { installedToolsAsync } from "@/lib/fs/tools-overview";
import { installedPacks, packLibraryDir } from "@opensoma/lib/pack-library.mjs";
import { packContentDir } from "@opensoma/lib/pack.mjs";
import { bundleFileName, exportTeam, importTeam } from "@opensoma/team/share.mjs";
import { resolveRole } from "@opensoma/team/adapters.mjs";
import { planTeam } from "@opensoma/run/engine.mjs";
import { ollamaStatus } from "@opensoma/run/runners.mjs";
import { libraryDir } from "@opensoma/lib/library.mjs";
import type { TeamEditorData, TeamYaml } from "@/types/team";
import { hasSecret, setSecret } from "@opensoma/lib/secrets.mjs";
import { tr } from "@/i18n/text";

/**
 * Equipo del proyecto (team.yaml) para el editor del panel.
 * La validación y la generación son las mismas del CLI (engine/src/team/*): una sola fuente de verdad.
 */

export function frameworkPackRoot(): string {
  const p = path.resolve(process.cwd(), "..", "engine", "pack");
  if (!fs.existsSync(packContentDir(p))) throw new ApiError(tr("No se encontró el pack del framework (opensoma/pack)"), 500);
  return p;
}

function teamPath() {
  return path.join(getProjectRoot(), "team.yaml");
}


function listDir(dir: string, filter: (name: string) => boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(filter).sort((a, b) => a.localeCompare(b));
}

const STAGE_IDS = ["plan", "task", "close", "publish"] as const;
// Las del motor que pueden tener un rol (las verificadas y las experimentales del catálogo); Ollama va por modelo
const TOOL_IDS: readonly string[] = (ENGINE_TOOLS as string[]).filter((t) => t !== "ollama");

/**
 * Presets del agente: el bloque `team:` de su frontmatter (uno o una lista). Así el editor sabe cómo sumar el
 * agente al equipo sin que el panel tenga roles fijos (los roles son contenido de los packs o del usuario).
 */
function agentPresets(base: string, md: string): import("@/types/team").RolePreset[] {
  const fm = md.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/);
  if (!fm) return [];
  let raw: unknown;
  try {
    raw = (parseYaml(fm[1]) as { team?: unknown } | null)?.team;
  } catch {
    return [];
  }
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: import("@/types/team").RolePreset[] = [];
  for (const p of list as Record<string, unknown>[]) {
    if (!p || typeof p !== "object") continue;
    const stage = STAGE_IDS.find((s) => s === p.stage);
    const id = typeof p.id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(p.id) ? p.id : null;
    if (!stage || !id) continue;
    const tools = (Array.isArray(p.tools) ? p.tools : []).filter((t): t is string => TOOL_IDS.includes(t as string));
    out.push({
      label: typeof p.label === "string" ? p.label : id,
      id,
      stage,
      base,
      skills: Array.isArray(p.skills) ? p.skills.filter((s): s is string => typeof s === "string") : [],
      replicas: Number.isInteger(p.replicas) && (p.replicas as number) > 0 ? (p.replicas as number) : 1,
      access: p.access === "read-only" ? "read-only" : "write",
      toolPref: tools.length ? tools : [...TOOL_IDS],
      gate: p.gate === true,
      mcp: Array.isArray(p.mcp) ? p.mcp.filter((s): s is string => typeof s === "string") : [],
      description: typeof p.description === "string" ? p.description : "",
      returnsTo: p.returns_to === "dev" ? "@dev" : typeof p.returns_to === "string" ? p.returns_to : undefined,
      area: typeof p.area === "string" ? p.area : "",
    });
  }
  return out;
}

function firstParagraph(md: string): string {
  const desc = md.match(/^description:\s*>?\s*\n?([\s\S]*?)(?:\n[a-z_]+:|\n---)/m)?.[1];
  const text = (desc ?? md.replace(/^---[\s\S]*?---/, "")).replace(/\s+/g, " ").trim();
  return text.slice(0, 180);
}

/** Especialidad que declaró un pack al instalarse (training-bindings.json). */
function packAreaOf(root: string, name: string): string | null {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(libraryDir(root), "training-bindings.json"), "utf8"));
    return typeof doc?.packs?.[name]?.area === "string" ? doc.packs[name].area : null;
  } catch {
    return null;
  }
}

/** Todo lo que el editor necesita: el equipo actual y lo que hay disponible para asignar. */
export async function readTeamEditor(): Promise<TeamEditorData> {
  const root = getProjectRoot();
  const pack = frameworkPackRoot();
  // Buscar las instaladas tarda (where.exe por cada una): aparte y recordado
  const tools = await installedToolsAsync();

  let raw: TeamYaml | null = null;
  let problems: string[] = [];
  if (fs.existsSync(teamPath())) {
    try {
      raw = parseYaml(fs.readFileSync(teamPath(), "utf8")) as TeamYaml;
    } catch (err) {
      problems = [tr("team.yaml no es YAML válido: {v1}", { v1: err instanceof Error ? err.message : String(err) })];
    }
  }
  // Lo que este equipo puede usar: lo de sus packs (packs: en team.yaml; sin eso, todos) y lo común
  const ctx = projectContext(root, pack, { packs: Array.isArray(raw?.packs) ? raw.packs : null });
  const scopeDirs = [...ctx.packs.map((p: string) => packLibraryDir(root, p)), libraryDir(root)];

  // El selector de modelos de Ollama le pregunta al servidor del equipo
  if (raw?.ollama?.url) process.env.OLLAMA_HOST = raw.ollama.url;

  let stages: Record<string, "plan" | "task" | "close" | "publish"> = {};
  let order: string[] = [];
  let effective: TeamEditorData["effective"] = {};
  if (raw) {
    try {
      const team = normalizeTeam(raw);
      const plan = planTeam(team);
      for (const id of plan.runLevel) stages[id] = "plan";
      for (const id of plan.pipeline) stages[id] = "task";
      for (const id of plan.close) stages[id] = "close";
      for (const id of plan.publish ?? []) stages[id] = "publish";
      order = [...plan.runLevel, ...plan.pipeline, ...plan.close, ...(plan.publish ?? [])];
      effective = Object.fromEntries(
        team.roles.map((r) => {
          const e = resolveRole(r, ctx);
          return [r.id, { skills: e.skills, rules: e.rules.map((x) => x.name), templates: e.templates.map((t) => t.id), fromPack: e.fromPack, missing: e.missing }];
        }),
      );
    } catch (err) {
      if (err instanceof TeamSpecError) problems = err.problems;
      else throw err;
      stages = {};
    }
  }

  // Especialidades: las de los packs instalados + las habituales
  const areas = [...new Set([...ctx.packAreas(), "backend", "frontend"])];

  // Agentes base: los del framework y los que trajeron los packs (en la biblioteca), con lo que el pack les asigna
  const agentDirs = [...scopeDirs.map((d) => path.join(d, "agents")), path.join(packContentDir(pack), "agents")];
  const agentFile = new Map<string, string>();
  for (const dir of agentDirs) for (const f of listDir(dir, (x) => x.endsWith(".md"))) if (!agentFile.has(f)) agentFile.set(f, path.join(dir, f));
  const bases = [...agentFile.keys()].sort().map((f) => {
    const id = f.replace(/\.md$/, "");
    const md = fs.readFileSync(agentFile.get(f)!, "utf8");
    const byArea = Object.fromEntries(areas.map((a) => [a, ctx.binding(id, a)]));
    return { id, description: firstParagraph(md), binding: ctx.binding(id), byArea, presets: agentPresets(id, md) };
  });

  // Secretos referenciados por las herramientas: solo si están o no (nunca el valor)
  const secretNames = new Set<string>();
  for (const s of Object.values(raw?.mcp ?? {})) {
    for (const v of [...Object.values(s?.env ?? {}), ...Object.values(s?.headers ?? {}), ...(s?.url ? [s.url] : [])]) {
      for (const m of String(v).matchAll(/\$\{([A-Z0-9_]+)\}/gi)) secretNames.add(m[1]);
    }
  }

  return {
    exists: raw !== null,
    team: raw,
    problems,
    stages,
    order,
    effective,
    available: {
      skills: [...new Set(scopeDirs.flatMap((d) => listDir(path.join(d, "skills"), (x) => fs.existsSync(path.join(d, "skills", x, "SKILL.md")))))].sort(),
      rules: [...new Set(scopeDirs.flatMap((d) => listDir(path.join(d, "rules"), (f) => f.endsWith(".md"))))].sort(),
      templates: ctx.templates().map((t: { id: string; name: string; description: string }) => ({ id: t.id, name: t.name, description: t.description })),
      packs: installedPacks(root).map((name: string) => ({ name, area: packAreaOf(root, name) })),
      bases,
      areas,
      packTeams: listPackTeams(root).map((t) => {
        let team: TeamYaml | null = null;
        try {
          team = parseYaml(t.text) as TeamYaml;
        } catch {
          /* se informa con error */
        }
        return { id: t.id, pack: t.pack ?? null, name: t.name, roles: t.roles, team, error: t.error };
      }),
      tools: {
        // Todas las del catálogo (también las experimentales y las de solo consola, que se abren desde Consolas)
        ...Object.fromEntries(Object.entries(tools as Record<string, unknown>).filter(([id]) => id !== "ollama").map(([id, p]) => [id, Boolean(p)])),
        // Ollama puede estar en otra PC del equipo (ollama.url): se mira por la red
        ollama: ollamaStatus(raw?.ollama?.url ?? null).ok,
      },
    },
    secrets: [...secretNames].map((name) => ({ name, set: hasSecret(name, root) })),
    projectName: path.basename(root),
    suggestedVerify: guessVerify(root),
  };
}

/** Comando de tests según el tipo de proyecto (mismo criterio que el motor al armar un equipo de ejemplo). */
function guessVerify(root: string): string {
  const has = (f: string) => fs.existsSync(path.join(root, f));
  // Siempre el wrapper (opensoma lo adapta a cmd en Windows); sin wrapper, el dev lo genera con el pom.xml
  if (has("pom.xml")) return "./mvnw -q -B verify";
  if (has("build.gradle") || has("build.gradle.kts")) return has("gradlew") ? "./gradlew test" : "gradle test";
  if (has("package.json")) return "npm test";
  if (has("pyproject.toml") || has("pytest.ini")) return "pytest -q";
  if (has("go.mod")) return "go test ./...";
  return "";
}

/** Valida con las reglas del CLI, escribe team.yaml y genera los agentes de cada herramienta. */
export async function saveTeam(team: TeamYaml) {
  try {
    normalizeTeam(team);
  } catch (err) {
    if (err instanceof TeamSpecError) {
      const e = new ApiError(tr("El equipo tiene {length} problema(s)", { length: err.problems.length }), 400) as ApiError & { problems?: string[] };
      e.problems = err.problems;
      throw e;
    }
    throw err;
  }
  const header =
    "# Equipo de agentes de opensoma (editado desde opensoma).\n" +
    "# Se puede editar a mano; opensoma lo vuelve a leer.\n";
  fs.writeFileSync(teamPath(), header + toYaml(team, { lineWidth: 0 }));
  const result = await buildTeamAsync(getProjectRoot(), { frameworkPackRoot: frameworkPackRoot(), force: false });
  return {
    written: result.written.length,
    removed: result.removed.length,
    conflicts: result.conflicts,
    warnings: result.warnings,
  };
}

/** Regenera los agentes del equipo (ej. después de cambiar una plantilla). Sin equipo, no hace nada. */
export async function rebuildTeamAgents() {
  if (!fs.existsSync(teamPath())) return null;
  const result = await buildTeamAsync(getProjectRoot(), { frameworkPackRoot: frameworkPackRoot(), force: false });
  return { written: result.written.length, conflicts: result.conflicts, warnings: result.warnings };
}

/** Lo que se puede asignar a una plantilla: skills de la biblioteca y agentes base del framework. */
export function templateAssignables() {
  const root = getProjectRoot();
  const pack = frameworkPackRoot();
  return {
    skills: listDir(path.join(libraryDir(root), "skills"), (d) => fs.existsSync(path.join(libraryDir(root), "skills", d, "SKILL.md"))),
    agents: listDir(path.join(packContentDir(pack), "agents"), (f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, "")),
  };
}

/** Guarda un secreto en .opensoma/.env (ignorado por git). Nunca se devuelve su valor. */
/** Guarda una clave en el almacén de opensoma (cifrada; nunca en el proyecto). */
export function saveSecret(name: string, value: string) {
  try {
    setSecret(name, value);
  } catch (err) {
    throw new ApiError(err instanceof Error ? err.message : String(err), 400);
  }
}

// ─── Compartir equipos entre PCs ────────────────────────────────────────────

/** Arma el archivo del equipo (con skills y rules si `withAssets`). */
export function exportTeamBundle(withAssets: boolean) {
  try {
    const { bundle, warnings } = exportTeam(getProjectRoot(), { withAssets, frameworkPackRoot: frameworkPackRoot() });
    return { bundle, warnings, fileName: bundleFileName(bundle.name) };
  } catch (err) {
    throw asApiError(err);
  }
}

/** Importa un equipo exportado en este proyecto y genera sus agentes. */
export async function importTeamBundle(bundle: unknown, overwrite: boolean) {
  let result;
  try {
    result = importTeam(getProjectRoot(), bundle as object, { overwrite });
  } catch (err) {
    throw asApiError(err);
  }
  ensureGitignore(getProjectRoot());
  const build = await buildTeamAsync(getProjectRoot(), { frameworkPackRoot: frameworkPackRoot(), force: false });
  return { ...result, generated: build.written.length, conflicts: build.conflicts };
}

function asApiError(err: unknown) {
  if (err instanceof TeamSpecError) {
    const e = new ApiError(tr("El equipo tiene {length} problema(s)", { length: err.problems.length }), 400) as ApiError & { problems?: string[] };
    e.problems = err.problems;
    return e;
  }
  if (err instanceof ApiError) return err;
  return new ApiError(err instanceof Error ? err.message : String(err), 400);
}

/**
 * Las instrucciones de un agente base, como las usa este equipo: de la carpeta de su pack en la biblioteca, de la
 * biblioteca común o del framework (en ese orden, como el editor). Solo el cuerpo: el encabezado (`---`) queda como está.
 */
export type BaseAgentDoc = { id: string; body: string; source: "pack" | "library" | "framework"; pack: string | null; editable: boolean };

const FRONT = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

function findBaseAgent(id: string): { file: string; source: BaseAgentDoc["source"]; pack: string | null } {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id)) throw new ApiError(tr("Agente inválido"), 400);
  const root = getProjectRoot();
  let raw: TeamYaml | null = null;
  try {
    raw = parseYaml(fs.readFileSync(teamPath(), "utf8")) as TeamYaml;
  } catch {
    raw = null;
  }
  const ctx = projectContext(root, frameworkPackRoot(), { packs: Array.isArray(raw?.packs) ? raw.packs : null });
  for (const p of ctx.packs as string[]) {
    const file = path.join(packLibraryDir(root, p), "agents", `${id}.md`);
    if (fs.existsSync(file)) return { file, source: "pack", pack: p };
  }
  const lib = path.join(libraryDir(root), "agents", `${id}.md`);
  if (fs.existsSync(lib)) return { file: lib, source: "library", pack: null };
  const fw = path.join(packContentDir(frameworkPackRoot()), "agents", `${id}.md`);
  if (fs.existsSync(fw)) return { file: fw, source: "framework", pack: null };
  throw new ApiError(tr("No se encontró el agente base {id}", { id }), 404);
}

export function readBaseAgent(id: string): BaseAgentDoc {
  const { file, source, pack } = findBaseAgent(id);
  const md = fs.readFileSync(file, "utf8");
  // (los del framework son de opensoma: se leen, no se cambian)
  return { id, body: md.replace(FRONT, "").replace(/^\s+/, ""), source, pack, editable: source !== "framework" };
}

/** Guarda el cuerpo nuevo (con el encabezado de antes). Si es de un pack, en el pack y en su copia del proyecto. */
export async function saveBaseAgent(id: string, body: string): Promise<BaseAgentDoc> {
  const { file, source, pack } = findBaseAgent(id);
  if (source === "framework") throw new ApiError(tr("Los agentes de opensoma no se editan: sumá lo tuyo en las instrucciones propias del rol"), 400);
  const md = fs.readFileSync(file, "utf8");
  const head = md.match(FRONT)?.[0] ?? "";
  // (el encabezado, una línea en blanco y el cuerpo)
  const top = head ? `${head.trimEnd()}\n\n` : "";
  const content = `${top}${body.trim()}\n`;
  let inPack = false;
  if (pack) {
    // El pack de la biblioteca de packs (si está): así lo ven también los otros proyectos que lo instalen
    try {
      const name = await resolvePackName(pack);
      if (fs.existsSync(agentFile(name, id))) {
        await writeTextFile(agentFile(name, id), content);
        inPack = await syncPackFileToLibrary(name, "agent", id, content);
      }
    } catch {
      inPack = false;
    }
  }
  if (!inPack) {
    await writeTextFile(file, content);
    refreshTeamAgents();
  }
  return readBaseAgent(id);
}
