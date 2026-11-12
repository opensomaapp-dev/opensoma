import { buildMap } from "./index.mjs";
import { listMemory } from "../memory/store.mjs";
import { isInstructions, readsOfRuns, runIdsOf } from "../run/reads.mjs";

/**
 * El cerebro del proyecto, como grafo: lo que opensoma les da a los agentes (el mapa y la memoria) más lo que los
 * agentes usaron de verdad (qué leyeron en cada paso). Para la pantalla Memoria del panel.
 *
 * - Neuronas: las áreas del proyecto (carpetas del mapa) y, dentro de cada una, sus archivos indexados.
 * - Uniones: archivos o áreas que un mismo paso leyó juntos (lo que se usa junto, queda unido). Es lo que la pantalla
 *   puede mostrar sin entender el lenguaje del proyecto: sirve igual para código, documentos o configuración.
 * - La memoria cuelga del área que nombra cada nota (una ruta o el nombre de la carpeta).
 */

// Una subcarpeta es área propia si tiene al menos esta cantidad de archivos; si no, va con la de arriba (en
// wa-banking-channel, specs/ tenía 15 subcarpetas de 1 o 2 archivos: 15 neuronas que no dicen nada)
const MIN_AREA = 8;
const ROOT = "(raíz)";
const MAX_LINKS = 160;
const MAX_FILES = 90;

/** Área de cada archivo del mapa: carpeta de dos niveles si es grande, la de primer nivel si no, o la raíz. */
export function areasOf(paths) {
  const sub = new Map();
  for (const p of paths) {
    const s = p.split("/");
    if (s.length >= 3) sub.set(`${s[0]}/${s[1]}`, (sub.get(`${s[0]}/${s[1]}`) ?? 0) + 1);
  }
  const out = new Map();
  for (const p of paths) {
    const s = p.split("/");
    const two = s.length >= 3 ? `${s[0]}/${s[1]}` : null;
    out.set(p, two && sub.get(two) >= MIN_AREA ? two : s.length >= 2 ? s[0] : ROOT);
  }
  return out;
}

/** Lecturas por paso: [{ key: "run|paso", paths: Set }] solo de archivos del mapa (sin las instrucciones de los agentes). */
function stepsReading(root, files) {
  const steps = new Map();
  for (const r of readsOfRuns(root, runIdsOf(root))) {
    if (r.kind !== "read" || !r.path || isInstructions(r.path) || !Object.hasOwn(files, r.path)) continue;
    const key = `${r.run}|${r.step}`;
    if (!steps.has(key)) steps.set(key, new Set());
    steps.get(key).add(r.path);
  }
  return [...steps.values()];
}

/** Uniones por lecturas en el mismo paso, de a pares, con peso = cuántos pasos los leyeron juntos. */
function coRead(groups, max) {
  const w = new Map();
  for (const g of groups) {
    const list = [...g].sort();
    if (list.length > 40) continue; // un paso que leyó medio proyecto no dice qué va con qué
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const k = `${list[i]}\n${list[j]}`;
        w.set(k, (w.get(k) ?? 0) + 1);
      }
  }
  return [...w]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([k, n]) => {
      const [a, b] = k.split("\n");
      return { a, b, w: n };
    });
}

/** ¿La nota habla de esta área? Por la ruta o por el nombre de la carpeta (ej. «wa-users-service», «qa/canal»). */
function mentions(text, area) {
  if (area === ROOT) return false;
  const t = text.toLowerCase();
  const a = area.toLowerCase();
  if (t.includes(`${a}/`) || t.includes(`${a} `) || t.endsWith(a)) return true;
  const last = a.split("/").pop();
  // Nombres cortos o comunes («docs», «src») aparecen en cualquier nota: solo valen como ruta
  return last.length >= 6 && new RegExp(`(^|[^\\w-])${last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w-]|$)`).test(t);
}

