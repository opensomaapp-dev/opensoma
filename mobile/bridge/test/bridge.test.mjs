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
  assert.deepEqual(estado, { enLinea: true, pc: "PC de prueba", proyecto: "wa-users-service", equipo: null, celular: "Pixel de Marcelo" });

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
  pc.send({ tipo: "hola", nombre: "Notebook", proyecto: "prueba", equipo: "backend" });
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
  assert.deepEqual({ id: phone.pcs[0].id, enLinea: phone.pcs[0].enLinea, proyecto: phone.pcs[0].proyecto, equipo: phone.pcs[0].equipo }, { id, enLinea: true, proyecto: "prueba", equipo: "backend" }, "con el equipo por defecto del proyecto abierto");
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

// ─── Varias PCs y varias cuentas ────────────────────────────────────────────────────────────────────────────────

const post = (path, body, token) =>
  fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (path, token) => fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });

/** Una PC conectada que entró con esa cuenta. */
async function pcWithAccount(email, nombre) {
  const id = randomBytes(10).toString("hex");
  const sec = randomBytes(32).toString("hex");
  const pc = await connectPc(sec, id);
  pc.send({ tipo: "hola", nombre, proyecto: "turnos" });
  await pc.next("bienvenida");
  const { codigo } = await (await post("/cuenta/codigo", { email })).json();
  const { sesion } = await (await post("/cuenta/entrar", { email, codigo, tipo: "pc", nombre, pc: id, secreto: sec })).json();
  await pc.next("cuenta");
  return { ...pc, id, sesion };
}
const quiet = (pc, tipo, ms = 1500) => Promise.race([pc.next(tipo), new Promise((r) => setTimeout(() => r(null), ms))]);

test("novedades: una PC avisa que cambió el tablero y las otras PCs de la cuenta se enteran (ella no)", { timeout: 90_000 }, async () => {
  const email = `equipo-${randomBytes(3).toString("hex")}@ejemplo.com`;
  const a = await pcWithAccount(email, "PC-A");
  const b = await pcWithAccount(email, "PC-B");
  a.send({ tipo: "novedad", tema: "tablero", proyecto: "abc123" });
  assert.deepEqual(await b.next("novedad"), { tipo: "novedad", tema: "tablero", proyecto: "abc123" });
  assert.equal(await quiet(a, "novedad"), null, "la que avisa no recibe su propio aviso");
  // Un tema con forma rara no pasa
  a.send({ tipo: "novedad", tema: "<script>", proyecto: "x" });
  assert.equal(await quiet(b, "novedad"), null);
  // Una PC sin cuenta no tiene a quién avisar (y no rompe nada)
  const solo = await connectPc(randomBytes(32).toString("hex"), randomBytes(10).toString("hex"));
  solo.send({ tipo: "hola", nombre: "Sola", proyecto: "x" });
  await solo.next("bienvenida");
  solo.send({ tipo: "novedad", tema: "tablero" });
  assert.equal(await quiet(b, "novedad"), null);
  for (const p of [a, b, solo]) p.ws.close();
});

