import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildTeam, installPackTeam, installPackTeamIfMissing, listPackTeams, listTeams, loadTeam, pinTeamsToPacks, projectContext } from "../src/team/build.mjs";
import { applyTrainingBindings } from "../src/lib/pack-merge.mjs";
import { installPackLibrary, installedPacks, migratePackLibraries, packLibraryDir } from "../src/lib/pack-library.mjs";

// Dos packs con archivos del mismo nombre (agente base tech-lead, skill code-review, regla stack.md, plantilla
// informe): antes se copiaban a la misma biblioteca y el segundo pisaba al primero; cada equipo recibía todo mezclado.

const LIB = (root) => join(root, ".opensoma", "library");

/** Un pack en una carpeta como la que trae el .zip (`.opencode/`). */
function packSource(base, name, marca) {
  const oc = join(base, `src-${name}`, ".opencode");
  const w = (rel, text) => {
    mkdirSync(join(oc, rel, ".."), { recursive: true });
    writeFileSync(join(oc, rel), text);
  };
  w("agents/tech-lead.md", `---\nname: tech-lead\n---\n\nBASE ${marca}: partí el trabajo en tareas. Leé \`.opensoma/library/rules/stack.md\`.\n`);
  w("skills/code-review/SKILL.md", `---\nname: code-review\ndescription: Revisión ${marca}\n---\n\nSKILL ${marca}\n`);
  w("rules/stack.md", `REGLA ${marca}\n`);
  w("templates/informe.md", `---\nid: informe\nname: Informe ${marca}\ndescription: Plantilla ${marca}\nagents: [tech-lead]\n---\nPLANTILLA ${marca}\n`);
  w(`teams/equipo-${name}.yaml`, `version: 1\nname: equipo-${name}\nroles:\n  lider:\n    tool: claude-code\n    base: tech-lead\n    description: Lidera\n`);
  return oc;
}

function project() {
  const root = mkdtempSync(join(tmpdir(), "osm-packscope-"));
  mkdirSync(LIB(root), { recursive: true });
  writeFileSync(join(root, "README.md"), "# demo\n");
  return root;
}

/** Instala un pack como lo hacen `opensoma add` y el panel: su carpeta + su registro en training-bindings. */
function install(root, name, marca, at) {
  installPackLibrary(root, name, packSource(root, name, marca));
  const file = join(LIB(root), "training-bindings.json");
  const doc = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const next = applyTrainingBindings(doc, { packName: name, bindings: { "tech-lead": { skills: ["code-review"], rules: ["stack.md"] } }, source: `upload:${name}`, now: new Date(at) });
  writeFileSync(file, JSON.stringify(next, null, 2));
}

const team = (name, packs) => `version: 1\nname: ${name}\n${packs ? `packs: [${packs}]\n` : ""}roles:\n  lider:\n    tool: claude-code\n    base: tech-lead\n    description: Lidera\n`;

