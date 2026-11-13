import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATALOG, GENERIC_TOOL_IDS, NATIVE_TOOL_IDS, canRunSteps, catalogTool } from "../src/tools/catalog.mjs";
import { TOOLS } from "../src/team/spec.mjs";
import { genericActivity, genericBuilder, parseGeneric } from "../src/run/runners.mjs";

// Catálogo de agentes: los seis probados + Ollama con adaptador propio, y el resto (Gemini, Antigravity, Droid, Qwen,
// CodeBuddy, Amp…) con el adaptador genérico armado según la documentación de cada uno.

test("catálogo: ids únicos, datos completos y estados coherentes", () => {
  const ids = CATALOG.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "ids repetidos");
  for (const t of CATALOG) {
    for (const k of ["name", "vendor", "color", "mark", "install", "docs", "login"]) assert.ok(t[k], `${t.id}: falta ${k}`);
    assert.ok(t.exec?.length, `${t.id}: sin ejecutable`);
    assert.ok(["verificado", "experimental", "consola"].includes(t.status), t.id);
    if (t.status === "experimental") assert.ok(t.headless?.base?.some((a) => a.includes("{prompt}")), `${t.id}: el modo sin intervención tiene que llevar {prompt}`);
    if (t.status === "consola") assert.ok(!t.headless, `${t.id}: de consola no corre pasos`);
  }
  for (const id of NATIVE_TOOL_IDS) assert.equal(catalogTool(id).status, "verificado");
  assert.ok(GENERIC_TOOL_IDS.length >= 25, "más de 25 agentes además de los propios");
});

test("logos: los del catálogo están en opensoma y en el panel (los mismos), y el panel los conoce", async () => {
  const { existsSync, readdirSync, readFileSync } = await import("node:fs");
  // Las pruebas del motor corren desde engine/: la app y el panel están al lado
  const studio = "../desktop/ui/tools";
  const panel = "../panel/public/tools";
  // (las seis propias y Ollama tienen sus logos con otros nombres en el panel: claude.svg, cursor-dark.svg…)
  const ids = GENERIC_TOOL_IDS.filter((id) => existsSync(`${studio}/${id}.svg`));
  assert.ok(ids.length >= 15, "la mayoría tiene logo");
  for (const id of ids) {
    assert.ok(existsSync(`${panel}/${id}.svg`), `${id}: falta en el panel`);
    assert.equal(readFileSync(`${panel}/${id}.svg`, "utf8"), readFileSync(`${studio}/${id}.svg`, "utf8"), `${id}: distinto en opensoma y en el panel`);
    assert.doesNotMatch(readFileSync(`${studio}/${id}.svg`, "utf8"), /<script|\son\w+=/i, `${id}: SVG con código`);
  }
  const icon = readFileSync("../panel/src/components/runs/ToolIcon.tsx", "utf8");
  for (const id of ids) assert.match(icon, new RegExp(`"${id}"`), `${id}: el panel no lo usa (ToolIcon → CATALOG_LOGOS)`);
  assert.ok(readdirSync(studio).length > 0);
});

test("los del catálogo que corren sin intervención se pueden elegir en un equipo; los de consola, no", () => {
  for (const id of GENERIC_TOOL_IDS) assert.equal(TOOLS.includes(id), canRunSteps(id), id);
  assert.ok(TOOLS.includes("gemini") && TOOLS.includes("droid") && TOOLS.includes("antigravity"));
  assert.ok(!TOOLS.includes("freebuff"), "Freebuff no tiene modo sin intervención");
});

