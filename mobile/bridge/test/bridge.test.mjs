import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

// El puente corre en el simulador de Cloudflare (wrangler dev); los avisos van a un "Expo Push" falso local.
const PORT = 8799;
const BASE = `http://127.0.0.1:${PORT}`;
let wrangler;
let pushes = [];
let pushServer;

before(async () => {
  pushServer = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      pushes.push(JSON.parse(body));
      res.end('{"data":[]}');
    });
  });
  await new Promise((r) => pushServer.listen(8798, "127.0.0.1", r));
  // Con node directo (sin shell): así al terminar se corta el árbol entero (wrangler y su workerd)
  wrangler = spawn(process.execPath, [fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url)), "dev", "--port", String(PORT), "--ip", "127.0.0.1", "--var", "EXPO_PUSH_URL:http://127.0.0.1:8798/push", "MODO_PRUEBA:1"], {
    cwd: new URL("..", import.meta.url),
    stdio: "ignore",
  });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BASE}/salud`)).ok) return;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("wrangler dev no arrancó");
});

after(() => {
  pushServer?.close();
  // Sincrónico: con --test-force-exit el proceso termina enseguida y un taskkill asincrónico no llegaba a correr
  if (process.platform === "win32" && wrangler?.pid) spawnSync("taskkill", ["/pid", String(wrangler.pid), "/T", "/F"]);
  else wrangler?.kill();
});

const pcId = randomBytes(10).toString("hex");
const secret = randomBytes(32).toString("hex");

function connectPc(sec = secret, id = pcId) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/pc/conectar?pc=${id}`, { headers: { Authorization: `Bearer ${sec}` } });
    const inbox = [];
    const waiters = [];
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      const w = waiters.findIndex((x) => x.tipo === m.tipo);
      if (w >= 0) waiters.splice(w, 1)[0].resolve(m);
      else inbox.push(m);
    });
    const next = (tipo) =>
      new Promise((res) => {
        const i = inbox.findIndex((m) => m.tipo === tipo);
        if (i >= 0) return res(inbox.splice(i, 1)[0]);
        waiters.push({ tipo, resolve: res });
      });
    ws.addEventListener("open", () => resolve({ ws, next, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.addEventListener("error", () => reject(new Error("no se pudo conectar")));
  });
}

