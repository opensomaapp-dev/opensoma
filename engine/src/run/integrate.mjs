/**
 * **Integración entre oficinas** (etapa 5 de docs/es/arquitectura/18-propuesta-varias-oficinas.md): juntar en una sola
 * rama lo que hicieron los frentes del proyecto, cada uno en su sesión y quizá en otra PC.
 *
 * - **Qué se junta.** Los frentes terminados del tablero del proyecto que se hicieron con una sesión: la rama de esa
 *   sesión (`feature/<sesión>`). Si la sesión es de esta PC, se usa la rama local; si es de otra, la que esa PC
 *   publicó en el repositorio remoto.
 * - **En qué orden.** El del programa (`withProgram`): primero lo que no depende de nada.
 * - **Dónde.** En una copia de trabajo aparte (un *worktree* temporal), sobre una rama nueva `feature/<id>`: la
 *   carpeta del proyecto no se toca, así se puede integrar aunque haya una sesión trabajando.
 * - **Si dos frentes chocan**, no se resuelve acá (lo arregla quien conoce ese frente): la integración se frena, no
 *   queda ninguna rama a medias, y el choque vuelve al tablero como una tarea para la PC dueña del frente.
 * - **Contratos.** Los archivos que cada frente dijo que entregaba (los que nombra en «qué entrega») tienen que estar
 *   en lo integrado: los que falten se informan.
 *
 * Lo integrado queda como una **sesión terminada** más (sin pasos: la armó opensoma, no agentes): se ve en Sesiones,
 * otra sesión puede partir de ella (verificar todo junto, entregar) y se puede publicar para las otras PCs.
 * Nada de esto publica ni abre un pull request: eso lo decide una persona.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RUN_BRANCH_PREFIX, loadRun, runsDir } from "./engine.mjs";
import { identityArgs } from "./git.mjs";
import { NETWORK_MS, gitRemote as g, remoteOf } from "./relay.mjs";
import { createSharedTask, sharedBoard } from "../board/shared.mjs";

const RUN_ID = /^[\w-]{4,64}$/;
const LAST_FILE = join(".opensoma", "programa", "integracion.json");
const person = (p) => p?.floor ?? p?.account ?? "otra PC";

/** La sesión local de un frente, si se hizo en esta PC (una traída de otra PC no cuenta: su rama es la del remoto). */
function ownRun(projectRoot, id) {
  try {
    const s = existsSync(join(runsDir(projectRoot), id, "state.json")) ? loadRun(projectRoot, id) : null;
    return s && !s.imported ? s : null;
  } catch {
    return null;
  }
}

/**
 * Qué hay para integrar: los frentes del tablero en el orden del programa, y de dónde sale la rama de cada uno.
 * @returns {{ shared: boolean, offline: boolean, error: string|null, fronts: object[], ready: number, pending: number }}
 *   cada frente: `{ id, title, status, order, run, branch, source, by }` con `source`:
 *   `local` (rama de esta PC) · `remote` (publicada por otra PC) · `unpublished` (otra PC la hizo y no la publicó) ·
 *   `none` (se terminó sin sesión: no hay rama) · `pending` (todavía no terminó)
 */
export function integrationPlan(projectRoot) {
  const board = sharedBoard(projectRoot);
  if (!board.shared) return { shared: false, offline: false, error: board.error, fronts: [], ready: 0, pending: 0 };
  let remoteBranches = new Set();
  let offline = board.offline;
  let error = board.error;
  if (!offline) {
    const listed = g(projectRoot, ["ls-remote", remoteOf(projectRoot), `refs/heads/${RUN_BRANCH_PREFIX}*`], { allowFail: true, timeoutMs: NETWORK_MS });
    if (listed.ok) remoteBranches = new Set(listed.out.split(/\r?\n/).map((l) => (l.split(/\s+/)[1] ?? "").replace("refs/heads/", "")));
    else {
      offline = true;
      error = listed.err || listed.out;
    }
  }
  const fronts = [...board.tasks]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((t) => {
      const run = t.claim?.run && RUN_ID.test(t.claim.run) ? t.claim.run : null;
      const branch = run ? `${RUN_BRANCH_PREFIX}${run}` : null;
      const own = run ? ownRun(projectRoot, run) : null;
      const source = t.status !== "done" ? "pending" : !run ? "none" : own?.branch === branch && g(projectRoot, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], { allowFail: true }).ok ? "local" : remoteBranches.has(branch) ? "remote" : "unpublished";
      return { id: t.id, title: t.title, status: t.status, order: t.order ?? 0, run, branch, source, by: person(t.doneBy ?? t.claim), deliverables: t.deliverables ?? null, floor: t.doneBy?.floor ?? t.claim?.floor ?? null };
    });
  return { shared: true, offline, error, fronts, ready: fronts.filter((f) => f.source === "local" || f.source === "remote").length, pending: fronts.filter((f) => f.source === "pending").length };
}

