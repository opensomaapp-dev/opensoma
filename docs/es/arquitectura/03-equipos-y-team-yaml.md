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

roles:
  - id: tech-lead
    tool: claude-code          # claude-code | codex | cursor | opencode | kiro | copilot
    model: opus                # opcional; "auto" donde la herramienta lo soporta; "ollama/<modelo>" = local
    base: tech-lead            # hereda el agente base de la biblioteca (prompt + skills + reglas)
    stage: plan                # plan | task | close | publish (si falta, se deduce del flujo)
    enabled: false             # desactivado: queda en el equipo pero no trabaja (el flujo se reconecta sin él)
    produces: [tasks]
    access: read-only          # read-only | write
    prompt: |
      Partí la orden en tareas chicas…
  - id: dev-backend
    tool: codex
    fallback: [claude-code, opencode]   # si Codex se queda sin uso o sin sesión
    area: backend              # solo le llegan skills de packs de esa especialidad
    consumes: [tasks]
    access: write
    replicas: 2                # hasta 2 tareas en paralelo con este rol
    skills: [spring-boot]
    rules: [java-style]
    templates: [adr]
    mcp: [context7]
  - id: reviewer
    tool: cursor
    model: auto
    access: read-only
    consult: [tech-lead]       # a quién puede preguntarle

flow:
  - tech-lead -> dev-backend
  - dev-backend -> reviewer
  - { "reviewer -> dev-backend": { when: changes_requested } }

gates:
  - after: tech-lead           # esperar aprobación de la persona después del tech lead
  - after: publicador          # también entre roles de entrega: ej. abrir el PR de la release y, aprobado, mergear

limits:
  max_cost_usd: 5
  max_attempts_per_task: 3
  max_parallel: 3
  max_steps: 150
  idle_minutes: 10
  step_minutes: 30           # tope de un paso (si no: 30 en tareas, 15 el resto); pasado, sigue otra herramienta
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

- `version: 1`, `name` obligatorio, ids de rol únicos, `tool` dentro de `TOOLS`.
- Todo lo que un rol `consumes` lo tiene que `produces` otro rol.
- `flow` acepta `"a -> b"` o `{ "a -> b": { when: <condición> } }`; los roles tienen que existir.
- Los nombres de `mcp:` en minúsculas; cada servidor tiene `command` **o** `url`, no ambos.
- Los secretos se escriben como `${VARIABLE}`: nunca el valor (ver [11](11-seguridad-y-secretos.md)).
- `tool: ollama` es el formato viejo: se convierte a OpenCode con `model: ollama/<modelo>`.

## Varios equipos en un proyecto ([`src/team/build.mjs`](../../../engine/src/team/build.mjs))

| Dónde | Qué |
|-------|-----|
| `team.yaml` (raíz del proyecto) | El equipo **predeterminado** |
| `.opensoma/equipos/<nombre>.yaml` | Los demás equipos instalados |

Funciones:

- `listTeams(projectRoot)` → todos, ordenados por nombre, con cuál es el predeterminado.
- `loadTeam(projectRoot, name?)` → carga y normaliza. En los equipos **no** predeterminados cada rol recibe
  `agentKey: team-<equipo>-<rol>`, así sus agentes no pisan a los del predeterminado (`team-<rol>`).
  `render.mjs → agentName(role) = role.agentKey ?? "team-" + role.id`.
- `installTeam(projectRoot, yamlText, { asDefault })` → guarda uno nuevo (nombre único) sin reemplazar a nadie.
  Lo usa "Armar con IA" (`engine/src/architect/`) y la importación de equipos compartidos (`share.mjs`).
- `setDefaultTeam`, `removeTeam` → el panel no deja cambiar el predeterminado mientras una sesión trabaja (409).
- `buildTeam(projectRoot)` compila **todos** los equipos y escribe `.opensoma/team.lock.json` con lo generado.

## Compilar el equipo (`buildTeam`)

Lo hace la app al guardar el equipo (Armar equipo → Guardar y generar agentes), al importar un pack, al abrir el
proyecto y antes de cada sesión (el ejecutor interno, `preflight`).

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
- `merges`: cambios a archivos que también son de la persona (`opencode.json`, `.mcp.json`, `.cursor/mcp.json`):
  se aplica una función sobre el JSON existente en vez de reemplazarlo.
- `SOMA_GITIGNORE` / `ensureGitignore`: lo generado que no debe ir a git.

## Crear, validar y compartir

Todo desde la app: Armar equipo (crea y edita `team.yaml`; valida al guardar), Armar con IA, los equipos de los packs
y Exportar / Importar equipo (`share.mjs`).
