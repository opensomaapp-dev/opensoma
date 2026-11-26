const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { createServer } = require("node:http");
const { randomBytes } = require("node:crypto");
const path = require("node:path");
const os = require("node:os");
const { createMobileLink, allowed, allowedRemote, meetProblem } = require("../lib/mobile.cjs");

test("lista cerrada: ver y actuar sobre corridas sí; Revisor, archivos, terminales o abrir cosas en la PC no", () => {
  assert.equal(allowed("GET", "/api/runs"), null);
  assert.equal(allowed("GET", "/api/tools"), null);
  // El chat con las herramientas ya no existe en el celular: ni sus chats ni sus adjuntos
  assert.match(allowed("POST", "/api/attachments", { nombre: "a.png" }), /No permitido/);
  assert.match(allowed("GET", "/api/attachments/0123456789abcdef?ancho=320&proyecto=x"), /No permitido/);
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
  // El tablero del proyecto (compartido por el repositorio) se puede ver; cambiarlo, lo hace cada PC por su cuenta
  assert.equal(allowed("GET", "/api/shared-board"), null);
  assert.equal(allowed("GET", "/api/shared-board?proyecto=abc"), null);
  assert.match(allowed("POST", "/api/shared-board", { op: "claim", id: "P-1" }), /No permitido/);
  // Salvo los pedidos entre oficinas: pedir, responder, dejar en espera de un frente y retirar
  for (const op of ["ask", "hold", "answer", "cancel", "say", "auto"]) assert.equal(allowed("POST", "/api/shared-board", { op, request: "R-1", text: "algo" }), null, op);
  for (const op of ["create", "edit", "finish", "release", "reopen", "remove", "move", "office", "deadline", "notes", undefined]) assert.match(allowed("POST", "/api/shared-board", { op, id: "P-1" }), /No permitido/, String(op));
  assert.match(allowed("POST", "/api/shared-board", null), /No permitido/);
  assert.match(allowed("GET", "/api/project/overview"), /No permitido/);
  // La propuesta de frentes de un director la aprueba una persona en la PC
  assert.match(allowed("GET", "/api/shared-board/plan"), /No permitido/);
  assert.match(allowed("POST", "/api/shared-board/plan", { action: "apply" }), /No permitido/);
  // Integrar los frentes crea una rama en la PC: tampoco
  assert.match(allowed("GET", "/api/shared-board/integration"), /No permitido/);
  assert.match(allowed("POST", "/api/shared-board/integration", {}), /No permitido/);
  // Cerrar el sprint (junta ramas y destraba lo que sigue), su objetivo y la retro: los decide una persona en la PC
  assert.match(allowed("GET", "/api/shared-board/sprint"), /No permitido/);
  for (const body of [{ op: "close" }, { op: "goal", n: 1, text: "x" }, { op: "decide", n: 1, id: "a", status: "accepted" }, { op: "proposal", action: "apply" }, { op: "brief", n: 1 }]) assert.match(allowed("POST", "/api/shared-board/sprint", body), /No permitido/, body.op);
  // La ayuda entre oficinas (prenderla es el permiso para subir ramas al remoto): la decide una persona en la PC
  assert.match(allowed("GET", "/api/shared-board/help"), /No permitido/);
  assert.match(allowed("POST", "/api/shared-board/help", { on: true }), /No permitido/);
  // La auditoría (quién hizo qué) se mira en la PC
  assert.match(allowed("GET", "/api/audit"), /No permitido/);
  assert.match(allowed("GET", "/api/audit?formato=csv"), /No permitido/);
  // Ni tomar una tarea del proyecto de costado, lanzando una sesión atada a ella
  assert.match(allowed("POST", "/api/runs", { order: "Hacer el backend de turnos", projectTask: "P-1" }), /desde la PC/);
  assert.match(allowed("DELETE", "/api/team"), /No permitido/);
  assert.match(allowed("DELETE", "/api/agent-chats/abc123def0"), /No permitido/);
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
  // Contestar lo que el arquitecto pregunta antes de armar el equipo; guardar la propuesta como archivo, no
  assert.equal(allowed("POST", "/api/architect/20261010-abcd", { action: "answers", answers: { p1: "Por mail" } }), null);
  assert.match(allowed("POST", "/api/architect/20261010-abcd", { action: "pack", name: "x" }), /no se puede hacer desde el celular/);
  assert.equal(allowed("GET", "/api/questions?run=20261010-0faa"), null);
  assert.match(allowed("GET", "/api/agent-chats"), /No permitido/);
  assert.match(allowed("POST", "/api/agent-chats/abcdef1234", { text: "hola" }), /No permitido/);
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
  // El aspecto de los agentes en la oficina clara: verlo, no cambiarlo
  assert.equal(allowed("GET", "/api/office/looks"), null);
  assert.match(allowed("POST", "/api/office/looks", { role: "dev", look: null }), /No permitido/);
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
      panelHits.push({ method: req.method, url: req.url, body, headers: req.headers, celular: req.headers["x-opensoma-celular"], piso: req.headers["x-opensoma-piso"], nombreCelular: req.headers["x-opensoma-celular-nombre"] });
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
  const link = createMobileLink({ getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }), getTeam: () => "backend", getConfig: () => config });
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
    // Con varias PCs en el celular, el aviso dice de cuál es (adelante su equipo por defecto, que dice qué hace esa
    // PC mejor que su nombre de red) y a cuál pasar al tocarlo
    assert.equal(pushes[0][0].title, `Backend · ${os.hostname()} · Aprobación pendiente`);
    assert.deepEqual(pushes[0][0].data, { equipo: "backend", corrida: "20261010-0faa", tipo: "gate", consulta: null, proyecto: null, proyectoNombre: null, pc: config.pcId, pcNombre: os.hostname() });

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

