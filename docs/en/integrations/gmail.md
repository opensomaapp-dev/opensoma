# Gmail

**What it does:** Search and read the connected account's emails, and write drafts and replies.

It is Google's official server (`https://gmailmcp.googleapis.com/mcp/v1`), in *Developer Preview*. It connects with your
Google account using **your OAuth client**, which is created only once for all the Google integrations.

**What the agents use it for, for example:**

- Read the requests that arrive by email and turn them into tasks.
- Prepare the draft of a reply to a client for you to review and send.
- Look for an old email with a missing piece of data (a quote, an address).

| | |
|---|---|
| How it connects | Login with your Google client |
| Name in `team.yaml` | `gmail` |
| Access stored in | The project's `.opensoma/oauth/gmail.json` (outside git) |
| Keys it uses | `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (in Keys, shared by all the Google ones) |

---

## 1. Before (only once)

Follow [google-oauth-client.md](google-oauth-client.md). For this integration, in that document:

- **Step 2:** enable **Gmail API** and **Gmail MCP API** (`gmailmcp.googleapis.com`).
- **Step 3.5:** add these permissions:

```
https://www.googleapis.com/auth/gmail.readonly
https://www.googleapis.com/auth/gmail.compose
```

What each one allows:

- `gmail.readonly`: read the emails and their attachments.
- `gmail.compose`: create drafts and send emails.

## 2. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Google** → **Gmail** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the roles that need it → **Guardar** (Save; at the top).
3. If it is the first Google one, in **Cuenta** (Account) load the **ID de cliente** (Client ID) and the **Secreto del
   cliente** (Client secret) (see the client's document, step 5). If you already loaded them for another one, they
   appear with ✓.
4. **Conectar con Gmail** (Connect with Gmail) → Google opens in your browser → choose the account → **Continue** → tick
   the permissions → **Continue**. With an *External* audience, Google warns that it did not verify the app:
   **Continue** (it is yours).
5. The browser shows *gmail quedó conectado* (gmail is connected). Go back to opensoma: the card appears in green
   (**Conectado**, Connected).

## 3. Test

On the card, **Probar conexión** (Test connection) → *Conectada: N funciones disponibles* (Connected: N functions
available).

## 4. Careful

With `gmail.compose` the agent **can send emails** in your name. If you prefer it only leaves drafts, ask for it in the order and turn on the role's approval.

## 5. Disconnect or remove

- **Desconectar** (Disconnect) on the card: deletes the stored access. To also revoke it on Google's side:
  **myaccount.google.com → Security → Third-party apps with account access → opensoma → Remove access**.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 6. Common problems

| Problem | What to do |
|---|---|
| **redirect_uri_mismatch**, **access_denied**, port in use | See the problems in [google-oauth-client.md](google-oauth-client.md). |
| Google rejects access to Gmail MCP API | `gmailmcp.googleapis.com` has to be enabled in the Google Cloud project, or you have to sign up for the Developer Preview Program. |
| The agent says it has no permission for something | That permission is missing in the consent screen (the client's step 3.5). Add it, **Desconectar** and **Conectar** again. |
| It asks to connect again every hour | Google did not deliver the renewable access: **Desconectar** and **Conectar** again (opensoma asks for it with `access_type=offline`). |
