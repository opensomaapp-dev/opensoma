import type { McpYaml, TeamEditorData, TeamYaml } from "@/types/team";
import { ApiError } from "./client";
import { tr } from "@/i18n/text";
import type { SkillFile } from "@/lib/skill-files";

export class TeamSaveError extends ApiError {
  constructor(
    message: string,
    status: number,
    public problems: string[] = [],
  ) {
    super(message, status);
  }
}

async function parse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new TeamSaveError(
      typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación"),
      res.status,
      Array.isArray(data?.problems) ? data.problems : [],
    );
  }
  return data as T;
}

export async function getTeam(): Promise<TeamEditorData> {
  return parse(await fetch("/api/team"));
}

export async function saveTeam(
  team: TeamYaml,
): Promise<{ written: number; removed: number; conflicts: string[]; warnings: string[] }> {
  return parse(
    await fetch("/api/team", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team }),
    }),
  );
}

export type CatalogTool = {
  name: string;
  /** No se ofrece para sumar (sigue sirviendo a los proyectos que ya la tienen). */
  hidden?: boolean;
  title: string;
  description: string;
  server: {
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    url?: string;
    headers?: Record<string, string>;
    auth?: "oauth" | "tool";
  };
  /** true: "Conectar" (login de opensoma); "tool": cada herramienta inicia sesión por su cuenta */
  login?: boolean | "tool";
  /** Herramientas que el servicio acepta para iniciar sesión (login: "tool") */
  loginTools?: string[];
  /** Grupo en el catálogo: Google, redes sociales o el resto */
  category?: "google" | "social" | "automatizacion";
  /** n8n: en vez de credenciales, se configuran los flujos (envío, respuesta y clave de cada uno) */
  flows?: boolean;
  secrets: { name: string; help: string; label?: string }[];
  suggestedRoles: string[];
  verifyTool?: string | { name: string; arguments?: object; hint?: string };
};

export type OAuthState = Record<string, { connected: boolean; expiresAt?: number | null; renewable?: boolean }>;

export async function getToolsCatalog(): Promise<{ catalog: CatalogTool[]; oauth: OAuthState; secretsSet: Record<string, boolean>; connections: Record<string, McpYaml> }> {
  return parse(await fetch("/api/tools"));
}

/** Guarda las conexiones del proyecto (las que usan el arquitecto y los equipos, aunque no haya equipo). */
export async function saveConnections(mcp: Record<string, McpYaml>): Promise<{ connections: Record<string, McpYaml> }> {
  return parse(await fetch("/api/tools", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mcp }) }));
}

/** Inicia el login con el servicio; devuelve la URL a la que hay que ir. */
export async function startToolLogin(name: string, external = false): Promise<{ authorizeUrl: string; waits?: boolean }> {
  return parse(
    await fetch("/api/tools/oauth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", name, external }),
    }),
  );
}

export async function disconnectTool(name: string): Promise<void> {
  await parse(
    await fetch("/api/tools/oauth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "disconnect", name }),
    }),
  );
}

/** Estado del login de cada herramienta en una integración que se conecta desde cada una (ej. Figma). */
export type ToolLogin = { tool: string; status: "connected" | "login" | "unknown" | "missing" | "unsupported"; detail: string };

export async function testTool(
  name: string,
): Promise<{ ok: boolean; tools: string[]; error: string | null; missing: string[]; logins?: ToolLogin[] }> {
  return parse(
    await fetch("/api/tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),
  );
}

export async function saveSecret(name: string, value: string): Promise<void> {
  await parse(
    await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: { name, value } }),
    }),
  );
}

// ─── Compartir equipos ──────────────────────────────────────────────────────

export type TeamBundleSummary = {
  format: string;
  version: number;
  name: string;
  exportedAt?: string;
  withAssets?: boolean;
  skills?: Record<string, Record<string, string>>;
  rules?: Record<string, string>;
  summary?: { roles: { id: string; tool: string; description: string; replicas: number; skills: string[]; rules: string[] }[] };
};

export type ImportResult = {
  name: string;
  roles: string[];
  written: string[];
  kept: string[];
  backup: string | null;
  warnings: string[];
  generated: number;
  conflicts: string[];
};

/** Descarga el equipo como archivo. Devuelve los avisos (valores que no se exportaron, etc.). */
export async function downloadTeam(withAssets: boolean): Promise<string[]> {
  const res = await fetch(`/api/team/share?assets=${withAssets ? 1 : 0}`);
  if (!res.ok) await parse(res);
  const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "equipo.soma-team.json";
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  try {
    return JSON.parse(decodeURIComponent(res.headers.get("X-Opensoma-Warnings") ?? "[]"));
  } catch {
    return [];
  }
}

export async function importTeamFile(bundle: TeamBundleSummary, overwrite: boolean): Promise<ImportResult> {
  return parse(
    await fetch("/api/team/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bundle, overwrite }),
    }),
  );
}


/** Una skill o una regla del equipo. */
export type LibraryKind = "skill" | "rule";
export type LibraryItem = { kind: LibraryKind; id: string; content: string; description: string; files?: SkillFile[] };

export async function getLibraryItem(kind: LibraryKind, id: string): Promise<LibraryItem> {
  return parse(await fetch(`/api/team/library?kind=${kind}&id=${encodeURIComponent(id)}`));
}

/** `files`: los demás archivos de una skill; si se pasan, su carpeta queda con esos (los que no vienen se borran). */
export async function saveLibraryItem(kind: LibraryKind, id: string, content: string, create = false, files?: SkillFile[]): Promise<LibraryItem> {
  return parse(await fetch("/api/team/library", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, content, create, files }) }));
}

/** Importa las skills de una carpeta. `existing`: las que ya estaban (no se tocó nada: hay que confirmar con `replace`). */
export async function importSkills(files: { path: string; content: string }[], replace = false): Promise<{ imported: string[]; existing: string[]; skipped: string[] }> {
  return parse(await fetch("/api/team/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files, replace }) }));
}

export async function deleteLibraryItem(kind: LibraryKind, id: string): Promise<void> {
  await parse(await fetch(`/api/team/library?kind=${kind}&id=${encodeURIComponent(id)}`, { method: "DELETE" }));
}
