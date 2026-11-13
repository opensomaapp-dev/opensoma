// Prepara build/opensoma: lo que viaja dentro del instalador (resources/opensoma), con la misma forma que el repo
// para que el motor y el panel encuentren todo igual que en desarrollo:
//   bin/ src/ pack/ package.json node_modules/          ← el motor (CLI), solo dependencias de producción
//   skillforge/.next skillforge/public skillforge/scripts skillforge/node_modules …  ← el panel ya compilado
// Uso: node scripts/stage.cjs   (antes: `npx next build` en panel/)
// Con opensoma abierto no se compila sobre panel/.next (lo está usando): compilá en otra carpeta y pasala con
// SKILLFORGE_DIST, ej. `SKILLFORGE_DIST=.next-dist npx next build` y `SKILLFORGE_DIST=.next-dist npm run dist`.
// Adentro del instalador siempre queda como .next.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const ENGINE = path.join(ROOT, "engine");
const PANEL = path.join(ROOT, "panel");
const OUT = path.join(__dirname, "..", "build", "opensoma");
const DIST = process.env.SKILLFORGE_DIST || ".next";

function copy(from, to, { skip = [], dereference = false } = {}) {
  fs.cpSync(from, to, {
    recursive: true,
    dereference,
    filter: (src) => !skip.some((s) => path.relative(from, src).split(path.sep)[0] === s),
  });
}

function npmCi(dir) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const r = spawnSync(npm, ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: dir, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`npm ci falló en ${dir}`);
}

if (!fs.existsSync(path.join(PANEL, DIST, "BUILD_ID"))) {
  throw new Error(`Falta compilar el panel en panel/${DIST}: corré \`npx next build\` en panel/ primero`);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// Motor (en engine/, como en el repositorio)
const engineOut = path.join(OUT, "engine");
for (const d of ["bin", "src", "pack"]) copy(path.join(ENGINE, d), path.join(engineOut, d));
for (const f of ["package.json", "package-lock.json"]) {
  if (fs.existsSync(path.join(ENGINE, f))) fs.copyFileSync(path.join(ENGINE, f), path.join(engineOut, f));
}
npmCi(engineOut);

// Panel compilado (sin la caché de compilación ni lo de desarrollo)
const panelOut = path.join(OUT, "panel");
copy(path.join(PANEL, DIST), path.join(panelOut, ".next"), { skip: ["cache", "dev", "trace"], dereference: true });
for (const d of ["public", "scripts"]) copy(path.join(PANEL, d), path.join(panelOut, d));
for (const f of ["package.json", "package-lock.json", "next.config.ts", "tsconfig.json"]) {
  fs.copyFileSync(path.join(PANEL, f), path.join(panelOut, f));
}
npmCi(panelOut);

const size = (dir) => {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    n += e.isDirectory() ? size(p) : fs.statSync(p).size;
  }
  return n;
};
console.log(`\nListo: ${OUT} (${Math.round(size(OUT) / 1e6)} MB)`);
