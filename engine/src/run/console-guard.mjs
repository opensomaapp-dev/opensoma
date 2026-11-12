import { spawn } from "node:child_process";

/**
 * Guardián de consolas (Windows). Un agente corre comandos (Maven, Node, Docker, bases embebidas…) y algunos abren
 * su propia ventana de consola en vez de usar la oculta del paso: si son muchos, la PC se queda sin recursos y se traba
 * (pasó en sesiones reales: Windows Terminal, el Explorador y la placa de video colgados, la PC hubo que apagarla).
 *
 * Mientras corre un paso, cada pocos segundos se cuentan las ventanas de consola nuevas. Si aparecen más de `limit`, se
 * corta el paso de inmediato y se informa qué programas del paso las abrieron. El motor lo trata como una herramienta
 * colgada: el paso sigue con la siguiente herramienta del rol.
 *
 * Cuenta como ventana nueva: una consola que Windows le pasó a Windows Terminal (cada una es un OpenConsole.exe
 * -Embedding) o un programa de consola con ventana propia, que no estaban cuando empezó el paso. Las consolas ocultas
 * de los pasos no tienen ventana y no cuentan.
 */

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$names = 'cmd','powershell','pwsh','conhost','java','javaw','node','python','mongod','docker','bash','sh','mvn'
$win = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $names -contains $_.ProcessName } | ForEach-Object { 'w:' + $_.Id }
$oc = Get-CimInstance Win32_Process -Filter "Name='OpenConsole.exe'" | Where-Object { $_.CommandLine -match '-Embedding' } | ForEach-Object { 'o:' + $_.ProcessId }
@($win) + @($oc) | Where-Object { $_ } | ForEach-Object { $_ }
`;

const TREE = `
$ErrorActionPreference = 'SilentlyContinue'
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
$kids = @{}
foreach ($p in $all) { if (-not $kids.ContainsKey([int]$p.ParentProcessId)) { $kids[[int]$p.ParentProcessId] = @() }; $kids[[int]$p.ParentProcessId] += $p }
$out = @(); $queue = New-Object System.Collections.Queue; $queue.Enqueue([int]$env:OSM_ROOT_PID)
while ($queue.Count -gt 0 -and $out.Count -lt 200) { $id = $queue.Dequeue(); foreach ($c in @($kids[$id])) { if ($c) { $out += $c; $queue.Enqueue([int]$c.ProcessId) } } }
$out | ForEach-Object { $_.Name + ' | ' + ($(if ($_.CommandLine) { $_.CommandLine.Substring(0, [Math]::Min(160, $_.CommandLine.Length)) } else { '' })) }
`;

function powershell(script, env = {}) {
  return new Promise((resolve) => {
    let out = "";
    let p;
    try {
      p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
        env: { ...process.env, ...env },
      });
    } catch {
      resolve("");
      return;
    }
    const timer = setTimeout(() => p.kill(), 15_000);
    p.stdout.on("data", (d) => (out += d));
    p.on("error", () => resolve(""));
    p.on("close", () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

/** Ventanas de consola abiertas ahora (ids estables mientras la ventana exista). */
export async function consoleWindows() {
  return new Set((await powershell(SCRIPT)).split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
}

/** Qué programas corre el paso (el árbol de procesos desde la herramienta), para saber quién abrió las ventanas. */
export async function processTree(rootPid) {
  return (await powershell(TREE, { OSM_ROOT_PID: String(rootPid) })).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/**
 * Empieza a vigilar un paso. Devuelve una función para dejar de vigilar.
 * `baseline`: las ventanas que había antes de lanzar el paso (si no, se toma enseguida; una tanda que se abra en el
 * primer segundo podría quedar adentro).
 * @param {{ pid: number, onTrip: (info: { count: number, windows: string[], programs: string[] }) => void, limit?: number, intervalMs?: number,
 *   baseline?: Set<string>|null, list?: () => Promise<Set<string>>, tree?: (pid: number) => Promise<string[]> }} opts
 */
export function guardConsoles({ pid, onTrip, limit = 3, intervalMs = 4000, baseline: before = null, list = consoleWindows, tree = processTree }) {
  let stopped = false;
  let baseline = before;
  let busy = false;
  const timer = setInterval(async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      const now = await list();
      if (stopped) return;
      if (!baseline) {
        baseline = now;
        return;
      }
      const fresh = [...now].filter((w) => !baseline.has(w));
      if (fresh.length > limit) {
        stopped = true;
        clearInterval(timer);
        const programs = await tree(pid).catch(() => []);
        onTrip({ count: fresh.length, windows: fresh, programs });
      }
    } finally {
      busy = false;
    }
  }, intervalMs);
  // La primera foto enseguida (la de los demás, no las del paso)
  list().then((s) => (baseline ??= s)).catch(() => {});
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
