/**
 * **A qué repositorio de opensoma está conectado un proyecto** en esta PC: un archivo chico en `.opensoma/` (que no
 * entra en el repositorio del proyecto). Dice cuál de los repositorios de opensoma de la PC usa y qué proyecto es
 * adentro de ese repositorio.
 *
 * Solo lee y escribe ese archivo, sin correr programas: lo usa `lib/shared-project.mjs`, que llama el servidor del panel.
 * Lo demás (conectar un repositorio, probarlo, anotar el proyecto) está en `repos/opensoma-repos.mjs`.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const LINK_FILE = join(".opensoma", "repositorio.json");
export const REPO_ID = /^[a-f0-9]{12}$/;
export const PROJECT_ID = /^[a-f0-9]{16}$/;

/**
 * **El aviso de mudanza**: cuando un proyecto que compartía su backlog por su propio remoto se conecta a un
 * repositorio de opensoma, en ese remoto queda anotado adónde se fue. Así una PC que todavía no lo conectó se entera,
 * en vez de seguir escribiendo en el backlog viejo. No dice la dirección entera: solo servidor y ruta, para mostrar.
 */
export const MOVED_REF = "refs/opensoma/mudado";
export const MOVED_COPY = "refs/opensoma/remoto/mudado";
export const MOVED_FILE = "mudado.json";

/** @returns {{ where: string|null, name: string|null, by: string|null, at: string|null } | null} */
export function parseMoved(raw) {
  try {
    const d = JSON.parse(raw);
    const text = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
    return d && typeof d === "object" ? { where: text(d.where), name: text(d.name), by: text(d.by), at: text(d.at) } : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} projectRoot
 * @returns {{ repo: string, project: string, name: string|null, where: string|null } | null}  `repo`: el id del
 *   repositorio de opensoma en esta PC · `project`: el id del proyecto adentro · `where`: servidor y ruta, para mostrar
 */
export function projectLink(projectRoot) {
  try {
    const file = join(projectRoot, LINK_FILE);
    if (!existsSync(file)) return null;
    const d = JSON.parse(readFileSync(file, "utf8"));
    if (!REPO_ID.test(String(d?.repo)) || !PROJECT_ID.test(String(d?.project))) return null;
    const text = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : null);
    return { repo: d.repo, project: d.project, name: text(d.name), where: text(d.where) };
  } catch {
    return null;
  }
}

export function writeLink(projectRoot, link) {
  const file = join(projectRoot, LINK_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ repo: link.repo, project: link.project, name: link.name ?? null, where: link.where ?? null }, null, 2)}\n`);
}

export function removeLink(projectRoot) {
  rmSync(join(projectRoot, LINK_FILE), { force: true });
}

/**
 * La persona **desconectó** este proyecto a propósito (Configuración → Repositorio de opensoma): no se vuelve a
 * conectar solo. Queda anotado en el mismo archivo; conectarlo de nuevo lo pisa.
 */
export function turnLinkOff(projectRoot) {
  const file = join(projectRoot, LINK_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ off: true }, null, 2)}\n`);
}

/** ¿La persona desconectó este proyecto a propósito? */
export function linkIsOff(projectRoot) {
  try {
    return JSON.parse(readFileSync(join(projectRoot, LINK_FILE), "utf8"))?.off === true;
  } catch {
    return false;
  }
}
