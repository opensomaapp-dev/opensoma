const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { createServer } = require("node:http");
const { randomBytes } = require("node:crypto");
const path = require("node:path");
const os = require("node:os");
const { createMobileLink, allowed } = require("../lib/mobile.cjs");

test("lista cerrada: ver y actuar sobre corridas sí; Revisor, archivos, terminales o abrir cosas en la PC no", () => {
  assert.equal(allowed("GET", "/api/runs"), null);
  assert.equal(allowed("GET", "/api/tools"), null);
  assert.equal(allowed("POST", "/api/attachments", { nombre: "a.png" }), null);
  assert.equal(allowed("GET", "/api/attachments/0123456789abcdef?ancho=320&proyecto=x"), null);
  assert.match(allowed("GET", "/api/attachments/0123456789abcdef"), /achicados/);
  assert.equal(allowed("GET", "/api/tools/flows"), null);
  assert.match(allowed("POST", "/api/tools", { name: "notion" }), /No permitido/);
  assert.match(allowed("PUT", "/api/tools/flows"), /Método/);
  assert.equal(allowed("DELETE", "/api/runs/20261010-0faa?proyecto=abc"), null);
  assert.match(allowed("DELETE", "/api/runs/20261010-0faa?rama=1"), /rama/);
  // El relevo entre PCs (subir una rama, bajar otra) no se maneja desde el celular ni desde otra PC
  assert.match(allowed("GET", "/api/runs/published"), /desde la PC/);
  assert.match(allowed("GET", "/api/runs/published?proyecto=abc"), /desde la PC/);
  assert.match(allowed("POST", "/api/runs/published", { id: "20261010-0faa" }), /desde la PC/);
  assert.match(allowed("POST", "/api/runs/20261010-0faa", { action: "publish" }), /no se puede hacer desde el celular/);
  // El tablero del proyecto (compartido por el repositorio) lo lee y lo cambia cada PC por su cuenta
  assert.match(allowed("GET", "/api/shared-board"), /No permitido/);
  assert.match(allowed("POST", "/api/shared-board", { op: "claim", id: "P-1" }), /No permitido/);
  assert.match(allowed("GET", "/api/project/overview"), /No permitido/);
  // La propuesta de frentes de un director la aprueba una persona en la PC
  assert.match(allowed("GET", "/api/shared-board/plan"), /No permitido/);
  assert.match(allowed("POST", "/api/shared-board/plan", { action: "apply" }), /No permitido/);
  // Integrar los frentes crea una rama en la PC: tampoco
  assert.match(allowed("GET", "/api/shared-board/integration"), /No permitido/);
  assert.match(allowed("POST", "/api/shared-board/integration", {}), /No permitido/);
  // Ni tomar una tarea del proyecto de costado, lanzando una sesión atada a ella
  assert.match(allowed("POST", "/api/runs", { order: "Hacer el backend de turnos", projectTask: "P-1" }), /desde la PC/);
  assert.match(allowed("DELETE", "/api/team"), /No permitido/);
  assert.equal(allowed("DELETE", "/api/agent-chats/abc123def0"), null);
  assert.equal(allowed("GET", "/api/runs/20261010-0faa?since=10"), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa", { action: "approve" }), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa", { action: "reject", feedback: "x" }), null);
  assert.equal(allowed("POST", "/api/runs", { order: "Hacé algo" }), null);
  // Nueva orden con equipo, sesión de la que parte y especificación: archivos solo del proyecto
  assert.equal(allowed("GET", "/api/teams"), null);
  assert.match(allowed("POST", "/api/teams", { action: "install", name: "pase" }), /No permitido/);
  assert.equal(allowed("POST", "/api/runs", { order: "x", team: "construccion", from: "20261010-0faa", spec: { kind: "file", value: "pedidos/2-construccion.md" } }), null);
  assert.equal(allowed("POST", "/api/runs", { order: "x", spec: { kind: "notion", value: "https://www.notion.so/x" } }), null);
  assert.match(allowed("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "REQUEST.md\n../../.ssh/id_rsa" } }), /archivo del proyecto/);
  assert.match(allowed("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "C:\\Users\\x\\secreto.txt" } }), /archivo del proyecto/);
  assert.match(allowed("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "docs\\..\\..\\fuera.md" } }), /archivo del proyecto/);
  assert.match(allowed("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "\\\\servidor\\compartido\\x.md" } }), /archivo del proyecto/);
  assert.match(allowed("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "/etc/passwd" } }), /archivo del proyecto/);
  assert.match(allowed("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "~/notas.md" } }), /archivo del proyecto/);
  assert.equal(allowed("POST", "/api/architect/20261010-abcd", { action: "install" }), null);
  assert.equal(allowed("GET", "/api/questions?run=20261010-0faa"), null);
  assert.equal(allowed("GET", "/api/agent-chats"), null);
  assert.equal(allowed("POST", "/api/agent-chats/abcdef1234", { text: "hola" }), null);
  assert.match(allowed("GET", "/api/agent-chats/../keys"), /No permitido/);
  // «Cómo seguir» desde el celular (la Oficina): indicación, saltear una tarea y otra herramienta para un rol
  assert.equal(allowed("POST", "/api/runs/20261010-0faa", { action: "guide", text: "usá la v2", task: null, resume: true }), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa", { action: "skip", task: "TASK-3", reason: "ya no hace falta" }), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa", { action: "role", role: "dev", tool: "codex", model: null }), null);
  assert.match(allowed("POST", "/api/runs/20261010-0faa", { action: "retry_start" }), /no se puede/);
  assert.match(allowed("POST", "/api/runs/20261010-0faa", { action: "takeover", step: 2 }), /no se puede/);
  // Chat con un agente de la sesión (la Oficina del celular): leer, empezar, mandar y reintentar; nada más
  // Las cartas de los agentes (la ficha de la Oficina): solo leerlas
  assert.equal(allowed("GET", "/api/runs/20261010-0faa/cards"), null);
  assert.match(allowed("POST", "/api/runs/20261010-0faa/cards", {}), /No permitido/);
  assert.match(allowed("GET", "/api/runs/20261010-0faa/cards/otra"), /No permitido/);
  assert.equal(allowed("GET", "/api/runs/20261010-0faa/chat"), null);
  assert.equal(allowed("GET", "/api/runs/20261010-0faa/chat/0a1b2c3d"), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa/chat", { role: "dev", text: "hola", adjuntos: [] }), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa/chat/0a1b2c3d", { action: "send", text: "dale" }), null);
  assert.equal(allowed("POST", "/api/runs/20261010-0faa/chat/0a1b2c3d", { action: "retry" }), null);
  assert.match(allowed("POST", "/api/runs/20261010-0faa/chat/0a1b2c3d", { action: "delete" }), /no se puede/);
  assert.match(allowed("DELETE", "/api/runs/20261010-0faa/chat/0a1b2c3d"), /No permitido/);
  assert.match(allowed("GET", "/api/runs/20261010-0faa/chat/../../keys"), /No permitido/);
  assert.equal(allowed("POST", "/api/questions", { run: "20261010-0faa", id: "abc123def4", answer: "Sí" }), null);
  assert.match(allowed("POST", "/api/runs/20261010-0faa", { action: "terminal", step: 3 }), /no se puede/);
  assert.match(allowed("POST", "/api/runs/20261010-0faa", { action: "open" }), /no se puede/);
  assert.match(allowed("GET", "/api/runs/20261010-0faa/revision"), /No permitido/);
  // Consumo de IA: el resumen de todos los proyectos (lo contesta opensoma) y el de un proyecto o sesión, por páginas
  assert.equal(allowed("GET", "/api/mobile/summary"), null);
  assert.match(allowed("POST", "/api/mobile/summary"), /No permitido/);
  assert.equal(allowed("GET", "/api/observability?pagina=1&desde=2026-10-01&sesiones=20261010-0faa&proyecto=abc"), null);
  assert.match(allowed("GET", "/api/observability?desde=2026-10-01"), /páginas/);
  assert.match(allowed("POST", "/api/observability?pagina=1"), /No permitido/);
  assert.match(allowed("GET", "/api/secrets"), /No permitido/);
  assert.match(allowed("GET", "/api/fs/browse"), /No permitido/);
  // El chat de la sesión sí (lo usa la Oficina), pero no otras rutas debajo de la sesión
  assert.match(allowed("POST", "/api/runs/20261010-0faa/revision", { file: "x" }), /No permitido/);
  assert.match(allowed("GET", "/api/runs/20261010-0faa/revision/raw"), /No permitido/);
  assert.match(allowed("PUT", "/api/runs"), /Método/);
  assert.match(allowed("GET", "/api/runs/../secrets"), /No permitido/);
});

// Integración con el puente real (simulador de Cloudflare)
const PORT = 8789;
const BRIDGE = `http://127.0.0.1:${PORT}`;
let wrangler;
let panel;
let pushes = [];
let pushServer;
const panelHits = [];

before(async () => {
  panel = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      panelHits.push({ method: req.method, url: req.url, body, celular: req.headers["x-opensoma-celular"], piso: req.headers["x-opensoma-piso"], nombreCelular: req.headers["x-opensoma-celular-nombre"] });
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/api/runs") return res.end(JSON.stringify({ items: [{ id: "20261010-0faa", status: "waiting_approval" }] }));
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => panel.listen(8788, "127.0.0.1", r));
  pushServer = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => (pushes.push(JSON.parse(body)), res.end("{}")));
  });
  await new Promise((r) => pushServer.listen(8796, "127.0.0.1", r));
  // Con node directo (sin shell): al terminar se corta el árbol entero (wrangler y su workerd)
  const bridgeDir = path.join(__dirname, "..", "..", "mobile", "bridge");
  wrangler = spawn(process.execPath, [path.join(bridgeDir, "node_modules", "wrangler", "bin", "wrangler.js"), "dev", "--port", String(PORT), "--ip", "127.0.0.1", "--var", "EXPO_PUSH_URL:http://127.0.0.1:8796/push", "MODO_PRUEBA:1"], {
    cwd: bridgeDir,
    stdio: "ignore",
  });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BRIDGE}/salud`)).ok) return;
    } catch {
      /* arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("wrangler dev no arrancó");
});

after(() => {
  panel?.close();
  pushServer?.close();
  // Sincrónico: con --test-force-exit un taskkill asincrónico no llegaba a correr y quedaba el puente prendido
  if (process.platform === "win32" && wrangler?.pid) spawnSync("taskkill", ["/pid", String(wrangler.pid), "/T", "/F"]);
  else wrangler?.kill();
});

const until = async (cond, ms = 10_000) => {
  for (let t = 0; t < ms && !cond(); t += 100) await new Promise((r) => setTimeout(r, 100));
  assert.ok(cond(), "no pasó a tiempo");
};

test("opensoma se conecta al puente, vincula un celular con el código y le contesta solo lo permitido; los avisos llegan", { timeout: 120_000 }, async () => {
  const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const link = createMobileLink({ getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }), getConfig: () => config });
  link.start();
  try {
    await until(() => link.status().estado === "conectado");

    const { codigo, pcId } = await link.pairingCode();
    assert.equal(pcId, config.pcId);
    const pair = await fetch(`${BRIDGE}/celular/vincular?pc=${pcId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codigo, nombre: "Pixel", push: "ExponentPushToken[x]" }),
    });
    const { token, proyecto } = await pair.json();
    assert.equal(proyecto, "wa-users-service");
    await until(() => link.status().celulares.length === 1);

    const ask = (metodo, ruta, cuerpo) =>
      fetch(`${BRIDGE}/celular/pedido?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ metodo, ruta, cuerpo }) });

    const runs = await ask("GET", "/api/runs");
    assert.equal(runs.status, 200);
    assert.equal((await runs.json()).items[0].status, "waiting_approval");

    const approve = await ask("POST", "/api/runs/20261010-0faa", { action: "approve" });
    assert.equal(approve.status, 200);
    assert.ok(panelHits.some((h) => h.method === "POST" && h.url === "/api/runs/20261010-0faa" && JSON.parse(h.body).action === "approve" && h.celular));
    // Con cada pedido va quién lo hace: la PC que lo atiende y el nombre del celular (el panel lo guarda con la acción)
    const aprobacion = panelHits.find((h) => h.method === "POST" && h.url === "/api/runs/20261010-0faa");
    assert.equal(decodeURIComponent(aprobacion.piso), require("node:os").hostname());
    assert.equal(typeof aprobacion.nombreCelular, "string");

    const forbidden = await ask("GET", "/api/runs/20261010-0faa/revision");
    assert.equal(forbidden.status, 403);
    assert.equal((await ask("POST", "/api/runs/20261010-0faa", { action: "terminal", step: 1 })).status, 403);
    assert.ok(!panelHits.some((h) => h.url.includes("/revision")), "lo prohibido nunca llega al panel");

    link.notify({ title: "Aprobación pendiente", body: "El equipo espera", runId: "20261010-0faa", kind: "gate" });
    await until(() => pushes.length > 0);
    // Con varias PCs en el celular, el aviso dice de cuál es y a cuál pasar al tocarlo
    assert.equal(pushes[0][0].title, `${os.hostname()} · Aprobación pendiente`);
    assert.deepEqual(pushes[0][0].data, { corrida: "20261010-0faa", tipo: "gate", consulta: null, proyecto: null, proyectoNombre: null, pc: config.pcId, pcNombre: os.hostname() });

    const phoneId = link.status().celulares[0].id;
    link.unlink(phoneId);
    await until(() => link.status().celulares.length === 0);
    assert.equal((await ask("GET", "/api/runs")).status, 401, "desvinculado: ya no puede pedir nada");
  } finally {
    link.stop();
  }
});

test("cuenta: opensoma entra con email y código; queda en la cuenta y la puede dejar", { timeout: 120_000 }, async () => {
  const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const link = createMobileLink({ getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }), getConfig: () => config });
  link.start();
  try {
    await until(() => link.status().estado === "conectado");
    assert.equal(link.status().cuenta, null);
    const email = `studio-${randomBytes(3).toString("hex")}@ejemplo.com`;
    const { codigo } = await link.requestCode(email); // en modo prueba vuelve en la respuesta; de verdad llega por email
    await assert.rejects(link.signIn(email, "999999x"), /incorrecto|venció/);
    const again = await link.requestCode(email);
    const r = await link.signIn(email, again.codigo);
    assert.match(r.sesion, /^[a-f0-9]{32}./);
    assert.equal(link.status().cuenta, email);
    assert.ok(codigo);
    // El celular, con la misma cuenta, ve esta PC
    const post = (pathname, body, token) =>
      fetch(`${BRIDGE}${pathname}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    const c = await (await post("/cuenta/codigo", { email })).json();
    const phone = await (await post("/cuenta/entrar", { email, codigo: c.codigo, tipo: "celular", nombre: "Pixel" })).json();
    assert.deepEqual(phone.pcs.map((x) => x.id), [config.pcId]);
    await link.signOut(r.sesion);
    assert.equal(link.status().cuenta, null);
  } finally {
    link.stop();
  }
});

test("varios proyectos: el celular pide la lista y mira otro proyecto (?proyecto=<id>) sin cambiar el abierto", { timeout: 120_000 }, async () => {
  // Otro panel: el de un proyecto que no está abierto en opensoma
  const other = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ items: [{ id: "otro-proyecto-run", url: req.url }] }));
  });
  await new Promise((r) => other.listen(8795, "127.0.0.1", r));
  const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const asked = [];
  const link = createMobileLink({
    getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }),
    getConfig: () => config,
    listProjects: () => [
      { id: "aaa111", nombre: "wa-users-service", ruta: "C:/Workspaces/wa-users-service", abierto: true, equipo: true },
      { id: "bbb222", nombre: "otro", ruta: "C:/Workspaces/otro", abierto: false, equipo: true },
    ],
    panelFor: async (id) => (asked.push(id), id === "bbb222" ? { url: "http://127.0.0.1:8795", projectRoot: "C:/Workspaces/otro" } : null),
    projectsRoot: () => "C:/Workspaces",
    createProject: async (nombre) => {
      if (nombre.includes("/")) throw new Error("El nombre no puede tener /");
      return { id: "ccc333", nombre, ruta: `C:/Workspaces/${nombre}` };
    },
    projectsSummary: async () => [{ id: "aaa111", name: "wa-users-service", consumption: { tokens: 1234 } }],
  });
  link.start();
  try {
    await until(() => link.status().estado === "conectado");
    const { codigo, pcId } = await link.pairingCode();
    const { token } = await (await fetch(`${BRIDGE}/celular/vincular?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, nombre: "Pixel" }) })).json();
    const ask = (ruta) => fetch(`${BRIDGE}/celular/pedido?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ metodo: "GET", ruta }) });

    const list = await (await ask("/api/mobile/projects")).json();
    assert.deepEqual(list.items.map((p) => [p.nombre, p.abierto]), [["wa-users-service", true], ["otro", false]]);
    assert.equal(list.carpeta, "C:/Workspaces");

    // Resumen de todos los proyectos: lo contesta opensoma (no va a ningún panel)
    const resumen = await (await ask("/api/mobile/summary")).json();
    assert.deepEqual(resumen.items.map((p) => [p.id, p.consumption.tokens]), [["aaa111", 1234]]);

    // Proyecto nuevo: el celular manda solo el nombre
    const post = (cuerpo) => fetch(`${BRIDGE}/celular/pedido?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ metodo: "POST", ruta: "/api/mobile/projects", cuerpo }) });
    const created = await post({ nombre: "Panadería" });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).proyecto.ruta, "C:/Workspaces/Panadería");
    const bad = await post({ nombre: "../a/b" });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /no puede tener/);

    // El otro proyecto: va a su panel, sin el parámetro proyecto
    const runs = await (await ask("/api/runs?proyecto=bbb222")).json();
    assert.equal(runs.items[0].id, "otro-proyecto-run");
    assert.equal(runs.items[0].url, "/api/runs");
    const detail = await (await ask("/api/runs/20261010-0faa?since=3&proyecto=bbb222")).json();
    assert.equal(detail.items[0].url, "/api/runs/20261010-0faa?since=3");
    // Sin proyecto: el abierto en opensoma
    assert.equal((await (await ask("/api/runs")).json()).items[0].status, "waiting_approval");
    // Un proyecto que ya no está
    assert.equal((await ask("/api/runs?proyecto=zzz999")).status, 404);
    // La lista cerrada sigue valiendo con proyecto
    assert.equal((await ask("/api/runs/20261010-0faa/revision?proyecto=bbb222")).status, 403);
    assert.deepEqual(asked, ["bbb222", "bbb222", "zzz999"]);
  } finally {
    link.stop();
    other.close();
  }
});

test("opensoma sin proyecto abierto: el celular sin proyecto elegido ve el último que se abrió (no un error)", { timeout: 120_000 }, async () => {
  const last = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ tools: [{ id: "codex", status: "lista" }], url: req.url }));
  });
  await new Promise((r) => last.listen(0, "127.0.0.1", r));
  const lastUrl = `http://127.0.0.1:${last.address().port}`;
  const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const asked = [];
  let projects = [{ id: "ddd444", nombre: "ultimo", ruta: "C:/Workspaces/ultimo", abierto: false, equipo: true }];
  const link = createMobileLink({
    getPanel: () => null, // opensoma en su pantalla de inicio
    getConfig: () => config,
    listProjects: () => projects,
    panelFor: async (id) => (asked.push(id), id === "ddd444" ? { url: lastUrl, projectRoot: "C:/Workspaces/ultimo" } : null),
  });
  link.start();
  try {
    await until(() => link.status().estado === "conectado");
    const { codigo, pcId } = await link.pairingCode();
    const { token } = await (await fetch(`${BRIDGE}/celular/vincular?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, nombre: "Pixel" }) })).json();
    const ask = (ruta) => fetch(`${BRIDGE}/celular/pedido?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ metodo: "GET", ruta }) });

    const res = await ask("/api/onboarding");
    assert.equal(res.status, 200);
    assert.equal((await res.json()).tools[0].id, "codex");
    assert.deepEqual(asked, ["ddd444"]);
    // Sin ningún proyecto en opensoma: un error que dice qué hacer
    projects = [];
    const none = await ask("/api/onboarding");
    assert.equal(none.status, 503);
    assert.match((await none.json()).error, /abrí uno/);
  } finally {
    link.stop();
    last.close();
  }
});

