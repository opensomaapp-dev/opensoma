import { parse as parseYaml, stringify as toYaml } from "yaml";

/**
 * Un archivo de un agente o de una skill: arriba un encabezado entre `---` (datos: su descripción y otros) y abajo el
 * texto. Las pantallas muestran la descripción y el texto; el resto del encabezado se conserva tal cual.
 */

/** El nombre con el que se guarda algo (un equipo, un agente, una skill…): minúsculas, sin acentos y con guiones. */
export function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function splitDoc(content: string): { head: string; body: string } {
  const text = content.replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  return m ? { head: m[1], body: text.slice(m[0].length).replace(/^\n+/, "") } : { head: "", body: text };
}

/** La descripción del encabezado (una línea: para qué sirve). */
export function headDescription(head: string): string {
  try {
    const d = (parseYaml(head) as { description?: unknown } | null)?.description;
    return typeof d === "string" ? d.replace(/\s+/g, " ").trim() : "";
  } catch {
    return "";
  }
}

/** El archivo con la descripción y el texto nuevos (el resto del encabezado queda igual). */
export function joinDoc(head: string, description: string, body: string): string {
  let next = head;
  if (description !== headDescription(head)) {
    try {
      const doc = (parseYaml(head) as Record<string, unknown> | null) ?? {};
      next = toYaml({ ...doc, description }, { lineWidth: 110 }).trimEnd();
    } catch {
      next = head;
    }
  }
  return `${next ? `---\n${next}\n---\n\n` : ""}${body.trim()}\n`;
}
