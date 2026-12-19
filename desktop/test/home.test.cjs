const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// El inicio de opensoma está hecho con lo del panel (panel/src/home) y se arma aparte (panel/scripts/build-home.mjs).
// `ui/home.html` solo lo carga: acá se cuida que las piezas sigan enganchadas.
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("el inicio: home.html carga lo armado, con el idioma y el tema puestos antes", () => {
  const html = read("ui/home.html");
  assert.match(html, /<link rel="stylesheet" href="home\/home\.css">/);
  assert.match(html, /<script src="home\/home\.js"/);
  assert.match(html, /<div id="inicio"><\/div>/);
  // El idioma se fija antes de cargar el código: los textos de las constantes salen en el idioma elegido
  assert.ok(html.indexOf("documentElement.lang") < html.indexOf("home/home.js"), "el idioma va antes que el código");
  // Nada de afuera: solo archivos de la app (y el panel local, para la ventanita de la Oficina)
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  assert.ok(!/https?:\/\/(?!127\.0\.0\.1)/.test(csp), "la página no puede cargar nada de internet");
});

test("el inicio: su código está en el panel y se arma antes de abrir la app y de armar el instalador", () => {
  const panel = path.join(root, "..", "panel");
  for (const f of ["src/home/main.tsx", "src/home/home.css", "scripts/build-home.mjs"]) assert.ok(fs.existsSync(path.join(panel, f)), `falta panel/${f}`);
  const build = fs.readFileSync(path.join(panel, "scripts", "build-home.mjs"), "utf8");
  assert.match(build, /"desktop", "ui", "home"/, "se arma en desktop/ui/home");
  const { scripts, build: pack } = JSON.parse(read("package.json"));
  assert.match(scripts.prestart, /build-home\.mjs --si-hace-falta/);
  for (const s of ["dist", "dist:linux"]) assert.match(scripts[s], /^node \.\.\/panel\/scripts\/build-home\.mjs && /, `${s} arma el inicio primero`);
  assert.ok(pack.files.includes("ui/**"), "lo armado viaja en el instalador");
});