test("pisos: otra PC de la misma cuenta mira las sesiones de esta (visor), sin poder cambiar nada", { timeout: 120_000 }, async () => {
  const email = `pisos-${randomBytes(3).toString("hex")}@ejemplo.com`;
  // Esta PC (la que tiene las sesiones) y la otra (la que mira)
  const here = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const there = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const linkHere = createMobileLink({ getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }), getConfig: () => here });
  const linkThere = createMobileLink({ getPanel: () => null, getConfig: () => there });
  linkHere.start();
  linkThere.start();
  try {
    await until(() => linkHere.status().estado === "conectado" && linkThere.status().estado === "conectado");
    await linkHere.signIn(email, (await linkHere.requestCode(email)).codigo);
    const { sesion } = await linkThere.signIn(email, (await linkThere.requestCode(email)).codigo);
    // La otra PC ve esta en su lista de pisos (sin ella misma)
    const floors = await linkThere.floors(sesion);
    assert.deepEqual(floors.map((p) => [p.id, p.enLinea]), [[here.pcId, true]]);
    assert.deepEqual(await linkThere.floors(null), []);

    // La primera vez se vincula como visor y guarda su token; esta PC lo ve como otra PC que mira
    const tokens = new Map();
    const opts = { sesion, pc: here.pcId, getToken: (pc) => tokens.get(pc) ?? null, saveToken: (pc, t) => (t ? tokens.set(pc, t) : tokens.delete(pc)) };
    const runs = await linkThere.floorRequest({ ...opts, ruta: "/api/runs" });
    assert.equal(runs.status, 200);
    assert.equal(runs.body.items[0].status, "waiting_approval");
    assert.ok(tokens.get(here.pcId));
    await until(() => linkHere.status().celulares.some((c) => c.visor));

    // Solo mirar: ni la lista cerrada ni otro método
    assert.equal((await linkThere.floorRequest({ ...opts, ruta: "/api/secrets" })).status, 403);
    const hitsBefore = panelHits.length;
    const post = await fetch(`${BRIDGE}/celular/pedido?pc=${here.pcId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens.get(here.pcId)}` },
      body: JSON.stringify({ metodo: "POST", ruta: "/api/runs/20261010-0faa", cuerpo: { action: "approve" } }),
    });
    assert.equal(post.status, 403);
    assert.match((await post.json()).error, /solo se puede mirar/);
    assert.ok(!panelHits.slice(hitsBefore).some((h) => h.method === "POST"), "no llegó al panel");

    // Si esta PC lo desvincula, la otra se vuelve a vincular sola
    const visor = linkHere.status().celulares.find((c) => c.visor);
    linkHere.unlink(visor.id);
    await until(() => !linkHere.status().celulares.some((c) => c.id === visor.id));
    const again = await linkThere.floorRequest({ ...opts, ruta: "/api/runs" });
    assert.equal(again.status, 200);

    // Una PC no se vincula consigo misma
    const self = await linkThere.floorRequest({ ...opts, pc: there.pcId, getToken: () => null, ruta: "/api/runs" });
    assert.equal(self.status, 400);
    assert.match(self.body.error, /consigo misma/);
  } finally {
    linkHere.stop();
    linkThere.stop();
  }
});
