# Notion

**What it does:** search, read and write Notion pages and databases: specifications, requirements, documentation,
minutes.

It is Notion's official server. It connects with **your account** (login): the agent sees the same as you in the
workspace you choose. If you prefer to give it access only to some pages, use
[Notion (integration with a token)](notion-integracion.md).

**What the agents use it for, for example:**

- The analyst reads the Notion specification before building the tasks (in **Sesiones → Nueva sesión**, Sessions → New
  session, choose *Especificación: Notion* and paste the page's link).
- Write the documentation of what was delivered in a new page.
- Look up in the company's wiki how something is done.

| | |
|---|---|
| How it connects | Login with your Notion account |
| Server | `https://mcp.notion.com/mcp` (Notion's official one) |
| Name in `team.yaml` | `notion` |
| Ticked on its own in | The roles based on `functional-analyst` or `tech-lead` |
| Access stored in | The project's `.opensoma/oauth/notion.json` (outside git) |

---

## 1. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Notion** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. **Conectar con Notion** (Connect with Notion) → Notion opens in your browser → sign in → choose the **workspace** →
   **Allow**.
4. The browser shows *Notion quedó conectada* (Notion is connected). Go back to opensoma: the card appears in green
   (**Conectado**, Connected).

## 2. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*.

Order to test:

> *"Buscá en Notion la página <nombre> y resumime qué pide."* (Look for the page <name> in Notion and summarize what it
> asks for.)

## 3. Careful

- The agent has **your same permissions** in the workspace: it can read everything you see and edit what you can edit.
  If that is too much, use the [integration with a token](notion-integracion.md), which only sees the pages you share
  with it.
- Notion keeps each page's history (… → **Page history**) in case you need to go back.

## 4. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. To revoke it in Notion: **Settings →
  Connections** (*My connections*) → remove the connection.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 5. Common problems

| Problem | What to do |
|---|---|
| It does not find a page | Is it in the workspace you chose when connecting? Do you have access? If it is from another workspace, disconnect and connect choosing that one. |
| "The access expired" | **Desconectar** → **Conectar** again. |
| The agent says "requires authentication" / *needsAuth* even though the card says **Conectado** | With the **Notion Workspace** plugin installed in Cursor, Cursor used that one (without your access) instead of opensoma's. It is already solved: opensoma passes Cursor a different address. If the session started before updating, **Detener** (Stop) and launch it again. There is no need to uninstall the plugin. |
| Claude Code says "permission not granted for `mcp__notion__…`" | It happened to the read-only roles (the analyst). Fixed: launch the session again. |
| The company blocks external connections | Notion's admin can restrict integrations: ask them to enable the Notion MCP one, or use the [integration with a token](notion-integracion.md). |
