import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildMap } from "./index.mjs";
import { areasOf } from "./brain.mjs";

/**
 * Relaciones del proyecto, para las vistas del cerebro (Arquitectura, Explorar, Galaxia): qué usa cada archivo o
 * definición y quién la usa. Sale del texto, no de un compilador: una definición del mapa (función, clase, tabla…)
 * que aparece nombrada en otro lugar, o un archivo que se nombra por su nombre (un documento que enlaza a otro, un
 * script que corre otro). Así sirve igual para código, documentos o configuración, en cualquier lenguaje. Es
 * aproximado (un nombre repetido puede ser otra cosa): la pantalla lo dice.
 */

// Lo que no sirve para unir: títulos de documentos y claves de configuración se repiten en todos lados («name»,
// «Uso»), y los nombres muy cortos o definidos en muchos archivos («get», «main», «toString») unen todo con todo
const NOT_LINKING = /^(título|sección|clave)/;
const MAX_DEFS = 6;
const MIN_NAME = 4;
const MAX_READ = 512 * 1024;
// Un nombre une solo si es distintivo: camelCase, con guión bajo o una clase de 6 letras o más. Los
// métodos con nombre de palabra común («status», «handle», «health») aparecen en cualquier archivo: en
// wa-banking-channel hacían que un controlador «lo usaran» 329 archivos
const distinctive = (n) => /[a-z][A-Z]/.test(n) || n.includes("_") || (/^[A-Z]/.test(n) && n.length >= 6);
const TOKEN = /[A-Za-z_$][\w$]{3,}/g;
// Nombres de archivo citados en el texto (enlaces, includes, scripts): «guia.md», «docker-compose.yml»
const FILE_NAME = /[\w.-]+\.[A-Za-z]\w{0,5}/g;
const TEST_FILE = /(^|\/)(tests?|__tests__|spec)(\/|$)|[._-](test|spec)\.\w+$|Test\.\w+$|^test_/i;

/**
 * Índice de relaciones del proyecto. Lee cada archivo del mapa una vez.
 * @param {string} root
 */
export function relationsOf(root) {
  const map = buildMap(root);
  const paths = Object.keys(map.files);
  const defs = new Map(); // nombre → [{ path, line, kind }]
  for (const p of paths)
    for (const s of map.files[p].symbols) {
      if (s.n.length < MIN_NAME || NOT_LINKING.test(s.k) || !/^[A-Za-z_$][\w$]*$/.test(s.n) || !distinctive(s.n)) continue;
      if (!defs.has(s.n)) defs.set(s.n, []);
      defs.get(s.n).push({ path: p, line: s.l, kind: s.k });
    }
  for (const [n, list] of defs) if (new Set(list.map((d) => d.path)).size > MAX_DEFS) defs.delete(n);
  const byBase = new Map(); // nombre de archivo → rutas
  for (const p of paths) {
    const base = p.split("/").pop();
    if (base.length < 5) continue;
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(p);
  }
  for (const [b, list] of byBase) if (list.length > 3) byBase.delete(b);
  // Un nombre con varias definiciones (dos servicios con su «Settings» y su «config.py»): gana la de la misma área.
  // Sin esto, en wa-banking-channel un cambio en un config.py «llegaba» a 1.042 de 1.262 archivos
  const areaOf = areasOf(paths);
  const nearest = (list, p, pathOf) => {
    const same = list.filter((x) => areaOf.get(pathOf(x)) === areaOf.get(p));
    return same.length ? same : list;
  };

  const occ = new Map(); // nombre → [{ path, line }] (dónde se nombra, sin su definición)
  const occByFile = new Map(); // archivo → [{ name, line }]
  const uses = new Map(); // archivo → Map(archivo que usa → nombres)
  for (const p of paths) {
    const f = map.files[p];
    if (f.size > MAX_READ) continue;
    let text;
    try {
      text = readFileSync(join(root, p), "utf8");
    } catch {
      continue;
    }
    const own = new Set(f.symbols.map((s) => `${s.n}:${s.l}`));
    const mine = [];
    const out = new Map();
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const seen = new Set();
      for (const t of line.match(TOKEN) ?? []) {
        if (seen.has(t) || !defs.has(t) || own.has(`${t}:${i + 1}`)) continue;
        seen.add(t);
        mine.push({ name: t, line: i + 1 });
        if (!occ.has(t)) occ.set(t, []);
        occ.get(t).push({ path: p, line: i + 1 });
        for (const d of nearest(defs.get(t), p, (x) => x.path)) if (d.path !== p) addUse(out, d.path, t);
      }
      for (const fname of line.match(FILE_NAME) ?? []) {
        const base = fname.split("/").pop();
        for (const target of nearest(byBase.get(base) ?? [], p, (x) => x)) if (target !== p) addUse(out, target, base);
      }
    }
    occByFile.set(p, mine);
    if (out.size) uses.set(p, out);
  }
  const usedBy = new Map(); // archivo → Map(archivo que lo usa → nombres)
  for (const [from, out] of uses)
    for (const [to, names] of out) {
      if (!usedBy.has(to)) usedBy.set(to, new Map());
      usedBy.get(to).set(from, names);
    }
  return { map, paths, areaOf, defs, occ, occByFile, uses, usedBy, nearest };
}

