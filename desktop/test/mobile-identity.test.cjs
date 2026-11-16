// La identidad de la PC ante el puente (`lib/mobile-identity.cjs`) y qué pasa si no se puede descifrar (Linux).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadIdentity } = require("../lib/mobile-identity.cjs");
const { createMobileLink } = require("../lib/mobile.cjs");

// Un «llavero»: lo cifrado con uno no se puede leer con otro
const keyring = (name) => ({
  seal: (v) => `enc:${name}:${v}`,
  unseal: (v) => {
    if (!String(v).startsWith(`enc:${name}:`)) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
    return String(v).slice(`enc:${name}:`.length);
  },
});

test("identidad de la PC: se crea una vez y se vuelve a leer igual", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-id-"));
  try {
    const file = path.join(dir, "sub", "movil.json");
    const a = loadIdentity({ file, ...keyring("a") });
    assert.ok(a.file.pcId && a.secret && !a.reset);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).secret, `enc:a:${a.secret}`, "el secreto va cifrado");
    const again = loadIdentity({ file, ...keyring("a") });
    assert.equal(again.file.pcId, a.file.pcId);
    assert.equal(again.secret, a.secret);
    assert.equal(again.reset, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("identidad de la PC: si el secreto no se puede descifrar (otro llavero, en Linux), se guarda el archivo aparte y arranca con una nueva en vez de quedar sin conectar", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-id-"));
  try {
    const file = path.join(dir, "movil.json");
    const a = keyring("a");
    const first = loadIdentity({ file, ...a });
    fs.writeFileSync(file, JSON.stringify({ ...first.file, url: "https://mi-puente.example", sesion: a.seal("sesion-vieja"), claves: { pub: "p", sec: a.seal("s") }, confianza: { cel: { clave: "k" } } }));

    const b = keyring("b");
    const second = loadIdentity({ file, ...b, now: () => new Date("2026-11-16T20:00:00.000Z") });
    assert.equal(second.reset, true);
    assert.notEqual(second.file.pcId, first.file.pcId, "identidad nueva");
    assert.notEqual(second.secret, first.secret);
    assert.equal(second.sesion, null, "hay que entrar de nuevo a la cuenta");
    assert.equal(second.file.url, "https://mi-puente.example", "el puente propio se conserva");
    assert.ok(!second.file.claves && !second.file.confianza, "las claves y los vínculos eran de la identidad anterior");
    const backup = path.join(dir, "movil.viejo-2026-11-16T20-00-00-000Z.json");
    assert.equal(JSON.parse(fs.readFileSync(backup, "utf8")).pcId, first.file.pcId, "el archivo viejo queda guardado");

    // Y queda estable: la próxima lectura no vuelve a empezar
    const third = loadIdentity({ file, ...b });
    assert.equal(third.reset, false);
    assert.equal(third.file.pcId, second.file.pcId);

    // Solo la sesión ilegible: la identidad se conserva
    fs.writeFileSync(file, JSON.stringify({ ...third.file, sesion: a.seal("otra") }));
    const fourth = loadIdentity({ file, ...b });
    assert.equal(fourth.reset, false);
    assert.equal(fourth.file.pcId, second.file.pcId);
    assert.equal(fourth.sesion, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("puente: si no se puede leer la configuración, la pantalla muestra el motivo en vez de quedar en «Esperando…»", () => {
  let broken = true;
  const link = createMobileLink({
    getPanel: () => null,
    getConfig: () => {
      if (broken) throw new Error("no se pudo leer la identidad de la PC");
      return { url: null, pcId: "pc", secret: "s" };
    },
    WebSocketImpl: class {
      constructor() {
        assert.fail("sin configuración no se conecta");
      }
    },
  });
  link.start();
  broken = false;
  const s = link.status();
  assert.equal(s.estado, "error");
  assert.match(s.error, /identidad de la PC/);
  link.stop();
});

test("el panel abierto llega al puente con su credencial: sin ella su API contesta «Este pedido no viene de opensoma» al celular y a las otras PCs", () => {
  // `getPanel` y `openPanel` de main.cjs son lo que usa el puente para pedirle al panel: tienen que pasar `token`
  const main = fs.readFileSync(path.join(__dirname, "..", "main.cjs"), "utf8");
  for (const name of ["getPanel", "openPanel"]) {
    const line = main.split("\n").find((l) => l.includes(`${name}: () => (panel ?`));
    assert.ok(line, `no encuentro ${name} en main.cjs`);
    assert.ok(line.includes("token: panel.token"), `${name} tiene que pasar la credencial del panel`);
  }
});
