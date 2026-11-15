import { tr, intlLocale } from "@/i18n/text";
/** Tipos y ayudas que comparten las vistas del cerebro (pantalla Memoria). Datos: `api/memory/brain`. */

/** `de`: la PC de la que salió la nota (en un proyecto que se trabaja entre varias PCs, la memoria se comparte) */
export type Note = { id: string; texto: string; tipo: string; rol: string | null; run: string | null; at: string; veces: number; de?: string | null };

export type ArchArea = { id: string; files: number; lines: number; symbols: number; kind: string; tests: number };
export type Architecture = { areas: ArchArea[]; links: { from: string; to: string; w: number }[] };

export type MapFile = { path: string; kind: string; lines: number; symbols: number };
export type Related = { path: string; kind: string; names: string[]; count: number };
export type FileDetail = {
  path: string;
  kind: string;
  lang: string | null;
  lines: number;
  size: number;
  content: string;
  truncated: boolean;
  symbols: { name: string; kind: string; line: number }[];
  uses: Related[];
  usedBy: Related[];
  impact: { direct: number; reached: number; tests: number };
};

export type SymbolRef = { name: string; path: string; line: number; kind: string; uses?: number };
export type GalaxyNode = { id: string; name: string; path: string; line: number; kind: string; layer: number };
export type Galaxy = {
  name: string;
  starts: { path: string; line: number; kind: string }[];
  direction: "both" | "in" | "out";
  layers: number;
  limited: boolean;
  nodes: GalaxyNode[];
  edges: { from: string; to: string; dir: "in" | "out" }[];
};
export type GalaxyTarget = { name: string; path: string | null };

// Color según qué hay adentro (sirve igual para código, documentos o configuración)
export const FILE_KIND: Record<string, { label: string; color: string }> = {
  código: { label: tr("Código"), color: "var(--accent)" },
  documento: { label: tr("Documentos"), color: "var(--agent-1)" },
  configuración: { label: tr("Configuración"), color: "var(--agent-4)" },
  otro: { label: tr("Otros"), color: "var(--ink-faint)" },
};
export const colorOf = (kind: string) => (FILE_KIND[kind] ?? FILE_KIND.otro).color;

// Uniones con sentido: quién usa (entra) y qué usa (sale)
export const IN_COLOR = "var(--agent-6)";
export const OUT_COLOR = "var(--accent)";

/** Color de una definición en la galaxia: tipos (clases, registros…), funciones, tablas, archivos. */
export function symbolColor(kind: string) {
  if (/^(clase|class|interface|interfaz|record|enum|tipo|objeto|struct|anotación)/i.test(kind)) return "var(--agent-2)";
  if (/^(función|método|constante)/i.test(kind)) return "var(--accent)";
  if (/^tabla/i.test(kind)) return "var(--agent-4)";
  if (kind === "archivo") return "var(--agent-1)";
  return "var(--ink-faint)";
}

export const fmt = (x: number) => x.toLocaleString(intlLocale());
export const baseName = (p: string) => p.split("/").pop() ?? p;

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message ?? tr("Error {status}", { status: res.status }));
  return body as T;
}
