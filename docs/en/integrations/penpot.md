# Penpot

**Free and open source** design (an alternative to Figma): the UX team creates tokens, components and screens, and the
front team reads them to build them. It uses Penpot's official MCP server, the one Penpot hosts
(`https://design.penpot.app/mcp/stream`).

| Who | What for | Penpot tools it uses |
|---|---|---|
| UX / UI | Create and edit pages, boards, components, tokens | `execute_code` (code with Penpot's plugin API), `penpot_api_info`, `import_image` |
| Front (web, mobile) and reviewers | Read each board, its styles and its images | `high_level_overview`, `execute_code` (`generateMarkup` / `generateStyle`), `export_shape` |

> **Important:** Penpot works on the file you have **open in the browser** with the MCP connected. While the team works,
> leave that tab open (and in the foreground if the browser puts background tabs to sleep). Only one tab can have the
> MCP at a time.

## 1. Connect

1. In Penpot (design.penpot.app): **your account → Integrations → MCP Server** → generate the key. It is shown **only
   once**: copy it.
2. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Penpot** → **Agregar** (Add).
3. **¿Qué agentes la usan?** (Which agents use it?): tick the design and front roles (if they come from the `ux` and
   `front` packs, they come ticked). They have to use **Claude Code, Cursor, OpenCode or Copilot**: Codex and Kiro do
   not fill in the key (which goes inside the address) and the team warns about it when compiling.
4. In **Credenciales** (Credentials), `PENPOT_MCP_KEY`: paste the key (it stays encrypted on your PC; it does not go to
   any project file) → **Guardar** (Save).
5. In Penpot, open the project's file → **File → MCP Server → Connect**.
6. **Probar conexión** (Test connection) → *Conectada: N funciones disponibles*.

## 2. How the key travels

In `team.yaml` and in each tool's configuration only the reference goes (`userToken=${PENPOT_MCP_KEY}`; in Cursor
`${env:PENPOT_MCP_KEY}`, in OpenCode `{env:PENPOT_MCP_KEY}`). The value is put in the environment when each agent is
launched and the tool fills it in when connecting.

## 3. How the designs pass from one team to the other

1. The UX team designs in the open file and leaves in `ux/handoff.md` the **board** of each screen (exact name
   `<Screen> / <channel>`), tokens, states and microcopy.
2. The front session **starts from** the UX one ([chained sessions](../features/chained-sessions.md)): with the same
   file open and connected, it brings each board by its name.

## 4. Common problems

| Problem | What to do |
|---|---|
| The agent says there is no file or plugin connected | Open the file in Penpot → File → MCP Server → Connect, and leave the tab open. |
| Chrome/Edge does not let you connect | Some Chromium browsers block access to the local network: allow it or use Firefox. |
| "Falta cargar: PENPOT_MCP_KEY" (PENPOT_MCP_KEY is missing) | Paste the key on Penpot's card (Integrations). |
| You lost the key | Generate another one in Penpot (the previous one stops working) and paste it again. |
| A role with Codex does not see Penpot | Codex does not fill in the key in the address: change that role's tool. |

If later you have a Figma license, add **Figma** in Integrations and tick it in the same roles: the skills of the `ux`
and `front` packs work for both ([figma.md](figma.md)).