test("adaptador genérico: flags de solo lectura / escritura, modelo, retomar y MCP por paso", () => {
  const base = { agent: "team-dev", promptFile: "C:/p/runs/1/steps/001/prompt.md", boardRoot: "C:/p", mcp: [] };
  const w = genericBuilder("gemini")({ ...base, access: "write", model: "gemini-2.5-pro" }, "Leé el archivo X");
  assert.deepEqual(w.args.slice(0, 1), ["-p"]);
  assert.match(w.args[1], /^Tus instrucciones de rol están en \.agents\/opensoma\/team-dev\.md.*Leé el archivo X$/);
  assert.deepEqual(w.args.slice(2), ["-o", "stream-json", "--skip-trust", "--approval-mode", "yolo", "-m", "gemini-2.5-pro"]);
  const r = genericBuilder("gemini")({ ...base, access: "read-only", model: "auto", resumeSession: "s9" }, "Hacé X");
  assert.deepEqual(r.args.slice(2), ["-o", "stream-json", "--skip-trust", "--approval-mode", "plan", "-r", "s9"]);
  // Sin modo de solo lectura propio: se le pide en la orden
  const a = genericBuilder("auggie")({ ...base, access: "read-only" }, "Hacé X");
  assert.match(a.args[1], /solo lectura: no modifiques archivos/);
  assert.equal(genericBuilder("freebuff"), null, "de consola: sin pasos");
  // Kilo sin modelo elegido: su router gratis (su modelo por defecto puede no aceptar herramientas)
  const k = genericBuilder("kilocode")({ ...base, access: "write" }, "Hacé X");
  assert.deepEqual(k.args.slice(-2), ["--model", "kilo/kilo-auto/free"]);
  assert.ok(k.args.includes("--auto") && k.args.includes("json"));
  // Rol de solo lectura en Kilo (sin modo de solo lectura que deje usar el tablero): --auto igual, y se pide en la orden
  const kr = genericBuilder("kilocode")({ ...base, access: "read-only" }, "Hacé X");
  assert.ok(kr.args.includes("--auto"), "sin --auto, Kilo rechaza los permisos (también el del tablero)");
  assert.match(kr.args[1], /solo lectura: no modifiques archivos/);
  const k2 = genericBuilder("kilocode")({ ...base, access: "write", model: "kilo/nvidia/nemotron-3-super-120b-a12b:free" }, "Hacé X");
  assert.deepEqual(k2.args.slice(-2), ["--model", "kilo/nvidia/nemotron-3-super-120b-a12b:free"]);
});

test("Kilo: los MCP remotos con acceso van por KILO_CONFIG_CONTENT con la clave completada (no completa {env:…})", () => {
  const base = { promptFile: join(tmpdir(), "p", "prompt.md"), cwd: tmpdir(), boardRoot: tmpdir() };
  process.env.OPENSOMA_OAUTH_NOTION = "token-de-prueba";
  try {
    const notion = { name: "notion", url: "https://mcp.notion.com/mcp", auth: "oauth", headers: {}, env: {}, args: [] };
    const local = { name: "local", command: "x", args: [], env: {}, headers: {} };
    const k = genericBuilder("kilocode")({ ...base, access: "write", mcp: [notion, local] }, "Hacé X");
    const cfg = JSON.parse(k.env.KILO_CONFIG_CONTENT);
    assert.deepEqual(Object.keys(cfg.mcp), ["notion"], "solo los remotos con encabezados: los locales ya andan desde kilo.json");
    assert.equal(cfg.mcp.notion.headers.Authorization, "Bearer token-de-prueba");
    assert.equal(genericBuilder("kilocode")({ ...base, access: "write", mcp: [local] }, "Hacé X").env, undefined);
    assert.equal(genericBuilder("kilocode")({ ...base, access: "write" }, "Hacé X").env, undefined);
  } finally {
    delete process.env.OPENSOMA_OAUTH_NOTION;
  }
});

