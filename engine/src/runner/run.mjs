import { existsSync } from "node:fs";
import { hostname } from "node:os";
import { resolve } from "node:path";
import { c } from "../lib/ui.mjs";
import { resolvePackRoot } from "../lib/pack.mjs";
import { resolveProjectTarget } from "../lib/resolve-target.mjs";
import { applyRoleOverrides, buildTeam, listTeams, loadTeam, runRoleOverrides } from "../team/build.mjs";
import { createEngine, loadRun } from "../run/engine.mjs";
import { closeProjectTask, deliverItem, itemBase, launchedBy, projectTaskEvents, projectTaskFromEnv, reportLooseRuns } from "../run/project-task.mjs";
import { closeHelp, helpDeps, helpFromEnv } from "../run/help.mjs";
import { finishHelp } from "../board/shared.mjs";
import { syncMemory } from "../memory/shared.mjs";
import { diagnoseRun } from "../run/recovery.mjs";
import { specInline } from "../run/prompts.mjs";
import { ollamaStatus, ollamaUrl, usableTools } from "../run/runners.mjs";
import { listOllamaModels } from "../lib/ollama.mjs";
import { projectIdentityProblem } from "../lib/project-identity.mjs";
import { exhaustedTools } from "../run/limits.mjs";
import { usageWarnings } from "../run/usage.mjs";
import { isLocalModel, localModelName, toolChain } from "../team/spec.mjs";
import { getAccessToken } from "../lib/mcp-oauth.mjs";
import { applySecrets } from "../lib/secrets.mjs";
import { ensureCorePacks } from "../lib/core-packs.mjs";

/**
 * Las sesiones, en un proceso aparte que lanza el panel (sigue aunque se cierre opensoma). Lo que escribe va
 * al `cli.log` de la sesión:
 *
 *   run "<orden>"                 arranca el equipo (el id, el equipo, la sesión de la que parte y la especificación
 *                                 llegan por entorno: OPENSOMA_RUN_ID, OPENSOMA_RUN_TEAM, OPENSOMA_RUN_FROM, OPENSOMA_RUN_SPEC,
 *                                 OPENSOMA_RUN_PROJECT_TASK; quién la lanzó: OPENSOMA_RUN_BY;
 *                                 la ayuda a otra oficina que hace: OPENSOMA_RUN_HELP)
 *   run approve <id>              aprueba el punto de control y sigue
 *   run reject <id> "…"           rehace el paso con la devolución
 *   run resume <id>               retoma una sesión cortada o frenada
 *   run chat <sesión> <chat>      el chat con un agente de la sesión
 *   run tool-chat <chat>          el chat directo con una herramienta
 */
