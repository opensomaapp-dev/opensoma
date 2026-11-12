import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { checkFields, secretVarFor, toolNameFor } from "./schema.mjs";

export { secretVarFor, toolNameFor };

/**
 * Flujos de n8n (o cualquier webhook) que los agentes pueden llamar, en `<proyecto>/.opensoma/flujos.json`
 * (fuera de git, como el resto de .opensoma). La clave de cada flujo no va acá: se guarda cifrada en Claves con
 * el nombre que da `secretVarFor` y se lee al llamar.
 *
 * @typedef {import("./schema.mjs").Field} Field
 * @typedef {"ninguna"|"header"|"bearer"|"basic"} AuthType
 * @typedef {{
 *   id: string, nombre: string, descripcion: string, url: string,
 *   metodo: "POST"|"GET"|"PUT"|"PATCH"|"DELETE",
 *   auth: { tipo: AuthType, header?: string, usuario?: string },
 *   entrada: Field[], salida: Field[],
 *   esperaSeg?: number,
 * }} Flow
 */

export const FLOW_ID = /^[a-z][a-z0-9-]{1,40}$/;
export const METHODS = ["POST", "GET", "PUT", "PATCH", "DELETE"];
export const AUTH_TYPES = ["ninguna", "header", "bearer", "basic"];
/** Nombre del servidor MCP de los flujos en team.yaml y en la configuración de los agentes. */
export const FLOWS_MCP = "n8n";

export function flowsFile(projectRoot) {
  return join(projectRoot, ".opensoma", "flujos.json");
}

/** @returns {Flow[]} */
export function loadFlows(projectRoot) {
  const f = flowsFile(projectRoot);
  if (!existsSync(f)) return [];
  try {
    const data = JSON.parse(readFileSync(f, "utf8"));
    return Array.isArray(data?.flujos) ? data.flujos.map(normalize) : [];
  } catch {
    return [];
  }
}

/** Valida y guarda todos los flujos (reemplaza el archivo de una vez). */
export function saveFlows(projectRoot, flows) {
  const list = (flows ?? []).map(normalize);
  const problems = checkFlows(list);
  if (problems.length) {
    const err = new Error(problems[0]);
    err.problems = problems;
    throw err;
  }
  const f = flowsFile(projectRoot);
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(`${f}.tmp`, `${JSON.stringify({ version: 1, flujos: list }, null, 2)}\n`);
  renameSync(`${f}.tmp`, f);
  return list;
}

/** Un flujo con valores por defecto y sin campos de más (para guardar o probar uno sin guardar). @returns {Flow} */
export function normalizeFlow(x) {
  return normalize(x);
}

/** @returns {Flow} */
function normalize(x) {
  const auth = x?.auth && typeof x.auth === "object" ? x.auth : {};
  const tipo = AUTH_TYPES.includes(auth.tipo) ? auth.tipo : "ninguna";
  return {
    id: String(x?.id ?? "").trim(),
    nombre: String(x?.nombre ?? "").trim(),
    descripcion: String(x?.descripcion ?? "").trim(),
    url: String(x?.url ?? "").trim(),
    metodo: METHODS.includes(String(x?.metodo).toUpperCase()) ? String(x.metodo).toUpperCase() : "POST",
    auth: {
      tipo,
      ...(tipo === "header" ? { header: String(auth.header ?? "X-API-Key").trim() } : {}),
      ...(tipo === "basic" ? { usuario: String(auth.usuario ?? "").trim() } : {}),
    },
    entrada: Array.isArray(x?.entrada) ? x.entrada : [],
    salida: Array.isArray(x?.salida) ? x.salida : [],
    esperaSeg: Number.isFinite(Number(x?.esperaSeg)) && Number(x.esperaSeg) > 0 ? Math.min(Number(x.esperaSeg), 600) : 120,
  };
}

/** Problemas de la lista de flujos, en castellano (el primero se muestra al guardar). */
export function checkFlows(flows) {
  const problems = [];
  const ids = new Set();
  for (const f of flows) {
    const at = f.nombre || f.id || "Un flujo";
    if (!FLOW_ID.test(f.id)) problems.push(`${at}: el identificador tiene que ser minúsculas, números y guiones (ej. alta-cliente)`);
    if (ids.has(f.id)) problems.push(`${at}: hay dos flujos con el identificador ${f.id}`);
    ids.add(f.id);
    if (!f.nombre) problems.push(`${at}: falta el nombre`);
    if (f.descripcion.length < 10) problems.push(`${at}: contá para qué sirve (el agente lo lee para saber cuándo usarlo)`);
    try {
      const u = new URL(f.url);
      if (!/^https?:$/.test(u.protocol)) throw new Error();
    } catch {
      problems.push(`${at}: la dirección del webhook tiene que empezar con https:// (o http://)`);
    }
    if (f.auth.tipo === "header" && !/^[A-Za-z0-9-]{1,64}$/.test(f.auth.header ?? "")) problems.push(`${at}: el nombre del encabezado no es válido (ej. X-API-Key)`);
    if (f.auth.tipo === "basic" && !f.auth.usuario) problems.push(`${at}: falta el usuario`);
    problems.push(...checkFields(f.entrada, `${at} · envío · `), ...checkFields(f.salida, `${at} · respuesta · `));
  }
  return problems;
}

/** ¿Es la dirección de prueba de n8n? (solo funciona mientras el flujo está abierto en el editor) */
export function isN8nTestUrl(url) {
  return /\/webhook-test\//.test(String(url));
}
