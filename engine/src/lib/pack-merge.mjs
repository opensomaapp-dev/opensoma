/**
 * Reglas de merge de un training pack en un proyecto.
 *
 * Única fuente de verdad para instalar un pack: `installPackArchive` (motor) e "Importar pack" (panel).
 * Funciones puras: reciben documentos JSON ya leídos y devuelven los nuevos;
 * el acceso a disco queda en cada llamador.
 */

/** @typedef {{ skills: string[], rules: string[] }} AgentBinding */
/** @typedef {Record<string, AgentBinding>} AgentBindings */

/**
 * Aplica `templates/opencode.merge.json` del pack sobre `opencode.json`.
 * - instructionsAdd: se agregan sin duplicar.
 * - agentsAdd: solo agentes nuevos, salvo `force` (que mezcla sobre el existente).
 * - buildTaskAllow: habilita esos subagentes en `agent.build.permission.task`.
 * @param {any} target
 * @param {any} patch
 * @param {{ force?: boolean }} [options]
 * @returns {any}
 */
export function applyOpencodeMergePatch(target, patch, { force = false } = {}) {
  const out = structuredClone(target ?? {});
  out.instructions = Array.isArray(out.instructions) ? out.instructions : [];
  for (const rule of patch?.instructionsAdd ?? []) {
    if (!out.instructions.includes(rule)) out.instructions.push(rule);
  }

  out.agent = out.agent && typeof out.agent === "object" ? out.agent : {};
  for (const [agentName, conf] of Object.entries(patch?.agentsAdd ?? {})) {
    if (!out.agent[agentName] || force) {
      out.agent[agentName] = { ...(out.agent[agentName] ?? {}), ...conf };
    }
  }

  const taskPerm = out.agent?.build?.permission?.task;
  if (Array.isArray(patch?.buildTaskAllow) && taskPerm && typeof taskPerm === "object") {
    for (const name of patch.buildTaskAllow) taskPerm[name] = "allow";
  }
  return out;
}

/**
 * Valida `agent-bindings.json` del pack: `{ bindings: { <agente>: { skills[], rules?[] } } }`.
 * Devuelve los bindings normalizados o lanza con un mensaje para el usuario.
 * @param {any} doc
 * @returns {AgentBindings}
 */
export function normalizePackBindings(doc) {
  if (!doc || typeof doc.bindings !== "object" || doc.bindings === null) {
    throw new Error('agent-bindings.json inválido: falta el objeto "bindings"');
  }
  /** @type {AgentBindings} */
  const out = {};
  for (const [agentName, binding] of Object.entries(doc.bindings)) {
    const skills = Array.isArray(binding?.skills) ? binding.skills.filter(Boolean) : [];
    if (!skills.length) {
      throw new Error(`agent-bindings.json: el agente "${agentName}" necesita al menos una skill`);
    }
    out[agentName] = {
      skills,
      rules: Array.isArray(binding?.rules) ? binding.rules.filter(Boolean) : [],
      ...(Array.isArray(binding?.templates) && binding.templates.length ? { templates: binding.templates.filter(Boolean) } : {}),
    };
  }
  return out;
}

/**
 * Registra el pack en `training-bindings.json` de la biblioteca de opensoma.
 * Los bindings activos se COMBINAN: cada agente del pack nuevo pasa a usar ese pack
 * y los agentes que el pack no menciona conservan su binding anterior.
 * @param {any} doc
 * @param {{ packName: string, bindings: AgentBindings, source: string, area?: string|null, now?: Date }} input
 * @returns {any}
 */
export function applyTrainingBindings(doc, { packName, bindings, source, area = null, now = new Date() }) {
  const base = doc && typeof doc === "object" ? structuredClone(doc) : {};
  const out = {
    version: 1,
    ...base,
    activePack: packName,
    active: base.active && typeof base.active === "object" ? base.active : {},
    packs: base.packs && typeof base.packs === "object" ? base.packs : {},
  };
  out.packs[packName] = {
    path: source,
    installedAt: now.toISOString(),
    ...(area ? { area } : {}),
    bindings,
  };
  for (const [agentName, binding] of Object.entries(bindings)) {
    out.active[agentName] = { pack: packName, ...(area ? { area } : {}), skills: binding.skills, rules: binding.rules ?? [] };
  }
  return out;
}

