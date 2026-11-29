/**
 * La **retro** de un sprint: qué anduvo mal y qué conviene cambiar antes del que sigue. Sale **sola** al cerrar el
 * sprint (`closeSprint` en `board/shared.mjs`), sin IA y sin preguntarle nada a las otras PCs: todo lo que mira ya lo
 * fueron dejando las sesiones en el tablero del proyecto (tiempos, vueltas, consumo por rol y herramienta, cortes por
 * cupo, pedidos entre oficinas) y lo que informó la integración (choques, acuerdos que faltan o cambiaron).
 *
 * Tiene dos partes:
 *  - los **hechos** (`facts`): números, sin opinión;
 *  - las **acciones** (`actions`): un cambio concreto por cada cosa que se pasó de la raya (`LIMITS`). Cada una la
 *    acepta o la descarta una persona; **nada se aplica solo**. El equipo Scrum puede sumar las suyas después
 *    (`board/sprint.mjs`, `readRetroProposal`).
 *
 * Cada acción lleva su `kind` y sus `params` (la pantalla arma el texto en el idioma de la persona) y un `text` en
 * castellano (lo que se guarda en la memoria del proyecto al aceptarla, y lo que lee el equipo Scrum).
 *
 * No toca el disco ni la red: se puede probar con un tablero armado a mano.
 */

/** A partir de cuánto algo es una acción de la retro. */
export const LIMITS = {
  /** Un rol con una herramienta: pasos mínimos para opinar, y qué parte fue repetir */
  toolSteps: 3,
  toolRedoShare: 0.4,
  /** Vueltas (devoluciones del revisor o de las pruebas) de un ítem */
  itemRework: 3,
  /** Cuánto esperó un ítem a una persona */
  waitingMs: 60 * 60_000,
  /** Cuánto lleva abierto un pedido entre oficinas */
  requestMs: 4 * 60 * 60_000,
};

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const ms = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? t : null;
};
const hours = (n) => Math.max(1, Math.round(n / 3_600_000));
const share = (a, b) => (b ? Math.min(1, a / b) : 0);
const pct = (n) => Math.round(n * 100);

/** Lo que dejó un ítem: tiempos, vueltas y consumo, sumando sus sesiones. */
function itemFacts(t) {
  const runs = Object.values(t.spent?.runs ?? {});
  const tokens = runs.reduce((a, r) => a + num(r.tokens), 0);
  const redoTokens = runs.reduce((a, r) => a + num(r.redoTokens), 0);
  return {
    id: t.id,
    title: t.title,
    floor: t.doneBy?.floor ?? t.claim?.floor ?? t.assignedTo ?? null,
    workedMs: num(t.times?.workedMs),
    stalledMs: num(t.times?.stalledMs),
    waitingMs: num(t.times?.waitingMs),
    stalls: num(t.times?.stalls),
    reopened: num(t.times?.reopened),
    rework: runs.reduce((a, r) => a + num(r.loops), 0),
    sessions: runs.length,
    tokens,
    redoTokens,
    over: Boolean((t.budgetTokens && tokens >= t.budgetTokens) || (t.budgetUsd && num(t.spent?.usd) >= t.budgetUsd)),
  };
}

/**
 * Los hechos del sprint.
 * @param {{ tasks: object[], requests?: object[] }} board  el tablero, con el sprint ya cerrado
 * @param {{ n: number, items: string[], carried?: string[], since?: string|null, closedAt?: string|null }} sprint
 *   `since`: cuándo cerró el anterior (los pedidos de antes no son de este sprint)
 * @param {object|null} [integration]  lo que informó la integración del cierre (`run/integrate.mjs`), si hubo
 */
