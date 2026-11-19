# Linear

**What it does:** read and manage Linear issues, projects and cycles.

It is Linear's official server. It connects with **your account** (login): the agent sees the teams and projects you
have access to.

**What the agents use it for, for example:**

- Read the issue with what has to be built and its comments.
- Comment on the issue what was done and leave it ready for review.
- Create issues for what was left pending.

| | |
|---|---|
| How it connects | Login with your Linear account |
| Server | `https://mcp.linear.app/mcp` (Linear's official one) |
| Name in `team.yaml` | `linear` |
| Ticked on its own in | The roles based on `functional-analyst` or `tech-lead` |
| Access stored in | The project's `.opensoma/oauth/linear.json` (outside git) |

---

## 1. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Linear** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. **Conectar con Linear** (Connect with Linear) → Linear opens in your browser → sign in → choose the workspace →
   **Authorize**.
4. Go back to opensoma: the card appears in green (**Conectado**, Connected).

## 2. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*. Order to test:

> *"Leé el issue ENG-123 de Linear y armá las tareas para implementarlo."* (Read Linear issue ENG-123 and build the
> tasks to implement it.)

## 3. Careful

- The agent can create, edit and comment on issues with **your user**: the changes appear in your name.
- State in the order what it can touch (for example, "only comment, do not change states").

## 4. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. In Linear: **Settings → Account → Security &
  access** (or *Authorized applications*) to revoke it.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 5. Common problems

| Problem | What to do |
|---|---|
| It does not find an issue | Is it from a Linear team you have access to? From the workspace you chose when connecting? |
| "The access expired" | **Desconectar** → **Conectar** again. |