export async function runRun(args) {
  const projectRoot = resolveProjectTarget();
  const [sub, ...rest] = args;
  const log = (line) => console.log(`  ${colorize(line)}`);
  if (!sub) throw new Error("Falta qué hacer con la sesión");

  // Secretos de las herramientas (ej. NOTION_TOKEN) sin ponerlos en team.yaml ni en git
  // Claves cargadas desde la aplicación (y las del .env viejo del proyecto)
  applySecrets(projectRoot);

  // Chat con un agente desde el Revisor (opensoma crea el chat y el mensaje, y lanza esto)
  if (sub === "chat") {
    const { runChat } = await import("../run/chat.mjs");
    const chat = await runChat(projectRoot, requireId(rest[0]), rest[1], { log });
    if (chat.status === "fallo") {
      console.error(c.red(`  ✗ ${chat.error}`));
      process.exitCode = 1;
    } else console.log(c.green(`  ✓ ${chat.role} respondió`));
    return;
  }
  // Chat directo con una herramienta (Claude Code, Codex…) desde la app del celular o el panel
  if (sub === "tool-chat") {
    const { runToolChat, TOOL_NAMES } = await import("../run/tool-chat.mjs");
    const chat = await runToolChat(projectRoot, rest[0]);
    if (chat.status === "fallo") {
      console.error(c.red(`  ✗ ${chat.error}`));
      process.exitCode = 1;
    } else console.log(c.green(`  ✓ ${TOOL_NAMES[chat.tool] ?? chat.tool} respondió`));
    return;
  }

  // La ayuda entre oficinas: una sesión de un ítem presta tareas a una PC libre (solo si el proyecto usa el tablero compartido)
  let help = null;
  try {
    help = helpDeps(projectRoot);
  } catch {
    help = null;
  }
  const engine = createEngine(projectRoot, { log, onEvent: projectTaskEvents(projectRoot), help });
  // En un proyecto que se trabaja entre varias PCs, la memoria se pone al día antes de trabajar (lo que aprendieron
  // las otras) y al terminar (lo que aprendió esta). Si no hay conexión, se sigue con la que hay.
  const shareMemory = () => {
    try {
      const r = syncMemory(projectRoot, { by: { floor: hostname() } });
      if (r.pulled) console.log(c.dim(`  memoria: ${r.pulled} nota(s) de otras PCs`));
    } catch {
      /* informativo */
    }
  };
  shareMemory();
  let state;
  // Retomar, aprobar o rechazar también hace trabajar al equipo: mismas verificaciones que al arrancar
  if (sub === "approve" || sub === "reject" || sub === "resume") {
    // Con el equipo con el que arrancó esa sesión (puede haber varios instalados)
    const id = rest[0];
    let team = null;
    let roleOverrides = null;
    try {
      const run = id ? loadRun(projectRoot, id) : null;
      team = run?.team ?? null;
      roleOverrides = run ? runRoleOverrides(projectRoot, run) : null;
    } catch {
      /* la corrida no existe: lo dice el motor */
    }
    // Con los cambios de herramienta de esa sesión: su agente en la herramienta nueva tiene que estar compilado
    await preflight(projectRoot, team, roleOverrides);
  }
  if (sub === "approve") state = await engine.approve(requireId(rest[0]));
  else if (sub === "reject") state = await engine.reject(requireId(rest[0]), rest.slice(1).join(" ") || "Rehacelo.");
  else if (sub === "resume") state = await engine.resume(requireId(rest[0]));
  else {
    const { spec, words: afterSpec } = takeSpec(args);
    const { team: teamArg, words: afterTeam } = takeTeam(afterSpec);
    // --desde <sesión>: continuar lo que hizo otra sesión (o la que eligió el panel: OPENSOMA_RUN_FROM)
    const { from: fromArg, words } = takeFrom(afterTeam);
    const from = fromArg ?? (/^[\w-]{4,64}$/.test(process.env.OPENSOMA_RUN_FROM ?? "") ? process.env.OPENSOMA_RUN_FROM : null);
    // El equipo: --equipo <nombre> o el que eligió el panel (OPENSOMA_RUN_TEAM); si no, el por defecto
    const team = teamArg ?? (/^[a-z0-9][a-z0-9-]*$/.test(process.env.OPENSOMA_RUN_TEAM ?? "") ? process.env.OPENSOMA_RUN_TEAM : null);
    if (team && !listTeams(projectRoot).some((t) => t.name === team)) throw new Error(`No hay un equipo "${team}" instalado (Equipos, en la app)`);
    const order = words.join(" ").trim();
    if (!order) throw new Error("Falta la orden para el equipo");
    await preflight(projectRoot, team);
    console.log("");
    console.log(c.bold("  sesión") + c.dim(`  ${order.slice(0, 80)}`));
    if (spec) console.log(c.dim(`  especificación: ${spec.kind === "text" ? "(texto)" : specInline(spec)}`));
    if (team) console.log(c.dim(`  equipo: ${team}`));
    if (from) console.log(c.dim(`  continúa la sesión: ${from}`));
    console.log("");
    // El panel elige el id para poder mostrar la sesión apenas arranca
    const id = /^[\w-]{4,64}$/.test(process.env.OPENSOMA_RUN_ID ?? "") ? process.env.OPENSOMA_RUN_ID : undefined;
    const helping = helpFromEnv();
    const projectTask = projectTaskFromEnv();
    // Un ítem del backlog parte de lo del sprint y de lo que ya entregaron los ítems de los que depende
    const base = projectTask && !from && !helping ? itemBase(projectRoot, projectTask.id) : null;
    try {
      state = await engine.start(order, { id, spec: spec ?? specFromEnv(), team, from, projectTask, help: helping, base });
    } catch (err) {
      // Una sesión de ayuda que no llega a arrancar le devuelve la tarea a la otra oficina enseguida (si no, la
      // esperaría para siempre): la hace la dueña
      if (helping && id) {
        try {
          finishHelp(projectRoot, helping.id, { by: launchedBy(projectRoot, id), ok: false, note: `No arrancó la sesión de ayuda: ${String(err.message).split("\n")[0]}`.slice(0, 500) });
        } catch {
          /* la revisa la PC que ayuda en la próxima lectura del tablero (run/help.mjs, settleHelps) */
        }
      }
      throw err;
    }
  }
  shareMemory();
  // La sesión de un ítem terminó: entrega su rama (sin PR: el PR sale uno solo al cerrar el sprint)
  const delivered = deliverItem(projectRoot, state);
  if (delivered) console.log(delivered.ok ? c.green(`  ✓ ${state.projectTask.id} entregado: su rama ${delivered.branch} quedó en el repositorio remoto`) : c.yellow(`  ! ${state.projectTask.id} no se pudo entregar (${delivered.error}): entregalo desde la sesión`));
  // La sesión trabajaba una tarea del tablero del proyecto y terminó: la da por hecha, así las otras PCs lo ven
  const closed = closeProjectTask(projectRoot, state);
  if (closed) console.log(closed.ok ? c.green(`  ✓ ${closed.task} terminada en el tablero del proyecto${closed.queued ? " (sin conexión: sube sola al volver)" : ""}`) : c.yellow(`  ! ${closed.task} no se pudo dar por terminada en el tablero del proyecto: ${closed.error}`));
  // Una sesión que ayudaba a otra oficina: sube su rama y le avisa al tablero (o que no pudo: la hace la dueña)
  const helped = closeHelp(projectRoot, state, { by: launchedBy(projectRoot, state.id) });
  if (helped) console.log(helped.error ? c.yellow(`  ! no se pudo avisar de la ayuda ${helped.id}: ${helped.error}`) : helped.ok ? c.green(`  ✓ ayuda ${helped.id} entregada: la junta la otra oficina`) : c.yellow(`  ! ayuda ${helped.id}: no se pudo hacer, vuelve a la otra oficina`));
  // Una sesión que no salió de un ítem (la planificación, una suelta): su consumo también suma al del proyecto
  const loose = reportLooseRuns(projectRoot);
  if (loose?.error) console.log(c.yellow(`  ! no se pudo sumar lo que gastaron las sesiones al consumo del proyecto: ${loose.error}`));
  printOutcome(state);
}

