import { neighbours } from "./spec.mjs";

/**
 * Texto de instrucciones de un rol, común a todas las herramientas.
 * Cada adaptador lo envuelve en su formato (frontmatter, .mdc, etc.).
 */

// Va dentro de cada archivo generado en los proyectos: no se cambia (aunque ya no exista el comando que nombra), porque
// si cambiara, todos los agentes ya generados dejarían de coincidir y se tomarían como editados a mano
export const GENERATED_MARK = "Generado por `opensoma team build` desde team.yaml — no editar a mano.";

/** Nombre del agente generado. Prefijo `team-` para no chocar con agentes del framework ni del usuario. */
export function agentName(role) {
  // Roles de un equipo que no es el por defecto: team-<equipo>-<rol> (lo pone loadTeam)
  return role.agentKey ?? `team-${role.id}`;
}

/** Etiqueta de tablero que identifica el trabajo de un rol. */
export function roleLabel(role) {
  return `role:${role.id}`;
}

export function roleDescription(team, role) {
  if (role.description) return role.description;
  const out = role.produces.length ? ` Produce: ${role.produces.join(", ")}.` : "";
  return `Rol ${role.id} del equipo ${team.name}.${out}`;
}

/**
 * @param {import("./spec.mjs").TeamSpec} team
 * @param {import("./spec.mjs").Role} role
 * @param {{
 *   baseBody: string|null,
 *   skillRef: (name: string) => string,
 *   skills: string[],
 *   rules: { name: string, content: string }[],
 * }} ctx
 */
/**
 * Plantilla del framework adaptada a un agente del equipo: sin las secciones del flujo manual de OpenCode
 * ("Entrenamiento": leer training-bindings.json y cada rule; "Prompt corto": /implement N…), porque en el
 * equipo las skills y rules ya vienen resueltas en este mismo archivo y la tarea la da el orquestador.
 */
