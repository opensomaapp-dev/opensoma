import { planTeam } from "./engine.mjs";

/**
 * Despachador: a quién le toca un pedido de la persona (comentarios del editor, del Revisor o del celular).
 *
 * No hay reglas por tipo de trabajo ni por lenguaje: la IA por defecto lee el pedido y el equipo tal como está escrito
 * (descripción, etapa y permisos de cada rol, y el flujo) y propone la RUTA mínima: qué roles intervienen y en qué
 * orden. Sirve igual para un equipo de software, uno legal o uno de marketing.
 *
 * La IA propone y opensoma pone los límites (validateRoute): solo roles que existen, el primero tiene que poder
 * escribir, y si la respuesta no sirve se usa el recorrido completo de siempre. La verificación del equipo y las
 * aprobaciones obligatorias no dependen de la ruta.
 *
 * Etiquetas del tablero:
 *   despachar        la tarea espera que el despachador decida (lo resuelve el motor antes de empezarla)
 *   ruta:a>b>c       la ruta decidida (por la IA o elegida por la persona)
 */

export const DISPATCH_LABEL = "despachar";
export const ROUTE_PREFIX = "ruta:";

/** Etiqueta de una ruta: `ruta:documentador>pr-publisher`. */
export const routeLabel = (roles) => `${ROUTE_PREFIX}${roles.join(">")}`;

/** Ruta de las etiquetas de una tarea (sin validar), o null. */
export function routeFromLabels(labels = []) {
  const l = labels.find((x) => String(x).startsWith(ROUTE_PREFIX));
  if (!l) return null;
  const roles = String(l).slice(ROUTE_PREFIX.length).split(">").map((x) => x.trim()).filter(Boolean);
  return roles.length ? roles : null;
}

const STAGE_TEXT = {
  plan: "planificación (trabaja antes de las tareas)",
  task: "trabaja cada tarea",
  close: "cierre (trabaja al final de la sesión)",
  publish: "entrega (al final, con todo terminado)",
};

/** Etapa efectiva de un rol según el plan del equipo. */
function stageOf(plan, id) {
  if (plan.close.includes(id)) return "close";
  if (plan.publish.includes(id)) return "publish";
  if (plan.pipeline.has(id)) return "task";
  return "plan";
}

/**
 * Valida una ruta propuesta contra el equipo. Devuelve los roles en orden (sin repetidos, solo los que existen, el
 * primero con permiso de escritura) o null si no queda una ruta usable.
 * @param {string[]|null|undefined} roles
 * @param {{ roles: { id: string, access: string }[] }} team
 */
export function validateRoute(roles, team) {
  if (!Array.isArray(roles)) return null;
  const byId = new Map(team.roles.map((r) => [r.id, r]));
  const known = roles.map((x) => String(x ?? "").trim()).filter((id) => byId.has(id));
  // Quien hace el trabajo va primero y tiene que poder escribir: lo que haya antes de solo lectura no tiene qué revisar
  const first = known.findIndex((id) => byId.get(id).access === "write");
  if (first === -1) return null;
  const seen = new Set();
  return known.slice(first).filter((id) => !seen.has(id) && seen.add(id));
}

/** Línea `RUTA: {...}` (la última) de la respuesta, como objeto; null si no está o no es JSON. */
export function parseRouteAnswer(text) {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => /^\s*\**\s*RUTA\s*:/i.test(l));
  for (const line of lines.reverse()) {
    const raw = line.replace(/^\s*\**\s*RUTA\s*:\s*/i, "").replace(/\**\s*$/, "").trim();
    const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    try {
      const v = JSON.parse(json);
      if (v && typeof v === "object") return v;
    } catch {
      /* la siguiente */
    }
  }
  return null;
}

/** El equipo, como lo ve el despachador (solo lo que el equipo dice de sí mismo). */
function teamBlock(team, plan) {
  const lines = ["## El equipo", ""];
  for (const r of team.roles) {
    lines.push(`- \`${r.id}\` — ${r.description || "(sin descripción)"}. Etapa: ${STAGE_TEXT[stageOf(plan, r.id)]}. ${r.access === "write" ? "Puede modificar el trabajo" : "Solo lectura (revisa, no modifica)"}.`);
  }
  const edges = team.flow.map((e) => `${e.from} → ${e.to}${e.when ? ` (cuando: ${e.when})` : ""}`);
  if (edges.length) lines.push("", "Flujo del equipo:", ...edges.map((e) => `- ${e}`));
  const chain = [...plan.pipeline];
  if (chain.length) lines.push("", `Recorrido completo de una tarea hoy: ${chain.join(" → ")}.`);
  return lines;
}

/** Lo que el equipo hace solo al final, después de cualquier cambio (no hace falta pedirlo en la ruta). */
function afterwardsBlock(team, plan) {
  const parts = [];
  if (team.verify?.command) parts.push(`la verificación del proyecto (\`${team.verify.command}\`), siempre`);
  if (plan.close.length) parts.push(`el cierre (${plan.close.join(", ")})`);
  if (plan.publish.length) parts.push(`la entrega (${plan.publish.join(", ")})`);
  if (!parts.length) return [];
  return [
    "## Lo que pasa solo después",
    "",
    `Después de cualquier cambio, opensoma vuelve a correr ${parts.join(", ")}. No los agregues a la ruta para eso: ` +
      "incluí a un rol de cierre o de entrega solo si es quien tiene que HACER o REVISAR este pedido en particular.",
    "",
  ];
}

