// macOS y Linux: la app abierta desde el menú no trae el PATH de la terminal (`lib/shell-path.cjs`).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadShellPath, parseShellPath, userBinDirs } = require("../lib/shell-path.cjs");

test("PATH de la terminal: se toma lo que está entre las marcas, aunque el perfil imprima cosas propias", () => {
  const d = path.delimiter;
  assert.deepEqual(parseShellPath(`Bienvenido!\n__OPENSOMA_PATH__/a/bin${d}/b/bin${d}__OPENSOMA_PATH__\nchau`), ["/a/bin", "/b/bin"]);
  assert.deepEqual(parseShellPath("la terminal no contestó"), []);
});

test("PATH de la terminal: suma adelante las carpetas que faltan y existen (nvm, ~/.local/bin); una sola vez; en Windows, nada", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-path-"));
  try {
    const mk = (...p) => (fs.mkdirSync(path.join(home, ...p), { recursive: true }), path.join(home, ...p));
    const nvmOld = mk(".nvm", "versions", "node", "v20.1.0", "bin");
    const nvmNew = mk(".nvm", "versions", "node", "v22.10.0", "bin");
    const local = mk(".local", "bin");
    const fromShell = mk("otra", "bin");
    const sys = mk("usr", "bin");
    assert.equal(userBinDirs(home)[0], nvmNew, "de nvm, la versión más nueva");

    // La terminal contesta su PATH (con una carpeta que no existe: no se suma)
    const shell = (_exe, args, _opts, cb) => {
      assert.deepEqual(args.slice(0, 1), ["-ilc"], "terminal interactiva: nvm solo se carga ahí");
      cb(null, `__OPENSOMA_PATH__${[fromShell, path.join(home, "no-existe"), sys].join(path.delimiter)}__OPENSOMA_PATH__`);
    };
    const env = { PATH: sys, SHELL: "/bin/bash" };
    const added = await loadShellPath({ platform: "linux", env, execFileImpl: shell, home });
    assert.ok(added.includes(fromShell) && added.includes(nvmNew) && added.includes(local));
    assert.ok(!added.includes(nvmOld) && !added.includes(sys), "ni la versión vieja de Node ni lo que ya estaba");
    assert.equal(env.PATH.split(path.delimiter).at(-1), sys, "lo que ya estaba queda al final: gana el Node del usuario");
    assert.equal(env.OPENSOMA_SHELL_PATH, "1", "la marca para los procesos que lanza opensoma");
    assert.deepEqual(await loadShellPath({ platform: "linux", env, execFileImpl: shell, home }), [], "la segunda vez no pregunta");

    // La terminal no contesta (perfil roto, tarda): igual se suman las carpetas conocidas
    const env2 = { PATH: sys };
    const added2 = await loadShellPath({ platform: "linux", env: env2, execFileImpl: (_e, _a, _o, cb) => cb(new Error("timeout"), ""), home });
    assert.ok(added2.includes(nvmNew) && added2.includes(local));

    const env3 = { PATH: sys };
    assert.deepEqual(await loadShellPath({ platform: "win32", env: env3, execFileImpl: () => assert.fail("en Windows no se pregunta"), home }), []);
    assert.equal(env3.PATH, sys);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
