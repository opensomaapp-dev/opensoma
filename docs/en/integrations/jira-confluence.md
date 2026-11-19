# Jira and Confluence (Atlassian)

**What it does:** read and manage **Jira** tickets and **Confluence** pages.

It is Atlassian's official remote server. It connects with **your Atlassian account** (login): the agent sees the
projects and spaces you have access to. It works with **Atlassian Cloud** (`yourcompany.atlassian.net` sites).

**What the agents use it for, for example:**

- Read the Jira ticket with the user story and its acceptance criteria.
- Read the specification or the architecture in Confluence.
- Comment on the ticket what was done, or document the delivery in a Confluence page.

| | |
|---|---|
| How it connects | Login with your Atlassian account |
| Server | `https://mcp.atlassian.com/v1/mcp` (Atlassian's official one) |
| Name in `team.yaml` | `atlassian` |
| Ticked on its own in | The roles based on `functional-analyst` or `tech-lead` |
| Access stored in | The project's `.opensoma/oauth/atlassian.json` (outside git) |

---

## 1. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Jira y Confluence** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. **Conectar con Jira y Confluence** (Connect with Jira and Confluence) → Atlassian opens in your browser → sign in →
   choose the **site** (`yourcompany.atlassian.net`) → **Accept**.
4. Go back to opensoma: the card appears in green (**Conectado**, Connected).

## 2. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*. Order to test:

> *"Leé el ticket PROJ-42 de Jira y la página de Confluence que menciona, y resumime qué hay que hacer."* (Read Jira
> ticket PROJ-42 and the Confluence page it mentions, and summarize what has to be done.)

## 3. Careful

- The agent acts with **your user**: comments, status changes and new pages appear in your name.
- It respects your permissions: it does not see or edit anything you cannot.

## 4. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. In Atlassian: **id.atlassian.com → Security /
  Connected apps** to revoke it.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 5. Common problems

| Problem | What to do |
|---|---|
| The login says your organization does not allow it | The company's Atlassian administrator has to enable access for Atlassian's MCP server (Rovo) for the site. |
| It does not find a project or space | You chose another site when connecting, or you do not have permission. |
| Jira / Confluence **Data Center** (installed on your own servers) | This server is only for Atlassian Cloud. For Data Center another MCP server is needed (it is added as **Personalizada**, Custom). |
| "The access expired" | **Desconectar** → **Conectar** again. |
