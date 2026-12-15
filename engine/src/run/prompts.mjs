/**
 * Prompts de cada paso de una corrida. Van sobre las instrucciones del agente generado
 * (team build): acá solo va lo específico de este paso.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { agentName } from "../team/render.mjs";
import { listMemory, pickMemory } from "../memory/store.mjs";
import { extractSymbols } from "../map/index.mjs";

export const RESULT_OK = "ok";
export const RESULT_BLOCKED = "bloqueado";
export const RESULT_QUESTION = "pregunta";
/**
 * Lo que le falta lo está haciendo otra tarea de la misma sesión: la tarea se pausa, se retoma cuando esa termina y
 * su trabajo se junta en la carpeta. Es un tema interno del equipo: nunca se le pregunta a la persona.
 */
export const RESULT_WAIT = "espera";
/** Quien arma las tareas revisó y todo lo pedido ya está hecho: la sesión termina sin trabajo (no es una falla). */
export const RESULT_NOTHING = "nada_pendiente";

/**
 * Último `RESULTADO: <valor>` de la respuesta del agente (null si no lo puso).
 * Se compara contra los resultados posibles: algunas herramientas pegan texto a continuación
 * ("RESULTADO: okSuite de tests…", "RESULTADO: ok.") y la palabra entera no sirve.
 * @param {string} text
 * @param {string[]} [outcomes]  resultados propios del rol (ej. changes_requested), además de ok/bloqueado/pregunta
 */
export function parseResult(text, outcomes = []) {
  // (un id de tarea no es un resultado: «RESULTADO: TASK-10 aprobada» no es «task»; los agentes a veces lo escriben
  // así en su nota de revisión, y antes eso trababa la tarea)
  const tokens = [...String(text).matchAll(/RESULTADO:\s*\**\s*`?([a-z_]+)(-\d+)?/gi)].filter((m) => !m[2]).map((m) => m[1].toLowerCase());
  if (!tokens.length) return null;
  const known = [...new Set([...outcomes, RESULT_OK, RESULT_BLOCKED, RESULT_QUESTION, RESULT_WAIT])].sort((a, b) => b.length - a.length);
  const read = (token) => known.find((o) => token === o) ?? known.find((o) => token.startsWith(o)) ?? null;
  // El último que sea un resultado posible (el agente puede citar otra línea antes o después); si ninguno, el último
  for (const token of tokens.toReversed()) {
    const r = read(token);
    if (r) return r;
  }
  return tokens.at(-1);
}

/** A qué tareas espera: las líneas `ESPERA: TASK-3, TASK-5` (ids en mayúsculas, sin repetir). */
export function parseWait(text) {
  const lines = [...String(text).matchAll(/^\s*\**\s*ESPERA:\**\s*(.+)$/gim)].map((m) => m[1]);
  return [...new Set(lines.flatMap((l) => l.toUpperCase().match(/[A-Z][A-Z0-9]*-\d+/g) ?? []))];
}

/** Pregunta a otro rol: línea `PARA: <rol>` + el texto de la pregunta (lo que no son marcas). */
export function parseQuestion(text) {
  // Las herramientas adornan la línea (`PARA: analista` entre comillas invertidas, **PARA: analista**, «- PARA: …»):
  // se lee igual. En wa-banking-channel el Scrum Master (Copilot) escribió «`PARA: analista`» y, al no leerse, la
  // devolución fue al Product Owner, que gastó un paso en decir que no era para él.
  const to = String(text).match(/^[\s>*_`•-]*PARA:[\s*_`]*([a-z][a-z0-9-]*)[\s*_`.]*$/im)?.[1]?.toLowerCase() ?? null;
  const question = String(text)
    .split(/\r?\n/)
    .filter((l) => !/^[\s>*_`•-]*(PARA|RESULTADO):/i.test(l))
    .join("\n")
    .trim();
  return { to, question };
}

/**
 * Lo que entrega el equipo es de la persona: ni el orquestador ni su andamiaje se nombran ahí. Los agentes copiaban
 * "opensoma", ids de sesión y rutas de `.opensoma/` en documentos, PRs y páginas de Notion (wa-banking-channel:
 * "opensoma repite el gate fuera de este entorno" en docs/; la rama de la sesión en el plan de release).
 */
const NO_TRACE = [
  "## Lo que entregás es de la persona",
  "",
  "En lo que queda del trabajo (archivos del proyecto, commits, pull requests, comentarios, documentos, páginas de Notion, " +
    "planillas, mensajes) no nombres al orquestador ni a su andamiaje: ni \"opensoma\", ni el número de la sesión, ni el " +
    "tablero o sus tareas (`TASK-…`) como fuente, ni las rutas `.opensoma/` o los archivos de agentes. Escribí como lo " +
    "escribiría el equipo de la persona. La única excepción es que el pedido trate justamente sobre opensoma.",
  "",
];

/**
 * @param {string[]} outcomes
 * @param {Array<string|{id: string, description?: string}>} [askable]
 * @param {{ waitable?: boolean }} [opts]  waitable: el paso es de una tarea y hay otras en la sesión (puede esperarlas)
 */
function closing(outcomes, askable = [], { waitable = false } = {}) {
  const all = [RESULT_OK, ...outcomes.filter((o) => o !== RESULT_OK)];
  const lines = [
    ...NO_TRACE,
    "## Cierre obligatorio",
    "",
    "Terminá tu respuesta con UNA línea exacta, sin nada después:",
    "",
    ...all.map((o) => `- \`RESULTADO: ${o}\`${describe(o)}`),
  ];
  if (askable.length) {
    // askable: ids o { id, description } (quién sabe qué, para preguntarle a quien corresponde)
    const who = askable.map((r) => (typeof r === "string" ? { id: r, description: "" } : r));
    lines.push(
      `- \`RESULTADO: ${RESULT_QUESTION}\` — necesitás una definición de otro rol${who.some((r) => r.id === "persona") ? " o de la persona" : ""} para seguir. Escribí la pregunta, ` +
        "una línea `PARA: <rol>` y después la línea de resultado. Te devuelvo la respuesta y seguís. " +
        "Preguntá solo lo que de verdad bloquea: no inventes requisitos, pero tampoco preguntes lo que ya dice la especificación. " +
          "Podés consultar a cualquiera del equipo: elegí a quien más sepa de eso por lo que hace y por lo que ya trabajó (quien todavía no trabajó en la sesión no vio nada todavía). Son:",
      ...who.map((r) => `  - \`${r.id}\`${r.description ? ` — ${r.description}` : ""}`),
    );
    // Una consulta no sirve para pedir cambios: quien responde no modifica nada
    const returns = outcomes.filter((o) => o !== RESULT_OK && o !== RESULT_NOTHING);
    if (returns.length) {
      lines.push(
        `  Una consulta es **solo para preguntar**: quien la responde no modifica archivos. Si necesitás que otro rol cambie algo, no preguntes: terminá con \`RESULTADO: ${returns[0]}\` y decí qué cambiar.`,
      );
    }
  }
  const person = askable.some((r) => (typeof r === "string" ? r : r.id) === "persona");
  if (waitable) {
    lines.push(
      `- \`RESULTADO: ${RESULT_WAIT}\` — lo que te falta lo está haciendo **otra tarea de esta sesión** que todavía no terminó (mirá «Las otras tareas de esta sesión»). ` +
        "Dejá hecho lo que ya se puede, escribí una línea `ESPERA: <TASK-…>` con la tarea que necesitás y después la línea de resultado. " +
        "opensoma pausa tu tarea, la retoma cuando esa termine y junta su trabajo en tu carpeta. Es un tema del equipo: no se lo preguntes a la persona.",
    );
  }
  lines.push(
    `- \`RESULTADO: ${RESULT_BLOCKED}\` — **solo** para lo que ningún agente puede hacer desde esta PC: instalar un programa o un servicio que no está (Docker, una base de datos), ` +
      "darle permisos a una carpeta, iniciar sesión en una cuenta, una clave o credencial, o un dato o una decisión del negocio que no está escrito en ningún lado. " +
      "**Lo demás lo resuelve el equipo:** una decisión técnica la tomás vos (o la consultás con quien sepa)" +
      (waitable ? `, y lo que hace otra tarea se espera (\`${RESULT_WAIT}\`)` : "") +
      ". **Que te quede trabajo por hacer no es un bloqueo**: si algo llegó incompleto o es mucho, seguí de a partes en este mismo paso hasta terminarlo. Si te bloqueás, opensoma primero se lo pasa a quien coordina el equipo, y solo si de verdad hace falta se lo pide a la persona: explicá **qué falta y qué tiene que hacer** (con el comando o la carpeta exactos si los sabés)." +
      (person ? " Si la persona lo puede resolver con una respuesta, preguntale a `persona` en vez de bloquearte." : ""),
  );
  return lines.join("\n");
}

function describe(o) {
  if (o === RESULT_OK) return " — terminaste lo que te tocaba";
  if (o === RESULT_NOTHING) {
    return " — revisaste el tablero, las especificaciones y el código, y todo lo que pide la orden ya está hecho: no creaste tareas. Explicá qué verificaste";
  }
  if (o === "changes_requested") {
    return (
      " — el trabajo recibido tiene que corregirse. Listá los cambios numerados, cada uno con archivo y qué cambiar, " +
      "solo los necesarios para cumplir los criterios de aceptación o por un bug. Lo opcional va aparte, como " +
      "\"Sugerencias (no bloquean)\": eso no es motivo para devolver. Va directo a quien hizo la tarea, que " +
      "corrige y te la vuelve a pasar: si encontrás un defecto en algo que no te toca arreglar, usá esto en vez de " +
      "preguntarle que lo arregle"
    );
  }
  return "";
}

function feedbackBlock(feedback) {
  if (!feedback?.length) return [];
  return ["## Devoluciones y respuestas a tener en cuenta", "", ...feedback.map((f) => `### De ${f.from}\n\n${f.text.trim()}`), ""];
}

