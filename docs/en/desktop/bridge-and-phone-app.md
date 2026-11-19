# Bringing up the bridge and building the phone app

What has to be done, besides the installer, so a version of opensoma works **on several PCs and on the phone**:
deploy the **bridge** (the tunnel through which the phone and the other PCs reach each opensoma) and build the
**APK** of the app.

This is the short recipe. The detail of each part is in [Build and run](../development/build-and-run.md),
[opensoma bridge](../mobile/opensoma-bridge.md) and [Notifications](../mobile/notifications.md). The installers:
[Windows](windows-installer.md) and [Linux](linux-installer.md).

Everything is done in PowerShell, on **a single PC** (the one with the repository). The paths are those of
`D:\Workspaces\opensoma`: change them if you have it in another folder.

## Index

1. [What gets built and in what order](#1-what-gets-built-and-in-what-order)
2. [What you need](#2-what-you-need)
3. [Deploying the bridge](#3-deploying-the-bridge)
4. [The bridge on your PC, to test without deploying](#4-the-bridge-on-your-pc-to-test-without-deploying)
5. [The Expo tunnel (it is not the bridge)](#5-the-expo-tunnel-it-is-not-the-bridge)
6. [Building the phone app (APK)](#6-building-the-phone-app-apk)
7. [Checking that everything shows up](#7-checking-that-everything-shows-up)
8. [Common problems](#8-common-problems)

---

## 1. What gets built and in what order

| Order | What | Where it ends up | When it has to be repeated |
|-------|------|------------------|----------------------------|
| 1 | **The bridge** | Deployed on Cloudflare, a single one for all PCs and phones | When the code in `mobile\bridge` changes |
| 2 | **The opensoma installer** | An `.exe` (or `.deb` / `.AppImage`) installed on each PC | When the engine, the panel or `desktop` changes |
| 3 | **The app's APK** | An Expo link to install it on each phone | When `mobile\app` or the Office changes |

**The bridge first.** The new opensoma and app ask it for things an old bridge does not know (for example
end-to-end encryption, the organization or the notices that the board changed): with the bridge not updated, those
parts fail even if the apps are fine.

**All PCs on the same opensoma version.** In Pisos, each floor shows its version and warns if one is different.

The bridge address is written **inside** both apps:

| App | Where the address is |
|-----|----------------------|
| opensoma (installer) | `desktop\package.json` → `opensomaPuente` |
| The phone app (APK) | `mobile\app\app.json` → `expo.extra.puente` |

If you deploy the bridge to opensoma's Cloudflare account, the address does not change and nothing has to be
touched. If you deploy it to **another account**, change both before building the installer and the APK (or leave
them and, on each PC, set yours in **Mobile → Otras formas → Usar mi propio puente**; the phone takes it from the QR
code).

---

## 2. What you need

| What | What for |
|------|----------|
| Node.js 22.6 or newer, git and the dependencies (`npm run install:all` at the root) | Everything |
| The **Cloudflare account** where the bridge lives | Deploying it (section 3) |
| The **Expo account** that owns the project (`owner` in `mobile\app\app.json`) | Building the APK (section 6) |
| The file `mobile\app\google-services.json` (the Firebase configuration) | Building the APK. **It is not in git**: copy it from the PC where it was built last time, or download it again from Firebase ([Notifications](../mobile/notifications.md), section 4) |

The keys (Resend's, Firebase's for the notifications) **do not go in files, in git or in the chat**: they are
loaded with the commands that ask for them in the terminal.

---

## 3. Deploying the bridge

### 3.1 Log in to Cloudflare (once per PC)

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler login
```

It opens the browser: log in with the bridge's account and click **Allow**. To see which account it ended up with:

```powershell
npx wrangler whoami
```

### 3.2 Test it first (optional, recommended)

```powershell
npm test
```

It brings up a bridge on your PC with the Cloudflare simulator and tests linking, requests, notifications, accounts
and organization. It does not touch the deployed one.

### 3.3 Deploy

```powershell
npm run deploy
```

At the end it shows the address: `https://opensoma-puente.<subdomain>.workers.dev`. Deploying again **does not
delete** the accounts or the links: the PCs and phones already linked keep working, and each open opensoma
reconnects by itself in a few seconds.

### 3.4 Check it

Open the address in the browser with `/salud` at the end. It has to show:

```
{"ok":true,"servicio":"opensoma-puente"}
```

### 3.5 The email key (only once)

Logging in with email and code needs the Resend key loaded in the bridge. If it was ever loaded, it is still there:
deploying does not delete it. To see whether it is there (it shows only the names):

```powershell
npx wrangler secret list
```

If it is missing, this command **asks for it in the terminal** (do not write it on the command line):

```powershell
npx wrangler secret put RESEND_API_KEY
```

> The command goes exactly like that, with the **name** `RESEND_API_KEY`. The key (`re_…`) is pasted afterwards, when
> it asks *Enter a secret value*. If you put the key in the command, it gets loaded as the name of a secret: the
> bridge still has no key and that key is left in plain sight (change it in Resend).

The Resend key only needs the **Sending access** permission.

It can also be loaded at dash.cloudflare.com → Workers & Pages → `opensoma-puente` → Settings → Variables and
Secrets → Add: type **Secret**, name `RESEND_API_KEY`, value the key. It has to be **Secret** and not text: text
variables loaded by hand on the page are lost the next time the bridge is deployed with `npm run deploy`; secrets
are not.

Without your own verified domain in Resend, the codes only reach the Resend account's email
([opensoma bridge](../mobile/opensoma-bridge.md), section 6). To test with several people in the meantime, link the
phones with the **QR code**, which uses no emails.

### 3.6 If something went wrong

| To… | Command (in `mobile\bridge`) |
|-----|------------------------------|
| Watch requests and errors live | `npx wrangler tail` |
| See the deployed versions | `npx wrangler deployments list` |
| Go back to the previous version | `npx wrangler rollback` |

---

## 4. The bridge on your PC, to test without deploying

Useful to test bridge changes before deploying them. It sends no emails: the codes show up in that terminal.

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1
```

It is ready when it says `Ready on http://0.0.0.0:8787`. Then, opensoma and the app pointing at that bridge, with
your PC's IP on the Wi-Fi:

```powershell
cd D:\Workspaces\opensoma
```

```powershell
$env:OPENSOMA_PUENTE="http://192.168.1.5:8787"; npm run desktop
```

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
$env:EXPO_PUBLIC_PUENTE="http://192.168.1.5:8787"; npx expo start --clear
```

The phone has to be on the same Wi-Fi, with the network marked as private. The `mobile\run-phone.ps1` script does
all this by itself. The step by step, with the network and the firewall:
[Development with a phone](../mobile/development-with-phone.md).

This bridge belongs **to that PC**: the other PCs only use it if they are on the same network and open opensoma
with the same `OPENSOMA_PUENTE`. For the test on several PCs, use the deployed one.

---

## 5. The Expo tunnel (it is not the bridge)

`--tunnel` is something else: it lets the phone download **the app's code** from your PC over the internet, when it
is not on your Wi-Fi or the network isolates devices. It only serves to try the app in **Expo Go**, without building
the APK.

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
npx expo start --tunnel --clear
```

The first time it asks to install `@expo/ngrok`: say yes. Scan the QR with Expo Go. It works while that terminal is
open. Without `EXPO_PUBLIC_PUENTE`, the app uses the deployed bridge.

Push notifications do not arrive in Expo Go: for that, the APK.

---

## 6. Building the phone app (APK)

It is built on Expo's servers (EAS), in 10 to 20 minutes. Android Studio is not needed.

### 6.1 Before building

1. **Copy the Office** (the game is the same as opensoma's and is copied into the app):

   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   ```

   ```powershell
   node scripts/copy-office.mjs
   ```

2. **Check that `google-services.json` is there** in `mobile\app` (section 2). Without that file the build fails.

3. **Check the types:**

   ```powershell
   npx tsc --noEmit
   ```

4. **Bump the version**, if it is a new version: `expo.version` in `mobile\app\app.json`.

EAS uploads what is **in the folder** (not what is in git), but it needs the repository to be a git one, and it only
lets `mobile\app` through (the root `.easignore`). You do not need to commit or push to build.

### 6.2 Log in to Expo (once per PC)

```powershell
npx eas-cli@latest login
```

```powershell
npx eas-cli@latest whoami
```

It has to be the account that owns the project, or one with access.

### 6.3 Build

From `mobile\app`:

```powershell
npx eas-cli@latest build --profile preview --platform android
```

- **Generate a new Android Keystore?** → **Y** the first time. EAS keeps the signature: the following versions
  install over the previous one.
- **Install and run the Android build on an emulator?** → **n**.
- At the end it gives a **QR** and a **link**. Previous builds: `npx eas-cli@latest build:list`.

Expo's free plan has a limited number of builds per month, and sometimes there is a queue.

### 6.4 Install on each phone

1. Open the link on the phone (or scan the QR) → **Install** → open the `.apk`.
2. Android asks to allow **installing apps from this source**: turn it on.
3. Play Protect warns that it blocked it: **Install anyway**.

Installing it over a previous version keeps the linked PCs.

Push notifications also need the Firebase key loaded in Expo (only once):
[Notifications](../mobile/notifications.md), section 6.

---

## 7. Checking that everything shows up

1. On each PC, install opensoma and open a project → **Mobile**: the state has to say **Conectado** (Connected).
2. On the phone, open the app → **Escanear el código QR** (Scan the QR code) and point at the QR on that screen.
   Repeat it with each PC (**PCs → Vincular otra PC**).
3. For the PCs to see each other (Pisos), log in on all of them with the **same email**, or add them to the
   organization: [Link PCs](../guide/16-link-pcs.md).
4. In **Pisos**, each PC has to show as online, with the same version.

---

## 8. Common problems

| What happens | What to do |
|--------------|------------|
| `npm run deploy` says you are not authenticated, or deploys to another account | `npx wrangler whoami`; if it is not the bridge's account, `npx wrangler logout` and `npx wrangler login` |
| `/salud` does not answer after deploying | Look at `npx wrangler tail` and, if needed, `npx wrangler rollback` |
| opensoma → Mobile does not get to **Conectado** | Does `/salud` answer? Does the PC have an old own bridge set (**Mobile → Otras formas**)? Clear it and **Guardar** |
| The email code does not arrive | `RESEND_API_KEY` is missing, or the email is not the Resend account's (3.5). Use the QR code |
| **El puente no tiene configurado el envío de emails (falta RESEND_API_KEY)** (the bridge has no email sending configured) | The secret is not there or was saved under another name: `npx wrangler secret list` has to show one called exactly `RESEND_API_KEY` (3.5) |
| After deploying a new version of the bridge, a PC or a phone stops working | Close and open opensoma on each PC; if a phone linked earlier stops working, link it again with the QR |
| Pisos does not show the other PCs, or a new feature errors | The bridge was left without updating (section 3), or that PC has an earlier opensoma version |
| The phone says it cannot request unencrypted, or that the key changed | Unlink that PC in the app and link it again with the QR |
| The APK build fails with something about `google-services.json` | The file is not in `mobile\app` (section 2) |
| The build fails with `Entity not authorized` or asks to create another project | You logged in to Expo with another account: `npx eas-cli@latest whoami` |
| The phone's Office looks old | `node scripts/copy-office.mjs` was missing before building (6.1) |
| The APK does not install over the previous one | It was built with another signature (another Expo account): uninstall the previous one and link again |
