import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type JSZip from "jszip";
import { ApiError } from "@/lib/api/client";
import {
  AGENTS_IN_PACK_ERROR,
  conflictingPackAgents,
  applyOpencodeMergePatch,
  applyPackMarker,
  applyTrainingBindings,
  normalizePackBindings,
  packArea,
} from "@opensoma/lib/pack-merge.mjs";
import { installPackTeamIfMissing, packTeamIds, pinTeamsToPacks } from "@opensoma/team/build.mjs";
import { rebuildTeamIfPresentAsync } from "@/lib/fs/team-build";
import { PACK_KINDS, frameworkFilesOf, installPackLibrary, installedPacks, migratePackLibraries, packLibraryDir } from "@opensoma/lib/pack-library.mjs";
import { libraryDir, migrateLegacyLibrary } from "@opensoma/lib/library.mjs";
import { PACK_CONTENT, migratePanelPacks, packContentDir, panelPacksDir, upgradePackContent } from "@opensoma/lib/pack.mjs";

/** Opciones de import: `source` = de dónde vino el pack (se registra en el proyecto). */
type ImportOptions = { force?: boolean; source?: string };
import {
  packBundleSchema,
  packSchema,
  type Pack,
  type PackBundle,
  type PackCreateInput,
  type PackUpdateInput,
} from "@/lib/schemas/pack";
import { tr } from "@/i18n/text";

export type PackFileListItem = {
  id: string;
  description: string;
  path: string;
  updated_at: string;
  bytes: number;
};

/**
 * Proyecto que recibe los packs (Importar pack) en su biblioteca, `.opensoma/library/`.
 * Lo pasa opensoma al levantar el panel (`SKILLFORGE_PROJECT_ROOT`).
 */
export function getProjectRoot(): string {
  if (process.env.SKILLFORGE_PROJECT_ROOT) {
    return path.resolve(process.env.SKILLFORGE_PROJECT_ROOT);
  }
  return path.resolve(process.cwd());
}

/** Biblioteca de opensoma del proyecto (`.opensoma/library`; en proyectos viejos sin migrar, `.opencode`). */
export function getOpencodeRoot(): string {
  return libraryDir(getProjectRoot());
}

/** Proyectos a los que ya se les mudaron las copias de packs de antes (una vez por proceso). */
const migratedPanelPacks = new Set<string>();

/**
 * Donde viven los packs portables (la copia de cada pack importado, para verlo, editarlo y exportarlo):
 * `.opensoma/packs/<nombre>/`, con lo demás de opensoma. Antes iban en `packs/` en la raíz del proyecto: la primera
 * vez se mudan solas (`migratePanelPacks`).
 * Override: `SKILLFORGE_PACKS_ROOT`.
 * No usa el `../packs` del monorepo: eso cargaría packs ajenos sin importar.
 */
export function getPacksRoot(): string {
  if (process.env.SKILLFORGE_PACKS_ROOT) {
    return path.resolve(process.env.SKILLFORGE_PACKS_ROOT);
  }
  const root = getProjectRoot();
  if (!migratedPanelPacks.has(root)) {
    migratedPanelPacks.add(root);
    migratePanelPacks(root);
  }
  return panelPacksDir(root);
}

/** Id de workspace (= basename del proyecto). Solo para import instalado. */
export function getProjectId(): string {
  const base = path.basename(getProjectRoot());
  const id = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return id || "proyecto";
}

function assertSafeSegment(segment: string, label: string): void {
  if (
    !segment ||
    segment === "." ||
    segment.includes("..") ||
    segment.includes("/") ||
    segment.includes("\\") ||
    segment.includes(":") ||
    segment.includes("\0")
  ) {
    throw new ApiError(tr("{label} inválido", { label }), 400);
  }
}

/** `mi-regla` / `mi-regla.md` → `mi-regla.md`; rechaza cualquier cosa que no sea un nombre plano. */
function ruleFileName(ruleId: string): string {
  const name = ruleId.endsWith(".md") ? ruleId : `${ruleId}.md`;
  if (!/^[a-z0-9][a-z0-9._-]*\.md$/i.test(name) || name.includes("..")) {
    throw new ApiError(tr("Rule inválida"), 400);
  }
  return name;
}

/** Tope al descomprimir packs: son markdown/json, nunca cientos de MB. */
const MAX_ARCHIVE_ENTRIES = 5_000;
const MAX_EXTRACTED_BYTES = 50 * 1024 * 1024;

function createExtractionBudget() {
  let entries = 0;
  let bytes = 0;
  return (size: number) => {
    entries += 1;
    bytes += size;
    if (entries > MAX_ARCHIVE_ENTRIES) {
      throw new ApiError(tr("El pack tiene demasiados archivos (máx. {MAX_ARCHIVE_ENTRIES})", { MAX_ARCHIVE_ENTRIES }), 400);
    }
    if (bytes > MAX_EXTRACTED_BYTES) {
      throw new ApiError(tr("El pack descomprimido supera 50 MB"), 400);
    }
  };
}

/** Raíz portable: `.opensoma/packs/<nombre>/`. */
export function packDir(packName: string): string {
  assertSafeSegment(packName, tr("Pack"));
  return path.join(getPacksRoot(), packName);
}

/** El contenido del pack portable: `.opensoma/` (o `.opencode/`, si es una copia de antes que todavía no se pasó). */
export function packContentRoot(packName: string): string {
  return packContentDir(packDir(packName));
}

/** El nombre de la carpeta del contenido de un pack (para mostrar sus rutas). */
function contentName(packName: string): string {
  return path.basename(packContentRoot(packName));
}

export async function resolvePackName(packName: string): Promise<string> {
  assertSafeSegment(packName, tr("Pack"));
  const dir = packDir(packName);
  if (!(await pathExists(dir))) {
    throw new ApiError(tr("No se encontró el pack: {packName}", { packName }), 404);
  }
  if (!(await pathExists(path.join(dir, "PACK.json")))) {
    throw new ApiError(
      `Pack incompleto (falta PACK.json): ${packName}`,
      400,
    );
  }
  return packName;
}

export function skillDir(packName: string, skillId: string): string {
  assertSafeSegment(skillId, tr("Skill"));
  return path.join(packContentRoot(packName), "skills", skillId);
}

export function skillFile(packName: string, skillId: string): string {
  return path.join(skillDir(packName, skillId), "SKILL.md");
}

/** Agente del pack: `.opensoma/agents/<id>.md` (instrucciones, permisos y cómo se suma a un equipo). */
export function agentFile(packName: string, agentId: string): string {
  assertSafeSegment(agentId, tr("Agente"));
  return path.join(packContentRoot(packName), "agents", `${agentId}.md`);
}

