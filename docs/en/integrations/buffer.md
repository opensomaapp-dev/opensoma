# Buffer (social networks)

**What it does:** schedule and publish posts on the networks you have connected in Buffer: Instagram, Facebook,
LinkedIn, X, TikTok, Threads, YouTube, Pinterest, Bluesky, Mastodon and others.

opensoma does not connect directly to each social network: Instagram, Facebook, LinkedIn or X do not offer a
connection for agents. The agent publishes **through Buffer**, which is already connected to your networks.

**What the agents use it for, for example:**

- A "community manager" role writes the week's posts and leaves them scheduled.
- Announce on LinkedIn and X that a new version of the product is out.
- Check what is scheduled before adding more posts.

| | |
|---|---|
| How it connects | Login with your Buffer account |
| Server | `https://mcp.buffer.com/mcp` (Buffer's official one) |
| Name in `team.yaml` | `buffer` |
| Access stored in | The project's `.opensoma/oauth/buffer.json` (outside git) |

---

## 1. Before: the Buffer account

1. Create the account at **https://buffer.com** (or sign in with the one you have).
2. In Buffer, **connect your social networks** (*Channels* → connect Instagram, LinkedIn, etc.). It is done there, not
   in opensoma: the agent only sees the networks connected in Buffer.
3. Buffer has a free plan with limits (number of networks and of scheduled posts). Check **buffer.com/pricing** for what
   you need.

## 2. Connect in opensoma

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Redes sociales** (Social networks) →
   **Buffer** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the role that will publish → **Guardar** (Save; at the top).
3. **Conectar con Buffer (redes sociales)** (Connect with Buffer) → Buffer opens in your browser → sign in →
   **Allow**.
4. The browser shows it is connected. Go back to opensoma: the card appears in green (**Conectado**, Connected).

## 3. Test

**Probar conexión** (Test connection) on the card → *Conectada: N funciones disponibles* (Connected: N functions
available).

A good first order to test without publishing anything:

> *"Listá las redes conectadas en Buffer y qué posts hay programados para esta semana. No publiques nada."* (List the
> networks connected in Buffer and which posts are scheduled for this week. Do not publish anything.)

## 4. Careful

- What the agent schedules **is really published** on your networks at the given time.
- Ask in the order that it leaves the posts **as a draft or idea** to review them in Buffer first, and turn on **Pedir
  mi aprobación cuando este rol termine** (Ask for my approval when this role finishes) in the role.
- Always check texts and images before they go out: the agent can get data or tone wrong.

## 5. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the access stored in opensoma. To revoke it on Buffer's side, look
  for the connected apps in your Buffer account's settings.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 6. Common problems

| Problem | What to do |
|---|---|
| The agent does not see a network | Connect it **inside Buffer** (*Channels*) and test again. |
| "You reached the limit" or it does not let you schedule more | It is Buffer's plan limit: free up scheduled posts or change plan. |
| Instagram does not publish | Buffer needs a **professional** Instagram account (business or creator) linked to a Facebook page. Check it in Buffer. |
| It disconnects | **Desconectar** → **Conectar** again. |
