import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { addPackProjectSections, projectIdentityProblem, projectRequirementsState, saveProjectValues } from "../src/lib/project-identity.mjs";
import { applyTrainingBindings } from "../src/lib/pack-merge.mjs";
import { migratePackLibraries } from "../src/lib/pack-library.mjs";

// El requisito lo declara el pack (requirements/*.json); acá, el del pack de Java de ejemplo
const JAVA_REQ = readFileSync(join(import.meta.dirname, "fixtures", "dev-content", ".opencode", "requirements", "java-identity.json"), "utf8");

function project(yaml, { javaPack = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "osm-id-"));
  writeFileSync(join(root, "project.yaml"), yaml);
  if (javaPack) {
    mkdirSync(join(root, ".opensoma", "library", "requirements"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "library", "requirements", "java-identity.json"), JAVA_REQ);
  }
  return root;
}

test("datos que exige un pack en project.yaml: falta, de ejemplo o mal escrito → se avisa antes de arrancar; completo → nada", () => {
  const sinJava = project("project:\n  name: x\n");
  assert.match(projectIdentityProblem(sinJava), /java:\n\s+group_id: com\.tuempresa\n\s+base_package: com\.tuempresa\.servicio/);
  const ejemplo = project("java:\n  group_id: com.example\n  base_package: com.example.myservice\n");
  assert.match(projectIdentityProblem(ejemplo), /Faltan datos del proyecto: Identidad Java del proyecto/);
  const ok = project("java:\n  group_id: com.bank\n  base_package: com.bank.users\n");
  assert.equal(projectIdentityProblem(ok), null);
  const distinto = project("java:\n  group_id: com.bank\n  base_package: org.otro.users\n");
  assert.match(projectIdentityProblem(distinto), /java\.base_package tiene que empezar con java\.group_id/);
  assert.match(projectIdentityProblem(distinto), /group_id: com\.bank/, "lo que está bien se conserva en el bloque");
  // Sin un pack que lo pida no se exige nada
  assert.equal(projectIdentityProblem(project("project:\n  name: x\n", { javaPack: false })), null);
  for (const r of [sinJava, ejemplo, ok, distinto]) rmSync(r, { recursive: true, force: true });
});

test("al instalar el pack se agregan a project.yaml las secciones que faltan, sin tocar las que hay", () => {
  const root = project("project:\n  name: wa-users-service\n\nrequirements:\n  source_name: Notion\n", { javaPack: false });
  const pack = mkdtempSync(join(tmpdir(), "osm-idpack-"));
  mkdirSync(join(pack, "templates"));
  writeFileSync(
    join(pack, "templates", "project.yaml.example"),
    "# Ejemplo\n\nproject:\n  name: my-service\n\njava:\n  group_id: com.example\n  base_package: com.example.myservice\n\nrequirements:\n  source_name: Notion\n",
  );
  assert.deepEqual(addPackProjectSections(root, pack), ["java"]);
  const doc = parseYaml(readFileSync(join(root, "project.yaml"), "utf8"));
  assert.equal(doc.project.name, "wa-users-service", "lo que ya estaba no se toca");
  assert.equal(doc.java.group_id, "com.example");
  assert.deepEqual(addPackProjectSections(root, pack), [], "la segunda vez no agrega nada");
  rmSync(root, { recursive: true, force: true });
  rmSync(pack, { recursive: true, force: true });
});

test("cierre: el paso no tiene tarea en el tablero (DevOps y documentador no tienen que pedirla)", async () => {
  const { closePrompt } = await import("../src/run/prompts.mjs");
  const p = closePrompt({ run: { id: "r1", order: "x", mode: "project" }, role: { id: "devops", produces: ["devops"], tool: "codex" }, cwd: "C:/p", feedback: [], outcomes: [], askable: [], tasks: [], verify: null });
  assert.match(p, /no tiene una tarea en el tablero/);
  // Docker/Helm que no se pueden ejecutar en la máquina no bloquean el cierre
  assert.match(p, /solo para \*\*verificar\*\*[\s\S]*no es un bloqueo/);
  const { renderRoleInstructions } = await import("../src/team/render.mjs");
  const team = { name: "t", flow: [], gates: [] };
  const body = renderRoleInstructions(team, { id: "devops", consumes: [], produces: [], access: "write", prompt: "" }, { skills: [], rules: [], skillRef: (s) => s });
  assert.match(body, /Si el paso no te asigna una tarea \(planificación o cierre\)/);
});