function toolHint(role) {
  if (role.tool !== "cursor") return [];
  const lines = [`Sos el rol ${role.id}: seguí tus instrucciones de \`.cursor/agents/${agentName(role)}.md\` (skills en \`.cursor/skills/\`).`];
  // Cursor puede tener plugins propios con el mismo servicio (ej. "Notion Workspace") pero sin el acceso de opensoma:
  // los del equipo llegan en el plugin del paso, que se llama "opensoma". Los que inician sesión con el login de Cursor
  // (auth: tool, ej. Figma) llegan con su nombre, desde el .cursor/mcp.json del proyecto.
  if (role.mcp?.length) {
    lines.push(
      `Tus herramientas externas son las de los servidores MCP ${role.mcp.map((m) => `\`plugin-opensoma-${m}\` (o \`${m}\`)`).join(", ")}: ya tienen el acceso. ` +
        "Si ves otro servidor del mismo servicio (de un plugin de Cursor, ej. `plugin-notion-workspace-notion`), no lo uses: no tiene acceso.",
    );
  }
  return [...lines, ""];
}

/**
 * La sesión anterior que esta continúa: su trabajo ya está en el proyecto y es el punto de partida (ej. el equipo de
 * front construye sobre lo que dejó el de backend). Se pasa la orden, el equipo y el resumen de su entrega.
 */
export function previousBlock(previous) {
  if (!previous) return [];
  const status = { done: "terminada", stopped: "detenida", blocked: "bloqueada", failed: "con error", running: "cortada" }[previous.status] ?? previous.status;
  return [
    "## Lo que ya hizo la sesión anterior",
    "",
    `Esta sesión continúa el trabajo de otra sesión del proyecto${previous.team ? ` (equipo \`${previous.team}\`)` : ""}, ${status}:`,
    "",
    "```",
    String(previous.order ?? "").trim().slice(0, 2000),
    "```",
    "",
    "Su trabajo ya está en la carpeta del proyecto: es tu punto de partida. Usalo y construí sobre él; no lo rehagas ni lo contradigas.",
    "",
    ...(previous.report ? ["Resumen de su entrega:", "", "```", String(previous.report).trim(), "```", ""] : []),
  ];
}

/**
 * Especificación de la corrida.
 * @param {{ kind: "notion"|"url"|"file"|"text", value: string }|null} spec
 */
export function specBlock(spec, role, run = null) {
  return [...specSource(spec, role, run), ...prReviewBlock(run)];
}

/**
 * Revisión de pull requests que la sesión tiene que atender (ver pr-review.mjs). Completa mientras se planifica (todavía
 * no hay tareas); después, solo dónde está: cada tarea ya trae su punto y repetirlo en cada paso suma entrada.
 */
function prReviewBlock(run) {
  const pr = run?.prReview;
  if (!pr?.prs?.length) return [];
  const list = pr.prs.map((p) => `PR #${p.number}`).join(", ");
  const planning = !Object.keys(run.tasks ?? {}).length;
  let text = "";
  if (planning) {
    try {
      text = readFileSync(join(run.projectRoot, pr.file), "utf8");
    } catch {
      /* se nombra el archivo igual */
    }
  }
  return [
    "## Revisión de pull requests a resolver",
    "",
    `Esta sesión atiende lo que quedó pendiente en la revisión de ${list}: la última revisión que pidió cambios y cada hilo sin ` +
      `resolver. Está en \`${pr.file}\`.`,
    ...(planning
      ? [
          "Cada punto es trabajo a hacer (una tarea por punto, o por grupo chico del mismo archivo, con el id del hilo en la " +
            "descripción). Si un punto ya está resuelto en el código actual, la tarea es comprobarlo y dejarlo anotado, sin cambiar nada.",
          "",
          text.trim().slice(0, 16000),
        ]
      : []),
    "",
  ];
}

/**
 * Archivos de una especificación por archivos: uno por línea (la persona puede darle varios al equipo, por ejemplo
 * el pedido y el material con el que se trabaja).
 * @param {{ kind: string, value: string }|null|undefined} spec
 * @returns {string[]}
 */
export function specFiles(spec) {
  if (spec?.kind !== "file") return [];
  return String(spec.value ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** La especificación en una línea (resúmenes, consola): los archivos separados por coma. */
export function specInline(spec) {
  if (!spec?.value) return "";
  if (spec.kind === "text") return "(texto adjunto a la corrida)";
  return spec.kind === "file" ? specFiles(spec).join(", ") : spec.value;
}

function specSource(spec, role, run) {
  if (!spec?.value) return [];
  const lines = ["## Especificación (fuente de verdad)", ""];
  // Cuando el analista ya la pasó a specs/ en esta sesión, los demás roles trabajan con eso. Antes cada rol releía
  // la página de Notion completa con sus subpáginas: en wa-banking-channel (H5) el tech-lead y las consultas de los
  // devs la volvían a bajar entera, y era lo que más entrada sumaba en esos pasos.
  const written = spec.kind === "notion" || spec.kind === "url" ? specsWrittenInRun(run) : [];
  if (written.length) {
    const where = spec.kind === "notion" ? "Notion" : "la fuente";
    lines.push(
      `Ya está pasada a \`specs/\` en esta sesión: ${written.map((id) => `\`specs/${id}.md\``).join(", ")}. ` +
        "Trabajá con eso (`spec_read`, o el índice de abajo si tu tarea lo trae).",
      // Las páginas que specs/ enlaza sí se abren: el backlog de un roadmap enlaza la ficha de cada ítem, y con «sin
      // las subpáginas» el analista que lo refinaba le pedía permiso a la persona para leerlas (Aurora, 29 fichas).
      `Volvé a ${where} (${spec.value}) solo si necesitás un dato que no está ahí. Abrí la página puntual que lo tiene ` +
        "(esa, o una que `specs/` enlaza, como la ficha de un ítem): no hace falta pedir permiso. Nunca bajes el árbol " +
        "entero de subpáginas, y cada página, una sola vez.",
      "",
    );
    return lines;
  }
  if (spec.kind === "notion") {
    const notionTool = role?.mcp?.find((m) => m.startsWith("notion"));
    const hasNotion = Boolean(notionTool);
    lines.push(
      `Está en Notion: ${spec.value}`,
      hasNotion
        ? `Leela completa con las herramientas del MCP \`${notionTool}\` (incluidas las subpáginas y bases de datos que enlaza).`
        : "Si no tenés acceso a Notion, trabajá con lo que ya dejaron los roles anteriores en el proyecto.",
    );
  } else if (spec.kind === "url") {
    lines.push(`Está en: ${spec.value}`);
  } else if (spec.kind === "file") {
    const files = specFiles(spec);
    if (files.length === 1) lines.push(`Está en el archivo \`${files[0]}\` del proyecto.`);
    else
      lines.push(
        `Son ${files.length} archivos del proyecto: leelos todos antes de planificar (el pedido y el material con el que se trabaja ` +
          "pueden estar en archivos distintos).",
        ...files.map((f) => `- \`${f}\``),
      );
  } else {
    lines.push("```", spec.value.trim(), "```");
  }
  lines.push("");
  return lines;
}

/**
 * Especificaciones (`specs/<área>/<nombre>`) escritas o cambiadas desde que arrancó la sesión, sin las fuentes
 * crudas (`specs/fuentes/`). Vacío si la sesión no dice cuándo arrancó.
 * @returns {string[]}
 */
export function specsWrittenInRun(run) {
  const since = Date.parse(run?.createdAt ?? "");
  if (!run?.projectRoot || !Number.isFinite(since)) return [];
  const dir = join(run.projectRoot, "specs");
  const out = [];
  try {
    for (const area of readdirSync(dir, { withFileTypes: true })) {
      if (!area.isDirectory() || area.name === "fuentes") continue;
      for (const f of readdirSync(join(dir, area.name))) {
        if (!f.endsWith(".md")) continue;
        try {
          if (statSync(join(dir, area.name, f)).mtimeMs >= since) out.push(`${area.name}/${f.slice(0, -3)}`);
        } catch {
          /* se borró recién */
        }
      }
    }
  } catch {
    /* sin specs/ */
  }
  return out.sort().slice(0, 12);
}

/**
 * Lo que ya se sabe del proyecto, para no salir a buscarlo en cada paso: los datos del proyecto (project.yaml, que
 * en Meridian se leyó 187 veces en 16 sesiones) y lo que el equipo anotó en la memoria. Con tope de tamaño: si
 * project.yaml es grande, solo se indica dónde está.
 */
export function knownBlock(run, about = "") {
  const root = run?.projectRoot;
  if (!root) return [];
  const lines = [];
  try {
    const yaml = readFileSync(join(root, "project.yaml"), "utf8").trim();
    if (yaml && yaml.length <= 4000) lines.push("Datos del proyecto (`project.yaml`, no hace falta leerlo):", "", "```yaml", yaml, "```", "");
    else if (yaml) lines.push("Datos del proyecto: `project.yaml` (leelo una sola vez si los necesitás).", "");
  } catch {
    /* sin project.yaml */
  }
  // Las decisiones primero, después lo que habla de lo mismo que la tarea y después lo más nuevo (`pickMemory`)
  const memory = pickMemory(listMemory(root), { max: 6000, about: `${about} ${run?.order ?? ""}` });
  if (memory.lines.length)
    lines.push(
      "Lo que el equipo anotó en la memoria del proyecto. Las **decisiones** ya están tomadas: respetalas; si tu tarea " +
        "necesita cambiar una, no la cambies por tu cuenta: decilo en tu respuesta.",
      "",
      ...memory.lines,
      "",
      ...(memory.left
        ? [`(Hay ${memory.left} nota(s) más: si te falta saber algo de un componente o de un tema, buscalo con la herramienta \`memoria\` del MCP \`opensoma\` antes de suponerlo.)`, ""]
        : []),
    );
  return lines.length ? ["## Lo que ya se sabe del proyecto", "", ...lines] : [];
}

/**
 * Índice de las especificaciones que nombra la tarea (`specs/…/*.md`, y la `spec.md` de esa área): sus títulos con
 * el rango de líneas. En wa-banking-channel cada paso de tarea releía la especificación entera (spec.md, 21 veces en
 * una sesión); con el índice el agente abre solo la sección que le toca.
 * @param {string|null} root
 * @param {string} text  el texto de la tarea
 */
