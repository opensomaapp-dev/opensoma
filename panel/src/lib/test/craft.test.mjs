// Qué equipo puede hacer un ítem según el oficio que pide (`lib/craft.ts`): compara palabras, no adivina.
import { test } from "node:test";
import assert from "node:assert/strict";

const { teamForCraft, teamsForCraft } = await import("../craft.ts");

const TEAMS = [
  { name: "scrum", description: "Ordena el trabajo: backlog, sprints y retro", about: "product-owner analista scrum-master", core: true },
  { name: "plataforma", description: "Infraestructura y despliegue", about: "tech-lead Parte el pedido dev Hace las tareas" },
  { name: "fullstack", description: "Aplicaciones web de punta a punta", about: "tech-lead dev-front Hace las pantallas dev-back Hace la API tester" },
  { name: "calidad", description: "Pruebas de punta a punta", about: "tester Escribe y corre las pruebas e2e" },
  { name: "roto", description: "interfaz web", error: "no se puede leer" },
];

test("el oficio de un ítem sugiere el equipo instalado que lo puede hacer", () => {
  assert.equal(teamForCraft("plataforma", TEAMS), "plataforma");
  assert.equal(teamForCraft("Infraestructura", TEAMS), "plataforma", "por la descripción, sin importar mayúsculas");
  assert.equal(teamForCraft("pruebas", TEAMS), "calidad", "sin el plural");
  assert.equal(teamForCraft("testing e2e", TEAMS), "calidad", "castellano e inglés nombran lo mismo");
  assert.equal(teamForCraft("interfaz web", TEAMS), "fullstack");
  assert.equal(teamForCraft("backend", TEAMS), "fullstack", "fullstack hace interfaz y servidor");
  assert.equal(teamForCraft("frontend", TEAMS), "fullstack");
});

test("si ningún equipo coincide no se sugiere nada, y scrum y los equipos rotos no cuentan", () => {
  assert.equal(teamForCraft("contabilidad", TEAMS), null);
  assert.equal(teamForCraft("", TEAMS), null);
  assert.equal(teamForCraft(null, TEAMS), null);
  assert.equal(teamForCraft("de la y", TEAMS), null, "solo palabras que no dicen nada");
  assert.equal(teamForCraft("backlog", TEAMS), null, "scrum ordena el trabajo, no lo hace");
  assert.deepEqual(teamsForCraft("interfaz web", [TEAMS[4]]), []);
});

test("con varios equipos que coinciden, primero el que coincide por su nombre", () => {
  const teams = [
    { name: "general", description: "Hace de todo", about: "dev Hace el backend y la interfaz" },
    { name: "backend-java", description: "Servicios" },
  ];
  assert.deepEqual(teamsForCraft("backend", teams), ["backend-java", "general"]);
});

test("sirve para cualquier área: compara las palabras del oficio con las del equipo", () => {
  const teams = [
    { name: "estudio-contable", description: "Liquidaciones e impuestos" },
    { name: "redaccion", description: "Notas y comunicados" },
  ];
  assert.equal(teamForCraft("liquidación de impuestos", teams), "estudio-contable");
  assert.equal(teamForCraft("redacción", teams), "redaccion");
  assert.equal(teamForCraft("contabilidad", teams), "estudio-contable", "contable y contabilidad son lo mismo");
});
