# 01 · Visión general

opensoma pone a trabajar un **equipo de agentes de IA** (planificador, desarrolladores, tester, revisor…) sobre un
proyecto. Cada rol del equipo puede usar una herramienta distinta (Claude Code, Codex, Cursor, OpenCode, Kiro, GitHub
Copilot, un modelo local por Ollama, o cualquiera de las del catálogo —Gemini, Qwen, Kilo Code, Goose…— que corre el
adaptador genérico). opensoma no es un modelo ni llama a APIs de modelos: **orquesta las herramientas de IA** que la
persona ya tiene instaladas y con sesión iniciada.

La persona usa **dos apps**: **opensoma** (escritorio, con toda la interfaz) y **la app del celular**. No hay
CLI para la persona ni versión web.

## Las piezas

![Cómo está armado opensoma](diagramas/vision-general.png)

*(Editable: [`diagramas/vision-general.drawio`](diagramas/vision-general.drawio), se abre con draw.io.)*

El mismo recorrido, con los archivos de cada pieza:

```
                ┌──────────────────────────── opensoma (Electron, desktop/) ──────────────────────┐
                │  ventana · inicio · terminales (node-pty) · dictado · conexión al puente · pisos       │
                │            │ levanta (un puerto local)                                                 │
                │            ▼                                                                           │
   persona ───▶ │   Panel (Next.js, panel/)  ──lee/escribe──▶  proyecto/.opensoma                        │
                │            │ importa el motor (@opensoma/*)  ·  lanza el ejecutor interno              │
                └────────────┼───────────────────────────────────────────────────────────────────────────┘
                             ▼
                  ejecutor interno (engine/bin/opensoma.mjs → engine/src/runner/)
                   ├─ run …          → motor de sesiones (engine/src/run/engine.mjs)
                   ├─ team propose   → el arquitecto de equipos (engine/src/architect/)
                   └─ init           → prepara el proyecto
                                     │ por cada paso
                                     ▼
                       adaptador (engine/src/run/runners.mjs) ──spawn──▶ claude / codex / cursor-agent /
                                                                         opencode / kiro-cli / copilot
                                     ▲
                       tablero MCP (opensoma.mjs mcp) ◀── los agentes leen y mueven tareas

   celular (Expo, mobile/app) ◀──HTTPS──▶ puente (Cloudflare Worker, mobile/bridge) ◀──WebSocket──▶ opensoma
   otra PC de la cuenta o de la organización (opensoma) ◀──HTTPS──▶ puente
                         (los «pisos»: mirar y, según su permiso, lanzar, aprobar o administrar)
```

| Pieza | Dónde | Tecnología | Qué hace |
|-------|-------|------------|----------|
| Motor | `engine/src/` | Node ≥ 22, ESM (`.mjs`), sin compilar | Compilar equipos, correr sesiones, tablero, biblioteca, packs, arquitecto. Es una librería: la usan el panel (importándola) y el ejecutor interno |
| Ejecutor interno | `engine/bin/opensoma.mjs`, `engine/src/runner/` | Node | Lo que tiene que correr en un proceso aparte: las sesiones (siguen aunque se cierre opensoma), el arquitecto, preparar un proyecto y los servidores MCP que usan los agentes. No es para la persona |
| Panel | `panel/` | Next.js 16 (App Router), React, Tailwind | Toda la interfaz: sesiones, tareas, editor, chat, Oficina, observabilidad, configuración. Corre dentro de opensoma |
| opensoma | `desktop/` | Electron (CommonJS `.cjs`) | La app de escritorio: abre proyectos, levanta el panel, terminales, dictado, conexión con el celular y con las otras PCs |
| App del celular | `mobile/app/` | Expo / React Native | Ver sesiones, aprobar, responder, chatear con un agente, hablar con las otras oficinas del proyecto (Meet), dar órdenes |
| Puente | `mobile/bridge/` | Cloudflare Worker + Durable Objects | Conecta el celular y las otras PCs de la cuenta con opensoma, sin abrir puertos |
| Pack del framework | `engine/pack/` | Markdown | Plantillas que se copian a cada proyecto al prepararlo (los agentes, skills y reglas llegan con los packs) |
| Pruebas | `engine/test/`, `desktop/test/`, `panel/src/lib/office/test/`, `mobile/bridge/test/` | `node:test` | Del motor, de opensoma, de la Oficina y del puente |
| Documentación | `docs/es/`, `docs/en/` | Markdown | Guía de uso, integraciones, celular, opensoma y esta arquitectura, en castellano (la de referencia) e inglés |

## Principios de diseño

1. **Agnóstico de herramienta y de área.** El equipo se describe una sola vez en `team.yaml`; los *adaptadores* lo
   traducen al formato propio de cada herramienta (ver [04](04-adaptadores-de-herramientas.md)). Sirve para software, legal,
   marketing o lo que sea.
