import { spawnSync } from "node:child_process";
import { delimiter } from "node:path";

/**
 * Un programa abierto (opensoma, el panel) no se entera de los cambios de PATH hechos después de arrancar.
 * En Windows se relee el PATH guardado (de la máquina y del usuario) y se suman al proceso las carpetas que falten:
 * así una herramienta recién instalada, o una carpeta recién agregada al PATH, se ve sin reiniciar.
 * En macOS y Linux no hace nada (el PATH sale de la terminal o del perfil al abrir la app).
 */

const KEYS = [
  ["HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment", "Path"],
  ["HKCU\\Environment", "Path"],
];

/** Carpetas del PATH guardado en el registro (con %VARIABLES% expandidas). */
export function savedWindowsPath() {
  const out = [];
  for (const [key, name] of KEYS) {
    const r = spawnSync("reg", ["query", key, "/v", name], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    const line = (r.stdout ?? "").split(/\r?\n/).find((l) => /\bREG_(EXPAND_)?SZ\b/.test(l));
    const value = line?.split(/REG_(?:EXPAND_)?SZ/)[1]?.trim();
    if (value) out.push(...value.split(";"));
  }
  return out.map((p) => p.trim().replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m)).filter(Boolean);
}

/** Suma al PATH del proceso las carpetas guardadas que todavía no tiene. Devuelve las que agregó. */
export function refreshPathFromSystem() {
  if (process.platform !== "win32") return [];
  const current = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const have = new Set(current.map((p) => p.toLowerCase().replace(/[\\/]+$/, "")));
  const added = savedWindowsPath().filter((p) => {
    const k = p.toLowerCase().replace(/[\\/]+$/, "");
    if (have.has(k)) return false;
    have.add(k);
    return true;
  });
  if (added.length) process.env.PATH = [...current, ...added].join(delimiter);
  return added;
}
