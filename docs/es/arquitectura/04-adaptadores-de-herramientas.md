# 04 · Adaptadores de herramientas

opensoma no habla con modelos: **maneja herramientas de línea de comandos** (Claude Code, Codex, Cursor, OpenCode,
Kiro, GitHub Copilot). Cada una tiene su propio formato de agentes, su forma de recibir servidores MCP, sus flags para
correr sin nadie que apruebe y su propio formato de salida. El **adaptador** es el código que traduce entre el modelo
común de opensoma y esa herramienta.

## Las dos mitades de un adaptador

| Mitad | Archivo | Cuándo corre | Qué hace |
|-------|---------|--------------|----------|
| **Compilación** | [`src/team/adapters.mjs`](../../../engine/src/team/adapters.mjs) | Al guardar el equipo, al importar un pack y antes de cada sesión | Escribe los agentes, skills y MCP en la carpeta propia de la herramienta |
| **Ejecución** | [`src/run/runners.mjs`](../../../engine/src/run/runners.mjs) | En cada paso de una sesión, chat o consola | Ubica el ejecutable, arma los argumentos, lo lanza y lee su salida |

```
team.yaml ──compileTeam──▶ compile<Herramienta>(team, ctx, files, merges)  ──▶ .<herramienta>/agents/team-<rol>.*
                                                                               .<herramienta>/skills/<skill>/SKILL.md
                                                                               config MCP de la herramienta

paso del motor ──runStep(step)──▶ EXECUTABLES[tool]()      → ruta del ejecutable
                                  BUILDERS[tool](step, msg) → { args, parse, activity, env? }
                                  exec(exe, args)           → stdout JSON por línea
                                  activity(ev)              → vista en vivo
                                  parse(stdout)             → { text, costUsd, isError, error, credits? }
```

## Las herramientas de hoy

| Id | Ejecutable | Agentes del equipo | Skills | MCP del paso | Salida que se lee | Sesión para retomar |
|----|-----------|--------------------|--------|--------------|-------------------|---------------------|
| `claude-code` | `claude` | `.claude/agents/team-<rol>.md` | `.claude/skills/` | `--mcp-config <paso>/claude-mcp.json --strict-mcp-config` | `--output-format stream-json --verbose` | `--session-id` elegido de antemano / `--resume` |
| `codex` | `codex` | `.codex/agents/` (sin `--agent`: el paso indica dónde leerlo) | `.agents/skills/` | `-c mcp_servers.<n>=…` (TOML en línea) | `exec --json` | `exec resume <id>` |
| `cursor` | `cursor-agent` / `agent` | `.cursor/agents/` (+ `.cursor/mcp.json`) | `.cursor/skills/` | plugin del paso `--plugin-dir` con `mcp.json` | `-p --output-format stream-json` | `--resume` |
| `opencode` | `opencode` | `.opencode/agents/` + `opencode.json` | `.opencode/skills/` | `opencode.json` (merge) | `run --format json` | `--session` |
| `kiro` | `kiro-cli` | `.kiro/agents/team-<rol>.json` (prompt, tools y MCP adentro) | `.kiro/skills/` | dentro del agente | `chat --no-interactive --output-format stream-json` | `--resume-id` |
| `copilot` | `copilot` | `.github/agents/team-<rol>.agent.md` | `.github/skills/` | `--additional-mcp-config @<paso>/copilot-mcp.json` | `-p --output-format json` | `--session-id` elegido de antemano / `--resume` |
| `ollama` | (OpenCode) | los de OpenCode | | | igual que OpenCode, costo 0 | `--session` |

`ollama` no es una herramienta aparte: es OpenCode (o Codex / Claude Code) con `model: ollama/<modelo>`
(`LOCAL_MODEL_TOOLS`). Para Claude Code se apunta `ANTHROPIC_BASE_URL` al servidor de Ollama (experimental).

### Cómo se respetan los permisos de cada rol

