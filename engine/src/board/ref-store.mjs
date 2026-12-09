/**
 * Un archivo guardado en **una referencia de un repositorio remoto de git**, con la regla que evita que dos PCs se
 * pisen: se baja lo último, se aplica la operación y se sube **sin forzar**. Si en el medio otra PC subió algo, git
 * rechaza la subida y la operación se vuelve a aplicar sobre lo nuevo.
 *
 * Es la parte de abajo de `board/shared-ref.mjs` (que decide en qué repositorio va cada proyecto) y de
 * `repos/opensoma-repos.mjs` (la lista de proyectos de un repositorio de opensoma). No sabe de proyectos: recibe la
 * carpeta donde corre `git`, el remoto y la referencia.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte.
 */
import { gitRemote as g, NETWORK_MS as DEFAULT_NETWORK_MS } from "../run/relay.mjs";
import { identityArgs } from "../run/git.mjs";

/** No se llegó al repositorio remoto (sin conexión, o no deja entrar): lo que se quiso cambiar se puede guardar para después. */
export class OfflineError extends Error {}

/**
 * Lo que se guardaba acá **se mudó** a un repositorio de opensoma y esta PC todavía no lo conectó. Es un
 * `OfflineError`: lo que se quiso cambiar queda en la cola de la PC y se sube al lugar nuevo cuando se conecte, y la
 * sesión sigue. `to`: adónde se fue (servidor y ruta, nombre del proyecto, quién lo conectó).
 */
export class MovedError extends OfflineError {
  constructor(to) {
    const where = to?.where ? ` «${to.where}»` : "";
    const by = to?.by ? ` (lo conectó ${to.by})` : "";
    super(`Lo que este proyecto comparte ahora está en el repositorio de opensoma${where}${by}. Conectá ese repositorio en esta PC desde el inicio de opensoma y elegilo en la Configuración del proyecto. Lo que hagas mientras tanto queda guardado en esta PC y se sube cuando lo conectes.`);
    this.to = to ?? null;
  }
}

