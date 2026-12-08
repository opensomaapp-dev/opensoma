import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runLevelPrompt, specBlock, specInline, taskPrompt } from "../src/run/prompts.mjs";

const base = {
  run: { id: "r1", order: "Alta", projectRoot: "/p", spec: null },
  role: { id: "dev", tool: "codex" },
  task: { id: "TASK-1" },
  taskText: "TASK-1 — Alta",
  diff: "",
  feedback: [],
  outcomes: [],
  cwd: "/p",
  askable: [],
};

test("tarea: el agente sabe que opensoma corre la verificación afuera (un sandbox que no deja correrla no es un pendiente)", () => {
  const p = taskPrompt({ ...base, verify: "node --test" });
  assert.match(p, /Verificación del proyecto: `node --test`\. El orquestador la corre después de tu paso, fuera de tu entorno/);
  assert.match(p, /no dejes por eso un criterio pendiente ni la tarea bloqueada/);
  assert.doesNotMatch(taskPrompt(base), /Verificación del proyecto/, "sin verify no se menciona");
});

test("planificación: los datos del proyecto salen de la especificación y lo que falta se pregunta antes de ejecutar", () => {
  const plan = { run: base.run, role: { id: "analista", tool: "codex", produces: ["spec"] }, feedback: [], outcomes: [], cwd: "/p" };
  const withPerson = runLevelPrompt({ ...plan, askable: ["tech-lead", "persona"] });
  assert.match(withPerson, /## Los datos del proyecto/);
  assert.match(withPerson, /los nombres y ejemplos que traen no son datos de este proyecto/);
  assert.match(withPerson, /preguntárselo a `persona` \(`RESULTADO: pregunta`\), todo junto y antes de que el equipo empiece/);
  // Si el equipo no deja consultar a la persona, no se le promete una pregunta que no puede hacer
  const alone = runLevelPrompt({ ...plan, askable: [] });
  assert.match(alone, /decilo en tu entrega como algo a definir/);
  assert.doesNotMatch(alone, /preguntárselo a `persona`/);
  // Quien ejecuta una tarea no recibe el bloque: a esa altura ya se preguntó
  assert.doesNotMatch(taskPrompt(base), /## Los datos del proyecto/);
});

test("lo que entrega el equipo no nombra al orquestador: cada paso lo pide y el encabezado ya no dice opensoma", () => {
  const p = taskPrompt(base);
  assert.match(p, /^# Sesión r1 — TASK-1/);
  assert.match(p, /## Lo que entregás es de la persona/);
  assert.match(p, /no nombres al orquestador.*ni "opensoma", ni el número de la sesión/);
  assert.doesNotMatch(p.split("## Lo que entregás")[0], /opensoma guarda|opensoma la corre/);
});

test("con la especificación ya pasada a specs/ en la sesión, los roles no vuelven a bajar Notion entero", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-spec-"));
  try {
    const spec = { kind: "notion", value: "https://app.notion.com/p/H5" };
    const role = { id: "tech-lead", mcp: ["notion"] };
    const run = { projectRoot: root, createdAt: new Date(Date.now() - 60_000).toISOString() };
    // El analista todavía no escribió nada: lee la fuente completa
    assert.match(specBlock(spec, role, run).join("\n"), /Leela completa/);
    mkdirSync(join(root, "specs/tarjetas"), { recursive: true });
    mkdirSync(join(root, "specs/fuentes"), { recursive: true });
    writeFileSync(join(root, "specs/fuentes/origen.md"), "x");
    writeFileSync(join(root, "specs/tarjetas/spec.md"), "# Tarjetas");
    // Una de otra sesión anterior no cuenta
    writeFileSync(join(root, "specs/tarjetas/viejo.md"), "# Viejo");
    const old = new Date(Date.now() - 3_600_000);
    utimesSync(join(root, "specs/tarjetas/viejo.md"), old, old);
    const text = specBlock(spec, role, run).join("\n");
    assert.doesNotMatch(text, /Leela completa/);
    assert.match(text, /specs\/tarjetas\/spec\.md/);
    assert.doesNotMatch(text, /fuentes|viejo/);
    // Nunca el árbol entero, pero sí la página puntual que specs/ enlaza (la ficha de un ítem), sin pedir permiso
    assert.match(text, /Nunca bajes el árbol entero de subpáginas/);
    assert.match(text, /una que `specs\/` enlaza, como la ficha de un ítem\): no hace falta pedir permiso/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("especificación con varios archivos: el equipo recibe todos (el pedido y el material) y uno solo se ve igual que antes", () => {
  const many = specBlock({ kind: "file", value: "specs/fuentes/PEDIDO.md\nspecs/fuentes/deck.md\r\n\n" }, base.role).join("\n");
  assert.match(many, /Son 2 archivos del proyecto: leelos todos/);
  assert.match(many, /- `specs\/fuentes\/PEDIDO\.md`\n- `specs\/fuentes\/deck\.md`/);
  const one = specBlock({ kind: "file", value: "docs/pedido.md" }, base.role).join("\n");
  assert.match(one, /Está en el archivo `docs\/pedido\.md` del proyecto\./);
  assert.equal(specInline({ kind: "file", value: "a.md\nb.pdf" }), "a.md, b.pdf");
});

test("el resultado: un id de tarea no es un resultado (RESULTADO: TASK-10 no es «task»), y manda el último que sea posible", async () => {
  const { parseResult } = await import("../src/run/prompts.mjs");
  assert.equal(parseResult("**RESULTADO:** TASK-10 aprobada\nRESULTADO: ok", ["changes_requested"]), "ok");
  assert.equal(parseResult("RESULTADO: changes_requested\nEn la nota: RESULTADO: TASK-7", ["changes_requested"]), "changes_requested");
  assert.equal(parseResult("RESULTADO: TASK-10", []), null, "solo un id: no respondió");
  assert.equal(parseResult("RESULTADO: otra_cosa", []), "otra_cosa", "lo desconocido se sigue viendo (y se le vuelve a preguntar)");
});

test("tarea: quien la hace recibe lo que ya le devolvieron en las otras tareas de la sesión (no repite el mismo defecto)", () => {
  const relato = "Voy a leer primero las instrucciones del rol. ".repeat(8);
  const run = {
    ...base.run,
    tasks: {
      "TASK-1": { title: "Alta", reviews: [{ from: "revisor", to: "dev", request: "NO: es de esta misma tarea" }] },
      "TASK-2": { title: "Baja", reviews: [{ from: "revisor", to: "dev", request: `${relato}\n## Revisión\n\nUsá los tokens del diseño, no valores a mano.` }] },
      "TASK-3": { title: "Listado", reviews: [{ from: "tester", to: "dev", request: "El componente no reenvía la referencia." }, { from: "revisor", to: "otro", request: "NO: es para otro rol" }] },
    },
  };
  const p = taskPrompt({ ...base, run });
  assert.match(p, /## Lo que ya te devolvieron en otras tareas de esta sesión/);
  assert.match(p, /ya te devolvieron trabajo 2 veces/);
  assert.match(p, /### TASK-2, devuelto por revisor\n\n## Revisión\n\nUsá los tokens del diseño/, "va el pedido, sin el relato de antes");
  assert.match(p, /### TASK-3, devuelto por tester\n\nEl componente no reenvía la referencia\./);
  assert.ok(p.indexOf("### TASK-3") < p.indexOf("### TASK-2"), "lo último, primero");
  assert.doesNotMatch(p, /NO: es/);
  assert.doesNotMatch(p, /Voy a leer primero/);
  // A quien revisa no le devolvieron nada: no recibe el bloque; y sin devoluciones tampoco
  assert.doesNotMatch(taskPrompt({ ...base, run, role: { id: "revisor", tool: "cursor" } }), /ya te devolvieron/);
  assert.doesNotMatch(taskPrompt(base), /ya te devolvieron/);
  // Con muchas, van las últimas seis
  const many = { ...base.run, tasks: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`TASK-${i + 2}`, { reviews: [{ from: "revisor", to: "dev", request: `pedido ${i + 2}` }] }])) };
  const pm = taskPrompt({ ...base, run: many });
  assert.match(pm, /10 veces\. Abajo están los últimos 6 pedidos/);
  assert.equal((pm.match(/^### TASK-/gm) ?? []).length, 6);
});

test("tarea: de una devolución que empieza por lo que está bien va el pedido, no los elogios", async () => {
  const { returnedBeforeBlock } = await import("../src/run/prompts.mjs");
  const request = `## Revisión de seguridad\n\n### Lo que está bien resuelto\n\n${"Todo validado con fallo cerrado. ".repeat(40)}\n\n### Qué corregir\n\n1. La ruta de imagen del mini-carrito se descarta en la validación.\n\n### Sugerencias (no bloquean)\n\n- Sacar el tipo forzado.`;
  const b = returnedBeforeBlock({ tasks: { "TASK-2": { reviews: [{ from: "seguridad", to: "dev", request }] } } }, { id: "TASK-1" }, { id: "dev" }).join("\n");
  assert.match(b, /### Qué corregir\n\n1\. La ruta de imagen del mini-carrito/);
  assert.doesNotMatch(b, /fallo cerrado|Sacar el tipo forzado/);
  // Si todo son elogios (no queda pedido), va entera: mejor de más que vacía
  const only = returnedBeforeBlock({ tasks: { "TASK-2": { reviews: [{ from: "seguridad", to: "dev", request: "## Lo que está bien\n\nFalta igual reenviar la referencia en el contenedor." }] } } }, { id: "TASK-1" }, { id: "dev" }).join("\n");
  assert.match(only, /reenviar la referencia/);
});

test("cada encargo marca qué tareas van después de esta: no se esperan, y quien revisa no devuelve por lo que les toca a ellas", () => {
  const run = {
    ...base.run,
    tasks: {
      "TASK-1": { title: "Armar la base", role: "dev", status: "running" },
      "TASK-2": { title: "Usar la base", role: "dev", status: "pending", waitingFor: ["TASK-1"] },
      "TASK-3": { title: "Armar el catálogo", role: "dev", status: "pending", waitingFor: ["TASK-2"] },
      "TASK-4": { title: "Otra cosa", role: "dev", status: "pending", waitingFor: [] },
    },
  };
  const task = { ...base.task, id: "TASK-1", role: "dev" };
  const owner = taskPrompt({ ...base, run, task, role: { ...base.role, id: "dev" } });
  assert.match(owner, /— Usar la base \([^)]*\*\*va después de esta\*\*\)/);
  assert.match(owner, /— Armar el catálogo \([^)]*\*\*va después de esta\*\*\)/, "también la que depende a través de otra");
  assert.doesNotMatch(owner, /— Otra cosa \([^)]*va después/);
  assert.match(owner, /no se las puede esperar/);
  assert.match(owner, /dejalo anotado y entregá/);
  assert.doesNotMatch(owner, /Si estás probando o revisando/);
  const tester = taskPrompt({ ...base, run, task, role: { ...base.role, id: "tester" } });
  assert.match(tester, /Si estás probando o revisando:\*\* que todavía no ande algo que hace una de esas tareas \*\*no es motivo para devolver esta\*\*/);
  // Sin tareas que dependan de esta, no se dice nada de eso
  assert.doesNotMatch(taskPrompt({ ...base, run, task: { ...task, id: "TASK-4" } }), /va después de esta/);
});

test("quien planifica: cada tarea se comprueba sola y a cada agente le toca el trabajo que dice su descripción", () => {
  const p = runLevelPrompt({
    run: base.run,
    role: { id: "tech-lead", tool: "codex", produces: ["tasks"] },
    feedback: [],
    outcomes: [],
    cwd: "/p",
    askable: [],
    producesTasks: true,
    taskRoles: [
      { id: "disenador", description: "Diseña cada pantalla antes de programarla", replicas: 1, after: [] },
      { id: "dev", description: "Construye las pantallas desde el diseño", replicas: 1, after: [] },
    ],
  });
  assert.match(p, /cada tarea se termina y se comprueba sola/);
  assert.match(p, /No le pongas un criterio de aceptación que recién se cumple cuando termine una tarea que viene después/);
  assert.match(p, /a cada agente, el trabajo que dice su descripción/);
  assert.match(p, /creá primero la tarea del primero y hacé que la del segundo dependa de ella/);
});

test("la tarea dice qué hacer y las instrucciones del agente cómo se entrega: una tarea que nombra menos no lo exime", () => {
  const task = { ...base.task, role: "dev" };
  const owner = taskPrompt({ ...base, task });
  assert.match(owner, /Si la tarea nombra menos que eso[^.]*entregá igual lo que piden tus instrucciones/);
  assert.doesNotMatch(owner, /contra lo que tus instrucciones piden de una entrega así/);
  assert.match(taskPrompt({ ...base, task, role: { ...base.role, id: "revisor" } }), /contra lo que tus instrucciones piden de una entrega así: si falta, devolvela/);
});

test("timeSpent: solo lo que pesa en el paso (dos minutos o más y el 15 % del paso), sumando lo repetido; si el tiempo estuvo repartido, nada", async () => {
  const { timeSpent, timeCapNudge } = await import("../src/run/prompts.mjs");
  const min = 60_000;
  const spread = Array.from({ length: 30 }, (_, i) => ({ at: i * min, kind: "tool", text: `Edit src/archivo-${String.fromCharCode(97 + i)}.ts` }));
  assert.deepEqual(timeSpent(spread, 30 * min), []);
  assert.doesNotMatch(timeCapNudge(30, spread, 30 * min), /se te fue/);
  assert.deepEqual(timeSpent([], 1), []);
  const loop = [
    { at: 0, kind: "tool", text: "Read README.md" },
    { at: 2 * min, kind: "tool", text: "until [ $(ls out | wc -l) -ge 21 ]; do sleep 10; done" },
    { at: 10 * min, kind: "text", text: "Sigo esperando" },
    { at: 11 * min, kind: "tool", text: "until [ $(ls out | wc -l) -ge 12 ]; do sleep 15; done" },
    { at: 19 * min, kind: "tool", text: "Read out/1.png" },
  ];
  const lines = timeSpent(loop, 20 * min);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^- 16 min \(2 veces\): `until /);
  // El aviso del tope nombra los minutos del paso y no pierde el pedido de siempre
  assert.match(timeCapNudge(45, loop, 20 * min), /tope de 45 minutos[\s\S]*mirá qué falta[\s\S]*- 16 min \(2 veces\)/);
});

test("el encargo de una tarea avisa que el paso tiene un tope de tiempo y que lo de alrededor va por el camino corto", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/run/prompts.mjs", import.meta.url), "utf8");
  assert.match(src, /El paso tiene un tope de tiempo: usalo en el trabajo de la tarea/);
});
