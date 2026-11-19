/**
 * Las herramientas de esta PC que están **sin cupo** ahora (su plan se agotó) y hasta cuándo, para contárselo a las
 * otras PCs y al celular con el estado de la PC (`salud` del resumen, `mobile.cjs`). Así, cuando un frente se frena
 * por falta de cupo, desde cualquier lado se ve a qué oficina conviene pasárselo en vez de esperar.
 *
 * Lee el mismo archivo que escribe el motor (`engine/src/run/limits.mjs`: `~/.opensoma/limits.json`). Es un archivo
 * chico y se lee solo cuando otra PC o el celular piden el resumen; no se trae el motor al proceso principal.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const MAX_TOOLS = 30;
const TOOL = /^[a-z0-9][a-z0-9-]{0,39}$/;

const limitsFile = () =>
  path.join(process.env.OPENSOMA_HOME || (process.env.NODE_TEST_CONTEXT ? path.join(os.tmpdir(), `opensoma-test-${process.pid}`) : path.join(os.homedir(), ".opensoma")), "limits.json");

/**
 * @param {number} [now]
 * @returns {Record<string, number>}  `{ herramienta: hasta cuándo (ms) }`, solo las que siguen sin cupo. Un modelo
 *   agotado de un proveedor con clave propia (`codex@openrouter/…`) no cuenta: la herramienta sigue con otros.
 */
function outOfQuota(now = Date.now()) {
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(limitsFile(), "utf8"));
  } catch {
    return {};
  }
  const out = {};
  for (const [tool, v] of Object.entries(doc && typeof doc === "object" ? doc : {})) {
    if (!TOOL.test(tool) || !v || typeof v.until !== "number" || !Number.isFinite(v.until) || v.until <= now) continue;
    out[tool] = v.until;
    if (Object.keys(out).length >= MAX_TOOLS) break;
  }
  return out;
}

module.exports = { outOfQuota };