test("organización: varias cuentas, cada miembro con su permiso; sus PCs se ven, se vinculan como visor y la PC sabe quién pide", { timeout: 120_000 }, async () => {
  const tag = randomBytes(3).toString("hex");
  const ana = `ana-${tag}@ejemplo.com`;
  const beto = `beto-${tag}@ejemplo.com`;
  const a = await pcWithAccount(ana, "PC de Ana");
  const b = await pcWithAccount(beto, "PC de Beto");
  assert.deepEqual((await (await get("/cuenta/organizacion", a.sesion)).json()).organizacion, null);
  // Sin organización, la PC de otra cuenta no se ve ni se puede vincular
  assert.deepEqual((await (await get("/cuenta/pcs", b.sesion)).json()).deLaOrganizacion, []);
  assert.equal((await post("/cuenta/vincular", { pc: a.id }, b.sesion)).status, 403);

  // Ana crea la organización y suma a Beto para que pueda aprobar
  const org = (await (await post("/cuenta/organizacion", { nombre: "Estudio Sur" }, a.sesion)).json()).organizacion;
  assert.deepEqual([org.nombre, org.admin, org.yo.permiso], ["Estudio Sur", ana, "administrar"]);
  assert.equal((await post("/cuenta/organizacion/miembro", { email: beto, permiso: "dueño" }, a.sesion)).status, 400);
  const withBeto = (await (await post("/cuenta/organizacion/miembro", { email: beto.toUpperCase(), permiso: "aprobar", oficina: "Piso 2" }, a.sesion)).json()).organizacion;
  assert.deepEqual(withBeto.miembros.find((m) => m.email === beto), { email: beto, permiso: "aprobar", oficina: "Piso 2" });
  // Beto la ve con su permiso, y no puede sumar gente ni cambiarse el permiso
  const seen = (await (await get("/cuenta/organizacion", b.sesion)).json()).organizacion;
  assert.deepEqual([seen.nombre, seen.yo], ["Estudio Sur", { email: beto, permiso: "aprobar" }]);
  assert.equal((await post("/cuenta/organizacion/miembro", { email: `otro-${tag}@ejemplo.com`, permiso: "mirar" }, b.sesion)).status, 403);
  assert.equal((await post("/cuenta/organizacion/miembro", { email: beto, permiso: "administrar" }, b.sesion)).status, 403);
  // Una cuenta que ya está en una organización no se suma a otra
  const carla = await pcWithAccount(`carla-${tag}@ejemplo.com`, "PC de Carla");
  await post("/cuenta/organizacion", { nombre: "Otra" }, carla.sesion);
  assert.equal((await post("/cuenta/organizacion/miembro", { email: beto, permiso: "mirar" }, carla.sesion)).status, 409);

  // Cada uno ve las PCs del otro, y de quién son
  const pcsOfBeto = await (await get("/cuenta/pcs", b.sesion)).json();
  assert.deepEqual(pcsOfBeto.pcs.map((p) => p.id), [b.id], "las propias, como siempre");
  assert.deepEqual(pcsOfBeto.deLaOrganizacion.map((p) => [p.id, p.de, p.enLinea]), [[a.id, ana, true]]);
  // La PC de Beto se vincula con la de Ana como visor; la de Ana sabe que es Beto
  const link = await (await post("/cuenta/vincular", { pc: a.id }, b.sesion)).json();
  assert.ok(link.token);
  const linked = (await a.next("vinculado")).celular;
  assert.deepEqual([linked.nombre, linked.visor, linked.miembro], ["PC de Beto", true, beto]);
  // Sus pedidos llegan diciendo quién pide; también los que no son leer (qué se le permite lo decide la PC)
  const ask = (metodo, ruta, cuerpo) => fetch(`${BASE}/celular/pedido?pc=${a.id}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${link.token}` }, body: JSON.stringify({ metodo, ruta, cuerpo }) });
  const pending = ask("POST", "/api/runs/20261115-ab12", { action: "approve" });
  const req = await a.next("pedido");
  assert.deepEqual([req.metodo, req.ruta, req.cuerpo, req.visor, req.miembro, req.visorNombre], ["POST", "/api/runs/20261115-ab12", { action: "approve" }, true, beto, "PC de Beto"]);
  a.send({ tipo: "respuesta", id: req.id, status: 200, cuerpo: { ok: true } });
  assert.equal((await pending).status, 200);
  // Las novedades cruzan a las PCs de los otros miembros
  b.send({ tipo: "novedad", tema: "tablero", proyecto: "abc" });
  assert.equal((await a.next("novedad")).tema, "tablero");

  // Beto se va: deja de ver las PCs de Ana y ya no se puede vincular
  assert.equal((await post("/cuenta/organizacion/quitar", { email: beto }, b.sesion)).status, 200);
  assert.deepEqual((await (await get("/cuenta/organizacion", b.sesion)).json()).organizacion, null);
  assert.deepEqual((await (await get("/cuenta/pcs", b.sesion)).json()).deLaOrganizacion, []);
  assert.equal((await post("/cuenta/vincular", { pc: a.id }, b.sesion)).status, 403);
  // Si se va la que la creó, la organización se disuelve
  assert.equal((await post("/cuenta/organizacion/quitar", { email: ana }, a.sesion)).status, 200);
  assert.deepEqual((await (await get("/cuenta/organizacion", a.sesion)).json()).organizacion, null);
  for (const p of [a, b, carla]) p.ws.close();
});

