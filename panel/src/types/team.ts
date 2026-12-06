/** team.yaml tal como se escribe (formato del CLI, ver src/team/spec.mjs). */

// Las verificadas por nombre y cualquier otra del catálogo (src/tools/catalog.mjs: Gemini, Droid, Amp…)
export type ToolId = "claude-code" | "opencode" | "cursor" | "kiro" | "codex" | "copilot" | "ollama" | (string & {});
export type Stage = "plan" | "task" | "close" | "publish";

/** Cómo se agrega un agente al equipo: lo declara el propio agente (bloque `team:` de su archivo). */
export type RolePreset = {
  label: string;
  id: string;
  stage: Stage;
  base: string;
  skills: string[];
  replicas: number;
  access: "write" | "read-only";
  toolPref: ToolId[];
  gate?: boolean;
  mcp?: string[];
  description?: string;
  /** "@dev" = vuelve a quien hizo la tarea */
  returnsTo?: string;
  area?: string;
};

export type RoleYaml = {
  tool: ToolId;
  description?: string;
  area?: string;
  base?: string;
  prompt?: string;
  model?: string;
  skills?: string[];
  rules?: string[];
  /** Plantillas propias del rol (se suman a las de su agente base y sus skills). */
  templates?: string[];
  inherit?: boolean;
  replicas?: number;
  /** Revisa solo las tareas que quien planifica marcó para él, no todas. */
  when_needed?: boolean;
  produces?: string[];
  consumes?: string[];
  access?: "read-only" | "write";
  stage?: Stage;
  mcp?: string[];
  /** Herramientas de respaldo si la suya se queda sin uso (sin esto: cualquier otra instalada). */
  fallback?: ToolId[];
  /** A quién puede hacerle preguntas (sin esto: planificación + compañeros de su etapa). */
  consult?: string[];
  /** false: el rol queda en el equipo pero no trabaja (el recorrido se reconecta sin él) */
  enabled?: boolean;
};

export type McpYaml = {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  /** oauth: login de opensoma; tool: cada herramienta inicia sesión por su cuenta (ej. Figma) */
  auth?: "oauth" | "tool";
};

export type TeamYaml = {
  version: 1;
  name: string;
  board?: "backlog";
  /** Packs de los que toma lo suyo este equipo (sin esto: de todos los instalados). */
  packs?: string[];
  verify?: string | { command: string; timeout_min?: number };
  mcp?: Record<string, McpYaml>;
  roles: Record<string, RoleYaml>;
  flow?: (string | Record<string, { when?: string }>)[];
  gates?: { after: string }[];
  limits?: { max_cost_usd?: number; max_attempts_per_task?: number; max_parallel?: number; max_steps?: number; max_tokens?: number; review_other_tool?: boolean; idle_minutes?: number; step_minutes?: number };
  /** auto: si una herramienta se queda sin uso, sigue otra instalada · off: se espera a que se renueve. */
  failover?: "auto" | "off";
  /** Ollama (modelos locales): servidor (esta PC u otro del equipo) y modelo por defecto. */
  ollama?: { url?: string; model?: string };
};

export type TeamEditorData = {
  exists: boolean;
  team: TeamYaml | null;
  problems: string[];
  stages: Record<string, Stage>;
  order: string[];
  effective: Record<string, { skills: string[]; rules: string[]; templates: string[]; fromPack: string | null; missing: string[] }>;
  available: {
    skills: string[];
    rules: string[];
    /** Plantillas de la biblioteca (id, nombre y para qué sirve). */
    templates: { id: string; name: string; description: string }[];
    /** Para qué sirve cada skill y cada regla (por su nombre). */
    descriptions: { skills: Record<string, string>; rules: Record<string, string> };
    bases: {
      id: string;
      description: string;
      /** Sus instrucciones (sin el encabezado): un agente que parte de este se las copia. */
      body: string;
      /** Lo que el pack le asigna (skills, rules y plantillas): se le marca al elegirlo. */
      binding: { pack: string | null; skills: string[]; rules: string[]; templates?: string[] } | null;
      /** Lo mismo para un rol de cada especialidad (backend, frontend…). */
      byArea: Record<string, { pack: string | null; skills: string[]; rules: string[]; templates?: string[] } | null>;
      /** Presets que declara el agente (bloque team:). */
      presets: RolePreset[];
    }[];
    /** Especialidades conocidas (las de los packs instalados + backend/frontend). */
    areas: string[];
    /** Equipos listos que trajeron los packs (cada uno en su carpeta de la biblioteca). */
    packTeams: { id: string; pack: string | null; name: string; roles: number; team: TeamYaml | null; error: string | null }[];
    /** Packs instalados en el proyecto (para elegir cuáles usa el equipo). */
    packs: { name: string; area: string | null }[];
    /** Instalada o no, por herramienta (todas las del catálogo). */
    tools: Record<string, boolean>;
  };
  secrets: { name: string; set: boolean }[];
  projectName: string;
  suggestedVerify: string;
};
