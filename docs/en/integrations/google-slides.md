# Google Slides

**What it does:** Read, create and edit Google Slides presentations.

It is Google's official server (`https://slidesmcp.googleapis.com/mcp/v1`), in *Developer Preview*. It connects with your
Google account using **your OAuth client**, which is created only once for all the Google integrations.

**What the agents use it for, for example:**

- Read a sales presentation to understand a product.
- Build the slides for a delivery or a demo.
- Update numbers or texts in an existing presentation.

| | |
|---|---|
| How it connects | Login with your Google client |
| Name in `team.yaml` | `google-slides` |
| Access stored in | The project's `.opensoma/oauth/google-slides.json` (outside git) |
| Keys it uses | `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (in Keys, shared by all the Google ones) |

---

## 1. Before (only once)

Follow [google-oauth-client.md](google-oauth-client.md). For this integration, in that document:

- **Step 2:** enable **Google Slides API** and **Slides MCP API** (`slidesmcp.googleapis.com`).
- **Step 3.5:** add these permissions:

```
https://www.googleapis.com/auth/drive.readonly
https://www.googleapis.com/auth/drive.file
https://www.googleapis.com/auth/presentations.readonly
https://www.googleapis.com/auth/presentations
```

What each one allows:

- `drive.readonly`: find and read the presentations.
- `drive.file`: create new presentations.
- `presentations.readonly`: read the content.
- `presentations`: edit presentations.

## 2. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Google** → **Google Slides** →
   **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the roles that need it → **Guardar** (Save; at the top).
3. If it is the first Google one, in **Cuenta** (Account) load the **ID de cliente** (Client ID) and the **Secreto del
   cliente** (Client secret) (see the client's document, step 5). If you already loaded them for another one, they
   appear with ✓.
4. **Conectar con Google Slides** (Connect with Google Slides) → Google opens in your browser → choose the account → **Continue** → tick
   the permissions → **Continue**. With an *External* audience, Google warns that it did not verify the app:
   **Continue** (it is yours).
5. The browser shows *google-slides quedó conectado* (google-slides is connected). Go back to opensoma: the card appears in green
   (**Conectado**, Connected).

## 3. Test

On the card, **Probar conexión** (Test connection) → *Conectada: N funciones disponibles* (Connected: N functions
available).

## 4. Careful

With `presentations` the agent can **edit existing presentations**. Slides' version history allows going back.

## 5. Disconnect or remove

- **Desconectar** (Disconnect) on the card: deletes the stored access. To also revoke it on Google's side:
  **myaccount.google.com → Security → Third-party apps with account access → opensoma → Remove access**.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 6. Common problems

| Problem | What to do |
|---|---|
| **redirect_uri_mismatch**, **access_denied**, port in use | See the problems in [google-oauth-client.md](google-oauth-client.md). |
| Google rejects access to Slides MCP API | `slidesmcp.googleapis.com` has to be enabled in the Google Cloud project, or you have to sign up for the Developer Preview Program. |
| The agent says it has no permission for something | That permission is missing in the consent screen (the client's step 3.5). Add it, **Desconectar** and **Conectar** again. |
| It asks to connect again every hour | Google did not deliver the renewable access: **Desconectar** and **Conectar** again (opensoma asks for it with `access_type=offline`). |
