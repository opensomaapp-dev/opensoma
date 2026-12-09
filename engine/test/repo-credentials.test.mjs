// La cuenta que la persona carga en opensoma para entrar a un repositorio de opensoma (`repos/credentials.mjs`): se
// guarda cifrada, le llega a git solo por el entorno y vale solo para esa dirección. Con git de verdad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountUsers, checkAccount, gitAuthEnv, removeAccount, saveAccount, scopeOf, withAccount } from "../src/repos/credentials.mjs";
import { addRepo, listRepos, removeRepo } from "../src/repos/opensoma-repos.mjs";
import { gitRemote } from "../src/run/relay.mjs";

const HOME = process.env.OPENSOMA_HOME || join(tmpdir(), `opensoma-test-${process.pid}`);
const FILE = join(HOME, "repositorios-claves.json");
const URL = "https://git.empresa.test/equipo/opensoma.git";
// Una clave larga y con caracteres raros, como las de verdad
const SECRET = "ghp_Clave%de$prueba'con\"cosas raras&=+/0123456789abcdefghijklmnopqrstuvwxyz";
const ID = "0123456789ab";

/** Corre algo sin las cuentas de git de quien corre las pruebas (ni su administrador de credenciales). */
function isolated(run) {
  const dir = mkdtempSync(join(tmpdir(), "opensoma-cuentas-"));
  const empty = join(dir, "gitconfig");
  writeFileSync(empty, "");
  const before = { GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: "1" });
  try {
    return run(dir);
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
/** Lo que git usaría para entrar a una dirección (lo mismo que hace antes de un fetch o un push). */
function ask(dir, path) {
  const r = gitRemote(dir, ["credential", "fill"], { input: `protocol=https\nhost=git.empresa.test\npath=${path}\n\n`, allowFail: true });
  return Object.fromEntries(r.out.split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
}

test("a qué dirección vale una cuenta: solo https, sin usuario, con su ruta", () => {
  assert.equal(scopeOf("https://Git.Empresa.test/equipo/opensoma.git"), "https://git.empresa.test/equipo/opensoma.git");
  assert.equal(scopeOf("https://ana@git.empresa.test/equipo/opensoma/"), "https://git.empresa.test/equipo/opensoma");
  assert.equal(scopeOf("git@git.empresa.test:equipo/opensoma.git"), null);
  assert.equal(scopeOf("C:/repos/opensoma.git"), null);
  assert.throws(() => checkAccount("git@git.empresa.test:equipo/opensoma.git", "ana", "x"), /solo a direcciones https/);
  assert.throws(() => checkAccount(URL, "", "x"), /Falta el usuario/);
  assert.throws(() => checkAccount(URL, "ana", " "), /Falta la clave/);
  assert.throws(() => checkAccount(URL, "ana", "una\notra"), /Falta la clave/);
});

test("la clave se guarda cifrada y git la recibe por el entorno, solo para ese repositorio", () => {
  isolated((dir) => {
    saveAccount(ID, URL, "ana", SECRET);
    const saved = readFileSync(FILE, "utf8");
    assert.ok(!saved.includes(SECRET) && !saved.includes("ghp_"), "la clave no queda escrita en el archivo");
    assert.deepEqual(accountUsers(), { [ID]: "ana" });

    // Lo que se le suma al entorno de git: la clave está en una variable, nunca en la configuración que se arma
    const env = gitAuthEnv({});
    assert.equal(env.OPENSOMA_GIT_P0, SECRET);
    const config = Object.entries(env).filter(([k]) => k.startsWith("GIT_CONFIG_")).map(([, v]) => v).join("\n");
    assert.ok(!config.includes(SECRET));
    assert.match(config, /credential\.https:\/\/git\.empresa\.test\/equipo\/opensoma\.git\.helper/);

    // git de verdad: para ese repositorio contesta la cuenta, entera
    assert.deepEqual([ask(dir, "equipo/opensoma.git").username, ask(dir, "equipo/opensoma.git").password], ["ana", SECRET]);
    // Para otro repositorio del mismo servidor, nada: esa cuenta no se usa para el trabajo de la persona
    assert.equal(ask(dir, "equipo/otro.git").password, undefined);
    assert.equal(ask(dir, "equipo/opensoma.git.otro").password, undefined);

    // Sin la cuenta, git vuelve a lo de la PC
    assert.equal(removeAccount(ID), true);
    assert.deepEqual(gitAuthEnv({}), {});
    assert.equal(ask(dir, "equipo/opensoma.git").password, undefined);
  });
});

test("una cuenta que todavía no se guardó vale solo mientras se prueba, y no pisa la configuración por entorno que ya hubiera", () => {
  isolated((dir) => {
    const account = checkAccount(URL, "beto", "clave-de-prueba");
    assert.equal(withAccount(account, () => ask(dir, "equipo/opensoma.git").password), "clave-de-prueba");
    assert.equal(ask(dir, "equipo/opensoma.git").password, undefined, "después de la prueba no queda");
    assert.equal(accountUsers()[ID], undefined);
    // Guardada una y probando otra para la misma dirección: manda la que se prueba
    saveAccount(ID, URL, "ana", SECRET);
    assert.equal(withAccount(account, () => ask(dir, "equipo/opensoma.git").username), "beto");
    assert.equal(ask(dir, "equipo/opensoma.git").username, "ana");
    const env = withAccount(account, () => gitAuthEnv({ GIT_CONFIG_COUNT: "2" }));
    assert.equal(env.GIT_CONFIG_COUNT, "5");
    assert.ok(env.GIT_CONFIG_KEY_2 && !("GIT_CONFIG_KEY_0" in env));
  });
});

test("al conectar: una carpeta no lleva cuenta, y quitar el repositorio borra su cuenta", () => {
  isolated((dir) => {
    const bare = join(dir, "opensoma.git");
    const r = spawnSync("git", ["init", "-q", "--bare", "-b", "main", bare], { encoding: "utf8", windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    assert.throws(() => addRepo({ url: bare, user: "ana", secret: "x" }), /solo a direcciones https/);
    assert.throws(() => addRepo({ url: URL, user: "ana" }), /Falta la clave/);
    const { repo } = addRepo({ url: bare });
    assert.equal(repo.account, null);
    // Una cuenta guardada para ese repositorio se va con él
    saveAccount(repo.id, URL, "ana", SECRET);
    assert.equal(listRepos()[0].account, "ana");
    removeRepo(repo.id);
    assert.deepEqual(accountUsers(), {});
  });
});
