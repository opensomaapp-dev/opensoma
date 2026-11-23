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
 * - **Las fuentes de las especificaciones no chocan.** `specs/fuentes/` guarda de dónde salió cada especificación (el
 *   link, el mapeo): cada frente anota lo suyo en el mismo archivo y no es código. Si lo único que choca está ahí, se
 *   juntan las anotaciones de los dos (`joinSources`) y la integración sigue; con cualquier otro archivo, se frena.
 * - **Contratos.** Los archivos que cada frente dijo que entregaba (los que nombra en «qué entrega») tienen que estar
 *   en lo integrado: los que falten se informan. Y se mira su **contenido**: si un frente que depende de otro trabajó
 *   sin tener ese contrato, con una versión que no es la final, o lo cambió, también se informa (`contractIssues`).
 * - **Volver a integrar.** Un frente cuya rama ya está adentro de la de otro (el que resolvió un choque partió de él)
 *   no se junta aparte: entra con ese otro, así el choque ya resuelto no vuelve a aparecer. Y se puede partir de una
 *   sesión terminada (la integración anterior, o la que la verificó) en vez de la rama principal (`onto`).
 *
 * Lo integrado queda como una **sesión terminada** más (sin pasos: la armó opensoma, no agentes): se ve en Sesiones,
 * otra sesión puede partir de ella (verificar todo junto, entregar) y se puede publicar para las otras PCs.
 * Nada de esto publica ni abre un pull request: eso lo decide una persona.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RUN_BRANCH_PREFIX, loadRun, runsDir } from "./engine.mjs";
import { identityArgs } from "./git.mjs";
import { NETWORK_MS, gitRemote as g, remoteOf } from "./relay.mjs";
import { contractFiles, createSharedTask, markIntegrated, sharedBoard } from "../board/shared.mjs";

export { contractFiles };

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
      return { id: t.id, title: t.title, status: t.status, order: t.order ?? 0, run, branch, source, by: person(t.doneBy ?? t.claim), deliverables: t.deliverables ?? null, floor: t.doneBy?.floor ?? t.claim?.floor ?? null, dependsOn: t.dependsOn ?? [], closed: Boolean(t.closed), sprint: t.sprint ?? null };
    });
  return { shared: true, offline, error, fronts, sprint: { current: board.sprints?.current ?? 1, goal: board.sprints?.goal ?? null }, ready: fronts.filter((f) => f.source === "local" || f.source === "remote").length, pending: fronts.filter((f) => f.source === "pending").length, bases: integrationBases(projectRoot) };
}

/**
 * De qué sesiones terminadas de esta PC puede partir una integración, además de la rama principal: las integraciones
 * anteriores y las sesiones que siguieron a partir de una (la que verificó todo junto y arregló algo).
 * @returns {{ run: string, order: string, branch: string, at: string|null, integration: boolean }[]}  la más nueva primero
 */