function addUse(out, target, name) {
  if (!out.has(target)) out.set(target, new Set());
  out.get(target).add(name);
}

const fileKind = (map, p) => map.files[p]?.kind ?? "otro";

/**
 * Arquitectura: las áreas del proyecto y cuánto usa cada una a las otras (cuántos archivos de una nombran algo de la
 * otra). Dirigido: `from` usa a `to`.
 * @param {string} root
 */
export function architecture(root) {
  const r = relationsOf(root);
  const areaOf = r.areaOf;
  const areas = new Map();
  for (const p of r.paths) {
    const id = areaOf.get(p);
    const f = r.map.files[p];
    const a = areas.get(id) ?? { id, files: 0, lines: 0, symbols: 0, kinds: {}, tests: 0 };
    a.files += 1;
    a.lines += f.lines;
    a.symbols += f.symbols.length;
    a.kinds[f.kind] = (a.kinds[f.kind] ?? 0) + 1;
    if (TEST_FILE.test(p)) a.tests += 1;
    areas.set(id, a);
  }
  const w = new Map();
  for (const [from, out] of r.uses)
    for (const to of out.keys()) {
      const a = areaOf.get(from);
      const b = areaOf.get(to);
      if (a === b) continue;
      const k = `${a}\n${b}`;
      w.set(k, (w.get(k) ?? 0) + 1);
    }
  return {
    areas: [...areas.values()].map((a) => ({ ...a, kind: Object.entries(a.kinds).sort((x, y) => y[1] - x[1])[0][0] })),
    links: [...w].map(([k, n]) => {
      const [from, to] = k.split("\n");
      return { from, to, w: n };
    }),
  };
}

/**
 * Explorar un archivo: su contenido, lo que define, a quién usa, quién lo usa y hasta dónde llega un cambio (archivos
 * que dependen de él directa o indirectamente, y cuántos son pruebas).
 * @param {string} root
 * @param {string} path  ruta del mapa
 */
