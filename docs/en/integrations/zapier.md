# Zapier (thousands of apps)

**What it does:** gives the agent **actions in thousands of apps** through Zapier: Facebook, Instagram, LinkedIn, X,
YouTube, WhatsApp, Gmail, Google Sheets, Slack, Trello, HubSpot, Mercado Libre and many more. You choose in Zapier which
actions it can use.

It is the broadest option: it works for apps that do not have their own integration in opensoma. It also connects
Gmail, Drive, Calendar and Sheets **without** creating the Google client (see
[google-oauth-client.md](google-oauth-client.md)).

**What the agents use it for, for example:**

- Publish on the company's Facebook page or on LinkedIn.
- Send a message to a Slack channel when a delivery finishes.
- Add a row to a spreadsheet or a contact to the CRM.

| | |
|---|---|
| How it connects | Login with your Zapier account |
| Server | `https://mcp.zapier.com/api/v1/connect` (Zapier's official one) |
| Name in `team.yaml` | `zapier` |
| Access stored in | The project's `.opensoma/oauth/zapier.json` (outside git) |

---

## 1. Before: the Zapier account

1. Create the account at **https://zapier.com** (or sign in with the one you have). The free plan has a limit of tasks
   per month; each action the agent uses counts. Check **zapier.com/pricing**.

## 2. Connect in opensoma

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Redes sociales** (Social networks) →
   **Zapier** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the roles → **Guardar** (Save; at the top).
3. **Conectar con Zapier (miles de apps)** (Connect with Zapier) → Zapier opens in your browser → sign in → **Allow**.
   Zapier builds the server for opensoma on its own.
4. Go back to opensoma: the card appears in green (**Conectado**, Connected).

## 3. Choose the actions (in Zapier)

The agent **can only use the actions you add** in Zapier:

1. Go to **https://mcp.zapier.com** and open the server that was created when connecting.
2. **Add tool** → choose the app (e.g. *LinkedIn*) and the action (e.g. *Create Share Update*).
3. If it is the first time with that app, Zapier asks you to connect your account of the app (e.g. sign in to
   LinkedIn).
4. In each field of the action you can let **the agent fill it in** or set a value.
5. Repeat with each action you need.

## 4. Test

**Probar conexión** (Test connection) on the card → *Conectada: N funciones disponibles* (one per action you added, plus
some of Zapier's). If it gives 0 or very few, step 3 was missing.

## 5. Careful

- The actions are **real**: publish, send messages or load data. Add only the necessary ones.
- Each use consumes tasks of your Zapier plan.
- Turn on **Pedir mi aprobación cuando este rol termine** (Ask for my approval when this role finishes) in the roles
  that publish.

## 6. Disconnect or remove

- **Desconectar** (Disconnect) on the card deletes the stored access. In mcp.zapier.com you can delete the server and
  its actions.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 7. Common problems

| Problem | What to do |
|---|---|
| It connects but the agent has no actions | Add them in **mcp.zapier.com** (step 3). |
| An action fails with an error from the app | That app's account disconnected in Zapier: reconnect it in zapier.com → **Apps**. |
| "Task limit reached" | Your Zapier plan's tasks for the month ran out. |
| It disconnects | **Desconectar** → **Conectar** again. |
