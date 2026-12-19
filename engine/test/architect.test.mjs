import { test } from "node:test";
import { installPackArchive } from "../src/lib/pack-install.mjs";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyProposal,
  createProposal,
  listProposals,
  proposalDetail,
  readProposal,
  requestProposalChanges,
  runArchitect,
  validateProposal,
} from "../src/architect/index.mjs";
import { libraryDir } from "../src/lib/library.mjs";
import { listTeams } from "../src/team/build.mjs";
import { receivePart } from "../src/run/attachments.mjs";

const TOOLS = () => [
  { id: "claude-code", name: "Claude Code", status: "lista" },
  { id: "codex", name: "Codex", status: "lista" },
  { id: "cursor", name: "Cursor", status: "no-instalada" },
];

// Lo que hace que unas instrucciones (o una skill) no sean una frase suelta: qué recibe, cómo trabaja, qué entrega
const DETAIL =
  "Recibís el material del caso en la carpeta del cliente y lo que dejó el paso anterior. Trabajás en orden: primero leés todo, " +
  "después armás tu parte siguiendo los criterios del estudio y al final repasás que no falte nada. Dejás el resultado en la carpeta " +
  "del caso, con un nombre que diga qué es, listo para que lo tome el siguiente. Si falta un dato que no podés suponer (una fecha, " +
  "un monto), preguntás antes de seguir. No cambiás lo que ya aprobó el socio.";

const GOOD_TEAM = `# Prepara las demandas del estudio, de los hechos al escrito revisado
version: 1
name: estudio-demandas
versioning: carpeta
roles:
  analista:
    tool: claude-code
    stage: plan
    description: Entiende el caso y arma las tareas
    access: write
    produces: [tasks]
    prompt: |
      Leé los hechos del caso y partí el escrito en secciones. ${DETAIL}
  redactor:
    tool: codex
    stage: task
    description: Redacta cada sección
    access: write
    skills: [redaccion-escritos]
    rules: [tono-estudio.md]
    prompt: |
      Redactá la sección con el estilo del estudio. ${DETAIL}
  revisor:
    tool: claude-code
    stage: task
    description: Revisa y devuelve si hace falta
    access: read-only
    prompt: |
      Revisá citas y coherencia. ${DETAIL}
flow:
  - analista -> redactor
  - redactor -> revisor
  - revisor -> redactor: { when: changes_requested }
gates:
  - after: analista
`;

function writeGood(dir) {
  writeFileSync(join(dir, "team.yaml"), GOOD_TEAM);
  mkdirSync(join(dir, "skills", "redaccion-escritos"), { recursive: true });
  writeFileSync(join(dir, "skills", "redaccion-escritos", "SKILL.md"), `---\nname: redaccion-escritos\ndescription: Cómo redactar escritos\n---\n\n1. Hechos\n2. Derecho\n\n${DETAIL}\n`);
  mkdirSync(join(dir, "rules"), { recursive: true });
  writeFileSync(join(dir, "rules", "tono-estudio.md"), "Formal, sin adjetivos.\n");
  writeFileSync(join(dir, "PROPUESTA.md"), "# Equipo para demandas\n\nTres roles…\n");
  writeFileSync(join(dir, "MANUAL.md"), MANUAL);
}

// Un manual de uso que nombra a cada agente, skill y regla del equipo de ejemplo
const MANUAL = `# Manual de uso: estudio-demandas

## Cómo usarlo para tu pedido
${DETAIL}

## Tu trabajo, parte por parte
| # | Parte | Equipo | Pedido |
|---|---|---|---|
| 1 | Demanda por despido | estudio-demandas | «Prepará la demanda del caso Pérez» |

## Los agentes
- **analista**: lee el caso y arma las tareas. ${DETAIL}
- **redactor**: redacta cada sección con la skill redaccion-escritos y la regla tono-estudio. ${DETAIL}
- **revisor**: revisa citas y coherencia. ${DETAIL}
`;

const project = () => mkdtempSync(join(tmpdir(), "osm-arq-"));
const INPUT = { company: "Estudio jurídico laboral en Córdoba, 6 abogados", process: "Preparar demandas laborales a partir de la entrevista con el cliente" };