export function teamBase(body) {
  const text = String(body).replace(/\r\n/g, "\n").trim();
  return text
    .replace(/^## (Entrenamiento|Prompt corto)[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Ítems del checklist de una skill: la sección `## Checklist…` (las de diagnóstico o revisión no cuentan),
 * solo las líneas `- [ ]`, como mucho 14.
 * @param {string|null|undefined} content
 * @returns {string[]}
 */
export function skillChecklist(content) {
  if (!content) return [];
  const text = String(content).replace(/\r\n/g, "\n");
  const m = text.match(/^## Checklist[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  if (!m) return [];
  return m[1]
    .split("\n")
    .filter((l) => /^\s*- \[[ x]\] /.test(l))
    .map((l) => l.trim().replace(/^- \[x\]/, "- [ ]"))
    .slice(0, 14);
}

export function renderRoleInstructions(team, role, ctx) {
  const { from, to } = neighbours(team, role.id);
  const gate = team.gates.some((g) => g.after === role.id);
  const lines = [];

  lines.push(`<!-- ${GENERATED_MARK} -->`, "");

  if (ctx.baseBody) {
    lines.push(teamBase(ctx.baseBody), "");
  }
  if (role.prompt) {
    lines.push("## Instrucciones del rol", "", role.prompt, "");
  }

  if (ctx.skills.length) {
    // Los agentes no siempre abren sus skills: el checklist de cada una va siempre a la vista
    // (modo liviano para modelos locales: no, el contexto no alcanza)
    const essentials = ctx.rulesAsPaths
      ? []
      : ctx.skills.map((s) => ({ s, items: skillChecklist(ctx.skillChecklist?.(s)) })).filter((x) => x.items.length);
    const summarized = new Set(essentials.map((x) => x.s));
    const toLoad = ctx.skills.filter((s) => !summarized.has(s));
    // Con "cargá estas skills" los agentes abrían todas en cada paso (~2,5 SKILL.md de 5 KB por paso, que además se
    // reenvían en cada vuelta): las que tienen su checklist a la vista se abren solo si hace falta el detalle
    if (toLoad.length) {
      lines.push("## Skills", "", "Antes de trabajar, cargá y seguí estas skills:", "");
      for (const s of toLoad) lines.push(`- ${ctx.skillRef(s)}`);
      lines.push("");
    }
    if (essentials.length) {
      lines.push(
        "## Lo esencial de tus skills (vale siempre)",
        "",
        "El checklist obligatorio de cada skill. **Ya lo tenés acá: no hace falta abrir la skill para cumplirlo.** " +
          "Abrí la skill completa solo si tu tarea toca ese tema y necesitás un detalle o un ejemplo que no está acá, " +
          "y una sola vez por paso.",
        "",
      );
      for (const { s, items } of essentials) lines.push(`### ${s} (${ctx.skillRef(s)})`, "", ...items, "");
    }
  }

  if (ctx.templates?.length) {
    const lib = ctx.libraryRel ?? ".opensoma/library";
    lines.push(
      "## Plantillas",
      "",
      "Archivos base para no empezar de cero: leé la plantilla, reemplazá cada `{{PLACEHOLDER}}` con el dato real " +
        "(de `project.yaml` o de lo que ya hay en el proyecto) y adaptala al proyecto. Usalas cuando tu tarea o tus skills lo indiquen.",
      "",
    );
    for (const t of ctx.templates) {
      const ph = t.placeholders.length ? ` · placeholders: ${t.placeholders.map((p) => `\`${p}\``).join(", ")}` : "";
      lines.push(`- \`${t.id}\` — ${t.description || t.name}${ph} → \`${t.path ?? `${lib}/templates/${t.id}.md`}\``);
    }
    lines.push("");
  }

  if (ctx.rules.length) {
    lines.push(
      "## Reglas del proyecto (obligatorias)",
      "",
      "Estas reglas ya vienen resueltas para tu rol (incluidas las de los training packs): " +
        "no hace falta leer `training-bindings.json`. Si una regla contradice algo, la regla gana.",
      "",
    );
    if (ctx.rulesAsPaths) {
      // Modo liviano (modelos locales, contexto chico): la regla por su archivo, no el texto entero
      lines.push("Leé las que apliquen a lo que vas a hacer:", "");
      for (const r of ctx.rules) lines.push(`- \`${ctx.rulesDir ?? ".opensoma/library/rules"}/${r.name}\``);
      lines.push("");
    } else {
      for (const r of ctx.rules) {
        lines.push(`### ${r.name}`, "", demoteHeadings(r.content.trim()), "");
      }
    }
  }

  lines.push(
    "## Protocolo de equipo (opensoma)",
    "",
    `Sos el rol **${role.id}** del equipo **${team.name}**. Los demás roles son otros agentes, ` +
      "posiblemente en otras herramientas: **no los podés llamar directamente**. " +
      "Toda la coordinación pasa por el tablero del equipo (MCP `opensoma`: `task_list`, `task_view`, `task_create`, `task_edit`). " +
      "Las especificaciones del proyecto están en `specs/` (`spec_list`, `spec_read`; quien analiza el pedido las escribe con `spec_write`).",
    "",
    // Explorar (listar carpetas, abrir archivos enteros, releerlos) es lo que más contexto gasta y se repite en cada paso
    "- **Para ubicarte en el proyecto usá el mapa** (MCP `opensoma`): `mapa` (de qué se trata y dónde está cada cosa), `buscar` " +
      "(dónde aparece algo, con la línea), `simbolos` (qué define un archivo y en qué línea) y `donde_se_usa`. Recién después abrí " +
      "archivos, y leé solo las líneas que necesitás. No vuelvas a leer en el mismo paso un archivo que ya leíste, salvo que lo hayas cambiado. " +
      "No abras los registros de opensoma (`.opensoma/runs/`): son crudos y muy grandes, y lo que necesitás de los otros roles te llega en el paso.",
    // Los agentes copiaban "opensoma", ids de sesión y rutas internas en docs, PRs y Notion del proyecto
    "- **Lo que entregás es de la persona**: en archivos del proyecto, commits, PRs, documentos o páginas no nombres a opensoma, " +
      "al número de la sesión, al tablero ni a las rutas `.opensoma/` (salvo que el pedido trate sobre opensoma).",
    // Todo lo que devuelve un comando queda en el contexto y se reenvía en cada vuelta: en wa-banking-channel 90
    // comandos (verificaciones, logs) devolvieron más de 100 KB cada uno, 72 MB en total, y duplicaron el consumo
    "- **No vuelques salidas largas.** Cualquier comando o herramienta que devuelva mucho texto (una compilación, pruebas, " +
      "logs, una exportación, un documento convertido, una búsqueda en todo el proyecto, un listado grande) mandalo a un " +
      "archivo o filtralo, y mirá solo el resumen y los errores (las últimas líneas, o las que coinciden con lo que " +
      "buscás). Si necesitás más, pedí más líneas de ese archivo, no la salida entera de nuevo.",
    "- **Si aprendés algo que le sirve al resto del equipo o a otra sesión** (cómo se compila o se prueba, una trampa del entorno y " +
      "cómo evitarla, una decisión tomada), anotalo con `recordar` (MCP `opensoma`): una oración concreta, con tu rol. Lo que ya " +
      "anotó el equipo te llega en el paso, en «Lo que ya se sabe del proyecto»: no lo vuelvas a averiguar.",
    `- Cuando el paso te asigna una tarea del tablero (etiqueta \`${roleLabel(role)}\`), trabajá esa y no tomes tareas de otros roles. ` +
      "Si el paso no te asigna una tarea (planificación o cierre), tu trabajo es el que describe el paso: no hace falta, " +
      "ni hay que pedir, una tarea para vos.",
  );
  if (from.length) {
    lines.push(`- Recibís trabajo de: ${from.map((e) => `\`${e.from}\``).join(", ")}.`);
  }
  if (to.length) {
    const outs = to.map((e) => `\`${e.to}\`${e.when ? ` (cuando: ${e.when})` : ""}`);
    lines.push(`- Entregás a: ${outs.join(", ")}.`);
  }
  if (role.consumes.length) lines.push(`- Insumos que usás: ${role.consumes.join(", ")}.`);
  if (role.produces.length) lines.push(`- Lo que entregás: ${role.produces.join(", ")}.`);
  lines.push(
    "- Al terminar: marcá los criterios de aceptación que cumpliste y dejá una nota con qué hiciste y cómo se verifica.",
    "- **No cambies el estado de las tareas ni crees tareas para otros roles** (salvo que tu paso sea crear tareas): " +
      "cuando el equipo corre con `opensoma run`, el orquestador mueve las tareas y hace las entregas entre roles.",
    "- Si no podés avanzar: dejá una nota que empiece con `BLOQUEADO:` explicando qué falta, y no inventes requisitos. " +
      "`BLOQUEADO` es solo cuando no podés **hacer** el trabajo. Si te falta una herramienta del entorno solo para **verificar** (un programa sin acceso, una herramienta sin instalar, sin red, un servicio externo), **no es un bloqueo**: validá lo que se pueda sin ella (sintaxis, `config`, tests), dejá anotado qué quedó sin verificar y con qué comando, y terminá con `ok`.",
  );
  if (role.access === "read-only") {
    lines.push("- Tu acceso es de **solo lectura**: no edites archivos del proyecto. El tablero no es un archivo del proyecto: sus herramientas (`opensoma`) las usás igual.");
  } else {
    lines.push("- Trabajá solo en los archivos que tu tarea necesita; no reformatees ni refactorices fuera de alcance.");
  }
  if (gate) {
    lines.push("- Tu entrega pasa por **aprobación humana** antes de seguir: dejala completa y explicada.");
  }
  lines.push("");

  return lines.join("\n");
}

/** Baja los títulos de una regla tres niveles para que queden dentro de su sección. */
function demoteHeadings(md) {
  return md.replace(/^(#{1,3}) /gm, (_, h) => `${h}### `);
}

/** Quita el frontmatter YAML de un agente markdown del framework. */
export function stripFrontmatter(md) {
  return md.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
}
