import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTask, editTask, ensureBoard, formatTask, getTask, listTasks } from "../board/store.mjs";

/**
 * Tablero visto por el orquestador: el tablero nativo de opensoma (src/board), siempre el del proyecto principal.
 * Los agentes, en cambio, lo usan con las herramientas del servidor MCP de opensoma (ver boardServer).
 */

export function runLabel(runId) {
  return `run:${runId}`;
}

/** Ruta del ejecutable de opensoma (para lanzar el servidor MCP del tablero). Se calcula al usarla. */
const bin = () => join(dirname(fileURLToPath(import.meta.url)), "..", "..", "bin", "opensoma.mjs");

/**
 * Servidor MCP del tablero para una herramienta: apunta SIEMPRE al tablero del proyecto principal (no a una copia).
 * Sin `root` usa la carpeta donde la herramienta lo arranca (la del proyecto).
 * @param {string|null} [root]
 * @param {string} [type]  "stdio" si la herramienta lo pide
 */
export function boardServer(root = null, type) {
  return {
    ...(type ? { type } : {}),
    command: process.execPath,
    args: [bin(), "mcp", ...(root ? ["--root", root] : [])],
    // Dentro de opensoma Studio el ejecutable es el de Electron: así corre como Node y no abre otra ventana.
    ...(process.versions.electron ? { env: { ELECTRON_RUN_AS_NODE: "1" } } : {}),
  };
}

/**
 * `command: opensoma` en team.yaml (ej. los flujos de n8n: `args: [flujos-mcp]`): un servidor que trae opensoma.
 * Se reemplaza por el ejecutable real y la carpeta del proyecto, así funciona igual en las copias de trabajo.
 * @template {{ command: string|null, args: string[], env: Record<string, string> }} T
 * @param {T} m
 * @param {string} root
 * @returns {T}
 */
export function expandOpensomaServer(m, root) {
  if (m.command !== "opensoma") return m;
  const s = boardServer();
  return { ...m, command: s.command, args: [bin(), ...m.args, "--root", root], env: { ...(s.env ?? {}), ...m.env } };
}

/** Nombre del servidor MCP del tablero en la configuración de cada herramienta. */
export const BOARD_MCP = "opensoma";

export function createBoard(projectRoot) {
  ensureBoard(projectRoot);
  return {
    /** Tareas de una corrida (etiqueta run:<id>), con isReady según dependencias. */
    listRunTasks(runId) {
      return listTasks(projectRoot, { label: runLabel(runId) }).map((t) => ({ ...t, isReady: t.ready }));
    },
    /** Texto completo de la tarea (descripción, criterios, notas). */
    viewTask(id) {
      return formatTask(projectRoot, getTask(projectRoot, id));
    },
    createTask({ title, description = "", labels = [], acceptance = [], dependsOn = [] }) {
      return createTask(projectRoot, { title, description, labels, acceptance, dependsOn }).id;
    },
    setStatus(id, status) {
      editTask(projectRoot, id, { status });
    },
    appendNotes(id, text) {
      editTask(projectRoot, id, { note: text });
    },
    addLabel(id, label) {
      editTask(projectRoot, id, { addLabels: [label] });
    },
    removeLabel(id, label) {
      editTask(projectRoot, id, { removeLabels: [label] });
    },
  };
}