export function specIndexBlock(root, text) {
  if (!root) return [];
  const named = [...new Set(String(text ?? "").match(/specs\/[\w./-]+?\.md/g) ?? [])];
  const files = [...new Set(named.flatMap((p) => [p, p.replace(/[^/]+\.md$/, "spec.md")]))];
  const out = [];
  const sections = [];
  // Sin las rutas: "specs/usuarios/arquitectura.md" no nombra las secciones "Usuarios" ni "Arquitectura"
  const wanted = norm(String(text ?? "").replace(/specs\/[\w./-]+?\.md/g, " "));
  for (const rel of files) {
    let content;
    try {
      content = readFileSync(join(root, rel), "utf8");
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    const total = lines.length;
    const heads = extractSymbols(content, "md").filter((s) => /título [1-3]/.test(s.k));
    if (heads.length < 2) continue;
    const parts = heads.map((h, i) => `${h.n} (${h.l}–${(heads[i + 1]?.l ?? total + 1) - 1})`);
    out.push(`- \`${rel}\` (${total} líneas): ${parts.join(" · ")}`);
    // La sección que nombra la tarea va entera: con solo el índice, los agentes abrían el archivo completo igual
    // (16 de 95 lecturas de specs fueron por rango en wa-banking-channel)
    const level = (h) => Number(h.k.match(/\d/)?.[0] ?? 9);
    heads.forEach((h, i) => {
      // El título de nivel 1 es el documento entero: no es "una sección"
      if (level(h) < 2 || !sectionNamed(h.n, wanted) || sections.length >= 3) return;
      const next = heads.slice(i + 1).find((x) => level(x) <= level(h));
      const end = (next?.l ?? total + 1) - 1;
      sections.push({ rel, title: h.n, from: h.l, to: end, body: lines.slice(h.l - 1, end).join("\n").trim() });
    });
  }
  if (!out.length) return [];
  const block = [
    "## Índice de la especificación",
    "",
    "Las secciones de los archivos que nombra tu tarea, con sus líneas. Leé solo las que necesitás, por rango de líneas " +
      "(no el archivo entero), y una sola vez.",
    "",
    ...clipLines(out, 3000),
    "",
  ];
  let budget = 6000;
  for (const s of sections) {
    if (budget <= 0) break;
    const body = s.body.length > Math.min(2500, budget) ? `${s.body.slice(0, Math.min(2500, budget))}\n… (sigue en las líneas ${s.from}–${s.to})` : s.body;
    budget -= body.length;
    block.push(`### Lo que nombra tu tarea: \`${s.rel}\` — ${s.title} (líneas ${s.from}–${s.to})`, "", "Ya lo tenés acá: no hace falta abrir el archivo para esto.", "", "````markdown", body, "````", "");
  }
  return block;
}

/** Texto comparable: minúsculas, sin acentos ni signos. */
const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * ¿La tarea nombra esta sección? Por su título entero ("Alta de usuario bancario") o como "sección <primera palabra>"
 * ("ver la sección Riesgos"). Sin el prefijo "Requisito:" y con títulos de al menos 6 letras (no "Base", "DTOs").
 */
function sectionNamed(title, wanted) {
  const core = norm(String(title).replace(/^(requisito|requirement|escenario|scenario)\s*:\s*/i, ""));
  if (core.length < 6) return false;
  if (` ${wanted} `.includes(` ${core} `)) return true;
  const first = core.split(" ")[0];
  return first.length >= 5 && ` ${wanted} `.includes(` seccion ${first} `);
}

/** Líneas hasta un tope de caracteres, con cuántas quedaron afuera. */
function clipLines(lines, max, rest = (n) => `- … y ${n} más`) {
  const out = [];
  let size = 0;
  for (const [i, l] of lines.entries()) {
    if (size + l.length > max && out.length) {
      out.push(rest(lines.length - i));
      break;
    }
    out.push(l);
    size += l.length + 1;
  }
  return out;
}

function workdir(cwd, what) {
  return [
    "## Dónde trabajás",
    "",
    `Directorio de trabajo: \`${cwd}\` (${what}). Las rutas del proyecto son relativas a ese directorio, no a la carpeta de este archivo.`,
  ];
}

/**
 * De dónde salen los datos del proyecto, para quien planifica (del área que sea: software, diseño, contenidos…).
 * Los packs enseñan un oficio y traen nombres y ejemplos; un equipo llegó a armar un servicio con el paquete y las
 * carpetas del ejemplo de su pack. Lo propio del proyecto sale de la orden, de la especificación y de lo que ya hay;
 * lo que falte se pregunta acá, antes de que el equipo ejecute, y no a mitad del trabajo.
 */
/**
 * En cada paso, antes que nada: abrir las skills. Está también en las instrucciones del rol, pero ahí queda lejos del
 * pedido; los agentes arrancaban a trabajar sin abrirlas (código sin el formato de la skill de estilo, documentación a
 * medias). Va con los datos del proyecto porque ese bloque está en todos los pasos de trabajo.
 */
function skillsFirstBlock() {
  return [
    "## Antes de empezar: tus skills",
    "",
    "Abrí y leé **enteras todas las skills** que nombran tus instrucciones, ahora, antes de tocar nada, y trabajá como " +
      "dicen (el orden, el formato del código, lo que se entrega). Es obligatorio en cada paso, aunque ya las hayas leído " +
      "en otro. Lo que ahorra tiempo es la memoria y el mapa del proyecto, no saltear las skills.",
    "",
  ];
}

function projectFactsBlock(askable = []) {
  const person = askable.some((r) => (typeof r === "string" ? r : r.id) === "persona");
  return [
    ...skillsFirstBlock(),
    "## Los datos del proyecto",
    "",
    "Todo lo que es propio de este proyecto (nombres, lugares donde va cada cosa, convenciones, reglas, con quién o con qué " +
      "se conecta, el orden del trabajo) sale de la orden, de la especificación y de lo que ya hay en la carpeta del proyecto. " +
      "Tus reglas y skills enseñan cómo trabajar: los nombres y ejemplos que traen no son datos de este proyecto.",
    "Si para hacer el trabajo falta un dato que no está en ninguno de esos lugares, no lo inventes ni lo deduzcas: " +
      (person
        ? `este es el momento de preguntárselo a \`persona\` (\`RESULTADO: ${RESULT_QUESTION}\`), todo junto y antes de que el equipo empiece. `
        : "decilo en tu entrega como algo a definir, antes de que el equipo empiece. ") +
      "Dejá anotada cada respuesta en tu entrega, así nadie vuelve a preguntarla.",
    "",
  ];
}

/** Paso de planificación (analista, tech lead…): trabaja en el worktree de integración. */
export function runLevelPrompt({ run, role, taskRole, taskRoles, closeRoles = [], producesTasks, feedback, outcomes, cwd, askable, previous = null, earlier = [], changed = [], returnTargets = [] }) {
  const lines = [
    `# Sesión ${run.id} — paso de ${role.id}`,
    "",
    ...toolHint(role),
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...previousBlock(previous),
    ...specBlock(run.spec, role, run),
    ...projectFactsBlock(askable),
    ...knownBlock(run),
    ...earlierBlock(earlier, changed),
    ...workdir(cwd, run.mode === "worktrees" ? `rama \`${run.branch}\`` : "la carpeta del proyecto"),
    "Lo que dejes en archivos queda para los siguientes roles.",
    "",
  ];
  if (role.produces.length) lines.push(`Tu entrega: ${role.produces.join(", ")}.`, "");
  if (producesTasks) {
    const devs = taskRoles?.length ? taskRoles : [{ id: taskRole, description: "", replicas: 1, after: [] }];
    // Los que arrancan las tareas y los que reciben el trabajo de otro en el recorrido (revisar, probar…)
    const doers = devs.filter((d) => !d.after?.length);
    const chained = devs.filter((d) => d.after?.length);
    const late = closeRoles ?? [];
    const one = doers.length === 1 && !late.length;
    lines.push(
      "## Tareas para el equipo",
      "",
      "Cada agente que no planifica trabaja **solo con las tareas que le asignás vos** en el tablero: las lee de ahí y, si " +
        "no tiene, te las pide. Su etapa dice cuándo trabaja. Creá las tareas con la herramienta `task_create` del MCP " +
        "`opensoma`. Para CADA tarea:",
      "",
      // Un rol de solo lectura con una herramienta que lo encierra (Codex) llegó a darse por bloqueado sin llamar a
      // `task_create`: leyó «solo lectura» en su entorno y dedujo que tampoco podía escribir el tablero
      ...(role.access === "read-only"
        ? [
            "(Tu acceso de **solo lectura** es sobre los archivos del proyecto. El tablero no es un archivo: `task_create` y las " +
              "demás herramientas del MCP `opensoma` funcionan igual en este paso. **Llamalas**: no des por hecho que no podés " +
              "escribir sin haberlo intentado; si una devuelve un error, copialo textual en tu respuesta.)",
            "",
          ]
        : []),
      one
        ? `- etiquetas exactas: \`run:${run.id}\` y \`role:${doers[0].id}\``
        : `- etiquetas exactas: \`run:${run.id}\` y \`role:<agente>\` con el agente que la hace (uno solo por tarea)`,
      "- criterios de aceptación verificables",
      "- dependencias entre tareas si una necesita a otra",
      "- tareas chicas: cada una se hace, se controla y se revisa por separado",
      // En Aurora la primera tarea («esqueleto del proyecto y el comando del catálogo») traía un criterio que recién se
      // cumplía con la sexta (el catálogo): quien la hizo pidió esperarla, quien la probó la devolvió dos veces por eso, y
      // las otras doce quedaron atrás
      "- **cada tarea se termina y se comprueba sola**, con lo que ya existe y lo que dejan las tareas de las que depende. " +
        "No le pongas un criterio de aceptación que recién se cumple cuando termine una tarea que viene después: ese criterio va en la otra",
      // Y el diseño de las pantallas se lo dio a quien programa: el diseñador escribió documentos y nadie diseñó nada
      "- **a cada agente, el trabajo que dice su descripción** (abajo), hecho como ahí dice y con las herramientas que nombra. " +
        "Si lo que hace uno es la base de lo que hace otro (definir, diseñar, modelar antes de construir), creá primero la tarea " +
        "del primero y hacé que la del segundo dependa de ella. No le des a un agente el trabajo que es de otro, ni saltees a uno " +
        "porque otro «también podría hacerlo»",
      "",
    );
    if (!one) {
      const tag = (d) => `${d.description ? ` — ${d.description}` : ""}${d.replicas > 1 ? ` (${d.replicas} trabajando a la vez)` : ""}`;
      lines.push(
        "Los agentes y cuándo trabajan (**cada uno tiene que tener al menos una tarea suya**, según lo que hace):",
        "",
        ...doers.map((d) => `- \`role:${d.id}\` · Por cada tarea${tag(d)}`),
        ...late.map((r) => `- \`role:${r.id}\` · ${r.stage === "publish" ? "Entrega (al final, con todo terminado y verificado)" : "Cierre (al final, con todo integrado)"}${r.description ? ` — ${r.description}` : ""}`),
        "",
      );
      if (late.length) {
        lines.push(
          "Las tareas de Cierre y Entrega **dependen de todas las de Por cada tarea**, con criterios de aceptación = los " +
            "entregables que piden las reglas de ese agente.",
          "",
        );
      }
    }
    if (chained.length) {
      lines.push(
        "Estos agentes **reciben cada tarea terminada** de los que se la pasan (la revisan, la prueban…): no hace falta " +
          "darles tareas propias; dales una solo si tienen trabajo aparte de eso.",
        "",
        ...chained.map((d) => `- \`role:${d.id}\` · recibe lo de ${d.after.map((x) => `\`${x}\``).join(", ")}${d.description ? ` — ${d.description}` : ""}`),
        "",
        `Esto tiene prioridad sobre \`board-coverage.md\` durante esta corrida.`,
        "",
      );
      const needed = chained.filter((d) => d.whenNeeded);
      if (needed.length) {
        lines.push(
          `De esos, ${needed.map((d) => `\`${d.id}\``).join(", ")} **no ${needed.length > 1 ? "revisan" : "revisa"} todas las tareas**: solo las que lo necesitan por lo que tocan ` +
            "(según lo que hace cada uno, arriba). En CADA tarea sumá una etiqueta `revisa:<agente>` por cada uno de ellos que la tenga que " +
            "ver, o `revisa:nadie` si no hace falta ninguno. Ante la duda, sumalo: una tarea sin ninguna etiqueta `revisa:` la revisan todos.",
          "",
        );
      }
    }
    if (doers.reduce((n, d) => n + (d.replicas ?? 1), 0) > 1) {
      lines.push(
        "Varios agentes trabajan al mismo tiempo: armá tareas independientes entre sí (idealmente cada una en su parte " +
          "del trabajo) y marcá las dependencias reales para que no se pisen.",
        "",
      );
    }
    lines.push(
      `Si después de revisar el tablero, las especificaciones y lo que ya está hecho **todo lo que pide la orden ya está ` +
        `hecho**, no inventes tareas: explicá qué verificaste y terminá con \`RESULTADO: ${RESULT_NOTHING}\`. La sesión termina sin trabajo pendiente.`,
      "",
    );
  }
  // A quién le puede devolver el trabajo (ver planReturnTargets en engine.mjs)
  if (returnTargets.length) {
    lines.push(
      "## Si lo que hicieron antes tiene que corregirse",
      "",
      "No lo preguntes ni se lo pidas a la persona: quien responde una consulta no modifica archivos. Terminá con " +
        "`RESULTADO: changes_requested`, listá los cambios numerados (archivo y qué cambiar) y poné una línea `PARA: <rol>` " +
        `con quién los aplica: ${returnTargets.map((id) => `\`${id}\``).join(", ")}. Ese rol corrige y la planificación ` +
        "vuelve a pasar por vos. Elegí a quien le corresponde ese cambio por lo que hace; si son cambios para más de uno, " +
        "al que trabaja primero.",
      "",
    );
  }
  lines.push(...feedbackBlock(feedback), closing(outcomes, askable));
  return lines.join("\n");
}

/**
 * Lo que dejaron los roles de planificación anteriores de esta sesión (su respuesta final y los archivos que
 * escribieron). Sin esto, el siguiente sale a averiguarlo: en wa-banking-channel el tech-lead de H9 buscó 8 veces en el
 * registro crudo del paso del arquitecto (`.opensoma/runs/…/output.log`, ~50 mil tokens cada vez).
 * @param {{ role: string, text: string }[]} earlier
 * @param {string[]} changed  archivos creados o cambiados desde que arrancó la sesión
 */
export function earlierBlock(earlier, changed = []) {
  if (!earlier.length && !changed.length) return [];
  const lines = ["## Lo que dejaron los roles anteriores de esta sesión", ""];
  for (const e of earlier) lines.push(`**${e.role}** terminó diciendo:`, "", ...e.text.split("\n").map((l) => `> ${l}`), "");
  if (changed.length) {
    lines.push("Archivos que escribieron:", "", ...clipLines(changed.map((f) => `- \`${f}\``), 2500, (n) => `- … y ${n} archivo(s) más`), "");
  }
  lines.push("Con esto sabés qué hicieron: si necesitás el detalle, abrí esos archivos. No abras los registros de la sesión (`.opensoma/runs/`): son crudos y muy grandes.", "");
  return lines;
}

