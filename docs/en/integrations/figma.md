# Figma

So the agents **design in Figma** (UX/UI team) and **read those designs to build them** (web or mobile front team). It
uses Figma's official MCP server (`https://mcp.figma.com/mcp`), which connects with your account.

| Who | What for | Figma tools it uses |
|---|---|---|
| UX / UI | Create the file, the Design System (variables, components) and the screens | `create_new_file`, `use_figma` (creates and edits content), `html_to_figma`, `upload_assets`, `generate_diagram` (flows in FigJam) |
| Front (web, mobile) | Read each screen, its tokens and its assets to build it | `get_design_context`, `get_metadata`, `get_variable_defs`, `get_screenshot`, `download_assets`, `search_design_system` |

> **Figma plan:** writing on the canvas is free while it is in beta, but to write **outside your Drafts** (in a team's
> project) Figma asks for a **Full** seat. With a free seat the UX team can work on a file in your Drafts.

## 1. Connect

Figma only lets the programs on its list connect (Claude Code, Cursor, Codex, VS Code…): to opensoma it answers *"No se
pudo registrar opensoma en el servidor (HTTP 403)"* (opensoma could not be registered on the server). That is why **each
tool signs in on its own**, only once:

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Figma** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the design and front roles (if they come from the `ux` and
   `front` packs, they come ticked) → **Guardar** (Save). Those roles have to use **Claude Code, Cursor or Codex**
   (Figma does not accept the others).
3. In **Cuenta** (Account) a row per tool appears: **Conectar** (Connect) → a console opens with that tool's login and
   the browser with Figma → sign in → **Allow access**. Repeat it for each tool in the list.
4. **Probar conexión** (Test connection): shows which tools are already connected.

Without opensoma (the panel in the browser, for development), **Conectar** opens a system terminal with the same command.
By hand, in the project's folder:

```bash
claude mcp add --scope local --transport http figma https://mcp.figma.com/mcp
```

```bash
claude mcp login figma
```

```bash
cursor-agent mcp enable figma
```

```bash
cursor-agent mcp login figma
```

```bash
codex mcp login figma -c 'mcp_servers.figma={ url = "https://mcp.figma.com/mcp" }'
```

## 2. Where the access stays

In each tool, on your PC (not in the project or in git): Claude Code in its local configuration for that folder, Cursor
per project folder, Codex in its credentials. To change account, **Conectar** again.

## 3. How the designs pass from one team to the other

1. The UX team creates (or uses) a Figma file and leaves the **link of each screen** (with its `node-id`) in the
   project's `ux/handoff.md`, along with the tokens and the states of each screen.
2. That session finishes and the front team starts a session that **starts from it**
   ([chained sessions](../features/chained-sessions.md)): it reads `ux/handoff.md` and, with Figma's MCP, brings the
   design of each frame.

## 4. Careful

- The agent has **your same permissions** in Figma: it can edit the files you can edit. Give the integration only to
  the roles that need it (the front one only needs to read).
- Figma keeps the version history of each file (**File → Show version history**) in case you need to go back.

## 5. Common problems

| Problem | What to do |
|---|---|
| "No se pudo registrar opensoma en el servidor (HTTP 403)" | It is the old connection (opensoma's login). Open Integrations again: Figma now connects from each tool. |
| A role uses Kiro, OpenCode or Copilot | Figma does not accept them: change that role's tool to Claude Code, Cursor or Codex. |
| "requires authentication" in Cursor even though it is connected | **Conectar** again in Cursor from Integrations (Cursor stores the access per project folder). |
| It cannot create or edit in a team's project | A **Full** seat is needed in that Figma team; otherwise, have it work on a file in your Drafts. |
| "The access expired" | **Conectar** again in that tool. |
| Many calls in a row fail | Figma limits the number of requests per minute: the session continues on its own after a while. |
