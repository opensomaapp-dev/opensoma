import type { RunSpec } from "@/types/run";
import { tr } from "@/i18n/text";

/**
 * Clave para comparar especificaciones: en Notion, el id de la página (32 hex al final del enlace), porque el mismo
 * documento aparece con distintas URLs (notion.so / app.notion.com, con o sin el título, ?v=…).
 */
export function specKey(spec: { kind: string; value: string } | null | undefined): string | null {
  if (!spec?.value?.trim() || spec.kind === "text") return null;
  const v = spec.value.trim();
  if (spec.kind === "notion") {
    const id = v.split("?")[0].match(/([0-9a-f]{32})\/?$/i)?.[1] ?? v.match(/([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})/i)?.[1];
    if (id) return `notion:${id.replace(/-/g, "").toLowerCase()}`;
  }
  return `${spec.kind}:${v.replace(/\/+$/, "").toLowerCase()}`;
}

/**
 * Nombre legible de la especificación: en Notion, el título que va en el enlace
 * (…/p/H2-2-Registro-seguro-hashing-3ac7… → «H2 2 Registro seguro hashing»).
 */
export function specLabel(spec: RunSpec | null | undefined): string {
  if (!spec?.value) return "";
  if (spec.kind === "text") return tr("texto adjunto");
  if (spec.kind === "file") {
    const files = spec.value.split(/\r?\n/).filter((l) => l.trim());
    return files.length > 1 ? tr("{length} archivos", { length: files.length }) : (files[0]?.trim() ?? "");
  }
  if (spec.kind !== "notion") return spec.value;
  const last = decodeURIComponent(spec.value.split("?")[0].replace(/\/+$/, "").split("/").pop() ?? "");
  const title = last.replace(/-?[0-9a-f]{32}$/i, "").replace(/-/g, " ").trim();
  return title ? tr("Notion · {title}", { title }) : tr("Notion");
}