export function fileView(root, path) {
  const r = relationsOf(root);
  const f = r.map.files[path];
  if (!f) throw new Error(`El mapa no tiene el archivo ${path}`);
  let content = "";
  let truncated = false;
  try {
    content = readFileSync(join(root, path), "utf8");
    if (content.length > MAX_READ) {
      content = content.slice(0, MAX_READ);
      truncated = true;
    }
  } catch {
    /* se borró: se muestra lo que dice el mapa */
  }
  const list = (m) =>
    [...(m ?? new Map())]
      .map(([p, names]) => ({ path: p, kind: fileKind(r.map, p), names: [...names].slice(0, 8), count: names.size }))
      .sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
  // Hasta dónde llega un cambio: los que lo usan, y los que usan a esos (hasta 3 saltos)
  const reached = new Set();
  let frontier = [path];
  for (let hop = 0; hop < 3 && frontier.length; hop++) {
    const next = [];
    for (const p of frontier) for (const q of r.usedBy.get(p)?.keys() ?? []) if (q !== path && !reached.has(q)) (reached.add(q), next.push(q));
    frontier = next;
  }
  const usedBy = list(r.usedBy.get(path));
  return {
    path,
    kind: f.kind,
    lang: f.lang,
    lines: f.lines,
    size: f.size,
    content,
    truncated,
    symbols: f.symbols.map((s) => ({ name: s.n, kind: s.k, line: s.l })),
    uses: list(r.uses.get(path)).slice(0, 40),
    usedBy: usedBy.slice(0, 40),
    impact: { direct: usedBy.length, reached: reached.size, tests: [...reached].filter((p) => TEST_FILE.test(p)).length },
  };
}

/** La definición que contiene una línea: la última que empieza antes (el mapa guarda dónde empieza cada una). */
function enclosing(map, path, line, defs) {
  let best = null;
  let linked = null;
  for (const s of map.files[path]?.symbols ?? []) {
    if (s.l > line || NOT_LINKING.test(s.k)) continue;
    if (!best || s.l >= best.l) best = s;
    if (defs.has(s.n) && (!linked || s.l >= linked.l)) linked = s;
  }
  // Si la más cercana tiene un nombre que no une («alta», «run»), la galaxia se cortaría ahí: se usa la definición
  // que une más cercana (en una clase, la clase)
  return best && !defs.has(best.n) && linked ? linked : best;
}

const TYPE_KIND = /^(clase|class|interface|interfaz|record|enum|tipo|objeto|struct|anotación)/i;

/**
 * Dónde termina una definición: donde empieza la siguiente del archivo (aproximado, alcanza para ver qué nombra). Una
 * clase abarca sus métodos: termina en la siguiente clase.
 */
function bodyEnd(map, path, line) {
  const symbols = map.files[path]?.symbols ?? [];
  const isType = TYPE_KIND.test(symbols.find((s) => s.l === line)?.k ?? "");
  let end = Infinity;
  for (const s of symbols) if (s.l > line && s.l < end && !NOT_LINKING.test(s.k) && (!isType || TYPE_KIND.test(s.k))) end = s.l;
  return end;
}

/**
 * Galaxia de una definición: quién la usa (entrantes) y qué usa ella (salientes), por capas.
 * @param {string} root
 * @param {{ name: string, path?: string, direction?: "both"|"in"|"out", layers?: number, max?: number }} opts
 */