test("lista cerrada de otra PC: mirar siempre; lanzar, aprobar o detener según el permiso; lo demás, nunca", () => {
  const run = "/api/runs/20261010-0faa";
  // Mirar: lo mismo que el celular, con cualquier permiso
  for (const p of ["mirar", "lanzar", "aprobar", "administrar"]) {
    assert.equal(allowedRemote("GET", "/api/runs", null, p), null);
    assert.equal(allowedRemote("GET", "/api/shared-board", null, p), null);
    // El cupo de las herramientas de esta PC: solo verlo; avisar que ya se renovó es de quien está sentado en ella
    assert.equal(allowedRemote("GET", "/api/tools/limits", null, p), null);
    // Pedirle a la PC que revise de nuevo sus herramientas (la cuenta pudo cambiar): es mirar, con o sin proyecto
    assert.equal(allowedRemote("GET", "/api/onboarding?revisar=fondo", null, p), null);
    assert.equal(allowed("GET", "/api/onboarding?revisar=fondo&proyecto=abc"), null);
    assert.match(allowedRemote("DELETE", "/api/tools/limits?tool=codex", null, p), /Desde otra PC eso no se puede/);
    assert.match(allowedRemote("GET", "/api/secrets", null, p), /No permitido desde otra PC/);
  }
  // Aprobar y pedir cambios, y responder una consulta: desde «aprobar»
  for (const body of [{ action: "approve" }, { action: "reject", feedback: "falta el caso vacío" }]) {
    assert.match(allowedRemote("POST", run, body, "mirar"), /hace falta el permiso «aprobar» \(tenés «mirar»\)/);
    assert.match(allowedRemote("POST", run, body, "lanzar"), /hace falta el permiso «aprobar»/);
    assert.equal(allowedRemote("POST", run, body, "aprobar"), null);
    assert.equal(allowedRemote("POST", run, body, "administrar"), null);
  }
  assert.match(allowedRemote("POST", "/api/questions", { id: "q1", answer: "sí" }, "lanzar"), /permiso «aprobar»/);
  assert.equal(allowedRemote("POST", "/api/questions", { id: "q1", answer: "sí" }, "aprobar"), null);
  // Retomar, detener, destrabar y lanzar una orden: desde «lanzar»
  for (const action of ["resume", "stop", "guide", "skip"]) {
    assert.match(allowedRemote("POST", run, { action }, "mirar"), /hace falta el permiso «lanzar»/);
    assert.equal(allowedRemote("POST", run, { action }, "lanzar"), null);
  }
  assert.match(allowedRemote("POST", "/api/runs", { order: "Hacé algo" }, "mirar"), /permiso «lanzar»/);
  assert.equal(allowedRemote("POST", "/api/runs", { order: "Hacé algo" }, "lanzar"), null);
  assert.match(allowedRemote("POST", "/api/runs", { order: "x", projectTask: "P-1" }, "administrar"), /las toma y las lanza cada PC/);
  assert.match(allowedRemote("POST", "/api/runs", { order: "x", spec: { kind: "file", value: "C:\\Users\\x\\secreto.txt" } }, "administrar"), /Desde otra PC la especificación tiene que ser un archivo del proyecto/);
  // Lo que el celular puede y otra PC no, ni administrando: cambiar la herramienta de un rol, publicar, chats, arquitecto,
  // adjuntos, el tablero del proyecto y borrar
  const admin = "administrar";
  assert.match(allowedRemote("POST", run, { action: "role" }, admin), /no se puede hacer desde otra PC/);
  assert.match(allowedRemote("POST", run, { action: "publish" }, admin), /no se puede hacer desde otra PC/);
  for (const [m, r, b] of [["POST", "/api/agent-chats", {}], ["POST", "/api/architect", {}], ["POST", "/api/attachments", {}], ["POST", "/api/shared-board", { op: "claim", id: "P-1" }], ["POST", "/api/shared-board/integration", {}], ["POST", "/api/shared-board/sprint", { op: "close" }], ["GET", "/api/shared-board/sprint", null], ["POST", "/api/shared-board/help", { on: true }], ["GET", "/api/shared-board/help", null], ["POST", "/api/mobile/projects", { nombre: "x" }], [`${"POST"}`, run + "/chat", {}]]) {
    assert.match(allowedRemote(m, r, b, admin), /No permitido desde otra PC/, `${m} ${r}`);
  }
  assert.match(allowedRemote("DELETE", run, null, admin), /Desde otra PC eso no se puede/);
  assert.match(allowedRemote("PUT", run, null, admin), /Desde otra PC eso no se puede/);
  // Quien ya no es de la organización no puede nada, ni mirar
  assert.match(allowedRemote("GET", "/api/runs", null, null), /Ya no sos parte de la organización/);
  assert.match(allowedRemote("POST", run, { action: "approve" }, "dueño"), /Ya no sos parte de la organización/);
});