export function integrationBases(projectRoot) {
  let ids = [];
  try {
    ids = readdirSync(runsDir(projectRoot));
  } catch {
    return [];
  }
  const out = [];
  for (const id of ids) {
    if (!RUN_ID.test(id)) continue;
    let s;
    try {
      s = JSON.parse(readFileSync(join(runsDir(projectRoot), id, "state.json"), "utf8"));
    } catch {
      continue;
    }
    if (s?.status !== "done" || s.imported || typeof s.branch !== "string") continue;
    const follows = typeof s.continuesFrom?.id === "string" ? s.continuesFrom.id : null;
    if (!s.integration && !follows) continue;
    out.push({ run: id, order: String(s.order ?? id).slice(0, 200), branch: s.branch, at: s.updatedAt ?? s.createdAt ?? null, integration: Boolean(s.integration), follows });
  }
  // Solo las que vienen de una integración (directa o por una cadena de sesiones)
  const byId = new Map(out.map((o) => [o.run, o]));
  const fromIntegration = (o, seen = new Set()) => o.integration || (o.follows && !seen.has(o.run) && byId.has(o.follows) && fromIntegration(byId.get(o.follows), seen.add(o.run)));
  return out
    .filter((o) => fromIntegration(o) && g(projectRoot, ["rev-parse", "--verify", "--quiet", `refs/heads/${o.branch}`], { allowFail: true }).ok)
    .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")))
    .slice(0, 20)
    .map(({ follows: _f, ...o }) => o);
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

/**
 * ¿Cada frente trabajó con el contrato que el otro terminó entregando? Para cada frente integrado y cada contrato de
 * los frentes de los que depende, compara el archivo en la rama de uno y de otro:
 *  - `empty`: el contrato está, pero vacío;
 *  - `unseen`: el que lo usa trabajó sin tenerlo (su rama no lo trae);
 *  - `changed`: el que lo usa lo cambió (partió del que lo entrega y lo tocó);
 *  - `stale`: el que lo usa tuvo una versión que no es la final.
 * @param {string} dir  dónde correr git
 * @param {{ id: string, dependsOn: string[], deliverables: string|null }[]} fronts  los integrados
 * @param {Map<string, string>} tips  la punta de la rama de cada uno
 * @returns {{ front: string, from: string, file: string, kind: string }[]}
 */
function contractIssues(dir, fronts, tips) {
  const blob = (rev, file) => {
    const r = g(dir, ["rev-parse", "--verify", "--quiet", `${rev}:${file}`], { allowFail: true });
    return r.ok ? r.out : null;
  };
  const byId = new Map(fronts.map((f) => [f.id, f]));
  const out = [];
  for (const maker of fronts) {
    for (const file of contractFiles(maker.deliverables)) {
      const final = blob(tips.get(maker.id), file);
      if (!final) continue; // que falte ya se informa aparte
      if (g(dir, ["cat-file", "-s", final], { allowFail: true }).out === "0") out.push({ front: maker.id, from: maker.id, file, kind: "empty" });
      for (const user of fronts) {
        if (user.id === maker.id || !(user.dependsOn ?? []).includes(maker.id) || !byId.has(user.id)) continue;
        const seen = blob(tips.get(user.id), file);
        if (seen === final) continue;
        const startedFromMaker = g(dir, ["merge-base", "--is-ancestor", tips.get(maker.id), tips.get(user.id)], { allowFail: true }).ok;
        out.push({ front: user.id, from: maker.id, file, kind: !seen ? "unseen" : startedFromMaker ? "changed" : "stale" });
      }
    }
  }
  return out;
}

/** Las fuentes crudas de las especificaciones: anotaciones de cada frente (de dónde salió lo que especificó), no código. */
const SOURCE_NOTES = /^specs\/fuentes\//;

/**
 * Un merge que quedó en choque **solo** por las fuentes de las especificaciones: en cada archivo quedan las anotaciones
 * de los dos lados (lo que es igual, una sola vez) y el merge se cierra. Cada frente escribe ahí de dónde salió lo suyo
 * (`specs/fuentes/origen.md`), así que integrar dos frentes chocaba siempre en ese archivo, y se frenaba todo por algo
 * que nadie tiene que decidir.
 * @returns {boolean}  `false` si no se pudo (queda el choque como estaba, para frenarlo como cualquier otro)
 */
function joinSources(projectRoot, dir, files, message) {
  const tmp = mkdtempSync(join(tmpdir(), "opensoma-fuentes-"));
  try {
    for (const file of files) {
      // (lo que hay de cada lado: 1 de dónde partieron, 2 lo ya integrado, 3 lo del frente; si un lado no lo tiene, vacío)
      const side = (n) => {
        const r = g(dir, ["cat-file", "blob", `:${n}:${file}`], { allowFail: true });
        const path = join(tmp, `lado-${n}`);
        writeFileSync(path, r.ok && r.out ? `${r.out}\n` : "");
        return path;
      };
      const [base, ours, theirs] = [side(1), side(2), side(3)];
      const joined = g(dir, ["merge-file", "-p", "--union", ours, base, theirs], { allowFail: true });
      if (!joined.ok) return false;
      writeFileSync(join(dir, file), `${joined.out}\n`);
      g(dir, ["add", "--", file]);
    }
    return g(dir, [...identityArgs(projectRoot), "commit", "--no-edit", "-m", message], { allowFail: true }).ok;
  } catch {
    return false;
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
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
 * @param {{ by?: { account?: string|null, floor?: string|null }, onto?: string|null }} [opts]  `by`: quién lo pide
 *   (queda en la tarea del choque) · `onto`: la sesión terminada de la que partir (una de `integrationBases`); sin
 *   ella, parte de la rama principal
 * @returns {object}  `{ ok, at, base, onto, merged, skipped, conflict, missingContracts, contractIssues, run, branch }`
 *   `ok: false` con `conflict` (`{ front, title, with, files, task }`): no quedó ninguna rama
 */
export function integrate(projectRoot, { by = {}, onto = null } = {}) {
  const plan = integrationPlan(projectRoot);
  if (!plan.shared) throw new Error("Este proyecto no tiene un repositorio remoto: no hay frentes de otras PCs para integrar");
  if (plan.offline) throw new Error(`No se pudo llegar al repositorio remoto: para integrar hace falta conexión\n${plan.error ?? ""}`.trim());
  const ready = plan.fronts.filter((f) => f.source === "local" || f.source === "remote");
  if (!ready.length) throw new Error("Todavía no hay ningún frente terminado con su sesión para integrar");
  const remote = remoteOf(projectRoot);
  let base = baseOf(projectRoot, remote);
  let from = null;
  if (onto) {
    from = integrationBases(projectRoot).find((b) => b.run === onto);
    if (!from) throw new Error(`La sesión ${onto} ya no sirve para partir de ella: tiene que ser una integración terminada de esta PC (o una sesión que siguió a partir de una)`);
    base = { ref: from.branch, sha: g(projectRoot, ["rev-parse", "--verify", `refs/heads/${from.branch}`]).out };
  }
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
    // La punta de la rama de cada frente (las de otras PCs se bajan)
    const tips = new Map();
    for (const f of ready) {
      if (f.source === "local") tips.set(f.id, g(projectRoot, ["rev-parse", "--verify", `refs/heads/${f.branch}`]).out);
      else {
        const got = g(projectRoot, ["fetch", "--no-tags", remote, `refs/heads/${f.branch}`], { allowFail: true, timeoutMs: NETWORK_MS });
        if (got.ok) tips.set(f.id, g(projectRoot, ["rev-parse", "--verify", "FETCH_HEAD"]).out);
        else skipped.push({ front: f.id, title: f.title, why: "unpublished", by: f.by });
      }
    }
    const within = (a, b) => a !== b && g(projectRoot, ["merge-base", "--is-ancestor", a, b], { allowFail: true }).ok;
    for (const f of ready) {
      const tip = tips.get(f.id);
      if (!tip) continue;
      // Ya está adentro (ej. otro frente partió de esta sesión): nada que juntar
      if (g(dir, ["merge-base", "--is-ancestor", tip, "HEAD"], { allowFail: true }).ok) {
        merged.push({ front: f.id, title: f.title, branch: f.branch, by: f.by, already: true });
        continue;
      }
      // Su rama está adentro de la de otro frente que también se integra (el que resolvió un choque partió de él):
      // entra con ese otro. Juntarla acá, sola, volvería a chocar con lo que ese otro ya resolvió.
      const carrier = ready.find((o) => o.id !== f.id && tips.get(o.id) && within(tip, tips.get(o.id)));
      if (carrier) {
        merged.push({ front: f.id, title: f.title, branch: f.branch, by: f.by, already: true, via: carrier.id });
        continue;
      }
      const message = `Integración: ${f.id} ${f.title}`;
      const m = g(dir, [...identityArgs(projectRoot), "merge", "--no-ff", "--no-edit", "-m", message, tip], { allowFail: true });
      const files = m.ok ? [] : g(dir, ["diff", "--name-only", "--diff-filter=U"], { allowFail: true }).out.split(/\r?\n/).filter(Boolean);
      // Solo chocaron las fuentes de las especificaciones: se juntan las anotaciones de los dos y sigue
      if (!m.ok && files.length && files.every((x) => SOURCE_NOTES.test(x)) && joinSources(projectRoot, dir, files, message)) {
        merged.push({ front: f.id, title: f.title, branch: f.branch, by: f.by, already: false, joined: files });
        continue;
      }
      if (!m.ok) {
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
        return saveLast(projectRoot, { ok: false, at, base: base.ref, onto: from?.run ?? null, merged, skipped, conflict: { front: f.id, title: f.title, with: withFronts, files, task, detail: (m.err || m.out).split(/\r?\n/).slice(-3).join("\n") }, missingContracts: [], contractIssues: [], run: null, branch: null });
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
    // …y cada frente tiene que haber trabajado con el contrato que el otro terminó entregando
    const issues = contractIssues(dir, ready.filter((x) => merged.some((m) => m.front === x.id)), tips);
    const ISSUE = { empty: "está vacío", unseen: "trabajó sin tenerlo", changed: "lo cambió", stale: "tuvo una versión que no es la final" };
    const head = g(dir, ["rev-parse", "HEAD"]).out;
    cleanup(true);
    // Queda como una sesión terminada más: se ve en Sesiones, otra puede partir de ella y se puede publicar
    const order = `Integración de ${merged.map((m) => m.front).join(", ")}`;
    const reason = `Integración de ${merged.length} frente(s) en ${branch}, desde ${base.ref}.${missingContracts.length ? ` Faltan ${missingContracts.length} archivo(s) que los frentes dijeron que entregaban.` : ""}${issues.length ? ` Hay ${issues.length} contrato(s) para revisar.` : ""}`;
    const runDir = join(runsDir(projectRoot), id);
    mkdirSync(runDir, { recursive: true });
    const report = [
      "# Integración de los frentes",
      "",
      `**Rama:** \`${branch}\` (desde \`${base.ref}\`)`,
      "",
      "## Qué se juntó, en este orden",
      "",
      ...merged.map((m, i) => `${i + 1}. **${m.front} ${m.title}** — \`${m.branch}\`, de ${m.by}${m.via ? ` (entró con ${m.via}, que partió de él)` : m.already ? " (ya estaba incluido)" : ""}${m.joined?.length ? ` (se juntaron las fuentes de las especificaciones: ${m.joined.map((x) => `\`${x}\``).join(", ")})` : ""}`),
      "",
      ...(skipped.length ? ["## Qué quedó afuera", "", ...skipped.map((s) => `- **${s.front} ${s.title}** — ${{ pending: "todavía no terminó", none: "se terminó sin una sesión: no tiene rama", unpublished: `${s.by} no publicó su sesión` }[s.why] ?? s.why}`), ""] : []),
      ...(missingContracts.length ? ["## Archivos que faltan", "", "Los frentes dijeron que los entregaban y no están en lo integrado:", "", ...missingContracts.map((c) => `- \`${c.file}\` (${c.front})`), ""] : []),
      ...(issues.length ? ["## Contratos para revisar", "", ...issues.map((c) => (c.kind === "empty" ? `- \`${c.file}\` (${c.front}) ${ISSUE.empty}` : `- \`${c.file}\`, que entrega ${c.from}: ${c.front} ${ISSUE[c.kind] ?? c.kind}`)), ""] : []),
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
          continuesFrom: from ? { id: from.run, order: from.order, team: null, status: "done", branch: from.branch, report: null } : null, teamSnapshot: null,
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
    // Lo que se juntó sin chocar ya no es un choque que avisar entre esos frentes
    try {
      markIntegrated(projectRoot, merged.map((m) => m.front), { by });
    } catch {
      /* informativo: la integración ya quedó hecha */
    }
    return saveLast(projectRoot, { ok: true, at, base: base.ref, onto: from?.run ?? null, merged, skipped, conflict: null, missingContracts, contractIssues: issues, run: id, branch });
  } catch (err) {
    cleanup(false);
    throw err;
  }
}