| Herramienta | `access: write` | `access: read-only` |
|-------------|-----------------|---------------------|
| Claude Code | `--dangerously-skip-permissions` (dentro del worktree) | `--allowedTools Read,Glob,Grep,mcp__<tablero>` |
| Codex | `--sandbox workspace-write` + `network_access=true`, `approval_policy="never"`; **roles de entrega** (`stage: publish`, el paso trae `delivery: true`) y **roles que usan contenedores** (Docker, Podman, Kubernetes: el paso trae `hostAccess: true`, ver `needsHostAccess` en `engine.mjs`): `--sandbox danger-full-access` (`codexSandboxArgs`) | `--sandbox read-only` |
| Cursor | `--force` | `--force --mode ask` |
| OpenCode | `--auto` | sin `--auto` |
| Kiro | tools `read, write, shell` en el agente | tool `read` |
| Copilot | `--allow-all-tools` | `--allow-all-tools --deny-tool shell --deny-tool write` |

Por qué la entrega de Codex va sin sandbox: con el proyecto en una subcarpeta del repositorio, el sandbox no deja
escribir el `.git` (`FETCH_HEAD: Permission denied`), y en Windows tampoco deja a git abrir sus canales (`couldn't create
signal pipe, Win32 error 5`): sin eso no hay fetch, commit ni push. Es el mismo nivel de permiso que ya tienen los
roles de escritura en Claude Code y Cursor, y solo para los roles de entrega (el paso recibe `delivery: true`).
Lo mismo pasa con los contenedores: el sandbox no deja llegar al daemon de Docker, así que un rol de escritura que los
necesita (`hostAccess`) también corre sin sandbox.

Siempre está el **tablero** (servidor MCP `opensoma mcp`) más los servidores `mcp:` asignados al rol, y nada más.

**Integraciones con login (OAuth) en cada herramienta** — verificado con Notion real (búsqueda de solo lectura,
rol `access: read-only`), por el mismo camino que una sesión (`buildTeam` + `runStep`):

| Herramienta | Cómo recibe el acceso | Resultado |
|-------------|-----------------------|-----------|
| Claude Code | `--mcp-config` del paso, encabezado `Bearer ${OPENSOMA_OAUTH_<N>}`; en solo lectura `--allowedTools` incluye `mcp__<nombre>` (`claudeReadOnlyTools`) | ✅ |
| Codex | `-c mcp_servers.<n>={ url, bearer_token_env_var }` | ✅ |
| Cursor | plugin del paso (`--plugin-dir`), `${env:…}`; dirección distinta si un plugin de Cursor usa la misma | ✅ |
| OpenCode (y Ollama) | `opencode.json` con `{env:…}` | ✅ |
| Kiro | dentro del agente `.kiro/agents/team-<rol>.json` | ✅ |
| GitHub Copilot | `--additional-mcp-config` del paso | ✅ |

Para repetir la prueba, el token va **solo** en el entorno del proceso (como en el motor) y nunca se imprime.
Ojo: si se lanza Cursor desde Git Bash, los hooks globales de Cursor que instalan otras aplicaciones pueden correr con
bash y bloquear sus herramientas; desde opensoma (o PowerShell) no pasa.

**Cursor y sus plugins:** Cursor junta los servidores MCP remotos **por dirección**. Si la persona tiene instalado un
plugin de Cursor del mismo servicio (por ejemplo "Notion Workspace", con `https://mcp.notion.com/mcp` y sin el acceso
de opensoma), Cursor descarta el de opensoma y el agente ve el servicio "sin autenticar". Por eso `cursorServer`
revisa `~/.cursor/plugins/**/mcp.json` (`cursorPluginUrls`) y, si la dirección coincide, le agrega `?cliente=opensoma`
(`distinctFromCursorPlugins`; el servidor lo ignora). El prompt le indica al agente que use `plugin-opensoma-<nombre>`.

## Contratos

### Compilación