test("Antigravity, Qwen y Vibe: solo lectura que deja usar el tablero, prompt de Qwen suelto y MCP de Vibe por variable", () => {
  const base = { agent: "team-dev", promptFile: join(tmpdir(), "p", "prompt.md"), boardRoot: "C:/p", mcp: [] };
  // Antigravity: modo plan con permiso solo para el MCP (sin él, rechaza el tablero)
  const ag = genericBuilder("antigravity")({ ...base, access: "read-only" }, "Hacé X");
  assert.deepEqual(ag.args.slice(-4, -2), ["--mode", "plan"]);
  assert.deepEqual(JSON.parse(ag.args.at(-1)), { permissions: { allow: ["mcp(*)"] } });
  assert.ok(!ag.args.includes("--dangerously-skip-permissions"));
  // Qwen y Vibe: en su modo plan / sin aprobación no pueden usar el MCP: aprobación automática y el pedido en la orden
  for (const [id, flag] of [["qwen", "yolo"], ["mistral-vibe", "--auto-approve"]]) {
    const r = genericBuilder(id)({ ...base, access: "read-only" }, "Hacé X");
    assert.ok(r.args.includes(flag), `${id}: ${flag}`);
    assert.ok(!r.args.includes("plan"), `${id}: sin modo plan`);
    assert.ok(r.args.some((a) => /solo lectura: no modifiques archivos/.test(a)), id);
  }
  // Qwen: -p quedó en desuso, el prompt va suelto; retoma con -r
  const q = genericBuilder("qwen")({ ...base, access: "write", resumeSession: "s1" }, "Hacé X");
  assert.match(q.args[0], /Hacé X$/);
  assert.deepEqual(q.args.slice(-2), ["-r", "s1"]);
  // Vibe: --trust siempre; el tablero y los MCP del rol en VIBE_MCP_SERVERS (con la clave completada, nunca en disco)
  process.env.CLAVE_PRUEBA_VIBE = "secreto";
  try {
    const remoto = { name: "notion", url: "https://mcp.example.com/mcp", headers: { Authorization: "Bearer ${CLAVE_PRUEBA_VIBE}" }, env: {}, args: [] };
    const local = { name: "local", command: "x", args: ["a"], env: { CLAVE_PRUEBA_VIBE: "${CLAVE_PRUEBA_VIBE}", MODO: "1" }, headers: {} };
    const v = genericBuilder("mistral-vibe")({ ...base, access: "write", mcp: [remoto, local] }, "Hacé X");
    assert.ok(v.args.includes("--trust") && v.args.includes("--auto-approve"));
    const list = JSON.parse(v.env.VIBE_MCP_SERVERS);
    assert.deepEqual(list.map((s) => [s.name, s.transport]), [["opensoma", "stdio"], ["notion", "streamable-http"], ["local", "stdio"]]);
    assert.ok(list[0].args.includes("mcp") && list[0].args.includes("C:/p"), "el tablero del proyecto");
    assert.deepEqual(list[1].auth, { type: "static", headers: { Authorization: "Bearer secreto" } });
    assert.deepEqual(list[2].env, { MODO: "1" }, "KEY: ${KEY} lo hereda del entorno");
  } finally {
    delete process.env.CLAVE_PRUEBA_VIBE;
  }
});

test("MiMo Code: corre como variante de OpenCode, con el tablero en mimocode.json y sus modelos de mimo models", async () => {
  const { parseMimoModels } = await import("../src/lib/tool-models.mjs");
  assert.ok(canRunSteps("mimo") && TOOLS.includes("mimo"), "ya no es solo de consola");
  const base = { agent: "team-dev", promptFile: join(tmpdir(), "p", "prompt.md"), boardRoot: "C:/p", mcp: [] };
  const m = genericBuilder("mimo")({ ...base, access: "read-only", model: "xiaomi/mimo-v2.6-flash", resumeSession: "ses_1" }, "Hacé X");
  assert.deepEqual(m.args.slice(0, 1), ["run"]);
  assert.ok(m.args.includes("--dangerously-skip-permissions"), "sin aprobación automática rechaza el tablero");
  assert.match(m.args[1], /solo lectura: no modifiques archivos/);
  assert.deepEqual(m.args.slice(-4), ["--model", "xiaomi/mimo-v2.6-flash", "--session", "ses_1"]);
  assert.equal(m.parse('{"type":"text","part":{"type":"text","text":"Listo\\nRESULTADO: ok"}}').text, "Listo\nRESULTADO: ok");
  assert.equal(m.parse('{"type":"error","error":{"name":"APIError","data":{"message":"Insufficient account balance"}}}').isError, true);
  assert.deepEqual(catalogTool("mimo").mcp, { file: "mimocode.json", format: "opencode", contentEnv: "MIMOCODE_CONFIG_CONTENT" });
  assert.deepEqual(parseMimoModels("xiaomi/mimo-v2.6-flash — window 1.05M, compacts at 944K\n\nxiaomi/mimo-v2.6-pro — window 1.05M\n"), ["xiaomi/mimo-v2.6-flash", "xiaomi/mimo-v2.6-pro"]);
});

