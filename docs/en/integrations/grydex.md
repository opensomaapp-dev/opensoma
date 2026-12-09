# GRYDEX

**What it does:** design in GRYDEX and build from its designs.

GRYDEX is a design tool (like Figma) with its own MCP server. It connects with **your account** (login, no tokens to
copy): the agent works with your user and sees your projects.

**What the agents use it for, for example:**

- **UX**: create the project, one page per screen, the style (colors with light and dark, fonts), the header, footer
  and side panel; import tokens from Penpot or Figma.
- **Design review**: read each page and take screenshots on desktop, tablet and phone.
- **Front end**: read the design (`get_design`), its variables for Tailwind (`get_variable_defs`) and starting React +
  Tailwind code (`get_code`), and compare the built screen with the screenshot.

| | |
|---|---|
| How it connects | Login with your GRYDEX account |
| Server | `https://margarita-cusp-resident.ngrok-free.dev/mcp` (GRYDEX published with ngrok) |
| Name in `team.yaml` | `grydex` |
| Ticked on its own in | The UX design and front-end roles (like Figma and Penpot) |
| Access stored in | The project's `.opensoma/oauth/grydex.json` (outside git) |

---

## 1. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **GRYDEX** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. **Conectar con GRYDEX** (Connect with GRYDEX) → GRYDEX opens in your browser → sign in → **Permitir** (Allow).
4. Go back to opensoma: the card turns green (**Conectado**, Connected).

GRYDEX has to be running and published at that address while the team works.

## 2. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles* (it tests with `list_projects`, without
touching any design). A prompt to try:

> *"List my GRYDEX projects and tell me which pages the first one has."*

## 3. Careful

- The agent creates and changes designs with **your user**. Say in the prompt which project it may touch.
- Roles that only review or build should read, not design: say so in their instructions.

## 4. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. In GRYDEX: **Settings → MCP → Accesses** to
  revoke it.
- The card's **bin** → **Guardar** (Save): removes it from the team.

## 5. Common problems

| Problem | What to do |
|---|---|
| Connecting does not open GRYDEX, or fails right away | GRYDEX announces a local address (`http://localhost:3333`) in its login instead of the public one. GRYDEX has to be configured so its OAuth (`/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server` and the `WWW-Authenticate` header) uses `https://margarita-cusp-resident.ngrok-free.dev`. |
| It does not respond | Are GRYDEX and its ngrok tunnel running? Open the address in the browser. |
| "Access expired" | **Desconectar** (Disconnect) → **Conectar** (Connect) again. |
