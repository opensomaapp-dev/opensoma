// Los archivos de una skill (`lib/skill-files.ts`): qué nombres valen y cómo se reconocen las skills de una carpeta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SKILL_FILE_MAX, SKILL_TEXT_FILE, cleanRel, skillFileProblem, skillNameOf, skillsInFolder } from "../skill-files.ts";
import * as engine from "../../../../engine/src/team/skill-files.mjs";

test("la lista de archivos de texto es la misma que usa el motor para copiar la skill a cada herramienta", () => {
  assert.equal(String(SKILL_TEXT_FILE), String(engine.SKILL_TEXT_FILE));
  assert.equal(SKILL_FILE_MAX, engine.SKILL_FILE_MAX);
});

test("un archivo de una skill: vale una guía en references, no vale salirse de la carpeta ni pisar el SKILL.md", () => {
  assert.equal(cleanRel("references\\guia.md"), "references/guia.md");
  assert.equal(cleanRel(" /references//guia.md "), "references/guia.md");
  for (const ok of ["references/guia.md", "assets/config.yaml", "scripts/validar.py", "notas.txt", "assets/Dockerfile", "references/sub/tema_2.md"]) {
    assert.equal(skillFileProblem(ok), null, ok);
  }
  assert.equal(skillFileProblem(""), "empty");
  assert.equal(skillFileProblem("SKILL.md"), "skill-md");
  assert.equal(skillFileProblem("skill.md"), "skill-md");
  assert.equal(skillFileProblem("../otra/guia.md"), "hidden");
  assert.equal(skillFileProblem(".git/config.txt"), "hidden");
  assert.equal(skillFileProblem("node_modules/x/readme.md"), "hidden");
  assert.equal(skillFileProblem("references/mi guía.md"), "name");
  assert.equal(skillFileProblem("references/C:evil.md"), "name");
  assert.equal(skillFileProblem("a/b/c/d/e/f.md"), "deep");
  assert.equal(skillFileProblem("assets/logo.png"), "type");
  assert.equal(skillFileProblem("references/guia.md", "x".repeat(SKILL_FILE_MAX + 1)), "big");
});

test("el nombre de una skill sale del encabezado de su SKILL.md", () => {
  assert.equal(skillNameOf("---\nname: java-junit\ndescription: Pruebas\n---\n\n# x\n"), "java-junit");
  assert.equal(skillNameOf("---\r\nname: 'con comillas'\r\n---\r\n"), "con comillas");
  assert.equal(skillNameOf("# sin encabezado\n"), "");
});

test("importar una carpeta: una skill con sus referencias, como las que se bajan de un repositorio de skills", () => {
  const md = "---\nname: java-springboot\ndescription: Spring Boot\n---\n\n# Spring Boot\n";
  const { skills, skipped } = skillsInFolder([
    { path: "java-springboot/SKILL.md", content: md },
    { path: "java-springboot/references/data.md", content: "# datos\n" },
    { path: "java-springboot/references/rest-api.md", content: "# api\n" },
    { path: "java-springboot/assets/logo.png", content: "binario" },
  ]);
  assert.equal(skills.length, 1);
  assert.equal(skills[0].id, "java-springboot");
  assert.equal(skills[0].content, md);
  assert.deepEqual(skills[0].files.map((f) => f.rel), ["references/data.md", "references/rest-api.md"]);
  assert.deepEqual(skipped, ["java-springboot/assets/logo.png"]);
});

test("importar una carpeta con varias skills, y sin repetir las copias que dejan las herramientas", () => {
  const skill = (name) => `---\nname: ${name}\n---\n\n# ${name}\n`;
  const { skills } = skillsInFolder([
    // Lo que deja un instalador de skills: una copia por herramienta, en carpetas ocultas
    { path: "bajadas/.claude/skills/java-junit/SKILL.md", content: skill("java-junit") },
    { path: "bajadas/.cursor/skills/java-junit/SKILL.md", content: skill("java-junit") },
    { path: "bajadas/skills/java-junit/SKILL.md", content: skill("java-junit") },
    { path: "bajadas/skills/java-junit/references/build-setup.md", content: "# compilar\n" },
    { path: "bajadas/skills/java-docs/SKILL.md", content: skill("java-docs") },
    // Sin `name:` en el encabezado: el nombre de su carpeta
    { path: "bajadas/skills/Mi Skill Nueva/SKILL.md", content: "# sin encabezado\n" },
  ]);
  assert.deepEqual(skills.map((s) => s.id).sort(), ["java-docs", "java-junit", "mi-skill-nueva"]);
  assert.deepEqual(skills.find((s) => s.id === "java-junit").files.map((f) => f.rel), ["references/build-setup.md"]);
  assert.deepEqual(skills.find((s) => s.id === "java-docs").files, []);
});

test("una carpeta sin ningún SKILL.md no trae nada", () => {
  assert.deepEqual(skillsInFolder([{ path: "docs/readme.md", content: "x" }]).skills, []);
});
