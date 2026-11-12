import { CATALOG, NATIVE_TOOL_IDS } from "@opensoma/tools/catalog.mjs";

/**
 * Datos de cada herramienta de IA para la interfaz, desde el catálogo del motor (src/tools/catalog.mjs): así una
 * herramienta nueva aparece con su nombre, color y letras en todo el panel sin tocar cada pantalla.
 */

export type ToolStatus = "verificado" | "experimental" | "consola";
export type CatalogEntry = { id: string; name: string; vendor: string; color: string; mark: string; status: ToolStatus; install: string; docs: string; login: string; note?: string };

export const TOOL_CATALOG = CATALOG as CatalogEntry[];
const BY_ID = new Map(TOOL_CATALOG.map((t) => [t.id, t]));

export const toolInfo = (id: string): CatalogEntry | undefined => BY_ID.get(id);

/** Nombre para mostrar (el id si no está en el catálogo). */
export const toolName = (id: string): string => BY_ID.get(id)?.name ?? id;

/** Nombres por id: { "claude-code": "Claude Code", gemini: "Gemini CLI", … } */
export const TOOL_NAMES: Record<string, string> = Object.fromEntries(TOOL_CATALOG.map((t) => [t.id, t.name]));

/** Las experimentales del catálogo que corren en una sesión (las de solo consola no). */
export const EXPERIMENTAL_TOOLS = TOOL_CATALOG.filter((t) => t.status === "experimental").map((t) => t.id);

/**
 * Las del catálogo con el adaptador genérico que pueden tener un rol: las experimentales y las ya probadas (Kilo
 * Code, Qoder). Las seis con adaptador propio van aparte.
 */
export const CATALOG_ROLE_TOOLS = TOOL_CATALOG.filter((t) => !(NATIVE_TOOL_IDS as string[]).includes(t.id) && t.status !== "consola").map((t) => t.id);
