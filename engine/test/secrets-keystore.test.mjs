// Las claves en macOS y Linux: cifradas con una clave maestra guardada en el almacén del sistema (el Llavero, el
// Secret Service). Acá el almacén es de mentira (`useKeystoreForTests`): los de verdad se prueban en cada sistema.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSecrets, sealItems, secretsProtection, setSecret, unsealItems, useKeystoreForTests } from "../src/lib/secrets.mjs";

/** Un almacén del sistema de mentira: guarda un solo valor, y se puede «trabar» (como un llavero bloqueado). */
function fakeKeystore(name = "secret-service") {
  const ks = { name, value: null, locked: false, sets: 0 };
  ks.get = () => (ks.locked ? null : ks.value);
  ks.set = (v) => {
    if (ks.locked) return false;
    ks.value = v;
    ks.sets++;
    return true;
  };
  return ks;
}

/** Corre `fn` con una carpeta de usuario temporal y el almacén dado; al terminar deja todo como estaba. */
function withHome(ks, fn) {
  const home = mkdtempSync(join(tmpdir(), "osm-llavero-"));
  const prev = process.env.OPENSOMA_HOME;
  process.env.OPENSOMA_HOME = home;
  useKeystoreForTests(ks);
  try {
    return fn(join(home, "secrets.json"));
  } finally {
    useKeystoreForTests(undefined);
    if (prev === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = prev;
    rmSync(home, { recursive: true, force: true });
  }
}

test("con el almacén del sistema: las claves quedan cifradas con una clave maestra que vive en el almacén", () => {
  const ks = fakeKeystore("keychain");
  withHome(ks, (file) => {
    assert.equal(secretsProtection(), "keychain");
    setSecret("NOTION_TOKEN", "valor-muy-secreto-1234");
    setSecret("GITHUB_TOKEN", "otro-valor-5678");
    const raw = readFileSync(file, "utf8");
    assert.match(raw, /"protection": "keystore"/);
    assert.doesNotMatch(raw, /valor-muy-secreto|otro-valor/, "ningún valor en texto plano");
    assert.match(JSON.parse(raw).items.NOTION_TOKEN.value, /^v1:/);
    assert.match(ks.value, /^[0-9a-f]{64}$/, "la clave maestra, de 32 bytes, quedó en el almacén");
    assert.equal(ks.sets, 1, "se genera una sola vez");
    assert.doesNotMatch(raw, new RegExp(ks.value), "y no en el archivo");
    assert.deepEqual(loadSecrets(), { NOTION_TOKEN: "valor-muy-secreto-1234", GITHUB_TOKEN: "otro-valor-5678" });
    // Cada valor con su propia sal: el mismo texto no da dos veces lo mismo
    setSecret("OTRA", "otro-valor-5678");
    const items = JSON.parse(readFileSync(file, "utf8")).items;
    assert.notEqual(items.OTRA.value, items.GITHUB_TOKEN.value);
  });
});

test("lo que estaba guardado sin cifrar se cifra solo apenas hay almacén", () => {
  const ks = fakeKeystore();
  withHome(ks, (file) => {
    // Como lo dejaba un macOS o un Linux de antes
    writeFileSync(file, JSON.stringify({ version: 1, protection: "file", items: { NOTION_TOKEN: { value: "viejo-en-texto-plano", last4: "lano", updatedAt: "2026-01-01T00:00:00.000Z" } } }));
    assert.deepEqual(loadSecrets(), { NOTION_TOKEN: "viejo-en-texto-plano" });
    const raw = readFileSync(file, "utf8");
    assert.match(raw, /"protection": "keystore"/);
    assert.doesNotMatch(raw, /viejo-en-texto-plano/, "ya no está en texto plano");
    assert.equal(JSON.parse(raw).items.NOTION_TOKEN.last4, "lano", "lo demás se conserva");
    assert.deepEqual(loadSecrets(), { NOTION_TOKEN: "viejo-en-texto-plano" }, "y se sigue leyendo");
  });
});

test("sin almacén (un Linux sin escritorio, o sin secret-tool): archivo con permisos, y la app puede avisarlo", () => {
  withHome(null, (file) => {
    assert.equal(secretsProtection(), "file");
    setSecret("NOTION_TOKEN", "valor-1234");
    assert.match(readFileSync(file, "utf8"), /"protection": "file"/);
    assert.deepEqual(loadSecrets(), { NOTION_TOKEN: "valor-1234" });
    assert.deepEqual(sealItems({ a: "x" }), { protection: "file", items: { a: "x" } });
  });
  // Uno que no deja guardar (bloqueado desde el principio) es lo mismo que no tenerlo
  const ks = fakeKeystore();
  ks.locked = true;
  withHome(ks, (file) => {
    assert.equal(secretsProtection(), "file");
    setSecret("NOTION_TOKEN", "valor-1234");
    assert.match(readFileSync(file, "utf8"), /"protection": "file"/);
  });
});

test("con el almacén bloqueado no se inventa otra clave maestra: se avisa, y al desbloquearlo todo vuelve", () => {
  const ks = fakeKeystore();
  withHome(ks, () => {
    setSecret("NOTION_TOKEN", "valor-1234");
    const key = ks.value;
    // Otro proceso (sin la clave en memoria), con el almacén bloqueado
    ks.locked = true;
    useKeystoreForTests(ks);
    assert.throws(() => loadSecrets(), /almacén de claves del sistema/);
    assert.equal(ks.value, key, "la clave maestra no se pisó");
    ks.locked = false;
    useKeystoreForTests(ks);
    assert.deepEqual(loadSecrets(), { NOTION_TOKEN: "valor-1234" });
  });
});

test("un valor tocado a mano en el archivo no se descifra a cualquier cosa: falla", () => {
  const ks = fakeKeystore();
  withHome(ks, (file) => {
    setSecret("NOTION_TOKEN", "valor-1234");
    const store = JSON.parse(readFileSync(file, "utf8"));
    const v = store.items.NOTION_TOKEN.value;
    store.items.NOTION_TOKEN.value = v.slice(0, -4) + (v.endsWith("AAAA") ? "BBBB" : "AAAA");
    writeFileSync(file, JSON.stringify(store));
    assert.throws(() => loadSecrets());
  });
});

test("los accesos de las integraciones (sealItems) usan el mismo almacén", () => {
  const ks = fakeKeystore();
  withHome(ks, () => {
    const sealed = sealItems({ accessToken: "acceso-1", refreshToken: "renovacion-1", vacio: "" });
    assert.equal(sealed.protection, "keystore");
    assert.deepEqual(Object.keys(sealed.items).sort(), ["accessToken", "refreshToken"], "lo vacío no se guarda");
    assert.doesNotMatch(JSON.stringify(sealed), /acceso-1|renovacion-1/);
    assert.deepEqual(unsealItems(sealed), { accessToken: "acceso-1", refreshToken: "renovacion-1" });
    // Lo guardado antes sin cifrar se sigue leyendo
    assert.deepEqual(unsealItems({ protection: "file", items: { accessToken: "plano" } }), { accessToken: "plano" });
    assert.deepEqual(unsealItems(null), {});
  });
});
