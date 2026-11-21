// Copiado de panel/src/lib/office/demo.ts por scripts/copy-office.mjs: no editar acá.
/**
 * Sesión de demostración para la Oficina: un equipo inventado que planifica, toma tareas del pizarrón, se las pasa,
 * se las devuelve, consulta, se queda sin cupo, trabaja en paralelo, pide aprobación y entrega. Sirve para mostrar
 * opensoma sin un proyecto real y para probar cada flujo de `docs/es/arquitectura/oficina/FLUJOS.md`. No toca nada: son eventos en memoria con el
 * mismo formato y en el mismo orden que los escribe el motor en `events.jsonl` (por ejemplo, `handoff` solo para las
 * devoluciones: el pase normal de un rol al siguiente es «terminó uno, empezó el otro en la misma tarea»).
 */
import type { OfficeEvent, OfficeRunInput } from "./engine";

export const DEMO_ID = "demo";

/** El mazo de un agente de la demo: lo mismo que el panel lee del equipo para una sesión de verdad (`cards-fs.ts`). */
export type DemoDeck = {
  description: string;
  base: string | null;
  access: "read-only" | "write";
  tool: string;
  model: string | null;
  fallback: string[];
  skills: { id: string; name: string; description: string }[];
  mcp: { id: string; title: string; description: string; remote: boolean }[];
};

const skill = (id: string, name: string, description: string) => ({ id, name, description });
const item = (id: string, title: string, description: string, remote = true) => ({ id, title, description, remote });
const NOTION = item("notion", "Notion", "Leer especificaciones, requisitos y documentación de Notion.");
const GITHUB = item("github", "GitHub", "Ver y abrir pull requests, ramas e incidencias del repositorio.");
const FIGMA = item("figma", "Figma", "Leer los diseños: pantallas, medidas, colores y textos.");
const POSTGRES = item("postgres", "PostgreSQL", "Consultar el esquema y los datos de la base de prueba.", false);
const PLAYWRIGHT = item("playwright", "Playwright", "Abrir la aplicación en un navegador y probarla como una persona.", false);

