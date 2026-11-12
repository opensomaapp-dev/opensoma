import { buildMap, usageList } from "./index.mjs";

/**
 * Qué toca un cambio: a partir del diff de una tarea y del mapa del proyecto, qué definiciones cambiaron (funciones,
 * clases, métodos; secciones de un documento), quién las usa en el resto del proyecto y qué pruebas están
 * relacionadas. Se lo da opensoma al revisor, al tester y al dev que vuelve con cambios pedidos, para que no tengan
 * que explorar el proyecto para entender el alcance.
 */

/**
 * Archivos de un diff unificado y las líneas que cambiaron en cada uno (números del archivo nuevo).
 * @returns {{ path: string, lines: number[], added: boolean, deleted: boolean }[]}
 */
export function parseDiff(diff) {
  const files = [];
  let cur = null;
  let from = null;
  let line = 0;
  const clean = (p) => p.replace(/^[ab]\//, "").replace(/\\/g, "/").trim();
  for (const raw of String(diff ?? "").split(/\r?\n/)) {
    if (raw.startsWith("diff --git ")) {
      cur = null;
      from = null;
      continue;
    }
    if (raw.startsWith("--- ")) {
      from = clean(raw.slice(4));
      continue;
    }
    if (raw.startsWith("+++ ")) {
      const to = clean(raw.slice(4));
      // Borrado: va a /dev/null (el nombre es el de antes). Nuevo: viene de /dev/null
      if (to === "/dev/null") {
        files.push({ path: from, lines: [], added: false, deleted: true });
        cur = null;
      } else {
        cur = { path: to, lines: [], added: from === "/dev/null", deleted: false };
        files.push(cur);
      }
      continue;
    }
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (!cur) continue;
    if (raw.startsWith("+")) {
      if (!cur.lines.includes(line)) cur.lines.push(line);
      line++;
    }
    // Algo borrado en esta posición: cuenta como cambio de la definición que la contiene
    else if (raw.startsWith("-")) {
      if (!cur.lines.includes(line)) cur.lines.push(line);
    } else if (!raw.startsWith("\\")) line++;
  }
  return files;
}

const TEST = /(^|\/)(tests?|__tests__|spec|specs|e2e)(\/|$)|[._-](test|spec|it)\.[a-z]+$|(Test|Tests|IT|Spec)\.[a-z]+$/;
const isTest = (p) => TEST.test(p);
// Un nombre de Java se usa en Java o Kotlin, no en un .ts que se llama igual: los usos se buscan en la misma familia
const FAMILIES = [["java", "kotlin", "scala"], ["ts", "js", "vue", "svelte"], ["py"], ["cs"], ["go"], ["rust"], ["php"], ["ruby"], ["swift"], ["dart"], ["c", "cpp"]];
const familyOf = (lang) => new Set(FAMILIES.find((f) => f.includes(lang)) ?? [lang]);
const base = (p) => p.split("/").pop().replace(/\.[^.]+$/, "").replace(/([._-](test|spec|it))$|(Tests?|IT|Spec)$/i, "").toLowerCase();

/**
 * @param {string} root  carpeta donde está el cambio (el proyecto o la copia de la tarea)
 * @param {string} diff  diff unificado de la tarea
 * @returns {{ files: { path: string, added: boolean, deleted: boolean, changed: { name: string, kind: string, line: number, uses: { path: string, line: number }[] }[] }[], tests: string[] }}
 */
export function changeImpact(root, diff, { maxSymbols = 15, maxUses = 6 } = {}) {
  // Primero el código de producción (el que se usa desde otros lados); las pruebas que cambiaron, al final
  const files = parseDiff(diff)
    .filter((f) => !/(^|\/)\.opensoma\//.test(f.path))
    .sort((a, b) => Number(isTest(a.path)) - Number(isTest(b.path)));
  if (!files.length) return { files: [], tests: [] };
  const map = buildMap(root);
  const cache = new Map();
  const out = [];
  const tests = new Set();
  let budget = maxSymbols;
  for (const f of files) {
    const entry = map.files[f.path];
    if (isTest(f.path)) {
      tests.add(f.path);
      continue;
    }
    const syms = entry?.symbols ?? [];
    // La definición que contiene cada línea cambiada: desde su línea hasta la de la siguiente
    const changed = [];
    for (let i = 0; i < syms.length; i++) {
      const from = syms[i].l;
      const to = syms[i + 1]?.l ?? Infinity;
      if (f.added || f.lines.some((l) => l >= from && l < to)) changed.push(syms[i]);
    }
    const items = [];
    for (const s of changed) {
      // Los títulos de un documento no «se usan» en otros archivos: se listan sin buscar usos
      const isDoc = s.k.startsWith("título") || s.k === "clave" || entry.kind !== "código";
      const uses = !isDoc && budget-- > 0 ? usageList(root, map, s.n, { max: maxUses + 1, exclude: f.path, cache, langs: familyOf(entry.lang) }) : [];
      for (const u of uses) if (isTest(u.path)) tests.add(u.path);
      items.push({ name: s.n, kind: s.k, line: s.l, uses: uses.map((u) => ({ path: u.path, line: u.line })) });
    }
    out.push({ path: f.path, added: f.added, deleted: f.deleted, changed: items });
    // Pruebas por nombre: UserService.java → UserServiceTest.java, login-form.test.tsx…
    const b = base(f.path);
    if (b.length >= 3 && !isTest(f.path)) for (const p of Object.keys(map.files)) if (isTest(p) && base(p) === b) tests.add(p);
  }
  return { files: out, tests: [...tests].sort() };
}

/** El impacto como texto para el paso (compacto: archivos, qué cambió, quién lo usa y las pruebas). */
export function formatImpact(impact, { maxChars = 4000 } = {}) {
  if (!impact.files.length) return [];
  const lines = [];
  for (const f of impact.files) {
    if (f.deleted) {
      lines.push(`- \`${f.path}\`: borrado`);
      continue;
    }
    const what = f.changed.map((c) => `\`${c.name}\` (${c.line})`);
    lines.push(`- \`${f.path}\`${f.added ? " (nuevo)" : ""}${what.length ? `: ${what.slice(0, 8).join(", ")}${what.length > 8 ? `, y ${what.length - 8} más` : ""}` : ""}`);
    for (const c of f.changed) {
      if (!c.uses.length) continue;
      // Agrupado por archivo: «UserService.java:54,71»
      const byFile = new Map();
      for (const u of c.uses) byFile.set(u.path, [...(byFile.get(u.path) ?? []), u.line]);
      const shown = [...byFile].slice(0, 4).map(([p, ls]) => `${p}:${ls.join(",")}`);
      lines.push(`  - \`${c.name}\` lo usan: ${shown.join(" · ")}${byFile.size > 4 || c.uses.length > 6 ? " y más" : ""}`);
    }
  }
  // Las pruebas relacionadas van siempre (son lo que más le sirve al tester); el tope recorta los archivos
  const testsLine = impact.tests.length
    ? `- Pruebas relacionadas (cambiadas o que usan lo cambiado): ${impact.tests.slice(0, 12).map((t) => `\`${t}\``).join(", ")}${impact.tests.length > 12 ? " y más" : ""}`
    : null;
  const room = maxChars - (testsLine?.length ?? 0);
  const kept = [];
  let size = 0;
  for (const l of lines) {
    if (size + l.length > room) {
      kept.push("- … (el cambio es grande: el resto se ve con `donde_se_usa`)");
      break;
    }
    kept.push(l);
    size += l.length + 1;
  }
  return testsLine ? [...kept, testsLine] : kept;
}