/** Proyecto con el pack "java" instalado en su carpeta (y un pack "ux" sin requisitos). */
function withPacks(yaml) {
  const root = mkdtempSync(join(tmpdir(), "osm-id-"));
  writeFileSync(join(root, "project.yaml"), yaml);
  const lib = join(root, ".opensoma", "library");
  mkdirSync(join(lib, "packs", "java", "requirements"), { recursive: true });
  mkdirSync(join(lib, "packs", "ux"), { recursive: true });
  writeFileSync(join(lib, "packs", "java", "requirements", "java-identity.json"), JAVA_REQ);
  let doc = {};
  doc = applyTrainingBindings(doc, { packName: "java", bindings: {}, source: "upload:java", now: new Date("2026-10-01T00:00:00Z") });
  doc = applyTrainingBindings(doc, { packName: "ux", bindings: {}, source: "upload:ux", now: new Date("2026-10-02T00:00:00Z") });
  writeFileSync(join(lib, "training-bindings.json"), JSON.stringify(doc));
  return root;
}

test("los datos que pide un pack se exigen solo a los equipos que usan ese pack", () => {
  const root = withPacks("project:\n  name: x\n");
  try {
    assert.match(projectIdentityProblem(root, { packs: ["java"] }), /Identidad Java/);
    assert.equal(projectIdentityProblem(root, { packs: ["ux"] }), null, "un equipo de diseño no necesita los datos de backend");
    assert.match(projectIdentityProblem(root), /Identidad Java/, "sin packs elegidos: los de todos");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("formulario: estado de cada dato y guardado en project.yaml sin perder el resto ni los comentarios", () => {
  const root = withPacks("# mi proyecto\nproject:\n  name: x # el nombre\n");
  try {
    const [req] = projectRequirementsState(root, { packs: ["java"] });
    assert.equal(req.pack, "java");
    assert.deepEqual(req.fields.map((f) => [f.path, f.value, f.problem]), [["java.group_id", "", "falta"], ["java.base_package", "", "falta"]]);
    assert.equal(saveProjectValues(root, { "java.group_id": "com.bank", "java.base_package": "com.bank.users" }, { packs: ["java"] }), null);
    const text = readFileSync(join(root, "project.yaml"), "utf8");
    assert.match(text, /# mi proyecto/);
    assert.match(text, /name: x # el nombre/);
    assert.deepEqual(parseYaml(text).java, { group_id: "com.bank", base_package: "com.bank.users" });
    assert.match(saveProjectValues(root, { "java.base_package": "org.otro" }, { packs: ["java"] }), /tiene que empezar con java\.group_id/);
    assert.throws(() => saveProjectValues(root, { "otra.cosa": "x" }), /Ningún pack pide el dato otra\.cosa/, "solo lo que pide un pack");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("proyecto de antes: los requisitos de un pack que quedaron en la biblioteca común pasan a su carpeta", () => {
  const root = withPacks("project:\n  name: x\n");
  try {
    // Como quedaba antes: el requisito en la biblioteca común y la copia intacta del pack en packs/java (en la raíz
    // del proyecto y con su contenido en .opencode/, como la guardaba el panel)
    rmSync(join(root, ".opensoma", "library", "packs", "java", "requirements"), { recursive: true, force: true });
    mkdirSync(join(root, ".opensoma", "library", "requirements"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "library", "requirements", "java-identity.json"), JAVA_REQ);
    mkdirSync(join(root, "packs", "java", ".opencode", "requirements"), { recursive: true });
    writeFileSync(join(root, "packs", "java", ".opencode", "requirements", "java-identity.json"), JAVA_REQ);
    assert.equal(projectIdentityProblem(root, { packs: ["ux"] }), null, "ya antes de migrar: es del pack java");
    assert.deepEqual(migratePackLibraries(root), ["java"]);
    assert.ok(readFileSync(join(root, ".opensoma", "library", "packs", "java", "requirements", "java-identity.json"), "utf8"));
    assert.equal(projectIdentityProblem(root, { packs: ["ux"] }), null);
    assert.match(projectIdentityProblem(root, { packs: ["java"] }), /Identidad Java/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
