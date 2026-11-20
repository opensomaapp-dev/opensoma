# Run everything locally using your phone (instead of the emulator)

How to test opensoma with the app on a **real Android phone**, connected over **Wi-Fi** to the PC, without Cloudflare
and without sending emails. The phone opens the app with **Expo Go**, and the PC runs the local bridge, opensoma
and the app's server.

It is the recommended option when:

- the PC has **little memory** (for example 8 or 12 GB): the emulator uses 3 to 4 GB and with everything else it is not
  enough;
- you want to see **how the app really feels**: touch, camera for the QR, speed;
- you do not have **Android Studio** installed: with the phone it is not needed.

> The version with the emulator is in `docs/en/mobile/local-development.md`. The complete architecture (bridge,
> accounts, security, Cloudflare and Resend), in `docs/en/mobile/opensoma-bridge.md`. At the end of this document, in
> [section 10](#10-quick-option-the-script), is the **script** that starts everything at once.

---

## Index

1. [What you are going to start](#1-what-you-are-going-to-start)
2. [Requirements](#2-requirements)
3. [Prepare the network (the most important part)](#3-prepare-the-network-the-most-important-part)
4. [Start everything by hand, step by step](#4-start-everything-by-hand-step-by-step)
5. [Sign in with the test account](#5-sign-in-with-the-test-account)
6. [What to test](#6-what-to-test)
7. [If the PC's address changes](#7-if-the-pcs-address-changes)
8. [Turn everything off and start from scratch](#8-turn-everything-off-and-start-from-scratch)
9. [Common problems](#9-common-problems)
10. [Quick option: the script](#10-quick-option-the-script)
11. [Another way: with the published bridge](#11-another-way-with-the-published-bridge)

---

## 1. What you are going to start

```
        Phone (Android)                                     Your PC (Windows), on the same Wi-Fi
┌──────────────────────────┐                ┌────────────────────────────────────────────────────────┐
│ Expo Go                  │  Wi-Fi         │  ┌──────────────────────────┐                          │
│  └ opensoma app ─────────┼── :8081 ──────▶│  │ Metro (Expo)             │  passes the app's        │
│      │                   │                │  │ port 8081                │  code to the phone       │
│      │                   │                │  └──────────────────────────┘                          │
│      └───────────────────┼── :8787 ──────▶│  ┌──────────────────────────┐   WebSocket   ┌────────┐ │
│                          │                │  │ Local bridge (test mode) │ ◀──────────── │ opensoma │ │
└──────────────────────────┘                │  │ port 8787, open to       │               │ +panel │ │
                                            │  │ the network (0.0.0.0)    │               │ +engine│ │
                                            │  └──────────────────────────┘               └────────┘ │
                                            └────────────────────────────────────────────────────────┘
```

| Part | What it is | Port | Difference with the emulator |
|---|---|---|---|
| **Expo Go** (phone) | Expo's app that runs the opensoma app without installing it | — | It is installed from Google Play |
| **Metro** (PC) | The app's development server: it sends the code to the phone | 8081 | The phone arrives over the **network**, not through `adb` |
| **Local bridge** (PC) | The opensoma bridge in test mode: it sends no emails, the codes appear in its window | 8787 | It is started with `--ip 0.0.0.0` so it accepts connections from the Wi-Fi |
| **opensoma** (PC) | The desktop app, with the panel and the engine | picks one | The same |

**The key:** the phone has to reach the PC over the Wi-Fi, at the **PC's address on the network** (for example
`192.168.1.5`), on ports **8081** (the app) and **8787** (the bridge). That is why everything depends on the network
being well prepared (section 3).

Neither `adb reverse` nor Android Studio is needed.

---

## 2. Requirements

### 2.1 On the phone

| What | How |
|---|---|
| Android 10 or newer | Settings → About phone |
| **Expo Go**, the newest version | Google Play → "Expo Go" → Install (or Update). The app uses Expo SDK 57: if Expo Go is old, it warns that the project is from another version |
| Connected to the **same Wi-Fi** as the PC | Mobile data or another Wi-Fi network do not work |

### 2.2 On the PC

| What | Where it is explained |
|---|---|
| Node.js 22.6 or newer, and Git | `docs/en/guide/01-prepare-windows.md` |
| The dependencies installed (`npm run install:all` at the root) | `docs/en/mobile/local-development.md`, section 3.1 |
| The panel built (`npm run build:panel` at the root, with opensoma closed) | `docs/en/mobile/local-development.md`, section 3.2 |
| A project to test with (for example `C:\Workspaces\prueba-documento`) | `docs/en/mobile/local-development.md`, section 3.3 |

Android Studio is **not** needed.

---

## 3. Prepare the network (the most important part)

If something fails with the phone, it is almost always this. Do it once and check it.

### 3.1 Find out the PC's address on the network

In PowerShell:

```powershell
Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } | Select-Object InterfaceAlias, @{n="IP";e={$_.IPv4Address.IPAddress}}, @{n="Red";e={$_.NetProfile.Name}}, @{n="Tipo";e={$_.NetProfile.NetworkCategory}}
```

It shows something like this:

```
InterfaceAlias IP           Red                    Tipo
-------------- --           ---                    ----
Wi-Fi          192.168.1.5  Personal-WiFi-C5D-5Ghz Public
```

- **IP**: the PC's address on the Wi-Fi. In this document we use `192.168.1.5`: **replace it with yours in all the
  commands**.
- **Tipo** (Type): it has to be **Private**. If it says **Public**, continue with 3.2.

> It also appears in Expo's terminal when it starts: `Metro: exp://192.168.1.5:8081`.

### 3.2 Mark the network as Private

Windows treats **Public** networks (a bar, an airport) and **Private** ones (your home, your office) differently. On a
Public network the firewall does not let other devices, like the phone, connect to the PC.

If it is your home or office network:

1. **Settings** (Windows + I) → **Network & Internet** → **Wi-Fi**.
2. Click your network's name (the connected one).
3. In **Network profile type**, choose **Private**.

Check by repeating the command from 3.1: **Tipo** has to say **Private**.

> **On a truly public network do not change it.** Use the phone as a **portable Wi-Fi hotspot**: connect the PC to the
> phone's network and mark that network as Private.

### 3.3 Allow Node in the firewall

The first time the bridge or Expo start listening on the network, Windows shows **"Windows Defender Firewall has
blocked some features of this app"** for **Node.js**:

- tick **Private networks**;
- untick **Public networks**;
- click **Allow access**.

You need to be the PC's administrator to confirm it. If the dialog did not appear or you closed it, it is fixed from:
**Windows Security → Firewall & network protection → Allow an app through firewall → Change settings →** look for
**Node.js JavaScript Runtime** → tick **Private** → OK.

### 3.4 Networks that do not work

Some networks **isolate devices from each other**, even if they are on the same Wi-Fi: many company, hotel and
university networks, or the router's "guest networks". There the phone will never reach the PC. Solutions:

- use the phone as a **hotspot** and connect the PC to that network;
- or use the **published bridge** (section 11), which does not need the phone to reach the PC.

---

## 4. Start everything by hand, step by step

You are going to use **three terminals** on the PC. In VS Code: **Terminal** panel → **+**. Naming them helps:
`Bridge`, `opensoma`, `App`. Remember to replace `192.168.1.5` with your IP (3.1).

### 4.1 "Bridge" terminal: the local bridge, open to the network

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1
```

- `--ip 0.0.0.0`: it listens on **all** the PC's connections, including the Wi-Fi. Without this, it only serves
  requests from the same PC and the phone does not reach it.
- `--var MODO_PRUEBA:1`: it sends no emails, **the codes appear in this terminal**.

**Check on the PC:** it has to show `Ready on http://0.0.0.0:8787` and a list of addresses, among them
`http://192.168.1.5:8787`.

**Check on the phone (important):** in the phone's browser (Chrome) go to `http://192.168.1.5:8787/salud`. It has to
show `{"ok":true,"servicio":"opensoma-puente"}`.

> If the phone does not load that page, **do not continue**: it is the network or the firewall (section 3). Nothing
> that follows will work until this works.

### 4.2 "opensoma" terminal: opensoma with the local bridge

```powershell
cd D:\Workspaces\opensoma\desktop
$env:OPENSOMA_PUENTE="http://192.168.1.5:8787"; npm start
```

The **network** address is used, and not `127.0.0.1`, for a reason: the QR code opensoma shows carries the bridge's
address inside, and that way that QR also works from the phone.

When it opens:

1. Open the test project.
2. In the menu: **Mobile**.

**Check:** **"Tu cuenta de opensoma"** (Your opensoma account) with the status **Conectado** (Connected, green).

### 4.3 "App" terminal: the app, to open it with Expo Go

```powershell
cd D:\Workspaces\opensoma\mobile\app
$env:EXPO_PUBLIC_PUENTE="http://192.168.1.5:8787"; npx expo start --clear
```

- `EXPO_PUBLIC_PUENTE`: the app uses the local bridge, at the network address.
- `--clear`: deletes what Expo had saved, so you do not see an old version.

**Check:** it shows a **QR** and the line `Metro: exp://192.168.1.5:8081`.

### 4.4 Open the app on the phone

1. On the phone, open **Expo Go**.
2. Tap **Scan QR code** and point at the "App" terminal's QR. The first time, Expo Go asks for camera permission.
3. Expo Go downloads the app (the first time it takes a few seconds) and opens it.

**Check:** **"opensoma en tu celular"** (opensoma on your phone) appears with the box **"Entrá con tu email"** (Sign in
with your email).

> **If it does not load:** in the "App" terminal check whether it says `Opening on …` or shows an error. The most
> common cause is the network (section 3). Another option: in Expo Go, **Enter URL manually** →
> `exp://192.168.1.5:8081`.

> Every time you save a change in `mobile/app/src`, the app updates on its own on the phone. To reload it by hand,
> shake the phone (it opens Expo's menu) → **Reload**, or press `r` in the "App" terminal.

---

## 5. Sign in with the test account

The account is a test one: it lives in your PC's local bridge.

### 5.1 In opensoma

1. **Mobile** → an email, for example `prueba@opensoma.test` → **Enviarme el código** (Send me the code).
2. In the **"Bridge"** terminal this appears:
   ```
   [modo prueba] código para prueba@opensoma.test: 482913
   ```
3. Type it in opensoma → **Entrar** (Sign in). It has to say *"Entraste como prueba@opensoma.test"* (You signed in as
   …).

### 5.2 On the phone

1. **Entrá con tu email** → **the same email** → **Enviarme el código**.
2. A **new code** appears in the **"Bridge"** terminal: type it on the phone → **Entrar**.
3. In **Elegí tu PC** (Choose your PC), tap your PC (the one that says **Conectada**, Connected).

**Check:** the phone shows **Inicio** (Home) with your projects' dashboard, and in opensoma → Mobile → **Celulares y PCs
vinculados** (Linked phones and PCs) your phone appears, with its brand and model.

> The code expires after **10 minutes**, works **once**, and you can ask for **5 per hour** per email. Asking for a new
> one cancels the previous: always use the **last** one.

---

## 6. What to test

Everything in `docs/en/mobile/local-development.md`, section 6 (sessions, approve, questions, new order, team,
architect, several PCs, unlink). With the real phone, also:

| What | How | What has to happen |
|---|---|---|
| **Link with the QR code** (with the camera) | If you are already linked: **PCs → Vincular otra PC** (Link another PC). If not, **Escanear el código QR → Permitir la cámara** (Scan the QR code → Allow the camera), and point at opensoma's QR (**Vincular celular…**, Link phone…, on Home, or **Mobile** inside a project) | The phone scans the QR on the PC's screen and is linked without email |
| **Pull to refresh** | In Home, Sessions or Questions, swipe down | The list updates |
| **Background** | Leave the app and come back | The app stops asking for data while you are not looking at it and resumes when you come back |
| **Rotation and font sizes** | Phone settings → font size | The app stays readable |

**Push notices:** with Expo Go on Android they do not arrive; Expo removed them from Expo Go. To test them you need the
installed app (APK) with the FCM credentials: `docs/en/guide/09-mobile-app.md`, section 9.4.

---

## 7. If the PC's address changes

The router may give the PC **another IP**, for example the next day or when you reconnect. If that happens:

1. Find out the new one (3.1).
2. Turn everything off (section 8) and start it again with the new IP (section 4, or the script in section 10, which
   detects it on its own).
3. On the phone, the linked PC keeps the old address: **Más → Desvincular** (More → Unlink) → **Salir** (Sign out, in
   **Elegí tu PC**) and sign in again.

So that it does not change, you can reserve the PC's IP in the router ("static DHCP" or "address reservation"). Each
router does it differently.

---

## 8. Turn everything off and start from scratch

### Turn off

**By hand:** `Ctrl+C` in the App, opensoma and Bridge terminals (in that order). On the phone you can close Expo Go.

**With the script** (it works the same for this way and for the emulator one):

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

If you are not using the emulator, it does not matter: the script says "no estaba corriendo" (it was not running) and
continues. Options: `-BorrarDatos` (also deletes the test accounts) and `-Simular` (shows what it would turn off,
without turning anything off).

### Start from scratch

- **Test accounts, PCs and phones:** with the bridge off,
  `Remove-Item -Recurse -Force D:\Workspaces\opensoma\mobile\bridge\.wrangler\state`, or the script with
  `-BorrarDatos`.
- **What the app saved on the phone:** **Más → Desvincular** and **Salir** (in **Elegí tu PC**). Or on the phone: Settings →
  Apps → Expo Go → Storage → **Clear data**.
- **opensoma's phone configuration** (PC id, session): with opensoma closed, delete
  `%APPDATA%\opensoma\movil.json`.

---

## 9. Common problems

| Problem | What to do |
|---|---|
| On the phone, `http://<IP>:8787/salud` **does not load** | 1) Same Wi-Fi? 2) Is the network **Private** (3.2)? 3) Node allowed in the firewall for private networks (3.3)? 4) Was the bridge started with `--ip 0.0.0.0`? 5) Does the network isolate devices (3.4)? Try with the phone's hotspot |
| Expo Go: *"Could not connect to the server"* or it keeps loading | The same as above, but with port 8081. If the network isolates devices: `npx expo start --tunnel --clear` (the app travels over the internet). The bridge still has to be reachable: if not, use the published bridge (section 11) |
| Expo Go: *"Project is incompatible with this version of Expo Go"* | Update Expo Go from Google Play (the app uses SDK 57) |
| The app shows the **old screen** (only QR) | `r` in the App terminal, or restart it with `--clear`. On the phone: shake → **Reload** |
| The app says **"Sin conexión a internet"** (No internet connection) when asking for the code | The phone does not reach the bridge: check `http://<IP>:8787/salud` from the phone (4.1) |
| opensoma → Mobile does not change to **Conectado** | Is the bridge running? Did you use the same IP in `OPENSOMA_PUENTE`? Did the PC's IP change (section 7)? |
| **"La PC no está conectada"** (The PC is not connected) on the phone | You are watching a PC with opensoma closed: on Inicio, tap the card of a PC with the green dot, or open opensoma on that PC |
| The codes do not appear in the **"Bridge"** terminal | The app or opensoma are using another bridge: check that `EXPO_PUBLIC_PUENTE` and `OPENSOMA_PUENTE` have the same address, and restart with `--clear` |
| **"Pediste muchos códigos"** (You asked for too many codes) | Limit of 5 per hour per email: use another email (`prueba2@opensoma.test`) |
| The script says the network is **PÚBLICA** (PUBLIC) | Mark it as Private (3.2), or use the phone's hotspot |
| The firewall dialog does not appear and it does not connect | Check the rule by hand (end of 3.3) |

---

## 10. Quick option: the script

`mobile\run-phone.ps1` does everything in section 4 on the PC: it detects the IP, starts the bridge open to the network,
opensoma and the app. The only thing you do is scan the QR with Expo Go.

### Requirements

Those of section 2 and the **network prepared** (section 3). The script does **not** change the network or the
firewall: you decide that.

### Run it

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-phone.ps1
```

If the PC has several connections (for example Wi-Fi and cable) and it detects the wrong one, give it the IP:

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-phone.ps1 -Ip 192.168.1.5
```

### What it does, in order

1. **Detects the PC's address** on the network, the connection that goes out to the internet, and shows it.
2. **Checks the network type:** if it is **Public**, it warns in yellow how to change it to Private. It does not change
   it.
3. **Bridge:** it opens the **"Puente (acá aparecen los códigos)"** window (Bridge: the codes appear here) with
   `wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1`. If there is already a bridge on port 8787, it warns.
4. **opensoma:** it opens the **"opensoma"** window with `OPENSOMA_PUENTE=http://<IP>:8787`.
5. **App:** it opens the **"App (escaneá el QR con Expo Go)"** window (App: scan the QR with Expo Go) with
   `EXPO_PUBLIC_PUENTE=http://<IP>:8787` and `--clear`.

At the end it shows the next steps:

1. open `http://<IP>:8787/salud` in the phone's browser to check;
2. scan the QR with Expo Go;
3. sign in on opensoma and on the phone with the codes from the "Puente" window (section 5).

### Turn off

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

### If the script fails

| Message | What to do |
|---|---|
| "No encuentro una conexión de red activa" (I cannot find an active network connection) | Connect to the Wi-Fi and run the script again |
| "la red … está marcada como PÚBLICA" (the network … is marked as PUBLIC) | Section 3.2 (or the phone's hotspot) |
| "Ya hay un puente local en el puerto 8787" (There is already a local bridge on port 8787) | Turn everything off with `stop-local.ps1` and run this script again (the bridge has to be open to the network) |
| It detects an IP that is not the Wi-Fi's | Use `-Ip <your IP>` (section 3.1) |
| A window shows an error | Look for it in section 9 |

---

## 11. Another way: with the published bridge

If the Resend key is already loaded in the opensoma bridge (`docs/en/mobile/opensoma-bridge.md`, section 6), the local
bridge is not needed: the phone and opensoma use the bridge published on Cloudflare and **the phone does not need to
reach the PC**. It works even if they are on different networks, or with the phone on mobile data.

1. **opensoma**, without variables:
   ```powershell
   cd D:\Workspaces\opensoma\desktop
   npm start
   ```
2. **The app**, without variables. With `--tunnel` the phone downloads the app even if it is not on your Wi-Fi:
   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   npx expo start --tunnel --clear
   ```
3. Scan the QR with Expo Go.
4. Sign in on opensoma and on the phone with your email: **the code arrives by real email**. While there is no own
   domain, Resend only sends to the Resend account's email.

In this way the accounts are the **real** ones of the published bridge, not the test ones.
