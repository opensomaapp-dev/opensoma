/**
 * Un archivo **compartido entre las PCs** de un proyecto, guardado en git. Lo usan el tablero del proyecto
 * (`board/shared.mjs`) y la memoria compartida (`memory/shared.mjs`).
 *
 * **Dónde va** depende del proyecto:
 *
 * - Si está conectado a un **repositorio de opensoma** (`repos/link.mjs`), va ahí, en una rama propia del proyecto
 *   (`opensoma/<proyecto>/<qué>`). En el repositorio del trabajo no queda nada de opensoma, y el trabajo puede no
 *   estar en git. **Se conecta solo**: si la PC tiene un repositorio de opensoma, el proyecto lo usa la primera vez
 *   que va a la red (`autoLink`), sin que la persona configure nada.
 * - Si no, va como siempre: en el repositorio remoto del proyecto, en una referencia propia (`refs/opensoma/…`) que
 *   no es una rama ni aparece en la historia. Salvo que otra PC ya lo haya llevado a un repositorio de opensoma (dejó
 *   el aviso `refs/opensoma/mudado`): ahí no se toca lo viejo, se tira `MovedError` y lo que se quiso hacer queda en
 *   la cola de la PC hasta que conecte el repositorio.
 *
 * **Sin servidor que arbitre**: cómo se sube sin pisar a otra PC está en `board/ref-store.mjs`.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { remoteOf } from "../run/relay.mjs";
import { MOVED_COPY, MOVED_FILE, MOVED_REF, parseMoved, projectLink } from "../repos/link.mjs";
import { assertPrivate, autoLink, linksItself, mirrorOf } from "../repos/opensoma-repos.mjs";
import { MovedError, OfflineError, hostOf, refStore } from "./ref-store.mjs";

export { MovedError, OfflineError, hostOf };

// Un proyecto sin conectar mira si otra PC ya lo llevó a un repositorio de opensoma: si es así no escribe en lo viejo
const MOVED = { ref: MOVED_REF, localCopy: MOVED_COPY, file: MOVED_FILE, parse: parseMoved };

/**
 * @param {{ ref: string, localCopy: string, kind: string, file: string, what: string, timeoutMs?: number }} where
 *   `ref` y `localCopy`: la referencia en el remoto del proyecto y su última copia (cuando no hay repositorio de
 *   opensoma) · `kind`: el nombre corto de lo que guarda («tablero», «memoria»), para su rama en un repositorio de
 *   opensoma · `file`: el archivo · `what`: cómo se llama en los mensajes · `timeoutMs`: cuánto se espera a la red
 */
export function sharedRef(where) {
  const { ref, localCopy, kind, file, what, timeoutMs } = where;

  /** El almacén de este proyecto: en su repositorio de opensoma si tiene uno, o en su propio remoto. */
  function of(projectRoot, { network = false } = {}) {
    // Solo al ir a la red se conecta solo (conectar habla con el repositorio); leer la copia de la PC no lo dispara
    const link = network ? autoLink(projectRoot) : projectLink(projectRoot);
    if (!link) return refStore({ cwd: projectRoot, remote: remoteOf(projectRoot), ref, localCopy, file, what, timeoutMs, moved: MOVED });
    return refStore({
      cwd: mirrorOf(link.repo),
      remote: "origin",
      ref: `refs/heads/opensoma/${link.project}/${kind}`,
      localCopy: `refs/opensoma/remoto/${link.project}/${kind}`,
      file,
      what,
      timeoutMs,
      identityDir: projectRoot,
      // Lo de opensoma no se sube a un repositorio público: queda en la cola de la PC, como sin conexión
      guard: () => assertPrivate(link.repo),
    });
  }

  return {
    fetch: (projectRoot) => of(projectRoot, { network: true }).fetch(),
    show: (projectRoot, rev) => of(projectRoot).show(rev),
    apply: (projectRoot, message, op, hooks) => of(projectRoot, { network: true }).apply(message, op, hooks),
    copyTip: (projectRoot) => of(projectRoot).copyTip(),
    history: (projectRoot, opts) => of(projectRoot).history(opts),
  };
}

/** ¿Este proyecto tiene dónde compartir? Un repositorio de opensoma conectado, o un remoto propio. Si no, tira diciendo qué falta. */
export function canShare(projectRoot) {
  const link = projectLink(projectRoot);
  // Conectado a un repositorio que ya no está en la lista de esta PC: se dice qué falta (tira con ese mensaje)
  if (link) return Boolean(mirrorOf(link.repo));
  // Se va a conectar solo al repositorio de opensoma de la PC: no hace falta que tenga un remoto propio
  if (linksItself(projectRoot)) return true;
  remoteOf(projectRoot);
  return true;
}