export function ruleFile(packName: string, ruleId: string): string {
  return path.join(packContentRoot(packName), "rules", ruleFileName(ruleId));
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export function parseFrontmatterDescription(content: string): string {
  if (!content.startsWith("---")) return "";
  const end = content.indexOf("\n---", 3);
  if (end < 0) return "";
  const block = content.slice(3, end);

  // description: texto en una línea
  const inline = block.match(/^description:\s*(.+)$/m);
  if (inline) {
    const value = inline[1].trim();
    // YAML folded/literal: description: >  o  description: |
    if (value === ">" || value === "|" || value === ">-" || value === "|-") {
      const after = block.slice(inline.index! + inline[0].length);
      const lines: string[] = [];
      for (const line of after.split("\n")) {
        if (/^[a-zA-Z_][\w-]*:/.test(line)) break;
        if (line.trim() === "" && lines.length > 0) break;
        const trimmed = line.replace(/^\s+/, "").trimEnd();
        if (trimmed) lines.push(trimmed);
      }
      return lines.join(" ").trim();
    }
    return value.replace(/^["']|["']$/g, "").trim();
  }
  return "";
}

export function extractTitle(content: string, fallback: string): string {
  const h1 = content.match(/^#\s+(.+)$/m);
  return h1?.[1]?.trim() || fallback;
}

async function fileMeta(filePath: string, id: string, relPath: string): Promise<PackFileListItem> {
  const [stat, content] = await Promise.all([
    fs.stat(filePath),
    fs.readFile(filePath, "utf8"),
  ]);
  const description =
    parseFrontmatterDescription(content) ||
    extractTitle(content, id).slice(0, 120);
  return {
    id,
    description,
    path: relPath,
    updated_at: stat.mtime.toISOString(),
    bytes: stat.size,
  };
}

export async function listSkills(packName: string): Promise<PackFileListItem[]> {
  const resolved = await resolvePackName(packName);
  const dir = path.join(packContentRoot(resolved), "skills");
  if (!(await pathExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const items: PackFileListItem[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = path.join(dir, entry.name, "SKILL.md");
    if (!(await pathExists(file))) continue;
    items.push(
      await fileMeta(
        file,
        entry.name,
        `${contentName(resolved)}/skills/${entry.name}/SKILL.md`,
      ),
    );
  }
  return items.sort((a, b) => a.id.localeCompare(b.id, "es"));
}

export async function listRules(packName: string): Promise<PackFileListItem[]> {
  const resolved = await resolvePackName(packName);
  const dir = path.join(packContentRoot(resolved), "rules");
  if (!(await pathExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const items: PackFileListItem[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const file = path.join(dir, entry.name);
    items.push(
      await fileMeta(file, entry.name, `${contentName(resolved)}/rules/${entry.name}`),
    );
  }
  return items.sort((a, b) => a.id.localeCompare(b.id, "es"));
}

/**
 * Packs instalados antes de que la copia del pack guardara sus agentes: se recuperan de la biblioteca del proyecto
 * (de donde los usan los equipos). Con varios packs instalados, solo los que el pack asigna en sus bindings.
 */
async function backfillPackAgents(packName: string): Promise<void> {
  const dir = path.join(packContentRoot(packName), "agents");
  if (await pathExists(dir)) return;
  if (!(await installedPack(packName))) return;
  const lib = path.join(getOpencodeRoot(), "agents");
  if (!(await pathExists(lib))) return;
  let names = (await fs.readdir(lib)).filter((f) => f.endsWith(".md") && !f.startsWith("team-"));
  try {
    const doc = await readJsonFile<{ packs?: Record<string, unknown> }>(path.join(getOpencodeRoot(), "training-bindings.json"));
    if (Object.keys(doc.packs ?? {}).length > 1) {
      const own = new Set(Object.keys((await readPack(packName)).bindings ?? {}));
      names = names.filter((f) => own.has(f.replace(/\.md$/, "")));
    }
  } catch {
    return;
  }
  if (!names.length) return;
  await fs.mkdir(dir, { recursive: true });
  for (const f of names) await fs.copyFile(path.join(lib, f), path.join(dir, f));
}

export async function listAgents(packName: string): Promise<PackFileListItem[]> {
  const resolved = await resolvePackName(packName);
  await backfillPackAgents(resolved);
  const dir = path.join(packContentRoot(resolved), "agents");
  if (!(await pathExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const items: PackFileListItem[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    items.push(await fileMeta(path.join(dir, entry.name), entry.name.slice(0, -3), `${contentName(resolved)}/agents/${entry.name}`));
  }
  return items.sort((a, b) => a.id.localeCompare(b.id, "es"));
}

/** Equipos listos que trae el pack (`.opensoma/teams/*.yaml`): nombre, de qué se trata (primer comentario) y roles. */
export async function listPackTeams(packName: string): Promise<{ id: string; description: string; roles: string[] }[]> {
  const resolved = await resolvePackName(packName);
  const dir = path.join(packContentRoot(resolved), "teams");
  if (!(await pathExists(dir))) return [];
  const out = [];
  for (const f of (await fs.readdir(dir)).filter((x) => /\.ya?ml$/.test(x)).sort()) {
    const text = await fs.readFile(path.join(dir, f), "utf8");
    const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
    const first = lines.find((l) => l.startsWith("#"))?.replace(/^#\s*/, "") ?? "";
    const start = lines.findIndex((l) => /^roles:\s*$/.test(l));
    const roles: string[] = [];
    if (start >= 0) {
      for (const l of lines.slice(start + 1)) {
        if (/^\S/.test(l)) break;
        const m = /^ {2}([a-z0-9][a-z0-9-]*):\s*$/.exec(l);
        if (m) roles.push(m[1]);
      }
    }
    out.push({ id: f.replace(/\.ya?ml$/, ""), description: first.split(" — ")[0].replace(/\.$/, ""), roles });
  }
  return out;
}

/** @deprecated use listSkills */
export async function listSkillIds(packName: string): Promise<string[]> {
  return (await listSkills(packName)).map((s) => s.id);
}

/** @deprecated use listRules */
export async function listRuleIds(packName: string): Promise<string[]> {
  return (await listRules(packName)).map((r) => r.id);
}

export async function readTextFile(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    throw new ApiError(tr("No se encontró el archivo"), 404);
  }
}

export async function writeTextFile(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, "utf8");
}

export async function deleteSkill(packName: string, skillId: string): Promise<void> {
  const dir = skillDir(packName, skillId);
  if (!(await pathExists(dir))) throw new ApiError(tr("No se encontró la skill"), 404);
  await fs.rm(dir, { recursive: true, force: true });
  await syncPackFileToLibrary(packName, "skill", skillId, null);
}

export async function deleteRule(packName: string, ruleId: string): Promise<void> {
  const file = ruleFile(packName, ruleId);
  if (!(await pathExists(file))) throw new ApiError(tr("No se encontró la rule"), 404);
  await fs.unlink(file);
  await syncPackFileToLibrary(packName, "rule", ruleId, null);
}

export async function deleteAgent(packName: string, agentId: string): Promise<void> {
  const file = agentFile(packName, agentId);
  if (!(await pathExists(file))) throw new ApiError(tr("No se encontró el agente"), 404);
  // Si el equipo del proyecto lo usa (base: <id>), se saca primero del equipo: si no, el equipo queda roto
  if (await installedPack(packName)) {
    const team = await fs.readFile(path.join(getProjectRoot(), "team.yaml"), "utf8").catch(() => "");
    const usesIt = team.split(/\r?\n/).some((line) => line.replace(/["'\s]/g, "") === `base:${agentId}`);
    if (usesIt) {
      throw new ApiError(tr("El equipo del proyecto usa a {agentId}: sacá ese rol en Equipo antes de eliminarlo", { agentId }), 409);
    }
  }
  await fs.unlink(file);
  await syncPackFileToLibrary(packName, "agent", agentId, null);
}

export function defaultAgentMarkdown(agentId: string, description = "", label = ""): string {
  const title = label || agentId.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return `---
description: >
  ${description || tr("Describí en una línea qué hace este agente.")}
mode: subagent
temperature: 0.2
tools:
  skill: true
permission:
  skill:
    "*": allow
  edit:
    "*": ask
  bash:
    "*": ask
  read: allow
  glob: allow
  grep: allow
  list: allow
# Cómo se suma este agente a un equipo (opensoma lo ofrece al agregar un rol)
team:
  - label: "${title}"
    id: "${agentId}"
    stage: "task"
    access: "write"
---

# ${title}

## Tu rol

${description || "…"}

## Cómo trabajás

1. Leé la tarea y el contexto del proyecto antes de empezar.
2. Usá las skills y reglas que te asigna el pack.
3. Si algo no está claro, preguntá antes de suponer.

## Qué entregás

- …
`;
}

export function defaultSkillMarkdown(skillId: string, description = ""): string {
  return `---
name: ${skillId}
description: ${description || tr("Describí qué hace esta skill.")}
license: MIT
compatibility: opencode
---

# ${skillId}

## Antes de empezar

1. Leer el contexto del proyecto
2. Confirmar el alcance con el humano si no está claro

## Qué hacer

- …
`;
}

export function defaultRuleMarkdown(ruleId: string, description = ""): string {
  const title = ruleId.replace(/\.md$/i, "");
  const intro = description ? `\n${description}\n` : "\n";
  return `# ${title}
${intro}
## Regla

- …
`;
}

/* ── Pack metadata (PACK.json + agent-bindings.json) ── */

type PackJson = {
  name: string;
  profile: string;
  owner: string;
  kind?: string;
  requires?: string[];
  contains?: string[];
  notContains?: string[];
  skills?: string[];
  rules?: string[];
  note?: string;
  description?: string;
  area?: string | null;
  version?: string;
  // (lo que traiga de más un pack importado se conserva al guardar)
  [extra: string]: unknown;
};

type BindingsFile = {
  $schema?: string;
  pack?: string;
  area?: string | null;
  description?: string;
  bindings: Pack["bindings"];
};

/** Los nombres (sin extensión) de lo que hay en una carpeta del contenido del pack. */
async function contentIds(packName: string, folder: string, ext: RegExp): Promise<string[]> {
  const dir = path.join(packContentRoot(packName), folder);
  if (!(await pathExists(dir))) return [];
  return (await fs.readdir(dir)).filter((f) => ext.test(f)).map((f) => f.replace(ext, "")).sort((a, b) => a.localeCompare(b, "es"));
}

export function packJsonPath(packName: string): string {
  return path.join(packDir(packName), "PACK.json");
}

export function bindingsPath(packName: string): string {
  return path.join(packDir(packName), "agent-bindings.json");
}

export function bindingsSchemaPath(packName: string): string {
  return path.join(packDir(packName), "agent-bindings.schema.json");
}

export function packReadmePath(packName: string): string {
  return path.join(packDir(packName), "README.md");
}

export async function readPackReadme(packName: string): Promise<{
  content: string;
  path: string;
}> {
  const resolved = await resolvePackName(packName);
  const file = packReadmePath(resolved);
  if (!(await pathExists(file))) {
    return { content: "", path: "README.md" };
  }
  return { content: await readTextFile(file), path: "README.md" };
}

export async function writePackReadme(
  packName: string,
  content: string,
): Promise<{ content: string; path: string }> {
  const resolved = await resolvePackName(packName);
  await writeTextFile(packReadmePath(resolved), content);
  return { content, path: "README.md" };
}

const AGENT_BINDINGS_SCHEMA = {
  $comment: "Optional JSON Schema reference for training pack agent-bindings.json",
  type: "object",
  required: ["pack", "bindings"],
  properties: {
    pack: { type: "string" },
    description: { type: "string" },
    bindings: {
      type: "object",
      additionalProperties: {
        type: "object",
        properties: {
          skills: {
            type: "array",
            items: { type: "string" },
          },
          rules: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["skills"],
      },
    },
  },
} as const;

export async function listPackFolders(): Promise<string[]> {
  const root = getPacksRoot();
  if (!(await pathExists(root))) return [];
  const entries = await fs.readdir(root, { withFileTypes: true });
  const names: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    if (await pathExists(path.join(root, entry.name, "PACK.json"))) {
      names.push(entry.name);
    }
  }
  return names.sort((a, b) => a.localeCompare(b, "es"));
}

async function readJsonFile<T>(filePath: string): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    throw new ApiError(tr("No se pudo leer el archivo del pack"), 404);
  }
}

type TrainingBindingsFile = {
  version?: number;
  activePack?: string;
  active?: Record<string, { pack?: string; skills?: string[]; rules?: string[] }>;
  packs?: Record<
    string,
    { bindings?: Pack["bindings"]; path?: string; installedAt?: string }
  >;
};

async function listSkillDirs(dir: string): Promise<string[]> {
  if (!(await pathExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, "es"));
}

async function listRuleFiles(dir: string): Promise<string[]> {
  if (!(await pathExists(dir))) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, "es"));
}

/** Escribe training-bindings.json en el proyecto (instalación, no pack fuente). */
async function writeInstalledTrainingBindings(input: {
  packName: string;
  profile: string;
  owner: string;
  note: string;
  skills: string[];
  rules: string[];
  bindings: Pack["bindings"];
  /** De dónde vino el pack (ruta del .zip/.rar, o "upload:<nombre>"). */
  source?: string;
  /** Especialidad del pack (backend, frontend…). */
  area?: string | null;
}): Promise<void> {
  const destPath = path.join(getOpencodeRoot(), "training-bindings.json");
  let current: TrainingBindingsFile | null = null;
  if (await pathExists(destPath)) {
    try {
      current = await readJsonFile<TrainingBindingsFile>(destPath);
    } catch {
      /* rewrite */
    }
  }

  // Reglas compartidas con la instalación de packs del motor (`installPackArchive`): los agentes que el pack no menciona conservan su binding.
  const doc = applyTrainingBindings(current, {
    area: input.area ?? null,
    packName: input.packName,
    bindings: input.bindings,
    source: input.source ?? `upload:${input.packName}`,
  }) as TrainingBindingsFile;

  await writeTextFile(destPath, `${JSON.stringify(doc, null, 2)}
`);

  // Metadatos locales del panel en el proyecto (el nombre del archivo es de antes: no se cambia) (no confundir con PACK.json del pack)
  await writeTextFile(
    path.join(getOpencodeRoot(), "skillforge.json"),
    `${JSON.stringify(
      {
        name: input.packName,
        profile: input.profile,
        owner: input.owner,
        note: input.note,
        skills: input.skills,
        rules: input.rules,
      },
      null,
      2,
    )}
`,
  );
}

function bindingsFromTrainingDoc(doc: TrainingBindingsFile): Pack["bindings"] {
  const activePack = doc.activePack;
  const fromPacks =
    activePack && doc.packs?.[activePack]?.bindings
      ? doc.packs[activePack].bindings
      : undefined;
  if (fromPacks && Object.keys(fromPacks).length > 0) {
    return fromPacks;
  }
  const out: Pack["bindings"] = {};
  for (const [agent, binding] of Object.entries(doc.active ?? {})) {
    const skills = Array.isArray(binding.skills) ? binding.skills : [];
    if (!skills.length) continue;
    out[agent] = {
      skills,
      rules: Array.isArray(binding.rules) ? binding.rules : [],
    };
  }
  return out;
}

export async function readPack(packName: string): Promise<Pack> {
  const resolved = await resolvePackName(packName);
  const jsonPath = packJsonPath(resolved);
  const meta = await readJsonFile<PackJson>(jsonPath);

  let bindings: Pack["bindings"] = {};
  const bPath = bindingsPath(resolved);
  if (await pathExists(bPath)) {
    const doc = await readJsonFile<BindingsFile>(bPath);
    bindings = doc.bindings ?? {};
  }

  const [skills, rules, agents, templates, teams] = await Promise.all([
    listSkillIds(resolved),
    listRuleIds(resolved),
    contentIds(resolved, "agents", /\.md$/),
    contentIds(resolved, "templates", /\.md$/),
    contentIds(resolved, "teams", /\.ya?ml$/),
  ]);
  const stat = await fs.stat(jsonPath);

  return packSchema.parse({
    id: resolved,
    name: meta.name || resolved,
    profile: meta.profile || `training-${resolved}`,
    owner: meta.owner || "workspace",
    kind: "training-pack",
    requires: meta.requires ?? ["framework"],
    contains: meta.contains ?? ["skills", "rules"],
    notContains: meta.notContains ?? ["agents"],
    skills: skills.length > 0 ? skills : (meta.skills ?? []),
    rules: rules.length > 0 ? rules : (meta.rules ?? []),
    note: meta.note ?? "",
    description: typeof meta.description === "string" ? meta.description : "",
    area: typeof meta.area === "string" ? meta.area : "",
    version: meta.version === undefined || meta.version === null ? "" : String(meta.version),
    bindings,
    agents,
    templates,
    teams,
    updated_at: stat.mtime.toISOString(),
  });
}

export async function writePackMeta(
  packName: string,
  pack: Pick<
    Pack,
    | "profile"
    | "owner"
    | "kind"
    | "requires"
    | "contains"
    | "notContains"
    | "skills"
    | "rules"
    | "note"
    | "bindings"
  > &
    Partial<Pick<Pack, "description" | "area" | "version">>,
): Promise<void> {
  // No usar resolvePackName: exige PACK.json, y acá justamente lo estamos creando.
  assertSafeSegment(packName, tr("Pack"));
  const resolved = packName;
  await fs.mkdir(packDir(resolved), { recursive: true });
  // Lo que ya tenía el pack (un pack importado trae más datos que estos): se conserva
  const before: PackJson | null = (await pathExists(packJsonPath(resolved))) ? await readJsonFile<PackJson>(packJsonPath(resolved)).catch(() => null) : null;
  const beforeBindings: BindingsFile | null = (await pathExists(bindingsPath(resolved))) ? await readJsonFile<BindingsFile>(bindingsPath(resolved)).catch(() => null) : null;
  const area = pack.area === undefined ? (before?.area ?? undefined) : pack.area.trim() || undefined;
  const packJson: PackJson = {
    ...(before ?? {}),
    name: resolved,
    profile: pack.profile,
    owner: pack.owner,
    kind: pack.kind,
    requires: pack.requires,
    contains: pack.contains,
    notContains: pack.notContains,
    skills: pack.skills,
    rules: pack.rules,
    note: pack.note,
    ...(pack.description === undefined ? {} : { description: pack.description }),
    ...(pack.version === undefined ? {} : { version: pack.version }),
  };
  if (area) packJson.area = area;
  else delete packJson.area;
  await writeTextFile(
    packJsonPath(resolved),
    `${JSON.stringify(packJson, null, 2)}\n`,
  );

  const bindingsDoc: BindingsFile = {
    $schema: "./agent-bindings.schema.json",
    pack: resolved,
    ...(area ? { area } : {}),
    description: beforeBindings?.description ?? "Qué skills, reglas y plantillas recibe cada agente del pack.",
    bindings: pack.bindings,
  };
  await writeTextFile(
    bindingsPath(resolved),
    `${JSON.stringify(bindingsDoc, null, 2)}\n`,
  );
}

function buildPackReadme(name: string, description: string): string {
  return [`# ${name}`, "", description || tr("Un pack de opensoma: agentes, skills, reglas y plantillas para un tipo de trabajo."), "", tr("Para usarlo en otro proyecto: en opensoma, **Equipos → Packs → Importar pack** y elegí el archivo de este pack."), ""].join("\n");
}

export async function createPackOnDisk(input: PackCreateInput): Promise<Pack> {
  const name = input.name.trim();
  assertSafeSegment(name, tr("Pack"));
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    throw new ApiError(tr("El nombre va en minúsculas, con guiones en vez de espacios (ej.: atencion-al-cliente)"), 400);
  }

  const root = packDir(name);
  if (await pathExists(root)) {
    throw new ApiError(tr("Ya existe el pack {name}", { name }), 409);
  }

  // Arrancar con lo de otro pack: se copia todo su contenido (agentes, skills, rules, plantillas, equipos) y lo que
  // le asigna a cada agente; desde ahí es otro pack, y cambiar uno no toca al otro
  const from = input.from ? await readPack(input.from) : null;
  if (from) {
    await fs.cp(packContentRoot(from.name), path.join(root, PACK_CONTENT), { recursive: true });
  }
  await fs.mkdir(path.join(root, PACK_CONTENT, "skills"), { recursive: true });
  await fs.mkdir(path.join(root, PACK_CONTENT, "rules"), { recursive: true });
  await fs.mkdir(path.join(root, PACK_CONTENT, "agents"), { recursive: true });

  const profile = input.profile || `training-${name}`;
  const owner = input.owner || "user";
  const description = (input.description ?? "").trim();
  const area = (input.area ?? "").trim() || (from?.area ?? "");

  await writeTextFile(
    bindingsSchemaPath(name),
    `${JSON.stringify(AGENT_BINDINGS_SCHEMA, null, 2)}\n`,
  );
  await writePackMeta(name, {
    profile,
    owner,
    kind: input.kind ?? "training-pack",
    requires: [],
    contains: ["skills", "rules", "templates"],
    notContains: [],
    skills: from?.skills ?? input.skills ?? [],
    rules: from?.rules ?? input.rules ?? [],
    note: input.note ?? "",
    description,
    area,
    version: (input.version ?? "").trim() || "0.1",
    bindings: from?.bindings ?? input.bindings ?? {},
  });

  await writeTextFile(packReadmePath(name), buildPackReadme(name, description));

  return readPack(name);
}

export async function updatePackOnDisk(
  packName: string,
  patch: PackUpdateInput,
): Promise<Pack> {
  const current = await readPack(packName);
  const nextName = patch.name ?? current.name;

  if (nextName !== current.name) {
    throw new ApiError(
      tr("El nombre es el directorio del pack (packs/<nombre>). No se puede renombrar desde opensoma"),
      400,
    );
  }

  const merged = {
    profile: patch.profile ?? current.profile,
    owner: patch.owner ?? current.owner,
    kind: patch.kind ?? current.kind,
    requires: patch.requires ?? current.requires,
    contains: patch.contains ?? current.contains,
    notContains: patch.notContains ?? current.notContains,
    skills: patch.skills ?? current.skills,
    rules: patch.rules ?? current.rules,
    note: patch.note ?? current.note,
    description: patch.description ?? current.description,
    area: patch.area ?? current.area,
    version: patch.version ?? current.version,
    bindings: patch.bindings ?? current.bindings,
  };

  await writePackMeta(current.name, merged);
  if (patch.bindings) await syncPackBindingsToLibrary(current.name, merged.bindings);
  return readPack(current.name);
}

export async function deletePackOnDisk(packName: string): Promise<void> {
  const resolved = await resolvePackName(packName);
  await fs.rm(packDir(resolved), { recursive: true, force: true });
}

/**
 * ZIP del pack portable (`.opensoma/packs/<id>/`) listo para importar en otro proyecto. Su contenido va siempre en `.opensoma/`
 * (una copia de antes, con `.opencode/`, sale ya con el formato nuevo).
 */
export async function exportPackZip(packName: string): Promise<Buffer> {
  const resolved = await resolvePackName(packName);
  const root = packDir(resolved);
  const content = packContentRoot(resolved);
  if (!(await pathExists(content))) {
    throw new ApiError(tr("Falta {PACK_CONTENT}/ en el pack", { PACK_CONTENT }), 400);
  }

  const Zip = (await import("jszip")).default;
  const zip = new Zip();

  for (const fileName of [
    "PACK.json",
    "agent-bindings.json",
    "agent-bindings.schema.json",
    "README.md",
  ]) {
    const abs = path.join(root, fileName);
    if (await pathExists(abs)) {
      zip.file(`${resolved}/${fileName}`, await fs.readFile(abs));
    }
  }

  if (await pathExists(path.join(root, "templates"))) {
    await addDirToZip(zip, path.join(root, "templates"), `${resolved}/templates`);
  }

  await addDirToZip(zip, content, `${resolved}/${PACK_CONTENT}`);
  const buf = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  return Buffer.from(buf);
}

async function addDirToZip(
  zip: JSZip,
  dir: string,
  prefix: string,
): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    const rel = `${prefix}/${entry.name}`.replace(/\\/g, "/");
    if (entry.isDirectory()) {
      await addDirToZip(zip, full, rel);
    } else {
      zip.file(rel, await fs.readFile(full));
    }
  }
}

/**
 * Importa un .zip (pack o solo su contenido) sumando skills/rules a la biblioteca del proyecto.
 */
export async function importPackZip(
  zipBuffer: Buffer,
  options?: ImportOptions,
): Promise<Pack> {
  const Zip = (await import("jszip")).default;
  const zip = await Zip.loadAsync(zipBuffer);
  const names = Object.keys(zip.files);
  if (!names.length) {
    throw new ApiError(tr("Zip vacío"), 400);
  }

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "skillforge-pack-"));
  const charge = createExtractionBudget();
  try {
    for (const name of names) {
      const entry = zip.files[name];
      if (entry.dir) continue;
      const safe = name.replace(/^[/\\]+/, "").replace(/\\/g, "/");
      if (!safe || safe.includes("..") || safe.includes(":")) {
        throw new ApiError(tr("Entrada de zip inválida: {name}", { name }), 400);
      }
      const dest = path.join(tmpRoot, ...safe.split("/"));
      await fs.mkdir(path.dirname(dest), { recursive: true });
      const data = await entry.async("nodebuffer");
      charge(data.length);
      await fs.writeFile(dest, data);
    }

    const extractedOpencode = await findOpencodeRootInDir(tmpRoot);
    // await obligatorio: si no, el finally borra el tmp antes de leer agent-bindings
    return await mergePackOpencodeIntoProject(extractedOpencode, {
      ...options,
      searchRoot: tmpRoot,
    });
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Importa un .rar (pack o solo su contenido) sumando skills/rules a la biblioteca del proyecto.
 */
export async function importPackRar(
  rarBuffer: Buffer,
  options?: ImportOptions,
): Promise<Pack> {
  const { createExtractorFromData } = await import("node-unrar-js");
  const extractor = await createExtractorFromData({
    // Copia a un ArrayBuffer propio (el Buffer puede venir de un SharedArrayBuffer/pool)
    data: Uint8Array.from(rarBuffer).buffer,
  });

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "skillforge-pack-"));
  const charge = createExtractionBudget();
  try {
    const { files } = extractor.extract({});
    let added = 0;
    for (const file of files) {
      const header = file.fileHeader;
      if (!header || header.flags?.directory) continue;
      const safe = String(header.name || "")
        .replace(/^[/\\]+/, "")
        .replace(/\\/g, "/");
      if (!safe || safe.includes("..") || safe.includes(":")) {
        throw new ApiError(tr("Entrada de rar inválida: {name}", { name: header.name }), 400);
      }
      if (!file.extraction) continue;
      charge(file.extraction.length);
      const dest = path.join(tmpRoot, ...safe.split("/"));
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, Buffer.from(file.extraction));
      added += 1;
    }
    if (!added) {
      throw new ApiError(tr("Rar vacío"), 400);
    }

    const extractedOpencode = await findOpencodeRootInDir(tmpRoot);
    return await mergePackOpencodeIntoProject(extractedOpencode, {
      ...options,
      searchRoot: tmpRoot,
    });
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Importa .zip/.rar desde una ruta local del disco
 * (mismo contrato que `installPackArchive` del motor, para .zip y .rar).
 */
export async function importPackFromPath(
  sourcePath: string,
  options?: { force?: boolean },
): Promise<Pack> {
  const trimmed = sourcePath.trim();
  const abs = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(getProjectRoot(), trimmed);
  if (!(await pathExists(abs))) {
    throw new ApiError(tr("No se encontró la ruta: {abs}", { abs }), 404);
  }

  const st = await fs.stat(abs);
  if (st.isDirectory()) {
    throw new ApiError(
      tr("Solo se aceptan archivos .zip o .rar, no carpetas"),
      400,
    );
  }
  if (!st.isFile()) {
    throw new ApiError(tr("La ruta debe ser un archivo .zip o .rar"), 400);
  }
  if (/\.rar$/i.test(abs)) {
    return await importPackRar(await fs.readFile(abs), { ...options, source: abs });
  }
  if (!/\.zip$/i.test(abs)) {
    throw new ApiError(tr("El archivo debe ser un .zip o .rar de pack"), 400);
  }
  return await importPackZip(await fs.readFile(abs), { ...options, source: abs });
}

async function mergePackOpencodeIntoProject(
  extractedOpencode: string,
  options?: ImportOptions & { searchRoot?: string },
): Promise<Pack> {
  // Proyecto con la biblioteca vieja en .opencode/: se pasa a .opensoma/library antes de sumar el pack
  migrateLegacyLibrary(getProjectRoot());
  const dest = getOpencodeRoot();
  const projectRoot = getProjectRoot();

  // Mismo criterio que `installPackArchive` del motor: un pack puede traer agentes propios, no reemplazar los del framework.
  const packAgents = path.join(extractedOpencode, "agents");
  if (await pathExists(packAgents)) {
    const frameworkAgents = path.join(packContentDir(path.resolve(process.cwd(), "..", "engine", "pack")), "agents");
    const clash = conflictingPackAgents(
      await fs.readdir(packAgents),
      (await pathExists(frameworkAgents)) ? await fs.readdir(frameworkAgents) : [],
    );
    if (clash.length) throw new ApiError(`${AGENTS_IN_PACK_ERROR} (${clash.join(", ")})`, 400);
  }

  if (!(await pathExists(dest))) {
    await fs.mkdir(dest, { recursive: true });
  }

  const searchRoot = options?.searchRoot ?? path.dirname(extractedOpencode);
  const packRoot = await resolvePackRoot(
    extractedOpencode,
    searchRoot,
  );
  const agentBindings = await findAgentBindingsFile(
    extractedOpencode,
    searchRoot,
  );
  const packJsonFile = packRoot
    ? path.join(packRoot, "PACK.json")
    : null;
  const packJsonExists =
    packJsonFile !== null && (await pathExists(packJsonFile));

  const projectId = getProjectId();
  let profile = `project-${projectId}`;
  let owner = "workspace";
  let note = "";
  let kind: Pack["kind"] = "training-pack";
  let requires = ["framework"];
  let contains: Pack["contains"] = ["skills", "rules"];
  let notContains = ["agents"];
  let bindings: Pack["bindings"] = {};
  let packName = projectId;
  let area: string | null = null;
  let packMeta: PackJson | null = null;

  if (packJsonExists && packJsonFile) {
    const meta = await readJsonFile<PackJson>(packJsonFile);
    packMeta = meta;
    if (meta.name) packName = meta.name;
    if (meta.profile) profile = meta.profile;
    if (meta.owner) owner = meta.owner;
    if (typeof meta.note === "string") note = meta.note;
    if (meta.kind === "training-pack") kind = meta.kind;
    if (Array.isArray(meta.requires) && meta.requires.length) {
      requires = meta.requires;
    }
    if (Array.isArray(meta.contains) && meta.contains.length) {
      contains = meta.contains.filter((c): c is Pack["contains"][number] =>
        c === "skills" || c === "rules" || c === "templates",
      );
      if (!contains.length) contains = ["skills", "rules"];
    }
    if (Array.isArray(meta.notContains)) {
      notContains = meta.notContains;
    }
  }

  if (agentBindings) {
    const doc = await readJsonFile<BindingsFile>(agentBindings);
    try {
      // Mapeo exacto del pack (planner → backend-java-architect, etc.)
      bindings = normalizePackBindings(doc);
      area = packArea(doc, packMeta);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : String(err), 400);
    }
  } else if (packJsonExists) {
    throw new ApiError(
      tr("El pack no tiene agent-bindings.json. Sin eso no se mapean agentes a skills"),
      400,
    );
  }

  // Lo que queda registrado es de dónde vino el pack, no la carpeta temporal de extracción.
  const source = options?.source ?? `upload:${packName}`;

  // Agentes base, skills, reglas, plantillas y equipos del pack: en su carpeta de la biblioteca, así no se mezclan con
  // los de otros packs (cada equipo usa los suyos). Lo demás que trae (comandos, requisitos…) va a la común, como antes.
  const frameworkPack = path.resolve(process.cwd(), "..", "engine", "pack");
  // Los equipos que no dicen qué packs usan quedan con los que ya estaban (no reciben lo del pack nuevo sin decidirlo)
  pinTeamsToPacks(projectRoot, installedPacks(projectRoot).filter((p: string) => p !== packName));
  installPackLibrary(projectRoot, packName, extractedOpencode, frameworkFilesOf(existsSync(frameworkPack) ? frameworkPack : null));
  for (const entry of await fs.readdir(extractedOpencode, { withFileTypes: true })) {
    if ((PACK_KINDS as string[]).includes(entry.name) || entry.name === "node_modules" || entry.name === ".git") continue;
    await fs.cp(path.join(extractedOpencode, entry.name), path.join(dest, entry.name), { recursive: true, force: true });
  }

  if (packRoot) {
    await mergeOpencodeJsonFromPack(projectRoot, packRoot, {
      force: options?.force ?? false,
    });
    await updateOpensomaPackMarker(projectRoot, packName, profile, source);
  }

  // Las skills y reglas de este pack (no todas las del proyecto)
  const skillsOnDisk = await listSkillDirs(path.join(extractedOpencode, "skills"));
  const rulesOnDisk = await listRuleFiles(path.join(extractedOpencode, "rules"));

  await writeInstalledTrainingBindings({
    packName,
    profile,
    owner,
    note,
    skills: skillsOnDisk,
    rules: rulesOnDisk,
    bindings,
    source,
    area,
  });

  // El panel lista/edita .opensoma/packs/<nombre>/; lo que se suma a la biblioteca del proyecto no alcanza.
  await materializePortablePack({
    packName,
    packRoot,
    extractedOpencode,
    profile,
    owner,
    note,
    kind,
    requires,
    contains,
    notContains,
    skills: skillsOnDisk,
    rules: rulesOnDisk,
    bindings,
  });

  // El pack trae equipos listos (teams/ de su contenido): si el proyecto no tiene equipo, se crea con el primero
  installPackTeamIfMissing(projectRoot, packTeamIds(extractedOpencode), packName);
  refreshTeamAgents();
  return readPack(packName);
}

/**
 * Los agentes del equipo (team.yaml → team-*.md) llevan las skills/rules adentro:
 * al instalar un pack se regeneran, igual que con `installPackArchive` del motor.
 */
function refreshTeamAgents() {
  const frameworkPack = path.resolve(process.cwd(), "..", "engine", "pack");
  // Aparte y sin esperar: instalar el pack no depende de esto y armar el equipo puede tardar
  rebuildTeamIfPresentAsync(getProjectRoot(), existsSync(frameworkPack) ? frameworkPack : null)
    .then((result) => {
      if (result?.error) console.warn(`[panel] no se pudo regenerar el equipo: ${result.error}`);
    })
    .catch((err) => console.warn(`[panel] no se pudo regenerar el equipo: ${err instanceof Error ? err.message : err}`));
}

/** Registro del pack en la biblioteca del proyecto (training-bindings.json → packs), o null si no está instalado. */
async function installedPack(packName: string): Promise<{ path?: string; area?: string } | null> {
  const file = path.join(getOpencodeRoot(), "training-bindings.json");
  if (!(await pathExists(file))) return null;
  try {
    const doc = await readJsonFile<{ packs?: Record<string, { path?: string; area?: string }> }>(file);
    return doc.packs?.[packName] ?? null;
  } catch {
    return null;
  }
}

/**
 * Una skill, rule o agente editado en Packs: si el pack está instalado en el proyecto, el cambio va también a la biblioteca
 * (`.opensoma/library`, de donde salen los agentes) y se regeneran los agentes. `content: null` = se borró.
 * Devuelve true si se aplicó al proyecto.
 */
export async function syncPackFileToLibrary(
  packName: string,
  kind: "skill" | "rule" | "agent",
  id: string,
  content: string | null,
): Promise<boolean> {
  if (!(await installedPack(packName))) return false;
  // Cada pack tiene su carpeta en la biblioteca (no se mezcla con los demás). Proyecto de antes: primero se arma
  // la carpeta completa del pack (si no, quedaría solo con el archivo editado)
  const frameworkPack = path.resolve(process.cwd(), "..", "engine", "pack");
  migratePackLibraries(getProjectRoot(), frameworkFilesOf(existsSync(frameworkPack) ? frameworkPack : null));
  const lib = packLibraryDir(getProjectRoot(), packName);
  if (kind === "agent") {
    assertSafeSegment(id, tr("Agente"));
    const file = path.join(lib, "agents", `${id}.md`);
    if (content === null) await fs.rm(file, { force: true });
    else await writeTextFile(file, content);
  } else if (kind === "skill") {
    assertSafeSegment(id, tr("Skill"));
    const dir = path.join(lib, "skills", id);
    if (content === null) await fs.rm(dir, { recursive: true, force: true });
    else await writeTextFile(path.join(dir, "SKILL.md"), content);
  } else {
    const file = path.join(lib, "rules", ruleFileName(id));
    if (content === null) await fs.rm(file, { force: true });
    else await writeTextFile(file, content);
  }
  refreshTeamAgents();
  return true;
}

/** Asignaciones (qué skills/rules recibe cada agente) editadas en Packs: si el pack está instalado, rigen en el proyecto. */
async function syncPackBindingsToLibrary(packName: string, bindings: Pack["bindings"]): Promise<boolean> {
  const entry = await installedPack(packName);
  if (!entry) return false;
  await writeInstalledTrainingBindingsOnly(packName, bindings, entry);
  refreshTeamAgents();
  return true;
}

async function writeInstalledTrainingBindingsOnly(
  packName: string,
  bindings: Pack["bindings"],
  entry: { path?: string; area?: string },
): Promise<void> {
  const destPath = path.join(getOpencodeRoot(), "training-bindings.json");
  const current = await readJsonFile<TrainingBindingsFile>(destPath);
  const doc = applyTrainingBindings(current, {
    area: entry.area ?? null,
    packName,
    bindings,
    source: entry.path ?? `upload:${packName}`,
  }) as TrainingBindingsFile;
  await writeTextFile(destPath, `${JSON.stringify(doc, null, 2)}\n`);
}

/**
 * Escribe el pack portable en `packs/<nombre>/` tras importar al proyecto.
 * Sin esto, la UI navega a /packs/<id> y responde 404.
 */
async function materializePortablePack(input: {
  packName: string;
  packRoot: string | null;
  extractedOpencode: string;
  profile: string;
  owner: string;
  note: string;
  kind: Pack["kind"];
  requires: string[];
  contains: Pack["contains"];
  notContains: string[];
  skills: string[];
  rules: string[];
  bindings: Pack["bindings"];
}): Promise<void> {
  assertSafeSegment(input.packName, tr("Pack"));
  const dest = packDir(input.packName);
  const hasFullPack =
    input.packRoot !== null &&
    (await pathExists(path.join(input.packRoot, "PACK.json")));

  if (hasFullPack && input.packRoot) {
    const srcAbs = path.resolve(input.packRoot);
    const destAbs = path.resolve(dest);
    if (srcAbs !== destAbs) {
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.rm(dest, { recursive: true, force: true }).catch(() => undefined);
      await fs.cp(input.packRoot, dest, {
        recursive: true,
        force: true,
        filter: (src) => {
          const base = path.basename(src);
          if (base === "node_modules" || base === ".git") return false;
          return true;
        },
      });
    }
    // Un pack de antes (con .opencode/) queda guardado con el formato nuevo
    upgradePackContent(dest);
  } else {
    const content = packContentDir(dest);
    await fs.mkdir(path.join(content, "skills"), { recursive: true });
    await fs.mkdir(path.join(content, "rules"), { recursive: true });

    const srcSkills = path.join(input.extractedOpencode, "skills");
    const srcRules = path.join(input.extractedOpencode, "rules");
    const srcAgents = path.join(input.extractedOpencode, "agents");
    if (await pathExists(srcAgents)) {
      await fs.cp(srcAgents, path.join(content, "agents"), { recursive: true, force: true });
    }
    if (await pathExists(srcSkills)) {
      await fs.cp(srcSkills, path.join(content, "skills"), {
        recursive: true,
        force: true,
      });
    }
    if (await pathExists(srcRules)) {
      await fs.cp(srcRules, path.join(content, "rules"), {
        recursive: true,
        force: true,
      });
    }
  }

  // listSkillIds exige PACK.json; stub si el zip solo traía el contenido
  if (!(await pathExists(packJsonPath(input.packName)))) {
    await writeTextFile(
      packJsonPath(input.packName),
      `${JSON.stringify(
        {
          name: input.packName,
          profile: input.profile,
          owner: input.owner,
        },
        null,
        2,
      )}\n`,
    );
  }

  const skillsOnPack = await listSkillIds(input.packName).catch(() => [] as string[]);
  const rulesOnPack = await listRuleIds(input.packName).catch(() => [] as string[]);
  const skills = skillsOnPack.length > 0 ? skillsOnPack : input.skills;
  const rules = rulesOnPack.length > 0 ? rulesOnPack : input.rules;

  await writePackMeta(input.packName, {
    profile: input.profile,
    owner: input.owner,
    kind: input.kind,
    requires: input.requires,
    contains: input.contains,
    notContains: input.notContains,
    skills,
    rules,
    note: input.note,
    bindings: input.bindings,
  });

  if (!(await pathExists(bindingsSchemaPath(input.packName)))) {
    await writeTextFile(
      bindingsSchemaPath(input.packName),
      `${JSON.stringify(AGENT_BINDINGS_SCHEMA, null, 2)}\n`,
    );
  }
  if (!(await pathExists(packReadmePath(input.packName)))) {
    await writeTextFile(
      packReadmePath(input.packName),
      buildPackReadme(input.packName, input.note),
    );
  }
}

/** Raíz del pack (donde viven PACK.json y agent-bindings.json). */
async function resolvePackRoot(
  extractedOpencode: string,
  searchRoot: string,
): Promise<string | null> {
  const parent = path.dirname(extractedOpencode);
  if (await pathExists(path.join(parent, "PACK.json"))) return parent;
  if (await pathExists(path.join(parent, "agent-bindings.json"))) return parent;
  if (await pathExists(path.join(searchRoot, "PACK.json"))) return searchRoot;

  try {
    const entries = await fs.readdir(searchRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const nested = path.join(searchRoot, entry.name);
      if (await pathExists(path.join(nested, "PACK.json"))) return nested;
      if (await pathExists(path.join(nested, "agent-bindings.json"))) {
        return nested;
      }
    }
  } catch {
    /* ignore */
  }
  return parent;
}

/**
 * Aplica templates/opencode.merge.json del pack sobre opencode.json del proyecto
 * (mismo contrato que `installPackArchive` del motor).
 */
async function mergeOpencodeJsonFromPack(
  targetDir: string,
  packRoot: string,
  options: { force: boolean },
): Promise<void> {
  const mergePath = path.join(packRoot, "templates", "opencode.merge.json");
  const targetJsonPath = path.join(targetDir, "opencode.json");
  if (!(await pathExists(mergePath))) return;
  if (!(await pathExists(targetJsonPath))) return;

  const merged = applyOpencodeMergePatch(
    await readJsonFile<Record<string, unknown>>(targetJsonPath),
    await readJsonFile<Record<string, unknown>>(mergePath),
    { force: options.force },
  );
  await writeTextFile(targetJsonPath, `${JSON.stringify(merged, null, 2)}
`);
}

async function updateOpensomaPackMarker(
  targetDir: string,
  name: string,
  profile: string,
  source: string,
): Promise<void> {
  const markerPath = path.join(libraryDir(targetDir), ".opensoma-pack");
  let current: unknown = null;
  if (await pathExists(markerPath)) {
    try {
      current = await readJsonFile<unknown>(markerPath);
    } catch {
      /* rewrite */
    }
  }
  const marker = applyPackMarker(current, { name, source, profile: profile || null });
  await writeTextFile(markerPath, `${JSON.stringify(marker, null, 2)}
`);
}

async function findAgentBindingsFile(
  extractedOpencode: string,
  searchRoot: string,
): Promise<string | null> {
  const candidates = [
    path.join(path.dirname(extractedOpencode), "agent-bindings.json"),
    path.join(extractedOpencode, "agent-bindings.json"),
    path.join(searchRoot, "agent-bindings.json"),
  ];
  for (const candidate of candidates) {
    if (await pathExists(candidate)) return candidate;
  }

  try {
    const entries = await fs.readdir(searchRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const nested = path.join(searchRoot, entry.name, "agent-bindings.json");
      if (await pathExists(nested)) return nested;
    }
  } catch {
    /* sin búsqueda ampliada */
  }
  return null;
}

async function findOpencodeRootInDir(tmpRoot: string): Promise<string> {
  const candidates: string[] = [];

  async function walk(dir: string, depth: number) {
    if (depth > 12) return;
    if (await pathExists(path.join(dir, "skills"))) {
      candidates.push(dir);
      return;
    }
    // El contenido del pack: .opensoma/ (o .opencode/, en los packs de antes)
    for (const name of [PACK_CONTENT, ".opencode"]) {
      if (await pathExists(path.join(dir, name, "skills"))) {
        candidates.push(path.join(dir, name));
        return;
      }
    }
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      await walk(path.join(dir, entry.name), depth + 1);
    }
  }

  await walk(tmpRoot, 0);

  if (candidates.length === 1) return candidates[0];
  if (candidates.length === 0) {
    throw new ApiError(
      tr("No se encontró un pack válido (carpeta con {PACK_CONTENT}/skills o skills/)", { PACK_CONTENT }),
      400,
    );
  }
  throw new ApiError(tr("El archivo tiene varios packs. Exportá uno solo"), 400);
}

export async function exportPackBundle(packName: string): Promise<PackBundle> {
  const pack = await readPack(packName);
  const skills: Record<string, string> = {};
  const rules: Record<string, string> = {};

  for (const id of pack.skills) {
    const file = skillFile(packName, id);
    if (await pathExists(file)) {
      skills[id] = await fs.readFile(file, "utf8");
    }
  }
  for (const id of pack.rules) {
    const file = ruleFile(packName, id);
    if (await pathExists(file)) {
      rules[id] = await fs.readFile(file, "utf8");
    }
  }

  return packBundleSchema.parse({
    format: "skillforge-pack",
    version: 1,
    pack: {
      name: pack.name,
      profile: pack.profile,
      owner: pack.owner,
      kind: pack.kind,
      requires: pack.requires,
      contains: pack.contains,
      notContains: pack.notContains,
      skills: pack.skills,
      rules: pack.rules,
      note: pack.note,
    },
    bindings: {
      pack: pack.name,
      description:
        "Maps framework core agents → skills/rules of this training pack. User-editable.",
      bindings: pack.bindings,
    },
    skills,
    rules,
  });
}

export async function importPackBundle(
  bundleRaw: unknown,
  options?: { force?: boolean },
): Promise<Pack> {
  void options?.force;
  const bundle = packBundleSchema.parse(bundleRaw);
  const opencode = getOpencodeRoot();

  // Validar todos los nombres antes de escribir nada en disco.
  const packName = bundle.pack.name;
  assertSafeSegment(packName, tr("Pack"));
  const skillEntries = Object.entries(bundle.skills);
  for (const [skillId] of skillEntries) assertSafeSegment(skillId, tr("Skill"));
  const ruleEntries = Object.entries(bundle.rules).map(
    ([ruleId, content]) => [ruleFileName(ruleId), content] as const,
  );

  if (!(await pathExists(opencode))) {
    await fs.mkdir(path.join(opencode, "skills"), { recursive: true });
    await fs.mkdir(path.join(opencode, "rules"), { recursive: true });
  }

  for (const [skillId, content] of skillEntries) {
    const file = path.join(opencode, "skills", skillId, "SKILL.md");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await writeTextFile(file, content);
  }
  for (const [name, content] of ruleEntries) {
    await fs.mkdir(path.join(opencode, "rules"), { recursive: true });
    await writeTextFile(path.join(opencode, "rules", name), content);
  }

  const skills = skillEntries.length
    ? skillEntries.map(([skillId]) => skillId)
    : bundle.pack.skills;
  const rules = ruleEntries.length
    ? ruleEntries.map(([name]) => name)
    : bundle.pack.rules;
  const bindings = bundle.bindings.bindings ?? {};

  await writeInstalledTrainingBindings({
    packName,
    profile: bundle.pack.profile,
    owner: bundle.pack.owner,
    note: bundle.pack.note ?? "",
    skills,
    rules,
    bindings,
  });

  const portableContent = packContentRoot(packName);
  await fs.mkdir(path.join(portableContent, "skills"), {
    recursive: true,
  });
  await fs.mkdir(path.join(portableContent, "rules"), {
    recursive: true,
  });
  for (const [skillId, content] of skillEntries) {
    const file = path.join(portableContent, "skills", skillId, "SKILL.md");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await writeTextFile(file, content);
  }
  for (const [name, content] of ruleEntries) {
    await writeTextFile(
      path.join(portableContent, "rules", name),
      content,
    );
  }

  await writePackMeta(packName, {
    profile: bundle.pack.profile,
    owner: bundle.pack.owner,
    kind: bundle.pack.kind,
    requires: bundle.pack.requires,
    contains: bundle.pack.contains,
    notContains: bundle.pack.notContains,
    skills,
    rules,
    note: bundle.pack.note ?? "",
    bindings,
  });
  if (!(await pathExists(bindingsSchemaPath(packName)))) {
    await writeTextFile(
      bindingsSchemaPath(packName),
      `${JSON.stringify(AGENT_BINDINGS_SCHEMA, null, 2)}\n`,
    );
  }
  if (!(await pathExists(packReadmePath(packName)))) {
    await writeTextFile(
      packReadmePath(packName),
      buildPackReadme(packName, bundle.pack.note ?? ""),
    );
  }

  refreshTeamAgents();
  return readPack(packName);
}

export async function syncPackFileLists(packName: string): Promise<void> {
  if (!(await pathExists(packDir(packName)))) return;
  const current = await readPack(packName);
  const skills = await listSkillIds(packName);
  const rules = await listRuleIds(packName);
  await writePackMeta(packName, { ...current, skills, rules });
}

