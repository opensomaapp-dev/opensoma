import { createInterface } from "node:readline";
import { createTask, editTask, formatTask, getTask, listTasks, statusLabels } from "./store.mjs";
import { formatSpec, listSpecs, readSpec, writeSpec } from "../specs/store.mjs";
import { buildMap, fileSymbols, overview, search, usages } from "../map/index.mjs";
import { MEMORY_KINDS, formatMemory, listMemory, remember } from "../memory/store.mjs";

/**
 * Servidor MCP de opensoma (transporte stdio: un mensaje JSON-RPC por línea). Le da a los agentes de cualquier
 * herramienta (Claude Code, Codex, Cursor, Kiro, OpenCode) el tablero del proyecto. Sin dependencias.
 *
 *   opensoma mcp [--root <carpeta del proyecto>]
 */

const PROTOCOL = "2025-06-18";

const TOOLS = [
  {
    name: "task_create",
    description:
      "Crea una tarea en el tablero del equipo. Devuelve su id (TASK-N). Usá las etiquetas que te indique el paso (ej. run:<id> y role:<rol>).",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Título corto de la tarea" },
        description: { type: "string", description: "Qué hay que hacer y para qué" },
        labels: { type: "array", items: { type: "string" }, description: "Etiquetas (ej. run:20261006-ab12, role:abogado)" },
        acceptance: { type: "array", items: { type: "string" }, description: "Criterios de aceptación verificables" },
        depends_on: { type: "array", items: { type: "string" }, description: "Ids de las tareas de las que depende" },
      },
      required: ["title"],
    },
  },
  {
    name: "task_list",
    description: "Lista tareas del tablero (id, estado, título, etiquetas). Opcional: filtrar por etiqueta o estado (todo, doing, done).",
    inputSchema: {
      type: "object",
      properties: { label: { type: "string" }, status: { type: "string" } },
    },
  },
  {
    name: "task_view",
    description: "Muestra una tarea completa: descripción, criterios de aceptación (numerados), dependencias y notas.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "TASK-N" } }, required: ["id"] },
  },
  {
    name: "task_edit",
    description:
      "Edita una tarea: marcar criterios cumplidos (check: [1, 2]), dejar una nota (note), agregar criterios o etiquetas, " +
      "cambiar título, descripción o dependencias. El estado no se cambia acá: lo mueve el orquestador.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        check: { type: "array", items: { type: "integer" }, description: "Números de criterios cumplidos (1, 2…)" },
        uncheck: { type: "array", items: { type: "integer" } },
        note: { type: "string", description: "Nota: qué hiciste, cómo se verifica, o BLOQUEADO: motivo" },
        add_acceptance: { type: "array", items: { type: "string" } },
        add_labels: { type: "array", items: { type: "string" } },
        remove_labels: { type: "array", items: { type: "string" } },
        title: { type: "string" },
        description: { type: "string" },
        depends_on: { type: "array", items: { type: "string" } },
      },
      required: ["id"],
    },
  },
  {
    name: "spec_list",
    description: "Lista las especificaciones del proyecto (id área/nombre, título, estado). Opcional: de un área.",
    inputSchema: { type: "object", properties: { area: { type: "string" } } },
  },
  {
    name: "spec_read",
    description: "Muestra una especificación completa (id área/nombre).",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "área/nombre, ej. usuarios/alta" } }, required: ["id"] },
  },
  {
    name: "spec_write",
    description:
      "Escribe (crea o reemplaza) una especificación en specs/<área>/<nombre>.md con el contenido completo en Markdown, " +
      "en el formato que indiquen tus skills. Queda en borrador hasta que una persona la apruebe.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "área/nombre en minúsculas con guiones (ej. usuarios/alta)" },
        title: { type: "string" },
        content: { type: "string", description: "Contenido completo en Markdown (sin encabezado YAML)" },
        source: { type: "string", description: "De dónde sale (link de Notion, archivo…)" },
      },
      required: ["id", "content"],
    },
  },
  // Mapa del proyecto (src/map): para ubicarse sin listar carpetas ni abrir archivos enteros
  {
    name: "mapa",
    description:
      "Vista general del proyecto (o de una carpeta): carpetas con cuántos archivos y de qué tipo, archivos clave y los de código con más " +
      "definiciones. Usalo antes de explorar: ahorra listar carpetas y abrir archivos.",
    inputSchema: { type: "object", properties: { carpeta: { type: "string", description: "Opcional: ruta de una carpeta para ver más detalle" } } },
  },
  {
    name: "buscar",
    description:
      "Busca en el proyecto: primero nombres definidos (funciones, clases, títulos), después rutas y después el texto. Devuelve " +
      "archivo:línea con la línea encontrada, no archivos enteros.",
    inputSchema: {
      type: "object",
      properties: { texto: { type: "string" }, carpeta: { type: "string", description: "Opcional: buscar solo ahí" } },
      required: ["texto"],
    },
  },
  {
    name: "simbolos",
    description:
      "Índice de un archivo: lo que define (funciones, clases, métodos; o los títulos de un documento) con su número de línea y el total " +
      "de líneas. Sirve para leer solo la parte que necesitás.",
    inputSchema: { type: "object", properties: { archivo: { type: "string", description: "Ruta (o el final de la ruta)" } }, required: ["archivo"] },
  },
  // Memoria del proyecto (src/memory): lo aprendido, para que otro rol o sesión no lo vuelva a descubrir
  {
    name: "recordar",
    description:
      "Anota en la memoria del proyecto algo que le sirve al resto del equipo o a sesiones futuras: un dato del entorno, una decisión " +
      "tomada, una trampa (algo que falla y cómo evitarlo) o un comando que funciona. Una oración concreta. No anotes lo que ya dicen la " +
      "tarea o la especificación.",
    inputSchema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Ej.: «El backend se compila con ./mvnw -q verify; mvn global no está instalado»" },
        tipo: { type: "string", enum: MEMORY_KINDS },
        rol: { type: "string", description: "Tu rol" },
      },
      required: ["texto"],
    },
  },
  {
    name: "memoria",
    description: "Lo que el equipo anotó en la memoria del proyecto (lo más reciente primero). Opcional: buscar un tema.",
    inputSchema: { type: "object", properties: { buscar: { type: "string" } } },
  },
  {
    name: "donde_se_usa",
    description: "Dónde está definido un nombre (función, clase, constante…) y las líneas que lo usan en el proyecto.",
    inputSchema: { type: "object", properties: { nombre: { type: "string" } }, required: ["nombre"] },
  },
];

