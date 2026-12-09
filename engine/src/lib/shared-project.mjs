/**
 * La **identidad compartida** de un proyecto: algo que sea igual en todas las PCs que trabajan sobre él. Cada PC lo
 * tiene en otra carpeta (el id de `desktop/lib/project-panels.cjs` sale de la ruta: sirve solo dentro de esa PC), así
 * que la identidad sale de lo único que comparten: **la dirección de su repositorio remoto**.
 *
 * Es el cimiento de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md): con esto
 * una PC sabe cuáles de los proyectos de las otras son el mismo que el suyo.
 *
 * Se lee el archivo de configuración de git, **sin correr `git`**: lo llama el servidor del panel (que no puede correr
 * programas sin congelar las pantallas) y el resumen de todos los proyectos.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { projectLink } from "../repos/link.mjs";

/**
 * Lleva la dirección de un repositorio a una forma única: sin protocolo, **sin usuario ni contraseña** (una dirección
 * `https://usuario:token@…` trae una credencial), sin `.git` ni barra final, y en minúsculas. Así `git@github.com:Yo/App.git`
 * y `https://github.com/yo/app` son el mismo proyecto.
 * @param {string} url
 * @returns {string|null}  `host/ruta`, o null si no es una dirección de un servidor (una carpeta local no se comparte)
 */
export function normalizeRemote(url) {
  let u = String(url ?? "").trim();
  if (!u) return null;
  let host;
  let path;
  const withScheme = /^([a-z][a-z0-9+.-]*):\/\/(?:[^@/]*@)?([^/:]+)(?::\d+)?(\/.*)?$/i.exec(u);
  // La forma corta de ssh: usuario@host:ruta (sin protocolo). En Windows, `C:\carpeta` no lo es (una letra sola)
  const scp = /^(?:[^@/\s]+@)?([^/:\s]{2,}):(?!\/\/)(.+)$/.exec(u);
  if (withScheme) {
    if (withScheme[1].toLowerCase() === "file") return null;
    host = withScheme[2];
    path = withScheme[3] ?? "";
  } else if (scp) {
    host = scp[1];
    path = scp[2];
  } else return null;
  path = path.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  if (!host || !path) return null;
  return `${host}/${path}`.toLowerCase();
}

/** La carpeta donde está la configuración de git de un proyecto (también en una copia de trabajo o un submódulo). */
function gitConfigDir(root) {
  const dot = join(root, ".git");
  if (!existsSync(dot)) return null;
  if (statSync(dot).isDirectory()) return dot;
  // `.git` como archivo: «gitdir: <carpeta>» (copias de trabajo, submódulos)
  const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(dot, "utf8"));
  if (!m) return null;
  const dir = isAbsolute(m[1].trim()) ? m[1].trim() : resolve(root, m[1].trim());
  // Una copia de trabajo guarda lo suyo aparte y apunta a la carpeta común, que es donde está la configuración
  const common = join(dir, "commondir");
  if (existsSync(common)) {
    const c = readFileSync(common, "utf8").trim();
    return isAbsolute(c) ? c : resolve(dir, c);
  }
  return dir;
}

/** Las direcciones de los remotos, por nombre, leídas del archivo de configuración. */
export function remotesIn(configText) {
  const remotes = {};
  let current = null;
  for (const raw of String(configText).split(/\r?\n/)) {
    const line = raw.trim();
    const section = /^\[\s*([\w.-]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]$/.exec(line);
    if (section) {
      current = section[1].toLowerCase() === "remote" && section[2] ? section[2].replace(/\\(.)/g, "$1") : null;
      continue;
    }
    if (!current) continue;
    const kv = /^url\s*=\s*(.+)$/i.exec(line);
    // La primera dirección de cada remoto (puede haber más de una para subir a varios lados)
    if (kv && !(current in remotes)) remotes[current] = kv[1].trim().replace(/^"(.*)"$/, "$1");
  }
  return remotes;
}

/**
 * @param {string} projectRoot
 * @returns {{ id: string, repo: string } | null}  `repo` es `host/ruta` (sin credenciales), para mostrar; `id`, su
 *   huella corta, para comparar. `null` si la carpeta no es un repositorio o no tiene un remoto en un servidor: ese
 *   proyecto no se puede compartir entre PCs.
 */
export function sharedProject(projectRoot) {
  // Conectado a un repositorio de opensoma: la identidad es la que tiene anotada ahí, igual en todas las PCs aunque
  // el trabajo no esté en git o cada una lo tenga en otra dirección
  const link = projectLink(projectRoot);
  if (link) return { id: createHash("sha256").update(`opensoma-proyecto:${link.project}`).digest("hex").slice(0, 16), repo: [link.where, link.name].filter(Boolean).join(" · ") || link.project };
  return workRepo(projectRoot);
}

/**
 * El repositorio **del trabajo** de un proyecto (su remoto de git), esté o no conectado a un repositorio de opensoma.
 * @returns {{ id: string, repo: string } | null}  como `sharedProject`; `null` si no tiene un remoto en un servidor
 */
export function workRepo(projectRoot) {
  try {
    const dir = gitConfigDir(projectRoot);
    if (!dir) return null;
    const remotes = remotesIn(readFileSync(join(dir, "config"), "utf8"));
    // `origin` si está; si no, el primero por nombre (que el resultado no dependa del orden del archivo)
    const name = "origin" in remotes ? "origin" : Object.keys(remotes).sort()[0];
    const repo = name ? normalizeRemote(remotes[name]) : null;
    if (!repo) return null;
    return { id: createHash("sha256").update(`opensoma-proyecto:${repo}`).digest("hex").slice(0, 16), repo };
  } catch {
    return null;
  }
}
