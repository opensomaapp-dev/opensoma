// Dónde va cada cosa de un pack: su contenido en `.opensoma/` (los de antes, `.opencode/`) y la copia que guarda el
// panel en `.opensoma/packs/` del proyecto (antes, `packs/` en la raíz: se muda sola).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import JSZip from "jszip";
import { legacyPanelPacks, migratePanelPacks, packContentDir, panelPacksDir } from "../src/lib/pack.mjs";
import { extractPackArchive } from "../src/lib/pack-zip.mjs";
import { ensureGitignore } from "../src/team/build.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "osm-packdir-"));
const put = (root, rel, text = "x\n") => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};

test("el contenido de un pack va en .opensoma/; los packs de antes, con .opencode/, se siguen leyendo", () => {
  const root = tmp();
  try {
    put(root, "nuevo/PACK.json", "{}");
    put(root, "nuevo/.opensoma/skills/s/SKILL.md");
    put(root, "viejo/PACK.json", "{}");
    put(root, "viejo/.opencode/skills/s/SKILL.md");
    assert.equal(packContentDir(join(root, "nuevo")), join(root, "nuevo", ".opensoma"));
    assert.equal(packContentDir(join(root, "viejo")), join(root, "viejo", ".opencode"));
    // Un pack que se está armando (todavía sin carpeta): la nueva
    assert.equal(packContentDir(join(root, "vacio")), join(root, "vacio", ".opensoma"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("un .zip con el formato nuevo y uno de antes se abren igual", async () => {
  const root = tmp();
  try {
    for (const [name, dir] of [["nuevo", ".opensoma"], ["viejo", ".opencode"]]) {
      const zip = new JSZip();
      zip.file(`${name}/PACK.json`, JSON.stringify({ name }));
      zip.file(`${name}/${dir}/skills/s/SKILL.md`, "---\nname: s\n---\n");
      const file = join(root, `${name}.zip`);
      writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
      const { packRoot, cleanup } = await extractPackArchive(file);
      try {
        assert.ok(existsSync(join(packContentDir(packRoot), "skills", "s", "SKILL.md")), name);
      } finally {
        cleanup();
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("las copias del panel en packs/ (raíz) se mudan a .opensoma/packs/ con su contenido en .opensoma/; lo demás no se toca", () => {
  const root = tmp();
  try {
    spawnSync("git", ["init", "-q"], { cwd: root, windowsHide: true });
    // Dos packs copiados por el panel de antes y una carpeta propia del proyecto que también está en packs/
    put(root, "packs/java/PACK.json", '{"name":"java"}');
    put(root, "packs/java/.opencode/skills/s/SKILL.md", "java");
    put(root, "packs/ux/PACK.json", '{"name":"ux"}');
    put(root, "packs/ux/.opencode/rules/r.md", "ux");
    put(root, "packs/iconos/logo.svg", "<svg/>");
    assert.deepEqual(legacyPanelPacks(root).sort(), ["java", "ux"]);

    // Mientras no se mudan, siguen fuera de git; la carpeta propia no queda excluida
    ensureGitignore(root);
    assert.match(readFileSync(join(root, ".git", "info", "exclude"), "utf8"), /^packs\/$/m);

    assert.deepEqual(migratePanelPacks(root).sort(), ["java", "ux"]);
    assert.equal(readFileSync(join(panelPacksDir(root), "java", ".opensoma", "skills", "s", "SKILL.md"), "utf8"), "java");
    assert.ok(!existsSync(join(panelPacksDir(root), "java", ".opencode")), "el contenido pasa a .opensoma/");
    assert.ok(existsSync(join(panelPacksDir(root), "ux", ".opensoma", "rules", "r.md")));
    assert.ok(!existsSync(join(root, "packs", "java")) && !existsSync(join(root, "packs", "ux")));
    assert.ok(existsSync(join(root, "packs", "iconos", "logo.svg")), "lo que no es un pack de opensoma queda");

    // Ya mudados: packs/ deja de excluirse (es del proyecto) y la mudanza no vuelve a hacer nada
    ensureGitignore(root);
    assert.doesNotMatch(readFileSync(join(root, ".git", "info", "exclude"), "utf8"), /^packs\/$/m);
    assert.deepEqual(migratePanelPacks(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("la mudanza no pisa una copia nueva y borra packs/ si quedó vacía", () => {
  const root = tmp();
  try {
    put(root, "packs/java/PACK.json", '{"name":"java","viejo":true}');
    put(root, "packs/java/.opencode/skills/s/SKILL.md");
    put(root, "packs/qa/PACK.json", '{"name":"qa"}');
    put(root, "packs/qa/.opencode/skills/s/SKILL.md");
    put(root, ".opensoma/packs/java/PACK.json", '{"name":"java"}');
    put(root, ".opensoma/packs/java/.opensoma/skills/s/SKILL.md");
    assert.deepEqual(migratePanelPacks(root), ["qa"]);
    assert.equal(JSON.parse(readFileSync(join(panelPacksDir(root), "java", "PACK.json"), "utf8")).viejo, undefined, "la nueva queda");
    assert.ok(existsSync(join(root, "packs", "java")), "la vieja no se borra (no se pierde nada)");

    rmSync(join(root, "packs", "java"), { recursive: true, force: true });
    put(root, "packs/otro/PACK.json", '{"name":"otro"}');
    put(root, "packs/otro/.opencode/teams/t.yaml");
    assert.deepEqual(migratePanelPacks(root), ["otro"]);
    assert.ok(!existsSync(join(root, "packs")), "packs/ vacía se borra");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
