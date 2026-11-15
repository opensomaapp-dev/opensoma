// El cifrado de punta a punta (`lib/e2e.cjs`) y que la app del celular (`mobile/app/src/lib/e2e.ts`) habla lo mismo.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const e2e = require("../lib/e2e.cjs");

test("lo que cifra una punta solo lo abre la otra; alterado, o con otra clave, no abre", () => {
  const pc = e2e.newKeys();
  const phone = e2e.newKeys();
  const other = e2e.newKeys();
  assert.ok(e2e.isKey(pc.pub) && e2e.isKey(phone.pub));
  const message = { t: 1, metodo: "POST", ruta: "/api/runs/20261115-ab12", cuerpo: { action: "reject", feedback: "Falta el caso vacío — ¿y los acentos? 🙂" } };
  const sealed = e2e.seal(message, pc.pub, phone.sec);
  assert.deepEqual(Object.keys(sealed), ["n", "c"]);
  assert.ok(!sealed.c.includes("reject"), "no se lee");
  assert.deepEqual(e2e.open(sealed, phone.pub, pc.sec), message);
  // Otra punta no lo abre; tampoco si dice venir de otro
  assert.equal(e2e.open(sealed, phone.pub, other.sec), undefined);
  assert.equal(e2e.open(sealed, other.pub, pc.sec), undefined);
  // Alterado en el camino
  const flipped = { n: sealed.n, c: (sealed.c[0] === "A" ? "B" : "A") + sealed.c.slice(1) };
  assert.equal(e2e.open(flipped, phone.pub, pc.sec), undefined);
  for (const bad of [null, {}, { n: "x", c: "y" }, { n: sealed.n }, "texto"]) assert.equal(e2e.open(bad, phone.pub, pc.sec), undefined);
  // Dos veces lo mismo no da lo mismo
  assert.notEqual(e2e.seal(message, pc.pub, phone.sec).c, sealed.c);
});

test("el secreto del código QR prueba de quién es una clave; el código de seguridad es el mismo en las dos puntas", () => {
  const pc = e2e.newKeys();
  const phone = e2e.newKeys();
  const secret = e2e.newSecret();
  const signature = e2e.sign(secret, phone.pub);
  assert.equal(e2e.verify(secret, signature, phone.pub), true);
  // Otra clave (la que pondría alguien en el medio), otro secreto o una firma rota: no
  assert.equal(e2e.verify(secret, signature, e2e.newKeys().pub), false);
  assert.equal(e2e.verify(e2e.newSecret(), signature, phone.pub), false);
  assert.equal(e2e.verify(secret, null, phone.pub), false);
  assert.equal(e2e.verify("corto", signature, phone.pub), false);
  const code = e2e.safetyCode(pc.pub, phone.pub);
  assert.match(code, /^\d{3} \d{3}$/);
  assert.equal(e2e.safetyCode(phone.pub, pc.pub), code, "no importa el orden");
  assert.notEqual(e2e.safetyCode(pc.pub, e2e.newKeys().pub), code);
  assert.equal(e2e.safetyCode(pc.pub, "no es una clave"), null);
});

test("la app del celular y la PC hablan el mismo cifrado (se abren una a la otra)", async () => {
  // El módulo del celular es TypeScript sin nada de React Native: node lo carga tal cual
  const phoneLib = await import(pathToFileURL(path.join(__dirname, "..", "..", "mobile", "app", "src", "lib", "e2e.ts")).href);
  const pc = e2e.newKeys();
  const phone = phoneLib.newKeys();
  assert.ok(e2e.isKey(phone.pub) && phoneLib.isKey(pc.pub));
  const text = "Aprobá — ñandú, 日本語, 🙂 y un texto largo: " + "x".repeat(20_000);
  // Celular → PC
  const request = phoneLib.seal({ t: 5, metodo: "POST", ruta: "/api/questions", cuerpo: { answer: text } }, pc.pub, phone.sec);
  assert.deepEqual(e2e.open(request, phone.pub, pc.sec), { t: 5, metodo: "POST", ruta: "/api/questions", cuerpo: { answer: text } });
  // PC → celular
  const response = e2e.seal({ status: 200, cuerpo: { ok: true, texto: text }, re: request.n }, phone.pub, pc.sec);
  assert.deepEqual(phoneLib.open(response, pc.pub, phone.sec), { status: 200, cuerpo: { ok: true, texto: text }, re: request.n });
  assert.equal(phoneLib.open(response, pc.pub, phoneLib.newKeys().sec), undefined);
  // La firma del QR que hace el celular la comprueba la PC, y el código de seguridad es el mismo
  const secret = e2e.newSecret();
  assert.equal(e2e.verify(secret, phoneLib.sign(secret, phone.pub), phone.pub), true);
  assert.equal(phoneLib.safetyCode(pc.pub, phone.pub), e2e.safetyCode(phone.pub, pc.pub));
  // El base64 del celular es el de siempre
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) % 256);
  for (const n of [0, 1, 2, 3, 31, 32, 300]) {
    assert.equal(phoneLib.toBase64(bytes.subarray(0, n)), Buffer.from(bytes.subarray(0, n)).toString("base64"));
    assert.deepEqual([...phoneLib.fromBase64(Buffer.from(bytes.subarray(0, n)).toString("base64"))], [...bytes.subarray(0, n)]);
  }
});