2. **Todo es archivo.** El estado vive en archivos legibles dentro del proyecto (`.opensoma/`): tareas en Markdown,
   sesiones en JSON + JSONL, registros de cada paso. No hay base de datos ni servidor propio.
3. **El motor corre aparte del panel.** Una sesión es un proceso del ejecutor interno, independiente: si se cierra el
   panel o opensoma, la sesión sigue. El panel lee archivos y escribe pedidos (`control.json`, respuestas, órdenes).
4. **Nunca se toca el trabajo de la persona sin permiso.** El equipo trabaja en una rama/worktree propio
   (`feature/<id>`) o en una copia versionada; la persona revisa y decide qué entra.
5. **Los secretos no van en archivos del proyecto ni en la línea de comandos** (ver [11](11-seguridad-y-secretos.md)).
6. **Todo por la app.** Lo que hace la persona, lo hace en opensoma o en el celular; ningún mensaje le pide que corra un
   comando de opensoma.
7. **Nombres en inglés, contenido en castellano.** Archivos, carpetas, pantallas y rutas de la API en inglés (salvo los
   documentos en castellano, `docs/es/`, que tienen nombres en castellano); interfaz,
   comentarios y documentación en castellano rioplatense, simple.

## Mapa del repositorio

Resumen; el detalle archivo por archivo está en [15 · Estructura del código fuente](15-codigo-fuente.md).

```
engine/
  bin/opensoma.mjs        el ejecutor interno (mcp y flujos-mcp directo; lo demás → src/runner/)
  src/
    runner/               lo que lanza la app: run.mjs (sesiones y chats), propose.mjs (arquitecto), init.mjs
    team/                 equipo: spec.mjs (formato), build.mjs (varios equipos, compilar), adapters.mjs, render.mjs, share.mjs, cards.mjs
    run/                  el motor y todo lo que usa una sesión
      engine.mjs          el motor (pasos, tareas, revisiones, compuertas, reporte)
      runners.mjs         cómo se lanza y se lee cada herramienta
      prompts.mjs         arma el prompt de cada paso
      workspace/          dónde trabaja el equipo (git worktree o carpeta versionada)
      board.mjs, questions.mjs, handoff.mjs, limits.mjs, accounts.mjs, usage.mjs, verify.mjs, review.mjs, revision.mjs
      chat.mjs, tool-chat.mjs, tool-console.mjs, code-review.mjs, observability.mjs, reads.mjs, projects-overview.mjs …
    board/                tablero (store.mjs), el servidor MCP que usan los agentes (mcp-server.mjs) y el tablero del
                          proyecto entre PCs (shared.mjs, shared-ref.mjs, plan.mjs, insight.mjs)
    specs/                especificaciones (store.mjs) e importador de OpenSpec
    map/                  mapa del proyecto e impacto de un cambio (ahorro de tokens)
    memory/               memoria del proyecto (store.mjs: lo que los agentes anotan con recordar) y la compartida entre PCs (shared.mjs)
    flows/                flujos de n8n como herramientas MCP
    architect/            "Armar con IA": propone equipos, los ensaya y los guarda como pack
    tools/catalog.mjs     catálogo de herramientas de IA que soporta opensoma
    lib/                  utilidades: secretos, OAuth MCP, spawn-safe, packs (instalar, biblioteca), preferencias…
  pack/                   framework: PACK.json y templates/ que se copian al preparar un proyecto
  test/                   pruebas del motor
panel/                    la interfaz (Next.js)
desktop/                  opensoma (Electron) y sus instaladores
mobile/app, mobile/bridge la app del celular y el puente
assets/                   generadores de íconos y la marca (assets/brand/)
docs/es, docs/en          documentación (castellano e inglés)
```

## Recorrido de una sesión de punta a punta

1. La persona escribe una orden en opensoma (Sesiones → Nueva sesión, o la Oficina) o en el celular, y elige el equipo.
2. El panel (`panel/src/lib/fs/runs-fs.ts → startRun`) lanza el ejecutor interno (`run "<orden>"`) desacoplado
   (lanzador → *sitter* con consola oculta) y con `OPENSOMA_RUN_TEAM=<equipo>`.
3. El motor (`createEngine().start`) crea `.opensoma/runs/<id>/`, prepara el espacio de trabajo y recorre el equipo:
   planificación → tareas en el tablero → por cada tarea dev → tester → revisor → cierre → entrega.
4. Cada **paso** es una llamada a una herramienta: el motor escribe `prompt.md`, el adaptador arma los argumentos y
   lanza el ejecutable; la salida se guarda en `output.log` y la actividad en vivo en `events.jsonl`.
5. El agente responde con el protocolo `RESULTADO: …` y el motor decide el siguiente paso.
6. El panel muestra todo leyendo esos archivos; opensoma y el celular reciben avisos.
7. Al terminar queda un reporte, la rama con los cambios y la observabilidad de cada llamada.
