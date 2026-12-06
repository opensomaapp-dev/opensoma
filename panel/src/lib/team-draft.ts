import { needsToolLogin } from "@opensoma/lib/mcp-login-hosts.mjs";
import type { McpYaml, RolePreset, RoleYaml, Stage, TeamEditorData, TeamYaml, ToolId } from "@/types/team";
import { tr } from "@/i18n/text";

/**
 * Modelo del editor: el usuario ordena roles por etapa y marca aprobaciones/devoluciones;
 * el flujo, produces/consumes y las etapas del team.yaml se deducen de ese orden.
 */

export type RoleDraft = {
  key: string;
  id: string;
  stage: Stage;
  tool: ToolId;
  model: string;
  base: string;
  prompt: string;
  skills: string[];
  rules: string[];
  /** Plantillas propias del rol (además de las que recibe por su base y sus skills). */
  templates: string[];
  replicas: number;
  access: "read-only" | "write";
  mcp: string[];
  gate: boolean;
  /** Revisa solo las tareas que lo necesitan (las marca quien planifica), no todas */
  whenNeeded: boolean;
  returnsTo: string | null;
  /** Área o responsabilidad: el tech lead la usa para asignar tareas (ej. "servicio users en services/users"). */
  description: string;
  /** Especialidad (backend, frontend…): los packs de otra especialidad no le llegan. Vacío = recibe todos. */
  area: string;
  /**
   * En «Por cada tarea»: a quién le pasa cada tarea cuando la termina (el id de otro de la etapa: quien la revisa o la
   * prueba), o null. Todos los que no planifican hacen las tareas que les asigna la planificación; esto arma la fila.
   */
  passesTo: string | null;
  /** Respaldo si su herramienta se queda sin uso: null = cualquier otra instalada (automático). */
  fallback: ToolId[] | null;
  /** Desactivado: queda en el equipo (ej. un agente del pack que no vas a usar) pero no trabaja. */
  enabled: boolean;
};

/** `returnsTo` especial: la devolución vuelve al desarrollador que hizo la tarea. */
export const RETURN_TO_DEV = "@dev";

export type McpDraft = {
  key: string;
  name: string;
  /** command: servidor local · url: remoto con token · oauth: remoto con login */
  /** tool: remoto con el login de cada herramienta (ej. Figma, que no acepta el de opensoma) */
  kind: "command" | "url" | "oauth" | "tool";
  command: string;
  args: string;
  url: string;
  env: { k: string; v: string }[];
};

export type TeamDraft = {
  name: string;
  /** Packs de los que toma lo suyo el equipo (null o vacío: todos los instalados). */
  packs?: string[] | null;
  verify: string;
  maxCost: string;
  maxAttempts: string;
  maxParallel: string;
  /** Tope de pasos de agentes por corrida: el freno de la sesión (ya no hay tope en dólares). */
  maxSteps: string;
  /** Tope de consumo de la sesión, en **millones** de tokens (vacío: sin tope) */
  maxTokensM: string;
  /** Quien revisa una tarea usa una herramienta distinta a la de quien la hizo */
  reviewOtherTool: boolean;
  idleMinutes: string;
  /** Tope de minutos por paso (vacío: 30 para tareas, 15 para el resto) */
  stepMinutes: string;
  /** Si una herramienta se queda sin uso: seguir con otra (auto) o esperar (off). */
  failover: "auto" | "off";
  /** Ollama: dirección del servidor (vacío = esta PC) y modelo por defecto. */
  ollamaUrl: string;
  ollamaModel: string;
  mcp: McpDraft[];
  roles: RoleDraft[];
};

let seq = 0;
export const newKey = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

export const STAGE_LABEL: Record<Stage, { title: string; hint: string }> = {
  plan: { title: tr("Planificación"), hint: tr("Trabajan una vez, en orden, antes de las tareas: entender el pedido, planificar y armar las tareas.") },
  task: { title: tr("Por cada tarea"), hint: tr("Cada tarea la toma quien la ejecuta y después pasa por los demás roles de la etapa (control, revisión…). Con réplicas trabajan varias a la vez.") },
  close: { title: tr("Cierre"), hint: tr("Trabajan al final, con todo el trabajo terminado e integrado.") },
  publish: { title: tr("Entrega"), hint: tr("Después de la verificación final, con todo terminado: publican o envían el resultado.") },
};

