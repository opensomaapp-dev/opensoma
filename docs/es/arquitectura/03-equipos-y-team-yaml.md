# 03 · Equipos y `team.yaml`

Un equipo se describe en YAML, **una sola vez y sin depender de ninguna herramienta**. opensoma lo valida
([`src/team/spec.mjs`](../../../engine/src/team/spec.mjs)) y lo compila a los archivos nativos de cada herramienta
([`src/team/adapters.mjs`](../../../engine/src/team/adapters.mjs), ver [04](04-adaptadores-de-herramientas.md)).

## Ejemplo comentado

```yaml
version: 1
name: Backend Java
board: opensoma                # el tablero nativo (único valor válido)
packs: [java]                  # de qué packs toma lo suyo (sin esto: de todos los instalados)

roles:                         # un mapa: id del rol → configuración
  tech-lead:
    tool: claude-code          # claude-code | codex | cursor | opencode | kiro | copilot | una del catálogo (gemini, qwen, kilocode…)
    model: opus                # opcional; "auto" donde la herramienta lo soporta; "ollama/<modelo>" = local
    base: tech-lead            # hereda el agente base de la biblioteca (prompt + skills + reglas)
    stage: plan                # plan | task | close | publish (si falta, se deduce del flujo)
    enabled: false             # desactivado: queda en el equipo pero no trabaja (el flujo se reconecta sin él)
    produces: [tasks]
    access: read-only          # read-only | write
    prompt: |
      Partí la orden en tareas chicas…
  dev-backend:
    tool: codex
    fallback: [claude-code, opencode]   # si Codex se queda sin uso o sin sesión
    stage: task                # hace las tareas que le asigna quien planifica (no hace falta ninguna marca)
    area: backend              # solo le llegan skills de packs de esa especialidad
    access: write
    replicas: 2                # hasta 2 tareas en paralelo con este rol (de 1 a 8)
    # when_needed: true        # (en un revisor) revisa solo las tareas que quien planifica marcó para él, no todas
    skills: [spring-boot]
    rules: [java-style]
    templates: [adr]
    mcp: [context7]
  reviewer:
    tool: cursor
    model: auto
    access: read-only

flow:
  - tech-lead -> dev-backend
  - dev-backend -> reviewer
  - { "reviewer -> dev-backend": { when: changes_requested } }

gates:
  - after: tech-lead           # esperar aprobación de la persona después del tech lead
  - after: reviewer            # también vale entre roles de entrega (stage: publish)

limits:
  max_cost_usd: 5            # se acepta por compatibilidad, pero ya no frena nada (frenan max_steps y el tope del frente del proyecto)
  max_attempts_per_task: 3
  max_parallel: 3
  max_steps: 150
  max_tokens: 30000000       # tope de consumo de la sesión, en tokens; al llegar se detiene (sin esto: sin tope)
  review_other_tool: true    # quien revisa una tarea usa otra herramienta que quien la hizo, si tiene otra
  idle_minutes: 10
  step_minutes: 30           # tope de un paso (si no: 30); pasado, sigue una vez la misma y después otra herramienta
  ask_person: true

mcp:
  context7: { command: npx, args: ["-y", "@upstash/context7-mcp"] }
  notion:   { url: "https://mcp.notion.com/mcp", auth: oauth }
  github:   { command: npx, args: [...], env: { GITHUB_TOKEN: "${GITHUB_TOKEN}" } }

verify: { command: "mvn -q test", timeout_min: 15 }
failover: auto                 # auto: seguir con otra herramienta | off: esperar
versioning: git                # git | carpeta
workspace: project             # project | worktrees
run_branch: true               # cada sesión en su rama feature/<id>
ollama: { url: "http://localhost:11434", model: qwen3:8b }   # opcional
```

Reglas que valida `normalizeTeam` (los errores salen juntos en un `TeamSpecError`):

