# Arquitectura de opensoma

Documentación técnica del proyecto: cómo está armado, qué hace cada pieza y cómo extenderlo.
Para **usar** opensoma está la [guía de instalación](../guia/README.md); esto es para quien **toca el código**.

| # | Documento | De qué trata |
|---|-----------|--------------|
| 01 | [Visión general](01-vision-general.md) | Las piezas (motor, panel, opensoma, celular, puente), cómo se hablan y el mapa del repositorio |
| 02 | [Motor de sesiones](02-motor-de-sesiones.md) | Las sesiones: pasos, roles, tareas, revisiones, respaldo entre herramientas, tomar el control |
| 03 | [Equipos y team.yaml](03-equipos-y-team-yaml.md) | El formato del equipo, varios equipos por proyecto, cómo se compila |
| 04 | [Adaptadores de herramientas](04-adaptadores-de-herramientas.md) | **Cómo se integra cada herramienta de IA y cómo agregar una nueva** |
| 05 | [Biblioteca, packs y skills](05-biblioteca-packs-skills.md) | Agentes base, skills, reglas, plantillas y packs `.zip` |
| 06 | [Tablero, especificaciones y MCP](06-tablero-especificaciones-mcp.md) | Tareas, specs, consultas entre roles, servidores MCP propios y externos, flujos n8n |
| 07 | [Panel](07-panel.md) | La interfaz de opensoma (Next.js): rutas, capas, cómo agregar una pantalla |
| 08 | [opensoma (escritorio)](08-app-de-escritorio.md) | La app Electron: proceso principal, versión nueva del panel, terminales, dictado |
| 09 | [Celular y puente](09-celular-y-puente.md) | App Expo, puente en Cloudflare y la conexión con opensoma |
| 10 | [Observabilidad](10-observabilidad.md) | Tokens, costo, créditos y modelo de cada llamada: qué informa cada herramienta |
| 11 | [Seguridad y secretos](11-seguridad-y-secretos.md) | Claves, OAuth, ejecución sin inyección, procesos en Windows |
| 12 | [Datos en disco](12-datos-en-disco.md) | Qué guarda opensoma en el proyecto (`.opensoma/`) y en el usuario (`~/.opensoma/`) |
| 13 | [Desarrollo, pruebas y convenciones](13-desarrollo-pruebas-y-convenciones.md) | Cómo correr, probar y compilar sin romper nada; estilo del código |
| 14 | [Fallas y recuperación](14-fallas-y-recuperacion.md) | Todo lo que puede frenar una sesión, qué resuelve opensoma solo (respaldo, rescate) y cómo se destraba sin perder nada |
| 15 | [Estructura del código fuente](15-codigo-fuente.md) | **Qué hay en cada carpeta y archivo** (motor, panel, opensoma, celular, puente, pruebas) y dónde tocar para cada cosa |
| 16 | [La Oficina](16-oficina.md) | El equipo como juego: cómo se integra, dónde está cada cosa (juego, pantallas, celular, arte) y sus pruebas. Con [los flujos](oficina/FLUJOS.md), [el diseño para equipos grandes](oficina/MAPA-GRANDE.md) y [los pedidos de arte para Qwen](oficina/PEDIDOS-DE-ARTE.md) |
| 17 | [Propuesta: el portero](17-propuesta-portero.md) | **Sin implementar.** Usar los hooks de las herramientas para controlar a los agentes desde adentro: soporte por herramienta, pros, contras y plan |
| 18 | [Un proyecto, varias oficinas](18-propuesta-varias-oficinas.md) | **Implementada.** Varias PCs con opensoma trabajando sobre un mismo proyecto: relevo de sesiones, tablero compartido, frentes y director, integración, organización y permisos, cifrado de punta a punta, costos; y lo que falta probar con PCs de verdad |
| 19 | [Meet: las llamadas entre oficinas](19-meet-llamadas.md) | Cómo se hablan las oficinas (PC con PC, y el celular con su PC): la línea directa por el puente, los mensajes y su lista cerrada, los mensajes de voz, el Vos que contesta solo, qué se usa, dibujos y dónde está el código |
| 20 | [Backlog, sprints y retro](20-backlog-sprints-retro.md) | Cómo se ordena el trabajo entre varias oficinas: el backlog del proyecto, los sprints que salen de las dependencias, cerrar el sprint (juntar lo terminado y destrabar lo que sigue), la retro automática con sus acciones, y el pack `scrum` (Product Owner, analista, Scrum Master) |
| 21 | [Ayuda entre oficinas](21-ayuda-entre-oficinas.md) | Cuando una oficina terminó lo suyo, ayuda a las que siguen (*swarming*): la sesión de un ítem le presta tareas internas, la PC libre las hace con su equipo (automático o manual) y la dueña las junta y las revisa |
| 22 | [Repositorios de opensoma](22-repositorios-de-opensoma.md) | Lo que opensoma comparte (backlog, sprints, decisiones, memoria) en un repositorio de git propio y privado, aparte del trabajo: se conecta en el inicio, se prueba antes de usarlo y cada proyecto elige cuál usa |

## Rutas en estos documentos

Una ruta sin carpeta de arriba (por ejemplo `src/run/engine.mjs`) es del **motor**, desde `engine/`. Las del panel,
opensoma, el celular y el puente empiezan con su carpeta (`panel/…`, `desktop/…`, `mobile/app/…`, `mobile/bridge/…`), salvo
dentro de una sección que dice desde dónde se cuentan (como el documento 07, que va desde `panel/`).

## Lectura recomendada

- **Recién llegás:** 01 → 15 → 02 → 03.
- **Buscás dónde está algo:** 15.
- **Querés sumar una herramienta de IA (Gemini CLI, Aider…):** 04 completo.
- **Vas a tocar pantallas:** 07 y 13.
- **Vas a tocar algo con claves o procesos:** 11 antes que nada.
- **Vas a tocar las llamadas (Meet):** 19.

## Diagramas

Los diagramas están en [`diagramas/`](diagramas/), hechos con [draw.io](https://www.drawio.com): de cada uno hay un
`.drawio` (el editable) y su `.png` (lo que muestran los documentos y lo que se usa en una presentación). Los de
inglés, con los mismos dibujos y otros nombres, en `docs/en/architecture/diagrams/`.

| Diagrama | Qué muestra | Está en |
|----------|-------------|---------|
| `vision-general` | Las piezas de opensoma y cómo se hablan | [01](01-vision-general.md) |
| `sesion` | Una sesión de punta a punta y qué pasa cuando algo falla | [02](02-motor-de-sesiones.md) |
| `varias-pcs` | Backlog, sprints, oficinas, cerrar el sprint y la retro | [20](20-backlog-sprints-retro.md) |
| `equipo-scrum` | El equipo scrum armando el backlog, con sus devoluciones | [20](20-backlog-sprints-retro.md) |
| `opensoma-en-una-imagen` | Qué es opensoma: el pedido, el equipo y el resultado | La presentación |
| `armar-equipo` | Armar un equipo con el asistente y qué tiene un equipo | La presentación |
| `autonomia` | Cómo deciden los agentes entre ellos y el rescate con otra herramienta | La presentación |
| `celular` | El celular, el puente y la PC | La presentación |
| `integraciones` | Los servicios con los que trabajan los agentes | La presentación |

Para cambiar uno: abrí el `.drawio` con draw.io, editalo y exportalo de nuevo a PNG con el mismo nombre (Archivo →
Exportar como → PNG, zoom 200 %, borde 20). El cambio se hace en los dos idiomas.
