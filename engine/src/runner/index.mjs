import { resolveProjectTarget } from "../lib/resolve-target.mjs";

/**
 * El ejecutor interno de opensoma (`bin/opensoma.mjs`). No es una herramienta para la persona: la app y el
 * panel lo lanzan en un proceso aparte para lo que tiene que seguir aunque se cierre la ventana. Lo que usan:
 *
 *   run …                     las sesiones y los chats (ver runner/run.mjs)
 *   team propose <propuesta>  el arquitecto de equipos (Armar con IA)
 *   init                      preparar el proyecto (opensoma, al abrirlo)
 *   core                      dejar al día los equipos que trae opensoma (al abrir un proyecto ya preparado)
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
  if (cmd === "core") {
    // Al abrir un proyecto ya preparado: deja al día los equipos que trae opensoma (no escribe nada si ya lo están)
    const { ensureCorePacks } = await import("../lib/core-packs.mjs");
    ensureCorePacks(resolveProjectTarget(), { log: (l) => console.log(l) });
    return;
  }
  throw new Error("Este programa es interno de opensoma: abrí la app para usar opensoma");
}