/** Áreas de una nota: las que nombra, sin la de arriba si también nombra una de adentro («ai/wa-x/…» no es de «ai»). */
function noteAreas(text, ids) {
  const hits = ids.filter((id) => mentions(text, id));
  return hits.filter((id) => !hits.some((o) => o !== id && o.startsWith(`${id}/`)));
}

const dominant =(kinds) => Object.entries(kinds).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "otro";

/**
 * Vista general: las áreas del proyecto, cómo se unen y cuánto las usaron los agentes.
 * @param {string} root
 */
export function brainGraph(root) {
  const map = buildMap(root);
  const paths = Object.keys(map.files);
  const areaOf = areasOf(paths);
  const steps = stepsReading(root, map.files);
  const areas = new Map();
  for (const p of paths) {
    const id = areaOf.get(p);
    const f = map.files[p];
    const a = areas.get(id) ?? { id, files: 0, symbols: 0, lines: 0, kinds: {}, reads: 0, notes: 0 };
    a.files += 1;
    a.symbols += f.symbols.length;
    a.lines += f.lines;
    a.kinds[f.kind] = (a.kinds[f.kind] ?? 0) + 1;
    areas.set(id, a);
  }
  for (const g of steps) for (const p of g) areas.get(areaOf.get(p)).reads += 1;
  const memory = listMemory(root);
  let loose = 0;
  for (const n of memory) {
    const hits = noteAreas(n.texto, [...areas.keys()]);
    for (const id of hits) areas.get(id).notes += 1;
    if (!hits.length) loose += 1;
  }
  const links = coRead(
    steps.map((g) => new Set([...g].map((p) => areaOf.get(p)))),
    MAX_LINKS,
  );
  return {
    builtAt: map.builtAt,
    files: paths.length,
    steps: steps.length,
    memory: memory.length,
    looseNotes: loose,
    areas: [...areas.values()].map((a) => ({ ...a, kind: dominant(a.kinds) })).sort((a, b) => b.files - a.files),
    links,
  };
}

/**
 * Un área por dentro: sus archivos indexados (qué define cada uno y en qué línea), cuáles se leen juntos y las notas
 * de la memoria que hablan de ella.
 * @param {string} root
 * @param {string} area  id de brainGraph
 */
export function brainArea(root, area) {
  const map = buildMap(root);
  const areaOf = areasOf(Object.keys(map.files));
  const inside = Object.keys(map.files).filter((p) => areaOf.get(p) === area);
  if (!inside.length) throw new Error(`No existe el área ${area}`);
  const mine = new Set(inside);
  const steps = stepsReading(root, map.files)
    .map((g) => new Set([...g].filter((p) => mine.has(p))))
    .filter((g) => g.size);
  const reads = new Map();
  for (const g of steps) for (const p of g) reads.set(p, (reads.get(p) ?? 0) + 1);
  // Los más usados y los que más definen: un área de cientos de archivos no entra entera en un dibujo
  const shown = inside
    .map((p) => ({ p, score: (reads.get(p) ?? 0) * 10 + map.files[p].symbols.length }))
    .sort((a, b) => b.score - a.score || a.p.localeCompare(b.p))
    .slice(0, MAX_FILES)
    .map((x) => x.p);
  const keep = new Set(shown);
  const prefix = area === ROOT ? "" : `${area}/`;
  return {
    area,
    total: inside.length,
    files: shown.map((p) => {
      const f = map.files[p];
      return {
        path: p,
        name: p.slice(prefix.length),
        kind: f.kind,
        lang: f.lang,
        lines: f.lines,
        reads: reads.get(p) ?? 0,
        symbols: f.symbols.slice(0, 40).map((s) => ({ name: s.n, kind: s.k, line: s.l })),
        moreSymbols: Math.max(0, f.symbols.length - 40),
      };
    }),
    links: coRead(
      steps.map((g) => new Set([...g].filter((p) => keep.has(p)))),
      MAX_LINKS,
    ),
    notes: listMemory(root).filter((n) => noteAreas(n.texto, [...new Set(areaOf.values())]).includes(area)),
  };
}
