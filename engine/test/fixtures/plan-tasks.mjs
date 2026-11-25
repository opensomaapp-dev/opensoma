// Para los pasos falsos de planificación de las pruebas: como uno de verdad, quien reparte también les deja su tarea a
// los agentes de Cierre y Entrega (los lee de su propio paso: «`role:<id>` · Cierre…»). Sin esto, esos agentes no
// tienen tareas y se las piden a quien reparte (un turno más de planificación).
import { createBoard } from "../../src/run/board.mjs";

/** Crea una tarea por cada agente de Cierre o Entrega que nombra el paso de planificación (si no tiene ya). */
export function planCloseTasks(root, runId, prompt) {
  const board = createBoard(root);
  const have = new Set(board.listRunTasks(runId).flatMap((t) => t.labels ?? []));
  for (const [, role] of String(prompt).matchAll(/^- `role:([\w-]+)` · (?:Cierre|Entrega)/gm)) {
    if (have.has(`role:${role}`)) continue;
    board.createTask({ title: `Paso de ${role}`, description: `Lo de ${role} al final`, labels: [`run:${runId}`, `role:${role}`] });
  }
}
