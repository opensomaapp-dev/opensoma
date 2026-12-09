# The agents' integrations

In opensoma → **Configuración → Integraciones** (Settings → Integrations) you connect external services for the agents
to use: read specifications from Notion, look at errors in Sentry, publish on social networks, send an email, trigger an
n8n flow… Technically each one is an **MCP server** (Model Context Protocol), the standard that Claude Code, Codex,
Cursor, OpenCode, Kiro and GitHub Copilot understand.

An integration is connected **only once in opensoma** and works the same in the six tools, whichever the role's is (and
also in its fallback tool). There is no need to connect it again inside Cursor, Claude Code or any other: if an agent
asks you to authenticate there, see **Problems common to all** below. Two exceptions: **Figma** signs in from each tool
(only Claude Code, Cursor and Codex) and **Penpot** does not work with Codex or Kiro. The experimental tools of the
catalog receive the integrations only if they support it: if not, opensoma warns when you save the team.

There is one document per integration:

| Group | Integration | How it connects | Document |
|---|---|---|---|
| Automations | n8n (flows and webhooks) | The flow's address + a key per flow | [n8n.md](n8n.md) |
| Social networks | Buffer | Login | [buffer.md](buffer.md) |
| | Typefully | Login | [typefully.md](typefully.md) |
| | Zapier | Login | [zapier.md](zapier.md) |
| Google | (previous step, only once) | Own OAuth client | [google-oauth-client.md](google-oauth-client.md) |
| | Gmail | Login with your client | [gmail.md](gmail.md) |
| | Google Drive | Login with your client | [google-drive.md](google-drive.md) |
| | Google Calendar | Login with your client | [google-calendar.md](google-calendar.md) |
| | Google Docs | Login with your client | [google-docs.md](google-docs.md) |
| | Google Sheets | Login with your client | [google-sheets.md](google-sheets.md) |
| | Google Slides | Login with your client | [google-slides.md](google-slides.md) |
| Development and documentation | Notion | Login | [notion.md](notion.md) |
| | Figma (design) | Login from each tool (Claude Code, Cursor or Codex) | [figma.md](figma.md) |
| | Penpot (design, free) | Key (`PENPOT_MCP_KEY`) | [penpot.md](penpot.md) |
| | GRYDEX (design) | Login | [grydex.md](grydex.md) |
| | Notion (integration with a token) | Token | [notion-integracion.md](notion-integracion.md) |
| | Linear | Login | [linear.md](linear.md) |
| | Jira and Confluence (Atlassian) | Login | [jira-confluence.md](jira-confluence.md) |
| | Sentry | Login | [sentry.md](sentry.md) |
| | GitHub | Token | [github.md](github.md) |
| | Playwright (browser) | Nothing (it runs on your PC; it needs Chrome) | [playwright.md](playwright.md) |
| | Context7 (documentation) | Nothing (it runs on your PC) | [context7.md](context7.md) |
| | SonarQube (code quality, on your PC) | Token (`SONAR_TOKEN`), with SonarQube in Docker | [sonarqube.md](sonarqube.md) |
| Any other | One that is not in the list (SonarQube, an internal tool…) | By hand: command or address, and its keys | [custom-integration.md](custom-integration.md) |

To add the icon of a new integration (or a new integration to the catalog): [add-an-icon.md](add-an-icon.md).

---

## How it works, in general

### 1. Add it and choose who uses it

1. opensoma → **Configuración → Integraciones** → **Agregar integración** (Add integration) → **Agregar** (Add) on the
   one you want.
2. On its card, **¿Qué agentes la usan?** (Which agents use it?): tick the roles. Some are ticked on their own in the
   roles that usually need them (for example Notion in the analyst).
3. **Guardar** (Save; top right). Only then does opensoma configure it in each of the agents' tools.

> Give each integration **only to the roles that need it**. The ones that write (send emails, publish, trigger flows)
> really act on your behalf. If you want to review first, in **Equipos → Editar equipo → the role** (Teams → Edit team)
> tick **Pedir mi aprobación cuando este rol termine** (Ask for my approval when this role finishes).

### 2. Connect: five ways

