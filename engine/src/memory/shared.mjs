/**
 * **Memoria compartida** entre las PCs que trabajan un proyecto (etapa 3 de «un proyecto, varias oficinas»,
 * docs/es/arquitectura/18-propuesta-varias-oficinas.md): lo que aprende el equipo de una oficina (cómo se compila, una
 * trampa del entorno, una decisión) le sirve a las demás, sin que cada una lo vuelva a descubrir.
 *
 * Va por el mismo camino que el tablero del proyecto (`board/shared-ref.mjs`): un archivo en una referencia propia de
 * git del repositorio remoto (`refs/opensoma/memoria`), sin servidor. **Juntar** es sumar: la misma nota dicha en dos
 * PCs queda una sola vez (la más reciente); una nota que alguien sacó a mano se saca en todas (salvo que la hayan
 * anotado de nuevo después).
 *
 * Solo se comparte en los proyectos que ya usan el tablero compartido: un proyecto de una sola PC no sube nada.
 * La memoria tiene notas cortas sobre el proyecto, nunca claves (el MCP no acepta secretos).
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte.
 */
import { forgottenMemory, listMemory, memoryKey, replaceMemory, MEMORY_KINDS } from "./store.mjs";
import { sharedRef } from "../board/shared-ref.mjs";
import { usesSharedBoard } from "../board/shared.mjs";

export const MEMORY_REF = "refs/opensoma/memoria";
const MAX_ITEMS = 200;
const MAX_FORGOTTEN = 300;
/** Espera poco a la red: se llama al arrancar y al terminar una sesión, y no tiene que demorarla. */
const store = sharedRef({ ref: MEMORY_REF, localCopy: "refs/opensoma/remoto/memoria", kind: "memoria", file: "memoria.json", what: "la memoria del proyecto", timeoutMs: 25_000 });

const short = (v, max) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return s || null;
};

/** Una nota que viene de otra PC, saneada (no se confía en su forma). */
function cleanItem(i) {
  const texto = short(i?.texto, 500);
  if (!texto || texto.length < 8) return null;
  return {
    id: /^[a-z0-9]{4,16}$/.test(String(i.id)) ? String(i.id) : Math.random().toString(36).slice(2, 10),
    texto,
    tipo: MEMORY_KINDS.includes(i.tipo) ? i.tipo : "dato",
    rol: short(i.rol, 80),
    run: short(i.run, 80),
    at: short(i.at, 40) ?? new Date(0).toISOString(),
    veces: Math.max(1, Math.min(Number(i.veces) || 1, 9999)),
    de: short(i.de, 80),
  };
}

function parse(raw) {
  let doc;
  try {
    doc = raw ? JSON.parse(raw) : null;
  } catch {
    doc = null;
  }
  const items = (Array.isArray(doc?.items) ? doc.items : []).map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS * 2);
  const forgotten = {};
  for (const [k, at] of Object.entries(doc?.forgotten && typeof doc.forgotten === "object" && !Array.isArray(doc.forgotten) ? doc.forgotten : {}).slice(0, MAX_FORGOTTEN * 2)) {
    if (typeof at === "string" && k.length <= 600) forgotten[k] = at.slice(0, 40);
  }
  return { items, forgotten };
}

/**
 * Junta dos memorias. La misma nota (igual salvo puntuación o mayúsculas) queda una vez: la más reciente, con la mayor
 * cuenta de veces y la PC de la que salió primero. Lo que se sacó a mano después de anotado, no vuelve.
 */
export function mergeMemory(a, b) {
  const forgotten = { ...a.forgotten };
  for (const [k, at] of Object.entries(b.forgotten)) if (!forgotten[k] || at > forgotten[k]) forgotten[k] = at;
  const byKey = new Map();
  for (const i of [...a.items, ...b.items]) {
    const key = memoryKey(i.texto);
    if (forgotten[key] && String(i.at) <= forgotten[key]) continue;
    const had = byKey.get(key);
    if (!had) byKey.set(key, { ...i });
    else byKey.set(key, { ...(String(i.at) > String(had.at) ? i : had), veces: Math.max(had.veces ?? 1, i.veces ?? 1), de: had.de ?? i.de ?? null });
  }
  const items = [...byKey.values()].sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, MAX_ITEMS);
  const kept = Object.fromEntries(Object.entries(forgotten).sort((x, y) => String(y[1]).localeCompare(String(x[1]))).slice(0, MAX_FORGOTTEN));
  return { items, forgotten: kept };
}

const same = (a, b) => JSON.stringify([a.items.map((i) => [memoryKey(i.texto), i.at, i.veces, i.tipo]), Object.entries(a.forgotten).sort()]) === JSON.stringify([b.items.map((i) => [memoryKey(i.texto), i.at, i.veces, i.tipo]), Object.entries(b.forgotten).sort()]);

/**
 * Pone la memoria de esta PC al día con la de las otras: trae lo que aprendieron y sube lo que aprendió esta.
 * No tira: si no hay conexión o el proyecto no se comparte, lo dice en lo que devuelve y la memoria local queda igual.
 * @param {string} projectRoot
 * @param {{ by?: { floor?: string|null }, force?: boolean }} [opts]  `by.floor`: el nombre de esta PC (queda en las
 *   notas que salen de acá) · `force`: compartir aunque el proyecto todavía no use el tablero compartido
 * @returns {{ shared: boolean, offline: boolean, pulled: number, pushed: number, error: string|null }}  `pulled`:
 *   cuántas notas nuevas llegaron · `pushed`: cuántas de esta PC subieron
 */
export function syncMemory(projectRoot, { by = {}, force = false } = {}) {
  if (!force && !usesSharedBoard(projectRoot)) return { shared: false, offline: false, pulled: 0, pushed: 0, error: null };
  const floor = short(by?.floor, 80);
  const local = () => ({ items: listMemory(projectRoot).map((i) => ({ ...i, de: i.de ?? floor })), forgotten: forgottenMemory(projectRoot) });
  try {
    const { tip } = store.fetch(projectRoot);
    const remote = parse(tip ? store.show(projectRoot, tip) : null);
    const mine = local();
    const merged = mergeMemory(remote, mine);
    const remoteKeys = new Set(remote.items.map((i) => memoryKey(i.texto)));
    const mineKeys = new Set(mine.items.map((i) => memoryKey(i.texto)));
    const pushed = merged.items.filter((i) => !remoteKeys.has(memoryKey(i.texto))).length;
    const pulled = merged.items.filter((i) => !mineKeys.has(memoryKey(i.texto))).length;
    let final = merged;
    if (!same(remote, merged)) {
      // Se vuelve a juntar sobre lo que haya en el remoto en ese momento (otra PC pudo subir algo en el medio)
      final = store.apply(projectRoot, `Memoria: ${floor ?? "una PC"} suma ${pushed} nota(s)`, (raw) => {
        const result = mergeMemory(parse(raw), local());
        return { text: `${JSON.stringify(result, null, 1)}\n`, result };
      });
    }
    if (!same(mine, final)) replaceMemory(projectRoot, final.items, final.forgotten);
    return { shared: true, offline: false, pulled, pushed, error: null };
  } catch (err) {
    return { shared: true, offline: true, pulled: 0, pushed: 0, error: String(err?.message ?? err).split("\n")[0] };
  }
}
