/**
 * **La ayuda entre oficinas** (*swarming* en Scrum): cuando una PC terminó lo suyo y no tiene qué tomar del sprint,
 * ayuda a las que siguen trabajando. La sesión que trabaja un ítem le **presta** una de sus tareas internas; la PC
 * libre la hace en su rama, partiendo de la rama del ítem, y la sube; la sesión dueña la junta y la pasa por su
 * revisión. Docs: docs/es/arquitectura/21-ayuda-entre-oficinas.md.
 *
 * Acá está lo que habla con el tablero del proyecto y con el remoto (el motor no lo hace: lo recibe como `deps.help`):
 *
 * - **La configuración de esta PC** (`helpConfig` / `setHelpConfig`): si ayuda y presta (el interruptor «Ayuda entre
 *   oficinas»; prenderlo es el permiso para subir al remoto las ramas de la ayuda), y con qué equipo ayuda:
 *   **automático** (uno instalado que tenga el rol que hace falta o, si no hay, el del pack del dueño) o **manual**
 *   (el que elige la persona, con las herramientas que quiera).
 * - **Lo de la sesión dueña** (`helpDeps`): prestar, ver qué volvió, recuperar, avisar que se juntó.
 * - **Lo de la PC libre** (`helpTick`): ofrecerse en el tablero, elegir una ayuda y el equipo, tomarla. La sesión la
 *   lanza el panel con lo que devuelve (`OPENSOMA_RUN_HELP`), y al terminar `closeHelp` sube su rama y avisa.
 *
 * Todo va contra la red: llamarlo desde un proceso aparte (el ejecutor, o `engineCall` en el panel).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { activeRun, cleanHelp, planTeam, stopRun } from "./engine.mjs";
import { gitRemote, remoteOf } from "./relay.mjs";
import { effortOf, launchedBy } from "./project-task.mjs";
import { listPackTeams, listTeams, loadTeam, installPackTeam } from "../team/build.mjs";
import { aliveHelp, cancelHelp, finishHelp, helpStale, lendTask, mergedHelp, offerHelp, sharedBoard, takeHelp, usesSharedBoard, withProgram } from "../board/shared.mjs";

const MODES = ["auto", "manual"];
const configFile = (projectRoot) => join(projectRoot, ".opensoma", "tablero", "ayuda.json");

/**
 * Cómo ayuda esta PC en este proyecto. Apagado de entrada: subir ramas al remoto lo decide la persona.
 * @returns {{ on: boolean, mode: "auto"|"manual", team: string|null }}
 */
export function helpConfig(projectRoot) {
  try {
    const v = JSON.parse(readFileSync(configFile(projectRoot), "utf8"));
    return { on: v?.on === true, mode: MODES.includes(v?.mode) ? v.mode : "auto", team: typeof v?.team === "string" && /^[a-z0-9][a-z0-9-]*$/.test(v.team) ? v.team : null };
  } catch {
    return { on: false, mode: "auto", team: null };
  }
}

/** Cambia cómo ayuda esta PC. Lo que no se pasa queda como estaba. */
export function setHelpConfig(projectRoot, { on, mode, team } = {}) {
  const was = helpConfig(projectRoot);
  const next = {
    on: on === undefined ? was.on : on === true,
    mode: mode === undefined ? was.mode : MODES.includes(mode) ? mode : was.mode,
    team: team === undefined ? was.team : team === null || team === "" ? null : String(team),
  };
  if (next.team && !listTeams(projectRoot).some((t) => t.name === next.team)) throw new Error(`No hay un equipo "${next.team}" instalado en este proyecto`);
  mkdirSync(dirname(configFile(projectRoot)), { recursive: true });
  writeFileSync(configFile(projectRoot), JSON.stringify(next, null, 2));
  return next;
}

const git1 = (root, args) => gitRemote(root, args, { allowFail: true, timeoutMs: 120_000 });

