import fs from "node:fs/promises";
import path from "node:path";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot, pathExists } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

export type BrowseEntry = {
  name: string;
  path: string;
  kind: "dir" | "zip";
  isPack: boolean;
};

export type BrowseResult = {
  path: string;
  parent: string | null;
  entries: BrowseEntry[];
};

/** Evita salir demasiado: raíz = drive (win) o `/` (posix) del proyecto. */
function browseCeiling(): string {
  const root = path.parse(getProjectRoot()).root;
  return root;
}

function resolveBrowsePath(requested?: string | null): string {
  const project = getProjectRoot();
  if (!requested?.trim()) return project;
  const abs = path.isAbsolute(requested)
    ? path.resolve(requested.trim())
    : path.resolve(project, requested.trim());
  const ceiling = browseCeiling();
  const rel = path.relative(ceiling, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new ApiError(tr("Ruta fuera del disco permitido"), 400);
  }
  return abs;
}

async function looksLikePack(dir: string): Promise<boolean> {
  if (await pathExists(path.join(dir, "PACK.json"))) return true;
  if (await pathExists(path.join(dir, "agent-bindings.json"))) return true;
  if (await pathExists(path.join(dir, ".opensoma", "skills"))) return true;
  // Un pack de antes trae su contenido en .opencode/
  if (await pathExists(path.join(dir, ".opencode", "skills"))) return true;
  if (await pathExists(path.join(dir, ".opensoma", "library", "skills"))) return true;
  return false;
}

export async function browseDirectory(
  requested?: string | null,
): Promise<BrowseResult> {
  const current = resolveBrowsePath(requested);
  if (!(await pathExists(current))) {
    throw new ApiError(tr("No se encontró la carpeta: {current}", { current }), 404);
  }
  const st = await fs.stat(current);
  if (!st.isDirectory()) {
    throw new ApiError(tr("La ruta no es una carpeta"), 400);
  }

  const ceiling = browseCeiling();
  const parentDir = path.dirname(current);
  const parent =
    path.resolve(parentDir) === path.resolve(current)
      ? null
      : path.relative(ceiling, parentDir).startsWith("..")
        ? null
        : parentDir;

  const names = await fs.readdir(current, { withFileTypes: true });
  const entries: BrowseEntry[] = [];

  for (const entry of names) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      entries.push({
        name: entry.name,
        path: full,
        kind: "dir",
        isPack: await looksLikePack(full),
      });
      continue;
    }
    if (entry.isFile() && /\.zip$/i.test(entry.name)) {
      entries.push({
        name: entry.name,
        path: full,
        kind: "zip",
        isPack: true,
      });
    }
  }

  entries.sort((a, b) => {
    if (a.isPack !== b.isPack) return a.isPack ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name, "es");
  });

  return { path: current, parent, entries };
}