- `version: 1`, `name` obligatorio, `roles` es un mapa `id → configuración` con ids en kebab-case (`persona` está
  reservado), `tool` dentro de `TOOLS` (las seis con adaptador propio, `ollama` y las del catálogo que pueden correr
  pasos), `replicas` entre 1 y 8.
- Todo lo que un rol `consumes` lo tiene que `produces` otro rol.
- `flow` acepta `"a -> b"` o `{ "a -> b": { when: <condición> } }`; los roles tienen que existir.
- Los nombres de `mcp:` en minúsculas; cada servidor tiene `command` **o** `url`, no ambos.
- Los secretos se escriben como `${VARIABLE}`: nunca el valor (ver [11](11-seguridad-y-secretos.md)).
- `tool: ollama` es el formato viejo: se convierte a OpenCode con `model: ollama/<modelo>`.
- `auth` de un servidor MCP: `oauth` (login desde Integraciones → Conectar) o `tool` (cada herramienta inicia sesión por
  su cuenta, ej. Figma); solo para servidores con `url`. También acepta `headers`.
- Rol: en la pantalla no hay agente base ni herencias: cada agente tiene sus instrucciones (`prompt`) y sus skills, rules y plantillas. Al abrir un rol con `base:` el panel le copia las instrucciones de ese agente del pack y lo que el pack le asigna, y al guardar escribe todo en el rol, sin `base:` y con `inherit: false` (`draftFromEditor`, `fromPack` y `packAssigned` en `panel/src/lib/team-draft.ts`). El motor sigue entendiendo `base:` e `inherit` (los equipos de los packs y los de antes): `base:` suma las instrucciones de ese agente y, sin `inherit: false`, lo que el pack le asigna. Si las instrucciones del rol empiezan con un título (`# …`), van tal cual en el agente generado. `description` es opcional; sin
  `access`, es `write` si produce `code` y `read-only` si no.
- Al guardar desde la app, el camino de vuelta de un rol que revisa a otro (`{ "a -> b": { when: changes_requested } }`) se conserva también entre roles de planificación y de cierre (en `draftToYaml`), como el del Scrum Master al Product Owner en el equipo scrum. Antes se perdía, y el revisor solo podía preguntar (una consulta no modifica nada): terminaba pidiéndole a la persona que aplicara los cambios.
- `verify` y `ollama` aceptan también un texto solo (`verify: "mvn -q test"`, `ollama: "http://localhost:11434"`).

## Varios equipos en un proyecto ([`src/team/build.mjs`](../../../engine/src/team/build.mjs))

| Dónde | Qué |
|-------|-----|
| `team.yaml` (raíz del proyecto) | El equipo **predeterminado** |
| `.opensoma/equipos/<nombre>.yaml` | Los demás equipos instalados |

Funciones:

- `listTeams(projectRoot)` → todos: primero el predeterminado y después los demás por nombre.
- `loadTeam(projectRoot, name?)` → carga y normaliza. En los equipos **no** predeterminados cada rol recibe
  `agentKey: team-<equipo>-<rol>`, así sus agentes no pisan a los del predeterminado (`team-<rol>`).
  `render.mjs → agentName(role) = role.agentKey ?? "team-" + role.id`.
- `installTeam(projectRoot, yamlText, { asDefault })` → guarda uno nuevo sin reemplazar a nadie (si el nombre ya
  existe, le suma `-2`, `-3`…; si el proyecto no tenía equipo, queda como predeterminado). Lo usan "Armar con IA"
  (`engine/src/architect/`) y los equipos listos de los packs (`installPackTeam`). Importar un equipo compartido
  (`share.mjs → importTeam`) es distinto: reemplaza el predeterminado y deja el anterior en
  `.opensoma/team.backup-<fecha>.yaml`.
