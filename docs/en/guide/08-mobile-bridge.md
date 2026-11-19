# 8. Deploy your own phone bridge (Cloudflare)

> **Is it needed?** Usually **not**. opensoma already comes with the opensoma bridge: in opensoma → **Configuración →
> Mobile** (Settings → Mobile) you sign in with your email and a code, and in the phone app you sign in with the same
> email. This guide is for whoever prefers **their own bridge**, for example a company that does not want anything to go through third-party servers.

The **bridge** is what connects the phone app with opensoma on your PC. It is deployed **only once**, on your
own Cloudflare account, on the **free** plan.

```
phone ──internet──▶ your bridge (Cloudflare) ◀──outgoing connection── opensoma (your PC)
```

- **Your PC opens no port.** opensoma connects outward to the bridge, like a browser.
- **The bridge is yours.** It runs on your account. It does not store your files or your runs: it only passes the
  phone's requests to opensoma and sends the notifications.
- **opensoma decides what can be done from the phone.** For example, the phone can see runs, approve, answer questions or
  give orders. It cannot see the keys, open terminals or touch files.
- **Secrets do not travel in clear text.** The bridge stores only a summary (hash) of the PC's secret and of each
  phone's token, never the value.

Time: **10 minutes**.

---

## 8.1 What you need

| What | For what |
|---|---|
| A **Cloudflare** account (free) | The bridge runs there |
| **Node.js** | You already have it if you installed the AI tools (document 1) |
| The **opensoma** folder (the source code) | The bridge is in `opensoma\mobile\bridge` |
| **opensoma** open with a project | To connect it to the bridge at the end |

No credit card is needed: the free plan is more than enough for one person or a small team.

## 8.2 Create the Cloudflare account

1. Go to **https://dash.cloudflare.com/sign-up** and create the account with your email.
2. Confirm the email (you get a link).
3. There is no need to add a domain or configure anything else.

## 8.3 Install what the bridge uses

Open **PowerShell** and go to the bridge folder. If opensoma is somewhere else, change the path:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npm install
```

It installs **wrangler**, Cloudflare's tool to deploy. It stays only inside this folder.

## 8.4 Sign in to Cloudflare

```powershell
npx wrangler login
```

1. The browser opens with the Cloudflare page.
2. If you were not signed in, sign in with your account.
3. Click **Allow** so wrangler can deploy to your account.
4. Go back to PowerShell: it says `Successfully logged in`.

> You type your password only on the Cloudflare page: neither wrangler nor opensoma see it.

**Check:**

```powershell
npx wrangler whoami
```

It has to show your email and your account name.

## 8.5 Deploy the bridge

```powershell
npm run deploy
```

The first time, if your account has no `workers.dev` subdomain, wrangler asks you to choose one, for example `marcelo`
or your company's name. It is part of the bridge's address and is chosen only once.

When it finishes it shows something like:

```
Deployed opensoma-puente triggers
  https://opensoma-puente.marcelo.workers.dev
```

**Copy that address**: it is your bridge's.

**Check:** open the address with `/salud` at the end in the browser:

```
https://opensoma-puente.marcelo.workers.dev/salud
```

It has to show:

```json
{"ok":true,"servicio":"opensoma-puente"}
```

## 8.6 Connect opensoma to the bridge

1. Open **opensoma** with your project.
2. In the menu on the left: **Configuración → Mobile**.
3. Open **Otras formas → Usar mi propio puente** (Other ways → Use my own bridge), paste the address (without
   `/salud`) and click **Guardar** (Save).
4. In a few seconds the status changes to **Conectado** (Connected, in green).

Done. To link the phone: the QR code appears at the top, on the same **Mobile** screen (document 9). If you also want to
sign in with email and code on your bridge, give it a Resend key (`npx wrangler secret put RESEND_API_KEY`; see
[the bridge in detail](../mobile/opensoma-bridge.md)).

To go back to the opensoma bridge: delete the address and click **Guardar**.

> opensoma stores the bridge's address and your PC's secret encrypted in your Windows user. If you change projects in
> opensoma, the connection stays: the phone sees the project you have open.

## 8.6 bis See the sessions of your other PCs (the floors)

> The complete step by step, with the published bridge, is in [document 16](16-link-pcs.md).

If you have opensoma on several PCs, each one can **watch** the sessions of the others:

1. On each PC, opensoma → a project → **Configuración → Mobile** → **Tu cuenta de opensoma** (Your opensoma account) →
   sign in with **the same email** (a 6-digit code arrives).
2. On opensoma's **Inicio** (Home) **Otros pisos** (Other floors) appears, with the other PCs and their working sessions;
   in the **Oficina** (Office), the **Piso** (Floor) selector.

From **Otros pisos** and another PC's **Oficina** you watch. From **Pisos** (Floors) you can also approve, request
changes, stop or resume a session of another PC (not chat or change the team). On each PC's **Mobile** screen, the PCs
that watch it appear as **otra PC · de tu cuenta** (another PC · from your account), and they can be unlinked.

## 8.7 Update the bridge

When a new version of opensoma brings changes to the bridge, it is deployed again with the same command. The address
does not change and the linked phones stay linked:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npm install
npm run deploy
```

## 8.8 Delete the bridge

If you want to take it down: opensoma → **Configuración → Mobile**, delete the address and click **Guardar**. Then run:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npx wrangler delete
```

The linked phones stop working.

## 8.9 How much it costs

**Nothing** in normal use. Cloudflare Workers' free plan includes about 100,000 requests per day. The phone app checks
every few seconds only while you have it open on screen. With the phone locked or the app closed it checks nothing:
only the notifications arrive.

If it ever went over the daily limit, the bridge stops answering until the next day. Nothing is charged if you did not
add a card.

## 8.10 Common problems

| Problem | What to do |
|---|---|
| `npx wrangler login` does not open the browser | Copy the link PowerShell shows and open it by hand. |
| `npm run deploy` says you have no session (`not authenticated`) | Repeat `npx wrangler login`. |
| `npm run deploy` says the workers.dev subdomain is missing | Go to dash.cloudflare.com → **Workers & Pages**, choose a subdomain and repeat `npm run deploy`. |
| `npm run deploy` talks about **Durable Objects** or a plan | Update wrangler (`npm install` in the bridge folder) and repeat. The bridge uses Durable Objects with SQLite, which are in the free plan. |
| `/salud` does not show `{"ok":true…}` | Wait a minute (just deployed it may take a while) and try again. Check that the address was copied correctly. |
| opensoma does not change to **Conectado** | 1) Does the address start with `https://` and have no `/salud`? 2) Do you have internet? 3) A company proxy or firewall may block WebSocket connections: try from another network. |
| opensoma says **Sin conexión** (No connection) with an invalid secret error | Another opensoma installation with the same PC id already used that bridge. It happens if you copied opensoma's data folder from another PC. Deploy a new bridge with another name (change `name` in `wrangler.toml`) or let me know. |
| opensoma says **Sin conexión · Se cortó la conexión con el puente** (the connection with the bridge was cut) and the phone does not load (on all PCs at once) | The bridge ran out of the daily quota of Cloudflare's free plan. It happened with old versions of the bridge, which kept each opensoma's connection awake all day. Deploy it again (`npm run deploy` in the bridge folder) to get the new version, which spends no quota while there are no messages. If it was already cut, it comes back on its own at 21:00 (Argentina time). Details in [opensoma-bridge.md](../mobile/opensoma-bridge.md), Common problems. |
| The phone says "La PC no está conectada" (The PC is not connected) | opensoma is closed, or the PC went to sleep or lost internet. Open opensoma: it reconnects on its own. |
