# Notion (integration with a token)

**What it does:** the same as [Notion](notion.md) (read and write pages and databases), but with an **internal
integration** of the workspace instead of your account. The agent **only sees the pages you share** with that
integration.

Use it when:

- You do not want the agent to see everything you see.
- The company does not allow connecting personal accounts.
- You want it to work even if who uses the PC changes.

| | |
|---|---|
| How it connects | Token (the integration's secret) |
| Server | Local on your PC: `npx -y @notionhq/notion-mcp-server` (Notion's official one) |
| Name in `team.yaml` | `notion-integracion` |
| Key | `NOTION_TOKEN` (in Keys, encrypted) |
| Ticked on its own in | The roles based on `functional-analyst` or `tech-lead` |

**What you need:** to be an **administrator** of the Notion workspace (to create the integration) and Node.js (you
already have it if you installed opensoma).

---

## 1. Create the integration in Notion

1. Go to **https://www.notion.so/profile/integrations** → **New integration**.
2. **Name:** `opensoma`. **Workspace:** the company's. **Type:** **Internal**. → **Save**.
3. In **Capabilities**, leave *Read content*; add *Update* and *Insert content* if the agent has to write.
4. Copy the **Internal integration secret** (it starts with `ntn_` or `secret_`).

## 2. Share the pages with it

The integration sees nothing until you share pages with it. On **each page** (or on the parent page, and the ones
inside inherit it):

**…** (top right) → **Connections** → **Add connection** → `opensoma`.

## 3. Connect in opensoma

1. This integration **is not in the list to add**: only **Notion** (the login one) is there, so the token one is not
   picked by mistake. It is added by hand, as a [custom integration](custom-integration.md): opensoma →
   **Configuración → Integraciones** (Settings → Integrations) → **Otra integración (MCP)** → **Personalizada**, with
   name `notion-integracion`, type **Local (comando)**, command `npx`, arguments `-y @notionhq/notion-mcp-server` and
   the variable `NOTION_TOKEN` with the value `${NOTION_TOKEN}`. With that name opensoma recognises it (title, icon,
   key help and test). A project that already had it still sees it the same.
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. In **Credenciales** (Credentials), `NOTION_TOKEN`: paste the secret → **Guardar**. It stays encrypted in Keys: it does
   not go to git or to the agents' configuration.

## 4. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*. opensoma also checks the token with the
`API-get-self` function: if the token does not work, it says so there.

The first time it takes a bit longer: `npx` downloads Notion's server.

## 5. Disconnect or remove

- To cut off access: in Notion, **notion.so/profile/integrations** → `opensoma` → delete it or regenerate the secret.
- The card's **trash can** → **Guardar**: takes it out of the team. Delete `NOTION_TOKEN` in **Claves** (Keys) if you
  no longer use it.

## 6. Common problems

| Problem | What to do |
|---|---|
| It does not find a page | It is not shared with the integration (step 2). |
| **Probar conexión** says invalid token (401) | You copied the secret wrong or it was regenerated: paste it again on the card. |
| It cannot write | The integration lacks the *Update* / *Insert content* capabilities (step 1.3). |
| It takes long the first time | `npx` is downloading the server; it needs internet. |