/** `--desde <sesión>` en cualquier posición: la sesión anterior cuyo trabajo es el punto de partida. */
function takeFrom(args) {
  const i = args.indexOf("--desde");
  if (i === -1) return { from: null, words: args };
  const value = args[i + 1];
  if (!value) throw new Error("--desde necesita el id de una sesión");
  return { from: value, words: [...args.slice(0, i), ...args.slice(i + 2)] };
}

/** `--equipo <nombre>` en cualquier posición: con cuál de los equipos instalados trabaja la sesión. */
function takeTeam(args) {
  const i = args.indexOf("--equipo");
  if (i === -1) return { team: null, words: args };
  const value = args[i + 1];
  if (!value) throw new Error("--equipo necesita el nombre de un equipo instalado");
  return { team: value, words: [...args.slice(0, i), ...args.slice(i + 2)] };
}

/**
 * `--spec <link de Notion | URL | archivo | texto>` en cualquier posición. Se puede repetir con archivos
 * (`--spec pedido.md --spec material.pdf`): el equipo recibe todos.
 */
function takeSpec(args) {
  const specs = [];
  const words = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== "--spec") {
      words.push(args[i]);
      continue;
    }
    const value = args[++i];
    if (!value) throw new Error("--spec necesita un valor: link de Notion, URL, archivo o texto");
    specs.push(classifySpec(value));
  }
  if (specs.length <= 1) return { spec: specs[0] ?? null, words };
  if (specs.some((s) => s.kind !== "file")) throw new Error("--spec se puede repetir solo con archivos del proyecto");
  return { spec: { kind: "file", value: specs.map((s) => s.value).join("\n") }, words };
}