export function retroFacts(board, sprint, integration = null) {
  const byId = new Map((board?.tasks ?? []).map((t) => [t.id, t]));
  const items = (sprint.items ?? []).map((id) => byId.get(id)).filter(Boolean).map(itemFacts);
  const carried = (sprint.carried ?? []).map((id) => byId.get(id)).filter(Boolean).map((t) => ({ id: t.id, title: t.title, status: t.status, floor: t.claim?.floor ?? t.assignedTo ?? null }));
  // Por rol y herramienta: cuántos pasos dio y cuántos fueron repetir
  const byRole = new Map();
  const quota = new Map();
  for (const id of sprint.items ?? []) {
    const t = byId.get(id);
    for (const r of Object.values(t?.spent?.runs ?? {})) {
      for (const [role, tools] of Object.entries(r.roles ?? {})) {
        for (const [tool, n] of Object.entries(tools ?? {})) {
          const key = `${role}\n${tool}`;
          const was = byRole.get(key) ?? { role, tool, steps: 0, redo: 0, tokens: 0 };
          byRole.set(key, { role, tool, steps: was.steps + num(n.steps), redo: was.redo + num(n.redo), tokens: was.tokens + num(n.tokens) });
        }
      }
    }
    for (const [tool, n] of Object.entries(t?.times?.stallTools ?? {})) quota.set(tool, (quota.get(tool) ?? 0) + num(n));
  }
  const from = ms(sprint.since);
  const to = ms(sprint.closedAt) ?? Date.now();
  const asked = (board?.requests ?? []).filter((r) => {
    const at = ms(r.createdAt);
    return at !== null && (from === null || at >= from) && at <= to;
  });
  const open = asked.filter((r) => r.status !== "answered");
  const total = (k) => items.reduce((a, i) => a + i[k], 0);
  return {
    sprint: sprint.n,
    items,
    carried,
    totals: {
      items: items.length,
      carried: carried.length,
      workedMs: total("workedMs"),
      stalledMs: total("stalledMs"),
      waitingMs: total("waitingMs"),
      stalls: total("stalls"),
      rework: total("rework"),
      reopened: total("reopened"),
      sessions: total("sessions"),
      tokens: total("tokens"),
      redoTokens: total("redoTokens"),
    },
    tools: [...byRole.values()].map((r) => ({ ...r, redoShare: share(r.redo, r.steps) })).sort((a, b) => b.redo - a.redo || b.tokens - a.tokens).slice(0, 20),
    quota: [...quota].map(([tool, times]) => ({ tool, times })).sort((a, b) => b.times - a.times).slice(0, 10),
    requests: { asked: asked.length, open: open.length, slow: open.filter((r) => to - (ms(r.createdAt) ?? to) >= LIMITS.requestMs).length },
    integration: integration
      ? {
          conflict: integration.conflict ? { front: integration.conflict.front, with: (integration.conflict.with ?? []).slice(0, 10), files: (integration.conflict.files ?? []).slice(0, 10) } : null,
          missingContracts: (integration.missingContracts ?? []).slice(0, 20).map((c) => ({ front: c.front, file: c.file })),
          contractIssues: (integration.contractIssues ?? []).slice(0, 20).map((c) => ({ front: c.front, from: c.from, file: c.file, kind: c.kind })),
          unpublished: (integration.skipped ?? []).filter((s) => s.why === "unpublished").slice(0, 20).map((s) => ({ front: s.front, by: s.by ?? null })),
        }
      : null,
  };
}

/**
 * Las acciones que salen de los hechos: una por cada cosa que se pasó de la raya. Sin hechos malos, ninguna.
 * @returns {{ id: string, kind: string, params: Record<string, string|number>, text: string }[]}
 */