- `setDefaultTeam`, `removeTeam` → el panel no deja cambiar el predeterminado mientras una sesión trabaja (409).
- `loadRunTeam(projectRoot, state)` → el equipo de una sesión con los cambios de herramienta o modelo hechos solo para
  ella (`runRoleOverrides` los lee de `.opensoma/runs/<id>/roles.json`; `applyRoleOverrides` los aplica sin tocar
  `team.yaml`). Al retomarla, `buildTeam` los recibe en `runOverrides` para compilar el agente de la herramienta nueva.
- `buildTeam(projectRoot)` compila **todos** los equipos y escribe `.opensoma/team.lock.json` con lo generado.

## Compilar el equipo (`buildTeam`)

Lo hace la app al guardar el equipo (Armar equipo → Guardar y generar agentes), al importar o editar un pack, al
instalar, elegir o eliminar un equipo, al guardar una plantilla, al instalar una propuesta de Armar con IA, al retomar
una sesión y antes de cada sesión (el ejecutor interno, `preflight`).

```
team.yaml ─▶ normalizeTeam ─▶ compileTeam(team, ctx) ─▶ { files, merges, warnings } ─▶ disco
```

- `ctx` (de `projectContext`) da acceso a la biblioteca: `baseBody(agente)`, `skillContent(skill)`,
  `skillFiles(skill)`, `libraryRel()`, reglas, plantillas y *training bindings* de los packs.
- `resolveRole(role, ctx)` junta lo del rol + lo heredado de `base` + lo que los packs asignan a ese agente
  (si `inherit` no es `false`) y avisa lo que falta.
- `renderRoleInstructions(team, role, …)` arma el Markdown de instrucciones del rol: su lugar en el equipo, con quién
  habla, el protocolo `RESULTADO`, skills con su checklist, reglas y plantillas.
- `files`: archivos a escribir enteros (llevan la marca `GENERATED_MARK`).
- **Lo que no coincide no frena nada.** Si un archivo a generar ya existe y no está en `team.lock.json` (lo escribió
  otra versión de opensoma, o algo ajeno) o se editó después de generarlo, `buildTeam` guarda una copia en
  `.opensoma/respaldo/<fecha>/<ruta>` y lo vuelve a generar (`result.backedUp`, `result.backupDir`). Igual con un
  generado que ya no corresponde y se editó (copia y se borra) y con un JSON compartido roto (copia y se arma de nuevo).
  Así la app y las sesiones nunca quedan frenadas por "team build tiene conflictos". Con `backupConflicts: false`
  muestra el conflicto y no toca nada (con `force`, pisa sin copia).
- **Un armado por vez.** El panel, opensoma y la sesión pueden armar el equipo al mismo tiempo (por ejemplo, cuando
  opensoma actualiza el panel justo mientras arranca una sesión). Sin orden, el que termina último escribe el registro
  sin lo que anotó el otro y la sesión siguiente ve agentes "que no generó opensoma". `acquireBuildLock` usa
  `.opensoma/build.lock` (con el PID): los demás esperan; un candado de un proceso que ya no existe, del mismo proceso
  o de más de 3 minutos se toma; si en 60 s no se libera, se sigue igual. El registro se escribe a un temporal y se
  renombra, para que un corte no lo deje roto.
- `merges`: cambios a archivos que también son de la persona (`opencode.json`, `.mcp.json`, `.cursor/mcp.json` y el
  archivo de MCP de cada herramienta del catálogo, ej. `.gemini/settings.json`): se aplica una función sobre el JSON
  existente en vez de reemplazarlo.
- `SOMA_GITIGNORE` / `ensureGitignore`: lo de opensoma y de los agentes que no va al repositorio. Se anota en
  `.git/info/exclude` (local, no se sube), no en el `.gitignore`; si el `.gitignore` tenía el bloque de versiones
  anteriores, se lo saca.

## Crear, validar y compartir

Todo desde la app: Armar equipo (crea y edita `team.yaml`; valida al guardar), Armar con IA, los equipos de los packs
y Exportar / Importar equipo (`share.mjs`).
