import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { projectContext } from "../team/build.mjs";
import { resolveRole } from "../team/adapters.mjs";
import { resolvePackRoot } from "../lib/pack.mjs";
import { skillsReadIn } from "./skill-read.mjs";

export { skillsReadIn };

/**
 * Skills asignadas a cada rol (las propias más las que hereda de su agente base), como las ve `team check`.
 * @returns {Map<string, string[]>}
 */
export function assignedSkills(projectRoot, team) {
  const map = new Map();
  try {
    const ctx = projectContext(projectRoot, resolvePackRoot(), { packs: team.packs ?? null });
    for (const r of team.roles) map.set(r.id, resolveRole(r, ctx).skills.map((s) => s.toLowerCase()));
  } catch {
    /* sin biblioteca: solo las propias */
    for (const r of team.roles) map.set(r.id, (r.skills ?? []).map((s) => s.toLowerCase()));
  }
  return map;
}

/**
 * Resumen por rol: asignadas, leídas (en algún paso) y nunca leídas. Solo cuenta pasos que terminaron bien
 * (un paso que se cortó por un límite no dice nada de si el agente usa sus skills).
 * @param {{ role: string, ok: boolean, skills?: string[] }[]} steps
 * @param {Map<string, string[]>} assigned
 */
export function skillUsage(steps, assigned) {
  const roles = [];
  for (const [role, skills] of assigned) {
    if (!skills.length) continue;
    // Claude Code precarga las skills del agente (frontmatter skills:): las tiene todas sin abrirlas
    const own = steps
      .filter((s) => s.role === role && s.ok && Array.isArray(s.skills))
      .map((s) => (s.tool === PRELOADS ? { ...s, skills: [...new Set([...s.skills, ...skills])] } : s));
    if (!own.length) continue;
    const preloaded = own.filter((s) => s.tool === PRELOADS).length;
    const read = new Set(own.flatMap((s) => s.skills));
    const used = skills.filter((s) => read.has(s));
    const perStep = own.map((s) => s.skills.filter((x) => skills.includes(x)).length);
    roles.push({
      role,
      steps: own.length,
      preloaded,
      assigned: skills,
      read: used,
      neverRead: skills.filter((s) => !read.has(s)),
      extra: [...read].filter((s) => !skills.includes(s)),
      pct: skills.length ? Math.round((used.length / skills.length) * 100) : 100,
      avgPerStep: perStep.length ? perStep.reduce((a, b) => a + b, 0) / perStep.length : 0,
    });
  }
  return roles;
}

/** Herramienta que precarga las skills asignadas al agente en vez de abrirlas cuando las necesita. */
export const PRELOADS = "claude-code";

/** Sección del informe de la corrida. */
export function skillUsageMarkdown(usage) {
  if (!usage.length) return [];
  return [
    "## Uso de skills",
    "",
    "Qué `SKILL.md` abrió de verdad cada agente (en los pasos que terminaron bien). En Claude Code las skills del agente " +
      "vienen precargadas: cuentan como leídas.",
    "",
    "| Rol | Pasos | Leídas | Nunca leídas |",
    "|---|---|---|---|",
    ...usage.map(
      (u) =>
        `| ${u.role} | ${u.steps}${u.preloaded ? ` (${u.preloaded} en Claude Code)` : ""} | ${u.read.length} de ${u.assigned.length} (${u.pct}%)${u.read.length ? `: ${u.read.join(", ")}` : ""} | ${u.neverRead.join(", ") || "—"} |`,
    ),
    "",
  ];
}

/**
 * Re-analiza una corrida ya hecha desde los logs de sus pasos (sirve para corridas anteriores a la medición).
 * @returns {{ role: string, ok: boolean, skills: string[], label: string }[]}
 */
export function stepsFromLogs(runDir, state) {
  const stepsDir = join(runDir, "steps");
  if (!existsSync(stepsDir)) return [];
  const byN = new Map((state.steps ?? []).map((s) => [s.n, s]));
  const out = [];
  for (const dir of readdirSync(stepsDir).sort()) {
    const log = join(stepsDir, dir, "output.log");
    if (!existsSync(log)) continue;
    const n = Number(dir.slice(0, 3));
    const meta = byN.get(n);
    if (!meta) continue;
    out.push({ role: meta.role, ok: meta.ok, tool: meta.tool, label: dir.slice(4), skills: skillsReadIn(readFileSync(log, "utf8")) });
  }
  return out;
}