const phone = (path, token, body) =>
  fetch(`${BASE}${path}?pc=${pcId}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test("la PC se conecta, el celular se vincula con el código, hace un pedido que la PC responde, y llegan los avisos", { timeout: 90_000 }, async () => {
  const pc = await connectPc();
  pc.send({ tipo: "hola", nombre: "PC de prueba", proyecto: "wa-users-service" });
  assert.deepEqual((await pc.next("bienvenida")).celulares, []);

  // Sin token: nada
  assert.equal((await phone("/celular/estado")).status, 401);

  // Código de vinculación de un solo uso
  pc.send({ tipo: "pedir-codigo" });
  const { codigo } = await pc.next("codigo");
  assert.match(codigo, /^[A-Z2-9]{8}$/);
  assert.equal((await phone("/celular/vincular", null, { codigo: "XXXXXXXX", nombre: "Pixel" })).status, 401, "código incorrecto");
  const pair = await phone("/celular/vincular", null, { codigo: codigo.toLowerCase(), nombre: "Pixel de Marcelo", push: "ExponentPushToken[prueba]" });
  assert.equal(pair.status, 200);
  const { token, pc: pcName } = await pair.json();
  assert.equal(pcName, "PC de prueba");
  assert.equal((await pc.next("vinculado")).celular.nombre, "Pixel de Marcelo");
  assert.equal((await phone("/celular/vincular", null, { codigo, nombre: "Otro" })).status, 410, "el código ya se usó");

  const estado = await (await phone("/celular/estado", token)).json();
  assert.deepEqual(estado, { enLinea: true, pc: "PC de prueba", proyecto: "wa-users-service", celular: "Pixel de Marcelo" });

  // Un pedido del celular: lo responde la PC
  const pending = phone("/celular/pedido", token, { metodo: "get", ruta: "/api/runs" });
  const req = await pc.next("pedido");
  assert.equal(req.metodo, "GET");
  assert.equal(req.ruta, "/api/runs");
  pc.send({ tipo: "respuesta", id: req.id, status: 200, cuerpo: { items: [{ id: "20261010-0faa" }] } });
  const res = await pending;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { items: [{ id: "20261010-0faa" }] });

  // Aviso de la PC → push al celular vinculado
  pushes = [];
  pc.send({ tipo: "aviso", titulo: "Aprobación pendiente", texto: "El equipo espera tu aprobación", datos: { corrida: "20261010-0faa" } });
  for (let i = 0; i < 40 && !pushes.length; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(pushes.length, 1);
  assert.deepEqual(pushes[0][0].to, "ExponentPushToken[prueba]");
  assert.equal(pushes[0][0].title, "Aprobación pendiente");
  assert.deepEqual(pushes[0][0].data, { corrida: "20261010-0faa" });

  // Otra PC con otro secreto no puede tomar este id
  await assert.rejects(connectPc(randomBytes(32).toString("hex")));

  // PC desconectada: el pedido avisa
  pc.ws.close();
  await new Promise((r) => setTimeout(r, 500));
  const off = await phone("/celular/pedido", token, { metodo: "GET", ruta: "/api/runs" });
  assert.equal(off.status, 503);

  // El celular se desvincula solo: su token deja de servir
  // (el runtime local tarda un instante en terminar de cerrar la conexión de la PC)
  await new Promise((r) => setTimeout(r, 300));
  const bye = await phone("/celular/desvincular", token, {});
  assert.equal(bye.status, 200);
  const after = await phone("/celular/pedido", token, { metodo: "GET", ruta: "/api/runs" });
  assert.equal(after.status, 401);
});

test("cuentas: opensoma y el celular entran con el mismo email y código; el celular ve la PC y se vincula sin QR", { timeout: 90_000 }, async () => {
  const id = randomBytes(10).toString("hex");
  const sec = randomBytes(32).toString("hex");
  const email = `persona-${randomBytes(3).toString("hex")}@ejemplo.com`;
  const post = (path, body, token) =>
    fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const pc = await connectPc(sec, id);
  pc.send({ tipo: "hola", nombre: "Notebook", proyecto: "prueba" });
  await pc.next("bienvenida");

  // opensoma: pide el código (en modo prueba vuelve en la respuesta; de verdad llega por email) y entra
  const c1 = await (await post("/cuenta/codigo", { email: email.toUpperCase() })).json();
  assert.match(c1.codigo, /^\d{6}$/);
  assert.equal((await post("/cuenta/entrar", { email, codigo: "000000x", tipo: "pc", nombre: "Notebook", pc: id, secreto: sec })).status, c1.codigo === "000000" ? 200 : 401);
  const c1b = await (await post("/cuenta/codigo", { email })).json();
  // Con un secreto que no es el de la PC no se la puede llevar a la cuenta
  const bad = await post("/cuenta/entrar", { email, codigo: c1b.codigo, tipo: "pc", nombre: "Notebook", pc: id, secreto: randomBytes(32).toString("hex") });
  assert.equal(bad.status, 401);
  const c1c = await (await post("/cuenta/codigo", { email })).json();
  const studio = await (await post("/cuenta/entrar", { email, codigo: c1c.codigo, tipo: "pc", nombre: "Notebook", pc: id, secreto: sec })).json();
  assert.match(studio.sesion, /^[a-f0-9]{32}\.[a-f0-9]{64}$/);
  assert.equal((await pc.next("cuenta")).email, email);
  // El código es de un solo uso
  assert.equal((await post("/cuenta/entrar", { email, codigo: c1c.codigo, tipo: "celular", nombre: "Pixel" })).status, 410);

  // Celular: entra con el mismo email, ve la PC en línea y se vincula
  const c2 = await (await post("/cuenta/codigo", { email })).json();
  const phone = await (await post("/cuenta/entrar", { email, codigo: c2.codigo, tipo: "celular", nombre: "Pixel" })).json();
  assert.equal(phone.pcs.length, 1);
  assert.deepEqual({ id: phone.pcs[0].id, enLinea: phone.pcs[0].enLinea, proyecto: phone.pcs[0].proyecto }, { id, enLinea: true, proyecto: "prueba" });
  const link = await (await post("/cuenta/vincular", { pc: id }, phone.sesion)).json();
  assert.equal(link.proyecto, "prueba");
  assert.equal((await pc.next("vinculado")).celular.nombre, "Pixel");

  // Con ese token hace pedidos como cualquier celular vinculado
  const pending = fetch(`${BASE}/celular/pedido?pc=${id}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${link.token}` }, body: JSON.stringify({ metodo: "GET", ruta: "/api/runs" }) });
  const req = await pc.next("pedido");
  pc.send({ tipo: "respuesta", id: req.id, status: 200, cuerpo: { items: [] } });
  assert.equal((await pending).status, 200);

  // Una PC de otra cuenta no se puede pedir
  assert.equal((await post("/cuenta/vincular", { pc: pcId }, phone.sesion)).status, 403);
  // Las rutas internas no se alcanzan desde afuera
  assert.equal((await fetch(`${BASE}/interno/info?pc=${id}`)).status, 404);
  // Sin sesión válida
  assert.equal((await fetch(`${BASE}/cuenta/pcs`, { headers: { Authorization: "Bearer nada" } })).status, 401);

  // opensoma cierra sesión: la PC deja la cuenta y el celular ya no la ve
  assert.equal((await post("/cuenta/salir", {}, studio.sesion)).status, 200);
  assert.equal((await pc.next("cuenta")).email, null);
  const pcs = await (await fetch(`${BASE}/cuenta/pcs`, { headers: { Authorization: `Bearer ${phone.sesion}` } })).json();
  assert.deepEqual(pcs.pcs, []);

  // Límite de códigos por hora
  for (let i = 0; i < 5; i++) await post("/cuenta/codigo", { email: `otro-${id}@ejemplo.com` });
  assert.equal((await post("/cuenta/codigo", { email: `otro-${id}@ejemplo.com` })).status, 429);
  pc.ws.close();
});
