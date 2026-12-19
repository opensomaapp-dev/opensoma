# 12 · Datos en disco

Todo el estado de opensoma son archivos legibles. No hay base de datos.

## En el proyecto

```
<proyecto>/
  team.yaml                         equipo predeterminado
  project.yaml, AGENTS.md           datos del proyecto (al prepararlo)
  specs/<área>/<nombre>.md          especificaciones (versionadas con el trabajo)
  specs/scrum/backlog.json          la propuesta del backlog que deja el equipo Scrum (es del proyecto: opensoma solo
                                    la lee; también lee specs/programa/frentes.json, la del pack programa)
  specs/scrum/retro/sprint-<n>.md   los hechos de la retro de cada sprint (los escribe opensoma al cerrarlo)
  specs/scrum/retro.json            lo que propone el equipo Scrum para una retro (opensoma solo lo lee)
  .claude/ .codex/ .agents/ .cursor/ .kiro/ .opencode/ .github/agents|skills/   GENERADO por team build
  .mcp.json, opencode.json, .cursor/mcp.json                                    config de herramientas (merge)
  .opensoma/
    library/                        biblioteca común: agents, skills, rules, templates, teams, training-bindings.json
    packs/<nombre>/, <nombre>-v<x>.zip   copia de cada pack importado (se ve y se edita en el panel) y los que guarda
                                    Armar con IA; antes iba en packs/ de la raíz y se muda sola (migratePanelPacks)
    library/packs/<pack>/           lo de cada pack instalado (agents, skills, rules, templates, teams)
    equipos/<nombre>.yaml           equipos instalados además del predeterminado
    team.lock.json                  qué generó team build (hash de cada archivo)
    build.lock                      mientras un armado del equipo escribe (los demás esperan)
    respaldo/<fecha>/<ruta>         copia de lo que un armado reemplazó sin haberlo generado (o editado a mano)
    board/board.yaml, board/tasks/TASK-N.md   tablero
    runs/<id>/                      sesiones: state.json, events.jsonl, cli.log, ENTREGA.md,
                                    steps/NNN-<rol>/{prompt.md, output.log, control.json, handoff.json},
                                    consultas/<id>.json + <id>.respuesta.json, chats/<chat>/,
                                    despachos/<n>/ (sugerencias de a quién le toca un pedido),
                                    roles.json (otra herramienta para un rol, solo en esa sesión),
                                    revision.json (comentarios del Revisor)
    oficina/aspectos.json           cómo vistió la persona a cada agente en la oficina clara (por rol)
    tablero/pendientes.json, avisos.json   tablero del proyecto compartido: lo hecho sin conexión que falta subir y
                                    los avisos de lo que no entró
    programa/vistas.json, integracion.json   propuestas (del backlog y de una retro) ya sumadas o descartadas, y
                                    cómo salió la última integración
    chats/<id>/                     chats directos con una herramienta (conversacion.json, .pasos/NNN/output.log)
    propuestas/<id>/                Armar con IA: team.yaml o teams/<nombre>.yaml, skills/, rules/, PROPUESTA.md,
                                    estado.json, actividad.jsonl, .pasos/
    mapa.json                       mapa del proyecto (archivos, símbolos) para mapa/buscar/simbolos/donde_se_usa
    memoria.json                    memoria del proyecto (lo que los agentes anotan con recordar)
    adjuntos/                       archivos adjuntos de chats y propuestas
    codigo/comentarios.json         comentarios del editor "Código" (→ tareas)
    versions/                       versiones propias (proyectos sin git)
    conexiones.yaml                 las conexiones del proyecto (servidores MCP, sin claves: solo ${NOMBRE}); las usan el arquitecto y los equipos
    oauth/<nombre>.json             tokens OAuth de servidores MCP (cifrados con el almacén del sistema)
    flujos.json                     flujos de n8n configurados
    observabilidad.json             caché de la observabilidad
    .env                            (viejo) secretos por proyecto: se sigue leyendo, ya no se escribe
```

**La conversación de cada chat** (`conversacion.json`, en `runs/<id>/chats/<chat>/` los chats con un rol y en `chats/<id>/`
los directos con una herramienta) guarda, además de los mensajes y el estado, `session`: la sesión de la herramienta
con la que quedó la conversación (`{ tool, id }` en los chats con un rol, `{ id }` en los directos). Con ella el mensaje
siguiente **retoma** esa conversación en vez de arrancar la herramienta de cero (`chat.mjs`, `tool-chat.mjs`); es
`null` si la herramienta no informa su sesión o no sabe retomar por id. Un chat viejo, sin ese dato, arranca de cero una
vez y desde ahí ya lo tiene.

**Nada de opensoma viaja con el repositorio, ni siquiera su nombre.**