export function classifySpec(value) {
  const v = String(value).trim();
  // notion.so, notion.site y app.notion.com (formato nuevo de links)
  if (/^https?:\/\/([\w-]+\.)?notion\.(so|site|com)\//i.test(v)) return { kind: "notion", value: v };
  if (/^https?:\/\//i.test(v)) return { kind: "url", value: v };
  if (!/\n/.test(v) && v.length < 260 && existsSync(resolve(process.cwd(), v))) return { kind: "file", value: v };
  return { kind: "text", value: v };
}

/** El panel pasa la especificación por entorno (puede ser un texto largo). */
function specFromEnv() {
  try {
    const raw = process.env.OPENSOMA_RUN_SPEC;
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && ["notion", "url", "file", "text"].includes(s.kind) && typeof s.value === "string" && s.value.trim() ? s : null;
  } catch {
    return null;
  }
}


async function preflight(projectRoot, teamName = null, roleOverrides = null) {
  // Los equipos que trae opensoma (scrum), al día antes de trabajar: no depende de cómo quedó guardado en esta PC
  try {
    for (const ch of ensureCorePacks(projectRoot)) console.log(c.dim(`  · equipo ${ch.team} de opensoma ${ch.action === "installed" ? "instalado" : "actualizado"} (v${ch.version})`));
  } catch (err) {
    console.log(c.yellow("  !") + ` no se pudieron poner al día los equipos de opensoma: ${err.message}`);
  }
  const team = applyRoleOverrides(loadTeam(projectRoot, teamName), roleOverrides);
  // Datos del proyecto que exigen los packs del equipo: sin eso los agentes se frenan a mitad de camino
  const identity = projectIdentityProblem(projectRoot, { packs: team.packs });
  if (identity) throw new Error(identity);
  if (team.ollama?.url) process.env.OLLAMA_HOST = team.ollama.url;
  // Herramientas que pueden trabajar en esta PC: instaladas (y Cursor, Kiro y Codex, con sesión)
  const tools = usableTools();
  const hints = {
    "claude-code": "irm https://claude.ai/install.ps1 | iex",
    opencode: "npm install -g opencode-ai",
    cursor: "irm 'https://cursor.com/install?win32=true' | iex  (y después: agent login)",
    codex: "npm install -g @openai/codex  (y después: codex login, con tu cuenta de ChatGPT)",
    kiro: "instalador de https://kiro.dev/cli (y después: kiro-cli login; en Windows necesita el Visual C++ Redistributable)",
    copilot: "npm install -g @github/copilot  (y después: copilot login, con tu cuenta de GitHub)",
  };
  const stuck = [];
  for (const r of team.roles) {
    const chain = toolChain(team, r);
    const usable = chain.filter((t) => tools[t]);
    if (!usable.length) stuck.push({ r, chain });
    else if (usable[0] !== r.tool) {
      console.log(c.yellow("  !") + ` ${r.id}: ${r.tool} no está disponible en esta PC → trabaja con ${usable[0]}`);
    }
  }
  if (stuck.length) {
    const need = [...new Set(stuck.flatMap((x) => x.chain))];
    throw new Error(
      `Estos roles no tienen ninguna herramienta disponible en esta PC: ${stuck.map((x) => `${x.r.id} (${x.chain.join(", ")})`).join("; ")}\n` +
        need.map((t) => `  ${t}: ${hints[t]}`).join("\n") +
        "\n  O cambiá la herramienta de esos roles en Equipos, en la app.",
    );
  }
  // Modelos locales: el servidor de Ollama andando y el modelo de cada rol bajado (si no, cada paso falla)
  const local = team.roles.filter((r) => isLocalModel(r.model));
  if (local.length) {
    const st = ollamaStatus();
    if (!st.ok) throw new Error(`${local.map((r) => r.id).join(", ")} usan modelos de Ollama, pero ${st.detail}`);
    const have = st.models;
    // Un modelo sin herramientas no puede leer ni escribir archivos: el agente no haría nada
    try {
      const detail = await listOllamaModels(ollamaUrl());
      for (const r of local) {
        const m = detail.find((x) => x.name === localModelName(r.model) || x.name === `${localModelName(r.model)}:latest`);
        if (m?.tools === false) console.log(c.yellow("  !") + ` ${r.id}: ${m.name} no usa herramientas en Ollama: no va a poder leer ni escribir archivos. Elegí otro (ej. qwen3:8b).`);
      }
    } catch {
      /* solo un aviso */
    }
    const missing = [...new Set(local.map((r) => localModelName(r.model)).filter((m) => m && !have.some((h) => h === m || h === `${m}:latest`)))];
    if (missing.length) {
      throw new Error(
        `Ollama no tiene ${missing.length === 1 ? "el modelo" : "los modelos"} ${missing.join(", ")}.\n` +
          missing.map((m) => `  ollama pull ${m}`).join("\n") +
          `\n  (en Ollama hay: ${have.join(", ") || "ninguno"})`,
      );
    }
  }

  // Planes con poco margen: avisar antes (el trabajo de esos roles probablemente siga en su respaldo)
  const primary = [...new Set(team.roles.filter((r) => !isLocalModel(r.model)).map((r) => r.tool))];
  for (const w of usageWarnings(primary)) {
    const roles = team.roles.filter((r) => r.tool === w.tool && !isLocalModel(r.model));
    const next = toolChain(team, roles[0]).find((t) => t !== w.tool && tools[t]);
    console.log(c.yellow("  !") + ` ${w.message}: ${roles.map((r) => r.id).join(", ")}${next ? ` probablemente sigan en ${next}` : " pueden quedar esperando"}`);
  }

  const busy = exhaustedTools();
  for (const [t, v] of Object.entries(busy)) {
    console.log(c.yellow("  !") + ` ${t} sin uso hasta las ${new Date(v.until).toLocaleTimeString("es-AR", { hourCycle: "h23", hour: "2-digit", minute: "2-digit" })}: mientras tanto trabajan las otras`);
  }

  // Tokens de las herramientas (ej. NOTION_TOKEN): mejor avisar antes que a mitad de la corrida
  const used = new Set(team.roles.flatMap((r) => r.mcp));
  const missingEnv = new Set();
  for (const m of team.mcp.filter((s) => used.has(s.name))) {
    for (const v of [...Object.values(m.env), ...Object.values(m.headers), ...(m.url ? [m.url] : [])]) {
      for (const [, name] of v.matchAll(/\$\{([A-Z0-9_]+)\}/gi)) if (!process.env[name]) missingEnv.add(name);
    }
  }
  if (missingEnv.size) {
    const list = [...missingEnv];
    throw new Error(
      `Faltan las claves ${list.join(", ")} que usan las herramientas del equipo.\n` +
        "  Cargalas en opensoma → Configuración → Claves.",
    );
  }

  // Herramientas con login: tienen que estar conectadas (y se renueva el acceso si venció)
  for (const m of team.mcp.filter((s) => s.auth === "oauth" && used.has(s.name))) {
    try {
      await getAccessToken(projectRoot, m.name);
    } catch (err) {
      throw new Error(`${err.message}\n  Conectala en Equipos → Herramientas, en la app.`);
    }
  }

  const built = buildTeam(projectRoot, { frameworkPackRoot: resolvePackRoot(), runOverrides: roleOverrides ? { team: teamName, roles: roleOverrides } : null });
  // Nada de esto frena la sesión: lo que no coincidía se copió a .opensoma/respaldo/ y se volvió a generar
  if (built.backedUp.length) {
    console.log(c.dim(`  · ${built.backedUp.length} archivo(s) de agentes no coincidían con lo generado: se regeneraron (copia en ${built.backupDir})`));
  }
  for (const p of built.conflicts) console.log(c.yellow("  !") + ` no se tocó ${p}`);
  if (built.written.length) console.log(c.dim(`  · team build: ${built.written.length} archivo(s) actualizados`));
}

function printOutcome(state) {
  console.log("");
  // Pasos de agentes (sin dólares: con los planes no hay costo por uso)
  const cost = `${state.steps?.length ?? 0} pasos`;
  if (state.status === "waiting_approval") {
    console.log(c.yellow(`  ⏸ Esperando tu aprobación`) + c.dim(`  (${cost})`));
    console.log(`    ${state.gate.message}`);
    console.log(c.dim(`    Archivos: ${state.integrationDir}`));
    console.log(c.dim("    Aprobala o pedí cambios en la sesión, en la app."));
  } else if (state.status === "done") {
    console.log(c.green(`  ■ Terminado`) + c.dim(`  (${cost})`));
    console.log(`    ${state.reason}`);
    if (state.report) console.log(c.dim(`    Entrega: ${state.report}`));
  } else {
    console.log(c.red(`  ✗ ${state.status}`) + c.dim(`  (${cost})`));
    console.log(`    ${state.reason}`);
    // Qué pasó y cómo destrabarla (lo mismo que muestra el panel)
    try {
      const d = diagnoseRun(state.projectRoot, state.id);
      if (d) {
        console.log("");
        console.log(c.bold(`  ${d.title}`));
        console.log(`    ${d.explanation}`);
        console.log(c.dim("    Lo hecho está guardado. En el panel (la sesión → Cómo seguir) podés darle una indicación, saltear una tarea o usar otra herramienta."));
      }
    } catch {
      /* el diagnóstico es una ayuda */
    }
    console.log(c.dim("    Cuando lo resuelvas, retomala desde la sesión, en la app."));
  }
  console.log("");
  if (state.status !== "done" && state.status !== "waiting_approval") process.exitCode = 1;
}

function requireId(id) {
  if (!id) throw new Error("Falta el id de la sesión");
  return id;
}

function colorize(line) {
  if (line.startsWith("✓") || line.startsWith("■")) return c.green(line);
  if (line.startsWith("✗")) return c.red(line);
  if (line.startsWith("⏸") || line.startsWith("!")) return c.yellow(line);
  if (line.startsWith("▶")) return c.cyan(line);
  return line;
}