/**
 * Qué cambió en la sesión, para el cierre: quien documenta, empaqueta o resume trabaja sobre eso y no recorre el
 * proyecto entero (en wa-banking-channel el documentador gastaba ~4,5 M de tokens por paso leyendo todo).
 * @param {string[]} changed
 */
function changedBlock(changed) {
  if (!changed.length) return [];
  return [
    "## Qué cambió en esta sesión",
    "",
    "Archivos creados o cambiados por el equipo desde que arrancó la sesión. Tu parte es sobre esto: empezá por acá y no recorras " +
      "el proyecto entero. Para ubicar algo usá `mapa`, `buscar`, `simbolos` y `donde_se_usa` (MCP `opensoma`) y abrí los archivos por rango de líneas.",
    "",
    ...clipLines(changed.map((f) => `- \`${f}\``), 3000, (n) => `- … y ${n} archivo(s) más`),
    "",
  ];
}

/** Paso sobre una tarea (dev, tester, reviewer…): trabaja en el worktree de la tarea. */
export function taskPrompt({ run, role, task, taskText, diff, diffSinceReturn = false, diffSinceApproval = false, feedback, outcomes, cwd, askable, verify = null, verified = false, impact = [] }) {
  const lines = [
    `# Sesión ${run.id} — ${task.id} — paso de ${role.id}`,
    "",
    ...toolHint(role),
    "## Orden general del equipo",
    "",
    run.order.trim(),
    "",
    ...specBlock(run.spec, role, run),
    `## Tu tarea: ${task.id}`,
    "",
    "```",
    taskText.trim(),
    "```",
    "",
    ...specIndexBlock(run.projectRoot, taskText),
    ...knownBlock(run, taskText),
    ...workdir(cwd, cwd === run.projectRoot ? "el proyecto, rama actual" : `copia de trabajo propia de ${task.id}; se integra al proyecto cuando se aprueba`),
    "Trabajá solo en lo que esta tarea necesita. No guardes versiones, no hagas commits ni uses git para agregar o sacar archivos (git add, git rm): creá, cambiá o borrá los archivos y el orquestador guarda todo, también lo borrado, al terminar el paso.",
    "",
    // El agente no sabía que el paso tiene un tope: en Aurora el diseñador se pasó más de media hora sacando capturas
    "**El paso tiene un tope de tiempo: usalo en el trabajo de la tarea.** Lo que va alrededor (evidencia, comprobaciones, " +
      "capturas, informes) se hace por el camino más corto y una sola vez, al final: no armes un programa para producirlo si " +
      "tu herramienta ya te lo da, no rehagas todo por un cambio chico y no te quedes esperando en un bucle a que algo termine.",
    "",
    // En Aurora las tareas del diseñador nombraban solo documentos: escribió 215 KB de texto y no abrió la herramienta de
    // diseño que sus instrucciones le piden usar siempre; quien revisa lo aprobó porque «para el alcance de la tarea» alcanzaba
    "**La tarea dice qué hay que hacer; tus instrucciones y tus skills dicen cómo se hace en tu oficio y qué se entrega** " +
      "(con qué herramienta, en qué formato, con qué evidencia). Si la tarea nombra menos que eso —por ejemplo, solo un documento—, " +
      "entregá igual lo que piden tus instrucciones: el texto de una tarea no te exime de ellas." +
      (task.role && role.id !== task.role
        ? " Si estás probando o revisando, mirá el trabajo contra los criterios de la tarea **y** contra lo que tus instrucciones piden de una entrega así: si falta, devolvela."
        : ""),
    "",
    // Algunas herramientas corren en un sandbox que no deja lanzar procesos (ej. Codex en Windows): la verificación
    // real la hace opensoma afuera, así que no tiene sentido dejar criterios pendientes por eso
    ...(verify && verified
      ? [
          `Verificación del proyecto: \`${verify}\`. El orquestador **ya la corrió** sobre este mismo trabajo, fuera de tu entorno, y **pasó**. ` +
            "No hace falta que la corras entera de nuevo, y no devuelvas la tarea porque en tu entorno no se pueda correr (permisos, sandbox): " +
            "hacé lo tuyo (probar o revisar lo que esa verificación no cubre) con lo que puedas, y anotá en una nota lo que no pudiste.",
          "",
        ]
      : verify
      ? [
          `Verificación del proyecto: \`${verify}\`. El orquestador la corre después de tu paso, fuera de tu entorno, y su resultado es el que vale. ` +
            "Si en tu entorno no se puede correr así (permisos, sandbox), probá de la forma que puedas y no dejes por eso un criterio pendiente ni la tarea bloqueada: anotalo en una nota.",
          "",
        ]
      : []),
  ];
  if (diff?.trim()) {
    if (diffSinceReturn) {
      lines.push(
        "## Lo que cambió desde tu devolución",
        "",
        "Es solo lo que se tocó después de lo que pediste: mirá eso contra tu pedido. El resto de la tarea ya lo viste; no la revises de nuevo entera.",
        "",
        // Los que ya la habían aprobado no vuelven a mirar un arreglo chico o que toca solo lo pedido: este rol es
        // quien ve el arreglo, así que también le toca avisar si rompió algo de alrededor
        "**Sos quien mira este arreglo**: los que ya habían aprobado la tarea no la revisan de nuevo si el arreglo es chico o toca solo lo que pediste. " +
          "Además de tu pedido, fijate que el arreglo no haya roto ni sacado algo que estaba bien (una prueba, un comportamiento, otra parte del mismo archivo): " +
          "si lo hizo, devolvela diciendo qué.",
        "",
        "```diff",
        clip(diff, 40000),
        "```",
        "",
      );
    } else if (diffSinceApproval) {
      lines.push(
        "## Lo que cambió desde que la aprobaste",
        "",
        "Ya habías dado por buena esta tarea. Después otro rol la devolvió y se corrigió: esto es **solo lo que cambió desde tu aprobación**. " +
          "Mirá eso, y lo que eso pueda afectar de lo que ya habías visto. El resto ya lo aprobaste: no revises ni pruebes la tarea entera de nuevo.",
        "",
        "```diff",
        clip(diff, 40000),
        "```",
        "",
      );
    } else lines.push("## Cambios hechos en esta tarea hasta ahora", "", "```diff", clip(diff, 40000), "```", "");
  }
  if (impact.length) {
    lines.push(
      "## Qué toca este cambio",
      "",
      "Se calculó con el mapa del proyecto: lo que cambió la tarea, quién lo usa (archivo:línea) y las pruebas relacionadas. " +
        "Revisá y probá también esos lugares; no hace falta explorar el proyecto para encontrarlos.",
      "",
      // Con tope: va en cada vuelta del agente (en wa-banking-channel pesaba 4 KB con archivos nuevos que ya están arriba)
      ...clipLines(impact, 2500, (n) => `- … y ${n} línea(s) más: el resto está en los cambios de arriba`),
      "",
    );
  }
  if (diff?.trim()) {
    // Quien revisa o verifica el trabajo de otro: en wa-banking-channel el revisor (Cursor) no usó el mapa ni una vez,
    // abría ~14 archivos por paso y listaba las herramientas del MCP ~6 veces por paso
    lines.push(
      "## Cómo trabajar sin gastar de más",
      "",
      "- Empezá por los cambios y por «Qué toca este cambio»: ya tenés qué cambió y dónde se usa. Abrí un archivo solo si eso no alcanza, y por rango de líneas.",
      "- Para ubicar algo usá las herramientas del MCP `opensoma` antes que buscar a mano: `buscar` (texto en el proyecto), `simbolos` " +
        "(qué define un archivo), `donde_se_usa` (quién usa algo) y `mapa` (cómo está armado). Ya sabés que existen: no hace falta listarlas.",
      "",
    );
  }
  const others = otherTasksBlock(run, task, role);
  lines.push(...returnedBeforeBlock(run, task, role), ...others, ...feedbackBlock(feedback), closing(outcomes, askable, { waitable: others.length > 0 }));
  return lines.join("\n");
}

