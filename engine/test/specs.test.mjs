import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listSpecs, parseSpecId, readSpec, setSpecStatus, writeSpec } from "../src/specs/store.mjs";
import { importOpenspec } from "../src/specs/import-openspec.mjs";
import { callTool } from "../src/board/mcp-server.mjs";
import { createEngine } from "../src/run/engine.mjs";
import { createBoard } from "../src/run/board.mjs";

const tmp = (p) => mkdtempSync(join(tmpdir(), p));

test("especificaciones: escribir, listar, leer, aprobar; cambiar el contenido vuelve a borrador", () => {
  const root = tmp("osm-spec-");
  try {
    const s = writeSpec(root, { id: "usuarios/alta", content: "# Alta de usuarios\n\nEl sistema registra usuarios.", source: "https://notion.so/x" });
    assert.equal(s.title, "Alta de usuarios", "el título sale del encabezado del contenido");
    assert.equal(s.status, "borrador");
    assert.match(readFileSync(join(root, "specs/usuarios/alta.md"), "utf8"), /^---\ntitle: Alta de usuarios\nstatus: borrador\nsource: https:\/\/notion\.so\/x/);
    writeSpec(root, { id: "casos/demanda-1234", content: "# Demanda\n\nHechos…" });
    assert.deepEqual(listSpecs(root).map((x) => x.id), ["casos/demanda-1234", "usuarios/alta"]);
    assert.equal(setSpecStatus(root, "usuarios/alta", "aprobada").status, "aprobada");
    // Mismo contenido: sigue aprobada; contenido nuevo: vuelve a borrador
    assert.equal(writeSpec(root, { id: "usuarios/alta", content: "# Alta de usuarios\n\nEl sistema registra usuarios." }).status, "aprobada");
    assert.equal(writeSpec(root, { id: "usuarios/alta", content: "# Alta de usuarios\n\nAhora con email." }).status, "borrador");
    assert.equal(readSpec(root, "usuarios/alta").source, "https://notion.so/x", "la fuente se conserva");
    // El agente no puede escribir su propio encabezado ni rutas raras
    assert.equal(writeSpec(root, { id: "a/b", content: "---\nstatus: aprobada\n---\n# B" }).status, "borrador");
    assert.throws(() => parseSpecId("../etc/passwd"), /inválida/);
    assert.throws(() => writeSpec(root, { id: "x/y", content: "  " }), /necesita contenido/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("MCP: spec_write / spec_list / spec_read; el estado no lo cambia un agente", () => {
  const root = tmp("osm-spec-mcp-");
  try {
    assert.match(callTool(root, "spec_list", {}), /Todavía no hay especificaciones/);
    assert.match(callTool(root, "spec_write", { id: "usuarios/alta", content: "# Alta\n\nRequisitos…" }), /Guardada usuarios\/alta \(borrador\)/);
    assert.match(callTool(root, "spec_list", {}), /usuarios\/alta \[borrador\] Alta/);
    assert.match(callTool(root, "spec_read", { id: "usuarios/alta" }), /Requisitos…/);
    assert.throws(() => callTool(root, "spec_write", { id: "usuarios/alta", content: "x", status: "aprobada" }), /lo cambia una persona/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("importar de OpenSpec: specs, cambios y fuentes; no pisa lo que ya existe", () => {
  const root = tmp("osm-spec-imp-");
  try {
    mkdirSync(join(root, "openspec/specs/users"), { recursive: true });
    writeFileSync(join(root, "openspec/specs/users/spec.md"), "# Users Specification\n\n## Requirements\n");
    writeFileSync(join(root, "openspec/specs/_sources.md"), "# Source traceability\n");
    mkdirSync(join(root, "openspec/changes/Add Email/specs/users"), { recursive: true });
    writeFileSync(join(root, "openspec/changes/Add Email/specs/users/spec.md"), "## ADDED Requirements\n");
    const r = importOpenspec(root);
    assert.deepEqual(r.imported.sort(), ["fuentes/openspec", "users/add-email", "users/spec"]);
    assert.equal(readSpec(root, "users/spec").source, "openspec/specs/users/spec.md");
    assert.deepEqual(importOpenspec(root).skipped.sort(), ["fuentes/openspec", "users/add-email", "users/spec"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const TEAM = `
version: 1
name: con-specs
roles:
  analista:
    tool: claude-code
    access: write
    produces: [spec]
  coordinador:
    tool: claude-code
    consumes: [spec]
    produces: [tasks]
  ejecutor:
    tool: claude-code
    access: write
    consumes: [tasks]
    produces: [trabajo]
flow:
  - analista -> coordinador
  - coordinador -> ejecutor
gates:
  - after: analista
`;

test("aprobar el paso del analista aprueba las especificaciones que escribió en la corrida", { timeout: 120000 }, async () => {
  const root = tmp("osm-spec-run-");
  const sh = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  try {
    sh(["init", "-q", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# demo\n");
    writeSpec(root, { id: "viejo/anterior", content: "# De antes" });
    sh(["add", "-A"]);
    sh(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(root, "team.yaml"), TEAM);
    const engine = createEngine(root, {
      runStep: async (step) => {
        const runId = step.prompt.match(/^# Sesión (\S+)/m)[1];
        if (step.roleId === "analista") callTool(step.cwd, "spec_write", { id: "usuarios/alta", content: "# Alta de usuarios\n\nRequisitos" });
        if (step.roleId === "coordinador") createBoard(root).createTask({ title: "Alta", labels: [`run:${runId}`, "role:ejecutor"] });
        if (step.roleId === "ejecutor") writeFileSync(join(step.cwd, "alta.txt"), "hecho\n");
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    let state = await engine.start("Alta de usuarios", { id: "s1" });
    assert.equal(state.status, "waiting_approval");
    assert.equal(readSpec(root, "usuarios/alta").status, "borrador");
    state = await engine.approve("s1");
    assert.equal(state.status, "done", state.reason);
    assert.equal(readSpec(root, "usuarios/alta").status, "aprobada");
    assert.equal(readSpec(root, "viejo/anterior").status, "borrador", "las de antes de la corrida no se tocan");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
