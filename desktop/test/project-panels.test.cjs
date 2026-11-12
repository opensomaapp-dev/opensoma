const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createProjectPanels, projectId } = require("../lib/project-panels.cjs");

test("paneles en segundo plano: uno por proyecto reciente, el abierto se reusa, tope y apagado por inactividad", async () => {
  let clock = 0;
  const started = [];
  const stopped = [];
  const panels = createProjectPanels({
    start: async (root) => (started.push(root), { url: `http://127.0.0.1:${9000 + started.length}`, stop: () => stopped.push(root) }),
    recent: () => [{ path: "C:/p/abierto" }, { path: "C:/p/uno" }, { path: "C:/p/dos" }, { path: "C:/p/tres" }],
    openPanel: () => ({ url: "http://127.0.0.1:8000", projectRoot: "C:/p/abierto" }),
    idleMs: 1000,
    max: 2,
    now: () => clock,
  });
  try {
    // El abierto en la ventana: no se arranca nada
    assert.equal((await panels.panelFor(projectId("C:/p/abierto"))).url, "http://127.0.0.1:8000");
    assert.equal(started.length, 0);
    // Otro proyecto: se arranca una vez y se reusa
    const uno = await panels.panelFor(projectId("C:/p/uno"));
    assert.match(uno.projectRoot, /uno$/);
    await panels.panelFor(projectId("C:/p/uno"));
    assert.equal(started.length, 1);
    // Desconocido
    assert.equal(await panels.panelFor("nada"), null);
    // Tope de 2: el tercero apaga al usado hace más tiempo
    clock = 10;
    await panels.panelFor(projectId("C:/p/dos"));
    clock = 20;
    await panels.panelFor(projectId("C:/p/tres"));
    await new Promise((r) => setImmediate(r));
    assert.equal(panels.size(), 2);
    assert.match(stopped[0], /uno$/);
    // Inactividad: se apagan solos
    clock = 5000;
    panels.sweep();
    await new Promise((r) => setImmediate(r));
    assert.equal(panels.size(), 0);
    // Si se abre en la ventana, el de segundo plano se apaga
    await panels.panelFor(projectId("C:/p/dos"));
    panels.opened("C:/p/dos");
    assert.equal(panels.size(), 0);
  } finally {
    panels.stopAll();
  }
});
