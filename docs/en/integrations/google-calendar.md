# Google Calendar

**What it does:** See the calendar, look for free slots and create or move events.

It is Google's official server (`https://calendarmcp.googleapis.com/mcp/v1`), in *Developer Preview*. It connects with your
Google account using **your OAuth client**, which is created only once for all the Google integrations.

**What the agents use it for, for example:**

- Propose a free slot for a meeting with a client.
- Schedule a task's delivery or deadline.
- Check what is on the week's calendar before planning.

| | |
|---|---|
| How it connects | Login with your Google client |
| Name in `team.yaml` | `google-calendar` |
| Access stored in | The project's `.opensoma/oauth/google-calendar.json` (outside git) |
| Keys it uses | `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` (in Keys, shared by all the Google ones) |

---

## 1. Before (only once)

Follow [google-oauth-client.md](google-oauth-client.md). For this integration, in that document:

- **Step 2:** enable **Google Calendar API** and **Calendar MCP API** (`calendarmcp.googleapis.com`).
- **Step 3.5:** add these permissions:

```
https://www.googleapis.com/auth/calendar.calendarlist.readonly
https://www.googleapis.com/auth/calendar.events.freebusy
https://www.googleapis.com/auth/calendar.events
```

What each one allows:

- `calendar.calendarlist.readonly`: see the list of calendars.
- `calendar.events.freebusy`: see busy and free slots.
- `calendar.events`: see, create, move and delete events.

## 2. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Google** → **Google Calendar** →
   **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the roles that need it → **Guardar** (Save; at the top).
3. If it is the first Google one, in **Cuenta** (Account) load the **ID de cliente** (Client ID) and the **Secreto del
   cliente** (Client secret) (see the client's document, step 5). If you already loaded them for another one, they
   appear with ✓.
4. **Conectar con Google Calendar** (Connect with Google Calendar) → Google opens in your browser → choose the account → **Continue** → tick
   the permissions → **Continue**. With an *External* audience, Google warns that it did not verify the app:
   **Continue** (it is yours).
5. The browser shows *google-calendar quedó conectado* (google-calendar is connected). Go back to opensoma: the card appears in green
   (**Conectado**, Connected).

## 3. Test

On the card, **Probar conexión** (Test connection) → *Conectada: N funciones disponibles* (Connected: N functions
available).

## 4. Careful

With `calendar.events` the agent can create events **and invite people** (Google sends them the invitation). If you want it to only look, do not add `calendar.events` in the consent screen: the connection stays read-only.

## 5. Disconnect or remove

- **Desconectar** (Disconnect) on the card: deletes the stored access. To also revoke it on Google's side:
  **myaccount.google.com → Security → Third-party apps with account access → opensoma → Remove access**.
- The card's **trash can** → **Guardar**: takes it out of the team.

## 6. Common problems

| Problem | What to do |
|---|---|
| **redirect_uri_mismatch**, **access_denied**, port in use | See the problems in [google-oauth-client.md](google-oauth-client.md). |
| Google rejects access to Calendar MCP API | `calendarmcp.googleapis.com` has to be enabled in the Google Cloud project, or you have to sign up for the Developer Preview Program. |
| The agent says it has no permission for something | That permission is missing in the consent screen (the client's step 3.5). Add it, **Desconectar** and **Conectar** again. |
| It asks to connect again every hour | Google did not deliver the renewable access: **Desconectar** and **Conectar** again (opensoma asks for it with `access_type=offline`). |
