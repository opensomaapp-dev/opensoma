/**
 * Catálogo de agentes (CLIs de IA) que soporta opensoma.
 *
 * Los seis con adaptador propio y probado (Claude Code, Codex, Cursor, OpenCode, Kiro, Copilot) y Ollama tienen su
 * código en runners.mjs / adapters.mjs. El resto se describe acá —cómo se instala, cómo se corre sin intervención,
 * cómo recibe el MCP— y los corre el adaptador genérico (runners.mjs → genericBuilder, adapters.mjs → compileGeneric).
 *
 * `status`:
 *   - "verificado": probado en sesiones reales (con adaptador propio, o con el genérico como Kilo Code y Qoder).
 *   - "experimental": armado según la documentación de la herramienta, todavía sin probar en opensoma. Funciona en
 *     sesiones, pero puede necesitar ajustes la primera vez (el registro del paso guarda el comando exacto).
 *   - "consola": no tiene un modo documentado para correr sin intervención: se usa desde Consolas (interactiva), no
 *     como rol de una sesión.
 *
 * `headless` (cómo se corre un paso):
 *   - base: argumentos; {prompt} es la orden del paso (corta: "leé el archivo del paso…").
 *   - write / readOnly: lo que se agrega según el acceso del rol (sin nadie que apruebe). readOnly null: la
 *     herramienta no tiene modo de solo lectura que deje usar el MCP: va con los flags de write (si no, rechaza todo
 *     permiso) y la solo lectura se le pide en el prompt.
 *   - model / resume: {model} y {session}. defaultModel: el que se pasa si el rol no elige (o elige auto).
 *   - output: "jsonl" (un evento JSON por línea), "json" (un objeto al final), "text" (la respuesta tal cual) u
 *     "opencode" (derivadas de OpenCode: se leen con su lector).
 * `mcp` (cómo recibe el tablero y las integraciones del rol):
 *   - { arg: ["--mcp-config", "{file}"] }: un archivo por paso, con el formato de Claude Code.
 *   - { file, urlKey }: el archivo del proyecto que lee la herramienta (team build lo completa).
 *     format: "opencode" para las variantes de OpenCode ("mcp" con type local/remote en vez de "mcpServers").
 *   - { env, format: "vibe" }: la lista de servidores va en esa variable del proceso, por paso (Mistral Vibe).
 *   - null: no recibe MCP (sin el tablero no puede crear ni ver tareas: sirve para roles que trabajan tareas).
 * `account` (opcional: con qué cuenta está, para mostrarla en opensoma). Se prueba en este orden:
 *   - secret: si esa clave está cargada en Configuración → Claves, la cuenta es "clave de API".
 *   - args + pattern: corre la herramienta con esos argumentos y toma el primer grupo de la expresión.
 *   - file + key: lee ese JSON (~ = carpeta del usuario) y toma esa propiedad. Nunca un archivo de credenciales.
 *
 * Sin dependencias: lo importan el motor, el panel y opensoma.
 */

/** @typedef {"verificado"|"experimental"|"consola"} ToolStatus */

/**
 * @typedef {object} CatalogTool
 * @property {string} id
 * @property {string} name
 * @property {string} vendor
 * @property {string} color       color de la marca (el ícono de letras cuando no hay logo)
 * @property {string} mark        1-2 letras para ese ícono
 * @property {ToolStatus} status
 * @property {string[]} exec      nombres del ejecutable (el primero que esté en el PATH)
 * @property {string[]} [winPaths]  rutas conocidas en Windows (%APPDATA%, %LOCALAPPDATA%, %USERPROFILE%)
 * @property {string} install     comando de instalación (o dónde ver cómo instalarla)
 * @property {string} [installUnix]  el de macOS y Linux cuando `install` es solo de Windows (PowerShell); en esos
 *   sistemas `install` ya llega resuelto con este (doctor y la app mostraban `irm … | iex` en Ubuntu)
 * @property {string} docs
 * @property {string} login       cómo se inicia sesión
 * @property {string} [note]      algo importante para la persona (términos, planes, limitaciones)
 * @property {object|null} [headless]
 * @property {object|null} [mcp]
 * @property {{ secret?: string, args?: string[], pattern?: string, file?: string, key?: string, timeoutMs?: number, cacheMinutes?: number }} [account]
 *   timeoutMs / cacheMinutes: para las que tardan en decir la cuenta (se espera más y se recuerda ese rato)
 */

