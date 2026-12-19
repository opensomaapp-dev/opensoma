/**
 * **La invitación** a un repositorio de opensoma: un código que la PC que ya lo conectó le pasa a las demás, para que
 * nadie tenga que cargar nada a mano. Lleva la dirección, el nombre y —si el servidor es propio— con qué aplicación
 * se inicia sesión ahí (el tipo de servidor y su identificador, que es público).
 *
 * **No lleva ninguna clave ni ninguna sesión**: la PC que lo recibe igual tiene que entrar con su propia cuenta, y el
 * repositorio se prueba igual antes de conectarlo. Por eso se puede mandar por cualquier lado.
 *
 * No corre programas ni va a la red.
 */
import { listRepos } from "./opensoma-repos.mjs";
import { appFor, saveApp } from "./sign-in.mjs";

const PREFIX = "opensoma:";
const text = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

// Al copiarla de un chat es fácil dejar afuera el «opensoma:» del principio: el resto se reconoce igual (es el
// principio de `{"v":…` en base64, y una dirección nunca empieza así ni viene sin barras)
const BARE = /^eyJ2[\w-]{20,}$/;
const body = (raw) => {
  const t = String(raw ?? "").trim();
  return t.startsWith(PREFIX) ? t.slice(PREFIX.length).trim() : t;
};

/** ¿Eso que pegó la persona es una invitación (y no una dirección)? Con o sin el «opensoma:» del principio. */
export const isInvite = (raw) => typeof raw === "string" && (raw.trim().startsWith(PREFIX) || BARE.test(raw.trim()));

/** El código para invitar otra PC a un repositorio conectado en esta. */
export function makeInvite(id) {
  const repo = listRepos().find((r) => r.id === id);
  if (!repo) throw new Error("Ese repositorio de opensoma no está conectado en esta PC");
  const app = appFor(repo.url);
  // El registro que viene con opensoma no hace falta mandarlo: la otra PC ya lo tiene
  const data = { v: 1, url: repo.url, name: repo.name, ...(app?.own ? { provider: app.provider, clientId: app.clientId } : {}) };
  return PREFIX + Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
}

/**
 * Lee una invitación y deja cargado en esta PC el registro del servidor, si lo trae.
 * @returns {{ url: string, name: string|null }}  lo que va en el formulario para conectar
 */
export function openInvite(raw) {
  let data = null;
  try {
    data = JSON.parse(Buffer.from(body(raw), "base64url").toString("utf8"));
  } catch {
    /* no es una invitación entera */
  }
  const url = text(data?.url, 2000);
  if (!isInvite(raw) || data?.v !== 1 || !url) throw new Error("Esa invitación no se pudo leer: pedila de nuevo y pegala entera");
  // Lo mismo que se le exige a una dirección escrita a mano: sin una clave adentro
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/@\s]*:[^/@\s]+@/i.test(url)) throw new Error("Esa invitación trae una clave en la dirección: no se usa");
  // Si el identificador no vale, `saveApp` lo dice
  if (data.provider || data.clientId) saveApp(url, data.provider, data.clientId);
  return { url, name: text(data.name, 80) };
}
