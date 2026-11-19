/**
 * El **aspecto de cada agente** en la oficina clara (la Oficina con personas): cómo lo vistió la persona — la silueta,
 * la ropa, el peinado y los colores. Se guarda por rol en `.opensoma/oficina/aspectos.json`, en el proyecto: lo leen la
 * PC y el celular, y vale para todas las sesiones de ese equipo.
 *
 * Acá solo se guarda y se valida la forma (textos cortos y colores `#rrggbb`); qué siluetas, prendas y peinados
 * existen lo sabe el arte del juego (`panel/src/lib/office/people.ts`), que ignora lo que no conozca.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const FILE = [".opensoma", "oficina", "aspectos.json"];
const ROLE = /^[\w.-]{1,64}$/;
const WORD = /^[a-z0-9-]{1,24}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const WORDS = ["body", "top", "bottom"];
const COLORS = ["skin", "hairColor", "topColor", "bottomColor", "shoes"];

const pathOf = (root) => join(root, ...FILE);

/** Deja solo lo que es un aspecto válido; null si no queda nada. */
export function cleanLook(look) {
  if (!look || typeof look !== "object") return null;
  const out = {};
  for (const k of WORDS) if (typeof look[k] === "string" && WORD.test(look[k])) out[k] = look[k];
  // El peinado puede ser «sin pelo» (null)
  if (look.hair === null) out.hair = null;
  else if (typeof look.hair === "string" && WORD.test(look.hair)) out.hair = look.hair;
  for (const k of COLORS) if (typeof look[k] === "string" && COLOR.test(look[k])) out[k] = look[k].toLowerCase();
  return Object.keys(out).length ? out : null;
}

/** El aspecto elegido para cada rol: `{ rol: aspecto }`. Sin archivo (o roto), nada: cada uno con el que le toca. */
export function readOfficeLooks(root) {
  try {
    const raw = JSON.parse(readFileSync(pathOf(root), "utf8"));
    const out = {};
    for (const [role, look] of Object.entries(raw?.roles ?? {})) {
      const clean = ROLE.test(role) ? cleanLook(look) : null;
      if (clean) out[role] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

/** Guarda el aspecto de un rol (con `null`, lo olvida: vuelve al que le toca). Devuelve todos. */
export function writeOfficeLook(root, role, look) {
  if (typeof role !== "string" || !ROLE.test(role)) throw new Error("Rol inválido");
  const roles = readOfficeLooks(root);
  const clean = cleanLook(look);
  if (clean) roles[role] = clean;
  else delete roles[role];
  const file = pathOf(root);
  if (!existsSync(dirname(file))) mkdirSync(dirname(file), { recursive: true });
  // Primero a un archivo al lado y después se lo renombra: si se corta, no queda a medio escribir
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ v: 1, roles }, null, 2)}\n`);
  renameSync(tmp, file);
  return roles;
}
