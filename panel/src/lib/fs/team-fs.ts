import fs from "node:fs";
import path from "node:path";
import { stringify as toYaml, parse as parseYaml } from "yaml";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { TOOLS as ENGINE_TOOLS, TeamSpecError, normalizeTeam } from "@opensoma/team/spec.mjs";
import { ensureGitignore, listPackTeams, projectContext } from "@opensoma/team/build.mjs";
import { buildTeamAsync } from "@/lib/fs/team-build";
import { installedToolsAsync } from "@/lib/fs/tools-overview";
import { installedPacks, packLibraryDir } from "@opensoma/lib/pack-library.mjs";
import { packContentDir, panelPacksDir } from "@opensoma/lib/pack.mjs";
import { bundleFileName, exportTeam, importTeam } from "@opensoma/team/share.mjs";
import { resolveRole } from "@opensoma/team/adapters.mjs";
import { planTeam } from "@opensoma/run/engine.mjs";
import { ollamaStatus } from "@opensoma/run/runners.mjs";
import { libraryDir } from "@opensoma/lib/library.mjs";
import type { TeamEditorData, TeamYaml } from "@/types/team";
import { hasSecret, setSecret } from "@opensoma/lib/secrets.mjs";
import { tr } from "@/i18n/text";
import { SKILL_FILES_MAX, type SkillFile, type SkillFileProblem, cleanRel, skillFileProblem, skillsInFolder } from "@/lib/skill-files";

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
    // (sus instrucciones: un agente nuevo que parte de este se las copia; son suyas desde ahí)
    const body = md.replace(FRONT, "").trim();
    return { id, description: firstParagraph(md), body, binding: ctx.binding(id), byArea, presets: agentPresets(id, md) };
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
      // Para qué sirve cada skill y cada regla (las tarjetas del equipo)
      descriptions: libraryDescriptions(),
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
  // La primera línea es para qué sirve el equipo (se ve en su tarjeta): la que tenía se conserva
  const GENERIC = "Equipo de agentes de opensoma (editado desde opensoma).";
  const before = fs.existsSync(teamPath()) ? (fs.readFileSync(teamPath(), "utf8").split(/\r?\n/)[0] ?? "") : "";
  const kept = before.startsWith("#") ? before.replace(/^#\s*/, "").trim() : "";
  const header = `# ${kept && kept !== GENERIC ? kept : GENERIC}\n# Se puede editar a mano; opensoma lo vuelve a leer.\n`;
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

/** El encabezado `---` de un agente de un pack (lo que no son sus instrucciones). */
const FRONT = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/* ── Las skills y reglas del equipo: leerlas, cambiarlas, crearlas y borrarlas desde la pantalla del equipo ── */

export type LibraryKind = "skill" | "rule";
/** `files`: los demás archivos de una skill (`references/`, `assets/`, `scripts/`), sin su SKILL.md. */
export type LibraryItem = { kind: LibraryKind; id: string; content: string; description: string; files?: SkillFile[] };

const ITEM_ID = /^[a-z0-9][a-z0-9-]*$/;
const cleanId = (kind: LibraryKind, id: string) => {
  const bare = kind === "rule" ? id.replace(/\.md$/i, "") : id;
  if (!ITEM_ID.test(bare)) throw new ApiError(tr("Nombre inválido: va en minúsculas, con guiones en vez de espacios"), 400);
  return bare;
};
const relOf = (kind: LibraryKind, bare: string) => (kind === "skill" ? path.join("skills", bare, "SKILL.md") : path.join("rules", `${bare}.md`));

/** Las carpetas de donde saca sus cosas el equipo del proyecto: las de sus packs y la común (en ese orden). */
function teamScope(): { dir: string; pack: string | null }[] {
  const root = getProjectRoot();
  let raw: TeamYaml | null = null;
  try {
    raw = parseYaml(fs.readFileSync(teamPath(), "utf8")) as TeamYaml;
  } catch {
    raw = null;
  }
  const ctx = projectContext(root, frameworkPackRoot(), { packs: Array.isArray(raw?.packs) ? raw.packs : null });
  return [...(ctx.packs as string[]).map((p) => ({ dir: packLibraryDir(root, p), pack: p })), { dir: libraryDir(root), pack: null }];
}

function findItem(kind: LibraryKind, id: string): { file: string; pack: string | null; bare: string } | null {
  const bare = cleanId(kind, id);
  for (const s of teamScope()) {
    const file = path.join(s.dir, relOf(kind, bare));
    if (fs.existsSync(file)) return { file, pack: s.pack, bare };
  }
  return null;
}

/** La primera línea útil de un archivo (su descripción del encabezado, o el primer párrafo). */
function itemDescription(content: string): string {
  const fm = content.match(FRONT);
  if (fm) {
    try {
      const d = (parseYaml(fm[0].replace(/^---\r?\n/, "").replace(/\r?\n---\r?\n?$/, "")) as { description?: unknown } | null)?.description;
      if (typeof d === "string" && d.trim()) return d.replace(/\s+/g, " ").trim();
    } catch {
      /* sin encabezado válido: el primer párrafo */
    }
  }
  // Sin descripción en el encabezado: el primer párrafo que no sea un título
  const para = content
    .replace(FRONT, "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith("#"));
  return (para ?? "").replace(/\s+/g, " ").replace(/^[-*]\s+/, "").slice(0, 200);
}

/** Para qué sirve cada skill y cada regla del equipo (para sus tarjetas). */
export function libraryDescriptions(): { skills: Record<string, string>; rules: Record<string, string> } {
  const out = { skills: {} as Record<string, string>, rules: {} as Record<string, string> };
  // (de la común hacia los packs: si se repite un nombre, gana la del pack, como al armar los agentes)
  for (const s of teamScope().reverse()) {
    for (const id of listDir(path.join(s.dir, "skills"), (x) => fs.existsSync(path.join(s.dir, "skills", x, "SKILL.md")))) {
      out.skills[id] = itemDescription(fs.readFileSync(path.join(s.dir, "skills", id, "SKILL.md"), "utf8"));
    }
    for (const f of listDir(path.join(s.dir, "rules"), (x) => x.endsWith(".md"))) {
      out.rules[f] = itemDescription(fs.readFileSync(path.join(s.dir, "rules", f), "utf8"));
    }
  }
  return out;
}

export function readLibraryItem(kind: LibraryKind, id: string): LibraryItem {
  const found = findItem(kind, id);
  if (!found) throw new ApiError(tr("No se encontró {id}", { id }), 404);
  const content = fs.readFileSync(found.file, "utf8");
  return { kind, id: found.bare, content, description: itemDescription(content), ...(kind === "skill" ? { files: skillExtras(path.dirname(found.file)) } : {}) };
}

/* ── Los archivos de una skill además de su SKILL.md (el estándar: references/, assets/, scripts/) ── */

/** Los archivos de texto de la carpeta de una skill, sin el SKILL.md (los mismos que el motor copia a cada herramienta). */
function skillExtras(dir: string): SkillFile[] {
  const out: SkillFile[] = [];
  const walk = (at: string, rel: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(path.join(at, e.name), r);
      } else if (r !== "SKILL.md" && !skillFileProblem(r)) {
        const content = fs.readFileSync(path.join(at, e.name), "utf8");
        if (!skillFileProblem(r, content)) out.push({ rel: r, content });
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

const FILE_PROBLEM: Record<SkillFileProblem, (rel: string) => string> = {
  empty: () => tr("A un archivo de la skill le falta el nombre"),
  "skill-md": () => tr("SKILL.md es el archivo principal de la skill: se edita arriba, en «Contenido»"),
  name: (rel) => tr("«{rel}»: el nombre va sin espacios ni acentos (letras, números, guiones y puntos)", { rel }),
  hidden: (rel) => tr("«{rel}»: no puede salir de la carpeta de la skill ni ir en una carpeta oculta", { rel }),
  deep: (rel) => tr("«{rel}»: tiene demasiadas carpetas", { rel }),
  type: (rel) => tr("«{rel}»: tiene que ser un archivo de texto (.md, .txt, .json, .yaml, .py, .sh…)", { rel }),
  big: (rel) => tr("«{rel}» es demasiado grande", { rel }),
};

/** Los archivos que llegan de la pantalla, con el nombre limpio y sin repetidos; corta si alguno no vale. */
function checkedFiles(files: SkillFile[]): SkillFile[] {
  if (files.length > SKILL_FILES_MAX) throw new ApiError(tr("Una skill puede tener hasta {max} archivos", { max: SKILL_FILES_MAX }), 400);
  const seen = new Set<string>();
  return files.map((f) => {
    const rel = cleanRel(f.rel);
    const problem = skillFileProblem(rel, f.content);
    if (problem) throw new ApiError(FILE_PROBLEM[problem](rel || f.rel), 400);
    if (seen.has(rel.toLowerCase())) throw new ApiError(tr("Hay dos archivos con el mismo nombre: {rel}", { rel }), 400);
    seen.add(rel.toLowerCase());
    return { rel, content: f.content };
  });
}

/** Deja la carpeta de la skill con esos archivos: escribe los que llegan y borra los de texto que ya no están. */
function syncSkillExtras(dir: string, files: SkillFile[]) {
  const keep = new Set(files.map((f) => f.rel.toLowerCase()));
  for (const old of skillExtras(dir)) if (!keep.has(old.rel.toLowerCase())) fs.rmSync(path.join(dir, ...old.rel.split("/")), { force: true });
  for (const f of files) {
    const file = path.join(dir, ...f.rel.split("/"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, f.content);
  }
  // Las carpetas que quedaron vacías
  const prune = (at: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith(".")) prune(path.join(at, e.name));
    if (at !== dir && !fs.readdirSync(at).length) fs.rmdirSync(at);
  };
  if (fs.existsSync(dir)) prune(dir);
}

/** La copia del pack que se exporta (si la hay) lleva el mismo cambio, así el archivo que se baja está al día. */
function mirrorToPackCopy(pack: string | null, kind: LibraryKind, bare: string, content: string | null, files?: SkillFile[]) {
  if (!pack) return;
  const packRoot = path.join(panelPacksDir(getProjectRoot()), pack);
  if (!fs.existsSync(packRoot)) return;
  const copy = path.join(packContentDir(packRoot), relOf(kind, bare));
  if (content === null) fs.rmSync(kind === "skill" ? path.dirname(copy) : copy, { recursive: true, force: true });
  else {
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.writeFileSync(copy, content);
    if (kind === "skill" && files) syncSkillExtras(path.dirname(copy), files);
  }
}

/** Guarda una skill o una regla (nueva o no) y vuelve a armar los agentes, que las llevan adentro. */
export async function saveLibraryItem(kind: LibraryKind, id: string, content: string, { create = false, files }: { create?: boolean; files?: SkillFile[] } = {}): Promise<LibraryItem> {
  const bare = cleanId(kind, id);
  if (!content.trim()) throw new ApiError(tr("No puede quedar vacía"), 400);
  // Los demás archivos de la skill (si la pantalla los manda): se revisan antes de escribir nada
  const extras = kind === "skill" && files ? checkedFiles(files) : undefined;
  const found = findItem(kind, bare);
  if (create && found) throw new ApiError(tr("Ya hay una con ese nombre"), 409);
  if (!create && !found) throw new ApiError(tr("No se encontró {id}", { id }), 404);
  // Las nuevas van a lo común del proyecto: las ve cualquier equipo
  const file = found?.file ?? path.join(libraryDir(getProjectRoot()), relOf(kind, bare));
  const text = content.endsWith("\n") ? content : `${content}\n`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  if (extras) syncSkillExtras(path.dirname(file), extras);
  mirrorToPackCopy(found?.pack ?? null, kind, bare, text, extras);
  await rebuildTeamAgents();
  return readLibraryItem(kind, bare);
}

/**
 * Importa las skills de una carpeta que eligió la persona (una skill, o una carpeta con varias): cada `SKILL.md` con
 * todo lo que cuelga de su carpeta. Las nuevas van a lo común del proyecto; las que ya existen se pisan solo con
 * `replace` (si no, se devuelven en `existing` y no se toca nada, para que la pantalla pregunte).
 */
export async function importSkills(input: { path: string; content: string }[], { replace = false } = {}): Promise<{ imported: string[]; existing: string[]; skipped: string[] }> {
  const { skills, skipped } = skillsInFolder(input);
  if (!skills.length) throw new ApiError(tr("En esa carpeta no hay ninguna skill: una skill es una carpeta con un archivo SKILL.md"), 400);
  const ready = skills.map((s) => {
    if (!s.content.trim()) throw new ApiError(tr("El SKILL.md de {id} está vacío", { id: s.id }), 400);
    return { ...s, bare: cleanId("skill", s.id), files: checkedFiles(s.files) };
  });
  const existing = ready.filter((s) => findItem("skill", s.bare)).map((s) => s.bare);
  if (existing.length && !replace) return { imported: [], existing, skipped };
  for (const s of ready) {
    const found = findItem("skill", s.bare);
    const file = found?.file ?? path.join(libraryDir(getProjectRoot()), relOf("skill", s.bare));
    const text = s.content.endsWith("\n") ? s.content : `${s.content}\n`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    syncSkillExtras(path.dirname(file), s.files);
    mirrorToPackCopy(found?.pack ?? null, "skill", s.bare, text, s.files);
  }
  await rebuildTeamAgents();
  return { imported: ready.map((s) => s.bare), existing: [], skipped };
}

export async function deleteLibraryItem(kind: LibraryKind, id: string): Promise<void> {
  const found = findItem(kind, id);
  if (!found) return;
  fs.rmSync(kind === "skill" ? path.dirname(found.file) : found.file, { recursive: true, force: true });
  mirrorToPackCopy(found.pack, kind, found.bare, null);
  await rebuildTeamAgents();
}