/** Qué le toca a cada tipo de rol de la demo (por cómo empieza su nombre; el primero que coincide). */
const DEMO_DECKS: [RegExp, Omit<DemoDeck, "tool" | "model" | "fallback">][] = [
  [/^(lider|tech-lead)/, { description: "Entiende el pedido, lo parte en tareas y las reparte.", base: "tech-lead", access: "read-only", skills: [skill("planificar", "Planificar en tareas", "Parte el pedido en tareas chicas, cada una con su criterio de aceptación y quién la hace."), skill("criterios-de-aceptacion", "Criterios de aceptación", "Escribe cómo se comprueba que cada tarea quedó bien.")], mcp: [NOTION] }],
  [/^analista/, { description: "Lee la especificación y aclara lo que falta.", base: "functional-analyst", access: "read-only", skills: [skill("analisis-funcional", "Análisis funcional", "Convierte el pedido en requisitos claros y detecta lo que quedó sin definir."), skill("criterios-de-aceptacion", "Criterios de aceptación", "Escribe cómo se comprueba que cada tarea quedó bien.")], mcp: [NOTION] }],
  [/^arquitecto/, { description: "Decide cómo se arma la solución.", base: "architect", access: "read-only", skills: [skill("diseno-de-modulos", "Diseño de módulos", "Define los módulos, sus límites y cómo se hablan entre sí."), skill("decisiones-de-arquitectura", "Decisiones de arquitectura", "Anota cada decisión con su porqué y lo que se descartó.")], mcp: [NOTION, GITHUB] }],
  [/^dev-backend/, { description: "Escribe el código del servidor.", base: "developer", access: "write", skills: [skill("pruebas-unitarias", "Pruebas unitarias", "Escribe la prueba de cada cambio antes de darlo por terminado, con los casos borde."), skill("diseno-de-api", "Diseño de API", "Rutas, errores y contratos claros y parejos en todo el servicio."), skill("manejo-de-errores", "Manejo de errores", "Ningún error se traga: se informa con un mensaje que sirve.")], mcp: [POSTGRES, GITHUB] }],
  [/^dev-frontend/, { description: "Escribe las pantallas.", base: "developer", access: "write", skills: [skill("componentes-accesibles", "Componentes accesibles", "Pantallas que se usan con teclado y lector de pantalla, con buen contraste."), skill("pruebas-de-pantalla", "Pruebas de pantalla", "Prueba cada pantalla como la usa una persona."), skill("estilos-del-sistema", "Estilos del sistema", "Usa los colores y medidas del sistema de diseño, sin valores sueltos.")], mcp: [FIGMA, PLAYWRIGHT] }],
  [/^dev-datos/, { description: "Se ocupa de la base de datos.", base: "developer", access: "write", skills: [skill("migraciones-seguras", "Migraciones seguras", "Cambios de esquema que se pueden aplicar y deshacer sin perder datos."), skill("consultas-rapidas", "Consultas rápidas", "Revisa el plan de cada consulta y sus índices.")], mcp: [POSTGRES] }],
  [/^dev-mobile/, { description: "Escribe la app del celular.", base: "developer", access: "write", skills: [skill("pantallas-nativas", "Pantallas nativas", "Pantallas que se sienten del teléfono: gestos, teclado y modo oscuro."), skill("pruebas-en-emulador", "Pruebas en emulador", "Prueba cada cambio en el emulador antes de entregarlo.")], mcp: [FIGMA] }],
  [/^tester/, { description: "Prueba lo que hicieron los demás.", base: "tester", access: "read-only", skills: [skill("casos-de-prueba", "Casos de prueba", "Arma los casos a partir de los criterios de aceptación, con los bordes."), skill("pruebas-de-regresion", "Pruebas de regresión", "Comprueba que lo que ya andaba siga andando.")], mcp: [PLAYWRIGHT] }],
  [/^revisor/, { description: "Revisa el código antes de darlo por bueno.", base: "reviewer", access: "read-only", skills: [skill("revision-de-codigo", "Revisión de código", "Lee el cambio entero buscando errores, lo que falta probar y lo que se puede simplificar."), skill("revision-de-seguridad", "Revisión de seguridad", "Busca secretos a la vista, entradas sin validar y permisos de más.")], mcp: [GITHUB] }],
  [/^seguridad/, { description: "Busca agujeros de seguridad.", base: "security", access: "read-only", skills: [skill("revision-de-seguridad", "Revisión de seguridad", "Busca secretos a la vista, entradas sin validar y permisos de más."), skill("dependencias-al-dia", "Dependencias al día", "Revisa las librerías con fallas conocidas.")], mcp: [GITHUB] }],
  [/^devops/, { description: "Prepara dónde corre todo.", base: "devops", access: "write", skills: [skill("despliegue-sin-cortes", "Despliegue sin cortes", "Publica sin dejar el servicio caído y con vuelta atrás."), skill("monitoreo", "Monitoreo", "Deja a la vista lo que hay que mirar si algo falla.")], mcp: [GITHUB] }],
  [/^documentador/, { description: "Deja escrito cómo se usa lo nuevo.", base: "writer", access: "write", skills: [skill("documentacion-clara", "Documentación clara", "Explica lo nuevo con un ejemplo que se puede copiar y probar."), skill("notas-de-version", "Notas de versión", "Cuenta qué cambió para quien lo usa, sin jerga.")], mcp: [NOTION] }],
  [/^publicador/, { description: "Entrega el trabajo.", base: "publisher", access: "write", skills: [skill("pull-request-prolijo", "Pull request prolijo", "Arma la entrega con qué cambió, por qué y cómo probarlo.")], mcp: [GITHUB] }],
];
const deckOf = (role: string) => DEMO_DECKS.find(([re]) => re.test(role))?.[1] ?? null;

/** Los mazos de los agentes de la demo (inventados, con el formato de los de verdad), para sus fichas y sus cartas. */
export function demoCards(roles: { id: string; tool: string | null }[]): Record<string, DemoDeck> {
  const out: Record<string, DemoDeck> = {};
  for (const r of roles) {
    const d = deckOf(r.id);
    if (d) out[r.id] = { ...d, tool: r.tool ?? "claude-code", model: null, fallback: ["claude-code", "codex"].filter((t) => t !== r.tool).slice(0, 1) };
  }
  return out;
}

/**
 * Lo que hace un agente de la demo al usar una de sus cartas, como lo informaría su herramienta: una vez un poder
 * («Skill <id>») y la siguiente un objeto (`mcp__<id>__…`), según `n` (el número de su paso).
 */
function cardAct(role: string, n: number): string | null {
  const d = deckOf(role);
  if (!d) return null;
  if (n % 2 && d.mcp.length) return `mcp__${d.mcp[n % d.mcp.length].id}__consultar`;
  return d.skills.length ? `Skill ${d.skills[n % d.skills.length].id}` : null;
}

