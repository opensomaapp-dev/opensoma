import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Atender la revisión de pull requests: una orden como "Resolver los comentarios de revisión del PR #2" trae lo que
 * quedó pendiente en GitHub (la última revisión que pidió cambios y los hilos sin resolver) para que el equipo lo
 * trabaje. Pasó en wa-banking-channel: los PRs de H0–H3 quedaron con "CAMBIOS REQUERIDOS" y nadie volvió a ponerse
 * a trabajar, y los de H8/H9 se corrigieron pero sus hilos siguieron abiertos.
 */

/**
 * Números de PR que nombra la orden: "PR #2", "PRs #2, #3 y #4", "pull request 9", ".../pull/14".
 * @param {string} order
 * @returns {number[]}
 */
export function referencedPullRequests(order) {
  const text = String(order ?? "");
  const found = new Set();
  for (const m of text.matchAll(/\/pull\/(\d+)/gi)) found.add(Number(m[1]));
  // "PR #2, #3 y #4": después de "PR"/"pull request", también los #N que siguen en la misma enumeración
  for (const m of text.matchAll(/\b(?:PRs?|pull requests?)\b((?:[\s,:]*(?:y|e|and)?\s*#?\d+\b)+)/gi)) {
    for (const n of m[1].matchAll(/\d+/g)) found.add(Number(n[0]));
  }
  return [...found].filter((n) => n > 0).sort((a, b) => a - b);
}

const QUERY = `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
number title url state
reviews(last:5){nodes{state body submittedAt}}
reviewThreads(first:100){nodes{id isResolved isOutdated path line originalLine comments(first:1){nodes{body url}}}}}}}`;

function gh(cwd, args) {
  const r = spawnSync("gh", args, { cwd, encoding: "utf8", windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { ok: false, out: "", err: r.error.message };
  return { ok: r.status === 0, out: r.stdout ?? "", err: (r.stderr ?? "").trim() };
}

// La revisión pidió cambios: el estado de GitHub o el veredicto escrito (los revisores de los equipos comentan con
// "Veredicto: CAMBIOS REQUERIDOS" en vez de usar "Request changes")
const CHANGES = /CAMBIOS REQUERIDOS|CHANGES[ _]REQUESTED|REQUEST(ED)? CHANGES/i;

/**
 * Lo pendiente de cada PR, leído con `gh` (tiene que tener sesión: `gh auth login`).
 * @param {string} projectRoot
 * @param {number[]} numbers
 * @returns {{ prs: Array<{ number: number, title: string, url: string, state: string, changes: string|null,
 *   threads: Array<{ id: string, path: string, line: number|null, body: string, url: string|null, outdated: boolean }> }>,
 *   errors: string[] }}
 */
export function pullRequestReview(projectRoot, numbers) {
  const errors = [];
  const repo = gh(projectRoot, ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"]);
  const [owner, name] = repo.out.trim().split("/");
  if (!repo.ok || !owner || !name) return { prs: [], errors: [`no se pudo leer el repositorio con gh: ${repo.err || "sin remoto de GitHub"}`] };
  const prs = [];
  for (const n of numbers) {
    const r = gh(projectRoot, ["api", "graphql", "-f", `query=${QUERY}`, "-F", `owner=${owner}`, "-F", `name=${name}`, "-F", `n=${n}`]);
    let pr = null;
    try {
      pr = JSON.parse(r.out)?.data?.repository?.pullRequest ?? null;
    } catch {
      /* sin JSON: va el error de gh */
    }
    if (!pr) {
      errors.push(`PR #${n}: ${r.err || "no existe"}`);
      continue;
    }
    const last = pr.reviews?.nodes?.at(-1) ?? null;
    const changes = last && (last.state === "CHANGES_REQUESTED" || CHANGES.test(last.body ?? "")) ? String(last.body ?? "").trim() : null;
    const threads = (pr.reviewThreads?.nodes ?? [])
      .filter((t) => !t.isResolved)
      .map((t) => ({
        id: t.id,
        path: t.path,
        line: t.line ?? t.originalLine ?? null,
        body: String(t.comments?.nodes?.[0]?.body ?? "").trim(),
        url: t.comments?.nodes?.[0]?.url ?? null,
        outdated: Boolean(t.isOutdated),
      }));
    prs.push({ number: pr.number, title: pr.title, url: pr.url, state: pr.state, changes, threads });
  }
  return { prs, errors };
}

/** Lo pendiente en Markdown (para los agentes y para la persona). */
export function prReviewText(review) {
  const lines = ["# Revisiones de pull requests a resolver", ""];
  for (const pr of review.prs) {
    lines.push(`## PR #${pr.number} — ${pr.title}`, "", pr.url, "");
    if (pr.changes) lines.push("### Última revisión: pidió cambios", "", pr.changes.slice(0, 6000), "");
    if (pr.threads.length) {
      lines.push("### Hilos sin resolver", "");
      pr.threads.forEach((t, i) => {
        const where = `${t.path}${t.line ? `:${t.line}` : ""}`;
        lines.push(`${i + 1}. \`${where}\`${t.outdated ? " (el código cambió desde el comentario)" : ""} — hilo \`${t.id}\`${t.url ? ` (${t.url})` : ""}`, "");
        lines.push(...t.body.slice(0, 2000).split("\n").map((l) => `   > ${l}`), "");
      });
    }
    if (!pr.changes && !pr.threads.length) lines.push("Sin cambios pedidos ni hilos abiertos.", "");
  }
  return lines.join("\n");
}

/** Donde queda lo pendiente de una sesión (relativo al proyecto, para nombrarlo en los pasos). */
export const prReviewFile = (runId) => `.opensoma/runs/${runId}/revision-prs.md`;

/**
 * Lo pendiente de los PRs que nombra la orden, guardado en la carpeta de la sesión. null si la orden no nombra PRs.
 * @returns {{ prs: object[], errors: string[], file: string, pending: number } | null}
 */
export function loadPrReview(projectRoot, runId, order, read = pullRequestReview) {
  const numbers = referencedPullRequests(order);
  if (!numbers.length) return null;
  const review = read(projectRoot, numbers);
  const file = prReviewFile(runId);
  mkdirSync(dirname(join(projectRoot, file)), { recursive: true });
  writeFileSync(join(projectRoot, file), prReviewText(review));
  const pending = review.prs.reduce((a, pr) => a + pr.threads.length + (pr.changes ? 1 : 0), 0);
  return { prs: review.prs.map((pr) => ({ number: pr.number, url: pr.url, threads: pr.threads.length, changes: Boolean(pr.changes) })), errors: review.errors, file, pending };
}