// ─── La sesión dueña ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Lo que el motor usa para prestar (`createEngine(…, { help })`). Solo en un proyecto que ya usa el tablero
 * compartido; si esta PC tiene apagada la ayuda, no presta nada (pero junta lo que ya había prestado).
 * @param {string} projectRoot
 * @param {{ board?: typeof sharedBoard, lend?: typeof lendTask, cancel?: typeof cancelHelp, merged?: typeof mergedHelp, alive?: typeof aliveHelp, push?: (state: object) => { sha: string } }} [deps]  para las pruebas
 */
export function helpDeps(projectRoot, deps = {}) {
  if (!usesSharedBoard(projectRoot) && !deps.board) return null;
  const read = deps.board ?? sharedBoard;
  const lend = deps.lend ?? lendTask;
  const cancel = deps.cancel ?? cancelHelp;
  const merged = deps.merged ?? mergedHelp;
  const alive = deps.alive ?? aliveHelp;
  const push = deps.push ?? ((state) => pushBranch(projectRoot, state.branch));
  const by = (state) => ({ account: state.projectTask?.by?.account ?? null, floor: state.projectTask?.by?.floor ?? null });
  return {
    /** Presta lo que pueda: tantas tareas como oficinas libres que todavía no tienen una prestada de esta sesión. */
    async lend(state, candidates) {
      if (!helpConfig(projectRoot).on) return [];
      const me = by(state);
      const board = read(projectRoot);
      if (!board.shared || board.offline) return [];
      const idle = Object.keys(board.helpers ?? {}).filter((f) => f !== me.floor).length;
      const waiting = (board.helps ?? []).filter((h) => h.status === "open").length;
      const room = Math.min(candidates.length, idle - waiting);
      if (room <= 0) return [];
      // La rama del ítem tiene que estar en el remoto para que la otra PC parta de ahí
      const { sha } = push(state);
      let packs = [];
      try {
        packs = loadTeam(projectRoot, state.team).packs ?? [];
      } catch {
        /* sin packs conocidos: la otra PC elige con lo que tenga */
      }
      const out = [];
      for (const c of candidates.slice(0, room)) {
        const h = lend(projectRoot, { by: me, item: state.projectTask.id, run: state.id, task: c.id, title: c.title, text: c.text, role: c.role, team: state.team, packs, base: state.branch, sha });
        if (h?.id) out.push({ task: c.id, id: h.id });
      }
      return out;
    },
    /**
     * Cómo están las prestadas: `{ id, status, floor, ref, note, stale }` (`ref`: lo que se junta, la rama en el
     * remoto; `stale`: la tomó una PC que dejó de dar señales).
     */
    async poll(state, ids) {
      const board = read(projectRoot);
      let remote = "origin";
      try {
        remote = remoteOf(projectRoot);
      } catch {
        /* sin remoto no hubo préstamo */
      }
      return (board.helps ?? [])
        .filter((h) => ids.includes(h.id))
        .map((h) => ({ id: h.id, status: h.status, floor: h.helper?.floor ?? null, ref: h.result?.branch ? `${remote}/${h.result.branch}` : null, note: h.result?.note ?? null, stale: helpStale(h) }));
    },
    /**
     * Recupera una que nadie tomó, o (`stale`) una que tomó una PC que dejó de dar señales: true si se pudo (si la
     * otra PC la está haciendo, sigue ella).
     */
    async cancel(state, id, { stale = false } = {}) {
      try {
        const h = cancel(projectRoot, id, { by: by(state), stale });
        return h?.status === "cancelled";
      } catch {
        return false;
      }
    },
    async merged(state, id) {
      merged(projectRoot, id, { by: by(state) });
    },
    /** La sesión que ayuda avisa que sigue trabajando (lo llama el motor cada tanto: `helpHeartbeat`). */
    async alive(state) {
      if (!state.help?.id) return;
      alive(projectRoot, state.help.id, { by: launchedBy(projectRoot, state.id) });
    },
  };
}