export function retroActions(facts) {
  const out = [];
  const add = (kind, key, params, text) => out.push({ id: `${kind}:${key}`.slice(0, 120), kind, params, text });
  for (const t of facts.tools ?? []) {
    if (t.steps >= LIMITS.toolSteps && t.redoShare >= LIMITS.toolRedoShare) {
      add("tool_rework", `${t.role}/${t.tool}`, { role: t.role, tool: t.tool, redo: t.redo, steps: t.steps, share: pct(t.redoShare) }, `El rol ${t.role} con ${t.tool} repitió ${t.redo} de ${t.steps} pasos (${pct(t.redoShare)}%): probar otra herramienta para ese rol, o sumarle una skill de lo que le devuelven.`);
    }
  }
  for (const q of facts.quota ?? []) {
    add("tool_quota", q.tool, { tool: q.tool, times: q.times }, `${q.tool} se quedó sin cupo ${q.times} ${q.times === 1 ? "vez" : "veces"}: ponerle un respaldo a los roles que la usan, o repartirlos entre oficinas.`);
  }
  for (const i of facts.items ?? []) {
    if (i.rework >= LIMITS.itemRework || i.reopened > 0) {
      add("item_rework", i.id, { id: i.id, title: i.title, rework: i.rework, reopened: i.reopened }, `${i.id} «${i.title}» volvió ${i.rework} ${i.rework === 1 ? "vez" : "veces"}${i.reopened ? ` y se reabrió ${i.reopened}` : ""}: era grande o no estaba claro. Partir los ítems parecidos y escribir sus criterios de aceptación antes de arrancar.`);
    }
    if (i.waitingMs >= LIMITS.waitingMs) {
      add("waiting_person", i.id, { id: i.id, title: i.title, hours: hours(i.waitingMs) }, `${i.id} «${i.title}» esperó ${hours(i.waitingMs)} h a una persona: contestar antes, o darle al equipo esos datos de entrada en el ítem.`);
    }
    if (i.over) add("over_budget", i.id, { id: i.id, title: i.title }, `${i.id} «${i.title}» llegó a su tope de consumo: revisar el tope o el tamaño de ese tipo de ítem.`);
  }
  if (facts.carried?.length) {
    add("carried", String(facts.sprint), { n: facts.carried.length, ids: facts.carried.map((c) => c.id).join(", ") }, `${facts.carried.length} ${facts.carried.length === 1 ? "ítem no se terminó y pasa" : "ítems no se terminaron y pasan"} al sprint que sigue (${facts.carried.map((c) => c.id).join(", ")}): el sprint era grande para las oficinas que hay.`);
  }
  if (facts.requests?.slow) {
    add("requests_slow", String(facts.sprint), { n: facts.requests.slow }, `${facts.requests.slow} ${facts.requests.slow === 1 ? "pedido entre oficinas lleva" : "pedidos entre oficinas llevan"} horas sin respuesta: contestarlos antes de arrancar el sprint que sigue.`);
  }
  const g = facts.integration;
  if (g?.conflict) {
    const files = g.conflict.files.join(", ") || "sin detalle";
    add("conflict", g.conflict.front, { id: g.conflict.front, files }, `Al integrar, ${g.conflict.front} chocó con lo de otros ítems (${files}): dos ítems tocaron lo mismo. Hacer que uno dependa del otro, o repartirlos distinto.`);
  }
  for (const c of g?.missingContracts ?? []) {
    add("contract_missing", `${c.front}/${c.file}`, { id: c.front, file: c.file }, `${c.front} dijo que entregaba ${c.file} y no está en lo integrado: lo que se acuerda entre ítems se entrega antes de dar el ítem por terminado.`);
  }
  for (const c of g?.contractIssues ?? []) {
    add("contract_changed", `${c.front}/${c.file}`, { id: c.front, from: c.from, file: c.file, issue: c.kind }, `${c.front} no trabajó con la versión final de ${c.file} (lo entrega ${c.from}): cerrar ese acuerdo antes de arrancar los ítems que lo usan.`);
  }
  for (const u of g?.unpublished ?? []) {
    add("unpublished", u.front, { id: u.front, by: u.by ?? "" }, `${u.front} terminó pero su sesión no estaba publicada al cerrar${u.by ? ` (${u.by})` : ""}: publicar la sesión al terminar cada ítem.`);
  }
  return out.slice(0, 30);
}

/**
 * La retro completa de un sprint recién cerrado.
 * @returns {{ at: string, facts: object, actions: { id: string, kind: string, source: "auto", params: object, text: string, status: "open" }[] }}
 */
export function buildRetro(board, sprint, integration = null, at = new Date().toISOString()) {
  const facts = retroFacts(board, sprint, integration);
  return { at, facts, actions: retroActions(facts).map((a) => ({ ...a, source: "auto", status: "open" })) };
}

