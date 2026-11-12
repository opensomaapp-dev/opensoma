// Mapa del proyecto: los agentes se ubican sin listar carpetas ni abrir archivos enteros
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildMap, extractSymbols, fileSymbols, overview, search, usages } from "../src/map/index.mjs";
import { handleMessage } from "../src/board/mcp-server.mjs";

test("extractSymbols: lo que define cada lenguaje, con su línea (y nada dentro de bloques de código en Markdown)", () => {
  const names = (text, lang) => extractSymbols(text, lang).map((s) => `${s.l}:${s.k}:${s.n}`);
  assert.deepEqual(names("export async function login(a) {\nexport class Auth {\n  async refresh(t) {\nexport const fmt = (x) => x;\nexport type Id = string;", "ts"), [
    "1:función:login",
    "2:clase:Auth",
    "3:método:refresh",
    "4:función:fmt",
    "5:tipo:Id",
  ]);
  assert.deepEqual(names("class Repo:\n    def save(self):\n        pass\ndef main():", "py"), ["1:clase:Repo", "2:método:save", "4:función:main"]);
  assert.deepEqual(names("public class UserService {\n    public User login(String e) {\n        if (x) {", "java"), ["1:class:UserService", "2:método:login"]);
  assert.deepEqual(names("func (s *Srv) Start() error {\ntype Config struct {", "go"), ["1:función:Start", "2:tipo:Config"]);
  assert.deepEqual(names("# Contrato\n## Cláusula 1\n```sh\n# comentario\n```\n### Penalidades", "md"), ["1:título 1:Contrato", "2:título 2:Cláusula 1", "6:título 3:Penalidades"]);
});

test("mapa: se arma, se actualiza solo con lo que cambió y responde a las herramientas del MCP", () => {
  const root = mkdtempSync(join(tmpdir(), "soma-mapa-"));
  try {
    mkdirSync(join(root, "src", "auth"), { recursive: true });
    mkdirSync(join(root, "node_modules", "x"), { recursive: true });
    mkdirSync(join(root, "contratos"), { recursive: true });
    writeFileSync(join(root, "src", "auth", "service.ts"), "export function login(email) {\n  return token(email);\n}\nexport function token(e) {\n  return e;\n}\n");
    writeFileSync(join(root, "src", "app.ts"), "import { login } from './auth/service';\nlogin('a');\n");
    writeFileSync(join(root, "contratos", "alquiler.md"), "# Alquiler\n## Plazo\nDos años.\n## Penalidades\nUn mes de alquiler.\n");
    writeFileSync(join(root, "node_modules", "x", "index.js"), "function no() {}");
    writeFileSync(join(root, "README.md"), "# Proyecto\n");

    const map = buildMap(root);
    assert.deepEqual(Object.keys(map.files).sort(), ["README.md", "contratos/alquiler.md", "src/app.ts", "src/auth/service.ts"], "sin dependencias");
    assert.ok(JSON.parse(readFileSync(join(root, ".opensoma", "mapa.json"), "utf8")).files["src/app.ts"]);

    assert.match(overview(map), /src\/auth\/ — 1/);
    assert.match(overview(map), /Archivos clave:\n {2}README\.md/);
    assert.match(fileSymbols(map, "alquiler.md"), /4 · título 2 · Penalidades/);
    assert.match(search(root, map, "penalidad"), /contratos\/alquiler\.md:4 · título 2 · Penalidades/);
    assert.match(search(root, map, "un mes"), /contratos\/alquiler\.md:5: Un mes de alquiler\./);
    const u = usages(root, map, "login");
    assert.match(u, /Definido en: src\/auth\/service\.ts:1/);
    assert.match(u, /src\/app\.ts:1:/);
    assert.match(u, /src\/app\.ts:2: login\('a'\);/);
    assert.doesNotMatch(u, /service\.ts:1:/, "la definición no cuenta como uso");

    // Un archivo nuevo aparece en la próxima consulta (el mapa se actualiza solo)
    writeFileSync(join(root, "src", "auth", "jwt.ts"), "export class Jwt {}\n");
    const call = (name, args) => handleMessage(root, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }).result.content[0].text;
    assert.match(call("buscar", { texto: "Jwt" }), /src\/auth\/jwt\.ts:1 · clase · Jwt/);
    assert.match(call("simbolos", { archivo: "src/auth/service.ts" }), /4 · función · token/);
    assert.match(call("mapa", { carpeta: "contratos" }), /Carpeta contratos: 1 archivos/);
    assert.match(call("donde_se_usa", { nombre: "token" }), /service\.ts:2: return token\(email\);/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