/** @type {CatalogTool[]} */
export const CATALOG = [
  // ── Con adaptador propio (verificados) ─────────────────────────────────────
  { id: "claude-code", name: "Claude Code", vendor: "Anthropic", color: "#D97757", mark: "C", status: "verificado", exec: ["claude"], install: "irm https://claude.ai/install.ps1 | iex", installUnix: "curl -fsSL https://claude.ai/install.sh | bash", docs: "https://docs.claude.com/en/docs/claude-code", login: "claude (y /login)" },
  { id: "codex", name: "Codex", vendor: "OpenAI", color: "#7C83FD", mark: "Cx", status: "verificado", exec: ["codex"], install: "npm install -g @openai/codex", docs: "https://developers.openai.com/codex/cli", login: "codex login" },
  { id: "cursor", name: "Cursor", vendor: "Anysphere", color: "#A1A1AA", mark: "Cu", status: "verificado", exec: ["cursor-agent", "agent"], install: "irm 'https://cursor.com/install?win32=true' | iex", installUnix: "curl https://cursor.com/install -fsS | bash", docs: "https://cursor.com/docs/cli/overview", login: "agent login" },
  { id: "opencode", name: "OpenCode", vendor: "Código abierto", color: "#F59E0B", mark: "OC", status: "verificado", exec: ["opencode"], install: "npm install -g opencode-ai", docs: "https://opencode.ai/docs", login: "opencode auth login" },
  { id: "kiro", name: "Kiro", vendor: "Amazon", color: "#A855F7", mark: "K", status: "verificado", exec: ["kiro-cli"], install: "https://kiro.dev/downloads", docs: "https://kiro.dev/docs/cli", login: "kiro-cli login" },
  { id: "copilot", name: "GitHub Copilot", vendor: "GitHub", color: "#3B82F6", mark: "GH", status: "verificado", exec: ["copilot"], install: "npm install -g @github/copilot", docs: "https://docs.github.com/copilot/how-tos/use-copilot-agents/use-copilot-cli", login: "copilot (y /login)" },
  { id: "ollama", name: "Ollama", vendor: "Modelos locales, en tu PC", color: "#22C55E", mark: "Ol", status: "verificado", exec: ["ollama"], install: "https://ollama.com/download", docs: "https://ollama.com", login: "no hace falta" },

  // ── Experimentales: adaptador genérico según la documentación de cada una ──
  {
    id: "gemini",
    name: "Gemini CLI",
    vendor: "Google",
    color: "#4285F4",
    mark: "G",
    status: "experimental",
    exec: ["gemini"],
    winPaths: ["%APPDATA%\\npm\\gemini.cmd"],
    install: "npm install -g @google/gemini-cli",
    docs: "https://geminicli.com/docs/cli/headless",
    login: "Clave de API de Gemini (GEMINI_API_KEY en Configuración → Claves)",
    note: "Desde junio de 2026 no sirve con la cuenta personal de Google (pasó a Antigravity): se usa con una clave de API de Gemini (Google AI Studio).",
    headless: {
      base: ["-p", "{prompt}", "-o", "stream-json", "--skip-trust"],
      write: ["--approval-mode", "yolo"],
      readOnly: ["--approval-mode", "plan"],
      model: ["-m", "{model}"],
      resume: ["-r", "{session}"],
      output: "jsonl",
    },
    mcp: { file: ".gemini/settings.json", urlKey: "httpUrl" },
    // google_accounts.json solo tiene el correo de la cuenta de Google (las credenciales están en otro archivo)
    account: { secret: "GEMINI_API_KEY", file: "~/.gemini/google_accounts.json", key: "active" },
  },
  {
    id: "antigravity",
    name: "Antigravity CLI",
    vendor: "Google",
    color: "#1A73E8",
    mark: "Ag",
    status: "experimental",
    exec: ["agy"],
    winPaths: ["%LOCALAPPDATA%\\agy\\bin\\agy.exe"],
    install: "irm https://antigravity.google/cli/install.ps1 | iex",
    installUnix: "https://antigravity.google/docs/cli/",
    docs: "https://antigravity.google/docs/cli/headless/",
    login: "agy (iniciá sesión una vez en la terminal)",
    note: "Sus términos no permiten usarla desde otras aplicaciones con planes personales (gratis o Google One): usala con un plan de empresa o una clave de API.",
    // Probado con la 1.4.9: lee el MCP de .agents/mcp_config.json del proyecto (agy mcp list solo muestra el global,
    // ~/.gemini/config/mcp_config.json). En --mode plan rechaza las herramientas MCP ("headless mode cannot prompt"):
    // --settings (solo para esa corrida, no se guarda) le permite las del MCP y nada más (probado con el tablero).
    headless: {
      base: ["-p", "{prompt}", "--output-format", "stream-json"],
      write: ["--dangerously-skip-permissions"],
      readOnly: ["--mode", "plan", "--settings", '{"permissions":{"allow":["mcp(*)"]}}'],
      model: ["--model", "{model}"],
      resume: ["--conversation", "{session}"],
      output: "jsonl",
    },
    mcp: { file: ".agents/mcp_config.json", urlKey: "serverUrl" },
  },
  {
    id: "droid",
    name: "Droid",
    vendor: "Factory",
    color: "#F97316",
    mark: "D",
    status: "experimental",
    exec: ["droid"],
    install: "irm https://app.factory.ai/cli/windows | iex",
    installUnix: "https://docs.factory.ai/cli/getting-started/quickstart",
    docs: "https://docs.factory.ai/cli/droid-exec/overview",
    login: "droid (iniciá sesión una vez)",
    headless: {
      base: ["exec", "{prompt}", "--output-format", "json"],
      write: ["--auto", "medium"],
      readOnly: [],
      model: ["-m", "{model}"],
      resume: ["-s", "{session}"],
      output: "json",
    },
    mcp: { file: ".factory/mcp.json", urlKey: "url" },
  },
  {
    id: "qwen",
    name: "Qwen Code",
    vendor: "Alibaba",
    color: "#615CED",
    mark: "Q",
    status: "experimental",
    exec: ["qwen"],
    winPaths: ["%APPDATA%\\npm\\qwen.cmd"],
    install: "npm install -g @qwen-code/qwen-code",
    docs: "https://qwenlm.github.io/qwen-code-docs/",
    login: "qwen y /auth una vez (clave de DashScope, OpenRouter u otro proveedor compatible con OpenAI)",
    note: "El plan gratis con cuenta Qwen cerró en abril de 2026: sin un proveedor elegido no corre (\"No auth type is selected\").",
    // Probado con la 0.26.4. El prompt va como argumento suelto (-p quedó en desuso). Los MCP del proyecto
    // (.qwen/settings.json) quedan "pendientes de aprobación" salvo en yolo, y el modo plan no deja usar el tablero:
    // a los roles de solo lectura se les pide en la orden.
    headless: {
      base: ["{prompt}", "-o", "stream-json"],
      write: ["--approval-mode", "yolo"],
      readOnly: null,
      model: ["-m", "{model}"],
      resume: ["-r", "{session}"],
      output: "jsonl",
    },
    mcp: { file: ".qwen/settings.json", urlKey: "httpUrl" },
  },
  {
    id: "codebuddy",
    name: "CodeBuddy",
    vendor: "Tencent",
    color: "#6366F1",
    mark: "CB",
    status: "experimental",
    exec: ["codebuddy"],
    winPaths: ["%APPDATA%\\npm\\codebuddy.cmd"],
    install: "npm install -g @tencent-ai/codebuddy-code",
    docs: "https://www.workbuddy.ai/docs/cli/headless",
    login: "codebuddy → Log in via International Site (el plan gratis es del sitio internacional)",
    headless: {
      base: ["-p", "{prompt}", "--output-format", "stream-json", "--verbose"],
      write: ["--dangerously-skip-permissions"],
      readOnly: ["--permission-mode", "plan"],
      model: ["--model", "{model}"],
      resume: ["--resume", "{session}"],
      output: "jsonl",
    },
    mcp: { arg: ["--mcp-config", "{file}"] },
  },
  {
    id: "qoder",
    name: "Qoder",
    vendor: "Qoder",
    color: "#2ADB5C",
    mark: "Qo",
    status: "verificado",
    exec: ["qodercli"],
    winPaths: ["%APPDATA%\\npm\\qodercli.cmd", "%USERPROFILE%\\.qoder\\bin\\qodercli\\qodercli.exe"],
    install: "curl -fsSL https://qoder.com/install | bash  (o npm install -g @qoder-ai/qodercli, Node ≥ 20)",
    docs: "https://docs.qoder.com/cli/headless",
    login: "qodercli login (abre el navegador)",
    note: "El plan gratis trae créditos; con el modelo auto informa créditos pero no tokens.",
    // Probado con la 1.1.80: -p con stream-json da los mismos eventos que Claude Code (sin --verbose: no lo
    // acepta) y --mcp-config + --strict-mcp-config conectan el tablero de opensoma. No tiene modo "plan": a los
    // roles de solo lectura se les pide en la orden (como a Kilo).
    headless: {
      base: ["-p", "{prompt}", "--output-format", "stream-json"],
      write: ["--dangerously-skip-permissions"],
      readOnly: null,
      model: ["--model", "{model}"],
      resume: ["--resume", "{session}"],
      output: "jsonl",
    },
    mcp: { arg: ["--mcp-config", "{file}", "--strict-mcp-config"] },
    // "qodercli status" dice "Email: …", pero tarda ~20 s: más espera y se recuerda 10 minutos
    account: { args: ["status"], pattern: "^\\s*Email:\\s*(\\S+)", timeoutMs: 45_000, cacheMinutes: 10 },
  },
  {
    id: "openclaude",
    name: "OpenClaude",
    vendor: "Código abierto",
    color: "#C2410C",
    mark: "OCl",
    status: "experimental",
    exec: ["openclaude"],
    install: "npm install -g @gitlawb/openclaude",
    docs: "https://github.com/Gitlawb/openclaude",
    login: "Clave de API del proveedor que elijas",
    headless: {
      base: ["-p", "{prompt}", "--output-format", "stream-json", "--verbose"],
      write: ["--dangerously-skip-permissions"],
      readOnly: ["--permission-mode", "plan"],
      model: ["--model", "{model}"],
      resume: ["--resume", "{session}"],
      output: "jsonl",
    },
    mcp: { arg: ["--mcp-config", "{file}"] },
  },
  {
    id: "amp",
    name: "Amp",
    vendor: "Sourcegraph",
    color: "#F34E3F",
    mark: "A",
    status: "experimental",
    exec: ["amp"],
    winPaths: ["%APPDATA%\\npm\\amp.cmd"],
    install: "npm install -g @sourcegraph/amp",
    docs: "https://ampcode.com/manual",
    login: "amp login",
    note: "Amp elige el modelo solo (no se puede elegir).",
    headless: {
      base: ["-x", "{prompt}", "--stream-json"],
      write: ["--dangerously-allow-all"],
      readOnly: [],
      output: "jsonl",
    },
    mcp: null,
  },
  {
    id: "auggie",
    name: "Auggie",
    vendor: "Augment",
    color: "#10B981",
    mark: "Au",
    status: "experimental",
    exec: ["auggie"],
    winPaths: ["%APPDATA%\\npm\\auggie.cmd"],
    install: "npm install -g @augmentcode/auggie",
    docs: "https://docs.augmentcode.com/cli/reference",
    login: "auggie login",
    headless: {
      base: ["--print", "{prompt}", "--output-format", "json"],
      write: [],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "json",
    },
    mcp: null,
  },
  {
    id: "junie",
    name: "Junie",
    vendor: "JetBrains",
    color: "#22C55E",
    mark: "J",
    status: "experimental",
    exec: ["junie"],
    install: "https://junie.jetbrains.com/docs/junie-cli.html",
    docs: "https://junie.jetbrains.com/docs/junie-cli-usage.html",
    login: "Token de JetBrains AI o tu propia clave (JUNIE_API_KEY)",
    headless: {
      base: ["{prompt}", "--output-format", "json"],
      write: [],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "json",
    },
    mcp: null,
  },
  {
    id: "cline",
    name: "Cline",
    vendor: "Cline",
    color: "#0EA5E9",
    mark: "Cl",
    status: "experimental",
    exec: ["cline"],
    winPaths: ["%APPDATA%\\npm\\cline.cmd"],
    install: "npm install -g cline",
    docs: "https://docs.cline.bot/cline-cli/overview",
    login: "cline auth",
    headless: {
      base: ["{prompt}", "--json"],
      write: ["-y"],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "jsonl",
    },
    mcp: null,
  },
  {
    id: "goose",
    name: "Goose",
    vendor: "Linux Foundation (antes Block)",
    color: "#111827",
    mark: "Go",
    status: "experimental",
    exec: ["goose"],
    install: "https://block.github.io/goose/docs/getting-started/installation",
    docs: "https://block.github.io/goose/docs/guides/goose-cli-commands",
    login: "goose configure",
    headless: {
      base: ["run", "--no-session", "-t", "{prompt}"],
      write: [],
      readOnly: null,
      output: "text",
    },
    mcp: null,
  },
  {
    id: "crush",
    name: "Crush",
    vendor: "Charm",
    color: "#EC4899",
    mark: "Cr",
    status: "experimental",
    exec: ["crush"],
    install: "npm install -g @charmland/crush",
    docs: "https://next-docs.charm.land/crush/cli/run.html",
    login: "crush (configurá el proveedor una vez)",
    headless: {
      base: ["run", "-q", "{prompt}"],
      write: ["--yolo"],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "text",
    },
    mcp: null,
  },
  {
    id: "kilocode",
    name: "Kilo Code",
    vendor: "Kilo",
    color: "#EAB308",
    mark: "Ki",
    // Probado en sesiones reales de meridian (tech-lead y arquitecto, con el tablero y Notion por MCP)
    status: "verificado",
    exec: ["kilo", "kilocode"],
    install: "npm install -g @kilocode/cli",
    docs: "https://kilo.ai/docs/cli",
    login: "kilo auth login",
    note: "Es una variante de OpenCode: con su cuenta de Kilo tiene modelos gratis (kilo models los lista).",
    // Probado con la 7.8: mismos flags y eventos JSON que OpenCode
    headless: {
      // --print-logs: como OpenCode, la causa de un error interno solo sale en sus logs (ver opencodeCause)
      base: ["run", "{prompt}", "--format", "json", "--print-logs", "--log-level", "ERROR"],
      write: ["--auto"],
      readOnly: null,
      model: ["--model", "{model}"],
      // Sin modelo, Kilo usa uno que puede no aceptar herramientas ("No endpoints found that support tool use"):
      // su router gratis elige uno que sí (probado: lee archivos, costo 0)
      defaultModel: "kilo/kilo-auto/free",
      resume: ["--session", "{session}"],
      output: "opencode",
    },
    // Lee el MCP de opencode.json y de kilo.json del proyecto, con el formato de OpenCode (probado con la 7.8)
    // contentEnv: no completa {env:…} en los encabezados (Notion quedaba sin acceso); los remotos van por esa variable
    mcp: { file: "kilo.json", format: "opencode", contentEnv: "KILO_CONFIG_CONTENT" },
    // "kilo auth list" no dice la cuenta; "kilo profile" sí ("Email: …")
    account: { args: ["profile"], pattern: "^\\s*Email:\\s*(\\S+)" },
  },
  {
    id: "continue",
    name: "Continue",
    vendor: "Continue",
    color: "#64748B",
    mark: "Co",
    status: "experimental",
    exec: ["cn"],
    install: "npm install -g @continuedev/cli",
    docs: "https://docs.continue.dev/cli/headless-mode",
    login: "cn login",
    headless: {
      base: ["-p", "{prompt}", "--format", "json"],
      write: [],
      readOnly: null,
      output: "json",
    },
    mcp: null,
  },
  {
    id: "kimi",
    name: "Kimi Code",
    vendor: "Moonshot AI",
    color: "#111827",
    mark: "Km",
    status: "experimental",
    exec: ["kimi"],
    install: "uv tool install --python 3.13 kimi-cli",
    docs: "https://www.kimi.com/en/help/kimi-code/cli-kimi-command",
    login: "kimi login",
    headless: {
      base: ["-p", "{prompt}", "--output-format", "stream-json"],
      write: [],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "jsonl",
    },
    mcp: null,
  },
  {
    id: "mistral-vibe",
    name: "Mistral Vibe",
    vendor: "Mistral AI",
    color: "#FA520F",
    mark: "MV",
    status: "experimental",
    exec: ["vibe"],
    winPaths: ["%USERPROFILE%\\.local\\bin\\vibe.exe"],
    install: "uv tool install mistral-vibe",
    docs: "https://docs.mistral.ai/vibe/code/cli/work-with-cli",
    login: "vibe --setup (guarda la clave de Mistral en el llavero del sistema) o MISTRAL_API_KEY en Configuración → Claves",
    note: "No se elige el modelo desde opensoma: usa el de su configuración (~/.vibe/config.toml).",
    account: { secret: "MISTRAL_API_KEY" },
    // Probado con la 3.0.3: --output json da la conversación entera (un arreglo de mensajes). Sin --trust no toma la
    // carpeta como de confianza; sin --auto-approve rechaza toda herramienta (también las del tablero), y su agente
    // "ask" tampoco sirve sin nadie que apruebe: a los roles de solo lectura se les pide en la orden.
    headless: {
      base: ["--prompt", "{prompt}", "--output", "json", "--trust"],
      write: ["--auto-approve"],
      readOnly: null,
      resume: ["--resume", "{session}"],
      output: "json",
    },
    // No tiene --mcp-config ni lee un JSON del proyecto: toma la lista de servidores de VIBE_MCP_SERVERS (probado)
    mcp: { env: "VIBE_MCP_SERVERS", format: "vibe" },
  },
  {
    id: "grok",
    name: "Grok Build",
    vendor: "xAI",
    color: "#000000",
    mark: "X",
    status: "experimental",
    exec: ["grok"],
    install: "https://docs.x.ai/build",
    docs: "https://docs.x.ai/build/cli/headless-scripting",
    login: "Clave de API de xAI",
    headless: {
      base: ["-p", "{prompt}", "--output-format", "streaming-json", "--no-auto-update"],
      write: [],
      readOnly: null,
      model: ["--model", "{model}"],
      resume: ["--resume", "{session}"],
      output: "jsonl",
    },
    mcp: null,
  },
  {
    id: "pi",
    name: "Pi",
    vendor: "Mario Zechner",
    color: "#111827",
    mark: "Pi",
    status: "experimental",
    exec: ["pi"],
    install: "npm install -g @mariozechner/pi-coding-agent",
    docs: "https://pi.dev/docs/latest/cli-integration",
    login: "Clave de API del proveedor que elijas",
    headless: {
      base: ["--mode", "json", "{prompt}"],
      write: [],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "jsonl",
    },
    mcp: null,
  },
  {
    id: "oh-my-pi",
    name: "oh-my-pi",
    vendor: "Código abierto",
    color: "#7C3AED",
    mark: "π",
    status: "experimental",
    exec: ["omp"],
    install: "https://github.com/can1357/oh-my-pi",
    docs: "https://github.com/can1357/oh-my-pi",
    login: "Clave de API del proveedor que elijas",
    headless: {
      base: ["--mode", "json", "{prompt}"],
      write: [],
      readOnly: null,
      model: ["--model", "{model}"],
      output: "jsonl",
    },
    mcp: null,
  },
  {
    id: "hermes",
    name: "Hermes Agent",
    vendor: "Nous Research",
    color: "#111827",
    mark: "H",
    status: "experimental",
    exec: ["hermes"],
    install: "https://hermes-agent.nousresearch.com/docs",
    docs: "https://hermes-agent.nousresearch.com/docs/reference/cli-commands",
    login: "hermes setup",
    headless: {
      base: ["chat", "-q", "{prompt}"],
      write: ["--yolo"],
      readOnly: null,
      model: ["-m", "{model}"],
      output: "text",
    },
    mcp: null,
  },
  {
    id: "devin",
    name: "Devin for Terminal",
    vendor: "Cognition",
    color: "#0F172A",
    mark: "Dv",
    status: "experimental",
    exec: ["devin"],
    install: "https://devin.ai/terminal",
    docs: "https://cognition.ai/blog/devin-for-terminal",
    login: "devin (iniciá sesión una vez)",
    headless: {
      base: ["-p", "{prompt}"],
      write: [],
      readOnly: null,
      output: "text",
    },
    mcp: null,
  },
  {
    id: "rovodev",
    name: "Rovo Dev",
    vendor: "Atlassian",
    color: "#0052CC",
    mark: "R",
    status: "experimental",
    exec: ["acli"],
    install: "https://support.atlassian.com/rovo/docs/rovo-dev-cli-quickstart-guide",
    docs: "https://support.atlassian.com/rovo/docs/rovo-dev-cli-commands",
    login: "acli rovodev auth login",
    headless: {
      base: ["rovodev", "run", "{prompt}"],
      write: ["--yolo"],
      readOnly: null,
      output: "text",
    },
    mcp: null,
  },

  // ── Solo consola: sin modo documentado para correr sin intervención ──────────
  { id: "codebuff", name: "Codebuff", vendor: "Codebuff", color: "#16A34A", mark: "Cb", status: "consola", exec: ["codebuff"], install: "npm install -g codebuff", docs: "https://www.codebuff.com", login: "codebuff (iniciá sesión una vez)" },
  { id: "freebuff", name: "Freebuff", vendor: "Codebuff", color: "#22C55E", mark: "Fb", status: "consola", exec: ["freebuff"], install: "npm install -g freebuff", docs: "https://github.com/CodebuffAI/freebuff", login: "freebuff" },
  { id: "command-code", name: "Command Code", vendor: "Command Code", color: "#111827", mark: "⌘", status: "consola", exec: ["command-code"], install: "npm install -g command-code", docs: "https://commandcode.ai", login: "command-code" },
  { id: "autohand", name: "Autohand Code", vendor: "Autohand", color: "#334155", mark: "Ah", status: "consola", exec: ["autohand"], install: "https://autohand.ai", docs: "https://autohand.ai", login: "autohand" },
  {
    id: "mimo",
    name: "MiMo Code",
    vendor: "Xiaomi",
    color: "#FF6900",
    mark: "Mi",
    status: "experimental",
    exec: ["mimo"],
    winPaths: ["%USERPROFILE%\\.mimocode\\bin\\mimo.exe"],
    install: "powershell -ep Bypass -c \"irm https://mimo.xiaomi.com/install.ps1 | iex\"  (Mac/Linux: curl -fsSL https://mimo.xiaomi.com/install | bash)",
    docs: "https://github.com/XiaomiMiMo/MiMo-Code",
    login: "mimo (la primera vez elegís: cuenta de Xiaomi MiMo, ChatGPT o la clave de otro proveedor)",
    note: "Con la plataforma de Xiaomi se paga por uso: sin saldo responde \"Insufficient account balance\" (opensoma pasa al respaldo).",
    // Probado con la 0.1.16: es una variante de OpenCode, con los mismos eventos JSON de "run" (se leen con su
    // lector). Sin aprobación automática rechaza los permisos (también el del tablero), como Kilo: a los roles de
    // solo lectura se les pide en la orden.
    headless: {
      base: ["run", "{prompt}", "--format", "json", "--print-logs", "--log-level", "ERROR"],
      write: ["--dangerously-skip-permissions"],
      readOnly: null,
      model: ["--model", "{model}"],
      resume: ["--session", "{session}"],
      output: "opencode",
    },
    // Lee mimocode.json del proyecto con el formato de OpenCode (mimo mcp list lo muestra) y, como Kilo, suma lo de
    // MIMOCODE_CONFIG_CONTENT: los remotos con clave van por ahí, en memoria
    mcp: { file: "mimocode.json", format: "opencode", contentEnv: "MIMOCODE_CONFIG_CONTENT" },
    // "mimo providers whoami" no dice el correo: el número de usuario alcanza para notar que cambió la cuenta
    account: { args: ["providers", "whoami"], pattern: "User ID:\\s*(\\d+)" },
  },
  { id: "zcode", name: "ZCode", vendor: "Zhipu AI", color: "#2563EB", mark: "Z", status: "consola", exec: ["zcode"], install: "https://z.ai", docs: "https://z.ai", login: "zcode" },
  { id: "deepseek", name: "DeepSeek Harness", vendor: "DeepSeek", color: "#4D6BFE", mark: "DS", status: "consola", exec: ["deepseek"], install: "https://www.deepseek.com", docs: "https://www.deepseek.com", login: "deepseek" },
  { id: "muse", name: "Muse", vendor: "Meta", color: "#0866FF", mark: "M", status: "consola", exec: ["muse"], install: "https://ai.meta.com", docs: "https://ai.meta.com", login: "muse" },
];