/** Sube una rama de sesión al remoto (para que otra PC parta de ahí o la junte). @returns {{ sha: string }} */
export function pushBranch(projectRoot, branch) {
  if (!/^feature\/[\w.-]{1,80}$/.test(String(branch ?? ""))) throw new Error(`La rama ${branch} no es de una sesión: no se sube`);
  const sha = git1(projectRoot, ["rev-parse", "--verify", `refs/heads/${branch}`]);
  if (!sha.ok) throw new Error(`No existe la rama ${branch}`);
  const remote = remoteOf(projectRoot);
  const pushed = git1(projectRoot, ["push", "--no-verify", remote, `refs/heads/${branch}:refs/heads/${branch}`]);
  if (!pushed.ok) throw new Error(`No se pudo subir ${branch}: ${(pushed.err || pushed.out).split("\n").filter(Boolean).slice(-1)[0] ?? ""}`);
  return { sha: sha.out.trim() };
}

// ─── La PC libre ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * ¿Esta PC está libre? Sin una sesión trabajando, sin un ítem tomado sin terminar y sin ningún ítem que pueda tomar
 * en el sprint (todo lo que queda espera a otro ítem o al cierre del sprint).
 */
export function isIdle(projectRoot, board, floor, { active = activeRun } = {}) {
  if (active(projectRoot)) return false;
  const tasks = withProgram(board.tasks ?? []);
  if (tasks.some((t) => t.status === "doing" && t.claim?.floor === floor)) return false;
  return !tasks.some((t) => t.status === "todo" && !t.claim && (!t.assignedTo || t.assignedTo === floor) && !t.waitingFor.length && !t.waitingClose.length);
}

/**
 * Con qué equipo hace esta PC una ayuda. Manual: el que eligió la persona. Automático: uno instalado que tenga ese
 * rol (el del mismo nombre que el del dueño primero); si no hay, instala el del pack del dueño, si ese pack está en
 * este proyecto. Si no se puede, dice qué tiene que hacer la persona (no se ayuda a ciegas con un equipo que no sabe).
 * @returns {{ team: string, installed?: boolean }|{ needs: string }}
 */
export function helpTeam(projectRoot, h, config = helpConfig(projectRoot), { install = installPackTeam } = {}) {
  if (config.mode === "manual") {
    if (config.team && listTeams(projectRoot).some((t) => t.name === config.team)) return { team: config.team };
    return { needs: "Para ayudar a otras oficinas en modo manual, elegí con qué equipo ayuda esta PC (Pisos → Ayuda entre oficinas)." };
  }
  const has = (name) => {
    try {
      return planTeam(loadTeam(projectRoot, name)).taskRoles.includes(h.role);
    } catch {
      return false;
    }
  };
  const teams = listTeams(projectRoot).map((t) => t.name);
  const found = [h.team, ...teams.filter((t) => t !== h.team)].find((t) => t && teams.includes(t) && has(t));
  if (found) return { team: found };
  const fromPack = h.team ? listPackTeams(projectRoot).find((t) => !t.error && (t.id === h.team || t.name === h.team)) : null;
  if (fromPack) {
    try {
      install(projectRoot, fromPack.id);
      if (has(fromPack.name)) return { team: fromPack.name, installed: true };
    } catch {
      /* se le pide a la persona */
    }
  }
  const packs = h.packs?.length ? ` (está en el pack ${h.packs.join(", ")})` : "";
  return {
    needs:
      `Para ayudar con ${h.task} de ${h.item} hace falta un equipo con el rol ${h.role ?? "que hace las tareas"}: el de ${h.owner?.floor ?? "la otra oficina"} es «${h.team ?? "?"}»${packs}. ` +
      "Instalá ese pack en este proyecto (Packs) y se toma solo, o pasá la ayuda a Manual y elegí un equipo (Pisos → Ayuda entre oficinas).",
  };
}

/**
 * Lo que hace la PC libre cada vez que se lee el tablero del proyecto: se ofrece (o deja de ofrecerse) y, si hay una
 * tarea prestada que pueda hacer, la toma con el id de la sesión que la va a hacer. El panel lanza esa sesión.
 * @param {string} projectRoot
 * @param {{ by: { account?: string|null, floor: string }, run: string }} opts  `run`: el id de la sesión que la va a hacer (lo elige el panel)
 * @returns {{ launch: { run: string, team: string, help: object, order: string } }|{ needs: string, help: string }|{ idle: boolean }|null|Promise<object|null>}  (una promesa solo si tuvo que detener una sesión de ayuda que la dueña recuperó)
 */