export function demoRun(start = Date.parse("2026-01-01T10:00:00Z")): { run: OfficeRunInput; events: OfficeEvent[] } {
  const roles = [
    { id: "lider", tool: "claude-code" },
    { id: "dev-backend", tool: "codex" },
    { id: "dev-frontend", tool: "cursor" },
    { id: "tester", tool: "opencode" },
    { id: "revisor", tool: "kiro" },
    { id: "documentador", tool: "copilot" },
    { id: "publicador", tool: "claude-code" },
  ];
  let clock = start;
  const events: OfficeEvent[] = [];
  // Los segundos de abajo se estiran ×15: con el ritmo comprimido de «Repetir», la demo dura un par de minutos
  const at = (sec: number) => {
    clock += sec * 15_000;
    return new Date(clock).toISOString();
  };
  const ev = (sec: number, e: Omit<OfficeEvent, "at">) => events.push({ ...e, at: at(sec) } as OfficeEvent);
  let n = 0;
  /** Un paso completo de un rol: arranca, cuenta lo que hace y termina. Devuelve su número. */
  const work = (role: string, tool: string, task: string | null, acts: string[], ok = true) => {
    const step = ++n;
    ev(3, { type: "step_started", step, role, tool, task, label: task ?? "Planificar" });
    const card = cardAct(role, step);
    if (card) ev(2, { type: "activity", step, role, task, kind: "tool", text: card });
    for (const text of acts) ev(6, { type: "activity", step, role, task, kind: "tool", text });
    ev(4, { type: "step_finished", step, role, task, ok, result: ok ? "ok" : null, error: ok ? null : "No pudo" });
    return step;
  };
  /** La tarea pasa a «En curso»: opensoma prepara su copia y arranca el paso del rol (que queda abierto). */
  const take = (task: string, title: string, role: string, tool: string, label = task) => {
    ev(2, { type: "task", task, title, status: "running" });
    ev(1, { type: "task_phase", task, phase: "preparando" });
    const step = ++n;
    ev(3, { type: "step_started", step, role, tool, task, label });
    const card = cardAct(role, step);
    if (card) ev(2, { type: "activity", step, role, task, kind: "tool", text: card });
    return step;
  };

  // F1 · Arranque: Vos deja la orden (con su especificación) en la mesa
  ev(0, { type: "run_started", order: "Alta de clientes con validación de documento", spec: { kind: "notion", value: "https://notion.so/alta" } });
  // F2 · Planificación en la mesa (el líder), con una pregunta al revisor (F9: reunión en la mesa)
  const p1 = ++n;
  ev(3, { type: "step_started", step: p1, role: "lider", tool: "claude-code", task: null, label: "Planificar" });
  ev(3, { type: "activity", step: p1, role: "lider", task: null, kind: "tool", text: "mcp__notion__consultar alta de clientes" });
  ev(6, { type: "activity", step: p1, role: "lider", task: null, kind: "tool", text: "Lee specs/alta-clientes.md" });
  ev(3, { type: "activity", step: p1, role: "lider", task: null, kind: "tool", text: "Skill planificar" });
  ev(4, { type: "question", from: "lider", to: "revisor", task: null, text: "¿Los pasaportes se validan contra el país de emisión?" });
  ev(5, { type: "answer", from: "revisor", to: "lider", task: null, text: "Sí, siempre con el país de emisión" });
  ev(4, { type: "activity", step: p1, role: "lider", task: null, kind: "tool", text: "Crea las tareas en el tablero" });
  // F3 · Pega las tareas en el pizarrón
  for (const [id, title, role] of [
    ["TASK-1", "API de alta", "dev-backend"],
    ["TASK-2", "Formulario de alta", "dev-frontend"],
    ["TASK-3", "Validar pasaportes", "dev-backend"],
    ["TASK-4", "Manual de uso", "documentador"],
  ])
    ev(1, { type: "task", task: id, title, status: "pending", role });
  ev(4, { type: "step_finished", step: p1, role: "lider", task: null, ok: true });

  // F5: cada uno toma su tarea del pizarrón (el backend tiene dos: la segunda la hace una copia en paralelo)
  const s1 = take("TASK-1", "API de alta", "dev-backend", "codex");
  const s2 = take("TASK-2", "Formulario de alta", "dev-frontend", "cursor");
  const s3 = take("TASK-3", "Validar pasaportes", "dev-backend", "codex");
  ev(5, { type: "activity", step: s1, role: "dev-backend", task: "TASK-1", kind: "tool", text: "Edita src/clientes/alta.ts" });
  ev(4, { type: "activity", step: s2, role: "dev-frontend", task: "TASK-2", kind: "tool", text: "Edita web/AltaCliente.tsx" });
  ev(4, { type: "activity", step: s3, role: "dev-backend", task: "TASK-3", kind: "tool", text: "Lee la norma de pasaportes" });
  ev(3, { type: "activity", step: s3, role: "dev-backend", task: "TASK-3", kind: "tool", text: "Edita src/clientes/documento.ts" });
  ev(3, { type: "activity", step: s2, role: "dev-frontend", task: "TASK-2", kind: "tool", text: "Lee src/clientes/tipos.ts" });
  // El frontend y el backend cambian el mismo archivo: el mapa del código de la mesa lo marca en rojo
  ev(3, { type: "activity", step: s2, role: "dev-frontend", task: "TASK-2", kind: "tool", text: "Edita src/clientes/tipos.ts" });
  // Una consulta para vos
  ev(5, { type: "person_question", id: "q1", from: "dev-backend", task: "TASK-1", text: "¿El documento acepta pasaportes extranjeros?" });
  ev(8, { type: "activity", step: s2, role: "dev-frontend", task: "TASK-2", kind: "tool", text: "Corre las pruebas del formulario" });
  ev(8, { type: "person_answer", id: "q1", to: "dev-backend", task: "TASK-1", via: "panel", text: "Sí, con país de emisión" });
  ev(5, { type: "activity", step: s1, role: "dev-backend", task: "TASK-1", kind: "tool", text: "Suma el país de emisión" });
  ev(2, { type: "activity", step: s1, role: "dev-backend", task: "TASK-1", kind: "tool", text: "Edita src/clientes/tipos.ts" });
  ev(3, { type: "activity", step: s1, role: "dev-backend", task: "TASK-1", kind: "tool", text: "Lee src/clientes/repositorio.ts" });
  // Otra oficina te pide algo: te llama por la pantalla de la sala de reuniones (videollamada), tu Vos atiende con quien
  // lidera y charlan por la ventanita; más abajo se le responde y se corta
  ev(3, { type: "office_visit", id: "v1", from: "Frontend", text: "¿Qué contesta el alta si el documento ya existe?" });
  ev(9, { type: "office_visit_msg", id: "v1", text: "Es para mostrar el error en el formulario de alta", mine: false });
  ev(6, { type: "office_visit_msg", id: "v1", text: "Lo vemos con el backend y te digo", mine: true });
  // Sin cupo: el frontend sigue con otra herramienta
  ev(5, { type: "tool_limit", tool: "cursor", role: "dev-frontend", task: "TASK-2", until: "", message: "Sin cupo", next: "claude-code" });
  ev(1, { type: "step_finished", step: s2, role: "dev-frontend", task: "TASK-2", ok: false, cut: true });
  const s2b = ++n;
  ev(2, { type: "step_started", step: s2b, role: "dev-frontend", tool: "claude-code", task: "TASK-2", label: "TASK-2", fallback: true });
  ev(6, { type: "activity", step: s2b, role: "dev-frontend", task: "TASK-2", kind: "tool", text: "Termina la validación en pantalla" });

  // F7: el backend termina TASK-1 y se la pasa al tester
  ev(5, { type: "step_finished", step: s1, role: "dev-backend", task: "TASK-1", ok: true });
  work("tester", "opencode", "TASK-1", ["Prueba alta con DNI", "Prueba alta con pasaporte"]);
  // F11 + la máquina de café: el documentador se queda sin cupo antes de su turno y duerme en su base; como espera
  // mucho, va por un café y vuelve. Cuando le toca el cierre, ya se renovó
  ev(2, { type: "waiting_limit", role: "documentador", task: null, tools: ["copilot"], until: new Date(clock + 60 * 15_000).toISOString() });
  // F7: la copia del backend termina TASK-3 y se la pasa al revisor (y se desvanece)
  ev(2, { type: "step_finished", step: s3, role: "dev-backend", task: "TASK-3", ok: true });
  // F8: el revisor de TASK-1 pide cambios y se la devuelve al backend
  work("revisor", "kiro", "TASK-1", ["Revisa el cambio de TASK-1"]);
  ev(1, { type: "handoff", task: "TASK-1", from: "revisor", to: "dev-backend", when: "changes_requested", attempt: 1, text: "Falta validar el país de emisión del pasaporte" });
  // F11: el backend se queda sin cupo en Codex y el rescate le trae otra herramienta (el dron)
  const r1 = ++n;
  ev(3, { type: "step_started", step: r1, role: "dev-backend", tool: "codex", task: "TASK-1", label: "TASK-1" });
  ev(4, { type: "tool_limit", tool: "codex", role: "dev-backend", task: "TASK-1", until: "", message: "Sin cupo", next: null });
  ev(1, { type: "tool_rescue", role: "dev-backend", task: "TASK-1", reason: "sin cupo", tools: ["claude-code"], next: "claude-code", model: null });
  ev(1, { type: "step_finished", step: r1, role: "dev-backend", task: "TASK-1", ok: false, cut: true });
  work("dev-backend", "claude-code", "TASK-1", ["Valida el país de emisión"]);
  // (se le responde a la otra oficina: se lo dicen por la pantalla, se despiden y se corta)
  ev(1, { type: "office_visit_msg", id: "v1", text: "¿Lo tienen? Lo necesitamos hoy", mine: false });
  ev(5, { type: "office_visit_done", id: "v1", from: "Frontend", text: "Un 409 con el id del cliente que ya está" });
  work("revisor", "kiro", "TASK-3", ["Revisa la validación de pasaportes"]);
  work("revisor", "kiro", "TASK-1", ["Vuelve a revisar TASK-1"]);
  // F13 + F8: al integrar (en el rack) la verificación falla y el dron trae la devolución
  ev(2, { type: "task_phase", task: "TASK-1", phase: "integrando" });
  ev(2, { type: "verify_started", task: "TASK-1", command: "npm test" });
  ev(4, { type: "verify", task: "TASK-1", ok: false, command: "npm test", output: "✔ alta con pasaporte válido\n✖ alta con pasaporte vencido\n✖ rechaza país sin convenio\n\n14 pruebas · 12 pasaron · 2 fallaron", durationMs: 9000 });
  ev(1, { type: "handoff", task: "TASK-1", from: "verificación", to: "dev-backend", when: "tests_fallan", attempt: 2, text: "2 pruebas fallan: alta con pasaporte vencido" });
  // F19: consumo alto
  ev(2, { type: "consumption_alert", kind: "tarea_cara", step: n, role: "dev-backend", task: "TASK-1", tool: "claude-code", text: "TASK-1 ya consumió el triple de lo que suele costar una tarea" });
  // F9: arbitraje (el revisor y el backend no se ponen de acuerdo): decide el líder en la mesa
  ev(2, { type: "question", from: "opensoma", to: "lider", task: "TASK-1", text: "revisor y dev-backend no se ponen de acuerdo en TASK-1: ¿qué hace falta para cerrarla?" });
  ev(6, { type: "answer", from: "lider", to: "dev-backend", task: "TASK-1", text: "Alcanza con rechazar los vencidos; el resto va como mejora" });
  // Y una que hace tu oficina: el frontend le pide algo a Diseño y espera su respuesta por videollamada
  ev(2, { type: "office_visit", id: "v2", from: "Diseño", hue: 300, dir: "out", roles: ["dev-frontend"], text: "¿Tienen el ícono de pasaporte para el formulario?" });
  ev(8, { type: "office_visit_msg", id: "v2", text: "¿En SVG o PNG?", mine: false });
  ev(5, { type: "office_visit_msg", id: "v2", text: "SVG, de 24 px", mine: true });
  ev(7, { type: "office_visit_done", id: "v2", from: "Diseño", text: "Está en assets/iconos/pasaporte.svg" });
  // Y una que no atienden: el backend llama a QA, QA corta, y acá se avisa que intente más tarde
  ev(6, { type: "office_visit", id: "v3", from: "QA", hue: 150, dir: "out", roles: ["dev-backend"], text: "¿Nos pasan los datos de prueba del alta?" });
  ev(7, { type: "office_visit_busy", id: "v3", from: "QA" });
  // F21: tomás el control del paso del backend un rato
  const r2 = ++n;
  ev(3, { type: "step_started", step: r2, role: "dev-backend", tool: "claude-code", task: "TASK-1", label: "TASK-1" });
  ev(3, { type: "step_handoff", step: r2, role: "dev-backend", task: "TASK-1", tool: "claude-code" });
  ev(10, { type: "step_returned", step: r2, role: "dev-backend", task: "TASK-1", tool: "claude-code" });
  ev(4, { type: "activity", step: r2, role: "dev-backend", task: "TASK-1", kind: "tool", text: "Rechaza los pasaportes vencidos" });
  ev(4, { type: "step_finished", step: r2, role: "dev-backend", task: "TASK-1", ok: true });
  ev(2, { type: "task_phase", task: "TASK-1", phase: "integrando" });
  ev(1, { type: "merge_combined", task: "TASK-1", role: "dev-backend", files: ["README.md"] });
  ev(2, { type: "verify_started", task: "TASK-1", command: "npm test" });
  ev(4, { type: "verify", task: "TASK-1", ok: true, command: "npm test", output: "14 pruebas · 14 pasaron", durationMs: 9000 });
  // F14: hechas (el último que la tuvo lleva el cubo al pizarrón)
  ev(1, { type: "task", task: "TASK-1", title: "API de alta", status: "done" });
  ev(2, { type: "verify_started", task: "TASK-3", command: "npm test" });
  ev(3, { type: "verify", task: "TASK-3", ok: true, command: "npm test", output: "16 pruebas · 16 pasaron", durationMs: 6000 });
  ev(1, { type: "task", task: "TASK-3", title: "Validar pasaportes", status: "done" });
  ev(3, { type: "step_finished", step: s2b, role: "dev-frontend", task: "TASK-2", ok: true });
  work("tester", "opencode", "TASK-2", ["Prueba el formulario en el navegador"]);
  ev(1, { type: "task", task: "TASK-2", title: "Formulario de alta", status: "done" });
  // F4: un pedido tuyo (despacho): el dron decide quiénes intervienen
  ev(2, { type: "task", task: "TASK-5", title: "Mensaje de error más claro", status: "pending", role: "dev-frontend" });
  ev(1, { type: "dispatch_started", task: "TASK-5" });
  ev(4, { type: "dispatch", task: "TASK-5", route: ["dev-frontend", "revisor"], reason: "Es un cambio de texto en el formulario" });
  take("TASK-5", "Mensaje de error más claro", "dev-frontend", "claude-code");
  ev(5, { type: "step_finished", step: n, role: "dev-frontend", task: "TASK-5", ok: true });
  work("revisor", "kiro", "TASK-5", ["Revisa el texto"]);
  ev(1, { type: "task", task: "TASK-5", title: "Mensaje de error más claro", status: "done" });
  // F12: la verificación final (el dron da la vuelta)
  ev(2, { type: "verify_started", task: null, command: "npm test" });
  ev(6, { type: "verify", task: null, ok: true, command: "npm test", output: "21 pruebas · 21 pasaron", durationMs: 12000 });
  // F15: el cierre (el documentador junta lo de cada puesto)
  ev(2, { type: "close_task", role: "documentador", task: "TASK-4", created: false });
  const c1 = ++n;
  ev(2, { type: "step_started", step: c1, role: "documentador", tool: "copilot", task: null, label: "Cierre" });
  ev(8, { type: "activity", step: c1, role: "documentador", task: null, kind: "tool", text: "Escribe docs/alta-clientes.md" });
  ev(4, { type: "step_finished", step: c1, role: "documentador", task: null, ok: true });
  ev(1, { type: "close_task_done", role: "documentador", task: "TASK-4" });
  // F16: tu aprobación: primero pedís cambios (y le dejás una indicación, F20), después aprobás
  ev(3, { type: "gate", key: "final", message: "Revisá la entrega antes de publicarla" });
  ev(8, { type: "gate_resolved", key: "final", decision: "rejected", feedback: "Sumá un ejemplo con pasaporte al manual" });
  ev(2, { type: "guidance", to: "documentador", text: "Sumá un ejemplo con pasaporte al manual" });
  work("documentador", "copilot", null, ["Suma el ejemplo con pasaporte"]);
  ev(3, { type: "gate", key: "final", message: "Revisá la entrega antes de publicarla" });
  ev(8, { type: "gate_resolved", key: "final", decision: "approved" });
  // F17: la entrega sale por la ventana
  const e1 = ++n;
  ev(2, { type: "step_started", step: e1, role: "publicador", tool: "claude-code", task: null, label: "Entrega" });
  ev(5, { type: "deliverable", role: "publicador", value: "Pull request #42" });
  ev(3, { type: "step_finished", step: e1, role: "publicador", task: null, ok: true });
  // F18: el informe a la mesa y el festejo
  ev(2, { type: "report", path: "ENTREGA.md" });
  ev(1, { type: "run_status", status: "done", reason: "" });

  return {
    run: {
      id: DEMO_ID,
      order: "Demo · Alta de clientes con validación de documento",
      status: "running",
      roles,
      tasks: {},
      gate: null,
      pendingQuestions: 0,
      stages: { plan: ["lider"], close: ["documentador"], publish: ["publicador"] },
    },
    events,
  };
}

