#!/usr/bin/env node
// El ejecutor interno de opensoma Studio: lo lanzan la app, el panel y (los servidores MCP) las herramientas de IA.
// No es una herramienta para la persona (ver src/runner/index.mjs).
const argv = process.argv.slice(2);

if (argv[0] === "mcp") {
  // Servidor MCP del tablero para los agentes: stdout es solo JSON-RPC (nada de banners ni colores)
  const { serveStdio } = await import("../src/board/mcp-server.mjs");
  const i = argv.indexOf("--root");
  serveStdio(i !== -1 && argv[i + 1] ? argv[i + 1] : process.cwd());
} else if (argv[0] === "flujos-mcp") {
  // Servidor MCP de los flujos de n8n: cada flujo configurado en Herramientas es una acción para los agentes
  const { serveStdio } = await import("../src/flows/mcp-server.mjs");
  const i = argv.indexOf("--root");
  serveStdio(i !== -1 && argv[i + 1] ? argv[i + 1] : process.cwd());
} else {
  // Lo demás (sesiones, arquitecto, preparar el proyecto): el ejecutor interno de la app
  const { run } = await import("../src/runner/index.mjs");
  run(argv).catch((err) => {
    // Stack solo con OPENSOMA_DEBUG=1; al usuario le alcanza el mensaje.
    const detail = process.env.OPENSOMA_DEBUG ? err?.stack : err?.message;
    console.error(`\n  ✗ ${detail || err}\n`);
    process.exit(1);
  });
}
