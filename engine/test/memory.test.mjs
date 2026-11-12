// Memoria del proyecto y lo que ya se sabe en cada paso: que los roles no vuelvan a descubrir lo mismo
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatMemory, listMemory, remember } from "../src/memory/store.mjs";
import { handleMessage } from "../src/board/mcp-server.mjs";
import { knownBlock, taskPrompt } from "../src/run/prompts.mjs";

test("memoria: se anota, no se duplica, se busca y llega formateada", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-memoria-"));
  try {
    remember(root, { texto: "El backend se compila con ./mvnw -q verify", tipo: "comando", rol: "dev-backend" });
    remember(root, { texto: "El puerto 3000 lo usa el Docker de la web", tipo: "trampa", rol: "tester" });
    const again = remember(root, { texto: "el backend se compila con ./mvnw -q verify.", tipo: "comando" });
    assert.equal(again.veces, 2, "lo mismo dicho otra vez no se duplica");
    assert.equal(listMemory(root).length, 2);
    assert.deepEqual(listMemory(root, { buscar: "puerto" }).map((i) => i.tipo), ["trampa"]);
    assert.throws(() => remember(root, { texto: "corto" }), /concreto/);
    assert.throws(() => remember(root, { texto: "x".repeat(600) }), /Muy largo/);
    assert.match(formatMemory(listMemory(root)).join("\n"), /\[ojo\] El puerto 3000 lo usa el Docker de la web \(tester\)/);

    // Por el MCP de opensoma, como lo usan los agentes
    const call = (name, args) => handleMessage(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }).result.content[0].text;
    assert.match(call("recordar", { texto: "Las pruebas web necesitan WEB_URL=http://localhost:3000", tipo: "dato", rol: "qa" }), /Anotado/);
    assert.match(call("memoria", { buscar: "web_url" }), /WEB_URL/);
    assert.match(call("memoria", { buscar: "nada que ver" }), /Nada anotado/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cada paso recibe lo que ya se sabe: los datos del proyecto y la memoria (sin salir a buscarlos)", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-sabido-"));
  try {
    const run = { id: "r1", order: "Hacé el login", projectRoot: root, mode: "project", spec: null };
    assert.deepEqual(knownBlock(run), [], "sin datos ni memoria: nada");
    writeFileSync(join(root, "project.yaml"), "nombre: Meridian\nempresa: Ingenia\n");
    remember(root, { texto: "El backend se compila con ./mvnw -q verify", tipo: "comando", rol: "dev" });
    const prompt = taskPrompt({ run, role: { id: "dev", tool: "claude-code" }, task: { id: "TASK-1" }, taskText: "Login", diff: "", feedback: [], outcomes: [], cwd: root, askable: [] });
    assert.match(prompt, /## Lo que ya se sabe del proyecto/);
    assert.match(prompt, /nombre: Meridian/);
    assert.match(prompt, /\[comando\] El backend se compila con \.\/mvnw -q verify \(dev\)/);
    // Un project.yaml enorme no se copia entero
    writeFileSync(join(root, "project.yaml"), `nombre: X\n${"a: b\n".repeat(2000)}`);
    assert.match(knownBlock(run).join("\n"), /leelo una sola vez/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("la tarea trae el índice de su especificación y quien revisa, cómo hacerlo sin explorar", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-indice-"));
  try {
    mkdirSync(join(root, "specs", "usuarios"), { recursive: true });
    writeFileSync(join(root, "specs/usuarios/spec.md"), "# Usuarios\n\nintro\n\n## Alta\n\nx\nx\n\n## Consulta\n\n```\n# no es título\n```\n");
    writeFileSync(join(root, "specs/usuarios/arquitectura.md"), "# Arquitectura\n\n## Paquetes\n\ny\n");
    const run = { id: "r1", order: "x", projectRoot: root, mode: "project", spec: null };
    const base = { run, role: { id: "reviewer", tool: "cursor" }, task: { id: "TASK-1" }, feedback: [], outcomes: [], cwd: root, askable: [] };
    // Nombra la arquitectura: va también la spec.md de esa área
    const prompt = taskPrompt({ ...base, taskText: "Alta (ver `specs/usuarios/arquitectura.md`)", diff: "+ algo", impact: Array.from({ length: 150 }, (_, i) => `- \`src/archivo${i}.java\` (nuevo)`) });
    assert.match(prompt, /## Índice de la especificación/);
    assert.match(prompt, /`specs\/usuarios\/spec\.md` \(15 líneas\): Usuarios \(1–4\) · Alta \(5–9\) · Consulta \(10–15\)/);
    assert.match(prompt, /`specs\/usuarios\/arquitectura\.md` \(6 líneas\): Arquitectura \(1–2\) · Paquetes \(3–6\)/);
    assert.match(prompt, /## Cómo trabajar sin gastar de más[\s\S]*`donde_se_usa`/);
    assert.match(prompt, /y \d+ línea\(s\) más: el resto está en los cambios de arriba/, "el impacto tiene tope");
    assert.ok(!prompt.includes("archivo149"));
    // La sección que nombra la tarea va entera (por su título o como "sección X"); un título corto no se confunde
    const named = taskPrompt({ ...base, taskText: "Implementá la Consulta (ver `specs/usuarios/spec.md`, sección Paquetes de specs/usuarios/arquitectura.md)", diff: "" });
    assert.match(named, /### Lo que nombra tu tarea: `specs\/usuarios\/spec\.md` — Consulta \(líneas 10–15\)/);
    assert.match(named, /### Lo que nombra tu tarea: `specs\/usuarios\/arquitectura\.md` — Paquetes \(líneas 3–6\)/);
    assert.doesNotMatch(named, /Lo que nombra tu tarea: `specs\/usuarios\/spec\.md` — Alta/, "Alta es corto (menos de 6 letras)");
    // Quien hace la tarea por primera vez (sin cambios todavía) no recibe la guía de revisión; sin specs nombradas, sin índice
    const dev = taskPrompt({ ...base, role: { id: "dev", tool: "codex" }, taskText: "Alta", diff: "" });
    assert.doesNotMatch(dev, /Cómo trabajar sin gastar|Índice de la especificación/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
