// Cómo se presenta opensoma en los avisos de Windows cuando se abre desde el código (`lib/app-identity.cjs`).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { identityCommands, registerIdentity, keyOf } = require("../lib/app-identity.cjs");

test("anota el nombre y el ícono en el registro del usuario, con argumentos sueltos (nunca un comando armado)", () => {
  const icon = "D:\\Workspaces\\opensoma\\desktop\\resources\\icon.png";
  const cmds = identityCommands("app.opensoma.dev", "opensoma (desarrollo)", icon);
  assert.equal(keyOf("app.opensoma.dev"), "HKCU\\Software\\Classes\\AppUserModelId\\app.opensoma.dev");
  assert.deepEqual(cmds, [
    ["add", keyOf("app.opensoma.dev"), "/v", "DisplayName", "/t", "REG_SZ", "/d", "opensoma (desarrollo)", "/f"],
    ["add", keyOf("app.opensoma.dev"), "/v", "IconUri", "/t", "REG_SZ", "/d", icon, "/f"],
  ]);
  // Solo la cuenta del usuario: nada de la máquina
  assert.ok(cmds.every((c) => c[1].startsWith("HKCU\\")));
  // Un identificador raro no llega al registro
  assert.throws(() => identityCommands("app\\..\\otra clave", "x", icon), /inválido/);
  assert.throws(() => identityCommands("", "x", icon), /inválido/);
});

test("solo en Windows, sin ventana y sin frenar si falla", () => {
  const calls = [];
  const run = (exe, args, opts) => (calls.push([exe, args[3], opts.windowsHide]), { on() {}, unref() {} });
  assert.equal(registerIdentity("app.opensoma.dev", "opensoma", "C:\\icon.png", { run, platform: "linux" }), 0);
  assert.equal(registerIdentity("app.opensoma.dev", "opensoma", "C:\\icon.png", { run, platform: "darwin" }), 0);
  assert.deepEqual(calls, []);
  assert.equal(registerIdentity("app.opensoma.dev", "opensoma", "C:\\icon.png", { run, platform: "win32" }), 2);
  assert.deepEqual(calls, [["reg.exe", "DisplayName", true], ["reg.exe", "IconUri", true]]);
  // Si no se puede lanzar, no rompe el arranque
  const broken = () => {
    throw new Error("no hay reg.exe");
  };
  assert.equal(registerIdentity("app.opensoma.dev", "opensoma", "C:\\icon.png", { run: broken, platform: "win32" }), 0);
});