| Way | Integrations | What you do |
|---|---|---|
| **Login** | Notion, GRYDEX, Linear, Jira/Confluence, Sentry, Buffer, Typefully, Zapier | **Conectar con …** (Connect with …) → the service's login opens in your browser → **Allow** → you go back to opensoma and **Conectado** (Connected) appears on its own. |
| **Login with your client** | Gmail, Drive, Calendar, Docs, Sheets, Slides | Only once you create your Google client ([google-oauth-client.md](google-oauth-client.md)), you load it, and afterwards it is like a login. |
| **Login in each tool** | Figma | In **Cuenta** (Account) a row per tool appears (Claude Code, Cursor, Codex): **Conectar** (Connect) on each one → its login opens in a console and the browser. |
| **Token** | GitHub, Notion (integration), Penpot | You create a token in the service and paste it on the card → **Guardar**. |
| **Local** | Playwright, Context7, n8n | It runs on your PC. There is no account to connect (n8n asks for each flow's address and key). |

### 3. Test

On the card, **Probar conexión** (Test connection) starts the integration as an agent would and shows how many
functions it has (*Conectada: 12 funciones disponibles*, Connected: 12 functions available). If it fails, it shows the
reason.

**Revisar que esté todo listo** (Check that everything is ready; Sessions → New session) tests at once all the
integrations the team uses.

### 4. Where each thing stays

| What | Where | Does it go to git? |
|---|---|---|
| Which integrations the team has and which roles use them | `team.yaml` (`mcp:` section) | No: opensoma keeps it out of git (it belongs to your PC). To share the team use **Equipos → Editar equipo → Exportar** (Teams → Edit team → Export) |
| Access for the login ones (it renews on its own) | The project's `.opensoma/oauth/<name>.json` | No |
| Tokens and keys (GitHub, Notion, Google, n8n) | **Claves** (Keys), encrypted with your system's store (your Windows user, the macOS Keychain or the Linux keyring), in `~/.opensoma/secrets.json` (on Windows, `%USERPROFILE%\.opensoma\secrets.json`) | No |
| n8n flows | The project's `.opensoma/flujos.json` | No |
| Configuration each tool reads | Claude Code, Cursor, Codex and Copilot: it is passed to them on each step (only that role's integrations) · OpenCode: `opencode.json` · Kiro: inside each agent (`.kiro/agents/`) · also `.mcp.json` and `.cursor/mcp.json` for when you open the tool by hand | No |

The tokens' values are **never** written in the agents' configuration: only the variable's name goes there
(`${GITHUB_TOKEN}`) and opensoma fills it in when it launches each agent.

### 5. Remove an integration

- **Desconectar** (Disconnect; on the login ones): deletes the stored access; the integration stays in the team.
- The card's **trash can** → **Guardar**: takes it out of the team and of the agents' configuration.
- The token or the key stay in **Claves**: delete them there if you no longer use them.

### Problems common to all

| Problem | What to do |
|---|---|
| **Probar conexión** is gray | There are unsaved changes: click **Guardar** first. |
| "no está guardada en el equipo" (it is not saved in the team) | You added the integration but did not save. |
| The login one says "venció" (expired) or "volvé a conectarla" (connect it again) | **Desconectar** → **Conectar** again. |
| An agent does not use it | Is its role ticked? Did you save? The integrations are loaded when the session starts: sessions already running do not see it. |
| "no instalado" (not installed) next to a role | That tool (Claude Code, Cursor…) is not installed on the PC: the role will not be able to work. |
| The agent says the integration "requires authentication" (*needsAuth*) and asks you to connect it in Cursor | It is never needed: opensoma provides the access. It happened when Cursor had its own plugin for the same service installed (for example **Notion Workspace**): Cursor kept that one, which does not have your access. opensoma now avoids it on its own. If it happens to you, the session started with an earlier version: **Detener** (Stop) and launch it again. |
| Claude Code says "permission not granted" for an `mcp__…` tool | It happened in the read-only roles (analyst, reviewer…). Fixed: the session has to start again to pick it up. |
| It works in one role and not in another | Each role receives **only** the integrations ticked for it. Tick it on the card and **Guardar**. |
