// La propuesta de frentes de un director (`board/plan.mjs`): se lee tolerante, la aprueba una persona y recién ahí
// entra al tablero del proyecto, todo junto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { BACKLOG_FILE, PLAN_FILE, applyPlan, backlogProblems, discardPlan, readPlan } from "../src/board/plan.mjs";
import { editSharedTask, sharedBoard } from "../src/board/shared.mjs";

const temp = () => mkdtempSync(join(tmpdir(), "opensoma-plan-"));
const clean = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const write = (root, doc) => {
  const file = join(root, PLAN_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof doc === "string" ? doc : JSON.stringify(doc, null, 2));
};
const PLAN = {
  resumen: "Turnos en tres frentes",
  frentes: [
    { clave: "back", titulo: "Backend de turnos", detalle: "API con las tres reglas", entrega: "API y contrato en specs/turnos-api.md", oficio: "  backend  " },
    { clave: "front", titulo: "Frontend de turnos", depende_de: ["back", "back", "front"], pc: "PC-OFICINA-B" },
    { clave: "e2e", titulo: "Pruebas de punta a punta", depende_de: ["back", "front"] },
  ],
};

test("la propuesta se lee con los nombres en castellano o en inglés, saneada", () => {
  const root = temp();
  try {
    assert.equal(readPlan(root), null, "sin archivo no hay propuesta");
    write(root, PLAN);
    const p = readPlan(root);
    assert.deepEqual(p.problems, []);
    assert.equal(p.summary, "Turnos en tres frentes");
    assert.deepEqual(p.fronts[1], { key: "front", title: "Frontend de turnos", description: null, deliverables: null, craft: null, dependsOn: ["back"], assignedTo: "PC-OFICINA-B", sprint: 2 }, "sin repetir ni depender de sí mismo");
    write(root, "﻿" + JSON.stringify({ fronts: [{ title: "Solo uno", description: "x", deliverables: "y", dependsOn: [] }] }));
    assert.deepEqual(readPlan(root).fronts, [{ key: "F1", title: "Solo uno", description: "x", deliverables: "y", craft: null, dependsOn: [], assignedTo: null, sprint: 1 }], "sin clave, se numera");
  } finally {
    clean(root);
  }
});

test("lo que no cierra se informa como problema y no se puede sumar", () => {
  const root = temp();
  try {
    write(root, "{ esto no es json");
    assert.match(readPlan(root).problems[0], /no es JSON válido/);
    write(root, { frentes: [] });
    assert.deepEqual(readPlan(root).problems, ["La propuesta no tiene ítems"]);
    write(root, { frentes: [{ clave: "a", titulo: "Uno", depende_de: ["b"] }, { clave: "b", titulo: "Dos", depende_de: ["a", "z"] }, { clave: "a", titulo: "Repetido" }, { clave: "con espacio", titulo: "Mal" }, { clave: "c" }] });
    const problems = readPlan(root).problems.join("\n");
    for (const re of [/dos ítems con la clave «a»/, /clave inválida/, /«c» no tiene título/, /«b» depende de «z»/, /en círculo/]) assert.match(problems, re);
    assert.throws(() => applyPlan(root, { by: { floor: "PC-A" } }), /La propuesta no se puede sumar/);
    discardPlan(root);
    assert.equal(readPlan(root), null, "descartada: no se vuelve a ofrecer");
    assert.ok(readFileSync(join(root, PLAN_FILE), "utf8").includes("Repetido"), "el archivo del proyecto queda como estaba");
    // Si el director la cambia, es una propuesta nueva
    write(root, PLAN);
    assert.equal(readPlan(root).fronts.length, 3);
  } finally {
    clean(root);
  }
});

test("con git de verdad: una persona suma la propuesta y entran todos los frentes juntos, con sus dependencias", () => {
  const base = temp();
  const git = (cwd, ...args) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  try {
    const remote = join(base, "remoto.git");
    git(base, "init", "-q", "--bare", "-b", "main", remote);
    const a = join(base, "oficina-a");
    git(base, "clone", "-q", remote, a);
    for (const [k, v] of [["user.name", "ana"], ["user.email", "ana@empresa.test"], ["commit.gpgsign", "false"]]) git(a, "config", k, v);
    write(a, PLAN);
    const { created } = applyPlan(a, { by: { account: "ana@empresa.test", floor: "PC-OFICINA-A" } });
    assert.deepEqual(created.map((c) => [c.key, c.id]), [["back", "P-1"], ["front", "P-2"], ["e2e", "P-3"]]);
    const tasks = sharedBoard(a).tasks;
    assert.deepEqual(tasks.map((t) => [t.id, t.dependsOn, t.assignedTo, t.waitingFor, t.order]), [
      ["P-1", [], null, [], 1],
      ["P-2", ["P-1"], "PC-OFICINA-B", ["P-1"], 2],
      ["P-3", ["P-1", "P-2"], null, ["P-1", "P-2"], 3],
    ]);
    assert.equal(tasks[0].deliverables, "API y contrato en specs/turnos-api.md");
    assert.equal(tasks[0].createdBy.floor, "PC-OFICINA-A");
    assert.equal(git(remote, "log", "--format=%s", "refs/opensoma/tablero").split("\n").length, 1, "un solo cambio en el tablero");
    // El oficio que pide cada ítem entra al backlog (lo ven todas las PCs) y se puede cambiar o sacar
    assert.deepEqual(tasks.map((t) => t.craft), ["backend", null, null]);
    editSharedTask(a, "P-2", { craft: "interfaz web" });
    editSharedTask(a, "P-1", { craft: "" });
    assert.deepEqual(sharedBoard(a).tasks.map((t) => t.craft), [null, "interfaz web", null]);
    assert.equal(readPlan(a), null, "ya sumada: no se vuelve a ofrecer");
    assert.throws(() => applyPlan(a, {}), /No hay una propuesta/);
  } finally {
    clean(base);
  }
});

test("el backlog del equipo Scrum: cada ítem dice qué oficio pide, y lo que falta se informa en un solo renglón", () => {
  const root = temp();
  try {
    const item = (clave, extra = {}) => ({ clave, titulo: `El ítem ${clave} queda hecho`, detalle: "d", entrega: `specs/${clave}.md`, ...extra });
    const save = (items) => {
      const file = join(root, BACKLOG_FILE);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ resumen: "x", sprints: [{ numero: 1, objetivo: "uno" }], items }));
    };
    save([item("a", { oficio: "interfaz web" }), item("b", { craft: "pruebas" })]);
    assert.deepEqual(backlogProblems(root), []);
    assert.deepEqual(readPlan(root).fronts.map((f) => f.craft), ["interfaz web", "pruebas"]);
    save([item("a", { oficio: "interfaz web" }), item("b"), item("c", { oficio: "  " })]);
    const problems = backlogProblems(root);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^2 ítems no dicen qué oficio pide .*: «b», «c»$/);
    // Un backlog viejo, sin oficios, se puede sumar igual: el oficio ayuda a elegir equipo, no frena
    assert.deepEqual(readPlan(root).problems, []);
  } finally {
    clean(root);
  }
});