export function galaxy(root, { name, path = null, direction = "both", layers = 1, max = 160 }) {
  const r = relationsOf(root);
  const starts = (r.defs.get(name) ?? []).filter((d) => !path || d.path === path);
  // También se puede partir de una definición que no une (muy repetida o corta): se busca en el mapa
  if (!starts.length && path) {
    const s = r.map.files[path]?.symbols.find((x) => x.n === name);
    if (s) starts.push({ path, line: s.l, kind: s.k });
  }
  if (!starts.length) throw new Error(`No encontré «${name}» en el mapa`);
  const nodes = new Map();
  const edges = new Map();
  const node = (p, n, line, kind, layer) => {
    const id = `${p}#${n}#${line}`;
    if (!nodes.has(id)) nodes.set(id, { id, name: n, path: p, line, kind, layer });
    return id;
  };
  const edge = (from, to, dir) => {
    const k = `${from}\n${to}`;
    if (!edges.has(k)) edges.set(k, { from, to, dir });
  };
  let frontier = starts.map((d) => node(d.path, name, d.line, d.kind, 0));
  const steps = Math.max(1, Math.min(3, layers));
  for (let layer = 1; layer <= steps && frontier.length; layer++) {
    const next = [];
    for (const id of frontier) {
      if (nodes.size >= max) break;
      const n = nodes.get(id);
      // Un archivo (lo nombran desde fuera de toda definición): sigue por los archivos que lo usan y que usa
      if (n.kind === "archivo") {
        const link = (map, dir) => {
          for (const p of map?.keys() ?? []) {
            if (nodes.size >= max) break;
            const other = node(p, p.split("/").pop(), 0, "archivo", layer);
            if (other === id) continue;
            if (nodes.get(other).layer === layer) next.push(other);
            if (dir === "in") edge(other, id, "in");
            else edge(id, other, "out");
          }
        };
        if (direction !== "out") link(r.usedBy.get(n.path), "in");
        if (direction !== "in") link(r.uses.get(n.path), "out");
        continue;
      }
      if (direction !== "out") {
        for (const o of r.occ.get(n.name) ?? []) {
          if (nodes.size >= max) break;
          const s = enclosing(r.map, o.path, o.line, r.defs);
          const from = s ? node(o.path, s.n, s.l, s.k, layer) : node(o.path, o.path.split("/").pop(), 0, "archivo", layer);
          if (from === id) continue;
          if (nodes.get(from).layer === layer) next.push(from);
          edge(from, id, "in");
        }
      }
      if (direction !== "in") {
        const end = bodyEnd(r.map, n.path, n.line);
        for (const o of r.occByFile.get(n.path) ?? []) {
          if (o.line < n.line || o.line >= end || o.name === n.name) continue;
          for (const d of r.nearest(r.defs.get(o.name) ?? [], n.path, (x) => x.path)) {
            if (nodes.size >= max) break;
            const to = node(d.path, o.name, d.line, d.kind, layer);
            if (to === id) continue;
            if (nodes.get(to).layer === layer) next.push(to);
            edge(id, to, "out");
          }
        }
      }
    }
    frontier = [...new Set(next)];
  }
  return {
    name,
    starts: starts.map((d) => ({ path: d.path, line: d.line, kind: d.kind })),
    direction,
    layers: steps,
    limited: nodes.size >= max,
    nodes: [...nodes.values()],
    edges: [...edges.values()],
  };
}

/**
 * Definiciones para buscar desde la Galaxia (las que unen primero).
 * @param {string} root
 * @param {string} q
 */
export function findSymbols(root, q, max = 30) {
  const map = buildMap(root);
  const needle = String(q ?? "").toLowerCase();
  if (!needle) return [];
  const out = [];
  for (const [p, f] of Object.entries(map.files))
    for (const s of f.symbols) {
      if (NOT_LINKING.test(s.k) || !s.n.toLowerCase().includes(needle)) continue;
      out.push({ name: s.n, path: p, line: s.l, kind: s.k, exact: s.n.toLowerCase() === needle });
    }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact) || a.name.length - b.name.length || a.path.localeCompare(b.path)).slice(0, max);
}

/**
 * Los archivos del mapa, para el árbol de Explorar (sin leerlos: solo lo que ya sabe el mapa).
 * @param {string} root
 */
export function mapFiles(root) {
  const map = buildMap(root);
  return Object.entries(map.files)
    .map(([path, f]) => ({ path, kind: f.kind, lines: f.lines, symbols: f.symbols.length }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Las definiciones más nombradas en el proyecto: para arrancar la Galaxia sin tener que buscar.
 * @param {string} root
 */
export function popularSymbols(root, max = 12) {
  const r = relationsOf(root);
  return [...r.occ]
    .map(([name, list]) => ({ name, uses: new Set(list.map((o) => o.path)).size, def: r.defs.get(name)?.[0] }))
    .filter((x) => x.def)
    .sort((a, b) => b.uses - a.uses)
    .slice(0, max)
    .map((x) => ({ name: x.name, path: x.def.path, line: x.def.line, kind: x.def.kind, uses: x.uses }));
}