test("dos packs con los mismos nombres: cada uno en su carpeta, sin pisarse", () => {
  const root = project();
  try {
    install(root, "backend", "BACKEND", "2026-10-01T00:00:00Z");
    install(root, "front", "FRONT", "2026-10-02T00:00:00Z");
    assert.deepEqual(installedPacks(root), ["backend", "front"]);
    assert.match(readFileSync(join(packLibraryDir(root, "backend"), "rules", "stack.md"), "utf8"), /BACKEND/);
    assert.match(readFileSync(join(packLibraryDir(root, "front"), "rules", "stack.md"), "utf8"), /FRONT/);
    assert.ok(!existsSync(join(LIB(root), "rules", "stack.md")), "no se mezclan en la biblioteca común");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cada equipo recibe solo lo de sus packs: agente base, skills, reglas y plantillas", () => {
  const root = project();
  try {
    install(root, "backend", "BACKEND", "2026-10-01T00:00:00Z");
    install(root, "front", "FRONT", "2026-10-02T00:00:00Z");
    writeFileSync(join(root, "team.yaml"), team("backend", "backend"));
    mkdirSync(join(root, ".opensoma", "equipos"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "equipos", "front.yaml"), team("front", "front"));
    assert.deepEqual(loadTeam(root).packs, ["backend"]);

    const r = buildTeam(root, { force: true, installedTools: null });
    assert.deepEqual(r.conflicts, []);

    const back = readFileSync(join(root, ".claude", "agents", "team-lider.md"), "utf8");
    const front = readFileSync(join(root, ".claude", "agents", "team-front-lider.md"), "utf8");
    assert.match(back, /BASE BACKEND/);
    assert.match(back, /REGLA BACKEND/);
    assert.match(back, /backend--code-review/, "la skill choca con la del otro pack: va con su pack adelante");
    assert.match(back, /\.opensoma\/library\/packs\/backend\/templates\/informe\.md/);
    assert.match(back, /Leé `\.opensoma\/library\/packs\/backend\/rules\/stack\.md`/, "las rutas que nombra el agente del pack apuntan a su carpeta");
    assert.doesNotMatch(back, /FRONT/, "nada del pack de front en el equipo de backend");
    assert.match(front, /BASE FRONT/);
    assert.match(front, /REGLA FRONT/);
    assert.match(front, /front--code-review/);
    assert.doesNotMatch(front, /BACKEND/);

    // Cada skill en su carpeta de la herramienta, con el name que coincide con la carpeta (lo piden las herramientas)
    const sb = readFileSync(join(root, ".claude", "skills", "backend--code-review", "SKILL.md"), "utf8");
    const sf = readFileSync(join(root, ".claude", "skills", "front--code-review", "SKILL.md"), "utf8");
    assert.match(sb, /^---\nname: backend--code-review\n[\s\S]*SKILL BACKEND/);
    assert.match(sf, /^---\nname: front--code-review\n[\s\S]*SKILL FRONT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("una skill que no choca con otra conserva su nombre; un equipo sin packs: usa todos (como antes)", () => {
  const root = project();
  try {
    install(root, "backend", "BACKEND", "2026-10-01T00:00:00Z");
    const ctx = projectContext(root, null, { packs: ["backend"] });
    assert.equal(ctx.skillId("code-review"), "code-review", "con un solo pack no hace falta renombrar");
    assert.match(ctx.skillContent("code-review"), /^---\nname: code-review\n/);
    install(root, "front", "FRONT", "2026-10-02T00:00:00Z");
    const all = projectContext(root, null);
    assert.deepEqual(all.packs, ["backend", "front"]);
    assert.equal(all.binding("tech-lead").pack, "backend + front", "sin packs: elegidos, como antes (todos)");
    assert.equal(projectContext(root, null, { packs: ["front"] }).binding("tech-lead").pack, "front");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("los equipos que trae un pack quedan atados a él (packs: [pack])", () => {
  const root = project();
  try {
    install(root, "backend", "BACKEND", "2026-10-01T00:00:00Z");
    const t = listPackTeams(root).find((x) => x.id === "equipo-backend");
    assert.equal(t.pack, "backend");
    assert.match(t.text, /^name: equipo-backend\npacks: \[backend\]$/m);
    assert.equal(installPackTeamIfMissing(root, ["equipo-backend"], "backend"), "equipo-backend");
    assert.deepEqual(loadTeam(root).packs, ["backend"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("proyecto de antes (pack mezclado en la biblioteca común): se migra a su carpeta sin tocar lo propio", () => {
  const root = project();
  try {
    const src = packSource(root, "java", "JAVA");
    // Como quedaba antes: todo el pack copiado en la raíz de la biblioteca, más la copia intacta del panel
    for (const rel of ["agents/tech-lead.md", "skills/code-review/SKILL.md", "rules/stack.md", "templates/informe.md"]) {
      mkdirSync(join(LIB(root), rel, ".."), { recursive: true });
      writeFileSync(join(LIB(root), rel), readFileSync(join(src, rel)));
    }
    mkdirSync(join(root, "packs", "java"), { recursive: true });
    writeFileSync(join(root, "packs", "java", "PACK.json"), "{}");
    cpSync(src, join(root, "packs", "java", ".opencode"), { recursive: true });
    writeFileSync(join(LIB(root), "rules", "stack.md"), "REGLA JAVA editada a mano\n"); // la persona la cambió: queda
    writeFileSync(join(LIB(root), "rules", "core.md"), "REGLA DEL FRAMEWORK\n"); // del framework: queda
    mkdirSync(join(LIB(root), "skills", "mia"), { recursive: true });
    writeFileSync(join(LIB(root), "skills", "mia", "SKILL.md"), "---\nname: mia\n---\nhecha a mano\n");
    writeFileSync(
      join(LIB(root), "training-bindings.json"),
      JSON.stringify(applyTrainingBindings({}, { packName: "java", bindings: { "tech-lead": { skills: ["code-review"], rules: ["stack.md"] } }, source: "upload:java" })),
    );

    assert.deepEqual(migratePackLibraries(root, ["rules/core.md"]), ["java"]);
    assert.ok(existsSync(join(packLibraryDir(root, "java"), "skills", "code-review", "SKILL.md")));
    assert.ok(!existsSync(join(LIB(root), "skills", "code-review")), "la copia idéntica de la raíz se fue");
    assert.ok(!existsSync(join(LIB(root), "agents", "tech-lead.md")));
    assert.match(readFileSync(join(LIB(root), "rules", "stack.md"), "utf8"), /editada a mano/, "lo que cambió la persona queda");
    assert.ok(existsSync(join(LIB(root), "rules", "core.md")), "lo del framework queda");
    assert.ok(existsSync(join(LIB(root), "skills", "mia", "SKILL.md")), "lo hecho a mano queda");
    assert.deepEqual(migratePackLibraries(root, ["rules/core.md"]), [], "una sola vez");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("al instalar un pack nuevo, los equipos que no decían sus packs quedan con los que ya estaban", () => {
  const root = project();
  try {
    writeFileSync(join(root, "team.yaml"), team("backend", null));
    mkdirSync(join(root, ".opensoma", "equipos"), { recursive: true });
    writeFileSync(join(root, ".opensoma", "equipos", "otro.yaml"), team("otro", "x"));
    assert.deepEqual(pinTeamsToPacks(root, []), [], "primer pack: no hay nada que atar");
    assert.equal(pinTeamsToPacks(root, ["backend"]).length, 1, "solo el que no decía");
    assert.deepEqual(loadTeam(root).packs, ["backend"]);
    assert.match(readFileSync(join(root, ".opensoma", "equipos", "otro.yaml"), "utf8"), /^packs: \[x\]$/m, "el que ya decía no se toca");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("un equipo de un pack se suma como otro equipo, sin tocar el por defecto", () => {
  const root = project();
  try {
    install(root, "backend", "BACKEND", "2026-10-01T00:00:00Z");
    install(root, "front", "FRONT", "2026-10-02T00:00:00Z");
    assert.equal(installPackTeam(root, "equipo-backend").isDefault, true, "sin equipo: queda como el por defecto");
    const r = installPackTeam(root, "equipo-front");
    assert.deepEqual([r.name, r.isDefault, r.pack], ["equipo-front", false, "front"]);
    assert.deepEqual(listTeams(root).map((x) => [x.name, x.isDefault]), [["equipo-backend", true], ["equipo-front", false]]);
    assert.deepEqual(loadTeam(root, "equipo-front").packs, ["front"], "atado a su pack");
    assert.throws(() => installPackTeam(root, "equipo-front"), /ya está instalado/);
    assert.throws(() => installPackTeam(root, "no-existe"), /Disponibles: equipo-backend, equipo-front/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