- `ensureGitignore` (`SOMA_GITIGNORE` en `src/team/build.mjs`) escribe las exclusiones en **`.git/info/exclude`**, que
  es local y nunca se sube. Deja afuera todo `.opensoma/`, lo generado de cada herramienta, la config de MCP,
  `team.yaml`, `project.yaml`, `AGENTS.md` y las notas de trabajo de los roles (`delivery/`,
  `docs/evidence/`). Si el `.gitignore` del proyecto tenía el bloque de versiones viejas, lo saca. `specs/` sí se
  versiona con el trabajo. `packs/` (las copias de packs del panel de antes) se excluye solo mientras quede alguna sin
  mudar a `.opensoma/packs/`: una carpeta `packs/` propia del proyecto no se toca. Lo que ya estaba commiteado sale del repositorio al empezar una sesión (`untrackSomaFiles`).
- Los commits de las sesiones llevan **la identidad de git de la persona** (`identityArgs` en `src/run/git.mjs`;
  `equipo <equipo@localhost>` solo si no tiene una) y mensajes `<rol>: …` (`Merge TASK-N …` al integrar).
- La rama de cada sesión es **`feature/<id>`** (`RUN_BRANCH_PREFIX`; las viejas `opensoma/<id>` se siguen
  reconociendo). El Revisor sabe qué rol hizo cada archivo por el `<rol>:` del mensaje, validado contra los roles del
  equipo de la sesión (`stepRole` en `revision.mjs`).
- **Lo que escriben los agentes tampoco lo nombra.** Cada paso lleva el bloque «Lo que entregás es de la persona»
  (`NO_TRACE` en `src/run/prompts.mjs`, junto al cierre) y el protocolo de cada agente (`src/team/render.mjs`) lo
  repite: en archivos del proyecto, commits, PRs, documentos, Notion o planillas no aparecen "opensoma", el número de
  la sesión, el tablero ni las rutas `.opensoma/`, salvo que el pedido trate sobre opensoma. Los encabezados de los
  pasos dicen `# Sesión <id> — …` (antes `# opensoma run <id>`, que los agentes copiaban) y las frases que los
  agentes repetían hablan del "orquestador".

Antes el repositorio quedaba con el bloque `# >>> opensoma` en el `.gitignore`, cientos de commits de
`opensoma <opensoma@localhost>` con mensajes `opensoma(<rol>): …` y ramas `opensoma/<id>` en cada PR; y los agentes
dejaban frases como "opensoma repite el gate fuera de este entorno" en los documentos del proyecto. Lo que ya quedó
en la historia de un repositorio no se reescribe solo: limpiarlo es decisión de la persona.

## En la carpeta del usuario: `~/.opensoma/`

(`OPENSOMA_HOME` la cambia; en las pruebas se usa una carpeta temporal por proceso.)

| Archivo | Qué |
|---------|-----|
| `secrets.json` | Claves cifradas (DPAPI en Windows; en macOS y Linux, AES-256-GCM con la clave maestra en el Llavero o el Secret Service; sin almacén, archivo con permisos `600`) |
| `limits.json` | Herramientas/modelos sin uso hasta su hora de reinicio (respaldo automático) |
| `repositorios.json`, `repositorios/<id>.git` | Los repositorios de opensoma conectados en esta PC (nombre y dirección, sin claves) y la copia local de cada uno donde se arman los commits — `repos/opensoma-repos.mjs`, [22](22-repositorios-de-opensoma.md) |
| `cuentas.json` | Con qué cuenta se vio cada herramienta. Si cambia, se borra lo anotado de la anterior: sesión vencida (`auth.json`), sin uso (`limits.json`) y créditos del mes (`usage.json`) — `accounts.mjs` |
| `auth.json` | Herramientas que fallaron por falta de sesión |
| `cuentas-lentas.json` | Cuenta recordada de las herramientas que tardan en decirla (`cacheMinutes` del catálogo; Qoder) |
| `usage.json` | Cupo usado de los planes |
| `models-cache.json` | Modelos disponibles de cada herramienta |
| `preferencias.json` | Agente (herramienta + modelo) por defecto elegido en el inicio de opensoma, e idioma de la app (`idioma`: `es`, `en` o `sistema`, desde Configuración → Apariencia) |
| `work/<proyecto>-<hash>/<sesión>/` | Copias de trabajo (worktrees) de las tareas en paralelo (`OPENSOMA_WORK_DIR` la cambia) |
| `mcp-npx/<paquete>/` | Servidores MCP de `npx` ya instalados para herramientas que no pueden bajarlos (Codex); se refrescan cada 7 días si no tienen versión fija — `mcp-npx.mjs` |
| `cache/studio/` | Consultas lentas del inicio de opensoma ya resueltas (el estado de las herramientas), para mostrarlas al instante |

En la carpeta temporal del sistema quedan, mientras se usan, las copias del **ensayo** de Armar con IA
(`osm-ensayo-*`, se borran al terminar).

## De opensoma (carpeta de datos de Electron)

`studio.json` (proyectos recientes y la carpeta de proyectos nuevos), `movil.json` (identidad de la PC ante el puente,
sesión de la cuenta, claves del cifrado, dispositivos de confianza y tokens de visor), `movil.viejo-<fecha>.json` (una
identidad que no se pudo descifrar), `logs/panel.log`.

## En el panel (`panel/`)

`.next/` (versión en uso), `.next-nuevo/` (versión armándose, con `LISTO` al terminar), `.next-viejo-*` (para borrar).