test("Meet: lo que una PC le puede decir a otra es una lista cerrada (llamar, atender, texto, voz, cortar) y nada más", () => {
  const ok = (cuerpo) => allowedRemote("POST", "/api/meet", cuerpo, "mirar");
  const llamada = "m-1a2b3c4d";
  for (const tipo of ["ring", "accept", "busy", "end"]) assert.equal(ok({ tipo, llamada }), null, tipo);
  assert.equal(ok({ tipo: "say", llamada, texto: "¿Cómo vienen?" }), null);
  assert.equal(ok({ tipo: "auto", llamada, texto: "Vamos 3 de 5 frentes" }), null);
  assert.equal(ok({ tipo: "ring", llamada, proyecto: "github.com/acme/turnos", aspecto: { body: "a", hair: "corto", topColor: "#112233", bottom: null } }), null);
  assert.equal(ok({ tipo: "voice", llamada, audio: "AAAA".repeat(1000), mime: "audio/webm;codecs=opus", segundos: 12 }), null);
  // Con cualquier permiso válido se puede hablar; sin ser parte de la organización, no
  assert.equal(allowedRemote("POST", "/api/meet", { tipo: "ring", llamada }, "administrar"), null);
  assert.match(allowedRemote("POST", "/api/meet", { tipo: "ring", llamada }, null), /Ya no sos parte/);
  // Lo que no entra
  assert.match(ok({ tipo: "borrar", llamada }), /desconocido/);
  assert.match(ok({ tipo: "say", llamada: "../x", texto: "hola" }), /a qué llamada/);
  assert.match(ok({ tipo: "say", llamada }), /Escribí el mensaje/);
  assert.match(ok({ tipo: "say", llamada, texto: "x".repeat(2001) }), /muy largo/);
  assert.match(ok({ tipo: "say", llamada, texto: "hola", ruta: "C:/secreto.txt" }), /no lleva «ruta»/);
  assert.match(ok({ tipo: "say", llamada, texto: "hola", audio: "AAAA" }), /Solo un mensaje de voz lleva audio/);
  assert.match(ok({ tipo: "voice", llamada, audio: "A".repeat(420_001), mime: "audio/webm", segundos: 30 }), /muy largo/);
  assert.match(ok({ tipo: "voice", llamada, audio: "<script>", mime: "audio/webm", segundos: 3 }), /no se entiende/);
  assert.match(ok({ tipo: "voice", llamada, audio: "AAAA", mime: "text/html", segundos: 3 }), /formato de audio/);
  assert.match(ok({ tipo: "voice", llamada, audio: "AAAA", mime: "audio/webm" }), /cuánto dura/);
  assert.match(ok({ tipo: "ring", llamada, aspecto: { body: "<img src=x>" } }), /Aspecto inválido/);
  assert.equal(meetProblem(null), "Mensaje de Meet desconocido");
  // Un archivo: en pedazos, solo documentos conocidos, con un nombre sin carpetas y hasta 4 MB
  const pedazo = { tipo: "file", llamada, archivo: "m-archivo1", nombre: "contrato-api.yaml", datos: "QUJD", parte: 0, partes: 2, tamano: 300_000 };
  assert.equal(ok(pedazo), null);
  assert.equal(ok({ ...pedazo, nombre: "Contrato de la API v2.PDF" }), null);
  for (const nombre of ["../contrato.yaml", "C:\\secreto.yaml", "carpeta/contrato.yaml", "virus.exe", "pagina.html", "script.js", ".env", "sin-extension"]) assert.match(ok({ ...pedazo, nombre }), /Ese tipo de archivo/, nombre);
  assert.match(ok({ ...pedazo, tamano: 4 * 1024 * 1024 + 1 }), /muy grande/);
  assert.match(ok({ ...pedazo, datos: "A".repeat(240_001) }), /pedazo/);
  assert.match(ok({ ...pedazo, datos: "<script>" }), /pedazo/);
  assert.match(ok({ ...pedazo, parte: 2 }), /mal partido/);
  assert.match(ok({ ...pedazo, partes: 33 }), /mal partido/);
  assert.match(ok({ ...pedazo, archivo: "" }), /de qué archivo/);
  assert.match(ok({ ...pedazo, texto: "y de paso un texto" }), /no lleva nada más/);
  assert.match(ok({ tipo: "say", llamada, texto: "hola", nombre: "contrato.yaml", datos: "QUJD" }), /Solo un archivo/);
  // Los avisos de «está escribiendo», «está grabando» y «dejó de hacerlo»: pasan, y no llevan nada más
  for (const tipo of ["typing", "recording", "idle"]) assert.equal(ok({ tipo, llamada }), null);
  assert.match(ok({ tipo: "typing", llamada, texto: "lo que voy escribiendo" }), /no lleva nada más/);
  assert.match(ok({ tipo: "recording", llamada, audio: "AAAA", mime: "audio/webm", segundos: 3 }), /no lleva nada más/);
  // El celular usa la misma línea y la misma lista para hablarle al Vos de una PC, y recoge lo que la PC le dejó
  assert.equal(allowed("POST", "/api/meet", { tipo: "ring", llamada }), null);
  assert.equal(allowed("POST", "/api/meet", { tipo: "say", llamada, texto: "¿Cómo vienen?" }), null);
  assert.match(allowed("POST", "/api/meet", { tipo: "say", llamada, texto: "hola", ruta: "x" }), /no lleva «ruta»/);
  assert.equal(allowed("GET", "/api/meet", null), null);
  // …pero otra PC no recoge lo que es para un celular
  assert.match(allowedRemote("GET", "/api/meet", null, "administrar"), /No permitido desde otra PC/);
});