test("otra PC de la misma cuenta se vincula como visor que puede operar (qué, lo decide la PC que recibe)", { timeout: 90_000 }, async () => {
  const email = `sola-${randomBytes(3).toString("hex")}@ejemplo.com`;
  const a = await pcWithAccount(email, "PC-A");
  const b = await pcWithAccount(email, "PC-B");
  const link = await (await post("/cuenta/vincular", { pc: a.id }, b.sesion)).json();
  const linked = (await a.next("vinculado")).celular;
  assert.deepEqual([linked.visor, linked.miembro ?? null], [true, null]);
  const pending = fetch(`${BASE}/celular/pedido?pc=${a.id}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${link.token}` }, body: JSON.stringify({ metodo: "POST", ruta: "/api/questions", cuerpo: { id: "q1" } }) });
  const req = await a.next("pedido");
  assert.deepEqual([req.metodo, req.visor, req.miembro], ["POST", true, null]);
  a.send({ tipo: "respuesta", id: req.id, status: 200, cuerpo: {} });
  assert.equal((await pending).status, 200);
  for (const p of [a, b]) p.ws.close();
});

test("cifrado de punta a punta: el puente reparte las claves públicas y pasa lo cifrado sin leerlo", { timeout: 90_000 }, async () => {
  const id = randomBytes(10).toString("hex");
  const pc = await connectPc(randomBytes(32).toString("hex"), id);
  // Las claves son 32 bytes en base64; acá no importa que sean de verdad (el puente no las usa)
  const key = () => randomBytes(32).toString("base64");
  const pcKey = key();
  pc.send({ tipo: "hola", nombre: "PC cifrada", proyecto: "x", clave: pcKey });
  await pc.next("bienvenida");
  const call = (path, token, body) =>
    fetch(`${BASE}${path}?pc=${id}`, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });

  // Al vincularse, el celular deja su clave pública (y su firma del QR) y recibe la de la PC
  pc.send({ tipo: "pedir-codigo" });
  const { codigo } = await pc.next("codigo");
  const phoneKey = key();
  const firma = { n: randomBytes(24).toString("base64"), c: randomBytes(48).toString("base64") };
  const paired = await (await call("/celular/vincular", null, { codigo, nombre: "Pixel", clave: phoneKey, firma })).json();
  assert.equal(paired.clavePc, pcKey);
  const linked = (await pc.next("vinculado")).celular;
  assert.deepEqual([linked.clave, linked.firma], [phoneKey, firma], "la PC recibe la clave y la firma: ella la comprueba");
  assert.equal((await (await call("/celular/estado", paired.token)).json()).clavePc, pcKey);

  // Un pedido cifrado pasa tal cual, y la respuesta cifrada vuelve tal cual
  const cifrado = { n: randomBytes(24).toString("base64"), c: randomBytes(200).toString("base64") };
  const pending = call("/celular/pedido", paired.token, { cifrado });
  const req = await pc.next("pedido");
  assert.deepEqual([req.cifrado, req.metodo, req.ruta, req.cuerpo, req.celular], [cifrado, undefined, undefined, undefined, linked.id], "el puente no ve qué se pide");
  const answer = { n: randomBytes(24).toString("base64"), c: randomBytes(300).toString("base64") };
  pc.send({ tipo: "respuesta", id: req.id, status: 200, cifrado: answer });
  const res = await pending;
  assert.deepEqual([res.status, await res.json()], [200, { cifrado: answer }]);
  // Algo con forma de cifrado pero roto no pasa como cifrado: es un pedido inválido
  assert.equal((await call("/celular/pedido", paired.token, { cifrado: { n: "corto", c: "x" } })).status, 400);

  // Un vínculo de antes sube su clave una vez; después no se puede cambiar
  pc.send({ tipo: "pedir-codigo" });
  const second = await (await call("/celular/vincular", null, { codigo: (await pc.next("codigo")).codigo, nombre: "Viejo" })).json();
  assert.equal((await pc.next("vinculado")).celular.clave, undefined);
  assert.equal((await call("/celular/clave", second.token, { clave: "no es una clave" })).status, 400);
  const oldKey = key();
  assert.deepEqual(await (await call("/celular/clave", second.token, { clave: oldKey })).json(), { ok: true, clavePc: pcKey });
  assert.ok((await pc.next("celulares")).celulares.some((c) => c.nombre === "Viejo" && c.clave === oldKey));
  assert.equal((await call("/celular/clave", second.token, { clave: oldKey })).status, 200, "la misma, de nuevo: no pasa nada");
  assert.equal((await call("/celular/clave", second.token, { clave: key() })).status, 409);
  pc.ws.close();
});
