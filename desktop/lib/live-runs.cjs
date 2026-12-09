// Las sesiones que siguen trabajando cuando se cierra opensoma.
//
// Una sesión corre en un proceso aparte y sigue aunque se cierre la app: es a propósito (un trabajo de horas no se
// corta por cerrar la ventana). Pero ese proceso trabaja adentro de la carpeta del proyecto, y en Windows una carpeta
// en uso no se puede borrar ni mover. Una sesión que queda esperando una respuesta de la persona no termina nunca
// sola: pasó en Aurora, donde la carpeta quedó trabada hasta desinstalar opensoma (el desinstalador cierra esos
// procesos). Por eso al salir se avisa cuáles siguen y se ofrece detenerlas; una sesión detenida se puede retomar.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

/** ¿Sigue vivo ese proceso? (EPERM: existe, pero es de otro usuario) */
function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

/**
 * Las sesiones con su proceso vivo en esos proyectos.
 * @param {string[]} projectRoots
 * @returns {{ project: string, name: string, id: string, pid: number, order: string }[]}
 */
function liveRuns(projectRoots, isAlive = alive) {
  const out = [];
  for (const root of projectRoots ?? []) {
    const runs = path.join(root, ".opensoma", "runs");
    let ids = [];
    try {
      ids = fs.readdirSync(runs);
    } catch {
      continue; // sin sesiones, o la carpeta ya no está
    }
    for (const id of ids) {
      let state = null;
      try {
        state = JSON.parse(fs.readFileSync(path.join(runs, id, "state.json"), "utf8"));
      } catch {
        continue;
      }
      if (!["running", "starting"].includes(state?.status) || !isAlive(state.pid)) continue;
      out.push({ project: root, name: path.basename(root), id, pid: state.pid, order: String(state.order ?? "").split("\n")[0].slice(0, 80) });
    }
  }
  return out;
}

/** Cuántas hay por proyecto, para contarlo en el aviso: `[{ name, n }]`. */
function byProject(runs) {
  const count = new Map();
  for (const r of runs) count.set(r.project, { name: r.name, n: (count.get(r.project)?.n ?? 0) + 1 });
  return [...count.values()];
}

/**
 * Detiene esas sesiones con todo lo que lanzaron (las herramientas de IA, sus servidores). Su estado queda como
 * estaba: opensoma las muestra cortadas y se pueden retomar.
 */
function stopRuns(runs, run = spawnSync) {
  for (const r of runs) {
    if (process.platform === "win32") run("taskkill", ["/F", "/T", "/PID", String(r.pid)], { windowsHide: true });
    else {
      try {
        process.kill(-r.pid, "SIGTERM"); // el grupo: la sesión se lanza separada
      } catch {
        try {
          process.kill(r.pid, "SIGTERM");
        } catch {
          /* ya terminó */
        }
      }
    }
  }
}

module.exports = { liveRuns, byProject, stopRuns };