test("pisos: otra PC de la misma cuenta mira las sesiones de esta y las puede dirigir, solo con lo de su lista cerrada", { timeout: 120_000 }, async () => {
  const email = `pisos-${randomBytes(3).toString("hex")}@ejemplo.com`;
  // Esta PC (la que tiene las sesiones) y la otra (la que mira)
  const here = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const there = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  // (lo que le llega por Meet a esta PC: en opensoma va a la pantalla)
  const meets = [];
  let nobodyHome = false;
  const linkHere = createMobileLink({ getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }), getConfig: () => here, onMeet: (m) => (nobodyHome ? false : (meets.push(m), true)) });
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

    // Lo que no está en la lista cerrada no sale de esta PC…
    assert.equal((await linkThere.floorRequest({ ...opts, ruta: "/api/secrets" })).status, 403);
    assert.equal((await linkThere.floorRequest({ ...opts, ruta: "/api/agent-chats", metodo: "POST", cuerpo: { tool: "codex" } })).status, 403);
    // …y si alguien arma el pedido a mano con el token, la otra PC lo rechaza igual, sin pasarlo al panel
    const hitsBefore = panelHits.length;
    const raw = (metodo, ruta, cuerpo) =>
      fetch(`${BRIDGE}/celular/pedido?pc=${here.pcId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens.get(here.pcId)}` },
        body: JSON.stringify({ metodo, ruta, cuerpo }),
      });
    for (const [metodo, ruta, cuerpo] of [["POST", "/api/agent-chats", { tool: "codex" }], ["DELETE", "/api/runs/20261010-0faa", null], ["POST", "/api/runs/20261010-0faa", { action: "publish" }], ["POST", "/api/shared-board", { op: "claim", id: "P-1" }]]) {
      const r = await raw(metodo, ruta, cuerpo);
      assert.equal(r.status, 403, `${metodo} ${ruta}`);
      assert.match((await r.json()).error, /otra PC/);
    }
    assert.ok(!panelHits.slice(hitsBefore).some((h) => h.method !== "GET"), "no llegó al panel");

    // Dirigir: es la misma persona en otra PC, así que puede aprobar. Al panel le llega de qué PC vino y con qué cuenta
    const approved = await linkThere.floorRequest({ ...opts, ruta: "/api/runs/20261010-0faa", metodo: "POST", cuerpo: { action: "approve" } });
    assert.equal(approved.status, 200);
    const hit = panelHits.slice(hitsBefore).find((h) => h.method === "POST");
    assert.ok(hit, "llegó al panel");
    assert.deepEqual([hit.url, decodeURIComponent(hit.headers["x-opensoma-otra-pc"]), decodeURIComponent(hit.headers["x-opensoma-cuenta"]), hit.headers["x-opensoma-celular"]], ["/api/runs/20261010-0faa", os.hostname(), email, undefined]);

    // Meet: la otra PC le habla a esta por la línea directa. No llega al panel: se le entrega a la pantalla
    const beforeMeet = panelHits.length;
    const ring = await linkThere.floorRequest({ ...opts, ruta: "/api/meet", metodo: "POST", cuerpo: { tipo: "ring", llamada: "m-abc123", proyecto: "github.com/acme/turnos" } });
    assert.deepEqual([ring.status, ring.body], [200, { ok: true }]);
    const said = await linkThere.floorRequest({ ...opts, ruta: "/api/meet", metodo: "POST", cuerpo: { tipo: "say", llamada: "m-abc123", texto: "¿Cómo vienen?" } });
    assert.equal(said.status, 200);
    assert.deepEqual(meets.map((m) => [m.de, m.mensaje.tipo, m.mensaje.texto ?? null]), [[os.hostname(), "ring", null], [os.hostname(), "say", "¿Cómo vienen?"]]);
    assert.equal(panelHits.length, beforeMeet, "Meet no pasa por el panel");
    // Lo que no es de la lista de Meet no sale de la PC que lo manda…
    assert.equal((await linkThere.floorRequest({ ...opts, ruta: "/api/meet", metodo: "POST", cuerpo: { tipo: "say", llamada: "m-abc123", texto: "hola", ruta: "C:/secreto" } })).status, 403);
    // …y armado a mano con el token, esta PC lo rechaza y no se lo entrega a la pantalla
    const forged = await raw("POST", "/api/meet", { tipo: "borrar", llamada: "m-abc123" });
    assert.equal(forged.status, 403);
    assert.equal(meets.length, 2);
    // Sin el proyecto abierto en esta PC (nadie para recibirlo), se avisa a quien llama
    nobodyHome = true;
    assert.equal((await linkThere.floorRequest({ ...opts, ruta: "/api/meet", metodo: "POST", cuerpo: { tipo: "ring", llamada: "m-abc124" } })).status, 503);
    nobodyHome = false;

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

