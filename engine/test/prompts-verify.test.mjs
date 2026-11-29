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