```js
// src/team/adapters.mjs
function compileMiHerramienta(team, ctx, files, merges) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "mi-herramienta")) {       // roles que la usan (también de respaldo)
    const { skills, rules, templates } = resolveRole(role, ctx); // lo propio + lo heredado + packs
    skills.forEach((s) => skillsNeeded.add(s));
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill del proyecto: \`.mi-herramienta/skills/${s}/SKILL.md\`)`,
      skills, skillChecklist: (s) => ctx.skillContent(s), templates, rules,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
    });
    files.push({
      path: `.mi-herramienta/agents/${agentName(role)}.md`,    // agentName respeta agentKey (varios equipos)
      content: frontmatter({ name: agentName(role), description: roleDescription(team, role) },
                           `<!-- ${GENERATED_MARK} -->\n\n${body}`),
    });
  }
  for (const s of skillsNeeded) files.push({ path: `.mi-herramienta/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
  // Archivos que también son de la persona: merge, no reemplazo
  // merges.push({ path: "mi-config.json", apply: (doc) => ({ ...doc, ... }) });
}
```

- `files`: `{ path, content }` relativos al proyecto. Llevan `GENERATED_MARK` y quedan anotados en `team.lock.json`,
  así `buildTeam` sabe que son suyos. Si un archivo ya existía y no lo generó opensoma, o alguien lo editó después,
  guarda una copia en `.opensoma/respaldo/` y lo vuelve a generar (con `backupConflicts: false` lo deja como conflicto;
  con `force` lo pisa sin copia). Borra los que ya no van.
- `merges`: `{ path, apply(doc) → doc | undefined }` sobre JSON existente.
- Secretos: nunca el valor. Las referencias `${VAR}` se traducen al formato de la herramienta (`envRef`: Claude
  `${VAR}`, OpenCode `{env:VAR}`, Cursor `${env:VAR}`). `auth: oauth` se resuelve con `withOAuthHeader`.
- De respaldo: `rolesFor` incluye los roles cuya cadena (`toolChain`) contiene la herramienta, con el modelo
  automático (el modelo elegido es de la herramienta principal).

### Ejecución

```js
// src/run/runners.mjs
const EXECUTABLES = {
  "mi-herramienta": () => findExecutable("mi-cli", [/* rutas de instalación conocidas */]),
};

const BUILDERS = {
  "mi-herramienta": (step, message) => {
    const args = ["run", "--json", ...agentArgs(step)];               // --agent team-<rol> si es un paso de rol
    if (step.access === "write") args.push("--yes");                  // sin nadie que apruebe
    if (step.model && step.model !== "auto") args.push("--model", step.model);
    if (step.resumeSession) args.push("--resume", step.resumeSession); // tomar el control / devolver
    args.push(message);                                               // orden corta: "Leé el archivo <prompt.md>…"
    return { args, parse: parseMiHerramienta, activity: miHerramientaActivity };
    // opcional: env: { VARIABLE: "valor" } solo para este proceso
  },
};

/** stdout completo → respuesta final. */
export function parseMiHerramienta(stdout) {
  // { text, costUsd: number|null, isError: boolean, error?: string, credits?: number|null }
}

/** Un evento JSON de la salida → actividad en vivo. */
export function miHerramientaActivity(ev) {
  // [{ kind: "tool", text: "Edit src/App.java" }, { kind: "text", text: "Listo, ahora…" }]
}
```

Lo que recibe `step` está documentado en el typedef `Step` de `runners.mjs` (tool, agent, roleId, prompt, promptFile,
cwd, boardRoot, model, access, delivery, budgetUsd, timeoutMs, idleMs, logFile, onActivity, images, readDirs,
webSearch, mcp, stepDir, onHandoff).

`runStep` devuelve **siempre** el mismo contrato, sea cual sea la herramienta:

```js
{ ok, text, costUsd, credits, sessionId, resumed, skillsRead, durationMs, exitCode, idle, timedOut, consoleStorm, error }
```

`sessionId`: la sesión de la herramienta (para retomarla); `resumed`: el paso retomó una sesión anterior; `timedOut`:
se cortó por el tope de tiempo; `consoleStorm`: lo cortó el guardián de consolas.

Reglas importantes:

- **El prompt va en un archivo** (`prompt.md`) y al agente se le pasa una orden corta que lo referencia: en Windows
  la línea de comandos vía `cmd.exe` se corta en 8191 caracteres.
- **Una línea JSON por evento.** La vista en vivo, el id de sesión (`sessionFrom`) y la detección de cuelgues
  (`idleMs`) dependen de que la herramienta escriba mientras trabaja. Si solo tiene salida al final, el vigilante
  la va a cortar por "colgada".
- **El evento final.** Si la herramienta avisa con un evento que ya entregó su respuesta (`result` en Claude Code y
  Cursor, `turn.completed` en Codex), sumalo a `FINAL_EVENT` en `runners.mjs`: después de ese evento el paso vale
  aunque el programa no se cierre (se espera 30 s y se lo cierra), y no se lo corta por colgado.
- **Sin interacción.** Ningún flag puede dejar a la herramienta esperando una aprobación: no hay nadie para darla.
- **Nunca por shell.** `exec` usa `spawn` con `windowsHide`; los `.cmd` de npm se lanzan con `spawn-safe.mjs`, que
  escapa cada argumento. No construyas comandos concatenando texto.
- Si la herramienta no tiene `--agent`, el paso empieza con `roleHint(step, ".mi-herramienta/agents")` ("tus
  instrucciones de rol están en…").

## Catálogo y adaptador genérico

[`src/tools/catalog.mjs`](../../../engine/src/tools/catalog.mjs) lista **todos** los agentes que soporta opensoma (38: los
de la tabla de arriba y Gemini CLI, Antigravity, Droid, Qwen Code, CodeBuddy, Qoder, OpenClaude, Amp, Auggie, Junie, Cline,
Goose, Crush, Kilo Code, Continue, Kimi, Mistral Vibe, Grok, Pi, oh-my-pi, Hermes, Devin, Rovo Dev, Codebuff,
Freebuff, Command Code, Autohand, MiMo, ZCode, DeepSeek, Muse). Cada entrada tiene nombre, empresa, color y letras
(el ícono cuando no hay logo), ejecutable, cómo se instala (`installUnix` para macOS y Linux cuando el comando
de `install` es de PowerShell: al cargarse el catálogo, fuera de Windows `install` ya trae ese), documentación, cómo se inicia sesión y una nota si hay
algo importante (términos de uso, planes). Lo leen el motor, el panel (`panel/src/lib/tools.ts`) y opensoma.

| `status` | Qué significa | Dónde se usa |
|----------|---------------|--------------|
| `verificado` | Probado en sesiones reales: las de adaptador propio (tabla de arriba) y, con el genérico, Kilo Code y Qoder | Todo |
| `experimental` | Descripta en el catálogo según su documentación, **sin probar todavía** en opensoma | Roles de un equipo, chat, agente por defecto, consola |
| `consola` | Sin modo documentado para trabajar sin intervención | Solo Consolas (interactiva) |

Las experimentales las corre el **adaptador genérico**, que se arma con la descripción `headless` / `mcp` de cada una:

- Compilación (`compileGeneric` en `adapters.mjs`): instrucciones de cada rol en `.agents/opensoma/team-<rol>.md`,
  skills en `.agents/skills/` y, si la herramienta lee MCP de un archivo del proyecto (`mcp.file`, ej.
  `.gemini/settings.json`), el tablero y las integraciones ahí. Si no recibe MCP, avisa en los roles que lo necesitan.
- Ejecución (`genericBuilder` en `runners.mjs`): `{prompt}` en sus argumentos con el aviso del rol, los flags de
  escritura o solo lectura (si no tiene modo de solo lectura, se le pide en la orden), modelo, sesión para retomar y
  el MCP por paso cuando lo acepta en formato de Claude Code (`mcp.arg`). Si la herramienta no completa las
  referencias `{env:…}` en los encabezados de un MCP remoto (Kilo 7.8: Notion quedaba sin acceso y el agente no veía
  sus herramientas), `mcp.contentEnv` nombra la variable de configuración que lee (`KILO_CONFIG_CONTENT`; MiMo Code,
  otra variante de OpenCode, `MIMOCODE_CONFIG_CONTENT` con `mimocode.json` del proyecto): los
  remotos del rol van ahí con la clave ya completada (`remoteMcpContent`), en la memoria del proceso y nunca en un
  archivo. Si no acepta archivo por paso ni lee un JSON del proyecto, `mcp.env` + `format: "vibe"` arma la lista
  de servidores (tablero + los del rol, claves completadas) en esa variable del proceso (`vibeMcpServers`, Mistral
  Vibe con `VIBE_MCP_SERVERS`). Para probar si una herramienta ve un MCP: su `mcp list` en una carpeta temporal, o
  preguntarle al agente qué herramientas tiene (más confiable: `agy mcp list` solo muestra los globales y `qwen mcp
  list` marca los del proyecto como "Pending approval", y las dos los cargan igual al correr el paso).
- **Solo lectura con MCP:** muchas herramientas, en su modo "plan", rechazan también las herramientas MCP (sin nadie
  que apruebe en modo sin intervención), y el rol se queda sin tablero. Si la herramienta acepta una configuración
  solo para esa corrida, el modo plan va con el permiso del MCP y nada más (Antigravity: `--settings` con
  `permissions.allow: ["mcp(*)"]`). Si no, `readOnly: null`: aprobación automática y el pedido en la orden (Qwen Code
  —además sus MCP del proyecto quedan pendientes de aprobación fuera de yolo—, Mistral Vibe, Qoder, Kilo).
- Lectura (`parseGeneric`, `genericActivity`): busca la respuesta en los campos más comunes (`result`, `response`,
  `text`…), junta los mensajes del asistente si hace falta (también si la salida es un arreglo con la conversación
  entera, como Mistral Vibe), o toma la salida tal cual (`output: "text"`).
- La sesión (login) la maneja cada herramienta: opensoma solo sabe si está instalada.
- Cuenta (opcional, `account` en el catálogo): con qué cuenta está, para mostrarla en opensoma. Sale de una clave
  cargada (`secret`), de la salida de un comando (`args` + `pattern`, ej. `kilo profile`) o de un JSON sin
  credenciales (`file` + `key`). Las de adaptador propio la devuelven en su chequeo de sesión (`*Login()` →
  `account`). Única excepción a "no tocar credenciales": Codex no dice la cuenta, y se toman el correo y el plan de
  la parte pública del id_token de `~/.codex/auth.json` (`codexAccount`; los tokens no se usan, guardan ni muestran).
  Si una herramienta no la dice (OpenCode, CodeBuddy), no se muestra. Si el comando tarda (Qoder: ~20 s en
  `qodercli status`), `timeoutMs` alarga la espera y `cacheMinutes` la recuerda ese rato en
  `~/.opensoma/cuentas-lentas.json`, para no demorar cada vez la pantalla de herramientas.

**Sumar una herramienta** = una entrada en el catálogo. Eso alcanza para que aparezca en la pantalla de inicio de
opensoma, en Consolas y, si tiene `headless`, como herramienta de un rol. Probala en una carpeta de prueba: el registro
de cada paso guarda el comando exacto para ajustar los flags. Cuando una experimental se usa en serio y necesita algo
propio (chequeo de sesión, lectura de consumo, respaldo por plan agotado), pasa a adaptador propio con el checklist
de abajo y su `status` a `verificado`.

## Cómo pasar una herramienta a adaptador propio (checklist)

Ejemplo: `gemini` (Gemini CLI, hoy experimental). Los flags concretos salen de la ayuda de la herramienta
(`gemini --help`): **probalos a mano en una carpeta de prueba** antes de escribirlos. Sacala de `GENERIC_TOOL_IDS`
sumándola a `NATIVE_TOOL_IDS` en el catálogo.

### 1. Motor (obligatorio)

| # | Archivo | Qué agregar |
|---|---------|-------------|
| 1 | `src/team/spec.mjs` | El id en `TOOLS`; dónde va en `FAILOVER_ORDER`; si acepta Ollama, en `LOCAL_MODEL_TOOLS` |
| 2 | `src/team/adapters.mjs` | `compileGemini(team, ctx, files, merges)` y su llamada en `compileTeam` (`if (tools.has("gemini")) …`) |
| 3 | `src/run/runners.mjs` | `EXECUTABLES.gemini`, `BUILDERS.gemini`, `parseGemini`, `geminiActivity`; `geminiLogin()` (¿tiene sesión?) y sumarla en `usableTools()` |
| 4 | `src/run/git.mjs` → `TOOL_CONFIG_PATHS`, `src/run/engine.mjs` → `syncToolConfig` (la llama `prepareWorktree`; tiene su propia lista de carpetas a copiar) | La carpeta de configuración (`.gemini`): se copia a los worktrees y no cuenta como "cambio del equipo". `TOOL_CONFIG_PATHS` es la única lista: de ella salen lo que queda fuera de los commits, de la pestaña Cambios (`revision.mjs`) y de las versiones sin git (`workspace/versions.mjs`) |
| 5 | `src/team/build.mjs` → `SOMA_GITIGNORE` | Lo generado (`.gemini/agents/`, `.gemini/skills/`). Los archivos de MCP del catálogo se suman solos. La prueba `test/gitignore.test.mjs` (guardia) compila un equipo con todas las herramientas y falla si algún archivo generado no queda en el `.gitignore` o entra en un commit. Lo que ya estaba commiteado lo saca `untrackSomaFiles` al arrancar cada sesión |
| 6 | `src/run/doctor.mjs` | `NAMES`, `INSTALL_WINDOWS` e `INSTALL` (cómo se instala; `INSTALL` pisa el comando para macOS y Linux cuando el de Windows es de PowerShell), `LOGIN` (`check` + `fix`), `COMMANDS`, `DOCS`; y en `src/runner/run.mjs` el texto de instalación del preflight (`hints`) |
| 7 | `src/run/limits.mjs` | `LOGIN_HINT`; revisar que `LIMIT_TEXT` / `AUTH_TEXT` reconozcan sus mensajes de "sin uso" y "sin sesión" (para que funcione el respaldo) |
| 8 | `src/lib/tool-models.mjs` | Cómo listar sus modelos (`listModels`) |
| 9 | `src/run/observability.mjs` | `TOOL_CAPABILITIES.gemini`, la rama en `extractConsumption` y `toolFromLog` (ver [10](10-observabilidad.md)) |
| 10 | `src/run/handoff.mjs` | `HANDOFF_TOOLS` y el caso en `interactiveCommand` (comando interactivo que retoma la sesión) |
| 11 | `src/run/tool-chat.mjs` (`VERIFIED_CHAT_TOOLS`; `CHAT_TOOLS` y `TOOL_NAMES` salen de ahí y del catálogo), `src/run/tool-console.mjs` (`LOGIN_TOOLS` y el caso en `consoleCommand`), `src/lib/preferences.mjs` (`DEFAULT_AGENT_TOOLS`) | Chat directo, consola y "agente por defecto" |
| 12 | `src/run/usage.mjs` | Solo si informa cuánto queda del plan |

### 2. Panel ([`panel/`](../../../panel))

| Archivo | Qué |
|---------|-----|
| `src/types/run.ts` (`Tool`), `src/types/team.ts` (`ToolId`) | El id en los tipos (aceptan cualquier id del catálogo) |
| `src/lib/tools.ts` | Nombres, colores y letras desde el catálogo (no hace falta tocarlo) |
| `src/components/runs/run-parts.tsx` (`TOOL_CLASS`), `src/components/runs/ToolIcon.tsx` (`LOGOS`) | Color de la etiqueta y logo (sin logo: sus letras) |
| `public/tools/gemini.svg` (y `-light/-dark` si cambia por tema) | Ícono (ver `public/tools/README.md`) |
| `src/components/team/TeamEditor.tsx` (`TOOLS`, `TOOL_NAMES`, instalación, `FAILOVER_ORDER`), `ModelPicker.tsx`, `ToolsPage.tsx` | Editor del equipo y página de herramientas |
| `src/lib/fs/team-fs.ts` (`TOOL_IDS`), `src/lib/team-draft.ts` | Detección y borradores de equipo |
| `src/app/api/agent-chats/route.ts`, `api/tools/models`, `api/tools/limits` | Validación de las APIs |
| `src/components/observability/ObservabilityPage.tsx` | Nombre en la observabilidad |

### 3. opensoma y celular

| Archivo | Qué |
|---------|-----|
| `desktop/main.cjs` → `TOOL_LOGOS`, `desktop/ui/tools/gemini.svg` | Logo en la pantalla de inicio (nombre, empresa y estado salen del catálogo) |
| `desktop/lib/agents.mjs` | Si el estado/modelos necesitan algo especial |
| `mobile/app/assets/tools/generate.mjs` (genera `gemini.png`, `tool-icons.ts` y `tool-catalog.ts` desde `desktop/ui/tools` y el catálogo); `theme.ts` solo si querés un diseño propio | App del celular |

### 4. Pruebas

Copiá el estilo de `engine/test/kiro.test.mjs`, `test/codex.test.mjs` o `test/copilot.test.mjs`:

- `compileTeam` genera los archivos esperados (agente, skills, MCP) para un rol de escritura y uno de solo lectura.
- `BUILDERS` arma los flags correctos según `access`, `model`, `resumeSession` (se exportan helpers para probarlos).
- `parse*` y `*Activity` con **salidas reales** (sin secretos) escritas en la misma prueba, como en `kiro.test.mjs`.
- `extractConsumption("gemini", …)` en `test/observability.test.mjs`.

### 5. Prueba real

En una **copia** del proyecto (nunca el de trabajo), abierta en opensoma: guardá el equipo con un rol en la herramienta
nueva, **Revisar que esté todo listo** y una sesión corta. Revisá `steps/NNN/output.log`: ahí está el comando exacto y toda la salida.

### 6. Si la herramienta tiene sandbox (como Codex)

Algunas herramientas encierran al agente en una "caja" (sandbox) que solo lo deja escribir en la carpeta donde
trabaja. Codex lo hace; Claude Code y Cursor, en los roles que escriben, no. Si la nueva tiene sandbox, revisá esto:

| Qué puede fallar | Por qué | Qué hace opensoma con Codex |
|------------------|---------|-----------------------------|
| **Publicar** (fetch, commit, push, abrir el PR) | El proyecto suele ser una **subcarpeta** del repositorio (un monorepo: `servicios/usuarios`), y el `.git` queda más arriba, **fuera** de la caja: `cannot open '.git/FETCH_HEAD': Permission denied`, `index.lock: Permission denied` | Los roles de **entrega** (`stage: publish`) corren **sin sandbox**: el paso trae `delivery: true` (lo pone el motor) y `codexSandboxArgs` elige `danger-full-access` |
| git en **Windows** | Aunque se agregue el `.git` a la caja (`--add-dir`), el sandbox de Windows no deja a git abrir sus canales internos: `couldn't create signal pipe, Win32 error 5` → no hay fetch ni push | Lo mismo: la entrega va sin sandbox. Agregar el `.git` alcanza para un commit, no para publicar |
| La **red** (Maven, npm, APIs) | Muchos sandbox la cortan por defecto | Los roles que escriben llevan `sandbox_workspace_write.network_access=true` |
| Rutas cortas de Windows (`C:\Users\PC-LAP~1\…`) | El sandbox de Windows no las acepta | Se pasa la ruta real (`longPath`) |
| Servidores MCP de **npx** (`npx -y @playwright/mcp…`) | Codex los arranca dentro de su sandbox y npx no llega a bajar el paquete: el rol se queda **sin esas herramientas, sin error** (probado en Windows con `npx`, `cmd /c npx` y `node npx-cli.js`) | `preinstalledNpx` (`src/lib/mcp-npx.mjs`): opensoma instala el paquete una vez en `~/.opensoma/mcp-npx` y le pasa `node <bin>`. Versión fija: no se reinstala; sin versión, cada 7 días. Claude Code y Cursor andan con `npx` |

Reglas para la herramienta nueva:

1. **Usá `step.delivery`** en su `BUILDERS`: los roles de entrega necesitan git y red completos. Darles el mismo
   permiso que ya tienen los roles de escritura de Claude Code y Cursor; **el resto de los roles sigue en su caja**.
2. **Una entrega de solo lectura no gana permisos** (`access: read-only` manda sobre `delivery`).
3. Hacé una función exportada que arme los flags del sandbox (como `codexSandboxArgs`) y probala en `engine/test/`.

**Cómo probarlo de verdad** (lo que reprodujo el problema de Codex):

- Armá un repositorio de prueba con el proyecto en una **subcarpeta** (`repo/services/svc`) y un remoto local
  (`git init --bare`) para poder hacer push sin tocar GitHub.
- Ponelo **fuera de la carpeta temporal de Windows** (por ejemplo en `C:\Workspaces\osm-prueba-…`) y borralo al
  terminar: el sandbox de Codex deja escribir en `%TEMP%`, así que ahí todo "anda" y la prueba engaña.
- Corré la herramienta desde **PowerShell** (no Git Bash: algunos hooks globales fallan con bash) y pedile
  `git fetch origin`, un `git commit --allow-empty` y `git push origin main`. Fijate en el remoto si llegó el commit.
- Probalo con los flags de un rol de escritura normal (tiene que quedar en su caja) y con los de entrega (tiene que
  poder publicar).

## Atajos: buscar todo lo que hay que tocar

Todas las listas de herramientas usan los mismos ids. Buscá uno existente y repetí el patrón:

```bash
git grep -n "kiro" -- engine/src panel/src desktop mobile/app/src
```