/**
 * La demo con un equipo grande (unos 50 agentes), para ver la Oficina con la cámara que se mueve y el minimapa
 * (`camera.ts`): tres planifican, muchos trabajan en paralelo y cada tarea pasa por quien prueba y quien revisa, con
 * algunas devoluciones, una consulta para vos, una herramienta sin cupo, la verificación de cada tarea, tu aprobación y
 * la entrega. Se arma con código: cada tarea es una cadena de pasos, y quien prueba o revisa toma la siguiente cuando
 * termina la anterior (no se pisan: así no aparecen copias en paralelo).
 */
export function demoBigRun(start = Date.parse("2026-01-01T10:00:00Z")): { run: OfficeRunInput; events: OfficeEvent[] } {
  const TOOLS = ["claude-code", "codex", "cursor", "kiro", "opencode", "copilot"];
  const plan = ["analista", "arquitecto", "tech-lead"];
  const areas: [string, number, string[]][] = [
    ["dev-backend", 8, ["Edita src/api/", "Corre las pruebas de la API", "Lee el contrato del servicio"]],
    ["dev-frontend", 8, ["Edita web/pantallas/", "Revisa los estilos", "Corre las pruebas de la pantalla"]],
    ["dev-datos", 4, ["Escribe la migración", "Lee el modelo de datos", "Prueba la consulta"]],
    ["dev-mobile", 4, ["Edita app/screens/", "Prueba en el emulador", "Lee la guía de diseño"]],
  ];
  const devs = areas.flatMap(([area, count, acts]) => Array.from({ length: count }, (_, i) => ({ role: `${area}-${i + 1}`, acts })));
  const testers = Array.from({ length: 8 }, (_, i) => `tester-${i + 1}`);
  const reviewers = Array.from({ length: 6 }, (_, i) => `revisor-${i + 1}`);
  const others = ["seguridad", "devops-1", "devops-2", "documentador-1", "documentador-2", "publicador"];
  const ids = [...plan, ...devs.map((d) => d.role), ...testers, ...reviewers, ...others];
  const roles = ids.map((id, i) => ({ id, tool: TOOLS[i % TOOLS.length] }));
  const toolOf = (role: string) => roles.find((r) => r.id === role)!.tool;

  // Cada evento con su segundo (de la sesión inventada); al final se ordenan y se les pone la hora
  const raw: { sec: number; n: number; e: Omit<OfficeEvent, "at"> }[] = [];
  const emit = (sec: number, e: Omit<OfficeEvent, "at">) => raw.push({ sec, n: raw.length, e });
  let n = 0;
  /** Un paso de un rol desde `t` durante `len` segundos, con lo que hace; devuelve cuándo termina. */
  const step = (t: number, role: string, task: string | null, len: number, acts: string[], label = task ?? "Planificar") => {
    const s = ++n;
    emit(t, { type: "step_started", step: s, role, tool: toolOf(role), task, label });
    const card = cardAct(role, s);
    if (card) emit(t + Math.min(0.6, len / 10), { type: "activity", step: s, role, task, kind: "tool", text: card });
    acts.forEach((text, i) => emit(t + ((i + 1) * len) / (acts.length + 1), { type: "activity", step: s, role, task, kind: "tool", text }));
    emit(t + len, { type: "step_finished", step: s, role, task, ok: true, result: "ok" });
    return t + len;
  };

  emit(0, { type: "run_started", order: "Demo · Plataforma de turnos (equipo grande)" });
  // Planificación: analista → arquitecto → tech lead, que pega las tareas en el pizarrón
  let t = step(1, "analista", null, 8, ["Lee la especificación", "Escribe los criterios"]);
  t = step(t + 1, "arquitecto", null, 8, ["Arma el diseño de los módulos", "Elige la base de datos"]);
  const tl = ++n;
  emit(t + 1, { type: "step_started", step: tl, role: "tech-lead", tool: toolOf("tech-lead"), task: null, label: "Planificar" });
  emit(t + 3, { type: "activity", step: tl, role: "tech-lead", task: null, kind: "tool", text: "Crea las tareas en el tablero" });
  const titles = ["Alta de turnos", "Agenda del profesional", "Recordatorios", "Pagos", "Cancelaciones", "Reportes", "Búsqueda", "Perfil", "Notificaciones", "Calendario", "Historial", "Permisos"];
  const tasks = devs.map((d, i) => ({ id: `TASK-${i + 1}`, title: `${titles[i % titles.length]} (${d.role.replace(/^dev-/, "").replace(/-\d+$/, "")})`, dev: d }));
  tasks.forEach((k, i) => emit(t + 4 + i * 0.1, { type: "task", task: k.id, title: k.title, status: "pending", role: k.dev.role }));
  t += 8;
  emit(t, { type: "step_finished", step: tl, role: "tech-lead", task: null, ok: true });

  // Cada tarea: el dev la toma, la prueba un tester, la revisa un revisor (a veces la devuelve) y se verifica
  const free: Record<string, number> = {};
  let end = t;
  tasks.forEach((k, i) => {
    const dev = k.dev.role;
    let at = t + 2 + (i % 8) * 1.5 + Math.floor(i / 8) * 0.5;
    emit(at, { type: "task", task: k.id, title: k.title, status: "running" });
    emit(at + 0.3, { type: "task_phase", task: k.id, phase: "preparando" });
    at = step(at + 1, dev, k.id, 14 + (i % 5) * 3, k.dev.acts);
    // Una consulta para vos y una herramienta sin cupo, en el medio
    if (i === 5) {
      emit(at - 8, { type: "person_question", id: "qg1", from: dev, task: k.id, text: "¿Los turnos se pueden pisar entre profesionales?" });
      emit(at + 30, { type: "person_answer", id: "qg1", to: dev, task: k.id, via: "panel", text: "No, cada profesional tiene su agenda" });
    }
    if (i === 13) emit(at - 6, { type: "tool_limit", tool: toolOf(dev), role: dev, task: k.id, until: "", message: "Sin cupo", next: null });
    const tester = testers[i % testers.length];
    at = step(Math.max(at + 1, free[tester] ?? 0), tester, k.id, 8, ["Corre las pruebas", "Prueba los casos borde"]);
    free[tester] = at + 1;
    const reviewer = reviewers[i % reviewers.length];
    const begin = Math.max(at + 1, free[reviewer] ?? 0);
    if (i % 5 === 2) {
      // Devolución: el revisor pide cambios y el dev corrige
      const r = ++n;
      emit(begin, { type: "step_started", step: r, role: reviewer, tool: toolOf(reviewer), task: k.id, label: k.id });
      emit(begin + 4, { type: "step_finished", step: r, role: reviewer, task: k.id, ok: true, result: "changes_requested" });
      emit(begin + 4, { type: "handoff", task: k.id, from: reviewer, to: dev, when: "changes_requested", attempt: 1, text: "Falta validar el caso sin turnos libres" });
      at = step(begin + 5, dev, k.id, 8, ["Corrige lo que pidió la revisión"]);
      at = step(at + 1, reviewer, k.id, 4, ["Vuelve a revisar"]);
    } else at = step(begin, reviewer, k.id, 5, ["Revisa el cambio"]);
    free[reviewer] = at + 1;
    // Se integra y se verifica en el rack
    emit(at + 1, { type: "task_phase", task: k.id, phase: "integrando" });
    emit(at + 2, { type: "verify_started", task: k.id, command: "npm test" });
    emit(at + 5, { type: "verify", task: k.id, ok: true, command: "npm test", output: `${40 + i} pruebas · ${40 + i} pasaron`, durationMs: 20_000 + i * 500 });
    emit(at + 6, { type: "task", task: k.id, title: k.title, status: "done" });
    end = Math.max(end, at + 6);
  });
  // Seguridad y devops al final, el cierre, la verificación final, tu aprobación y la entrega
  t = end + 2;
  step(t, "seguridad", null, 10, ["Revisa las dependencias", "Busca secretos en el código"], "Revisión de seguridad");
  step(t, "devops-1", null, 10, ["Prepara el despliegue"], "Despliegue");
  step(t + 1, "devops-2", null, 8, ["Revisa la infraestructura"], "Infraestructura");
  step(t + 6, "documentador-2", null, 6, ["Escribe las notas de la versión"], "Notas");
  t = step(t + 12, "documentador-1", null, 8, ["Escribe el manual"], "Cierre");
  emit(t + 1, { type: "verify_started", task: null, command: "npm test" });
  emit(t + 7, { type: "verify", task: null, ok: true, command: "npm test", output: "1.214 pruebas · 1.214 pasaron", durationMs: 90_000 });
  emit(t + 9, { type: "gate", key: "final", message: "Revisá la entrega antes de publicarla" });
  emit(t + 17, { type: "gate_resolved", key: "final", decision: "approved" });
  const e1 = ++n;
  emit(t + 18, { type: "step_started", step: e1, role: "publicador", tool: toolOf("publicador"), task: null, label: "Entrega" });
  emit(t + 22, { type: "deliverable", role: "publicador", value: "Pull request #128" });
  emit(t + 24, { type: "step_finished", step: e1, role: "publicador", task: null, ok: true });
  emit(t + 26, { type: "report", path: "ENTREGA.md" });
  emit(t + 27, { type: "run_status", status: "done", reason: "" });

  raw.sort((a, b) => a.sec - b.sec || a.n - b.n);
  const events = raw.map(({ sec, e }) => ({ ...e, at: new Date(start + sec * 15_000).toISOString() }) as OfficeEvent);
  return {
    run: {
      id: DEMO_ID,
      order: "Demo · Plataforma de turnos (equipo grande)",
      status: "running",
      roles,
      tasks: {},
      gate: null,
      pendingQuestions: 0,
      stages: { plan, close: ["documentador-1"], publish: ["publicador"] },
    },
    events,
  };
}