// Fuera de Windows, el comando de instalación es el de macOS/Linux (en el navegador no hay process: queda el de Windows)
if (typeof process !== "undefined" && process.platform && process.platform !== "win32") {
  for (const t of CATALOG) if (t.installUnix) t.install = t.installUnix;
}

/** Los que tienen adaptador propio en runners/adapters (el resto los corre el genérico). */
export const NATIVE_TOOL_IDS = ["claude-code", "opencode", "cursor", "kiro", "codex", "copilot", "ollama"];

/** Herramienta del catálogo por id (o null). */
export function catalogTool(id) {
  return CATALOG.find((t) => t.id === id) ?? null;
}

/** Las que corre el adaptador genérico (experimentales y de consola). */
export const GENERIC_TOOL_IDS = CATALOG.filter((t) => !NATIVE_TOOL_IDS.includes(t.id)).map((t) => t.id);

/** ¿Se puede usar como rol de una sesión? (las de consola, no) */
export function canRunSteps(id) {
  const t = catalogTool(id);
  return Boolean(t && (NATIVE_TOOL_IDS.includes(id) || t.headless));
}

/** Rutas conocidas con las variables de Windows resueltas. */
export function knownPaths(t, env = typeof process !== "undefined" ? process.env : {}) {
  return (t.winPaths ?? []).map((p) => p.replace(/%([A-Z_]+)%/g, (_, v) => env[v] ?? ""));
}
