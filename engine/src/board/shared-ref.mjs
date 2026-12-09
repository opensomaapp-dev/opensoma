/**
 * Un archivo **compartido entre las PCs** de un proyecto, guardado en git. Lo usan el tablero del proyecto
 * (`board/shared.mjs`) y la memoria compartida (`memory/shared.mjs`).
 *
 * **Dónde va** depende del proyecto:
 *
 * - Si está conectado a un **repositorio de opensoma** (`repos/link.mjs`), va ahí, en una rama propia del proyecto
 *   (`opensoma/<proyecto>/<qué>`). En el repositorio del trabajo no queda nada de opensoma, y el trabajo puede no
 *   estar en git.
 * - Si no, va como siempre: en el repositorio remoto del proyecto, en una referencia propia (`refs/opensoma/…`) que
 *   no es una rama ni aparece en la historia.
 *
 * **Sin servidor que arbitre**: cómo se sube sin pisar a otra PC está en `board/ref-store.mjs`.
 *
 * Corre `git` contra la red: llamarlo desde un proceso aparte (`engineCall` en el panel).
 */
import { remoteOf } from "../run/relay.mjs";
import { projectLink } from "../repos/link.mjs";
import { assertPrivate, mirrorOf } from "../repos/opensoma-repos.mjs";
import { OfflineError, hostOf, refStore } from "./ref-store.mjs";

export { OfflineError, hostOf };

/**
 * @param {{ ref: string, localCopy: string, kind: string, file: string, what: string, timeoutMs?: number }} where
 *   `ref` y `localCopy`: la referencia en el remoto del proyecto y su última copia (cuando no hay repositorio de
 *   opensoma) · `kind`: el nombre corto de lo que guarda («tablero», «memoria»), para su rama en un repositorio de
 *   opensoma · `file`: el archivo · `what`: cómo se llama en los mensajes · `timeoutMs`: cuánto se espera a la red
 */
export function sharedRef(where) {
  const { ref, localCopy, kind, file, what, timeoutMs } = where;

  /** El almacén de este proyecto: en su repositorio de opensoma si tiene uno, o en su propio remoto. */
  function of(projectRoot) {
    const link = projectLink(projectRoot);
    if (!link) return refStore({ cwd: projectRoot, remote: remoteOf(projectRoot), ref, localCopy, file, what, timeoutMs });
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
    fetch: (projectRoot) => of(projectRoot).fetch(),
    show: (projectRoot, rev) => of(projectRoot).show(rev),
    apply: (projectRoot, message, op, hooks) => of(projectRoot).apply(message, op, hooks),
    copyTip: (projectRoot) => of(projectRoot).copyTip(),
    history: (projectRoot, opts) => of(projectRoot).history(opts),
  };
}

/** ¿Este proyecto tiene dónde compartir? Un repositorio de opensoma conectado, o un remoto propio. Si no, tira diciendo qué falta. */
export function canShare(projectRoot) {
  const link = projectLink(projectRoot);
  // Conectado a un repositorio que ya no está en la lista de esta PC: se dice qué falta (tira con ese mensaje)
  if (link) return Boolean(mirrorOf(link.repo));
  remoteOf(projectRoot);
  return true;
}
