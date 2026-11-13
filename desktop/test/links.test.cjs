const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { sameOrigin, opensOutside, isOwnScreen } = require("../lib/links.cjs");

const PANEL = "http://127.0.0.1:52110";

test("el panel se reconoce por su origen exacto: una dirección que solo empieza igual es otro sitio", () => {
  assert.equal(sameOrigin(`${PANEL}/sessions/abc?x=1`, PANEL), true);
  assert.equal(sameOrigin(PANEL, PANEL), true);
  // El ataque: el comienzo coincide con el del panel, pero la máquina es otra
  assert.equal(sameOrigin("http://127.0.0.1:52110.sitio-malo.com/", PANEL), false);
  assert.equal(sameOrigin("http://127.0.0.1:52110@sitio-malo.com/", PANEL), false, "usuario@máquina");
  assert.equal(sameOrigin("http://127.0.0.1:521100/", PANEL), false, "otro puerto que empieza igual");
  assert.equal(sameOrigin("http://127.0.0.1:3000/", PANEL), false, "otro puerto de la misma máquina");
  assert.equal(sameOrigin("https://127.0.0.1:52110/", PANEL), false, "otro protocolo");
  assert.equal(sameOrigin("http://localhost:52110/", PANEL), false, "otro nombre de máquina");
  assert.equal(sameOrigin("file:///C:/algo.html", PANEL), false);
  assert.equal(sameOrigin("", PANEL), false);
  assert.equal(sameOrigin("no es una dirección", PANEL), false);
  assert.equal(sameOrigin(undefined, PANEL), false);
});

test("afuera solo se abren páginas web y correos: nada que pueda ejecutar algo en la PC", () => {
  assert.equal(opensOutside("https://github.com/opensoma"), true);
  assert.equal(opensOutside("http://localhost:3000/"), true, "la web del proyecto, en el navegador");
  assert.equal(opensOutside("mailto:alguien@ejemplo.com"), true);
  for (const url of ["file:///C:/Windows/System32/calc.exe", "ms-msdt:/id PCWDiagnostic", "vscode://file/c:/x", "javascript:alert(1)", "data:text/html,<script>1</script>", "smb://servidor/recurso", "", "sin protocolo"]) {
    assert.equal(opensOutside(url), false, url);
  }
});

test("la ventana solo navega a las pantallas propias de opensoma, no a cualquier archivo", () => {
  const ui = path.join(__dirname, "..", "ui");
  assert.equal(isOwnScreen(pathToFileURL(path.join(ui, "home.html")).href, ui), true);
  assert.equal(isOwnScreen(`${pathToFileURL(path.join(ui, "loading.html")).href}?proyecto=x`, ui), true, "con su consulta");
  assert.equal(isOwnScreen(pathToFileURL(path.join(ui, "..", "main.cjs")).href, ui), false, "fuera de ui/");
  assert.equal(isOwnScreen(pathToFileURL(path.join(ui, "..", "ui-falsa", "home.html")).href, ui), false, "una carpeta que empieza igual");
  assert.equal(isOwnScreen(pathToFileURL(path.join(ui, "studio.css")).href, ui), false, "solo pantallas");
  assert.equal(isOwnScreen("file:///C:/Users/alguien/Downloads/trampa.html", ui), false);
  assert.equal(isOwnScreen("http://127.0.0.1:52110/home.html", ui), false);
  assert.equal(isOwnScreen("", ui), false);
});
