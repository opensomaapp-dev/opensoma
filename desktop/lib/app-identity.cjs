/**
 * Cómo se presenta opensoma en los **avisos de Windows** cuando se abre **desde el código** (`npm run desktop`).
 *
 * En un aviso, Windows saca el nombre y el ícono de la app de su identificador (`AppUserModelId`). Instalada, eso lo
 * deja el instalador en el acceso directo del menú Inicio. Abierta desde el código no hay acceso directo, así que
 * Windows usa lo que tiene: el nombre del programa que corre («Electron») y el ícono que le haya quedado guardado para
 * ese identificador (el de un armado viejo). Por eso los avisos decían «Electron» con el ícono de antes.
 *
 * La salida que da Windows para una app sin instalar es anotar el identificador en el registro **del usuario**
 * (`HKCU\Software\Classes\AppUserModelId\<id>`), con su nombre (`DisplayName`) y su ícono (`IconUri`). Es lo mismo
 * que deja un instalador, solo para esta cuenta, y se saca borrando esa clave. **Solo se hace abierta desde el
 * código**: la app instalada ya tiene su acceso directo.
 */
const { spawn } = require("node:child_process");

/** La clave del registro donde Windows busca cómo se llama y qué ícono tiene un identificador. */
const keyOf = (appId) => `HKCU\\Software\\Classes\\AppUserModelId\\${appId}`;

/**
 * Los pedidos a `reg.exe` que dejan anotado el nombre y el ícono.
 * @returns {string[][]}  una lista de argumentos por pedido (nunca un comando armado como texto)
 */
function identityCommands(appId, name, iconPath) {
  if (!/^[\w.-]{3,120}$/.test(String(appId))) throw new Error("Identificador de la app inválido");
  const key = keyOf(appId);
  return [
    ["add", key, "/v", "DisplayName", "/t", "REG_SZ", "/d", String(name), "/f"],
    ["add", key, "/v", "IconUri", "/t", "REG_SZ", "/d", String(iconPath), "/f"],
  ];
}

/**
 * Anota el nombre y el ícono de opensoma para los avisos de Windows. No espera ni frena nada: si no se puede, los
 * avisos salen igual (con el nombre del programa).
 * @param {{ run?: typeof spawn, platform?: string }} [deps]  para las pruebas
 * @returns {number}  cuántos pedidos lanzó (0 fuera de Windows)
 */
function registerIdentity(appId, name, iconPath, { run = spawn, platform = process.platform } = {}) {
  if (platform !== "win32") return 0;
  let launched = 0;
  for (const args of identityCommands(appId, name, iconPath)) {
    try {
      const child = run("reg.exe", args, { windowsHide: true, stdio: "ignore" });
      child?.on?.("error", () => {});
      child?.unref?.();
      launched += 1;
    } catch {
      /* informativo */
    }
  }
  return launched;
}

module.exports = { identityCommands, registerIdentity, keyOf };
