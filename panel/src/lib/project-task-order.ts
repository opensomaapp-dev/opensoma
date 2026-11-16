import type { SharedTask } from "@/lib/fs/shared-board-fs";
import { tr } from "@/i18n/text";

/**
 * La orden de una sesión que se lanza desde una tarea del tablero del proyecto (un frente), cuando la persona no
 * escribe nada: la tarea misma, con lo que tiene que entregar, en qué trabajos ya terminados se apoya y sus contratos
 * (los que escribe y los que tiene que respetar). La usan «Nueva sesión» y el cubo del frente en el edificio de la
 * Oficina.
 */
export function projectTaskOrder(task: SharedTask, tasks: SharedTask[]): string {
  const deps = (task.dependsOn ?? []).map((d) => tasks.find((t) => t.id === d)).filter((t) => t !== undefined);
  return (
    tr("Tarea {id} del proyecto: {title}", { id: task.id, title: task.title }) +
    (task.description ? "\n\n" + task.description : "") +
    (task.deliverables ? "\n\n" + tr("Qué hay que entregar: {text}", { text: task.deliverables }) : "") +
    (deps.length ? "\n\n" + tr("Se apoya en estos trabajos ya terminados del proyecto:") + deps.map((d) => `\n- ${d.id} ${d.title}${d.deliverables ? ` — ${d.deliverables}` : ""}${d.note ? ` (${d.note})` : ""}`).join("") : "") +
    // Los contratos: los que este frente escribe (otros van a trabajar contra ellos) y los que tiene que respetar
    (task.contracts?.length ? "\n\n" + tr("Contratos que este trabajo tiene que dejar escritos (otros frentes van a trabajar contra ellos): {list}", { list: task.contracts.join(", ") }) : "") +
    (task.expects?.length ? "\n\n" + tr("Contratos que tiene que respetar tal como están, sin cambiarlos (si alguno no alcanza, avisá en vez de modificarlo): {list}", { list: task.expects.map((c) => `${c.file} (${c.from})`).join(", ") }) : "")
  );
}
