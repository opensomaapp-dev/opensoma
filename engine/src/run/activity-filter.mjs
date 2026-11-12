import { basename, dirname } from "node:path";

/**
 * Lo que el agente hace para leer las instrucciones que le pasa opensoma (algunas herramientas reciben el pedido en
 * un archivo prompt.md y lo leen) es mecánica interna: no se le muestra a la persona ni en la actividad ni en la
 * respuesta ("Voy a leer el prompt del paso…", "read .opensoma/…/prompt.md").
 */

const NARRATION = /\b(prompt|instrucciones)\b[^\n]{0,60}\b(del paso|de opensoma|que me pas|al pie de la letra)|\bal pie de la letra\b|\b(read|leer|leo|leyendo)\b[^\n]{0,40}\bprompt\.md\b/i;

/**
 * @param {string} text  un evento de actividad
 * @param {string|null} [promptFile]  el archivo con las instrucciones de este paso
 */
export function isInternalActivity(text, promptFile = null) {
  const t = String(text ?? "");
  if (!t.trim()) return true;
  if (promptFile) {
    const norm = (s) => s.replace(/\\/g, "/").toLowerCase();
    const here = norm(t);
    if (here.includes(norm(promptFile)) || here.includes(norm(`${basename(dirname(promptFile))}/${basename(promptFile)}`))) return true;
  }
  if (/[\\/]\.pasos[\\/]/.test(t)) return true;
  return NARRATION.test(t);
}

/** Saca de la respuesta los renglones del principio que solo cuentan que va a leer las instrucciones. */
export function cleanAnswer(text) {
  const lines = String(text ?? "").split("\n");
  while (lines.length > 1 && (!lines[0].trim() || isInternalActivity(lines[0]))) lines.shift();
  return lines.join("\n").trim();
}
