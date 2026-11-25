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
/**
 * ¿La skill es de **un tema** y no de siempre? Lo dice ella misma en su encabezado, con `only-when:` y para qué
 * trabajo es («la tarea es del gateway del proveedor de mensajería»). Esas no se abren en cada paso: solo cuando el
 * trabajo es de ese tema —y entonces sí, entera y obligatoria—. Sin esto un rol que hace tres clases de componente
 * abría en cada paso las skills de las tres.
 * @param {string|null|undefined} content  el SKILL.md
 * @returns {string|null}  cuándo aplica, o null si es de siempre
 */
export function skillOnlyWhen(content) {
  const head = String(content ?? "").match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const when = head.match(/^\s*only-when:\s*["']?(.+?)["']?\s*$/m)?.[1]?.trim();
  return when || null;
}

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
    // Las instrucciones completas de un agente (copiadas de un pack) ya traen su título: van tal cual
    if (/^#\s/.test(role.prompt.trimStart())) lines.push(role.prompt.trim(), "");
    else lines.push("## Instrucciones del rol", "", role.prompt, "");
  }

  if (ctx.skills.length) {
    // Los agentes no siempre abren sus skills: el checklist de cada una va siempre a la vista
    // (modo liviano para modelos locales: no, el contexto no alcanza)
    const essentials = ctx.rulesAsPaths
      ? []
      : ctx.skills.map((s) => ({ s, items: skillChecklist(ctx.skillChecklist?.(s)) })).filter((x) => x.items.length);
    // **Todas las skills se abren siempre, enteras, al empezar cada paso.** Probamos dejar a la vista solo el checklist
    // de cada una para ahorrar («no hace falta abrir la skill»): los agentes dejaron de abrirlas y el trabajo salió
    // peor —un documentador entregó un README y nada más de lo que pedía su skill; el código salía sin el formato de
    // la skill de estilo—. El checklist sigue a la vista, pero como lo que tiene que quedar cumplido, no como
    // reemplazo. Lo que se ahorra, se ahorra con la memoria y el mapa, no salteando las skills.
    // La primera es la **principal**: la forma de trabajo del rol (en qué orden, con qué plantillas, qué se entrega).
    // (La herramienta que las precarga —Claude Code, sin `skillChecklist`— ya las tiene enteras en su contexto.)
    const primary = ctx.skills[0];
    const strict = Boolean(ctx.skillChecklist) && !ctx.rulesAsPaths;
    // Las de un tema (`only-when` en su encabezado) van aparte: se abren cuando el trabajo es de ese tema
    const topical = strict ? ctx.skills.slice(1).map((s) => ({ s, when: skillOnlyWhen(ctx.skillChecklist(s)) })).filter((x) => x.when) : [];
    const always = ctx.skills.filter((s) => !topical.some((x) => x.s === s));
    if (strict) {
      lines.push(
        "## Tus skills: abrilas todas, enteras, antes de empezar (siempre)",
        "",
        "Es **obligatorio en cada paso**, antes de escribir, revisar o entregar nada: abrí y leé completa cada una de " +
          "estas skills, y trabajá como dicen. No alcanza con acordarte de otra vez ni con el checklist de más abajo: " +
          "el detalle (el orden, las plantillas, el formato del código, los ejemplos, lo que se entrega) está en la skill.",
        "",
      );
      for (const s of always)
        lines.push(`- ${ctx.skillRef(s)}${s === primary && ctx.skills.length > 1 ? " — **la principal**: tu forma de trabajo y **todo lo que tenés que entregar**" : ""}`);
      lines.push(
        "",
        "Si no podés abrir alguna (no está, da error), decilo en tu respuesta con su nombre: no sigas como si la hubieras leído.",
        "",
      );
      if (topical.length) {
        lines.push(
          "## Skills de un tema: abrilas cuando tu trabajo sea de ese tema",
          "",
          "No van en cada paso. Pero si tu tarea es de ese tema (lo dice la tarea, o lo ves por lo que te toca hacer), " +
            "abrila **entera antes de empezar**: ahí es tan obligatoria como las de arriba. Ante la duda, abrila.",
          "",
        );
        for (const { s, when } of topical) lines.push(`- ${ctx.skillRef(s)} — cuando ${when}`);
        lines.push("");
      }
      if (essentials.length) {
        lines.push(
          "## Lo que tiene que quedar cumplido (el checklist de cada skill)",
          "",
          "Es un recordatorio para repasar al terminar, **no reemplaza leer la skill**.",
          "",
        );
        for (const { s, items } of essentials) {
          const when = topical.find((x) => x.s === s)?.when;
          lines.push(`### ${s}${s === primary ? " (la principal)" : when ? ` (solo cuando ${when})` : ""}`, "", ...items, "");
        }
      }
    } else {
      lines.push("## Skills", "", "Antes de trabajar, cargá y seguí estas skills:", "");
      for (const s of ctx.skills) lines.push(`- ${ctx.skillRef(s)}`);
      lines.push("");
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
