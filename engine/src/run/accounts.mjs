import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { authFailures, clearAuthFailure, clearExhausted, exhaustedTools, limitsDir } from "./limits.mjs";
import { forgetUsage } from "./usage.mjs";

/**
 * Con qué cuenta se vio por última vez cada herramienta (~/.opensoma/cuentas.json). Lo que opensoma anota de una
 * herramienta (sesión vencida, sin uso hasta tal hora, créditos gastados en el mes) es de la cuenta con la que pasó:
 * si la persona cambia de cuenta (ej. una de Kiro nueva con créditos), eso no vale para la nueva. Sin esto, Kiro con
 * una cuenta recién iniciada seguía "sin sesión" y "sin uso" por lo que le pasó a la anterior.
 */
const FILE = () => join(limitsDir(), "cuentas.json");

function read() {
  try {
    return JSON.parse(readFileSync(FILE(), "utf8")) ?? {};
  } catch {
    return {};
  }
}

/**
 * Anota la cuenta con la que está una herramienta. Si es otra que la última vista (o la primera vez que se ve),
 * se borra lo anotado de la anterior: sesión vencida, límites (de la herramienta y de sus modelos) y uso del mes.
 * @param {string} tool
 * @param {string|null|undefined} account  null si no se sabe (no cambia nada)
 * @returns {boolean} si cambió de cuenta
 */
export function noteAccount(tool, account) {
  if (!account) return false;
  const doc = read();
  if (doc[tool] === account) return false;
  // La primera vez no se sabe de qué cuenta era lo anotado: se borra (a lo sumo, un paso vuelve a detectar el límite)
  if (tool in authFailures()) clearAuthFailure(tool);
  for (const key of Object.keys(exhaustedTools())) if (key === tool || key.startsWith(`${tool}@`)) clearExhausted(key);
  forgetUsage(tool);
  doc[tool] = account;
  try {
    mkdirSync(dirname(FILE()), { recursive: true });
    writeFileSync(FILE(), `${JSON.stringify(doc, null, 2)}\n`);
  } catch {
    /* se vuelve a comparar la próxima vez */
  }
  return true;
}
