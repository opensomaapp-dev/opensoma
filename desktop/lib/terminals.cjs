const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

/**
 * Terminales de opensoma: cuando una persona toma el control de un paso, la sesión de la herramienta se retoma acá
 * (node-pty) y se dibuja en el panel. El comando NO lo manda la página: sale de handoff.json, que escribió el motor
 * en la carpeta del paso. Una terminal por paso; si la página se recarga, se vuelve a enganchar con lo que ya mostró.
 */

const RUN_ID = /^[\w-]{4,64}$/;
const MAX_BUFFER = 256 * 1024;

function createTerminals({ opensomaRoot, loadPty = () => require("node-pty") }) {
  const sessions = new Map(); // id → { pty, buffer, exited, exitCode }
  let spawnSafe = null;
  const cmd = async () => (spawnSafe ??= await import(pathToFileURL(path.join(opensomaRoot, "src", "lib", "spawn-safe.mjs")).href));

  /** handoff.json del paso N de la corrida (solo dentro de .opensoma/runs del proyecto). */
  function readHandoff(projectRoot, runId, step) {
    if (!RUN_ID.test(String(runId)) || !Number.isInteger(step) || step < 1) throw new Error("Paso inválido");
    const steps = path.join(projectRoot, ".opensoma", "runs", runId, "steps");
    const name = fs.existsSync(steps) ? fs.readdirSync(steps).find((d) => d.startsWith(`${String(step).padStart(3, "0")}-`)) : null;
    if (!name) throw new Error(`No existe el paso ${step}`);
    let h;
    try {
      h = JSON.parse(fs.readFileSync(path.join(steps, name, "handoff.json"), "utf8"));
    } catch {
      throw new Error("El paso todavía no está en tus manos");
    }
    if (h.status !== "persona" || !h.command?.exe) throw new Error("El paso no está en tus manos");
    return h;
  }

  /**
   * Abre (o retoma) la terminal del paso.
   * @param {(event: "data"|"exit", payload: object) => void} send
   */
  async function open({ projectRoot, runId, step, cols = 120, rows = 32 }, send) {
    const id = `${runId}#${step}`;
    const live = reattach(id, send);
    if (live) return live;
    const h = readHandoff(projectRoot, runId, step);
    return spawnSession(id, { exe: h.command.exe, args: h.command.args, cwd: h.cwd }, { cols, rows }, send);
  }

  /**
   * Consola nativa de una herramienta (ej. para iniciar sesión o hablarle como un rol). El comando lo arma quien llama
   * con la tabla del motor (src/run/tool-console.mjs), nunca con lo que mande la página. Una por herramienta y rol.
   */
  async function openCommand({ id, exe, args, cwd, cols = 120, rows = 32 }, send) {
    const live = reattach(id, send);
    if (live) return live;
    return spawnSession(id, { exe, args, cwd }, { cols, rows }, send);
  }

  /** Si la terminal sigue viva, se vuelve a enganchar con lo que ya mostró. */
  function reattach(id, send) {
    const live = sessions.get(id);
    if (!live || live.exited) return null;
    live.send = send;
    return { id, buffer: live.buffer, exited: false };
  }

  async function spawnSession(id, command, { cols, rows }, send) {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE; // es de opensoma, no de la herramienta
    let file = command.exe;
    let args = command.args;
    // Windows: los bins de npm son .cmd → por cmd.exe, con cada argumento escapado (línea literal para ConPTY)
    if (process.platform === "win32" && !/\.exe$/i.test(file)) {
      const inv = (await cmd()).cmdInvocation(file, args);
      file = inv.file;
      args = inv.line;
    }
    const pty = loadPty().spawn(file, args, { name: "xterm-256color", cols, rows, cwd: command.cwd, env });
    const s = { pty, buffer: "", exited: false, exitCode: null, send };
    sessions.set(id, s);
    pty.onData((data) => {
      s.buffer = (s.buffer + data).slice(-MAX_BUFFER);
      s.send?.("data", { id, data });
    });
    pty.onExit(({ exitCode }) => {
      s.exited = true;
      s.exitCode = exitCode;
      s.send?.("exit", { id, exitCode });
    });
    return { id, buffer: "", exited: false };
  }

  function input(id, data) {
    const s = sessions.get(id);
    if (s && !s.exited) s.pty.write(String(data));
  }

  function resize(id, cols, rows) {
    const s = sessions.get(id);
    if (s && !s.exited && cols > 0 && rows > 0) s.pty.resize(Math.floor(cols), Math.floor(rows));
  }

  function close(id) {
    const s = sessions.get(id);
    if (!s) return;
    if (!s.exited) {
      // En Windows, cerrar la terminal no termina lo que corre adentro (la herramienta y sus hijos): se cierra el árbol
      if (process.platform === "win32" && s.pty.pid) spawnSync("taskkill", ["/pid", String(s.pty.pid), "/T", "/F"], { windowsHide: true });
      try {
        s.pty.kill();
      } catch {
        /* ya terminó */
      }
    }
    sessions.delete(id);
  }

  function closeAll() {
    for (const id of [...sessions.keys()]) close(id);
  }

  return { open, openCommand, input, resize, close, closeAll, readHandoff };
}

module.exports = { createTerminals };