export type Preset = RolePreset;

/** Rol vacío para armar a mano (sin agente base). */
export function customPreset(stage: Stage): Preset {
  return { label: tr("Rol personalizado"), id: "rol", stage, base: "", skills: [], replicas: 1, access: "write", toolPref: ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot"] };
}

/** Notion con login (OAuth): sin tokens a mano. */
export const NOTION_MCP: Omit<McpDraft, "key"> = {
  name: "notion",
  kind: "oauth",
  command: "",
  args: "",
  url: "https://mcp.notion.com/mcp",
  env: [],
};

/** Las integraciones como se editan (una por fila) a partir de como se guardan (`mcp:` de un equipo o las conexiones). */
export function mcpDrafts(map: Record<string, McpYaml>): McpDraft[] {
  return Object.entries(map).map(([name, s]) => ({
    key: newKey(),
    name,
    kind: s.auth === "tool" || (s.auth === "oauth" && s.url && needsToolLogin(s.url)) ? "tool" : s.auth === "oauth" ? "oauth" : s.url ? "url" : "command",
    command: s.command ?? "",
    args: (s.args ?? []).join(" "),
    url: s.url ?? "",
    env: Object.entries(s.env ?? s.headers ?? {}).map(([k, v]) => ({ k, v })),
  }));
}

/** Lo inverso: las filas como se guardan. */
export function mcpYaml(list: McpDraft[]): Record<string, McpYaml> {
  const mcp: Record<string, McpYaml> = {};
  for (const m of list.filter((x) => x.name.trim())) {
    const env = Object.fromEntries(m.env.filter((e) => e.k.trim()).map((e) => [e.k.trim(), e.v]));
    mcp[m.name.trim()] =
      m.kind === "oauth" || m.kind === "tool"
        ? { url: m.url.trim(), auth: m.kind }
        : m.kind === "url"
        ? { url: m.url.trim(), ...(Object.keys(env).length ? { headers: env } : {}) }
        : {
            command: m.command.trim(),
            args: m.args.trim() ? m.args.trim().split(/\s+/) : [],
            ...(Object.keys(env).length ? { env } : {}),
          };
  }
  return mcp;
}

/** Skills, rules y plantillas de un agente. */
export type Assigned = { skills: string[]; rules: string[]; templates: string[] };

const ruleName = (x: string) => (x.endsWith(".md") ? x : `${x}.md`);
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

/**
 * Lo que el pack le asigna a un agente base (en esa especialidad). Se le marca al agente cuando lo elige; desde ahí la
 * persona marca y desmarca: lo que usa el agente es exactamente lo que tiene marcado.
 */
export function packAssigned(data: TeamEditorData, base: string, area: string): Assigned {
  const b = data.available.bases.find((x) => x.id === base);
  const a = !b ? null : area ? (b.byArea[area] ?? null) : b.binding;
  return { skills: a?.skills ?? [], rules: (a?.rules ?? []).map(ruleName), templates: a?.templates ?? [] };
}

/**
 * Lo que un agente nuevo copia del agente del pack del que parte: sus instrucciones y lo que el pack le asigna. Desde
 * ahí son suyas (no queda atado a ese agente: no hay «agente base» ni herencias).
 */
export function fromPack(data: TeamEditorData, base: string, area: string): { assigned: Assigned; instructions: string } {
  return { assigned: packAssigned(data, base, area), instructions: data.available.bases.find((b) => b.id === base)?.body ?? "" };
}

export function roleFromPreset(
  p: Preset,
  tools: Record<ToolId, boolean>,
  taken: string[],
  mcpNames: string[],
  from?: { assigned: Assigned; instructions: string },
): RoleDraft {
  const assigned = from?.assigned;
  let id = p.id;
  for (let i = 2; taken.includes(id); i++) id = `${p.id}-${i}`;
  const tool = p.toolPref.find((t) => tools[t]) ?? p.toolPref[0];
  return {
    key: newKey(),
    id,
    stage: p.stage,
    tool,
    // Cursor en modo auto: elige el modelo de cada paso según el plan
    // Cursor y Kiro en modo auto: eligen el modelo de cada paso
    model: tool === "cursor" || tool === "kiro" || tool === "copilot" ? "auto" : "",
    // Las instrucciones se copian (si no se encontró el agente del pack, queda con él como antes)
    base: from?.instructions || !p.base ? "" : p.base,
    prompt: from?.instructions ?? "",
    // Lo del preset más lo que el pack le asigna a ese agente
    skills: union(p.skills, assigned?.skills ?? []),
    rules: [...(assigned?.rules ?? [])],
    templates: [...(assigned?.templates ?? [])],
    replicas: p.replicas,
    access: p.access,
    mcp: (p.mcp ?? []).filter((m) => mcpNames.includes(m)),
    gate: Boolean(p.gate),
    whenNeeded: false,
    returnsTo: p.returnsTo ?? null,
    description: p.description ?? "",
    area: p.area ?? "",
    passesTo: null,
    fallback: null,
    enabled: true,
  };
}

/** Copia de un rol con otro nombre (para especializarla: otro servicio, otra herramienta, otras skills). */
export function duplicateRole(r: RoleDraft, taken: string[]): RoleDraft {
  const stem = r.id.replace(/-\d+$/, "");
  let id = `${stem}-2`;
  for (let i = 3; taken.includes(id); i++) id = `${stem}-${i}`;
  return { ...r, key: newKey(), id, skills: [...r.skills], rules: [...r.rules], templates: [...r.templates], mcp: [...r.mcp], gate: false };
}

// ─── team.yaml ↔ borrador ───────────────────────────────────────────────────

export function draftFromEditor(data: TeamEditorData, fallbackName: string): TeamDraft | null {
  const t = data.team;
  if (!t?.roles) return null;
  // (en el orden del trabajo; los desactivados no están en el recorrido: van al final, si no, al guardar se perdían)
  const ids = [...data.order, ...Object.keys(t.roles).filter((id) => !data.order.includes(id))];
  const stageOf = (id: string) => t.roles[id]?.stage ?? data.stages[id] ?? "task";
  // La fila de cada tarea: a quién le pasa cada uno de «Por cada tarea» lo que termina (el recorrido sin condición)
  const passes = new Map<string, string>();
  for (const item of t.flow ?? []) {
    const m = typeof item === "string" ? item.match(/^\s*([\w-]+)\s*->\s*([\w-]+)\s*$/) : null;
    if (m && m[1] !== m[2] && stageOf(m[1]) === "task" && stageOf(m[2]) === "task" && t.roles[m[2]] && !passes.has(m[1])) passes.set(m[1], m[2]);
  }
  // Quienes arrancan las tareas (nadie se las pasa): devolverle a uno de ellos = a quien hizo la tarea
  const starts = new Set(ids.filter((id) => stageOf(id) === "task" && ![...passes.values()].includes(id)));
  const loops = new Map<string, string>();
  for (const item of t.flow ?? []) {
    if (typeof item === "object") {
      const [k, v] = Object.entries(item)[0] ?? [];
      const m = k?.match(/^\s*([\w-]+)\s*->\s*([\w-]+)\s*$/);
      if (m && v?.when) loops.set(m[1], starts.has(m[2]) ? RETURN_TO_DEV : m[2]);
    }
  }
  const gates = new Set((t.gates ?? []).map((g) => g.after));
  const roles: RoleDraft[] = ids
    .filter((id) => t.roles[id])
    .map((id) => {
      const r = t.roles[id];
      // Un rol con agente base (formato anterior, o armado por un pack): sus instrucciones pasan a ser suyas, con lo
      // que se le había sumado debajo. Si no se encuentra ese agente, queda como estaba
      const baseBody = r.base ? data.available.bases.find((b) => b.id === r.base)?.body : undefined;
      return {
        key: newKey(),
        id,
        stage: r.stage ?? data.stages[id] ?? "task",
        // tool: ollama (formato anterior) = OpenCode con un modelo local
        tool: r.tool === "ollama" ? "opencode" : r.tool,
        model: r.tool === "ollama" ? `ollama/${r.model ?? t.ollama?.model ?? ""}`.replace(/^ollama\/ollama\//, "ollama/") : (r.model ?? ""),
        base: baseBody === undefined ? (r.base ?? "") : "",
        prompt: baseBody ? [baseBody, r.prompt?.trim()].filter(Boolean).join("\n\n") : (r.prompt ?? ""),
        // Un rol que todavía «hereda» (formato anterior, o armado por un pack o con IA): lo del pack queda marcado
        ...(() => {
          const own = { skills: r.skills ?? [], rules: (r.rules ?? []).map(ruleName), templates: r.templates ?? [] };
          if (r.inherit === false || !r.base) return own;
          const p = packAssigned(data, r.base, r.area ?? "");
          // (y las plantillas que le llegaban por ser ese agente)
          const viaBase = baseBody !== undefined ? (data.effective[id]?.templates ?? []) : [];
          return { skills: union(p.skills, own.skills), rules: union(p.rules, own.rules), templates: union(union(p.templates, own.templates), viaBase) };
        })(),
        replicas: r.replicas ?? 1,
        access: r.access ?? "read-only",
        mcp: r.mcp ?? [],
        gate: gates.has(id),
        whenNeeded: r.when_needed === true,
        returnsTo: loops.get(id) ?? null,
        description: r.description ?? "",
        area: r.area ?? "",
        passesTo: passes.get(id) ?? null,
        fallback: r.fallback ?? null,
        enabled: r.enabled !== false,
      };
    });
  const verify = typeof t.verify === "string" ? t.verify : (t.verify?.command ?? "");
  return {
    name: t.name ?? fallbackName,
    verify,
    maxCost: String(t.limits?.max_cost_usd ?? ""),
    maxAttempts: String(t.limits?.max_attempts_per_task ?? 3),
    maxParallel: String(t.limits?.max_parallel ?? 2),
    maxSteps: String(t.limits?.max_steps ?? 150),
    maxTokensM: t.limits?.max_tokens ? String(Math.round(t.limits.max_tokens / 10_000) / 100) : "",
    reviewOtherTool: t.limits?.review_other_tool === true,
    idleMinutes: String(t.limits?.idle_minutes ?? 10),
    stepMinutes: t.limits?.step_minutes ? String(t.limits.step_minutes) : "",
    failover: t.failover === "off" ? "off" : "auto",
    packs: Array.isArray(t.packs) ? t.packs : null,
    ollamaUrl: t.ollama?.url ?? "",
    ollamaModel: t.ollama?.model ?? "",
    mcp: mcpDrafts(t.mcp ?? {}),
    roles,
  };
}

export function draftToYaml(d: TeamDraft): TeamYaml {
  const byStage = (s: Stage) => d.roles.filter((r) => r.stage === s);
  const plan = byStage("plan");
  const task = byStage("task");
  const close = byStage("close");
  const publish = byStage("publish");

  const roles: Record<string, RoleYaml> = {};
  const put = (r: RoleDraft, produces: string[], consumes: string[]) => {
    const y: RoleYaml = { tool: r.tool, stage: r.stage };
    if (r.base) y.base = r.base;
    if (r.model.trim()) y.model = r.model.trim();
    if (r.skills.length) y.skills = r.skills;
    if (r.rules.length) y.rules = r.rules;
    if (r.templates.length) y.templates = r.templates;
    // Lo marcado es todo lo que usa: el motor no le suma nada del pack por su cuenta
    y.inherit = false;
    if (!r.enabled) y.enabled = false;
    if (r.mcp.length) y.mcp = r.mcp;
    if (r.fallback) y.fallback = r.fallback.filter((t) => t !== r.tool);
    if (r.description.trim()) y.description = r.description.trim();
    if (r.area.trim()) y.area = r.area.trim().toLowerCase();
    if (r.stage === "task" && r.replicas > 1) y.replicas = r.replicas;
    if (r.stage === "task" && r.whenNeeded) y.when_needed = true;
    y.access = r.access;
    if (produces.length) y.produces = produces;
    if (consumes.length) y.consumes = consumes;
    if (r.prompt.trim()) y.prompt = r.prompt.trim();
    roles[r.id] = y;
  };

  // La última de planificación reparte las tareas a todos los que no planifican (la etapa dice cuándo trabaja cada uno)
  const others = task.length + close.length + publish.length;
  plan.forEach((r, i) => {
    const last = i === plan.length - 1;
    put(r, others && last ? ["tasks"] : ["spec"], i > 0 ? ["spec"] : []);
  });
  // «Por cada tarea»: cada uno hace las suyas y, si se la pasa a otro (revisar, probar…), ese la recibe después
  const ids = new Set(task.map((r) => r.id));
  const next = (r: RoleDraft) => (r.passesTo && r.passesTo !== r.id && ids.has(r.passesTo) ? r.passesTo : null);
  const from = (r: RoleDraft) => task.filter((x) => next(x) === r.id).map((x) => x.id);
  const starts = task.filter((r) => !from(r).length);
  task.forEach((r) => put(r, [r.id], from(r)));
  close.forEach((r) => put(r, [r.id], []));
  publish.forEach((r) => put(r, [r.id], []));

  const chain = (list: RoleDraft[]) => list.slice(1).map((r, i) => `${list[i].id} -> ${r.id}`);
  const flow: TeamYaml["flow"] = [...chain(plan)];
  if (plan.length) for (const r of starts) flow.push(`${plan[plan.length - 1].id} -> ${r.id}`);
  for (const r of task) if (next(r)) flow.push(`${r.id} -> ${next(r)}`);
  for (const r of task.filter((x) => from(x).length)) {
    const targets = r.returnsTo === RETURN_TO_DEV ? starts.map((x) => x.id) : r.returnsTo && r.returnsTo !== r.id ? [r.returnsTo] : [];
    for (const to of targets) flow.push({ [`${r.id} -> ${to}`]: { when: "changes_requested" } });
  }
  flow.push(...chain(close));
  flow.push(...chain(publish));
  // Un rol de planificación o de cierre que revisa a otro (ej. el Scrum Master, al Product Owner) le devuelve el
  // trabajo a ese rol. Antes ese camino no se escribía: al guardar el equipo desde la app se perdía, y el revisor solo
  // podía preguntar (una consulta no modifica nada) y terminaba pidiéndole a la persona que aplicara los cambios.
  const known = new Set(d.roles.map((x) => x.id));
  for (const r of [...plan, ...close]) {
    if (r.returnsTo && r.returnsTo !== RETURN_TO_DEV && r.returnsTo !== r.id && known.has(r.returnsTo)) {
      flow.push({ [`${r.id} -> ${r.returnsTo}`]: { when: "changes_requested" } });
    }
  }
  // Un rol de entrega (ej. revisión del PR) puede devolver el trabajo: al desarrollador o a otro rol
  for (const r of publish) {
    const targets = r.returnsTo === RETURN_TO_DEV ? starts.map((x) => x.id) : r.returnsTo && r.returnsTo !== r.id ? [r.returnsTo] : [];
    for (const to of targets) flow.push({ [`${r.id} -> ${to}`]: { when: "changes_requested" } });
  }

  const mcp = mcpYaml(d.mcp);

  const num = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Number(s) : undefined);
  const limits: TeamYaml["limits"] = {};
  if (num(d.maxCost) !== undefined) limits.max_cost_usd = num(d.maxCost);
  if (num(d.maxAttempts) !== undefined) limits.max_attempts_per_task = num(d.maxAttempts);
  if (num(d.maxParallel) !== undefined) limits.max_parallel = num(d.maxParallel);
  if (num(d.maxSteps) !== undefined) limits.max_steps = num(d.maxSteps);
  const millions = num(d.maxTokensM ?? "");
  if (millions !== undefined && millions > 0) limits.max_tokens = Math.max(1000, Math.round(millions * 1_000_000));
  if (d.reviewOtherTool) limits.review_other_tool = true;
  if (num(d.idleMinutes) !== undefined && num(d.idleMinutes) !== 10) limits.idle_minutes = num(d.idleMinutes);
  if (num(d.stepMinutes) !== undefined) limits.step_minutes = num(d.stepMinutes);

  return {
    version: 1,
    name: d.name.trim(),
    board: "backlog",
    ...(d.packs?.length ? { packs: d.packs } : {}),
    ...(d.verify.trim() ? { verify: d.verify.trim() } : {}),
    ...(Object.keys(mcp).length ? { mcp } : {}),
    roles,
    flow,
    gates: d.roles.filter((r) => r.gate).map((r) => ({ after: r.id })),
    ...(d.failover === "off" ? { failover: "off" as const } : {}),
    ...(d.ollamaUrl.trim() || d.ollamaModel.trim() || d.roles.some((r) => r.model.startsWith("ollama/"))
      ? { ollama: { ...(d.ollamaUrl.trim() ? { url: d.ollamaUrl.trim() } : {}), ...(d.ollamaModel.trim() ? { model: d.ollamaModel.trim() } : {}) } }
      : {}),
    limits,
  };
}