export function helpTick(projectRoot, { by, run }, deps = {}) {
  const config = helpConfig(projectRoot);
  const board = (deps.board ?? sharedBoard)(projectRoot);
  if (!board.shared || board.offline || !by?.floor) return null;
  // (detener una sesión es esperar a que se corte: se hace antes y se sigue con el tablero de nuevo)
  const stopping = deps.stopped ? [] : stopRecovered(projectRoot, board, by, deps);
  if (stopping.length) return Promise.all(stopping).then(() => helpTick(projectRoot, { by, run }, { ...deps, stopped: true }));
  settleHelps(projectRoot, board, by, deps);
  const offer = deps.offer ?? offerHelp;
  const take = deps.take ?? takeHelp;
  const idle = config.on && isIdle(projectRoot, board, by.floor, deps);
  const offered = Boolean(board.helpers?.[by.floor]);
  const teamName = config.mode === "manual" ? config.team : null;
  if (idle !== offered) offer(projectRoot, { by, idle, team: teamName });
  if (!idle) return { idle: false };
  // La más vieja primero: la que más espera
  const open = (board.helps ?? []).filter((h) => h.status === "open" && h.owner?.floor !== by.floor);
  for (const h of open) {
    const t = helpTeam(projectRoot, h, config, deps);
    if (t.needs) return { needs: t.needs, help: h.id };
    try {
      const taken = take(projectRoot, h.id, { by, run });
      return { launch: { run, team: t.team, help: helpEnv(taken), order: helpOrder(taken) } };
    } catch {
      /* la tomó otra PC justo: se prueba con la que sigue */
    }
  }
  return { idle: true };
}

/**
 * Las ayudas que esta PC tiene «en curso» y ya no avanzan: la sesión terminó o falló sin avisar (se cerró opensoma
 * justo, se cortó la conexión), o nunca arrancó. Se avisa ahora, así la dueña no espera para siempre: terminada, se
 * entrega; si no arrancó o falló, vuelve a la dueña. Una detenida o esperando a la persona sigue siendo de esta PC
 * (se puede retomar).
 */
export function settleHelps(projectRoot, board, by, deps = {}) {
  const mine = (board.helps ?? []).filter((h) => h.status === "doing" && h.helper?.floor === by.floor && h.helper?.run);
  for (const h of mine) {
    const dir = join(projectRoot, ".opensoma", "runs", h.helper.run);
    let state = null;
    try {
      state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
    } catch {
      state = null;
    }
    try {
      if (state) {
        if (state.status === "done" || state.status === "failed") closeHelp(projectRoot, state, { by, ...(deps.finish ? { finish: deps.finish } : {}), ...(deps.push ? { push: deps.push } : {}) });
        continue;
      }
      // Sin estado: si ya pasaron unos minutos desde que se tomó, no arrancó (o la carpeta ya no está)
      const since = Date.parse(h.helper.at ?? "");
      if (Number.isFinite(since) && Date.now() - since < 5 * 60_000) continue;
      let why = "la sesión de ayuda no arrancó";
      try {
        const log = readFileSync(join(dir, "cli.log"), "utf8");
        const err = log.split("\n").reverse().find((l) => l.includes("✗"));
        if (err) why = `la sesión de ayuda no arrancó: ${err.replace(/^\s*✗\s*/, "").trim()}`;
      } catch {
        /* sin registro */
      }
      (deps.finish ?? finishHelp)(projectRoot, h.id, { by, ok: false, note: why.slice(0, 500) });
    } catch {
      /* se reintenta en la próxima lectura */
    }
  }
}

/**
 * Las ayudas de esta PC que la dueña recuperó porque esta PC no daba señales: su sesión ya no sirve (lo hace la
 * dueña), así que se detiene y queda anotada como cerrada (no se intenta entregar).
 * @returns {Promise<void>[]}  las que se están deteniendo
 */