const ANSWER_RULES = [
  "Respondé con una sola línea al final, sin nada después:",
  "",
  '`RUTA: {"roles": ["rol-que-hace-el-trabajo", "rol-que-lo-revisa"], "motivo": "una frase simple para la persona"}`',
];

/**
 * Prompt para decidir la ruta de un pedido de la persona.
 * @param {{ team: object, request: string, current?: string|null, runId?: string|null, taskId?: string|null }} args
 *   current: a quién se le asignaría hoy
 */
export function dispatchPrompt({ team, request, current = null, runId = null, taskId = null }) {
  const plan = planTeam(team);
  return [
    `# ${runId ? `Sesión ${runId}` : "Pedido"}${taskId ? ` — ${taskId}` : ""} — a quién le toca este pedido`,
    "",
    "Repartís el trabajo de un equipo de agentes de IA. Una persona pidió un cambio sobre lo que entregó el equipo. " +
      "Elegí la RUTA mínima: qué roles del equipo tienen que intervenir, y en qué orden, para hacer este pedido bien y validarlo. " +
      "Decidí con lo que está acá: no hace falta abrir archivos ni modificar nada.",
    "",
    ...teamBlock(team, plan),
    "",
    ...afterwardsBlock(team, plan),
    "## El pedido",
    "",
    "```",
    String(request ?? "").trim(),
    "```",
    "",
    ...(current ? [`(Sin despachar, iría a \`${current}\` con el recorrido completo.)`, ""] : []),
    "## Cómo decidir",
    "",
    "1. El primero de la ruta HACE el trabajo: el rol cuya especialidad es lo que se pide (según su descripción) y que puede modificar.",
    "2. Después, solo los roles que aportan algo a ESTE pedido (revisar, probar, validar). Si el pedido no cambia lo que un rol revisa o prueba, no lo incluyas.",
    "3. Si el pedido puede cambiar el resultado o el comportamiento (no solo la forma o la redacción), incluí a quien lo valida.",
    "4. Usá solo ids de la lista. Ante la duda entre dos roles para hacer el trabajo, elegí el más específico.",
    "",
    ...ANSWER_RULES,
  ].join("\n");
}

/**
 * Prompt para comprobar, con el trabajo ya hecho, si la ruta alcanzó o hay que sumar roles (por ejemplo: se pidió
 * redactar y terminó cambiando el fondo). Responde `RUTA: {"agregar": [...], "motivo": "..."}`.
 */
export function routeCheckPrompt({ team, request, route, changes, runId = null, taskId = null }) {
  const plan = planTeam(team);
  const rest = team.roles.map((r) => r.id).filter((id) => !route.includes(id));
  return [
    `# ${runId ? `Sesión ${runId}` : "Pedido"}${taskId ? ` — ${taskId}` : ""} — ¿alcanzó la ruta?`,
    "",
    `Un pedido de la persona se hizo con una ruta corta: ${route.join(" → ")}. Mirá lo que realmente se cambió y decidí si hace ` +
      "falta que intervenga algún rol más antes de integrarlo. Decidí con lo que está acá: no hace falta abrir archivos.",
    "",
    ...teamBlock(team, plan),
    "",
    "## El pedido",
    "",
    "```",
    String(request ?? "").trim(),
    "```",
    "",
    "## Lo que se cambió",
    "",
    "```",
    String(changes ?? "").trim().slice(0, 30000) || "(sin cambios)",
    "```",
    "",
    "## Cómo decidir",
    "",
    "- Si lo cambiado se queda dentro de lo que se pidió y de lo que los roles de la ruta saben revisar, no agregues a nadie.",
    "- Si cambió algo que otro rol tiene que revisar o probar (el resultado, el comportamiento, algo de su especialidad), agregalo.",
    `- Solo podés agregar: ${rest.join(", ") || "nadie"}.`,
    "",
    "Respondé con una sola línea al final, sin nada después:",
    "",
    '`RUTA: {"agregar": [], "motivo": "una frase simple para la persona"}`',
  ].join("\n");
}

/**
 * Lee la respuesta del despachador.
 * @returns {{ roles: string[], reason: string } | null}
 */
export function readDispatch(text, team) {
  const v = parseRouteAnswer(text);
  const roles = validateRoute(v?.roles, team);
  return roles ? { roles, reason: String(v.motivo ?? v.reason ?? "").trim().slice(0, 400) } : null;
}

/**
 * Lee la respuesta de la comprobación: roles a sumar (que existan y no estén en la ruta).
 * @returns {{ add: string[], reason: string } | null}
 */
export function readRouteCheck(text, team, route) {
  const v = parseRouteAnswer(text);
  if (!v || !Array.isArray(v.agregar ?? v.add)) return null;
  const ids = new Set(team.roles.map((r) => r.id));
  const add = [...new Set((v.agregar ?? v.add).map((x) => String(x).trim()))].filter((id) => ids.has(id) && !route.includes(id));
  return { add, reason: String(v.motivo ?? v.reason ?? "").trim().slice(0, 400) };
}

/**
 * Con qué herramienta y modelo despachar: la IA por defecto de la persona (inicio de opensoma); si no eligió, la del
 * rol que planifica el equipo, o la del primero que trabaja tareas.
 * @param {{ defaultTool: string|null, defaultModel: string|null }} prefs
 */
export function dispatcherAgent(team, prefs) {
  if (prefs?.defaultTool) return { tool: prefs.defaultTool, model: prefs.defaultModel ?? null };
  const plan = planTeam(team);
  const r = plan.byId.get(plan.taskProducer ?? plan.taskRole ?? team.roles[0]?.id);
  return r ? { tool: r.tool, model: r.model ?? null } : null;
}
