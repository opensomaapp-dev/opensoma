const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { startDictation } = require("../lib/dictation.cjs");

test("dictado en macOS: la acción estándar del sistema (sin PowerShell ni permisos)", async () => {
  const sent = [];
  const r = await startDictation({ platform: "darwin", menu: { sendActionToFirstResponder: (a) => sent.push(a) }, spawnImpl: () => assert.fail("no se lanza nada") });
  assert.deepEqual(r, { ok: true, system: "mac" });
  assert.deepEqual(sent, ["startDictation:"]);
});

test("dictado en Windows: Win+H por PowerShell", async () => {
  const calls = [];
  const spawnImpl = (exe, args) => {
    calls.push([exe, args.at(-1)]);
    const p = new EventEmitter();
    p.stderr = new EventEmitter();
    setImmediate(() => p.emit("exit", 0));
    return p;
  };
  const r = await startDictation({ platform: "win32", spawnImpl });
  assert.deepEqual(r, { ok: true, system: "windows" });
  assert.equal(calls[0][0], "powershell.exe");
  assert.match(calls[0][1], /keybd_event\(0x5B/);
});

test("dictado en Linux: avisa que no hay dictado del sistema", async () => {
  const r = await startDictation({ platform: "linux", spawnImpl: () => assert.fail("no se lanza nada") });
  assert.equal(r.ok, false);
  assert.match(r.error, /no trae dictado/);
});