export function stopRecovered(projectRoot, board, by, deps = {}) {
  const stopping = [];
  const gone = (board.helps ?? []).filter((h) => h.status === "cancelled" && h.helper?.floor === by.floor && h.helper?.run);
  for (const h of gone) {
    const file = join(projectRoot, ".opensoma", "runs", h.helper.run, "state.json");
    let state;
    try {
      state = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    if (state.helpClosed || state.help?.id !== h.id) continue;
    const mark = () => {
      try {
        const s = JSON.parse(readFileSync(file, "utf8"));
        s.helpClosed = new Date().toISOString();
        s.helpRecovered = true;
        writeFileSync(file, JSON.stringify(s, null, 2));
      } catch {
        /* se reintenta en la próxima lectura */
      }
    };
    if (["running", "waiting_approval"].includes(state.status)) {
      // (si no se pudo detener, igual queda cerrada: no se vuelve a intentar en cada lectura)
      stopping.push(
        Promise.resolve()
          .then(() => (deps.stop ?? stopRun)(projectRoot, state.id, { by: `${h.owner?.floor ?? "la otra oficina"}, que la recuperó` }))
          .then(mark, mark),
      );
    } else {
      mark();
    }
  }
  return stopping;
}

/** Lo que el panel le pasa a la sesión que ayuda (`OPENSOMA_RUN_HELP`): lo que lee `cleanHelp` del motor. */
export function helpEnv(h) {
  return { id: h.id, item: h.item, task: h.task, title: h.title, text: h.text, role: h.role, owner: h.owner?.floor ?? null, base: h.base, sha: h.sha };
}
/** La orden de la sesión que ayuda (lo que se ve en su lista de sesiones). */
export function helpOrder(h) {
  return `Ayuda a ${h.owner?.floor ?? "otra oficina"}: ${h.task} de ${h.item} — ${h.title ?? ""}`.slice(0, 4000);
}

/** La ayuda que hace esta sesión (la pasa el panel por entorno). */
export function helpFromEnv() {
  try {
    const raw = process.env.OPENSOMA_RUN_HELP;
    return raw ? cleanHelp(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/**
 * Cuando termina una sesión que ayudaba: sube su rama y le avisa al tablero (terminada, con lo que gastó; o que no
 * pudo, y la hace la dueña). Una sesión que todavía espera algo (detenida, esperando a la persona) no avisa: puede
 * seguir. Una vez avisado, no se repite.
 * @returns {{ id: string, ok: boolean, error: string|null }|null}
 */
export function closeHelp(projectRoot, state, { finish = finishHelp, push = pushBranch, by = null } = {}) {
  const h = state?.help;
  if (!h?.id || state.helpClosed) return null;
  const done = state.status === "done" && Object.values(state.tasks ?? {}).every((t) => t.status === "done");
  const failed = state.status === "failed" || (state.status === "done" && !done);
  if (!done && !failed) return null;
  const who = by ?? { account: null, floor: null };
  const effort = effortOf(state);
  const spent = { run: state.id, usd: Number(state.costUsd) || 0, tokens: Number(state.tokens) || 0, ...(Object.keys(effort.roles).length ? effort : {}) };
  let result;
  try {
    if (done) {
      const { sha } = push(projectRoot, state.branch);
      finish(projectRoot, h.id, { by: who, ok: true, branch: state.branch, sha, note: state.reason ?? null, ...spent });
    } else {
      finish(projectRoot, h.id, { by: who, ok: false, note: String(state.reason ?? "no se pudo").split("\n")[0].slice(0, 500), ...spent });
    }
    result = { id: h.id, ok: done, error: null };
  } catch (err) {
    return { id: h.id, ok: false, error: String(err.message).split("\n")[0] };
  }
  try {
    const file = join(projectRoot, ".opensoma", "runs", state.id, "state.json");
    if (existsSync(file)) {
      const s = JSON.parse(readFileSync(file, "utf8"));
      s.helpClosed = new Date().toISOString();
      writeFileSync(file, JSON.stringify(s, null, 2));
    }
  } catch {
    /* informativo */
  }
  return result;
}
