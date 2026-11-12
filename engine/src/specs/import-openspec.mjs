import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { listSpecs, writeSpec } from "./store.mjs";

const slug = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "spec";

/**
 * Trae las especificaciones de OpenSpec (`openspec/specs/<dominio>/spec.md`, y los cambios en
 * `openspec/changes/<cambio>/specs/<dominio>/spec.md`) a `specs/` de opensoma. La trazabilidad
 * (`openspec/specs/_sources.md`) va a `specs/fuentes/openspec.md`. No pisa lo que ya existe.
 * @returns {{ imported: string[], skipped: string[] }}
 */
export function importOpenspec(projectRoot, openspecDir = join(projectRoot, "openspec")) {
  if (!existsSync(join(openspecDir, "specs")) && !existsSync(join(openspecDir, "changes"))) {
    throw new Error(`No hay especificaciones de OpenSpec en ${openspecDir} (falta specs/ o changes/).`);
  }
  const existing = new Set(listSpecs(projectRoot).map((s) => s.id));
  const imported = [];
  const skipped = [];
  const bring = (id, file, source) => {
    if (existing.has(id)) return skipped.push(id);
    const content = readFileSync(file, "utf8");
    if (!content.trim()) return;
    writeSpec(projectRoot, { id, content, source });
    existing.add(id);
    imported.push(id);
  };
  const isDir = (p) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const specs = join(openspecDir, "specs");
  if (existsSync(specs)) {
    for (const d of readdirSync(specs)) {
      const file = join(specs, d, "spec.md");
      if (isDir(join(specs, d)) && existsSync(file)) bring(`${slug(d)}/spec`, file, `openspec/specs/${d}/spec.md`);
    }
    const sources = join(specs, "_sources.md");
    if (existsSync(sources)) bring("fuentes/openspec", sources, "openspec/specs/_sources.md");
  }
  const changes = join(openspecDir, "changes");
  if (existsSync(changes)) {
    for (const ch of readdirSync(changes).filter((x) => x !== "archive" && isDir(join(changes, x)))) {
      const chSpecs = join(changes, ch, "specs");
      if (!existsSync(chSpecs)) continue;
      for (const d of readdirSync(chSpecs)) {
        const file = join(chSpecs, d, "spec.md");
        if (existsSync(file)) bring(`${slug(d)}/${slug(ch)}`, file, `openspec/changes/${ch}/specs/${d}/spec.md`);
      }
    }
  }
  return { imported, skipped };
}