/** La rama principal del proyecto, de donde arranca la integración. */
function baseOf(projectRoot, remote) {
  g(projectRoot, ["fetch", "--no-tags", remote], { allowFail: true, timeoutMs: NETWORK_MS });
  const head = g(projectRoot, ["symbolic-ref", "--quiet", `refs/remotes/${remote}/HEAD`], { allowFail: true });
  const candidates = [head.ok ? head.out : null, `refs/remotes/${remote}/main`, `refs/remotes/${remote}/master`, "refs/heads/main", "refs/heads/master"].filter(Boolean);
  for (const ref of candidates) {
    const sha = g(projectRoot, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { allowFail: true });
    if (sha.ok) return { ref: ref.replace(/^refs\/(remotes|heads)\//, ""), sha: sha.out };
  }
  throw new Error("No encuentro la rama principal del proyecto (main o master) para arrancar la integración");
}

/** Los archivos que un frente dijo que entregaba: las rutas que nombra en «qué entrega» (`specs/turnos/api.md`). */
export function contractFiles(deliverables) {
  // Los enlaces no son archivos del proyecto
  const found = String(deliverables ?? "").replace(/https?:\/\/\S+/gi, " ").match(/[\w.@-]+(?:\/[\w.@-]+)+\.[a-z0-9]{1,8}\b/gi) ?? [];
  return [...new Set(found.filter((p) => !/^https?:/i.test(p) && !p.includes("..")))].slice(0, 20);
}

function saveLast(projectRoot, result) {
  try {
    const file = join(projectRoot, LAST_FILE);
    mkdirSync(join(projectRoot, ".opensoma", "programa"), { recursive: true });
    writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  } catch {
    /* es para mostrarlo después */
  }
  return result;
}

/** El resultado de la última integración hecha en esta PC, o null. */
export function lastIntegration(projectRoot) {
  try {
    return JSON.parse(readFileSync(join(projectRoot, LAST_FILE), "utf8"));
  } catch {
    return null;
  }
}

/**
 * Integra los frentes terminados, en el orden del programa.
 * @param {string} projectRoot
 * @param {{ by?: { account?: string|null, floor?: string|null } }} [opts]  quién lo pide (queda en la tarea del choque)
 * @returns {object}  `{ ok, at, base, merged, skipped, conflict, missingContracts, run, branch }`
 *   `ok: false` con `conflict` (`{ front, title, with, files, task }`): no quedó ninguna rama
 */
export function integrate(projectRoot, { by = {} } = {}) {
  const plan = integrationPlan(projectRoot);
  if (!plan.shared) throw new Error("Este proyecto no tiene un repositorio remoto: no hay frentes de otras PCs para integrar");
  if (plan.offline) throw new Error(`No se pudo llegar al repositorio remoto: para integrar hace falta conexión\n${plan.error ?? ""}`.trim());
  const ready = plan.fronts.filter((f) => f.source === "local" || f.source === "remote");
  if (!ready.length) throw new Error("Todavía no hay ningún frente terminado con su sesión para integrar");
  const remote = remoteOf(projectRoot);
  const base = baseOf(projectRoot, remote);
  const id = `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomBytes(2).toString("hex")}`;
  const branch = `${RUN_BRANCH_PREFIX}${id}`;
  const dir = join(mkdtempSync(join(tmpdir(), "opensoma-integra-")), "w");
  const at = new Date().toISOString();
  const skipped = plan.fronts.filter((f) => !ready.includes(f)).map((f) => ({ front: f.id, title: f.title, why: f.source, by: f.by }));
  const merged = [];
  const cleanup = (keepBranch) => {
    g(projectRoot, ["worktree", "remove", "--force", dir], { allowFail: true });
    rmSync(join(dir, ".."), { recursive: true, force: true, maxRetries: 5 });
    g(projectRoot, ["worktree", "prune"], { allowFail: true });
    if (!keepBranch) g(projectRoot, ["branch", "-D", branch], { allowFail: true });
  };
  try {
    g(projectRoot, ["worktree", "add", "-b", branch, dir, base.sha]);
    for (const f of ready) {
      let tip;
      if (f.source === "local") tip = g(projectRoot, ["rev-parse", "--verify", `refs/heads/${f.branch}`]).out;
      else {
        const got = g(projectRoot, ["fetch", "--no-tags", remote, `refs/heads/${f.branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
        if (!got.ok) {
          skipped.push({ front: f.id, title: f.title, why: "unpublished", by: f.by });
          continue;
        }
        tip = g(projectRoot, ["rev-parse", "--verify", "FETCH_HEAD"]).out;
      }
      // Ya está adentro (ej. otro frente partió de esta sesión): nada que juntar
      if (g(dir, ["merge-base", "--is-ancestor", tip, "HEAD"], { allowFail: true }).ok) {
        merged.push({ front: f.id, title: f.title, branch: f.branch, by: f.by, already: true });
        continue;
      }
      const m = g(dir, [...identityArgs(projectRoot), "merge", "--no-ff", "--no-edit", "-m", `Integración: ${f.id} ${f.title}`, tip], { allowFail: true });
      if (!m.ok) {
        const files = g(dir, ["diff", "--name-only", "--diff-filter=U"], { allowFail: true }).out.split(/\r?\n/).filter(Boolean);
        g(dir, ["merge", "--abort"], { allowFail: true });
        cleanup(false);
        // El choque vuelve al frente dueño, como una tarea para su PC
        const withFronts = merged.map((x) => x.front);
        let task = null;
        try {
          task = createSharedTask(projectRoot, {
            title: `Resolver el choque de ${f.id} al integrar`.slice(0, 200),
            description: `Al integrar los frentes, lo de **${f.id} ${f.title}** (rama \`${f.branch}\`) choca con lo ya integrado${withFronts.length ? ` (${withFronts.join(", ")})` : ""}.\n\nArchivos en conflicto:\n${(files.length ? files : ["(git no informó cuáles)"]).map((x) => `- \`${x}\``).join("\n")}\n\nLanzá una sesión desde esta tarea que parta de la sesión ${f.run}, traiga lo de los otros frentes y resuelva el choque. Después se vuelve a integrar.`,
            assignedTo: f.floor,
            by,
          }).id;
        } catch {
          /* sin conexión justo ahora: el choque igual queda informado */
        }
        return saveLast(projectRoot, { ok: false, at, base: base.ref, merged, skipped, conflict: { front: f.id, title: f.title, with: withFronts, files, task, detail: (m.err || m.out).split(/\r?\n/).slice(-3).join("\n") }, missingContracts: [], run: null, branch: null });
      }
      merged.push({ front: f.id, title: f.title, branch: f.branch, by: f.by, already: false });
    }
    if (!merged.length) {
      cleanup(false);
      throw new Error("Ninguna de las ramas de los frentes terminados se pudo bajar: pediles a esas PCs que publiquen su sesión");
    }
    // Contratos: lo que cada frente dijo que entregaba tiene que estar en lo integrado
    const missingContracts = [];
    for (const f of ready.filter((x) => merged.some((m) => m.front === x.id))) {
      for (const file of contractFiles(f.deliverables)) if (!g(dir, ["cat-file", "-e", `HEAD:${file}`], { allowFail: true }).ok) missingContracts.push({ front: f.id, file });
    }
    const head = g(dir, ["rev-parse", "HEAD"]).out;
    cleanup(true);
    // Queda como una sesión terminada más: se ve en Sesiones, otra puede partir de ella y se puede publicar
    const order = `Integración de ${merged.map((m) => m.front).join(", ")}`;
    const reason = `Integración de ${merged.length} frente(s) en ${branch}, desde ${base.ref}.${missingContracts.length ? ` Faltan ${missingContracts.length} archivo(s) que los frentes dijeron que entregaban.` : ""}`;
    const runDir = join(runsDir(projectRoot), id);
    mkdirSync(runDir, { recursive: true });
    const report = [
      "# Integración de los frentes",
      "",
      `**Rama:** \`${branch}\` (desde \`${base.ref}\`)`,
      "",
      "## Qué se juntó, en este orden",
      "",
      ...merged.map((m, i) => `${i + 1}. **${m.front} ${m.title}** — \`${m.branch}\`, de ${m.by}${m.already ? " (ya estaba incluido en otro frente)" : ""}`),
      "",
      ...(skipped.length ? ["## Qué quedó afuera", "", ...skipped.map((s) => `- **${s.front} ${s.title}** — ${{ pending: "todavía no terminó", none: "se terminó sin una sesión: no tiene rama", unpublished: `${s.by} no publicó su sesión` }[s.why] ?? s.why}`), ""] : []),
      ...(missingContracts.length ? ["## Archivos que faltan", "", "Los frentes dijeron que los entregaban y no están en lo integrado:", "", ...missingContracts.map((c) => `- \`${c.file}\` (${c.front})`), ""] : []),
      "## Cómo seguir",
      "",
      "Lanzá una sesión que parta de esta para verificar todo junto y preparar la entrega. Para que la vean las otras PCs, publicala.",
      "",
    ].join("\n");
    writeFileSync(
      join(runDir, "state.json"),
      `${JSON.stringify(
        {
          id, order, spec: null, projectRoot, mode: "project", versioning: "git", team: null, baseBranch: base.ref, branch, startSha: base.sha, status: "done", reason, costUsd: 0,
          runLevel: { index: 0 }, closeIndex: 0, approvedGates: [], gate: null, feedback: {}, tasks: {}, steps: [], stepSeq: 0, questions: 0, verify: null, report: null,
          continuesFrom: null, teamSnapshot: null,
          // La armó opensoma juntando ramas, no un equipo: no hay nada que retomar
          integration: { fronts: merged.map((m) => m.front), head, by: { account: by?.account ?? null, floor: by?.floor ?? null } },
          createdAt: at, updatedAt: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
    );
    writeFileSync(join(runDir, "ENTREGA.md"), report);
    writeFileSync(join(runDir, "events.jsonl"), `${JSON.stringify({ at, type: "run_status", status: "done", reason })}\n`);
    return saveLast(projectRoot, { ok: true, at, base: base.ref, merged, skipped, conflict: null, missingContracts, run: id, branch });
  } catch (err) {
    cleanup(false);
    throw err;
  }
}
