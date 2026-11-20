/**
 * Un archivo **compartido entre las PCs** por el repositorio remoto del proyecto, en una referencia propia de git
 * (`refs/opensoma/…`): no es una rama ni aparece en la historia. Lo usan el tablero del proyecto (`board/shared.mjs`)
 * y la memoria compartida (`memory/shared.mjs`).
 *
 * **Sin servidor que arbitre.** Cada cambio se hace así: se baja lo último, se aplica la operación y se sube sin
 * forzar. Si en el medio otra PC subió algo, git rechaza la subida (no es la continuación de lo que hay): se baja de
 * nuevo y se **vuelve a aplicar la operación** sobre lo nuevo. No hay que mezclar versiones a mano.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { gitRemote as g, NETWORK_MS as DEFAULT_NETWORK_MS, remoteOf } from "../run/relay.mjs";
import { identityArgs } from "../run/git.mjs";

/** No se llegó al repositorio remoto (sin conexión, o no deja entrar): lo que se quiso cambiar se puede guardar para después. */
export class OfflineError extends Error {}

const REJECTED = /non-fast-forward|fetch first|rejected|stale info|already exists|cannot lock ref|failed to update ref/i;
const TRIES = 6;
// git no tiene usuario o clave para subir (https sin credenciales guardadas, o ssh sin una clave aceptada)
const NO_CREDENTIALS = /could not read (Username|Password)|terminal prompts disabled|Authentication failed|Permission denied \(publickey|Permission to \S+ denied|The requested URL returned error: 40[13]|Invalid username or (password|token)/i;

/** La dirección del remoto (para decir a qué servidor no se pudo entrar). */
function remoteUrl(projectRoot, remote) {
  const r = g(projectRoot, ["remote", "get-url", remote], { allowFail: true });
  return r.ok ? r.out : remote;
}
/** El servidor de una dirección de git (https://github.com/…, git@github.com:…), sin usuario ni clave. */
export function hostOf(url) {
  const m = /^[a-z+]+:\/\/(?:[^@/]*@)?([^/:]+)/i.exec(url) ?? /^(?:[^@]+@)?([^:/]+):/.exec(url);
  return m ? m[1] : url;
}

/**
 * @param {{ ref: string, localCopy: string, file: string, what: string, timeoutMs?: number }} where  `ref`: la
 *   referencia en el remoto · `localCopy`: dónde queda la última copia que se bajó (para leer sin conexión) · `file`: el
 *   archivo que guarda · `what`: cómo se llama en los mensajes («el tablero del proyecto») · `timeoutMs`: cuánto se
 *   espera a la red (lo que no puede demorar una sesión espera menos)
 */
export function sharedRef(where) {
  const { ref, localCopy, file, what } = where;
  const NETWORK_MS = where.timeoutMs ?? DEFAULT_NETWORK_MS;

  /** El commit de la última copia que se bajó, o null. */
  function copyTip(projectRoot) {
    const r = g(projectRoot, ["rev-parse", "--verify", "--quiet", localCopy], { allowFail: true });
    return r.ok ? r.out : null;
  }

  /**
   * Baja lo último del remoto. `tip`: su commit (null si todavía nadie escribió nada).
   * Si lo que hay en el remoto es lo que ya se tenía, no baja nada: preguntar cuesta un solo viaje a la red.
   * @returns {{ remote: string, tip: string|null }}
   */
  function fetch(projectRoot) {
    const remote = remoteOf(projectRoot);
    const listed = g(projectRoot, ["ls-remote", remote, ref], { allowFail: true, timeoutMs: NETWORK_MS });
    if (!listed.ok) throw new OfflineError(`No se pudo llegar al repositorio remoto:\n${listed.err || listed.out}`);
    const tip = listed.out.split(/\s+/)[0] || null;
    if (!tip) return { remote, tip: null };
    if (copyTip(projectRoot) === tip) return { remote, tip };
    const got = g(projectRoot, ["fetch", "--no-tags", remote, `+${ref}:${localCopy}`], { allowFail: true, timeoutMs: NETWORK_MS });
    if (!got.ok) throw new OfflineError(`No se pudo bajar ${what}:\n${got.err || got.out}`);
    return { remote, tip: g(projectRoot, ["rev-parse", "--verify", localCopy]).out };
  }

  /** El contenido del archivo en un commit (o en la última copia), o null. */
  function show(projectRoot, rev = localCopy) {
    const raw = g(projectRoot, ["show", `${rev}:${file}`], { allowFail: true });
    return raw.ok ? raw.out : null;
  }

  /**
   * Aplica una operación sobre lo último del remoto y la sube. Si otra PC subió algo en el medio, la vuelve a aplicar
   * sobre lo nuevo.
   * @param {string} projectRoot
   * @param {string} message  el mensaje del commit (qué se hizo)
   * @param {(raw: string|null) => { text: string, result: any }} op  recibe el archivo como está en el remoto y
   *   devuelve cómo queda y lo que la operación informa; si tira, no se sube nada
   * @param {{ beforePush?: (attempt: number) => void }} [hooks]  para las pruebas: algo que pasa justo antes de subir
   */
  function apply(projectRoot, message, op, { beforePush } = {}) {
    let last = "";
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const { remote, tip } = fetch(projectRoot);
      const { text, result } = op(tip ? show(projectRoot, tip) : null);
      const blob = g(projectRoot, ["hash-object", "-w", "--stdin"], { input: text }).out;
      const tree = g(projectRoot, ["mktree"], { input: `100644 blob ${blob}\t${file}\n` }).out;
      const commit = g(projectRoot, [...identityArgs(projectRoot), "commit-tree", tree, ...(tip ? ["-p", tip] : []), "-m", message]).out;
      beforePush?.(attempt);
      // Sin forzar: si lo que hay en el remoto ya no es `tip`, git lo rechaza y se vuelve a empezar
      const pushed = g(projectRoot, ["push", remote, `${commit}:${ref}`], { allowFail: true, timeoutMs: NETWORK_MS });
      if (pushed.ok) {
        g(projectRoot, ["update-ref", localCopy, commit]);
        return result;
      }
      last = pushed.err || pushed.out;
      // Lee pero no puede subir porque git no tiene la cuenta guardada (pasa en Linux y macOS, que no traen un
      // administrador de credenciales como Git para Windows): reintentar no sirve, y se dice qué falta, no solo el
      // error de git
      if (NO_CREDENTIALS.test(last)) throw new Error(`No se pudo guardar en ${what}: esta PC puede leer el repositorio remoto (${hostOf(remoteUrl(projectRoot, remote))}) pero git no tiene guardada una cuenta con permiso para subir. Iniciá sesión en git en esta PC con la cuenta del repositorio y probá de nuevo.\n${last}`);
      if (!REJECTED.test(last)) {
        // ¿El remoto no deja, o se cortó justo ahora? Si ya no se llega, es lo segundo
        if (!g(projectRoot, ["ls-remote", remote, ref], { allowFail: true, timeoutMs: NETWORK_MS }).ok) throw new OfflineError(`No se pudo llegar al repositorio remoto:\n${last}`);
        throw new Error(`No se pudo guardar en ${what}:\n${last}`);
      }
    }
    throw new Error(`${what[0].toUpperCase()}${what.slice(1)} está cambiando mucho ahora mismo: probá de nuevo en un momento\n${last}`);
  }

  /**
   * La historia de cambios (quién subió qué y cuándo), de la última copia que se bajó: la más nueva primero.
   * @returns {{ at: string, name: string, email: string, text: string }[]}
   */
  function history(projectRoot, { max = 500 } = {}) {
    if (!copyTip(projectRoot)) return [];
    const r = g(projectRoot, ["log", `--max-count=${max}`, "--format=%aI%x1f%an%x1f%ae%x1f%s", localCopy], { allowFail: true });
    if (!r.ok) return [];
    return r.out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => {
        const [at, name, email, text] = l.split("\x1f");
        return { at, name, email, text };
      });
  }

  return { fetch, show, apply, copyTip, history };
}
