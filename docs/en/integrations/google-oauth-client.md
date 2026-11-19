# Google: create your OAuth client (only once)

Gmail, Drive, Calendar, Docs, Sheets and Slides use the **official Google Workspace servers**. Google does not let an
app register itself: each person or company creates their own **OAuth client** in Google Cloud and gives it to
opensoma. It is free, takes about 15 minutes and is done **only once** for all the Google integrations.

After this, each Google integration connects with a normal login: see [gmail.md](gmail.md),
[google-drive.md](google-drive.md), [google-calendar.md](google-calendar.md), [google-docs.md](google-docs.md),
[google-sheets.md](google-sheets.md) and [google-slides.md](google-slides.md).

> **Preview:** Google publishes them as *Developer Preview*. According to its documentation you have to be signed up for
> the **Google Workspace Developer Preview Program** (developers.google.com/workspace/preview). If Google rejects the
> connection with an access error, that is the reason. Meanwhile, [Zapier](zapier.md) also connects Gmail, Drive,
> Calendar and Sheets without this step.

**What you need:** a Google account (personal or Google Workspace) and to sign in to the Google Cloud console with that
account. No card is needed.

---

## 1. Create the project

1. Go to **https://console.cloud.google.com** with the Google account the agents will use.
2. At the top, in the project selector: **New project** → name `opensoma` → **Create**. Leave it selected.

## 2. Enable the APIs and the MCP services

In **APIs & Services → Library**, look for and click **Enable** on the ones for each integration you are going to use:

| Integration | API | MCP service |
|---|---|---|
| Gmail | Gmail API | Gmail MCP API (`gmailmcp.googleapis.com`) |
| Drive | Google Drive API | Drive MCP API (`drivemcp.googleapis.com`) |
| Calendar | Google Calendar API | Calendar MCP API (`calendarmcp.googleapis.com`) |
| Docs | Google Docs API | Docs MCP API (`docsmcp.googleapis.com`) |
| Sheets | Google Sheets API | Sheets MCP API (`sheetsmcp.googleapis.com`) |
| Slides | Google Slides API | Slides MCP API (`slidesmcp.googleapis.com`) |

With the **gcloud CLI** installed it is all done at once. Replace `YOUR_PROJECT` with the project's ID:

```powershell
gcloud services enable gmail.googleapis.com drive.googleapis.com calendar-json.googleapis.com docs.googleapis.com sheets.googleapis.com slides.googleapis.com gmailmcp.googleapis.com drivemcp.googleapis.com calendarmcp.googleapis.com docsmcp.googleapis.com sheetsmcp.googleapis.com slidesmcp.googleapis.com --project=YOUR_PROJECT
```

## 3. Consent screen

Menu → **Google Auth Platform** → **Branding** → **Get started**:

1. **App name:** `opensoma`. **Support email:** your email.
2. **Audience:** **Internal** if your account belongs to a company with Google Workspace. If it does not appear, choose
   **External**.
3. **Contact information:** your email → accept the policy → **Create**.
4. If you chose **External**: **Audience** → **Test users** → **Add users** → your email (and that of whoever else will
   connect) → **Save**.
5. **Data access** → **Add or remove scopes** → at the bottom, in **Manually add scopes**, paste (one per line) the ones
   for the integrations you are going to use → **Add to table** → **Update** → **Save**. Each one's list of
   permissions is in its document; all together:

```
https://www.googleapis.com/auth/gmail.readonly
https://www.googleapis.com/auth/gmail.compose
https://www.googleapis.com/auth/drive.readonly
https://www.googleapis.com/auth/drive.file
https://www.googleapis.com/auth/calendar.calendarlist.readonly
https://www.googleapis.com/auth/calendar.events.freebusy
https://www.googleapis.com/auth/calendar.events
https://www.googleapis.com/auth/documents.readonly
https://www.googleapis.com/auth/documents
https://www.googleapis.com/auth/spreadsheets.readonly
https://www.googleapis.com/auth/spreadsheets
https://www.googleapis.com/auth/presentations.readonly
https://www.googleapis.com/auth/presentations
```

## 4. Create the client

**Google Auth Platform** → **Clients** → **Create client**:

1. **Application type:** **Web application**. **Name:** `opensoma`.
2. **Authorized redirect URIs** → **Add URI** → paste **exactly**:

   ```
   http://127.0.0.1:47821/callback
   ```

   It is the address on your PC where opensoma receives Google's answer. It only listens while a login lasts.
3. Tick **Use this client for an AI-powered agent**. Drive and Calendar require it.
4. **Create**. The **Client ID** and the **Client secret** appear. Leave that window open.

## 5. Load the client in opensoma

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Google** → **Agregar** (Add) on any of
   them (for example Gmail) → **Guardar** (Save).
2. On the card, **Cuenta** (Account) section:
   - **ID de cliente** (`GOOGLE_OAUTH_CLIENT_ID`): paste the ID → **Guardar**.
   - **Secreto del cliente** (`GOOGLE_OAUTH_CLIENT_SECRET`): paste the secret → **Guardar**.

They are stored encrypted in **Claves** (Keys; with your system's store): they do not go to git, to `team.yaml` or to
the agents' configuration. They work for all the Google integrations and all your projects: they are not asked for again.

Done: continue with **Conectar con …** (Connect with …) in each integration's document.

---

## How it works inside

- When you click **Conectar**, opensoma opens `accounts.google.com` with your client, that integration's permissions and
  `access_type=offline` (so Google delivers an access that renews on its own).
- While the login lasts (up to 15 minutes), opensoma listens on `http://127.0.0.1:47821/callback`. Google comes back
  there, opensoma exchanges the code and stops listening.
- The access stays in the project's `.opensoma/oauth/<integration>.json` (outside git). The client's **secret** is not
  copied there: it is read from Keys every time the access has to be renewed.

## Common problems

| Problem | What to do |
|---|---|
| Google says **redirect_uri_mismatch** | The client's URI is not exactly `http://127.0.0.1:47821/callback` (no trailing slash, with `127.0.0.1` and not `localhost`). Fix it in Google Auth Platform → Clients and wait 5 minutes. |
| Google says **access_denied** or "the app is not available" | With an External audience, your email has to be in **Test users** (step 3.4). |
| "Google hasn't verified this app" | It is your own app in test mode: **Continue**. |
| Google rejects access to the MCP server | That integration's MCP service has to be enabled (step 2) or you have to sign up for the Developer Preview Program. |
| "El puerto 47821 de la PC está ocupado" (Port 47821 on the PC is in use) | A login was left halfway: wait 15 minutes or restart opensoma. |
| "Para conectar Google primero cargá GOOGLE_OAUTH_CLIENT_ID…" (To connect Google first load GOOGLE_OAUTH_CLIENT_ID…) | Step 5 is missing. |
| It disconnects after a while | Disconnect and connect again. If it always happens, check that the secret in Keys is the same client's (if you regenerated it in Google, load the new one). |
