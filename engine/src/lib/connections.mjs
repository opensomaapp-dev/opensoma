import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseYaml, stringify as toYaml } from "yaml";

/**
 * **Las conexiones del proyecto**: los servicios de afuera (Notion, Jira, GitHub, un navegador…) que el proyecto tiene
 * configurados como servidores MCP, **sin depender de ningún equipo**. Se configuran en Configuración → Integraciones
 * (o desde Armar con IA, al elegir de dónde sale lo que hay que hacer) y quedan listas para:
 *
 * - el **arquitecto** de Armar con IA, que lee la fuente con ellas aunque el proyecto todavía no tenga equipo;
 * - los **equipos**, que las suman a sus agentes desde Equipos → Integraciones.
 *
 * Se guardan en `.opensoma/conexiones.yaml` con la misma forma que el `mcp:` de un equipo. Nunca llevan valores de
 * claves: solo la referencia `${NOMBRE}` (los valores, cifrados, en el almacén de opensoma). El acceso de los que se
 * conectan con login queda en `.opensoma/oauth/<nombre>.json`, igual que siempre.
 */

export const CONNECTIONS_FILE = join(".opensoma", "conexiones.yaml");
const NAME = /^[a-z][a-z0-9_-]*$/;

/** Un valor que no es una referencia a una clave: no se puede guardar (las claves nunca van en archivos). */
const plainSecret = (v) => /^(sk-|ghp_|github_pat_|xox[bp]-|AKIA|AIza)/.test(String(v ?? "").trim());

/** Las conexiones del proyecto: nombre → definición (como el `mcp:` de un equipo). */
export function readConnections(projectRoot) {
  const file = join(projectRoot, CONNECTIONS_FILE);
  if (!existsSync(file)) return {};
  try {
    const mcp = parseYaml(readFileSync(file, "utf8"))?.mcp;
    if (!mcp || typeof mcp !== "object" || Array.isArray(mcp)) return {};
    return Object.fromEntries(Object.entries(mcp).filter(([name, def]) => NAME.test(name) && def && typeof def === "object"));
  } catch {
    return {};
  }
}

/**
 * Reemplaza las conexiones del proyecto. Valida lo mínimo (nombre, que tenga un comando o una dirección, y que no
 * traiga claves escritas) y lanza un error en castellano si algo no sirve.
 * @param {Record<string, object>} mcp
 */
export function saveConnections(projectRoot, mcp) {
  const out = {};
  for (const [name, def] of Object.entries(mcp ?? {})) {
    if (!NAME.test(name)) throw new Error(`Nombre de conexión inválido: "${name}" (minúsculas, números, guiones)`);
    if (!def || typeof def !== "object") throw new Error(`La conexión "${name}" no tiene definición`);
    if (!def.command && !def.url) throw new Error(`La conexión "${name}" necesita un comando o una dirección`);
    for (const v of [...Object.values(def.env ?? {}), ...Object.values(def.headers ?? {})]) {
      if (plainSecret(v)) throw new Error(`La conexión "${name}" trae una clave escrita: cargala en Configuración → Claves y usá \${NOMBRE}`);
    }
    out[name] = def;
  }
  const file = join(projectRoot, CONNECTIONS_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    `# Conexiones del proyecto (opensoma): servicios que pueden usar el arquitecto y los equipos.\n# Sin claves: solo referencias \${NOMBRE}.\n${toYaml({ mcp: out }, { lineWidth: 0 })}`,
  );
  return out;
}

/** Suma (o reemplaza) una conexión. */
export function addConnection(projectRoot, name, def) {
  return saveConnections(projectRoot, { ...readConnections(projectRoot), [name]: def });
}