const REJECTED = /non-fast-forward|fetch first|rejected|stale info|already exists|cannot lock ref|failed to update ref/i;
const TRIES = 6;
// git no tiene usuario o clave para subir (https sin credenciales guardadas, o ssh sin una clave aceptada)
export const NO_CREDENTIALS = /could not read (Username|Password)|terminal prompts disabled|Authentication failed|Permission denied \(publickey|Permission to \S+ denied|The requested URL returned error: 40[13]|Invalid username or (password|token)/i;

/** El servidor de una dirección de git (https://github.com/…, git@github.com:…), sin usuario ni clave. */
export function hostOf(url) {
  const m = /^[a-z+]+:\/\/(?:[^@/]*@)?([^/:]+)/i.exec(url) ?? /^(?:[^@]+@)?([^:/]+):/.exec(url);
  return m ? m[1] : url;
}

/**
 * @param {{ cwd: string, remote: string, ref: string, localCopy: string, file: string, what: string, timeoutMs?: number, identityDir?: string, guard?: () => void, moved?: { ref: string, localCopy: string, file: string, parse: (raw: string) => object|null } }} where
 *   `cwd`: la carpeta (un repositorio de git) donde se arman los commits · `remote`: el nombre del remoto ·
 *   `ref`: la referencia en el remoto · `localCopy`: dónde queda la última copia que se bajó (para leer sin conexión) ·
 *   `file`: el archivo que guarda · `what`: cómo se llama en los mensajes · `identityDir`: de qué carpeta sale el
 *   nombre de quien firma (la del proyecto) · `guard`: algo que se comprueba antes de subir; si tira, no se sube ·
 *   `moved`: la referencia del mismo remoto que avisa que esto se mudó; si está, no se lee ni se sube acá (`MovedError`)
 */
export function refStore(where) {
  const { cwd, remote, ref, localCopy, file, what, guard, moved } = where;
  const NETWORK_MS = where.timeoutMs ?? DEFAULT_NETWORK_MS;
  const identityDir = where.identityDir ?? cwd;

  /** La dirección del remoto (para decir a qué servidor no se pudo entrar). */
  function remoteUrl() {
    const r = g(cwd, ["remote", "get-url", remote], { allowFail: true });
    return r.ok ? r.out : remote;
  }

  /** El commit de la última copia que se bajó, o null. */
  function copyTip() {
    const r = g(cwd, ["rev-parse", "--verify", "--quiet", localCopy], { allowFail: true });
    return r.ok ? r.out : null;
  }

  /**
   * Baja lo último del remoto. `tip`: su commit (null si todavía nadie escribió nada).
   * Si lo que hay en el remoto es lo que ya se tenía, no baja nada: preguntar cuesta un solo viaje a la red.
   * @returns {{ remote: string, tip: string|null }}
   */
  function fetch() {
    // El aviso de mudanza se pregunta en el mismo viaje a la red
    const listed = g(cwd, ["ls-remote", remote, ref, ...(moved ? [moved.ref] : [])], { allowFail: true, timeoutMs: NETWORK_MS });
    // Sin cuenta que valga (la sesión venció o la revocaron, o cambiaron la clave): se dice así, en un renglón, y
    // lo que se quiso hacer queda en la cola como sin conexión: se sube cuando la persona vuelva a entrar
    if (!listed.ok && NO_CREDENTIALS.test(listed.err)) throw new OfflineError(`No se pudo entrar a ${hostOf(remoteUrl())}: la cuenta de esta PC no vale ahí o la sesión venció. Iniciá sesión de nuevo desde el inicio de opensoma (Repositorio); lo que hagas mientras tanto queda guardado en esta PC.\n${listed.err}`);
    if (!listed.ok) throw new OfflineError(`No se pudo llegar al repositorio remoto:\n${listed.err || listed.out}`);
    const tips = new Map(listed.out.split(/\r?\n/).filter(Boolean).map((l) => l.split(/\s+/).reverse()));
    if (moved && tips.has(moved.ref)) {
      // Se baja para poder decir adónde se fue (y para que la Configuración lo muestre sin ir a la red)
      const got = g(cwd, ["fetch", "--no-tags", remote, `+${moved.ref}:${moved.localCopy}`], { allowFail: true, timeoutMs: NETWORK_MS });
      const raw = got.ok ? g(cwd, ["show", `${moved.localCopy}:${moved.file}`], { allowFail: true }) : null;
      throw new MovedError(raw?.ok ? moved.parse(raw.out) : null);
    }
    const tip = tips.get(ref) ?? null;
    if (!tip) return { remote, tip: null };
    if (copyTip() === tip) return { remote, tip };
    const got = g(cwd, ["fetch", "--no-tags", remote, `+${ref}:${localCopy}`], { allowFail: true, timeoutMs: NETWORK_MS });
    if (!got.ok) throw new OfflineError(`No se pudo bajar ${what}:\n${got.err || got.out}`);
    return { remote, tip: g(cwd, ["rev-parse", "--verify", localCopy]).out };
  }

  /** El contenido del archivo en un commit (o en la última copia), o null. */
  function show(rev = localCopy) {
    const raw = g(cwd, ["show", `${rev}:${file}`], { allowFail: true });
    return raw.ok ? raw.out : null;
  }

  /**
   * Aplica una operación sobre lo último del remoto y la sube. Si otra PC subió algo en el medio, la vuelve a aplicar
   * sobre lo nuevo.
   * @param {string} message  el mensaje del commit (qué se hizo)
   * @param {(raw: string|null) => { text: string, result: any }} op  recibe el archivo como está en el remoto y
   *   devuelve cómo queda y lo que la operación informa; si tira, no se sube nada
   * @param {{ beforePush?: (attempt: number) => void }} [hooks]  para las pruebas: algo que pasa justo antes de subir
   */
  function apply(message, op, { beforePush } = {}) {
    let last = "";
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const { tip } = fetch();
      const { text, result } = op(tip ? show(tip) : null);
      guard?.();
      const blob = g(cwd, ["hash-object", "-w", "--stdin"], { input: text }).out;
      const tree = g(cwd, ["mktree"], { input: `100644 blob ${blob}\t${file}\n` }).out;
      const commit = g(cwd, [...identityArgs(identityDir), "commit-tree", tree, ...(tip ? ["-p", tip] : []), "-m", message]).out;
      beforePush?.(attempt);
      // Sin forzar: si lo que hay en el remoto ya no es `tip`, git lo rechaza y se vuelve a empezar
      const pushed = g(cwd, ["push", remote, `${commit}:${ref}`], { allowFail: true, timeoutMs: NETWORK_MS });
      if (pushed.ok) {
        g(cwd, ["update-ref", localCopy, commit]);
        return result;
      }
      last = pushed.err || pushed.out;
      // Lee pero no puede subir porque git no tiene la cuenta guardada (pasa en Linux y macOS, que no traen un
      // administrador de credenciales como Git para Windows): reintentar no sirve, y se dice qué falta, no solo el
      // error de git
      if (NO_CREDENTIALS.test(last)) throw new Error(`No se pudo guardar en ${what}: esta PC puede leer el repositorio remoto (${hostOf(remoteUrl())}) pero git no tiene guardada una cuenta con permiso para subir. Iniciá sesión en git en esta PC con la cuenta del repositorio y probá de nuevo.\n${last}`);
      if (!REJECTED.test(last)) {
        // ¿El remoto no deja, o se cortó justo ahora? Si ya no se llega, es lo segundo
        if (!g(cwd, ["ls-remote", remote, ref], { allowFail: true, timeoutMs: NETWORK_MS }).ok) throw new OfflineError(`No se pudo llegar al repositorio remoto:\n${last}`);
        throw new Error(`No se pudo guardar en ${what}:\n${last}`);
      }
    }
    throw new Error(`${what[0].toUpperCase()}${what.slice(1)} está cambiando mucho ahora mismo: probá de nuevo en un momento\n${last}`);
  }

  /**
   * La historia de cambios (quién subió qué y cuándo), de la última copia que se bajó: la más nueva primero.
   * @returns {{ at: string, name: string, email: string, text: string }[]}
   */
  function history({ max = 500 } = {}) {
    if (!copyTip()) return [];
    const r = g(cwd, ["log", `--max-count=${max}`, "--format=%aI%x1f%an%x1f%ae%x1f%s", localCopy], { allowFail: true });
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