/**
 * Especialidad de un pack (backend, frontend, mobile…): en agent-bindings.json o PACK.json.
 * Un pack con especialidad solo llega a los roles de esa especialidad y a los que no tienen una.
 * @param {any} bindingsDoc
 * @param {any} [packJson]
 * @returns {string|null}
 */
export function packArea(bindingsDoc, packJson) {
  const a = bindingsDoc?.area ?? packJson?.area ?? null;
  return typeof a === "string" && /^[a-z][a-z0-9-]*$/.test(a.trim().toLowerCase()) ? a.trim().toLowerCase() : null;
}

/**
 * Skills y rules que los packs instalados le dan a un agente base, para un rol de cierta especialidad.
 * - Varios packs pueden convivir (Java para backend, React para frontend): se suman.
 * - Un pack con especialidad no llega a un rol de otra especialidad.
 * - Instalaciones viejas sin registro de packs: se usa `active` como antes.
 * @param {any} doc  contenido de training-bindings.json
 * @param {string} agent
 * @param {string|null} [area]
 * @returns {{ pack: string|null, skills: string[], rules: string[] } | null}
 */
export function bindingFor(doc, agent, area = null) {
  if (!doc || typeof doc !== "object") return null;
  const packs = doc.packs && typeof doc.packs === "object" ? Object.entries(doc.packs) : [];
  const matching = packs.filter(([, p]) => p?.bindings?.[agent] && (!p.area || !area || p.area === area));
  if (!packs.length || !packs.some(([, p]) => p?.bindings)) {
    const b = doc.active?.[agent];
    if (!b || (b.area && area && b.area !== area)) return null;
    return { pack: b.pack ?? null, skills: b.skills ?? [], rules: b.rules ?? [], templates: b.templates ?? [] };
  }
  if (!matching.length) return null;
  const skills = [];
  const rules = [];
  const templates = [];
  for (const [, p] of matching) {
    for (const s of p.bindings[agent].skills ?? []) if (!skills.includes(s)) skills.push(s);
    for (const r of p.bindings[agent].rules ?? []) if (!rules.includes(r)) rules.push(r);
    for (const t of p.bindings[agent].templates ?? []) if (!templates.includes(t)) templates.push(t);
  }
  return { pack: matching.map(([name]) => name).join(" + "), skills, rules, templates };
}

/**
 * Agrega/reemplaza el pack en `.opensoma-pack` de la biblioteca (marker de lo instalado).
 * @param {any} marker
 * @param {{ name: string, source: string, profile?: string | null, now?: Date }} input
 * @returns {any}
 */
export function applyPackMarker(marker, { name, source, profile = null, version = null, now = new Date() }) {
  const base = marker && typeof marker === "object" ? structuredClone(marker) : {};
  const out = { tool: "opensoma", profile: "framework", ...base };
  const packs = Array.isArray(out.trainingPacks) ? out.trainingPacks : [];
  out.trainingPacks = [
    ...packs.filter((p) => p.path !== source && p.name !== name),
    { name, path: source, profile, ...(version ? { version } : {}), installedAt: now.toISOString() },
  ];
  return out;
}

export const AGENTS_IN_PACK_ERROR =
  "El pack trae agentes con el mismo nombre que agentes del framework: renombralos (un pack puede traer agentes nuevos, no reemplazar los de opensoma).";

/**
 * Agentes que trae un pack (`.opensoma/agents/*.md`) que pisarían uno del framework. Un pack puede sumar agentes
 * nuevos (un equipo de otro rubro, un agente que publica pull requests…), pero no reemplazar los de opensoma.
 * @param {string[]} packAgentFiles  nombres de archivo del pack
 * @param {string[]} frameworkAgentFiles  nombres de archivo de opensoma/pack/.opensoma/agents
 * @returns {string[]}
 */
export function conflictingPackAgents(packAgentFiles, frameworkAgentFiles) {
  const core = new Set(frameworkAgentFiles.filter((f) => f.endsWith(".md")));
  return packAgentFiles.filter((f) => f.endsWith(".md") && core.has(f));
}