const dur = (n) => (n >= 3_600_000 ? `${Math.round(n / 360_000) / 10} h` : `${Math.round(n / 60_000)} min`);

/**
 * La retro en Markdown, para leer: es lo que recibe el equipo Scrum cuando se le pide que proponga cambios.
 * @param {{ n: number, goal?: string|null, closedAt?: string|null, retro: object }} sprint
 */
export function retroMarkdown(sprint) {
  const f = sprint.retro?.facts;
  if (!f) return "";
  const t = f.totals;
  const lines = [
    `# Retro del sprint ${sprint.n}`,
    "",
    ...(sprint.goal ? [`**Objetivo del sprint:** ${sprint.goal}`, ""] : []),
    "Estos son los **hechos** del sprint, tal como los dejaron las sesiones de todas las oficinas. No son opiniones.",
    "",
    "## En números",
    "",
    `- Ítems cerrados: ${t.items} · sin terminar (pasan al que sigue): ${t.carried}`,
    `- Tiempo trabajado: ${dur(t.workedMs)} · sin cupo: ${dur(t.stalledMs)} (${t.stalls} cortes) · esperando a una persona: ${dur(t.waitingMs)}`,
    `- Sesiones: ${t.sessions} · devoluciones: ${t.rework} · ítems reabiertos: ${t.reopened}`,
    `- Tokens: ${t.tokens} · gastados en repetir: ${t.redoTokens}`,
    "",
    "## Por ítem",
    "",
    "| Ítem | Oficina | Trabajó | Devoluciones | Reabierto | Esperó a una persona | Sin cupo |",
    "|---|---|---|---|---|---|---|",
    ...f.items.map((i) => `| ${i.id} ${i.title} | ${i.floor ?? "—"} | ${dur(i.workedMs)} | ${i.rework} | ${i.reopened} | ${dur(i.waitingMs)} | ${dur(i.stalledMs)} |`),
    "",
  ];
  if (f.carried.length) lines.push("## Sin terminar", "", ...f.carried.map((c) => `- ${c.id} ${c.title}${c.floor ? ` (${c.floor})` : ""}`), "");
  if (f.tools.length) lines.push("## Por rol y herramienta", "", "| Rol | Herramienta | Pasos | Repetidos | Tokens |", "|---|---|---|---|---|", ...f.tools.map((r) => `| ${r.role} | ${r.tool} | ${r.steps} | ${r.redo} (${pct(r.redoShare)}%) | ${r.tokens} |`), "");
  if (f.quota.length) lines.push("## Herramientas que se quedaron sin cupo", "", ...f.quota.map((q) => `- ${q.tool}: ${q.times}`), "");
  lines.push("## Pedidos entre oficinas", "", `- Hechos en el sprint: ${f.requests.asked} · sin responder: ${f.requests.open} · con horas de espera: ${f.requests.slow}`, "");
  const g = f.integration;
  if (g) {
    lines.push("## Al integrar", "");
    if (g.conflict) lines.push(`- Choque de ${g.conflict.front}${g.conflict.with.length ? ` con ${g.conflict.with.join(", ")}` : ""}: ${g.conflict.files.join(", ") || "sin detalle"}`);
    for (const c of g.missingContracts) lines.push(`- Falta \`${c.file}\`, que ${c.front} dijo que entregaba`);
    for (const c of g.contractIssues) lines.push(`- \`${c.file}\` (lo entrega ${c.from}): ${c.front} no trabajó con la versión final`);
    for (const u of g.unpublished) lines.push(`- ${u.front} terminó sin publicar su sesión`);
    if (!g.conflict && !g.missingContracts.length && !g.contractIssues.length && !g.unpublished.length) lines.push("- Sin choques ni acuerdos rotos.");
    lines.push("");
  }
  const actions = sprint.retro.actions ?? [];
  lines.push("## Lo que ya propone opensoma", "", ...(actions.length ? actions.map((a) => `- ${a.text}`) : ["- Nada: ningún número se pasó de la raya."]), "");
  return lines.join("\n");
}