test("el arquitecto propone el equipo: queda lista, con su explicación y sin problemas", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const prompts = [];
    const s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      runStep: async (step) => {
        prompts.push(step);
        writeGood(step.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0.3, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", s.error);
    assert.deepEqual(s.problems, []);
    assert.equal(s.tool, "claude-code", "la primera herramienta con sesión, en el orden de opensoma");
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].prompt, /Estudio jurídico laboral/);
    assert.match(prompts[0].prompt, /No es un repositorio git/);
    assert.match(prompts[0].prompt, /cursor \(Cursor\): no instalada/);
    assert.equal(prompts[0].access, "write");
    // El agente arquitecto se genera como cualquier rol, con sus instrucciones
    assert.match(readFileSync(join(prompts[0].cwd, ".claude", "agents", "team-arquitecto.md"), "utf8"), /Arquitecto de equipos de opensoma/);
    const d = proposalDetail(root, id);
    assert.equal(d.team.name, "estudio-demandas");
    assert.equal(d.skills[0].name, "redaccion-escritos");
    assert.match(d.proposal, /Equipo para demandas/);
    assert.ok(d.activity.some((a) => a.type === "lista"));
    assert.equal(listProposals(root)[0].id, id);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("se cortó por tiempo con la propuesta ya escrita: no se pierde el trabajo, y reintentar no arranca de cero", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    let calls = 0;
    const s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      rehearse: () => ({ problems: [], warnings: [] }),
      runStep: async (step) => {
        calls += 1;
        writeGood(step.cwd);
        return { ok: false, timedOut: true, error: "no terminó en 120 min", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", "lo que dejó se revisa y sirve");
    assert.equal(calls, 1);

    // Reintentar una que quedó en fallo pero con todo escrito: se revisa y se ensaya, sin volver a llamar a la IA
    const id2 = createProposal(root, INPUT);
    const dir2 = join(root, ".opensoma", "propuestas", id2);
    writeGood(dir2);
    let again = 0;
    const s2 = await runArchitect(root, id2, {
      toolsOverview: TOOLS,
      interview: false,
      rehearse: () => ({ problems: [], warnings: [] }),
      runStep: async () => ((again += 1), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }),
    });
    assert.equal(s2.status, "lista");
    assert.equal(again, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("opensoma revisa la propuesta y le devuelve los problemas al arquitecto hasta que la corrige", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const prompts = [];
    const s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      runStep: async (step) => {
        prompts.push(step.prompt);
        if (prompts.length === 1) {
          // Primera vez: hay agentes por tarea pero nadie de planificación les reparte las tareas
          writeFileSync(join(step.cwd, "team.yaml"), GOOD_TEAM.replace("    produces: [tasks]\n", ""));
          writeFileSync(join(step.cwd, "PROPUESTA.md"), "x");
        } else writeGood(step.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", s.error);
    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /encontró problemas/);
    assert.match(prompts[1], /ningún rol de planificación.*produces: \[tasks\]/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("si la herramienta se queda sin uso, el arquitecto sigue en la siguiente", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const used = [];
    const s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      runStep: async (step) => {
        used.push(step.tool);
        if (step.tool === "claude-code") return { ok: false, text: "", error: "You've hit your limit · resets 11pm", costUsd: 0, durationMs: 1, exitCode: 1 };
        writeGood(step.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", s.error);
    assert.deepEqual(used, ["claude-code", "codex"]);
    assert.ok(existsSync(join(root, ".opensoma", "propuestas", id, ".codex", "agents", "team-arquitecto.md")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("sin ninguna herramienta con sesión, falla enseguida con qué hacer", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const s = await runArchitect(root, id, { toolsOverview: () => [{ id: "codex", name: "Codex", status: "sin-sesion" }], runStep: async () => assert.fail("no corre") });
    assert.equal(s.status, "fallo");
    assert.match(s.error, /sesión/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("la persona pide cambios: el arquitecto los recibe sobre la propuesta que ya existe", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const run = (fn) => runArchitect(root, id, { toolsOverview: TOOLS, interview: false, runStep: fn });
    await run(async (step) => (writeGood(step.cwd), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }));
    requestProposalChanges(root, id, "Agregá un rol de compliance antes de entregar");
    assert.equal(readProposal(root, id).status, "pendiente");
    let prompt = "";
    const s = await run(async (step) => ((prompt = step.prompt), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }));
    assert.equal(s.status, "lista");
    assert.match(prompt, /pide estos cambios/);
    assert.match(prompt, /compliance/);
    assert.equal(s.pendingChange, null);
    assert.deepEqual(s.history.map((h) => h.kind), ["pedido", "cambios"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("no pisa skills del proyecto: si ya existe, la tiene que reutilizar por su nombre", () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    writeGood(join(root, ".opensoma", "propuestas", id));
    mkdirSync(join(libraryDir(root), "skills", "redaccion-escritos"), { recursive: true });
    writeFileSync(join(libraryDir(root), "skills", "redaccion-escritos", "SKILL.md"), "---\nname: redaccion-escritos\n---\nla del estudio\n");
    const v = validateProposal(root, id);
    assert.ok(v.problems.some((p) => /skills\/redaccion-escritos: ya existe/.test(p)), v.problems.join("; "));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("instalar la propuesta: se suma como un equipo más (no reemplaza), copia skills y reglas y genera los agentes", async () => {
  const root = project();
  try {
    writeFileSync(join(root, "team.yaml"), "version: 1\nname: viejo\nroles:\n  dev:\n    tool: claude-code\n");
    const id = createProposal(root, INPUT);
    assert.throws(() => applyProposal(root, id), /todavía no está lista/);
    await runArchitect(root, id, { toolsOverview: TOOLS, interview: false, runStep: async (step) => (writeGood(step.cwd), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }) });
    const r = applyProposal(root, id);
    assert.deepEqual([r.team, r.isDefault], ["estudio-demandas", false]);
    assert.match(readFileSync(join(root, "team.yaml"), "utf8"), /name: viejo/, "el equipo que había sigue siendo el por defecto");
    const team = readFileSync(join(root, ".opensoma", "equipos", "estudio-demandas.yaml"), "utf8");
    assert.match(team, /propuesto por el arquitecto/);
    assert.match(team, /name: estudio-demandas/);
    assert.deepEqual(listTeams(root).map((t) => [t.name, t.isDefault]), [["viejo", true], ["estudio-demandas", false]]);
    assert.ok(existsSync(join(libraryDir(root), "skills", "redaccion-escritos", "SKILL.md")));
    assert.ok(existsSync(join(libraryDir(root), "rules", "tono-estudio.md")));
    assert.ok(r.written > 0, "genera los agentes de cada herramienta");
    assert.ok(existsSync(join(root, ".claude", "agents", "team-dev.md")), "los agentes del equipo por defecto siguen");
    assert.ok(existsSync(join(root, ".claude", "agents", "team-estudio-demandas-analista.md")), "y se suman los del equipo nuevo, con su nombre");
    assert.equal(readProposal(root, id).status, "instalada");
    assert.throws(() => applyProposal(root, id), /ya se instaló/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("los datos de entrada se piden con un mínimo", () => {
  const root = project();
  try {
    assert.throws(() => createProposal(root, { company: "x", process: "algo largo de verdad" }), /empresa/);
    assert.throws(() => createProposal(root, { company: "una empresa de verdad", process: "x" }), /proceso/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("dentro de una tarea el flujo es una fila; todo agente que no planifica hace sus tareas, sin marcas", () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const dir = join(root, ".opensoma", "propuestas", id);
    writeGood(dir);
    // El redactor sigue a la vez con el revisor y con un corrector: rama dentro de la tarea
    const fork = GOOD_TEAM.replace("  revisor:\n", "  corrector:\n    tool: codex\n    stage: task\n    description: Corrige\n    access: write\n    prompt: |\n      Corregí. " + DETAIL + "\n  revisor:\n").replace(
      "  - redactor -> revisor\n",
      "  - redactor -> revisor\n  - redactor -> corrector\n",
    );
    writeFileSync(join(dir, "team.yaml"), fork);
    assert.ok(validateProposal(root, id).problems.some((p) => /van en fila.*redactor/.test(p)));
    // Dos que hacen tareas en paralelo desde la planificación, sin ninguna marca: válido y sin avisos
    writeFileSync(join(dir, "team.yaml"), GOOD_TEAM.replace("  revisor:\n", "  redactor-b:\n    tool: codex\n    stage: task\n    description: Otro redactor\n    access: write\n    prompt: |\n      Redactá. " + DETAIL + "\n  revisor:\n"));
    writeFileSync(join(dir, "MANUAL.md"), `${MANUAL}- **redactor-b**: otro redactor. ${DETAIL}\n`);
    const v = validateProposal(root, id);
    assert.deepEqual(v.problems, []);
    assert.ok(!v.warnings.some((w) => /alternativas/.test(w)));
    // Agentes por tarea sin nadie que reparta las tareas: problema
    writeFileSync(join(dir, "team.yaml"), GOOD_TEAM.replace(/produces: \[tasks\]/g, "produces: [plan]"));
    assert.ok(validateProposal(root, id).problems.some((p) => /ningún rol de planificación.*produces: \[tasks\]/.test(p)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adjuntos y modelo: el arquitecto lee los archivos de la persona y usa el modelo elegido (solo en su herramienta)", async () => {
  const root = project();
  try {
    const up = (nombre, texto) => receivePart(root, { nombre, tipo: "text/plain", bytes: Buffer.byteLength(texto), parte: 0, partes: 1, datos: Buffer.from(texto).toString("base64") }).id;
    assert.throws(() => createProposal(root, { ...INPUT, model: "rm -rf /" }), /Modelo inválido/);
    const id = createProposal(root, { ...INPUT, tool: "codex", model: "gpt-6-astra", adjuntos: [up("demanda-ejemplo.txt", "Señor juez…")] });
    assert.equal(readProposal(root, id).input.adjuntos[0].nombre, "demanda-ejemplo.txt");
    const steps = [];
    await runArchitect(root, id, { toolsOverview: TOOLS, interview: false, runStep: async (step) => (steps.push(step), writeGood(step.cwd), { ok: true, text: "RESULTADO: ok", costUsd: 0.42, durationMs: 1 }) });
    assert.equal(steps[0].tool, "codex", "la herramienta elegida primero");
    assert.equal(steps[0].model, "gpt-6-astra");
    assert.match(steps[0].prompt, /Archivos que adjuntó la persona[\s\S]*demanda-ejemplo\.txt/);
    assert.equal(listProposals(root)[0].costUsd, 0.42, "la lista dice cuánto costó");

    requestProposalChanges(root, id, "Sumá la planilla de honorarios", [up("honorarios.csv", "rubro,monto")]);
    let prompt = "";
    await runArchitect(root, id, { toolsOverview: TOOLS, interview: false, runStep: async (step) => ((prompt = step.prompt), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }) });
    assert.match(prompt, /demanda-ejemplo\.txt[\s\S]*honorarios\.csv/, "también los de los pedidos de cambios");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("sin herramienta elegida, el arquitecto usa el agente por defecto de la persona (y su modelo)", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const steps = [];
    await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      preferences: { defaultTool: "codex", defaultModel: "gpt-6-luna" },
      runStep: async (step) => (steps.push(step), writeGood(step.cwd), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }),
    });
    assert.deepEqual([steps[0].tool, steps[0].model], ["codex", "gpt-6-luna"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el arquitecto conoce el proyecto: sus integraciones (con acceso), el contexto, y puede leer la carpeta", async () => {
  const root = project();
  try {
    // El proyecto ya tiene un equipo que lee Notion y una especificación
    writeFileSync(
      join(root, "team.yaml"),
      "version: 1\nname: backend\nverify: ./mvnw -q -B verify\nmcp:\n  notion:\n    url: https://mcp.notion.com/mcp\n    auth: oauth\nroles:\n  dev:\n    tool: codex\n    mcp: [notion]\n",
    );
    writeFileSync(join(root, "project.yaml"), "project:\n  name: canal-whatsapp\n");
    mkdirSync(join(root, "specs", "usuarios"), { recursive: true });
    writeFileSync(join(root, "specs", "usuarios", "spec.md"), "# Usuarios\n\nAlta de clientes.\n");
    const id = createProposal(root, { ...INPUT, process: "Armar los equipos de IA del programa: https://app.notion.com/p/abc" });
    let step;
    const s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      getAccessToken: async () => "token-de-prueba",
      runStep: async (x) => {
        step = x;
        writeGood(x.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", s.error);
    assert.deepEqual(step.mcp.map((m) => m.name), ["notion"], "lee Notion con el acceso del proyecto");
    assert.equal(process.env.OPENSOMA_OAUTH_NOTION, "token-de-prueba");
    assert.deepEqual(step.readDirs, [root], "puede leer el proyecto");
    assert.match(step.prompt, /## Integraciones del proyecto[\s\S]*Ya las tenés conectadas en este paso: `notion`/);
    assert.match(step.prompt, /mcp:\n {2}notion:\n {4}url: https:\/\/mcp\.notion\.com\/mcp\n {4}auth: oauth/, "con la definición para copiar");
    assert.match(step.prompt, /### project\.yaml[\s\S]*canal-whatsapp/);
    assert.match(step.prompt, /usuarios\/spec/);
    assert.match(step.prompt, /backend \(el por defecto\)[^\n]*verifica con `\.\/mvnw -q -B verify`/);
    assert.match(step.prompt, /`mapa`/);
  } finally {
    delete process.env.OPENSOMA_OAUTH_NOTION;
    rmSync(root, { recursive: true, force: true });
  }
});

test("una propuesta con varios equipos (equipos/*.yaml): se valida cada uno y se instalan todos", async () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      runStep: async (x) => {
        writeGood(x.cwd);
        rmSync(join(x.cwd, "team.yaml"));
        mkdirSync(join(x.cwd, "equipos"), { recursive: true });
        writeFileSync(join(x.cwd, "equipos", "demandas.yaml"), `# Equipo de demandas\n${GOOD_TEAM}`);
        // El segundo usa Notion, que el proyecto todavía no tiene conectado
        const second = GOOD_TEAM.replace("name: estudio-demandas", "name: estudio-contestaciones\nmcp:\n  notion:\n    url: https://mcp.notion.com/mcp\n    auth: oauth").replace(
          "    produces: [tasks]\n",
          "    produces: [tasks]\n    mcp: [notion]\n",
        );
        writeFileSync(join(x.cwd, "equipos", "contestaciones.yaml"), `# Equipo de contestaciones\n${second}`);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const v = validateProposal(root, id);
    assert.deepEqual(v.problems, []);
    assert.equal(v.teams.length, 2);
    assert.ok(v.warnings.some((w) => /estudio-contestaciones usa la integración "notion"/.test(w)), "avisa qué hay que conectar");
    const d = proposalDetail(root, id);
    assert.deepEqual(d.teams.map((t) => t.file), ["equipos/contestaciones.yaml", "equipos/demandas.yaml"]);
    const r = applyProposal(root, id);
    assert.deepEqual(r.teams.sort(), ["estudio-contestaciones", "estudio-demandas"]);
    assert.equal(listTeams(root).length, 2);
    assert.equal(listTeams(root).find((t) => t.name === "estudio-demandas").description, "Equipo de demandas", "conserva para qué es");

    // Dos equipos con el mismo nombre: problema
    const id2 = createProposal(root, INPUT);
    const dir2 = join(root, ".opensoma", "propuestas", id2);
    writeGood(dir2);
    rmSync(join(dir2, "team.yaml"));
    mkdirSync(join(dir2, "equipos"), { recursive: true });
    writeFileSync(join(dir2, "equipos", "a.yaml"), GOOD_TEAM);
    writeFileSync(join(dir2, "equipos", "b.yaml"), GOOD_TEAM);
    assert.ok(validateProposal(root, id2).problems.some((p) => /dos equipos con el nombre "estudio-demandas"/.test(p)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** Un pack instalado de mentira con una skill (como lo deja opensoma add). */
function fakePack(root, pack, skill, body = "Otra cosa") {
  const lib = libraryDir(root);
  mkdirSync(join(lib, "packs", pack, "skills", skill), { recursive: true });
  writeFileSync(join(lib, "packs", pack, "skills", skill, "SKILL.md"), `---\nname: ${skill}\ndescription: del pack\n---\n\n${body}\n`);
  writeFileSync(join(lib, "training-bindings.json"), JSON.stringify({ packs: { [pack]: { area: "demo", bindings: {}, installedAt: "2026-01-01" } } }));
}

test("ensayo: la propuesta se instala y compila en una copia; un choque con la skill de un pack vuelve al arquitecto", async () => {
  const { rehearseProposal } = await import("../src/architect/rehearse.mjs");
  const root = project();
  try {
    fakePack(root, "demo", "redaccion-escritos");
    const id = createProposal(root, INPUT);
    const dir = join(root, ".opensoma", "propuestas", id);
    writeGood(dir);
    // La validación ya lo ve (las skills de los packs cuentan) y el catálogo la ofrece para reutilizarla
    assert.ok(validateProposal(root, id).problems.some((p) => /skills\/redaccion-escritos: ya hay una skill con ese nombre en el pack demo/.test(p)));
    // El ensayo también: el equipo recibiría la del pack
    const r = rehearseProposal(root, dir, ["team.yaml"]);
    assert.ok(r.problems.some((p) => /la skill "redaccion-escritos" se llama igual que otra[\s\S]*estudio-demandas\.redactor/.test(p)), r.problems.join(" | "));
    assert.ok(!existsSync(join(root, "team.yaml")), "el proyecto real no se toca");

    // Sin choque: el ensayo pasa; y corre dentro del arquitecto
    rmSync(join(libraryDir(root), "packs"), { recursive: true, force: true });
    rmSync(join(libraryDir(root), "training-bindings.json"));
    assert.deepEqual(rehearseProposal(root, dir, ["team.yaml"]).problems, []);
    const id2 = createProposal(root, INPUT);
    let rehearsed = 0;
    const s = await runArchitect(root, id2, {
      toolsOverview: TOOLS,
      interview: false,
      rehearse: () => (rehearsed++, rehearsed === 1 ? { problems: ["ensayo: algo"], warnings: [] } : { problems: [], warnings: ["Al instalarla: aviso"] }),
      runStep: async (x) => {
        writeGood(x.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(rehearsed, 2, "el problema del ensayo vuelve al arquitecto y se ensaya de nuevo");
    assert.equal(s.status, "lista");
    assert.deepEqual(s.warnings.filter((w) => /aviso/.test(w)), ["Al instalarla: aviso"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("guardar como pack: el pack se importa en otro proyecto y sus roles reciben instrucciones, skills y reglas", async () => {
  const { saveProposalAsPack } = await import("../src/architect/index.mjs");
  const { spawnSync } = await import("node:child_process");
  const root = project();
  const other = project();
  const home = project();
  try {
    const id = createProposal(root, INPUT);
    await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      rehearse: () => ({ problems: [], warnings: [] }),
      runStep: async (x) => {
        writeGood(x.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const r = await saveProposalAsPack(root, id, { name: "estudio", version: "1.0" });
    assert.ok(existsSync(r.zip));
    assert.deepEqual(r.agents, ["estudio-analista", "estudio-redactor", "estudio-revisor"]);
    const bindings = JSON.parse(readFileSync(join(r.dir, "agent-bindings.json"), "utf8"));
    assert.deepEqual(bindings.bindings["estudio-redactor"], { skills: ["redaccion-escritos"], rules: ["tono-estudio.md"] });
    assert.match(readFileSync(join(r.dir, ".opensoma", "teams", "estudio-demandas.yaml"), "utf8"), /base: estudio-redactor/);
    await assert.rejects(() => saveProposalAsPack(root, id, { name: "estudio" }), /Ya hay un pack "estudio"/);
    // El .zip en la carpeta que eligió la persona (el pack igual queda en el proyecto)
    const elegida = join(home, "mis-packs");
    mkdirSync(elegida);
    const r2 = await saveProposalAsPack(root, id, { name: "estudio-b", version: "1.0", zipDir: elegida });
    assert.equal(r2.zip, join(elegida, "estudio-b-v1.0.zip"));
    assert.ok(existsSync(r2.zip) && existsSync(r2.dir));
    await assert.rejects(() => saveProposalAsPack(root, id, { name: "estudio-c", zipDir: join(home, "no-existe") }), /No se encuentra la carpeta/);

    // En otro proyecto: se importa, se agrega el equipo y se compila
    const env = { ...process.env, OPENSOMA_HOME: home };
    const cli = (args) => spawnSync(process.execPath, [join(process.cwd(), "bin", "opensoma.mjs"), ...args], { cwd: other, env, encoding: "utf8", windowsHide: true });
    spawnSync("git", ["init", "-q"], { cwd: other, windowsHide: true });
    assert.equal(cli(["init"]).status, 0);
    await installPackArchive(other, r.zip);
    assert.deepEqual(listTeams(other).map((t) => t.name), ["estudio-demandas", "scrum"], "el proyecto tenía solo el equipo de opensoma: el del pack queda por defecto");
    // Cada equipo instalado dice su versión: la del pack que lo trajo
    assert.deepEqual(listTeams(other).map((t) => [t.name, t.version]), [["estudio-demandas", JSON.parse(readFileSync(join(r.dir, "PACK.json"), "utf8")).version], ["scrum", JSON.parse(readFileSync(join(process.cwd(), "pack", "core", "scrum", "PACK.json"), "utf8")).version]]);
    assert.ok(listTeams(other).every((t) => t.version), "ninguno queda sin versión");
    const agent = readFileSync(join(other, ".claude", "agents", "team-redactor.md"), "utf8");
    assert.match(agent, /Redactá la sección con el estilo del estudio/, "sus instrucciones");
    assert.match(agent, /redaccion-escritos/, "su skill");
    assert.match(agent, /Formal, sin adjetivos/, "su regla");
  } finally {
    // Windows puede tener tomada un momento la carpeta recién usada por el CLI (antivirus, indexador): con reintentos
    // (es la carpeta temporal del sistema: si sigue tomada, se deja; la prueba no falla por eso)
    for (const d of [root, other, home]) {
      try {
        rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      } catch {
        /* tomada por el sistema */
      }
    }
  }
});

test("instalar la propuesta: queda como un pack del proyecto (.opensoma/packs/<nombre>/), con el equipo atado a ese pack", async () => {
  const { applyProposalAsPack } = await import("../src/architect/index.mjs");
  const { spawnSync } = await import("node:child_process");
  const root = project();
  const home = project();
  try {
    const env = { ...process.env, OPENSOMA_HOME: home };
    const cli = (args) => spawnSync(process.execPath, [join(process.cwd(), "bin", "opensoma.mjs"), ...args], { cwd: root, env, encoding: "utf8", windowsHide: true });
    spawnSync("git", ["init", "-q"], { cwd: root, windowsHide: true });
    assert.equal(cli(["init"]).status, 0);
    // Se instala igual que un pack importado
    const installPack = (zip) => installPackArchive(root, zip);
    const design = async () => {
      const id = createProposal(root, INPUT);
      await runArchitect(root, id, {
        toolsOverview: TOOLS,
      interview: false,
        rehearse: () => ({ problems: [], warnings: [] }),
        runStep: async (x) => {
          writeGood(x.cwd);
          return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
        },
      });
      return id;
    };
    // Ya hay una carpeta de pack con el nombre del equipo (un pack de la persona): no se pisa, el nuevo lleva -2
    mkdirSync(join(root, ".opensoma", "packs", "estudio-demandas"), { recursive: true });
    const id = await design();
    const r = await applyProposalAsPack(root, id, { installPack });
    assert.equal(r.pack, "estudio-demandas-2");
    assert.ok(existsSync(join(root, ".opensoma", "packs", "estudio-demandas-2", "PACK.json")), "se ve en Equipos");
    assert.match(readFileSync(join(root, ".opensoma", "packs", "estudio-demandas-2", "MANUAL.md"), "utf8"), /Manual de uso/, "el manual queda con el equipo");
    const { teamManual } = await import("../src/team/build.mjs");
    const installed = listTeams(root).find((t) => t.manual);
    assert.ok(installed, "Equipos sabe qué equipo tiene manual");
    assert.match(teamManual(root, installed.name), /Manual de uso/);
    assert.ok(existsSync(join(root, ".opensoma", "packs", "estudio-demandas-2", ".opensoma", "skills", "redaccion-escritos", "SKILL.md")));
    assert.deepEqual(listTeams(root).map((t) => t.name), ["estudio-demandas", "scrum"], "el proyecto tenía solo el equipo de opensoma: queda como el por defecto");
    assert.match(readFileSync(join(root, "team.yaml"), "utf8"), /^packs: \[estudio-demandas-2\]$/m);
    const agent = readFileSync(join(root, ".claude", "agents", "team-redactor.md"), "utf8");
    assert.match(agent, /Redactá la sección con el estilo del estudio/);
    assert.match(agent, /redaccion-escritos/);
    assert.equal(readProposal(root, id).status, "instalada");
    await assert.rejects(() => applyProposalAsPack(root, id, { installPack }), /ya se instaló/);
  } finally {
    for (const d of [root, home]) {
      try {
        rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      } catch {
        /* tomada por el sistema */
      }
    }
  }
});

test("pasar a pack una propuesta instalada de la forma anterior: el mismo equipo queda atado a su pack, sin copias repetidas", async () => {
  const { applyProposalAsPack } = await import("../src/architect/index.mjs");
  const { spawnSync } = await import("node:child_process");
  const root = project();
  const home = project();
  try {
    const env = { ...process.env, OPENSOMA_HOME: home };
    const cli = (args) => spawnSync(process.execPath, [join(process.cwd(), "bin", "opensoma.mjs"), ...args], { cwd: root, env, encoding: "utf8", windowsHide: true });
    spawnSync("git", ["init", "-q"], { cwd: root, windowsHide: true });
    assert.equal(cli(["init"]).status, 0);
    const id = createProposal(root, INPUT);
    await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      rehearse: () => ({ problems: [], warnings: [] }),
      runStep: async (x) => {
        writeGood(x.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    applyProposal(root, id);
    assert.ok(existsSync(join(libraryDir(root), "skills", "redaccion-escritos", "SKILL.md")), "la forma anterior: en la biblioteca común");
    const r = await applyProposalAsPack(root, id, {
      installPack: (zip) => installPackArchive(root, zip),
    });
    assert.equal(r.pack, "estudio-demandas");
    assert.deepEqual(listTeams(root).map((t) => t.name), ["estudio-demandas", "scrum"], "el mismo equipo, no uno más (y el de opensoma)");
    assert.match(readFileSync(join(root, "team.yaml"), "utf8"), /^packs: \[estudio-demandas\]$/m);
    assert.ok(!existsSync(join(libraryDir(root), "skills", "redaccion-escritos")), "la copia común se limpia");
    assert.ok(existsSync(join(root, ".claude", "skills", "redaccion-escritos", "SKILL.md")), "la skill conserva su nombre");
    assert.equal(readProposal(root, id).pack.installed, true);
    await assert.rejects(() => applyProposalAsPack(root, id, { installPack: async () => {} }), /ya se instaló/);
  } finally {
    for (const d of [root, home]) {
      try {
        rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      } catch {
        /* tomada por el sistema */
      }
    }
  }
});

test("el arquitecto trabaja con su método y sus seis skills: opensoma se las da como a cualquier agente", async () => {
  const { ARCHITECT_SKILLS } = await import("../src/architect/index.mjs");
  const { skillChecklist } = await import("../src/team/render.mjs");
  assert.equal(ARCHITECT_SKILLS.length, 6);
  const here = join(import.meta.dirname, "..", "src", "architect");
  const system = readFileSync(join(here, "instructions.md"), "utf8");
  for (const name of ARCHITECT_SKILLS) {
    const text = readFileSync(join(here, "skills", name, "SKILL.md"), "utf8");
    assert.match(text, new RegExp(`^---\r?\nname: ${name}\r?\ndescription: .+`), `${name}: su encabezado`);
    assert.ok(skillChecklist(text).length >= 6, `${name}: trae su checklist`);
    assert.ok(system.includes(`\`${name}\``), `el método nombra ${name}`);
    // Lo que se le enseña al arquitecto es lo que opensoma acepta: nada de lo que ya no existe en pantalla
    assert.doesNotMatch(text, /agente base|teams\/<nombre>/);
  }
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    let step;
    await runArchitect(root, id, {
      toolsOverview: TOOLS,
      interview: false,
      runStep: async (x) => {
        step = x;
        writeGood(x.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    const agent = readFileSync(join(step.cwd, ".claude", "agents", "team-arquitecto.md"), "utf8");
    for (const name of ARCHITECT_SKILLS) {
      assert.ok(existsSync(join(step.cwd, ".claude", "skills", name, "SKILL.md")), `${name} queda donde la herramienta la carga`);
      assert.ok(agent.includes(name), `el agente nombra ${name}`);
    }
    assert.match(step.prompt, /Seguí tu método en orden/);
    // Sus skills no son parte de la propuesta: no se instalan en el proyecto
    assert.deepEqual(proposalDetail(root, id).skills.map((s) => s.name), ["redaccion-escritos"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("opensoma devuelve lo flojo, no solo lo roto: instrucciones de una línea, skills vacías o sin usar, y avisa del diseño", () => {
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const dir = join(root, ".opensoma", "propuestas", id);
    writeGood(dir);
    assert.deepEqual(validateProposal(root, id, { tools: TOOLS() }).problems, []);
    const has = (re) => validateProposal(root, id).problems.some((p) => re.test(p));
    const put = (text) => writeFileSync(join(dir, "team.yaml"), text);

    // Instrucciones genéricas, de una línea
    put(GOOD_TEAM.replace(`Revisá citas y coherencia. ${DETAIL}`, "Sos un experto en revisión. Revisá con cuidado."));
    assert.ok(has(/roles\.revisor: sus instrucciones son muy cortas/));
    // La coordinación la agrega opensoma
    put(GOOD_TEAM.replace("Revisá citas y coherencia.", "Revisá citas y coherencia. Terminá con RESULTADO: ok."));
    assert.ok(has(/roles\.revisor: sus instrucciones hablan de cómo terminar el paso/));
    // Sin la línea que dice para qué sirve el equipo, ni la descripción de un agente
    put(GOOD_TEAM.replace(/^# .*\n/, ""));
    assert.ok(has(/falta la primera línea de comentario/));
    put(GOOD_TEAM.replace("    description: Redacta cada sección\n", ""));
    assert.ok(has(/roles\.redactor: falta su description/));
    // Las tareas las reparte uno solo, de planificación; y nada de lo que no se configura
    put(GOOD_TEAM.replace("    skills: [redaccion-escritos]\n", "    skills: [redaccion-escritos]\n    produces: [tasks]\n"));
    assert.ok(has(/roles\.redactor: produces: \[tasks\] va solo en el agente de planificación/));
    put(GOOD_TEAM.replace("    skills: [redaccion-escritos]\n", "    skills: [redaccion-escritos]\n    consult: [analista]\n"));
    assert.ok(has(/roles\.redactor: no uses consult/));

    // Una skill sin encabezado o casi vacía, y lo que se crea y nadie usa
    put(GOOD_TEAM);
    const skill = join(dir, "skills", "redaccion-escritos", "SKILL.md");
    writeFileSync(skill, "1. Hechos\n2. Derecho\n");
    assert.ok(has(/skills\/redaccion-escritos: le falta el encabezado/));
    writeFileSync(skill, "---\nname: redaccion-escritos\ndescription: Cómo redactar escritos\n---\n\n1. Hechos\n");
    assert.ok(has(/skills\/redaccion-escritos: casi no tiene contenido/));
    writeGood(dir);
    mkdirSync(join(dir, "skills", "de-mas"), { recursive: true });
    writeFileSync(join(dir, "skills", "de-mas", "SKILL.md"), `---\nname: de-mas\ndescription: No la usa nadie\n---\n\n${DETAIL}\n`);
    writeFileSync(join(dir, "rules", "suelta.md"), "No la cumple nadie.\n");
    assert.ok(has(/skills\/de-mas: no la usa ningún agente/));
    assert.ok(has(/rules\/suelta\.md: no la usa ningún agente/));
    rmSync(join(dir, "skills", "de-mas"), { recursive: true });
    rmSync(join(dir, "rules", "suelta.md"));

    // El diseño: son avisos para la persona (no impiden instalar)
    const two = [
      { id: "claude-code", name: "Claude Code", status: "lista" },
      { id: "codex", name: "Codex", status: "lista" },
    ];
    put(GOOD_TEAM.replace("gates:\n  - after: analista\n", "").replace("    tool: codex\n", "    tool: claude-code\n").replace("  - revisor -> redactor: { when: changes_requested }\n", "").replace("    access: read-only\n", "    access: write\n"));
    const v = validateProposal(root, id, { tools: two });
    assert.deepEqual(v.problems, []);
    assert.ok(v.warnings.some((w) => /no te pide aprobación/.test(w)));
    assert.ok(v.warnings.some((w) => /nadie revisa el trabajo/.test(w)));
    assert.ok(v.warnings.some((w) => /todos los agentes trabajan con claude-code/.test(w)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("los agentes se llaman como puestos de un equipo de verdad: opensoma devuelve los nombres de máquina", async () => {
  const { validateProposal, aiWordIn } = await import("../src/architect/index.mjs");
  for (const ok of ["tech-lead", "dev-backend", "qa", "analista-funcional", "abogado-redactor", "ingeniero-ia"]) assert.equal(aiWordIn(ok), null, ok);
  for (const bad of ["agente-redactor", "test-agent", "orquestador", "pipeline-de-datos", "ejecutor-de-tareas"]) assert.ok(aiWordIn(bad), bad);
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const dir = join(root, ".opensoma", "propuestas", id);
    writeGood(dir);
    const yaml = readFileSync(join(dir, "team.yaml"), "utf8").replace(/^  revisor:/m, "  agente-revisor:").replaceAll("**revisor**", "**agente-revisor**");
    writeFileSync(join(dir, "team.yaml"), yaml);
    writeFileSync(join(dir, "MANUAL.md"), readFileSync(join(dir, "MANUAL.md"), "utf8").replace("**revisor**", "**agente-revisor**"));
    assert.ok(validateProposal(root, id).problems.some((p) => /el agente "agente-revisor" suena a sistema de IA/.test(p)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("el arquitecto deja el manual de uso: opensoma lo pide y devuelve el que no nombra a cada agente, skill y regla", async () => {
  const { validateProposal, proposalDetail } = await import("../src/architect/index.mjs");
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const dir = join(root, ".opensoma", "propuestas", id);
    writeGood(dir);
    assert.deepEqual(validateProposal(root, id).problems, []);
    assert.match(proposalDetail(root, id).manual, /Manual de uso/);
    rmSync(join(dir, "MANUAL.md"));
    assert.ok(validateProposal(root, id).problems.some((p) => /falta MANUAL\.md/.test(p)));
    writeFileSync(join(dir, "MANUAL.md"), "# Manual\n\nUsalo.\n");
    const flojo = validateProposal(root, id).problems.join("\n");
    assert.match(flojo, /MANUAL\.md es muy corto/);
    assert.match(flojo, /no describe a los agentes analista, redactor, revisor/);
    assert.match(flojo, /no describe las skills redaccion-escritos/);
    assert.match(flojo, /no describe las reglas tono-estudio/);
    assert.match(flojo, /no tiene la sección «## Tu trabajo, parte por parte»/, "el plan: qué equipo para cada hito o historia");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("antes de diseñar el arquitecto pregunta lo que le falta: la propuesta espera, la persona contesta y recién ahí arma el equipo", async () => {
  const { answerProposalQuestions, readQuestions } = await import("../src/architect/index.mjs");
  const root = project();
  try {
    const id = createProposal(root, INPUT);
    const steps = [];
    const runStep = async (step) => {
      steps.push(step.prompt);
      if (steps.length === 1) {
        writeFileSync(
          join(step.cwd, "preguntas.json"),
          JSON.stringify({
            preguntas: [
              { pregunta: "¿Cómo llegan los datos del cliente?", opciones: ["Una entrevista grabada", "Un formulario", "Un formulario"], supuesto: "Una entrevista grabada" },
              { pregunta: "¿Quién revisa la demanda antes de presentarla?", opciones: ["Un socio", "Nadie"], supuesto: "Un socio" },
              { pregunta: "corta" },
              "no es una pregunta",
            ],
          }),
        );
      } else writeGood(step.cwd);
      return { ok: true, text: "RESULTADO: ok", costUsd: 0.1, durationMs: 1 };
    };
    // Primer paso: solo ver qué falta. Deja las preguntas y la propuesta queda esperando a la persona
    let s = await runArchitect(root, id, { toolsOverview: TOOLS, runStep });
    assert.equal(s.status, "preguntas");
    assert.equal(steps.length, 1);
    assert.match(steps[0], /Todavía no diseñes el equipo/);
    assert.match(steps[0], /preguntas\.json/);
    assert.deepEqual(s.questions.map((q) => q.id), ["p1", "p2"], "lo mal formado se descarta");
    assert.deepEqual(s.questions[0].options, ["Una entrevista grabada", "Un formulario"], "sin opciones repetidas");
    assert.ok(!existsSync(join(root, ".opensoma", "propuestas", id, "preguntas.json")), "las preguntas quedan en el estado, no en la propuesta");
    assert.ok(proposalDetail(root, id).activity.some((a) => a.type === "preguntas"));
    assert.throws(() => answerProposalQuestions(root, "20260101-zzzz", {}), /No existe/);

    // La persona contesta una y deja la otra: el arquitecto diseña con eso
    s = answerProposalQuestions(root, id, { p1: "Un formulario web que completa el cliente", p9: "no existe" });
    assert.equal(s.status, "pendiente");
    assert.equal(s.questions[1].answer, null);
    assert.throws(() => answerProposalQuestions(root, id, {}), /no está esperando respuestas/);
    s = await runArchitect(root, id, { toolsOverview: TOOLS, runStep });
    assert.equal(s.status, "lista", s.error);
    assert.equal(steps.length, 2, "no vuelve a preguntar");
    assert.match(steps[1], /Lo que le preguntaste a la persona antes de diseñar/);
    assert.match(steps[1], /Contestó: Un formulario web que completa el cliente/);
    assert.match(steps[1], /No contestó: seguí con lo que supusiste \(Un socio\)/);
    assert.doesNotMatch(steps[1], /Todavía no diseñes/);

    // Como mucho cinco; un archivo que no sirve es «sin preguntas»
    const dir = join(root, ".opensoma", "propuestas", id);
    writeFileSync(join(dir, "preguntas.json"), JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ pregunta: `¿Pregunta número ${i}?` }))));
    assert.equal(readQuestions(dir).length, 5);
    writeFileSync(join(dir, "preguntas.json"), "{ roto");
    assert.deepEqual(readQuestions(dir), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("si no le falta nada, no pregunta y diseña de corrido; y si el paso de preguntas falla, diseña igual", async () => {
  const root = project();
  try {
    // Sin preguntas (lista vacía): sigue en la misma corrida
    let id = createProposal(root, INPUT);
    let n = 0;
    let s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      runStep: async (step) => {
        n += 1;
        if (n === 1) writeFileSync(join(step.cwd, "preguntas.json"), '{ "preguntas": [] }');
        else writeGood(step.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", s.error);
    assert.equal(n, 2);
    assert.deepEqual(s.questions, []);

    // El paso de preguntas falla (no por falta de uso): no frena, se diseña con lo que hay
    id = createProposal(root, INPUT);
    n = 0;
    s = await runArchitect(root, id, {
      toolsOverview: TOOLS,
      runStep: async (step) => {
        n += 1;
        if (n === 1) return { ok: false, error: "se cortó", costUsd: 0, durationMs: 1 };
        writeGood(step.cwd);
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    assert.equal(s.status, "lista", s.error);
    assert.equal(n, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("las conexiones del proyecto: sin equipo, el arquitecto lee los links del pedido con ellas, y si falta acceso lo pide", async () => {
  const { readConnections, saveConnections, addConnection } = await import("../src/lib/connections.mjs");
  const { answerProposalQuestions, requestLinks } = await import("../src/architect/index.mjs");
  const { projectIntegrations } = await import("../src/architect/context.mjs");
  const root = project();
  try {
    // Sin equipo: la conexión vive en el proyecto y la ven el arquitecto y los equipos
    addConnection(root, "notion", { url: "https://mcp.notion.com/mcp", auth: "oauth" });
    assert.deepEqual(Object.keys(readConnections(root)), ["notion"]);
    assert.deepEqual(Object.keys(projectIntegrations(root)), ["notion"]);
    assert.throws(() => saveConnections(root, { "Mal Nombre": { url: "https://x" } }), /Nombre de conexión inválido/);
    assert.throws(() => saveConnections(root, { github: { url: "https://x", headers: { Authorization: "ghp_abc123" } } }), /trae una clave escrita/);
    assert.throws(() => saveConnections(root, { vacia: {} }), /necesita un comando o una dirección/);
    assert.match(readFileSync(join(root, ".opensoma", "conexiones.yaml"), "utf8"), /notion/);

    // El link va en el pedido mismo: si ya está conectado, el arquitecto lo lee sin preguntar nada
    const id = createProposal(root, { ...INPUT, process: `${INPUT.process} Está todo en https://www.notion.so/Proyecto-123.` });
    assert.deepEqual(requestLinks(readProposal(root, id)), [{ link: "https://www.notion.so/Proyecto-123", service: "notion" }]);
    process.env.OPENSOMA_OAUTH_NOTION = "";
    let step;
    const run = (pid, token = async () => "token-de-prueba") =>
      runArchitect(root, pid, {
        toolsOverview: TOOLS,
        interview: false,
        getAccessToken: token,
        runStep: async (x) => ((step = x), writeGood(x.cwd), { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 }),
      });
    await run(id);
    assert.deepEqual(step.mcp.map((m) => m.name), ["notion"], "el arquitecto tiene la conexión aunque no haya equipo");
    assert.match(step.prompt, /## Links que pasó la persona/);
    assert.match(step.prompt, /https:\/\/www\.notion\.so\/Proyecto-123: leelo con la integración `notion`/);

    // Sin acceso (un servicio sin conectar, o la sesión vencida): se le pide a la persona antes de leer
    const other = createProposal(root, { ...INPUT, context: "El backlog: https://acme.atlassian.net/browse/A-1" });
    step = null;
    await run(other);
    let s = readProposal(root, other);
    assert.equal(s.status, "preguntas");
    assert.deepEqual(s.access, [{ service: "atlassian", links: ["https://acme.atlassian.net/browse/A-1"] }]);
    assert.equal(step, null, "no corre nada hasta tener acceso");
    // La persona lo conecta (o le dice que siga): no se vuelve a preguntar, y si sigue sin acceso no inventa
    answerProposalQuestions(root, other, {});
    s = readProposal(root, other);
    assert.equal(s.status, "pendiente");
    assert.equal(s.access, null);
    await run(other);
    assert.match(step.prompt, /es de `atlassian`, que no está conectada: no inventes/);

    // La sesión de Notion venció: también se pide
    const expired = createProposal(root, { ...INPUT, process: `${INPUT.process} https://notion.so/x` });
    await run(expired, async () => {
      throw new Error("venció");
    });
    assert.deepEqual(readProposal(root, expired).access.map((a) => a.service), ["notion"]);

    // Los links de Notion nuevos (app.notion.com) también se reconocen
    assert.equal(requestLinks({ input: { process: "https://app.notion.com/p/Roadmap-36875bb08ca7" } })[0].service, "notion");

    // Conectado, pero el arquitecto no pudo abrir el link (privado): pide el acceso, no hace preguntas
    const closed = createProposal(root, { ...INPUT, process: `${INPUT.process} https://www.notion.so/Privada-1 y https://ejemplo.com/doc` });
    await runArchitect(root, closed, {
      toolsOverview: TOOLS,
      getAccessToken: async () => "token-de-prueba",
      runStep: async (x) => {
        writeFileSync(join(x.cwd, "preguntas.json"), JSON.stringify({ sin_acceso: ["https://www.notion.so/Privada-1", "https://ejemplo.com/doc"], preguntas: [{ pregunta: "¿Con qué tecnología?", opciones: ["A", "B"] }] }));
        return { ok: true, text: "RESULTADO: ok", costUsd: 0, durationMs: 1 };
      },
    });
    s = readProposal(root, closed);
    assert.equal(s.status, "preguntas");
    assert.deepEqual(s.access, [
      { service: "notion", links: ["https://www.notion.so/Privada-1"] },
      { service: "web", links: ["https://ejemplo.com/doc"] },
    ]);
    assert.deepEqual(s.questions ?? [], [], "sin leer la fuente no pregunta nada");
  } finally {
    delete process.env.OPENSOMA_OAUTH_NOTION;
    rmSync(root, { recursive: true, force: true });
  }
});