/** Ejecuta una herramienta. Devuelve texto para el agente. */
export function callTool(root, name, args = {}) {
  switch (name) {
    case "task_create": {
      const t = createTask(root, {
        title: args.title,
        description: args.description ?? "",
        labels: args.labels ?? [],
        acceptance: args.acceptance ?? [],
        dependsOn: args.depends_on ?? [],
      });
      return `Creada ${t.id} — ${t.title}`;
    }
    case "task_list": {
      const labels = statusLabels(root);
      const list = listTasks(root, { label: args.label ?? null, status: args.status ?? null });
      if (!list.length) return "No hay tareas" + (args.label ? ` con la etiqueta ${args.label}` : "") + ".";
      return list
        .map((t) => `${t.id} [${labels[t.status] ?? t.status}] ${t.title}${t.labels.length ? `  (${t.labels.join(", ")})` : ""}`)
        .join("\n");
    }
    case "task_view":
      return formatTask(root, getTask(root, String(args.id)));
    case "task_edit": {
      if (args.status !== undefined) throw new Error("El estado de las tareas lo mueve el orquestador: dejá una nota o marcá los criterios.");
      const t = editTask(root, String(args.id), {
        check: args.check,
        uncheck: args.uncheck,
        note: args.note,
        addAcceptance: args.add_acceptance,
        addLabels: args.add_labels,
        removeLabels: args.remove_labels,
        title: args.title,
        description: args.description,
        dependsOn: args.depends_on,
      });
      return `Actualizada ${t.id}\n\n${formatTask(root, t)}`;
    }
    case "spec_list": {
      const list = listSpecs(root, { area: args.area ?? null });
      if (!list.length) return "Todavía no hay especificaciones" + (args.area ? ` en el área ${args.area}` : "") + " (specs/ vacío).";
      return list.map((s) => `${s.id} [${s.status}] ${s.title}`).join("\n");
    }
    case "spec_read":
      return formatSpec(readSpec(root, String(args.id)));
    case "spec_write": {
      if (args.status !== undefined) throw new Error("El estado de una especificación lo cambia una persona (aprobación).");
      const s = writeSpec(root, { id: args.id, title: args.title, content: args.content, source: args.source });
      return `Guardada ${s.id} (${s.status}) en specs/${s.area}/${s.name}.md`;
    }
    // El mapa se actualiza en cada consulta (solo relee lo que cambió): así ve lo que acaba de escribir el equipo
    case "mapa":
      return overview(buildMap(root), args.carpeta ?? "");
    case "buscar":
      return search(root, buildMap(root), args.texto, { carpeta: args.carpeta ?? "" });
    case "simbolos":
      return fileSymbols(buildMap(root), args.archivo);
    case "donde_se_usa":
      return usages(root, buildMap(root), args.nombre);
    case "recordar": {
      const n = remember(root, { texto: args.texto, tipo: args.tipo, rol: args.rol ?? null });
      return n.veces > 1 ? `Ya estaba anotado (${n.veces} veces): se mantiene.` : "Anotado en la memoria del proyecto.";
    }
    case "memoria": {
      const lines = formatMemory(listMemory(root, { buscar: args.buscar ?? "" }), 8000);
      return lines.length ? lines.join("\n") : args.buscar ? `Nada anotado sobre «${args.buscar}».` : "La memoria del proyecto está vacía.";
    }
    default:
      throw new Error(`Herramienta desconocida: ${name}`);
  }
}