test("organización: la PC de otro miembro mira y dirige según su permiso; si lo quitan, no puede nada; las novedades llegan", { timeout: 120_000 }, async () => {
  const tag = randomBytes(3).toString("hex");
  const ana = `ana-${tag}@ejemplo.com`;
  const beto = `beto-${tag}@ejemplo.com`;
  const sessions = {};
  const news = [];
  const make = (who, withPanel) => {
    const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
    const link = createMobileLink({
      getPanel: () => (withPanel ? { url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" } : null),
      getConfig: () => config,
      getSession: () => sessions[who] ?? null,
      health: () => ({ version: "9.9.9", sistema: "prueba" }),
      projectsSummary: async () => [{ path: "C:/x", name: "x" }],
      onNews: (n) => news.push([who, n.tema]),
    });
    link.start();
    return { link, config };
  };
  const a = make("ana", true);
  const b = make("beto", false);
  try {
    await until(() => a.link.status().estado === "conectado" && b.link.status().estado === "conectado");
    sessions.ana = (await a.link.signIn(ana, (await a.link.requestCode(ana)).codigo)).sesion;
    sessions.beto = (await b.link.signIn(beto, (await b.link.requestCode(beto)).codigo)).sesion;
    assert.equal(await a.link.organization(), null);
    assert.deepEqual(await b.link.floors(sessions.beto), [], "sin organización no se ven");

    // Ana crea la organización y suma a Beto solo para mirar
    const org = await a.link.organizationChange("crear", { nombre: "Estudio Sur" });
    assert.deepEqual([org.nombre, org.yo.permiso], ["Estudio Sur", "administrar"]);
    await a.link.organizationChange("miembro", { email: beto, permiso: "mirar", oficina: "Piso 2" });
    await assert.rejects(() => b.link.organizationChange("miembro", { email: beto, permiso: "administrar" }), /permiso de administrar/);
    await assert.rejects(() => a.link.organizationChange("borrar", {}), /Acción desconocida/);

    // Beto ve la PC de Ana entre sus pisos (con de quién es) y la mira
    const floors = await b.link.floors(sessions.beto);
    assert.deepEqual(floors.map((p) => [p.id, p.de, p.enLinea]), [[a.config.pcId, ana, true]]);
    const tokens = new Map();
    const opts = { sesion: sessions.beto, pc: a.config.pcId, getToken: (pc) => tokens.get(pc) ?? null, saveToken: (pc, t) => (t ? tokens.set(pc, t) : tokens.delete(pc)) };
    assert.equal((await b.link.floorRequest({ ...opts, ruta: "/api/runs" })).status, 200);
    // El resumen de los proyectos trae el estado de esa PC
    const summary = await b.link.floorRequest({ ...opts, ruta: "/api/mobile/summary" });
    assert.deepEqual(summary.body.salud, { version: "9.9.9", sistema: "prueba" });

    // Con «mirar» no aprueba: lo rechaza la PC de Ana, sin pasarlo al panel
    const before = panelHits.length;
    const denied = await b.link.floorRequest({ ...opts, ruta: "/api/runs/20261010-0faa", metodo: "POST", cuerpo: { action: "approve" } });
    assert.equal(denied.status, 403);
    assert.match(denied.body.error, /hace falta el permiso «aprobar» \(tenés «mirar»\)/);
    assert.ok(!panelHits.slice(before).some((h) => h.method === "POST"));

    // Ana le da «aprobar»: ahora sí, y queda con la cuenta de Beto y el nombre de su PC
    await a.link.organizationChange("miembro", { email: beto, permiso: "aprobar" });
    const ok = await b.link.floorRequest({ ...opts, ruta: "/api/runs/20261010-0faa", metodo: "POST", cuerpo: { action: "approve" } });
    assert.equal(ok.status, 200);
    const hit = panelHits.slice(before).find((h) => h.method === "POST");
    assert.deepEqual([decodeURIComponent(hit.headers["x-opensoma-cuenta"]), decodeURIComponent(hit.headers["x-opensoma-otra-pc"])], [beto, os.hostname()]);

    // Una PC avisa que cambió el tablero: la otra se entera (ella misma no)
    b.link.announce("tablero", "abc");
    await until(() => news.length > 0);
    assert.deepEqual(news, [["ana", "tablero"]]);
    b.link.announce("<mal>");

    // Ana lo quita de la organización: con el mismo token ya no puede ni mirar
    await a.link.organizationChange("quitar", { email: beto });
    const gone = await b.link.floorRequest({ ...opts, ruta: "/api/runs" });
    assert.equal(gone.status, 403);
    assert.match(gone.body.error, /Ya no sos parte de la organización/);
  } finally {
    a.link.stop();
    b.link.stop();
  }
});

test("cifrado de punta a punta: el celular y la PC se cifran entre sí, el puente no lee, y no se puede bajar a texto plano ni repetir un pedido", { timeout: 120_000 }, async () => {
  const e2e = require("../lib/e2e.cjs");
  const keys = e2e.newKeys();
  const pinned = new Map();
  const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const link = createMobileLink({
    getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" }),
    getConfig: () => config,
    getKeys: () => keys,
    trust: { get: (id) => pinned.get(id) ?? null, set: (id, v) => (v ? pinned.set(id, v) : pinned.delete(id)) },
  });
  link.start();
  const bridge = (path, token, body) =>
    fetch(`${BRIDGE}${path}?pc=${config.pcId}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  try {
    await until(() => link.status().estado === "conectado");
    assert.equal(link.status().cifrado, true);

    // El QR lleva la clave pública de la PC y un secreto de un solo uso que no pasa por el puente
    const code = await link.pairingCode();
    assert.equal(code.clave, keys.pub);
    assert.ok(e2e.isKey(code.secreto));
    const phone = e2e.newKeys();
    const paired = await (await bridge("/celular/vincular", null, { codigo: code.codigo, nombre: "Pixel", clave: phone.pub, firma: e2e.sign(code.secreto, phone.pub) })).json();
    assert.equal(paired.clavePc, keys.pub, "el puente reparte la clave pública de la PC");
    await until(() => link.status().celulares.some((c) => c.cifrado));
    const shown = link.status().celulares.find((c) => c.nombre === "Pixel");
    assert.deepEqual([shown.cifrado, shown.comprobado, shown.codigoSeguridad, shown.clave, shown.firma], [true, true, e2e.safetyCode(keys.pub, phone.pub), undefined, undefined], "comprobada con el secreto del QR; la pantalla no recibe las claves");

    // Un pedido cifrado: el puente lo pasa sin leerlo y la respuesta vuelve cifrada, con el estado de verdad adentro
    const ask = async (plain, from = phone) => {
      const sealed = e2e.seal(plain, keys.pub, from.sec);
      const res = await bridge("/celular/pedido", paired.token, { cifrado: sealed });
      const body = await res.json();
      return { http: res.status, body, sealed, plain: body.cifrado ? e2e.open(body.cifrado, keys.pub, from.sec) : null };
    };
    const before = panelHits.length;
    const ok = await ask({ t: Date.now(), metodo: "GET", ruta: "/api/runs" });
    assert.equal(ok.http, 200);
    assert.deepEqual(Object.keys(ok.body), ["cifrado"]);
    assert.deepEqual([ok.plain.status, ok.plain.cuerpo.items[0].status, ok.plain.re], [200, "waiting_approval", ok.sealed.n], "la respuesta nombra el pedido que contesta");
    assert.ok(panelHits.slice(before).some((h) => h.method === "GET" && h.url === "/api/runs"));
    // La lista cerrada vale igual: el rechazo también vuelve cifrado
    const denied = await ask({ t: Date.now(), metodo: "GET", ruta: "/api/secrets" });
    assert.deepEqual([denied.http, denied.plain.status], [200, 403]);
    assert.match(denied.plain.cuerpo.error, /No permitido/);
    // Una acción, con su cuerpo
    const hits = panelHits.length;
    const acted = await ask({ t: Date.now(), metodo: "POST", ruta: "/api/runs/20261010-0faa", cuerpo: { action: "approve" } });
    assert.equal(acted.plain.status, 200);
    assert.deepEqual(JSON.parse(panelHits.slice(hits).find((h) => h.method === "POST").body), { action: "approve" });

    // Este celular ya no puede pedir sin cifrar (el puente no lo puede «bajar» a texto plano)
    const plainHits = panelHits.length;
    const downgraded = await bridge("/celular/pedido", paired.token, { metodo: "POST", ruta: "/api/runs/20261010-0faa", cuerpo: { action: "approve" } });
    assert.equal(downgraded.status, 426);
    assert.match((await downgraded.json()).error, /va cifrado/);
    // El mismo pedido dos veces, uno viejo, uno alterado o cifrado con otra clave: no
    const once = e2e.seal({ t: Date.now(), metodo: "POST", ruta: "/api/runs/20261010-0faa", cuerpo: { action: "stop" } }, keys.pub, phone.sec);
    assert.equal((await bridge("/celular/pedido", paired.token, { cifrado: once })).status, 200);
    const again = await bridge("/celular/pedido", paired.token, { cifrado: once });
    assert.equal(again.status, 409);
    assert.match((await again.json()).error, /ya se atendió/);
    assert.equal((await ask({ t: Date.now() - 3_600_000, metodo: "GET", ruta: "/api/runs" })).http, 400);
    assert.equal((await ask({ metodo: "GET", ruta: "/api/runs" })).http, 400, "sin hora");
    const good = e2e.seal({ t: Date.now(), metodo: "GET", ruta: "/api/runs" }, keys.pub, phone.sec);
    assert.equal((await bridge("/celular/pedido", paired.token, { cifrado: { n: good.n, c: (good.c[0] === "A" ? "B" : "A") + good.c.slice(1) } })).status, 400);
    assert.equal((await ask({ t: Date.now(), metodo: "GET", ruta: "/api/runs" }, e2e.newKeys())).http, 400, "cifrado con una clave que no es la de este celular");
    assert.equal(panelHits.slice(plainHits).filter((h) => h.method === "POST").length, 1, "al panel llegó solo el pedido bueno");

    // Una clave ya puesta no se cambia desde el puente
    assert.equal((await bridge("/celular/clave", paired.token, { clave: e2e.newKeys().pub })).status, 409);

    // Un celular con la app de antes (sin claves) sigue andando sin cifrar…
    const code2 = await link.pairingCode();
    const old = await (await bridge("/celular/vincular", null, { codigo: code2.codigo, nombre: "Viejo" })).json();
    await until(() => link.status().celulares.some((c) => c.nombre === "Viejo"));
    assert.equal(link.status().celulares.find((c) => c.nombre === "Viejo").cifrado, false);
    assert.equal((await bridge("/celular/pedido", old.token, { metodo: "GET", ruta: "/api/runs" })).status, 200);
    // …hasta que se actualiza y sube su clave: desde ahí, cifrado (sin QR: la clave queda fija, pero no comprobada)
    const oldKeys = e2e.newKeys();
    const up = await (await bridge("/celular/clave", old.token, { clave: oldKeys.pub })).json();
    assert.equal(up.clavePc, keys.pub);
    await until(() => link.status().celulares.find((c) => c.nombre === "Viejo")?.cifrado);
    assert.equal(link.status().celulares.find((c) => c.nombre === "Viejo").comprobado, false);
    assert.equal((await bridge("/celular/pedido", old.token, { metodo: "GET", ruta: "/api/runs" })).status, 426);
    const viaOld = await bridge("/celular/pedido", old.token, { cifrado: e2e.seal({ t: Date.now(), metodo: "GET", ruta: "/api/runs" }, keys.pub, oldKeys.sec) });
    assert.equal(e2e.open((await viaOld.json()).cifrado, keys.pub, oldKeys.sec).status, 200);
    // Un secreto de QR sirve una sola vez, y una firma hecha con otro secreto no comprueba nada
    const code3 = await link.pairingCode();
    const third = e2e.newKeys();
    await bridge("/celular/vincular", null, { codigo: code3.codigo, nombre: "Tercero", clave: third.pub, firma: e2e.sign(e2e.newSecret(), third.pub) });
    await until(() => link.status().celulares.some((c) => c.nombre === "Tercero" && c.cifrado));
    assert.equal(link.status().celulares.find((c) => c.nombre === "Tercero").comprobado, false);
    // Al desvincularlo, su clave se olvida
    const gone = link.status().celulares.find((c) => c.nombre === "Tercero");
    link.unlink(gone.id);
    await until(() => !link.status().celulares.some((c) => c.id === gone.id));
    assert.equal(pinned.has(gone.id), false);
  } finally {
    link.stop();
  }
});

test("cifrado entre PCs: una PC mira y dirige a otra de la cuenta con todo cifrado de punta a punta", { timeout: 120_000 }, async () => {
  const e2e = require("../lib/e2e.cjs");
  const email = `cifrado-${randomBytes(3).toString("hex")}@ejemplo.com`;
  const make = (withPanel, team = null) => {
    const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
    const keys = e2e.newKeys();
    const pinned = new Map();
    const link = createMobileLink({
      getPanel: () => (withPanel ? { url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/wa-users-service" } : null),
      getTeam: () => team,
      getConfig: () => config,
      getKeys: () => keys,
      trust: { get: (id) => pinned.get(id) ?? null, set: (id, v) => (v ? pinned.set(id, v) : pinned.delete(id)) },
    });
    link.start();
    return { link, config, keys };
  };
  const here = make(true);
  const there = make(false, "backend-java");
  try {
    await until(() => here.link.status().estado === "conectado" && there.link.status().estado === "conectado");
    await here.link.signIn(email, (await here.link.requestCode(email)).codigo);
    const { sesion } = await there.link.signIn(email, (await there.link.requestCode(email)).codigo);
    const tokens = new Map();
    const opts = { sesion, pc: here.config.pcId, getToken: (pc) => tokens.get(pc) ?? null, saveToken: (pc, t) => (t ? tokens.set(pc, t) : tokens.delete(pc)) };
    const before = panelHits.length;
    const runs = await there.link.floorRequest({ ...opts, ruta: "/api/runs" });
    assert.deepEqual([runs.status, runs.body.items[0].status], [200, "waiting_approval"]);
    // Lo que guardó: su token y la clave pública de la otra PC, que queda fija
    assert.deepEqual(Object.keys(JSON.parse(tokens.get(here.config.pcId))), ["t", "k"]);
    assert.equal(JSON.parse(tokens.get(here.config.pcId)).k, here.keys.pub);
    const visor = here.link.status().celulares.find((c) => c.visor);
    assert.deepEqual([visor.cifrado, visor.codigoSeguridad], [true, e2e.safetyCode(here.keys.pub, there.keys.pub)]);
    // Dirigir también va cifrado, y lo que no está en la lista vuelve rechazado (cifrado) sin llegar al panel
    const approved = await there.link.floorRequest({ ...opts, ruta: "/api/runs/20261010-0faa", metodo: "POST", cuerpo: { action: "approve" } });
    assert.equal(approved.status, 200);
    assert.deepEqual(JSON.parse(panelHits.slice(before).find((h) => h.method === "POST").body), { action: "approve" });
    // Y queda anotado de qué PC vino con su equipo por defecto (viaja dentro del pedido cifrado): por él se la reconoce
    assert.equal(decodeURIComponent(panelHits.slice(before).find((h) => h.method === "POST").headers["x-opensoma-otra-pc"]), `${os.hostname()} · equipo Backend Java`);
    // Con ese token ya no se puede pedir sin cifrar
    const raw = await fetch(`${BRIDGE}/celular/pedido?pc=${here.config.pcId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${JSON.parse(tokens.get(here.config.pcId)).t}` }, body: JSON.stringify({ metodo: "GET", ruta: "/api/runs" }) });
    assert.equal(raw.status, 426);
  } finally {
    here.link.stop();
    there.link.stop();
  }
});

test("Meet con el celular: le habla al Vos de la PC por la misma línea y recoge lo que la PC le deja dicho", { timeout: 120_000 }, async () => {
  const config = { url: BRIDGE, pcId: randomBytes(10).toString("hex"), secret: randomBytes(32).toString("hex") };
  const got = [];
  const link = createMobileLink({ getPanel: () => ({ url: "http://127.0.0.1:8788", projectRoot: "C:/Workspaces/turnos" }), getConfig: () => config, onMeet: (m) => (got.push(m), true) });
  link.start();
  try {
    await until(() => link.status().estado === "conectado");
    const { codigo, pcId } = await link.pairingCode();
    const { token, celular } = await (await fetch(`${BRIDGE}/celular/vincular?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, nombre: "Pixel" }) })).json();
    const send = (metodo, cuerpo) => fetch(`${BRIDGE}/celular/pedido?pc=${pcId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ metodo, ruta: "/api/meet", ...(cuerpo ? { cuerpo } : {}) }) });
    await until(() => link.status().celulares.some((c) => !c.visor));
    const phone = celular?.id ?? link.status().celulares.find((c) => !c.visor).id;
    const before = panelHits.length;

    // El celular llama y escribe: llega a la pantalla de la PC con el nombre del celular
    assert.equal((await send("POST", { tipo: "ring", llamada: "m-cel001" })).status, 200);
    assert.equal((await send("POST", { tipo: "say", llamada: "m-cel001", texto: "¿Cómo vienen?" })).status, 200);
    assert.deepEqual(got.map((m) => [m.de, m.celular, m.mensaje.tipo]), [["Pixel", phone, "ring"], ["Pixel", phone, "say"]]);
    // Lo que no es de la lista no llega a la pantalla
    assert.equal((await send("POST", { tipo: "say", llamada: "m-cel001", texto: "hola", ruta: "C:/x" })).status, 403);
    assert.equal(got.length, 2);

    // La PC le contesta: se lo deja dicho y el celular lo recoge una sola vez
    assert.equal(link.meetToPhone(phone, { tipo: "accept", llamada: "m-cel001" }), null);
    assert.equal(link.meetToPhone(phone, { tipo: "auto", llamada: "m-cel001", texto: "3 de 5 frentes terminados" }), null);
    assert.match(link.meetToPhone(phone, { tipo: "borrar", llamada: "m-cel001" }), /desconocido/);
    assert.match(link.meetToPhone("otro-celular", { tipo: "accept", llamada: "m-cel001" }), /ya no está vinculado/);
    const first = await (await send("GET")).json();
    assert.deepEqual(first.items.map((m) => [m.tipo, m.texto ?? null]), [["accept", null], ["auto", "3 de 5 frentes terminados"]]);
    assert.deepEqual((await (await send("GET")).json()).items, []);
    assert.equal(panelHits.length, before, "Meet no pasa por el panel");
  } finally {
    link.stop();
  }
});
