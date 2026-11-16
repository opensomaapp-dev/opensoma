# Typefully (X, LinkedIn, Threads)

**What it does:** write, schedule and publish text posts and threads on X, LinkedIn, Threads, Bluesky and Mastodon,
with the accounts you have connected in Typefully.

It is the best option for **text** content (threads, long LinkedIn posts). For image or video networks (Instagram,
TikTok, YouTube) use [Buffer](buffer.md).

**What the agents use it for, for example:**

- Turn an article or a delivery's report into a thread for X.
- Write a launch's LinkedIn post and leave it as a draft.
- Schedule a series of posts for the week.

| | |
|---|---|
| How it connects | Login with your Typefully account |
| Server | `https://mcp.typefully.com/mcp` (Typefully's official one) |
| Name in `team.yaml` | `typefully` |
| Access stored in | The project's `.opensoma/oauth/typefully.json` (outside git) |

---

## 1. Before: the Typefully account

1. Create the account at **https://typefully.com** (or sign in with the one you have).
2. Connect **inside Typefully** the X, LinkedIn, Threads, etc. accounts.
3. Typefully has a free plan with limits; check its prices if you are going to schedule a lot.

## 2. Connect in opensoma

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Redes sociales** (Social networks) →
   **Typefully** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the role that will write → **Guardar** (Save; at the top).
3. **Conectar con Typefully (X, LinkedIn, Threads)** → Typefully opens in your browser → sign in → **Allow**.
4. Go back to opensoma: the card appears in green (**Conectado**, Connected).

## 3. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*. First order to test without publishing:

> *"Escribí un borrador de hilo de 3 posts sobre <tema> en Typefully. Dejalo como borrador, no lo programes."* (Write a
> 3-post thread draft about <topic> in Typefully. Leave it as a draft, do not schedule it.)

Then you see it in Typefully, in **Drafts**.

## 4. Careful

- A **scheduled** post goes out on its own at the given time. Ask for drafts if you want to review first.
- Turn on **Pedir mi aprobación cuando este rol termine** (Ask for my approval when this role finishes) in the role that
  publishes.

## 5. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. To revoke it on Typefully's side, check the
  connected apps in your account's settings.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 6. Common problems

| Problem | What to do |
|---|---|
| The agent does not see an account (e.g. LinkedIn) | Connect it **inside Typefully** and test again. |
| It does not let you schedule | Typefully's plan limit. |
| It disconnects | **Desconectar** → **Conectar** again. |