/** Lo que pide una devolución, sin el relato de cómo llegó a eso («Voy a leer las instrucciones…»). */
export function returnGist(text, max = 900) {
  const s = String(text ?? "").trim();
  const head = s.search(/^#{1,4} /m);
  // Con título, el pedido es lo que sigue; sin título, lo concreto suele estar al final
  let body = head >= 0 && s.length - head >= 40 ? s.slice(head) : s.length > max ? `…${s.slice(-max)}` : s;
  // Muchas devoluciones empiezan por lo que está bien y dejan el pedido para después: se saltean esas partes, así
  // el tope no se gasta en elogios (si sacándolas no queda nada, va entera)
  const parts = body.split(/\n(?=(?:#{1,4} |\*\*[^*\n]+\*\*:?\s*(?:\n|$)))/);
  const asks = parts.filter((p) => !PRAISE.test(p.split("\n")[0]));
  if (asks.length < parts.length && asks.join("").replace(/^#.*$/gm, "").trim().length >= 40) body = asks.join("\n");
  // Si no entra, van las partes que traen una lista numerada (el pedido), no el relato de lo que miró, que suele ir
  // primero y se llevaba todo el lugar
  if (body.length > max) {
    const listed = body.split(/\n(?=(?:#{1,4} |\*\*[^*\n]+\*\*:?\s*(?:\n|$)))/).filter((p) => !PRAISE.test(p.split("\n")[0]) && /^\s*\d+[.)]\s/m.test(p));
    if (listed.length) body = listed.join("\n").replace(/^\s*(?:#{1,4} .*|\*\*[^*\n]+\*\*:?)\s*\n+/, "");
  }
  return body.length > max ? `${body.slice(0, max)}…` : body;
}
/** Títulos de las partes de una devolución que no piden nada (lo que está bien, lo que pasó, lo opcional). */
const PRAISE = /est[aá]n?\s+bien|bien\s+resuelto|lo\s+que\s+pas[oó]|qu[eé]\s+pas[oó]|cumple|aprobad|sugerencias?|no\s+bloquea|what(?:'s| is)\s+(?:good|fine)|passed|suggestions?/i;

/**
 * Lo que a este rol **ya le devolvieron en las otras tareas de la sesión**, para que no repita el mismo defecto. En
 * Aurora (26 tareas, 46 devoluciones) 11 de las 13 devoluciones del revisor de código fueron por lo mismo (valores
 * a mano en vez de los tokens del diseño) y varias más porque el componente no reenviaba la referencia: el dev lo
 * corregía en una tarea y lo volvía a hacer en la siguiente, porque cada tarea empieza sin saber nada de las otras.
 * Van las últimas, con tope: es un recordatorio, no el historial.
 */
export function returnedBeforeBlock(run, task, role) {
  const all = [];
  for (const [id, t] of Object.entries(run.tasks ?? {})) {
    if (id === task.id) continue;
    for (const r of t.reviews ?? []) if (r.to === role.id && String(r.request ?? "").trim()) all.push({ id, from: r.from, request: r.request });
  }
  if (!all.length) return [];
  const last = all.slice(-6).reverse();
  return [
    "## Lo que ya te devolvieron en otras tareas de esta sesión",
    "",
    `En esta sesión ya te devolvieron trabajo ${all.length === 1 ? "una vez" : `${all.length} veces`}. Abajo ${last.length === 1 ? "está el pedido" : `están los últimos ${last.length} pedidos`}. ` +
      "**Antes de entregar, repasá tu trabajo contra esta lista** y corregí lo que se repita: lo que ya te marcaron en una tarea te lo van a devolver igual en esta.",
    "",
    ...last.flatMap((r) => [`### ${r.id}, devuelto por ${r.from}`, "", returnGist(r.request), ""]),
  ];
}

const TASK_STATE = { done: "terminada", running: "en curso", pending: "sin empezar", blocked: "frenada" };

/**
 * Las otras tareas de la sesión, con su estado: para saber si lo que le falta lo está haciendo otra (y esperarla en
 * vez de preguntarle a la persona). En wa-banking-channel, el dev de la observabilidad (TASK-4) necesitaba los
 * reintentos y la DLQ que hacía TASK-3 al mismo tiempo, no lo sabía, y le preguntó a la persona si podía «integrar la
 * implementación aprobada».
 */
function otherTasksBlock(run, task, role = null) {
  const others = Object.entries(run.tasks ?? {}).filter(([id]) => id !== task.id);
  if (!others.length) return [];
  // Las que esperan a esta (directo o a través de otras): van después, y lo que les toca no es de esta tarea
  const needs = (id, target, seen = new Set()) => {
    if (seen.has(id)) return false;
    seen.add(id);
    const t = run.tasks[id];
    const deps = [...(t?.waitingFor ?? []), ...(t?.waitsOn ?? [])];
    return deps.includes(target) || deps.some((d) => needs(d, target, seen));
  };
  const after = new Set(others.filter(([id, t]) => t.status !== "done" && needs(id, task.id)).map(([id]) => id));
  const reviewing = Boolean(role && task.role && role.id !== task.role);
  return [
    "## Las otras tareas de esta sesión",
    "",
    "Las hace el equipo en paralelo o después de la tuya. Si lo que te falta lo hace una que no terminó, esperala (ver el cierre); si ya terminó, su trabajo ya está integrado en la rama de la sesión.",
    ...(after.size
      ? [
          "",
          "Las marcadas **va después de esta** dependen de esta tarea: no arrancan hasta que esta termine, así que **no se las puede esperar**. " +
            "Lo que les toca a ellas no es de esta tarea: no lo hagas acá ni lo pidas acá. Esta tarea llega hasta donde se puede sin ellas" +
            (reviewing
              ? ". **Si estás probando o revisando:** que todavía no ande algo que hace una de esas tareas **no es motivo para devolver esta**. " +
                "Comprobá lo que esta tarea puede dar hoy; lo que recién se va a poder comprobar cuando esa otra termine, dejalo anotado y seguí."
              : "; si algo tuyo recién se va a poder comprobar entonces, dejalo anotado y entregá."),
        ]
      : []),
    "",
    ...others
      .slice(0, 40)
      .map(([id, t]) => `- ${id} — ${String(t.title ?? "").slice(0, 140)} (${TASK_STATE[t.status] ?? t.status}${t.role ? `, ${t.role}` : ""}${after.has(id) ? ", **va después de esta**" : ""})`),
    ...(others.length > 40 ? [`- … y ${others.length - 40} más`] : []),
    "",
  ];
}

/**
 * En el cierre, lo que se entrega es el trabajo: el rol repasa lo que pide su skill principal y rinde cuentas ítem por
 * ítem. Sin esto un agente hacía una parte (un README), no nombraba lo que faltaba y daba `ok`: nadie se enteraba de
 * que la entrega estaba incompleta. La lista de archivos que cambió la sesión es por dónde empezar, no el alcance.
 */
function deliverablesBlock() {
  return [
    "## Qué tenés que entregar",
    "",
    "Tu entrega es **todo** lo que pide tu skill principal (la primera de tus skills: en tus instrucciones, «la principal»), no solo lo más " +
      "visible. La lista de archivos que cambió la sesión te dice por dónde empezar a mirar; **no** es el límite de lo que " +
      "tenés que producir: si tu skill pide un archivo o una carpeta que todavía no existe, crealo.",
    "",
    "Antes de la línea de resultado, poné en tu respuesta una sección `## Entregables` con **cada ítem del checklist de tu " +
      "skill principal**, uno por renglón, y al lado: el archivo (o los archivos) que lo cumple; o `no aplica` con el motivo " +
      "(solo si de verdad no corresponde a este proyecto); o `pendiente` con qué falta. Un ítem que aplica y que podés hacer " +
      "no puede quedar `pendiente`: hacelo antes de terminar.",
    "",
  ];
}

/**
 * En el cierre también se devuelve: lo que no cierra en el trabajo de otro lo corrige quien lo hizo, no quien lo
 * encuentra, y no se entrega así. Dice a quiénes se les puede devolver, con lo que hace cada uno.
 */
function closeReturnBlock(returnTo) {
  if (!returnTo.length) return [];
  return [
    "## Si algo de lo que hicieron otros no cierra",
    "",
    "Si al hacer tu parte encontrás que algo de lo integrado **está mal** (no hace lo que pide la especificación o la tarea, " +
      "un error, algo que falta y no es tuyo), **no lo corrijas vos, no lo disimules y no lo dejes solo anotado**: devolvelo. " +
      "Terminá con `RESULTADO: changes_requested`, una línea `PARA: <rol>` con quien lo hizo y la lista completa de lo que hay que " +
      "corregir (archivo, qué pasa y qué se espera, con la parte de la especificación que lo pide). Quien lo hizo lo corrige " +
      "sobre lo integrado y el paso vuelve a vos para que termines tu parte con lo corregido. Juntá todo en una sola devolución.",
    "",
    "Se lo podés devolver a:",
    "",
    ...returnTo.map((r) => `- \`${r.id}\`${r.description ? ` — ${r.description}` : ""}`),
    "",
    "Lo que es una mejora y no un error no se devuelve: va en tu respuesta como sugerencia.",
    "",
  ];
}

/** Paso de cierre (DevOps, documentación…): todo el trabajo ya está integrado. */
export function closePrompt({ run, role, cwd, feedback, outcomes, askable, tasks, verify, task = null, changed = [], returnTo = [] }) {
  const lines = [
    `# Sesión ${run.id} — cierre: ${role.id}`,
    "",
    ...toolHint(role),
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...specBlock(run.spec, role, run),
    "## Qué ya hizo el equipo",
    "",
    "Todas las tareas están terminadas, revisadas e integradas:",
    "",
    ...tasks.map((t) => `- ${t.id} — ${t.title}${t.status !== "done" ? ` (${t.status})` : ""}`),
    "",
    ...changedBlock(changed),
    ...(verify ? [`Verificación del proyecto: \`${verify}\` (el orquestador la vuelve a correr después de tu paso).`, ""] : []),
    ...knownBlock(run),
    ...workdir(cwd, run.mode === "worktrees" ? `rama \`${run.branch}\`, con todo integrado` : "la carpeta del proyecto, con todo integrado"),
    `Tu parte es el cierre: ${role.produces.length ? role.produces.join(", ") : role.id}. Trabajá sobre el resultado final, sin reescribir lo que otros ya entregaron.`,
    "",
    ...closeReturnBlock(returnTo),
    "Si te falta una herramienta del entorno solo para **verificar** (un programa sin acceso, una herramienta sin instalar, sin red, un servicio externo), **no es un bloqueo**: validá lo que se pueda sin ella (sintaxis, `config`, tests), dejá anotado qué quedó sin verificar y con qué comando, y terminá con `ok`.",
    "",
    ...deliverablesBlock(),
    ...(task
      ? [
          `## Tu tarea: ${task.id}`,
          "",
          "```",
          String(task.text ?? "").trim(),
          "```",
          "",
          ...specIndexBlock(run.projectRoot, task.text),
          "No cambies su estado (lo maneja el orquestador). Al terminar, marcá con `task_edit` (MCP `opensoma`) los criterios de aceptación " +
            "que cumpliste (los que solo no pudiste verificar por el entorno, dejalos anotados como pendientes de verificar) y contá en tu respuesta qué hiciste (archivos y cómo se verifica). El alcance sale de la tarea, de la " +
            "especificación, de la arquitectura y de tus skills.",
        ]
      : [
          "Este paso **no tiene una tarea en el tablero**: no la busques ni pidas que la creen. Hacé tu parte directamente " +
            "sobre el proyecto y contá en tu respuesta qué hiciste (archivos y cómo se verifica). El alcance sale de la especificación, " +
            "de la arquitectura y de tus skills.",
        ]),
    "",
    ...feedbackBlock(feedback),
    closing(outcomes, askable),
  ];
  return lines.join("\n");
}

/** Otro rol le hace una pregunta a este: solo responde, no modifica nada. */
export function answerPrompt({ run, target, asker, question, taskId, cwd, changes }) {
  return [
    `# Sesión ${run.id} — consulta para ${target.id}`,
    "",
    ...toolHint(target),
    `El rol **${asker}**${taskId ? ` (trabajando en ${taskId})` : ""} necesita una definición tuya para seguir.`,
    "",
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...specBlock(run.spec, target, run),
    ...workdir(cwd, "solo lectura"),
    "",
    ...(changes?.trim()
      ? [`## Lo que lleva hecho ${asker} en ${taskId ?? "su parte"}`, "", "```diff", clip(changes, 20000), "```", ""]
      : []),
    "## Pregunta",
    "",
    question.trim(),
    "",
    "## Cómo responder",
    "",
    "- Respondé de forma concreta y accionable, basándote en la especificación y en lo que ya se decidió.",
    "- Si la especificación no lo define, tomá la decisión que corresponde a tu rol y explicala en una línea.",
    "- No modifiques archivos ni tareas: solo respondé.",
    "- Terminá con `RESULTADO: ok`.",
  ].join("\n");
}

/**
 * Dev y revisor no se ponen de acuerdo después de todas las vueltas: un rol de planificación (el tech lead)
 * decide qué hay que hacer, como haría un líder en un equipo humano.
 */
export function arbitrationPrompt({ run, arbiter, task, taskText, reviewer, owner, history, changes, cwd }) {
  return [
    `# Sesión ${run.id} — decisión para ${task.id}`,
    "",
    ...toolHint(arbiter),
    `${reviewer} le devolvió la tarea a ${owner} ${history.length} vez/veces y no se ponen de acuerdo. Necesito tu decisión para cerrar la tarea.`,
    "",
    "## Tarea",
    "",
    "```",
    String(taskText).trim(),
    "```",
    "",
    ...specBlock(run.spec, arbiter, run),
    ...workdir(cwd, "solo lectura"),
    "",
    "## Historial de devoluciones",
    "",
    ...history.flatMap((h) => [
      `### Ronda ${h.round}: ${h.from} pidió`,
      "",
      said(h.request),
      "",
      ...(h.reply ? [`**Respuesta de ${h.to}:**`, "", said(h.reply), ""] : []),
    ]),
    ...(changes?.trim() ? ["## Cómo quedó el trabajo de la tarea (cambios)", "", "```diff", clip(changes, 20000), "```", ""] : []),
    "## Qué tenés que decidir",
    "",
    `- Para cada pedido pendiente de ${reviewer}: ¿es necesario para los criterios de aceptación o es un bug? Si no, queda como mejora futura.`,
    `- Escribí una lista corta y concreta de lo que ${owner} tiene que hacer para cerrar la tarea (puede ser "nada más").`,
    "- No modifiques archivos ni tareas: solo decidí.",
    "- Terminá con `RESULTADO: ok`.",
  ].join("\n");
}

/** Lo que decide quien coordina cuando un agente se traba: `DECISION: seguir | esperar <TASK-…> | persona`. */
export function parseTriage(text) {
  const line = String(text).match(/^\s*\**\s*DECISI[OÓ]N:\**\s*(.+)$/im)?.[1]?.trim() ?? "";
  const kind = /^esperar/i.test(line) ? "wait" : /^persona/i.test(line) ? "person" : /^seguir/i.test(line) ? "continue" : null;
  const detail = String(text)
    .split(/\r?\n/)
    .filter((l) => !/^\s*\**\s*(DECISI[OÓ]N|RESULTADO):/i.test(l))
    .join("\n")
    .trim();
  return { kind, wait: kind === "wait" ? [...new Set(line.toUpperCase().match(/[A-Z][A-Z0-9]*-\d+/g) ?? [])] : [], detail };
}

/**
 * **Antes de molestar a la persona, decide el equipo.** Un agente se trabó (se bloqueó, o consultó varias veces y no
 * avanza): quien coordina el equipo mira qué le falta y decide si es algo del equipo (lo resuelve él: una decisión
 * técnica, esperar a otra tarea) o algo que solo puede hacer la persona (instalar un programa, un permiso, iniciar
 * sesión, una clave, un dato del negocio). Solo en ese caso llega a la persona, con el pedido ya claro.
 */
export function triagePrompt({ run, lead, role, task, taskText, blocker, cwd }) {
  const tasks = Object.entries(run.tasks ?? {});
  return [
    `# Sesión ${run.id} — ${role.id} se trabó${task ? ` en ${task.id}` : ""}`,
    "",
    ...toolHint(lead),
    `Coordinás el equipo. ${role.id} no puede avanzar y, antes de molestar a la persona, decidís vos cómo sigue. ` +
      "El equipo es autónomo: a la persona solo le llega lo que **ningún agente puede hacer desde esta PC**.",
    "",
    ...(task
      ? ["## La tarea", "", "```", String(taskText ?? task.title ?? "").trim(), "```", ""]
      : []),
    ...specBlock(run.spec, lead, run),
    ...workdir(cwd, "solo lectura"),
    "",
    `## Lo que dice ${role.id}`,
    "",
    clip(String(blocker ?? ""), 6000),
    "",
    ...(tasks.length
      ? [
          "## Las tareas de esta sesión",
          "",
          ...tasks.slice(0, 40).map(([id, t]) => `- ${id} — ${String(t.title ?? "").slice(0, 140)} (${TASK_STATE[t.status] ?? t.status}${t.role ? `, ${t.role}` : ""})`),
          "",
        ]
      : []),
    "## Qué tenés que decidir",
    "",
    "Elegí una sola y escribila en una línea `DECISION: …`:",
    "",
    `- \`DECISION: esperar <TASK-…>\` — lo que le falta lo hace otra tarea de esta sesión que no terminó${task ? "" : " (solo si es una tarea)"}. ` +
      "Se pausa la suya y se retoma con ese trabajo ya junto.",
    `- \`DECISION: seguir\` — es algo que el equipo resuelve: una decisión técnica (la tomás vos), un dato que está en la especificación o en el proyecto, ` +
      `o hacer ahora lo que se puede y dejar lo demás anotado como pendiente. Debajo escribí **qué tiene que hacer ${role.id}**, concreto.`,
    "- `DECISION: persona` — **solo** si nadie del equipo lo puede hacer: instalar un programa o un servicio que no está (por ejemplo Docker), un permiso sobre una carpeta, " +
      "iniciar sesión en una cuenta, una clave o credencial, o un dato o decisión del negocio que no está escrito en ningún lado. Debajo escribí, para la persona y en " +
      "palabras simples, **qué tiene que hacer** (con el programa, la carpeta o el dato exactos).",
    "",
    "No modifiques archivos ni tareas: solo decidí. Terminá con `RESULTADO: ok`.",
  ].join("\n");
}

/**
 * La entrega se trabó: el revisor (ej. del pull request) siguió pidiendo cambios aunque se corrigió varias veces. El
 * líder decide si lo pendiente es imprescindible o se entrega así (lo pendiente queda como mejora).
 */
export function deliveryArbitrationPrompt({ run, arbiter, reviewer, fixer, history, cwd, where = "la entrega" }) {
  return [
    `# Sesión ${run.id} — decisión sobre ${where}`,
    "",
    ...toolHint(arbiter),
    `${reviewer} le pidió cambios a ${fixer} ${history.length} vez/veces en ${where} y no se termina. Necesito tu decisión.`,
    "",
    ...specBlock(run.spec, arbiter, run),
    ...workdir(cwd, "solo lectura"),
    "",
    "## Lo que pidió en cada vuelta",
    "",
    ...history.flatMap((h) => [`### Vuelta ${h.round}: ${h.from} pidió`, "", said(h.request), ""]),
    "## Qué tenés que decidir",
    "",
    "- Revisá en la carpeta si lo que se pide ya está hecho (a veces el revisor repite un pedido ya resuelto).",
    "- Si lo pendiente es imprescindible (un bug, un problema de seguridad o un criterio de aceptación sin cumplir), " +
      "listalo concreto y terminá con `RESULTADO: changes_requested`.",
    "- Si se puede entregar así (lo que falta es una mejora o ya está resuelto), explicá por qué en pocas líneas y terminá " +
      "con `RESULTADO: ok`: lo pendiente queda anotado como mejora.",
    "- No modifiques archivos ni tareas: solo decidí.",
  ].join("\n");
}

/** De la salida de los tests, lo que sirve para corregir: líneas con fallas/errores y el final. */
export function testExcerpt(output, maxChars = 10000) {
  const lines = String(output ?? "").split(/\r?\n/);
  const signal = /(FAIL|ERROR|FAILED|Tests run:|Failures?:|AssertionError|Exception|expected|but was|BUILD FAILURE|\[ERROR\]|✖|not ok)/i;
  const picked = new Set();
  lines.forEach((l, i) => {
    if (signal.test(l)) for (let j = Math.max(0, i - 1); j <= Math.min(lines.length - 1, i + 2); j++) picked.add(j);
  });
  for (let i = Math.max(0, lines.length - 40); i < lines.length; i++) picked.add(i);
  const out = [];
  let last = -2;
  for (const i of [...picked].sort((a, b) => a - b)) {
    if (i !== last + 1 && out.length) out.push("…");
    out.push(lines[i]);
    last = i;
  }
  const text = out.join("\n");
  return text.length <= maxChars ? text : `…\n${text.slice(-maxChars)}`;
}

/**
 * **Lo que dijo un agente y otro necesita para trabajar** (un pedido de cambios, una respuesta): entero, y si es
 * larguísimo se conservan el principio y el final (el pedido concreto suele ir al final, después del relato), con
 * el corte a la vista. Nunca «las primeras N letras» ni «las últimas líneas»: en Aurora al product owner le llegaban
 * las últimas 8 líneas de cada devolución (2 de 6 puntos, o ninguno) y el mismo pedido volvía una y otra vez.
 */
/**
 * **En qué se le fue el tiempo a un paso**, para decírselo al agente cuando llega al tope y sigue. Sale de la actividad
 * del paso (lo mismo que se ve en la sesión en vivo), así que sirve para cualquier herramienta y cualquier oficio: cada
 * cosa dura hasta la siguiente, y lo mismo repetido se suma. Devuelve solo lo que pesa (dos minutos o más y al menos
 * el 15 % del paso), o nada si el tiempo estuvo repartido.
 * En Aurora el diseñador llegó dos veces al tope de 30 minutos: sus instrucciones pedían capturas guardadas y armó un
 * programa con un navegador para sacar 21, que rehízo entero cuatro veces; más de la mitad de cada paso fue esperar eso,
 * y nadie se lo dijo.
 * @param {{ at: number, kind?: string, text: string }[]} activity
 * @param {number} end cuándo se cortó el paso (ms)
 * @returns {string[]} líneas de una lista, de lo que más tiempo llevó a lo que menos
 */
export function timeSpent(activity, end) {
  const list = (activity ?? []).filter((a) => a && Number.isFinite(a.at));
  if (list.length < 2) return [];
  const total = end - list[0].at;
  if (!(total > 0)) return [];
  // Lo mismo con otros números es lo mismo (la tanda 3 y la 4); otro archivo ya es otra cosa
  const key = (a) =>
    String(a.text ?? "")
      .replace(/\d+/g, "#")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
  const groups = new Map();
  list.forEach((a, i) => {
    // Lo que el agente dice (texto) es pensar o escribir: no es una espera
    if (a.kind === "text") return;
    const ms = (list[i + 1]?.at ?? end) - a.at;
    const k = key(a);
    if (!k) return;
    const g = groups.get(k) ?? { ms: 0, times: 0, text: String(a.text ?? "").replace(/\s+/g, " ").trim() };
    g.ms += ms;
    g.times += 1;
    groups.set(k, g);
  });
  return [...groups.values()]
    .filter((g) => g.ms >= 2 * 60_000 && g.ms >= total * 0.15)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 4)
    .map((g) => `- ${Math.round(g.ms / 60_000)} min${g.times > 1 ? ` (${g.times} veces)` : ""}: \`${g.text.slice(0, 160).replace(/`/g, "'")}\``);
}

/** Lo que se le dice al agente que llegó al tope del paso mientras trabajaba, con en qué se le fue el tiempo. */
export function timeCapNudge(minutes, activity = [], end = Date.now()) {
  const spent = timeSpent(activity, end);
  return (
    "## Seguí donde quedaste\n\n" +
    `El paso se cortó porque llegó a su tope de ${minutes} minutos mientras trabajabas. No se perdió nada: lo que ya ` +
    "escribiste está en la carpeta. No vuelvas a leer lo que ya leíste ni a escribir lo que ya quedó bien: mirá qué " +
    "falta, terminalo y cerrá el paso con el resultado que corresponda." +
    (spent.length
      ? "\n\n**En esto se te fue la mayor parte del tiempo** (cada cosa, hasta que empezaste la siguiente):\n\n" +
        spent.join("\n") +
        "\n\nAntes de seguir, fijate si eso es el trabajo de la tarea o algo alrededor (evidencia, una comprobación, esperar a " +
        "que termine un programa). Si es algo alrededor, **no lo repitas igual**: buscá la forma corta (lo que ya te da tu " +
        "herramienta, una muestra en vez de todo, solo lo que cambió), hacelo una sola vez al final, y si aun así no entra, " +
        "entregá el trabajo y dejá anotado qué quedó sin esa evidencia. No rehagas una tanda entera por un cambio chico ni te " +
        "quedes esperando en un bucle."
      : "")
  );
}

export const SAID_MAX = 12000;
export function said(text, max = SAID_MAX) {
  const s = String(text ?? "").trim();
  if (s.length <= max) return s;
  const head = Math.floor(max / 4);
  const tail = max - head;
  return `${s.slice(0, head)}\n\n… (se saltean ${s.length - max} caracteres del medio) …\n\n${s.slice(-tail)}`;
}

function clip(text, max) {
  return text.length <= max ? text : `${text.slice(0, max)}\n… (diff recortado: ${text.length - max} caracteres más)`;
}

/**
 * Tests que fallaron, según la salida de la verificación (Maven/Surefire, Gradle, JUnit, Jest, pytest…).
 * @param {string} output
 * @returns {string[]}
 */
export function failingTests(output) {
  const found = new Set();
  for (const raw of String(output ?? "").split(/\r?\n/)) {
    const l = raw.replace(/\x1b\[[0-9;]*m/g, "");
    // Surefire: "com.x.FooTest.metodo(…)[2] -- Time elapsed: 0.03 s <<< FAILURE!"
    let m = l.match(/([\w$.]+\.[\w$]+)(?:\([^)]*\))?(?:\[\d+\])?\s+--\s+Time elapsed.*<<<\s*(FAILURE|ERROR)!/);
    // Resumen de Maven: "[ERROR]   FooTest.metodo:101 mensaje"
    if (!m) m = l.match(/^\[ERROR\]\s{2,}([\w$]+\.[\w$]+(?:\[[^\]]*\])?):\d+/);
    // Gradle: "FooTest > metodo() FAILED"
    if (!m) m = l.match(/^\s*([\w$.]+ > .+?) FAILED\s*$/);
    // pytest: "FAILED tests/test_x.py::test_y"
    if (!m) m = l.match(/^FAILED\s+(\S+::\S+)/);
    if (m) found.add(m[1].replace(/^(?:[a-z_][\w]*\.)+(?=[A-Z])/, ""));
  }
  return [...found];
}

/** Resumen corto de una verificación que falló: qué tests y las líneas que importan (para el estado y el panel). */
export function verifySummary(output) {
  const tests = failingTests(output);
  const excerpt = testExcerpt(output, 1500);
  return tests.length ? `Fallan: ${tests.join(", ")}\n${excerpt}` : excerpt;
}

/** La verificación final falló sobre todo lo integrado: un dev la corrige ahí mismo. */
export function finalFixPrompt({ run, role, cwd, command, output, attempt, feedback, outcomes, askable }) {
  const tests = failingTests(output);
  return [
    `# Sesión ${run.id} — verificación final — corrección (intento ${attempt})`,
    "",
    ...toolHint(role),
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...workdir(cwd, "la rama con todo el trabajo del equipo integrado"),
    "",
    `Todas las tareas están hechas e integradas, pero la verificación del proyecto (\`${command}\`) **falla** sobre el resultado final.`,
    ...(tests.length ? ["", `Tests que fallan: ${tests.map((t) => `\`${t}\``).join(", ")}.`] : []),
    "",
    "```",
    testExcerpt(output),
    "```",
    "",
    "Encontrá la causa y corregila **sin romper lo que hizo el resto del equipo**. Si un test falla por algo del entorno o del " +
      "tiempo (por ejemplo, compara dos instantes que pueden ser iguales, depende del orden o de datos que se repiten), hacelo " +
      "determinístico: no lo borres ni lo desactives. Corré la verificación hasta que pase y contá qué cambiaste.",
    "No guardes versiones, no hagas commits ni uses git para agregar o sacar archivos (git add, git rm): creá, cambiá o borrá los archivos y el orquestador guarda todo, también lo borrado, al terminar el paso.",
    "",
    ...feedbackBlock(feedback),
    closing(outcomes, askable),
  ].join("\n");
}

/**
 * Antes de entregar, opensoma trajo lo último de la rama principal (lo que entregaron otras sesiones u otras PCs
 * mientras esta trabajaba) y quedaron conflictos: que los resuelva un dev, así lo que se publica (el pull request)
 * no llega con conflictos.
 */
export function baseConflictPrompt({ run, role, cwd, base, files, attempt, feedback, outcomes, askable }) {
  return [
    `# Sesión ${run.id} — antes de entregar: juntar lo último de ${base}${attempt > 1 ? ` (intento ${attempt})` : ""}`,
    "",
    ...toolHint(role),
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...workdir(cwd, "la rama con todo el trabajo del equipo integrado"),
    "",
    `Mientras el equipo trabajaba, a \`${base}\` llegó trabajo de otras sesiones. Antes de publicar lo junté en la rama de la ` +
      "sesión y quedaron conflictos marcados (<<<<<<< ======= >>>>>>>) en:",
    ...files.map((f) => `- ${f}`),
    "",
    "Resolvelos combinando las dos versiones, **sin perder lo de ninguna**: lo que hizo este equipo y lo que ya estaba en " +
      `\`${base}\`. Si los dos crearon el mismo archivo (un índice, una tabla, un script común), dejá uno solo que sirva para ` +
      "los dos. Que no quede ningún marcador y que la verificación del proyecto pase.",
    "No uses git para terminar el merge (ni add, ni commit, ni merge --continue): opensoma lo cierra al guardar.",
    "",
    ...feedbackBlock(feedback),
    closing(outcomes, askable),
  ].join("\n");
}

/** Líneas `ENTREGABLE: <link o ruta>` de la respuesta de un rol de entrega. */
export function parseDeliverables(text) {
  return [...String(text ?? "").matchAll(/^\s*\**ENTREGABLE:?\**:?\s*(.+?)\s*$/gim)].map((m) => m[1].replace(/^`|`$/g, "").trim()).filter(Boolean);
}

/** Paso de entrega (stage: publish): todo está terminado, verificado y guardado; el rol lo publica o lo envía. */
export function publishPrompt({ run, role, cwd, feedback, outcomes, askable, tasks, verify, report, deliverables = [], task = null, approvedAfter = null }) {
  const data = [
    `- Carpeta de trabajo: \`${cwd}\``,
    ...(run.branch && run.branch !== run.baseBranch ? [`- Rama con todo el trabajo de la corrida: \`${run.branch}\` (creada desde \`${run.baseBranch}\`), con todo commiteado`] : []),
    ...(run.branch && run.branch === run.baseBranch ? [`- La corrida trabajó directo sobre \`${run.baseBranch}\` (sin rama propia)`] : []),
    ...(report ? [`- Informe de la entrega: \`${report}\``] : []),
    ...(verify ? [`- Verificación final (\`${verify.command}\`): ${verify.ok ? "pasa" : verify.ok === false ? "falla" : "sin correr"}`] : []),
    ...deliverables.map((d) => `- Ya entregado por ${d.role}: ${d.value}`),
  ];
  return [
    `# Sesión ${run.id} — entrega: ${role.id}`,
    "",
    ...toolHint(role),
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...specBlock(run.spec, role, run),
    "## Qué ya hizo el equipo",
    "",
    "Todo el trabajo está terminado, revisado y verificado:",
    "",
    ...tasks.map((t) => `- ${t.id} — ${t.title}${t.status !== "done" ? ` (${t.status})` : ""}`),
    "",
    "## Datos de la corrida",
    "",
    ...data,
    "",
    `Tu parte es la entrega: ${role.produces.length ? role.produces.join(", ") : role.id}. Seguí tus skills y tus reglas. El trabajo ya está ` +
      "guardado: **no modifiques archivos del proyecto**." +
      (task ? ` Tu tarea en el tablero es \`${task.id}\`: marcá sus criterios con task_edit a medida que los cumplas.` : " Este paso no tiene una tarea en el tablero: no la busques."),
    "",
    ...(task?.text ? ["## Tu tarea", "", "```", String(task.text).trim(), "```", ""] : []),
    ...(approvedAfter
      ? [
          `**La persona ya aprobó en la app lo que entregó ${approvedAfter}**: la sesión frenó y siguió recién con su aprobación. ` +
            "Esa es la autorización explícita para tu paso: hacelo sin volver a preguntarle.",
          "",
        ]
      : []),
    "Por cada cosa que entregues (un link, un archivo, un envío) escribí una línea `ENTREGABLE: <link o ruta>` en tu respuesta.",
    "",
    ...deliveryThreadsBlock(run),
    "Si revisás la entrega y señalás puntos que **no** la bloquean (mejoras, hallazgos menores), creá además una tarea por " +
      `cada uno en el tablero (\`task_create\`, etiquetas \`run:${run.id}\` y \`pendiente\`, sin \`role:\`): quedan anotados para ` +
      "otra sesión y no frenan esta.",
    "",
    ...feedbackBlock(feedback),
    closing(outcomes, askable),
  ].join("\n");
}

/**
 * Hilos de revisión al volver a entregar: si lo publicado tiene comentarios (un pull request), se contesta en cada uno qué
 * se cambió y quien revisa cierra los que comprueba arreglados. Antes quedaban abiertos aunque estuvieran corregidos y
 * aprobados (wa-banking-channel, PRs de H8 y H9).
 */
function deliveryThreadsBlock(run) {
  const fixes = (run.deliveryHistory ?? []).filter((h) => h.by);
  const pr = run.prReview?.prs?.length ? run.prReview : null;
  if (!fixes.length && !pr) return [];
  const lines = ["## Comentarios de revisión a responder y cerrar", ""];
  if (pr) {
    lines.push(
      `Esta sesión atendió la revisión de ${pr.prs.map((p) => `PR #${p.number} (${p.url})`).join(", ")}; cada hilo pendiente, con su ` +
        `id, está en \`${pr.file}\`.`,
      "",
    );
  }
  for (const h of fixes) {
    lines.push(`### ${h.from} pidió cambios (ronda ${h.round}) y ${h.by ?? "el equipo"} respondió`, "", "```", (h.reply ?? "").trim() || "(no dejó detalle)", "```", "");
  }
  lines.push(
    "- Si tu parte es **publicar** (abrir o actualizar el pull request): en cada hilo de la revisión respondé, en una línea, " +
      "qué se cambió y dónde (`gh api graphql` con `addPullRequestReviewThreadReply`, usando el id del hilo).",
    "- Si tu parte es **revisar**: comprobá cada punto en el código. Cerrá los hilos que quedaron arreglados " +
      "(`resolveReviewThread` con su id) y respondé en los que no, diciendo qué falta.",
    "",
  );
  return lines;
}

/** Un rol de la entrega (ej. la revisión del pull request) pidió cambios: quien corresponde los aplica sobre lo integrado. */
export function deliveryFixPrompt({ run, role, cwd, from, text, attempt, feedback, outcomes, askable, close = false }) {
  return [
    `# Sesión ${run.id} — ${close ? "cierre" : "entrega"} — cambios pedidos por ${from} (intento ${attempt})`,
    "",
    ...toolHint(role),
    "## Orden del equipo",
    "",
    run.order.trim(),
    "",
    ...workdir(cwd, "la rama con todo el trabajo del equipo integrado"),
    "",
    close
      ? `El trabajo ya estaba terminado e integrado, pero **${from}**, al hacer su parte del cierre, encontró algo que no cierra y pidió cambios:`
      : `El trabajo ya estaba terminado y entregado, pero **${from}** lo revisó y pidió cambios:`,
    "",
    "```",
    said(text),
    "```",
    "",
    "Aplicá los cambios que correspondan (los bloqueantes primero) sin romper lo que hizo el resto del equipo, y corré la " +
      "verificación del proyecto. Si algún pedido no corresponde (contradice la especificación o las reglas), explicá por qué " +
      "en tu respuesta en vez de aplicarlo. No guardes versiones, no hagas commits ni uses git para agregar o sacar archivos (git add, git rm): creá, cambiá o borrá los archivos y el orquestador guarda todo, también lo borrado, al terminar el paso.",
    "",
    ...feedbackBlock(feedback),
    closing(outcomes, askable),
  ].join("\n");
}