/** Respuesta a un mensaje JSON-RPC (o null si es una notificación). */
export function handleMessage(root, msg) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
  if (msg.id === undefined || msg.id === null) return null; // notificación (ej. notifications/initialized)
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: msg.params?.protocolVersion ?? PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "opensoma", version: "1" },
        instructions:
          "Tablero y especificaciones del equipo de opensoma. Leé tu tarea con task_view, marcá los criterios cumplidos y dejá notas con task_edit; " +
          "las especificaciones se leen con spec_list y spec_read (y se escriben con spec_write). " +
          "Para ubicarte en el proyecto usá mapa, buscar, simbolos y donde_se_usa antes de listar carpetas o abrir archivos enteros. " +
          "Lo que aprendas y le sirva al resto (cómo se compila, una trampa, una decisión) anotalo con recordar; lo anotado se lee con memoria. " +
          "No cambies estados: los mueve el orquestador.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call":
      try {
        const text = callTool(root, msg.params?.name, msg.params?.arguments ?? {});
        return reply({ content: [{ type: "text", text }] });
      } catch (err) {
        return reply({ content: [{ type: "text", text: err.message }], isError: true });
      }
    default:
      return fail(-32601, `Método no soportado: ${msg.method}`);
  }
}

/** Corre el servidor por stdio hasta que se cierre la entrada. */
export function serveStdio(root) {
  const rl = createInterface({ input: process.stdin, terminal: false });
  rl.on("line", (line) => {
    const raw = line.trim();
    if (!raw) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } })}\n`);
      return;
    }
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      const out = handleMessage(root, m);
      if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
    }
  });
  rl.on("close", () => process.exit(0));
}
