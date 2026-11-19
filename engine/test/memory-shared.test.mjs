// La memoria compartida entre PCs (`memory/shared.mjs`), con git de verdad: dos oficinas y un remoto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { forget, listMemory, remember } from "../src/memory/store.mjs";
import { mergeMemory, syncMemory } from "../src/memory/shared.mjs";
import { createSharedTask, sharedBoard } from "../src/board/shared.mjs";

const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
function twoOffices() {
  const base = mkdtempSync(join(tmpdir(), "opensoma-memoria-"));
  const remote = join(base, "remoto.git");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  const office = (name) => {
    const dir = join(base, name);
    git(base, "clone", "-q", remote, dir);
    for (const [k, v] of [["user.name", name], ["user.email", `${name}@empresa.test`], ["commit.gpgsign", "false"]]) git(dir, "config", k, v);
    return dir;
  };
  const a = office("oficina-a");
  writeFileSync(join(a, "README.md"), "# App\n");
  git(a, "add", "-A");
  git(a, "commit", "-q", "-m", "inicio");
  git(a, "push", "-q", "origin", "HEAD:main");
  return { base, remote, a, b: office("oficina-b") };
}
const clean = (base) => rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const texts = (root) => listMemory(root).map((i) => i.texto).sort();

test("juntar dos memorias: la misma nota queda una vez, y lo que se sacó a mano no vuelve", () => {
  const a = { items: [{ id: "a1", texto: "Se compila con npm run build", tipo: "comando", at: "2026-11-10T10:00:00.000Z", veces: 2, de: "PC-A" }], forgotten: {} };
  const b = {
    items: [
      { id: "b1", texto: "se compila con npm run build.", tipo: "comando", at: "2026-11-12T10:00:00.000Z", veces: 1, de: "PC-B" },
      { id: "b2", texto: "El puerto 3000 está tomado en esta red", tipo: "trampa", at: "2026-11-11T10:00:00.000Z", veces: 1, de: "PC-B" },
    ],
    forgotten: { "el puerto 3000 está tomado en esta red": "2026-11-12T00:00:00.000Z" },
  };
  const m = mergeMemory(a, b);
  assert.deepEqual(m.items.map((i) => [i.id, i.veces, i.de]), [["b1", 2, "PC-A"]], "la más reciente, con la cuenta más alta y la PC que la dijo primero");
  // Anotada de nuevo después de haberla sacado: vuelve
  const again = mergeMemory(m, { items: [{ id: "c1", texto: "El puerto 3000 está tomado en esta red", tipo: "trampa", at: "2026-11-13T10:00:00.000Z", veces: 1, de: "PC-C" }], forgotten: {} });
  assert.equal(again.items.length, 2);
});

test("lo que aprende una oficina le llega a la otra, y lo que una saca se saca en las dos", () => {
  const { base, remote, a, b } = twoOffices();
  try {
    remember(a, { texto: "Las pruebas se corren con npm test desde la raíz", tipo: "comando", rol: "dev" });
    // Un proyecto de una sola PC no sube nada
    assert.deepEqual(syncMemory(a, { by: { floor: "PC-A" } }), { shared: false, offline: false, pulled: 0, pushed: 0, error: null });
    assert.equal(git(remote, "for-each-ref", "refs/opensoma/"), "");
    // Cuando el proyecto usa el tablero compartido, la memoria también se comparte
    createSharedTask(a, { title: "Backend", by: { floor: "PC-A" } });
    sharedBoard(b);
    assert.deepEqual(syncMemory(a, { by: { floor: "PC-A" } }), { shared: true, offline: false, pulled: 0, pushed: 1, error: null });
    remember(b, { texto: "En Windows el build necesita rutas cortas", tipo: "trampa", rol: "tester" });
    assert.deepEqual(syncMemory(b, { by: { floor: "PC-B" } }), { shared: true, offline: false, pulled: 1, pushed: 1, error: null });
    assert.deepEqual(texts(b), ["En Windows el build necesita rutas cortas", "Las pruebas se corren con npm test desde la raíz"]);
    assert.equal(listMemory(b).find((i) => /npm test/.test(i.texto)).de, "PC-A", "cada nota dice de qué PC salió");
    assert.equal(syncMemory(a, { by: { floor: "PC-A" } }).pulled, 1);
    assert.deepEqual(texts(a), texts(b));
    // Nada nuevo: no sube nada
    const tip = git(remote, "rev-parse", "refs/opensoma/memoria");
    assert.deepEqual(syncMemory(a, { by: { floor: "PC-A" } }), { shared: true, offline: false, pulled: 0, pushed: 0, error: null });
    assert.equal(git(remote, "rev-parse", "refs/opensoma/memoria"), tip);
    // A saca una nota que quedó vieja: se va también de B
    forget(a, listMemory(a).find((i) => /rutas cortas/.test(i.texto)).id);
    syncMemory(a, { by: { floor: "PC-A" } });
    syncMemory(b, { by: { floor: "PC-B" } });
    assert.deepEqual(texts(b), ["Las pruebas se corren con npm test desde la raíz"]);
    // Sin conexión no tira ni cambia nada
    git(b, "remote", "set-url", "origin", join(base, "no-existe.git"));
    remember(b, { texto: "El remoto a veces tarda en responder", tipo: "dato" });
    const off = syncMemory(b, { by: { floor: "PC-B" } });
    assert.deepEqual([off.shared, off.offline], [true, true]);
    assert.equal(texts(b).length, 2);
  } finally {
    clean(base);
  }
});
