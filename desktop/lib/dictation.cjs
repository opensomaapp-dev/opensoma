const { spawn } = require("node:child_process");

/**
 * Dictado por voz en el panel de opensoma, con el dictado del sistema (escribe lo que decís en la caja que tiene el
 * foco, la del chat). Electron no trae el reconocimiento de voz de Chrome (necesita el servicio de Google), así que
 * se usa el de cada sistema:
 *  - Windows 11: el de Win+H (se aprieta Win+H con keybd_event desde PowerShell).
 *  - macOS: el dictado de macOS, con la acción estándar del sistema (startDictation:, la misma de Edición →
 *    Iniciar dictado). No pide permisos especiales; si el dictado está apagado, macOS ofrece activarlo.
 *  - Linux: no trae dictado del sistema.
 */

const SCRIPT = `
Add-Type -Namespace OpensomaDictado -Name Teclas -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);'
[OpensomaDictado.Teclas]::keybd_event(0x5B, 0, 0, [System.UIntPtr]::Zero)
[OpensomaDictado.Teclas]::keybd_event(0x48, 0, 0, [System.UIntPtr]::Zero)
[OpensomaDictado.Teclas]::keybd_event(0x48, 0, 2, [System.UIntPtr]::Zero)
[OpensomaDictado.Teclas]::keybd_event(0x5B, 0, 2, [System.UIntPtr]::Zero)
`;

/**
 * Abre el dictado del sistema. Devuelve { ok, system } o { ok: false, error }.
 * @param {{ spawnImpl?: typeof spawn, platform?: string, menu?: { sendActionToFirstResponder: (action: string) => void } }} [deps]
 */
function startDictation({ spawnImpl = spawn, platform = process.platform, menu = null } = {}) {
  if (platform === "darwin") {
    try {
      (menu ?? require("electron").Menu).sendActionToFirstResponder("startDictation:");
      return Promise.resolve({ ok: true, system: "mac" });
    } catch (err) {
      return Promise.resolve({ ok: false, error: err.message });
    }
  }
  if (platform !== "win32") {
    return Promise.resolve({ ok: false, error: "Este sistema no trae dictado por voz. Usá el micrófono desde Chrome o Edge, o la app del celular." });
  }
  return new Promise((resolve) => {
    const ps = spawnImpl("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SCRIPT], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    ps.stderr?.on("data", (d) => (err += d));
    ps.on("error", (e) => resolve({ ok: false, error: e.message }));
    ps.on("exit", (code) => resolve(code === 0 ? { ok: true, system: "windows" } : { ok: false, error: err.trim() || `PowerShell terminó con ${code}` }));
  });
}

module.exports = { startDictation };
