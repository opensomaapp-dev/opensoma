# Sentry

**What it does:** query your application's errors and performance in production, so the agent fixes with real data
(the exact error, the stack trace, how many users it affects).

It is Sentry's official server. It connects with **your account** (login).

**What the agents use it for, for example:**

- "Fix this week's most frequent error": the agent looks for the issue in Sentry, reads the stack trace and fixes the
  code.
- The reviewer confirms that an error stopped appearing after the change.
- Analyze a slow endpoint with the performance data.

| | |
|---|---|
| How it connects | Login with your Sentry account |
| Server | `https://mcp.sentry.dev/mcp` (Sentry's official one) |
| Name in `team.yaml` | `sentry` |
| Ticked on its own in | The roles based on `feature-executor` or `code-reviewer` |
| Access stored in | The project's `.opensoma/oauth/sentry.json` (outside git) |

---

## 1. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Sentry** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. **Conectar con Sentry** (Connect with Sentry) → Sentry opens in your browser → sign in → choose the
   **organization** → **Approve**.
4. Go back to opensoma: the card appears in green (**Conectado**, Connected).

## 2. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*. Order to test:

> *"Buscá en Sentry el error más frecuente del proyecto <nombre> de los últimos 7 días y explicame la causa."* (Look in
> Sentry for project <name>'s most frequent error in the last 7 days and explain the cause to me.)

## 3. Careful

- The errors can include **users' data** (emails, IDs, request parameters). The agent reads them to work; keep it in
  mind according to the company's data policies.
- The agent can resolve or comment on Sentry issues with your user.

## 4. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. In Sentry: **User Settings → Authorized
  Applications** to revoke it.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 5. Common problems

| Problem | What to do |
|---|---|
| It does not see a project | You chose another organization when connecting, or you are not a member of that team in Sentry. |
| Sentry installed on your own servers (self-hosted) | This server is for sentry.io. For self-hosted you need Sentry's local MCP server with a token (it is added as **Personalizada**, Custom). |
| "The access expired" | **Desconectar** → **Conectar** again. |