test("parseGeneric: respuesta final con los formatos de varias herramientas", () => {
  // Gemini / Qwen: mensajes por partes y un resultado sin texto
  const gem = [
    '{"type":"init","session_id":"s1"}',
    '{"type":"message","role":"assistant","content":"Hola ","delta":true}',
    '{"type":"message","role":"assistant","content":"mundo\\nRESULTADO: ok","delta":true}',
    '{"type":"result","status":"success","stats":{"total_tokens":10}}',
  ].join("\n");
  assert.equal(parseGeneric(gem).text, "Hola mundo\nRESULTADO: ok");
  // Antigravity: event/result con response
  const agy = '{"event":"step_update","step_update":{"tool_name":"read_file"}}\n{"event":"result","result":{"conversation_id":"c1","status":"SUCCESS","response":"Listo\\nRESULTADO: ok"}}';
  assert.equal(parseGeneric(agy).text, "Listo\nRESULTADO: ok");
  // Formato de Claude Code (CodeBuddy, OpenClaude)
  const cb = '{"type":"system","subtype":"init"}\n{"type":"result","result":"Hecho\\nRESULTADO: ok","is_error":false,"total_cost_usd":0.01}';
  assert.deepEqual([parseGeneric(cb).text, parseGeneric(cb).costUsd], ["Hecho\nRESULTADO: ok", 0.01]);
  // Un JSON al final (Droid, Auggie, Continue)
  assert.equal(parseGeneric('{"result":"Ok\\nRESULTADO: ok","duration_ms":10}', "json").text, "Ok\nRESULTADO: ok");
  // Error informado
  const err = parseGeneric('{"type":"result","is_error":true,"error":"sin créditos"}');
  assert.equal(err.isError, true);
  assert.match(err.error, /sin créditos/);
  // Mistral Vibe (--output json): la conversación entera en un arreglo; el razonamiento no es la respuesta
  const vibe = JSON.stringify([
    { type: "message", role: "user", content: [{ type: "text", text: "Hacé X" }] },
    { type: "reasoning", text: "Pienso…" },
    { type: "message", role: "assistant", content: [{ type: "text", text: "Listo\nRESULTADO: ok" }] },
  ]);
  assert.equal(parseGeneric(vibe, "json").text, "Listo\nRESULTADO: ok");
  // Texto plano (Goose, Crush, Rovo Dev)
  assert.equal(parseGeneric("Listo.\nRESULTADO: ok\n", "text").text, "Listo.\nRESULTADO: ok");
});

test("genericActivity: herramientas y texto de distintos formatos", () => {
  assert.deepEqual(genericActivity({ event: "step_update", step_update: { tool_name: "read_file", tool_info: { name: "read_file", parameters: { path: "a.txt" } } } })[0].kind, "tool");
  assert.equal(genericActivity({ type: "tool_use", tool_name: "run_shell_command", parameters: { command: "ls" } })[0].kind, "tool");
  assert.equal(genericActivity({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: "x" } }] } })[0].kind, "tool");
  assert.equal(genericActivity({ type: "message", role: "assistant", content: "Voy a leer el archivo." })[0].kind, "text");
});

test("pantalla de inicio: el resumen trae todo el catálogo (menos Ollama) con su tipo, color y letras", async () => {
  const { toolsOverview } = await import("../src/run/doctor.mjs");
  const list = toolsOverview();
  const ids = list.map((t) => t.id);
  for (const t of CATALOG) if (t.id !== "ollama") assert.ok(ids.includes(t.id), t.id);
  for (const t of list) {
    assert.ok(["lista", "sin-sesion", "no-instalada"].includes(t.status), t.id);
    assert.equal(t.catalogStatus, catalogTool(t.id).status);
    assert.ok(t.color && t.mark && t.install && t.docs, t.id);
    assert.equal(t.canRunSteps, t.catalogStatus !== "consola");
  }
  assert.deepEqual(ids.slice(0, 6).sort(), ["claude-code", "codex", "copilot", "cursor", "kiro", "opencode"], "las probadas primero");
});

test("agente por defecto, chat y consola aceptan las del catálogo que corresponden", async () => {
  const { DEFAULT_AGENT_TOOLS, setDefaultAgent } = await import("../src/lib/preferences.mjs");
  const { CHAT_TOOLS, chatTools } = await import("../src/run/tool-chat.mjs");
  const { CONSOLE_TOOLS, consoleCommand } = await import("../src/run/tool-console.mjs");
  assert.ok(DEFAULT_AGENT_TOOLS.includes("gemini") && !DEFAULT_AGENT_TOOLS.includes("freebuff") && !DEFAULT_AGENT_TOOLS.includes("ollama"));
  assert.deepEqual(setDefaultAgent("droid", "glm-4.6"), { defaultTool: "droid", defaultModel: "glm-4.6" });
  assert.throws(() => setDefaultAgent("freebuff"), /desconocida/, "de solo consola: no contesta pasos");
  setDefaultAgent(null);
  assert.ok(CHAT_TOOLS.includes("amp") && !CHAT_TOOLS.includes("codebuff"));
  // Las experimentales aparecen para chatear solo si están instaladas
  const list = chatTools({ gemini: "x" }, { gemini: "x", "claude-code": null });
  assert.ok(list.some((t) => t.id === "gemini" && t.ready && t.experimental));
  assert.ok(!list.some((t) => t.id === "amp"), "no instalada: no se lista");
  assert.ok(!list.some((t) => t.id === "claude-code"), "dentro del proyecto, solo las instaladas");
  // Consola: todas las del catálogo (también las de solo consola)
  assert.ok(CONSOLE_TOOLS.includes("freebuff") && CONSOLE_TOOLS.includes("gemini"));
  assert.throws(() => consoleCommand(process.cwd(), "inventada"), /No hay consola/);
});

