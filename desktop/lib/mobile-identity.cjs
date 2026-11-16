const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/**
 * La identidad de esta PC ante el puente (`movil.json`): su id y su secreto, cifrado con la protección del sistema.
 *
 * En Linux esa protección depende del llavero de la sesión (o, sin llavero, de una clave fija): un `movil.json`
 * guardado con uno **no se puede descifrar** con el otro (otra instalación, otra sesión de escritorio, el llavero
 * que no estaba). Antes ese error salía sin atajar al leer la configuración: opensoma no se conectaba al puente y la
 * pantalla quedaba en «Esperando la conexión con el puente…» para siempre, sin decir por qué.
 *
 * Ahora, si el secreto no se puede leer, el archivo se guarda aparte (`movil.viejo-<fecha>.json`) y la PC arranca con
 * una identidad nueva: hay que vincular de nuevo (entrar a la cuenta, el QR del celular), pero conecta. Del archivo
 * viejo solo se conserva el puente propio (`url`), que no va cifrado; la sesión, las claves y los vínculos eran de
 * la identidad anterior.
 *
 * @param {{ file: string, seal: (v: string) => string, unseal: (v: string) => string, now?: () => Date }} deps
 * @returns {{ file: Record<string, any>, secret: string, sesion: string | null, reset: boolean }}
 */
function loadIdentity({ file, seal, unseal, now = () => new Date() }) {
  let c = {};
  try {
    c = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    /* primera vez */
  }
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(c, null, 2));
  };
  let secret = null;
  let reset = false;
  if (c.pcId && c.secret) {
    try {
      secret = unseal(c.secret);
    } catch {
      reset = true;
      try {
        fs.copyFileSync(file, path.join(path.dirname(file), `movil.viejo-${now().toISOString().replace(/[:.]/g, "-")}.json`));
      } catch {
        /* sin copia: igual se sigue */
      }
      c = c.url ? { url: c.url } : {};
    }
  }
  if (!secret) {
    secret = randomBytes(32).toString("hex");
    c = { ...c, pcId: randomBytes(12).toString("hex"), secret: seal(secret) };
    save();
  }
  let sesion = null;
  try {
    sesion = c.sesion ? unseal(c.sesion) : null;
  } catch {
    /* una sesión que no se puede leer: se entra de nuevo a la cuenta */
  }
  return { file: c, secret, sesion, reset };
}

module.exports = { loadIdentity };
