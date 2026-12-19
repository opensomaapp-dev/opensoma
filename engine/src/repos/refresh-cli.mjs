/**
 * Renueva la sesión de un repositorio de opensoma (`refreshAccount` de `sign-in.mjs`). Lo lanza `credentials.mjs`
 * como proceso aparte justo antes de darle el acceso a git, cuando falta poco para que venza: renovar es ir a la red,
 * y eso no se puede esperar desde donde se arma el entorno de git.
 *
 * Uso (solo de opensoma): refresh-cli.mjs <id del repositorio>. No escribe nada por la salida: el resultado queda en
 * el archivo de las cuentas.
 */
import { refreshAccount } from "./sign-in.mjs";

try {
  await refreshAccount(String(process.argv[2] ?? ""));
} catch {
  process.exitCode = 1;
}