test("compilación genérica: instrucciones del rol, skills y MCP en el archivo del proyecto de la herramienta", async () => {
  const { compileTeam } = await import("../src/team/adapters.mjs");
  const { parseTeamYaml } = await import("../src/team/spec.mjs");
  const ctx = {
    baseBody: () => null,
    skillContent: (s) => (s === "java-api" ? "---\nname: java-api\n---\nUsá DTOs." : null),
    skillFiles: () => [],
    ruleContent: () => null,
    binding: () => null,
    globalRules: () => [],
  };
  const team = parseTeamYaml(`version: 1
name: x
mcp:
  notion: { url: "https://mcp.notion.com/mcp", headers: { Authorization: "Bearer \${NOTION_TOKEN}" } }
roles:
  tech-lead: { tool: gemini, produces: [tasks], mcp: [notion] }
  dev: { tool: amp, consumes: [tasks], produces: [code], skills: [java-api] }
  revisor: { tool: amp, mcp: [notion] }
`);
  const { files, merges, warnings } = compileTeam(team, ctx);
  assert.ok(files.some((f) => f.path === ".agents/opensoma/team-tech-lead.md"));
  assert.ok(files.some((f) => f.path === ".agents/opensoma/team-dev.md" && /java-api/.test(f.content)));
  assert.ok(files.some((f) => f.path === ".agents/skills/java-api/SKILL.md"));
  const gemini = merges.filter((m) => m.path === ".gemini/settings.json").reduce((d, m) => m.apply(d) ?? d, {});
  assert.ok(gemini.mcpServers.opensoma, "el tablero");
  assert.deepEqual(gemini.mcpServers.notion, { httpUrl: "https://mcp.notion.com/mcp", headers: { Authorization: "Bearer ${NOTION_TOKEN}" } });
  assert.ok(warnings.some((w) => /roles\.revisor: Amp no recibe herramientas MCP \(ni el tablero ni notion\)/.test(w)), "Amp sin MCP: avisa");
  assert.ok(!warnings.some((w) => /roles\.dev:/.test(w)), "un rol que trabaja tareas sin MCP no necesita aviso");

  // Kilo (variante de OpenCode): tablero e integraciones en kilo.json, con el formato de OpenCode
  const kilo = compileTeam(
    parseTeamYaml(`version: 1
name: x
mcp:
  notion: { url: "https://mcp.notion.com/mcp", headers: { Authorization: "Bearer \${NOTION_TOKEN}" } }
roles:
  tech-lead: { tool: kilocode, produces: [tasks], mcp: [notion] }
`),
    ctx,
  );
  const kj = kilo.merges.filter((m) => m.path === "kilo.json").reduce((d, m) => m.apply(d) ?? d, {});
  assert.equal(kj.mcp.opensoma.type, "local");
  assert.deepEqual(kj.mcp.notion, { type: "remote", url: "https://mcp.notion.com/mcp", enabled: true, headers: { Authorization: "Bearer {env:NOTION_TOKEN}" } });
  assert.ok(!kilo.warnings.some((w) => /Kilo Code no recibe/.test(w)), "con MCP: sin aviso");
});

// El catálogo resuelve el comando de instalación al cargarse: se prueba en un proceso aparte con otro sistema
function installOn(platform, id) {
  const code =
    `Object.defineProperty(process, "platform", { value: ${JSON.stringify(platform)} });` +
    `const { catalogTool } = await import(${JSON.stringify(new URL("../src/tools/catalog.mjs", import.meta.url).href)});` +
    `console.log(catalogTool(${JSON.stringify(id)}).install);`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test("instalar en Linux o macOS: no se sugiere el comando de PowerShell", () => {
  assert.match(installOn("win32", "claude-code"), /install\.ps1 \| iex/);
  assert.equal(installOn("linux", "claude-code"), "curl -fsSL https://claude.ai/install.sh | bash");
  assert.match(installOn("darwin", "cursor"), /^curl https:\/\/cursor\.com\/install/);
  assert.equal(installOn("linux", "codex"), "npm install -g @openai/codex", "las de npm son iguales en todos lados");
});
