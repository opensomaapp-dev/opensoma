import { spawn, spawnSync } from "node:child_process";

/**
 * Verificación del proyecto integrado (`verify:` en team.yaml, ej. "./mvnw -q -B verify" o "npm test").
 *
 * El comando lo escribe el dueño del proyecto en su team.yaml, por eso se ejecuta con shell
 * (necesita &&, variables, etc.). Nunca recibe texto de los agentes.
 *
 * @returns {Promise<{ ok: boolean, exitCode: number|null, output: string, durationMs: number, timedOut: boolean }>}
 */
/**
 * El mismo team.yaml en Linux, macOS y Windows: en Windows el shell es cmd, que no entiende "./mvnw";
 * ahí el wrapper se llama sin "./" (cmd busca mvnw.cmd / gradlew.bat en la carpeta actual).
 */
export function shellCommand(command, platform = process.platform) {
  if (platform !== "win32") return command;
  return command.replace(/(^|&&\s*|\|\|\s*|;\s*)\.[\\/](mvnw|gradlew)\b/g, "$1$2");
}

export function runVerify(cwd, command, { timeoutMin = 15 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(shellCommand(command), {
      cwd,
      shell: true,
      env: { ...process.env, CI: "1", NO_COLOR: "1", FORCE_COLOR: "0" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let out = "";
    const keep = (d) => {
      out += d.toString();
      if (out.length > 400_000) out = out.slice(-200_000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === "win32") spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { windowsHide: true });
      else child.kill("SIGKILL");
    }, timeoutMin * 60_000);
    const done = (exitCode) => {
      clearTimeout(timer);
      resolve({ ok: exitCode === 0 && !timedOut, exitCode, output: tailLines(out, 80), durationMs: Date.now() - started, timedOut });
    };
    child.on("close", (code) => done(code));
    child.on("error", (err) => {
      out += `\n${err.message}`;
      done(null);
    });
  });
}

function tailLines(text, n) {
  return String(text).replace(/\x1b\[[0-9;]*m/g, "").trim().split(/\r?\n/).slice(-n).join("\n");
}
