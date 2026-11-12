import { resolveProjectTarget } from "../lib/resolve-target.mjs";

/**
 * El ejecutor interno de opensoma Studio (`bin/opensoma.mjs`). No es una herramienta para la persona: la app y el
 * panel lo lanzan en un proceso aparte para lo que tiene que seguir aunque se cierre la ventana. Lo que usan:
 *
 *   run …                     las sesiones y los chats (ver runner/run.mjs)
 *   team propose <propuesta>  el arquitecto de equipos (Armar con IA)
 *   init                      preparar el proyecto (Studio, al abrirlo)
 *
 * Los servidores MCP del tablero y de los flujos (`mcp`, `flujos-mcp`) los atiende `bin/opensoma.mjs` directo.
 */
export async function run(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "run") {
    const { runRun } = await import("./run.mjs");
    return runRun(rest);
  }
  if (cmd === "team" && rest[0] === "propose") {
    const { runPropose } = await import("./propose.mjs");
    return runPropose(resolveProjectTarget(), rest[1]);
  }
  if (cmd === "init") {
    const { runInit } = await import("./init.mjs");
    return runInit({ force: rest.includes("--force") });
  }
  throw new Error("Este programa es interno de opensoma Studio: abrí la app para usar opensoma");
}
