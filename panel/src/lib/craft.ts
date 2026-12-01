/**
 * Qué equipo puede hacer un ítem del backlog, según el **oficio** que pide.
 *
 * Cada ítem dice su oficio en palabras («interfaz web», «pruebas», «redacción»): lo escribe el equipo Scrum, que no
 * sabe qué equipos tiene cada PC, o la persona al crear el ítem. Acá se compara con lo que se sabe de cada equipo
 * instalado —su nombre, su descripción y sus roles— y se ordenan los que coinciden. Es una **sugerencia**: la persona
 * elige con qué equipo lanza. Si ninguno coincide no se sugiere nada (no se adivina).
 *
 * Sin IA y sin datos de ningún proyecto: compara palabras (sin acentos, sin plurales) y conoce unas pocas
 * equivalencias de uso común entre castellano e inglés. Es código puro: lo usan Pisos y «Nueva sesión».
 */

/** Lo que hace falta saber de un equipo para compararlo. */
export type CraftTeam = { name: string; description?: string | null; /** sus roles y lo que hace cada uno */ about?: string | null; core?: boolean; error?: string };

/** Palabras que no dicen nada del oficio. */
const STOP = new Set(["de", "del", "la", "el", "los", "las", "y", "e", "o", "en", "con", "para", "por", "un", "una", "que", "a", "al", "the", "of", "and", "for", "to", "in", "with", "equipo", "team", "trabajo", "work", "tarea", "task", "hace", "rol", "role"]);

/**
 * Palabras que nombran el mismo tipo de trabajo, en castellano y en inglés. Una palabra puede estar en más de un
 * grupo («fullstack» hace interfaz y servidor). Van ya normalizadas (ver `norm`).
 */
const SAME = [
  ["interfaz", "interface", "frontend", "front", "ui", "web", "pantalla", "screen", "fullstack"],
  ["backend", "back", "servidor", "server", "api", "servicio", "service", "fullstack"],
  ["plataforma", "platform", "infraestructura", "infrastructure", "infra", "devops", "despliegue", "deploy", "deployment", "operacion", "operation", "ops"],
  ["prueba", "test", "testing", "calidad", "quality", "qa", "e2e", "tester"],
  ["dato", "data", "analitica", "analytic", "reporte", "report", "bi"],
  ["diseno", "design", "ux", "disenador", "designer"],
  ["movil", "mobile", "celular", "android", "io"],
  ["documentacion", "documentation", "doc", "redaccion", "writing", "contenido", "content", "redactor", "writer"],
  ["seguridad", "security"],
  ["marketing", "campana", "campaign", "comunicacion", "communication"],
  ["finanza", "finance", "contable", "accounting", "contabilidad"],
  ["legal", "legale", "contrato", "contract", "juridico"],
];
const GROUPS = new Map<string, number[]>();
SAME.forEach((words, i) => words.forEach((w) => GROUPS.set(w, [...(GROUPS.get(w) ?? []), i])));

/** Una palabra, para comparar: minúsculas, sin acentos y sin la «s» del plural. */
function norm(word: string): string {
  const w = word.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w;
}

function words(text: string | null | undefined): string[] {
  return (String(text ?? "").match(/[\p{L}\p{N}]+/gu) ?? []).map(norm).filter((w) => w.length >= 2 && !STOP.has(w));
}

/** ¿Dos palabras nombran lo mismo? Iguales, del mismo grupo, o una empieza con la otra («prueba» / «pruebas e2e»). */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  const ga = GROUPS.get(a);
  const gb = GROUPS.get(b);
  if (ga && gb && ga.some((g) => gb.includes(g))) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 5 && long.startsWith(short);
}

/**
 * Los equipos que pueden hacer un ítem de ese oficio, del que más coincide al que menos. Vacío: ninguno coincide (o
 * el ítem no dice su oficio). No cuenta los equipos que vienen con opensoma (scrum ordena el trabajo, no lo hace) ni
 * los que no se pueden leer.
 */
export function teamsForCraft(craft: string | null | undefined, teams: CraftTeam[]): string[] {
  const wanted = [...new Set(words(craft))];
  if (!wanted.length) return [];
  const scored: { name: string; score: number }[] = [];
  for (const t of teams) {
    if (t.core || t.error) continue;
    // El nombre pesa más que la descripción, y la descripción más que lo que dicen sus roles
    const parts: [string[], number][] = [
      [words(t.name), 4],
      [words(t.description), 2],
      [words(t.about), 1],
    ];
    let score = 0;
    for (const w of wanted) score += Math.max(0, ...parts.map(([list, weight]) => (list.some((x) => same(w, x)) ? weight : 0)));
    if (score > 0) scored.push({ name: t.name, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.name);
}

/** El equipo que se sugiere para ese oficio: el que más coincide; null si ninguno coincide. */
export function teamForCraft(craft: string | null | undefined, teams: CraftTeam[]): string | null {
  return teamsForCraft(craft, teams)[0] ?? null;
}
