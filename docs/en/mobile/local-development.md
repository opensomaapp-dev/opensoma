# Run everything locally: opensoma + the phone app on the emulator

How to run on **a single Windows PC**, without Cloudflare and without sending emails, everything needed to test
opensoma with the phone app:

- the **Android emulator**, with the app;
- the **bridge** running on the PC, in *test mode*;
- **opensoma** connected to that bridge;
- the **app** open on the emulator and linked to opensoma with a test account.

It is useful to develop, to give demos and to test changes before publishing them. First it explains how to start each
part **by hand**, understanding what each one does. At the end, in [section 9](#9-quick-option-the-script), is the
**script** that does everything at once.

> For the complete architecture (what the bridge is, the accounts, security, Cloudflare and Resend) see
> `docs/en/mobile/opensoma-bridge.md`.
>
> **Little memory on the PC (8 or 12 GB) or do you prefer your real phone?** See
> `docs/en/mobile/development-with-phone.md`: the same, but with the app on your phone over Wi-Fi, without an emulator.

---

## Index

1. [What you are going to start](#1-what-you-are-going-to-start)
2. [Requirements (only once)](#2-requirements-only-once)
3. [Prepare the code (only once)](#3-prepare-the-code-only-once)
4. [Start everything by hand, step by step](#4-start-everything-by-hand-step-by-step)
5. [Sign in with the test account](#5-sign-in-with-the-test-account)
6. [What to test](#6-what-to-test)
7. [Turn everything off and start from scratch](#7-turn-everything-off-and-start-from-scratch)
8. [Common problems](#8-common-problems)
9. [Quick option: the script](#9-quick-option-the-script) (and [9.2 turn everything off](#92-turn-everything-off-the-stop-localps1-script))

---

## 1. What you are going to start

```
┌──────────────────────────── your PC ───────────────────────────────────────────────────────────┐
│                                                                                                 │
│  ┌─────────────────────┐    adb reverse     ┌─────────────────────────┐   WebSocket   ┌───────────────────┐
│  │ Android emulator    │ ─── 127.0.0.1:8787 ─▶ │ Local bridge (test      │ ◀──────────── │ opensoma   │
│  │  └ Expo Go          │                    │ mode) wrangler dev      │               │  └ panel (Next)   │
│  │     └ opensoma app  │ ◀── JS code ─────┐ │ port 8787               │               │  └ engine         │
│  └─────────────────────┘                  │ └─────────────────────────┘               └───────────────────┘
│                                           │
│                              ┌────────────┴────────┐
│                              │ Metro (Expo)        │
│                              │ port 8081           │
│                              └─────────────────────┘
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Part | What it is | Port | How it is started |
|---|---|---|---|
| **Emulator** | A virtual Android phone (Android Studio provides it). The app runs there | — | `emulator -avd <name>` |
| **Local bridge** | The same bridge that is published on Cloudflare, but running on your PC with Cloudflare's simulator (*wrangler dev*). In **test mode** it sends no emails: the sign-in code appears in its window | 8787 | `npx wrangler dev --port 8787 --var MODO_PRUEBA:1` |
| **adb reverse** | Makes `127.0.0.1:8787`, inside the emulator, be port 8787 of **your PC**. Without this, for the emulator "127.0.0.1" is itself and it does not find the bridge | — | `adb reverse tcp:8787 tcp:8787` |
| **opensoma** | The desktop app. When it opens a project it starts the **panel** (Next.js, on a free port it picks on its own) and connects to the bridge | picks one | `npm start` in `desktop`, with `OPENSOMA_PUENTE` pointing to the local bridge |
| **Metro (Expo)** | The app's development server: it passes the code to Expo Go on the emulator and reloads it when you change something | 8081 | `npx expo start` in `mobile/app`, with `EXPO_PUBLIC_PUENTE` pointing to the local bridge |
| **Expo Go** | Expo's app that runs the opensoma app without installing it. Expo installs it on the emulator on its own the first time | — | Expo opens it when you press `a` |

**The two key variables:**

- `OPENSOMA_PUENTE=http://127.0.0.1:8787` → opensoma uses the **local bridge** instead of the published one.
- `EXPO_PUBLIC_PUENTE=http://127.0.0.1:8787` → the app uses the **local bridge** instead of the published one.

Without these variables, opensoma and the app use opensoma's bridge published on Cloudflare. That one sends the codes by
real email.

---

## 2. Requirements (only once)

### 2.1 Programs

| Program | What for | How to check |
|---|---|---|
| **Node.js 22.6 or newer** | Runs the engine, opensoma, the panel, the bridge and Expo | `node -v` |
| **Git** | Get and update the code | `git --version` |
| **Android Studio** | Brings the Android SDK and the emulator | It opens and shows *Welcome to Android Studio* |
| **VS Code** (optional) | Editor; its terminals work for all of this | — |

Installing Node and Git is in `docs/en/guide/01-prepare-windows.md`.

> **Memory:** the emulator uses about 3 to 4 GB of RAM; opensoma and the panel, about the same. With 16 GB it works well.
> With 8 GB it is tight: close what you do not use.

### 2.2 Android Studio, the SDK and the virtual phone

1. **Install Android Studio** from https://developer.android.com/studio with the default options. The first time, in
   the wizard choose **Standard** and accept the licenses. It downloads the SDK and the emulator, several GB.
2. **SDK components:** in Android Studio, **More Actions → SDK Manager**:
   - **SDK Platforms** tab: tick **Android 16 (Android SDK Platform 36)**;
   - **SDK Tools** tab: tick **Android SDK Build-Tools**, **Android Emulator** and **Android SDK Platform-Tools**;
   - click **Apply**.
3. **Acceleration:** if the emulator does not start or is very slow, turn on virtualization: Start menu → "Turn Windows
   features on or off" → **Windows Hypervisor Platform** → OK → restart.
4. **Create the virtual phone:** **More Actions → Virtual Device Manager → Create virtual device**. Choose a model (for
   example *Medium Phone* or *Pixel 8*) and a system image with **Google Play**, Android 16 or 15. Click **Finish**.

### 2.3 Environment variables (to use `emulator` and `adb` from any terminal)

In PowerShell, it does not need to be as administrator:

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdk, "User")
$path = [Environment]::GetEnvironmentVariable("Path", "User")
[Environment]::SetEnvironmentVariable("Path", "$path;$sdk\platform-tools;$sdk\emulator", "User")
```

It adds the SDK folders to your user PATH without touching the rest. Do not use `setx PATH`: it truncates the PATH if
it is long.

**Close all the terminals and VS Code, and open them again.** Then check:

```powershell
adb --version
emulator -list-avds
```

`adb` has to show its version and the list, the virtual phone's name (for example `Medium_Phone_API_37.0`). **Write that
name down**: you will use it in step 4.1.

> If you do not want to touch the variables, in all the commands you can use the full path:
> `& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe"` and `& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"`.

---

## 3. Prepare the code (only once)

In these examples the code is in `D:\Workspaces\opensoma`. If you have it somewhere else, change the path in all the
commands.

### 3.1 Install each part's dependencies

Each part has its own dependencies (engine, panel, opensoma, bridge and app). A single command installs them all:

```powershell
cd D:\Workspaces\opensoma
npm run install:all
```

Repeat it every time you update the code with `git pull`, in case the dependencies changed.

### 3.2 Build the panel

With opensoma closed:

```powershell
cd D:\Workspaces\opensoma
npm run build:panel
```

opensoma uses the built panel, which is what it finds in `panel\.next`. Afterwards, when the panel's or the engine's code
changes, opensoma builds the new version on its own, in the background ([Build and run](../development/build-and-run.md),
section 3.2). **With opensoma open, never build over `panel\.next`.**

### 3.3 A project to test with

opensoma works on a **project**, a folder with a team of agents. To test, one that already has a run done is best, for
example `C:\Workspaces\prueba-documento`. If you do not have any, in opensoma: **Abrir carpeta** (Open folder) → an empty
folder → **Inicializar** (Initialize), and build the team from **Primeros pasos** (First steps).

> Do not use a client's real project to test: use a copy or a test folder.

---

## 4. Start everything by hand, step by step

You are going to use **five terminals**. In VS Code: **Terminal** panel → **+** button for each one. It is good to name
them (right click on the tab → *Rename*): `Emulator`, `Bridge`, `adb`, `opensoma`, `App`.

**The order matters:** the emulator and the bridge first, then the connection between the two, then opensoma and lastly
the app.

### 4.1 "Emulator" terminal: turn on the virtual phone

```powershell
emulator -avd Medium_Phone_API_37.0 -no-snapshot-load
```

Use the name you wrote down in 2.3. A window with the phone opens.

`-no-snapshot-load` does a **cold boot**. It takes a bit longer, but avoids a problem: when restoring the state saved
the previous time, sometimes the emulator is left with `adb` hung, and Expo cannot open the app.

**Check:** wait to see the **Android home screen**, with icons and Google's search bar. The first time it may take 1 or 2
minutes. Leave this terminal open: if you close it, the emulator turns off.

### 4.2 "Bridge" terminal: the local bridge in test mode

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npx wrangler dev --port 8787 --var MODO_PRUEBA:1
```

- `--port 8787`: the port where it listens.
- `--var MODO_PRUEBA:1`: test mode. It sends no emails: **the sign-in codes appear in this terminal**.

**Check:** it has to say `Ready on http://127.0.0.1:8787`. Open `http://127.0.0.1:8787/salud` in the browser: it has to
show `{"ok":true,"servicio":"opensoma-puente"}`.

**Keep this terminal in sight:** you will read the codes here.

> The local bridge stores its data (accounts, PCs, phones) in `mobile\bridge\.wrangler\state`. It is kept from one time
> to the next. To delete it, see section 7.

### 4.3 "adb" terminal: connect the emulator with your PC

```powershell
adb reverse tcp:8787 tcp:8787
```

It shows nothing if it goes well.

**Check:**

```powershell
adb reverse --list
```

It has to show a line with `tcp:8787 tcp:8787`.

> **Repeat it every time you restart the emulator:** it is lost when it turns off.

### 4.4 "opensoma" terminal: opensoma with the local bridge

```powershell
cd D:\Workspaces\opensoma\desktop
$env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm start
```

- `$env:OPENSOMA_PUENTE=...` tells opensoma to use the local bridge. It is valid only for this terminal.
- `npm start` opens opensoma from the code (not the installed version).

When it opens:

1. Open the test project (for example `C:\Workspaces\prueba-documento`).
2. In the menu on the left: **Mobile**.

**Check:** at the top it has to say **"Tu cuenta de opensoma"** (Your opensoma account) with the status **Conectado**
(Connected), in green. If it says "Conectando…" (Connecting…) for more than a few seconds, check that the "Bridge"
terminal is still open.

### 4.5 "App" terminal: the app on the emulator

```powershell
cd D:\Workspaces\opensoma\mobile\app
$env:EXPO_PUBLIC_PUENTE="http://127.0.0.1:8787"; npx expo start --clear
```

- `$env:EXPO_PUBLIC_PUENTE=...` makes the app use the local bridge.
- `--clear` deletes what Expo had saved from before. It avoids seeing an old version of the app.

When the QR and the menu appear, **press `a`** in this terminal. Expo installs **Expo Go** on the emulator (the first
time) and opens the opensoma app.

**Check:** on the emulator **"opensoma en tu celular"** (opensoma on your phone) has to appear with the box **"Entrá con
tu email"** (Sign in with your email). If you see the old screen, the one with only the QR code, press **`r`** in this
terminal to reload.

> This terminal's keys: `a` opens on Android, `r` reloads the app, `j` opens the debugging tools and `Ctrl+C` turns it
> off. Every time you save a change in `mobile/app/src`, the app updates on its own.

---

## 5. Sign in with the test account

The account is only for testing: it lives in the local bridge and has nothing to do with the published one.

### 5.1 In opensoma

1. **Mobile** → type any email, for example `prueba@opensoma.test` → **Enviarme el código** (Send me the code).
2. In the **"Bridge"** terminal this appears:
   ```
   [modo prueba] código para prueba@opensoma.test: 482913
   ```
3. Type that code in opensoma → **Entrar** (Sign in).

**Check:** it says *"Entraste como prueba@opensoma.test. En la app del celular entrá con el mismo email y vas a ver esta
PC."* (You signed in as …; in the phone app sign in with the same email and you will see this PC.)

### 5.2 In the app (emulator)

1. **Entrá con tu email** → **the same email** → **Enviarme el código**.
2. A **new code** appears in the **"Bridge"** terminal: type it in the app → **Entrar**.
3. **Elegí tu PC** (Choose your PC) appears, with your PC (the PC's name, open project, **Conectada**, Connected). Tap
   it.

**Check:**

- the app shows **Inicio** (Home) with the dashboard of the PC's projects;
- in opensoma → Mobile, under **Celulares vinculados** (Linked phones) the emulator appears (for example "Google
  sdk_gphone64").

> The code expires after **10 minutes** and works **only once**. You can ask for **5 per hour** per email. If you go
> over, use another email (`prueba2@opensoma.test`).

> If in **Elegí tu PC** two appear with the same name, choose the one that says **Conectada**. The other one is from an
> earlier test; to clean it, see section 7.

---

## 6. What to test

| What | Where | What has to happen |
|---|---|---|
| See the projects | App → **Inicio** | The dashboard of all the PC's projects (like opensoma's home), with the sessions that are working |
| See the sessions | **Inicio** → tap a project | The project's list of sessions, with status, tasks and cost |
| A live session | Tap a session | Status, tasks, activity (it updates on its own) and the delivery report |
| Approve | A run that waits for approval | **Aprobar y seguir** (Approve and continue) or **Pedir cambios** (Ask for changes): in opensoma the run continues or goes back to work |
| Questions | App → **Consultas** (Questions) | The agents' questions. When you answer, in opensoma the run continues |
| New order | App → **Nueva** (New, center button) | A session is created in opensoma, with specification, team and which session it starts from if you choose them. **Watch out: it puts the agents to work for real and spends usage of your plans** |
| Team and tools | App → **Más** (More) | The project's team and whether any tool ran out of usage |
| Architect | App → **Más → Armar el equipo con IA** (Build the team with AI) | List of proposals; a new proposal puts the architect to work (it spends usage) |
| Link another PC | App → **PCs** (next to the PC's name) → **Vincular otra PC** (Link another PC) | It is added to the list; the ones that were already there stay linked and send notices |
| Switch PC | App → **PCs** → choose one | It switches to watching that PC without linking again |
| Unlink | App → **Más → Desvincular** (Unlink; the one you are watching) or the **✕** in **PCs**, or opensoma → Mobile → **Desvincular** | The phone stops seeing that PC; the others stay |
| Closed list | — | From the phone you cannot open the Reviewer, the terminals or the keys (opensoma blocks it) |

**Test a question without spending usage**, simulating an agent's question. In another terminal, with an existing run:

```powershell
cd C:\Workspaces\prueba-documento
node --input-type=module -e "import { askPerson } from 'file:///D:/Workspaces/opensoma/engine/src/run/questions.mjs'; console.log(askPerson(process.cwd(), '<run-id>', { from: 'redactor', label: 'prueba', question: '¿El informe lleva logo?' }).id)"
```

Replace `<run-id>` with one from `.opensoma\runs`. The question appears in the app (Questions and the run) and in
opensoma. After testing, delete that run's `.opensoma\runs\<id>\consultas` folder.

**Push notices cannot be tested on the emulator with Expo Go:** the installed app (APK) and the FCM credentials are
needed. See `docs/en/guide/09-mobile-app.md`, section 9.4.

---

## 7. Turn everything off and start from scratch

### Turn off by hand

In each terminal, **`Ctrl+C`**, in this order: App, opensoma (or close its window), Bridge. Lastly close the emulator (its
window or `Ctrl+C` in the "Emulator" terminal).

### Turn off with the script

`mobile\stop-local.ps1` turns everything off at once, whether it was started by hand or with the script (see 9.2):

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

### Start from scratch (delete test accounts, PCs and phones)

With the bridge off:

```powershell
Remove-Item -Recurse -Force D:\Workspaces\opensoma\mobile\bridge\.wrangler\state
```

This deletes **only** the local test bridge's data. The bridge published on Cloudflare is not touched.

### Delete opensoma's phone configuration (PC id, session)

If you want opensoma to start as a new PC: with opensoma closed, delete `%APPDATA%\opensoma\movil.json`. It is
created again on its own, with another id.

### Delete what the app saved on the emulator

On the emulator: **Settings → Apps → Expo Go → Storage → Clear data**. Or, in the app, **Más → Desvincular** and then
**Salir de la cuenta** (Sign out of the account).

---

## 8. Common problems

| Problem | What to do |
|---|---|
| `emulator` or `adb` "is not recognized as a command" | You did not close and open the terminal after step 2.3, or you did not do that step. Use the full path (note in step 2.3) |
| `adb` hangs, or Expo does not open the app when you press `a` | The emulator restored a saved state and got stuck. Close it and turn it on **cold**: `emulator -avd <name> -no-snapshot-load` (or Android Studio → Device Manager → ⋮ → **Cold Boot Now**) |
| The emulator does not start or is very slow | Turn on the **Windows Hypervisor Platform** (2.2) and restart. Close heavy programs |
| The "Bridge" terminal says port 8787 is in use | Another bridge was left on. `Get-Process workerd \| Stop-Process` and repeat 4.2 |
| opensoma → Mobile does not change to **Conectado** | Does the "Bridge" terminal say `Ready`? Did you open opensoma with `$env:OPENSOMA_PUENTE=...` **on the same line** as `npm start`? |
| opensoma shows an old version of the panel | Wait for the new-version notice, or **Ver → Usar la versión nueva del panel** (View → Use the new panel version; 3.2) |
| In the app: **"Sin conexión a internet"** (No internet connection) | The `adb reverse` (4.3) is missing, or the emulator restarted: repeat it |
| The app shows the **old screen** (only QR) | `r` in the "App" terminal; if it persists, `Ctrl+C` and `npx expo start --clear`. If it persists, close Expo Go on the emulator and press `a` |
| The app does not use the local bridge (the codes do not appear in "Bridge") | You started Expo without `$env:EXPO_PUBLIC_PUENTE=...`. Repeat 4.5 exactly |
| When pressing `a`: *"Activity class … HomeActivity does not exist"*, or *"System UI isn't responding"* on the emulator | The emulator got stuck: turn it off, turn it on cold (`-no-snapshot-load`), wait for the home screen and press `a`. If it persists: `adb uninstall host.exp.exponent` and `a` |
| When pressing `a`: "no devices" | The emulator is still starting: wait for the home screen and press `a` again |
| **"La PC no está conectada"** (The PC is not connected) in the app | You are watching an old PC or one with opensoma closed: tap **PCs** and choose the one that says **Conectada** (remove the old one with its **✕**) |
| **"Pediste muchos códigos"** (You asked for too many codes) | Limit of 5 per hour per email: use another email or wait |
| **"El código venció"** (The code expired) or **"Código incorrecto"** (Wrong code) | Use the **last** code that appeared in "Bridge" (asking for a new one cancels the previous) |
| Expo warns *"An update for expo is available"* | It can be ignored. To update: `npx expo install --fix` in `mobile/app` |
| `expo-notifications` error in Expo Go | Old version of the app: update the code (`git pull`) and repeat 4.5 with `--clear` |

---

## 9. Quick option: the script

Everything in section 4 (emulator, bridge, adb reverse, opensoma and the app) is done by a single script:
`mobile\run-local.ps1`.

### Requirements

The same as sections 2 and 3: Android Studio with a virtual phone created, the dependencies installed
(`npm run install:all`) and the panel built (`npm run build:panel`). The script does **not** install anything.

### Run it

In a PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-local.ps1
```

`-ExecutionPolicy Bypass` allows running the script only this time, without changing Windows' configuration.

### What it does, in order

1. **Emulator:** if none is on, it turns on the first virtual phone it finds, cold and minimized (its messages go to
   `%TEMP%\opensoma-emulador.log`).
2. **Bridge:** if it is not already running, it opens a **"Puente (acá aparecen los códigos)"** window (Bridge: the codes
   appear here) with the local bridge in test mode.
3. **Connects the emulator with the PC** (`adb reverse tcp:8787 tcp:8787`): it retries until Android is ready, about 3
   minutes at most. If it cannot, it shows you the command to do it by hand.
4. **opensoma:** it opens a **"opensoma"** window that starts opensoma with `OPENSOMA_PUENTE` pointing to the local
   bridge.
5. **App:** it opens an **"App"** window that starts Expo with `EXPO_PUBLIC_PUENTE` and `--clear`. When the emulator
   shows the home screen, **press `a` in that window** to open the app. It does not open on its own on purpose: if the
   emulator was not responding yet, Expo closed entirely.

When it finishes it shows **"Listo"** (Ready) with the next steps. From there continue with
[section 5](#5-sign-in-with-the-test-account): in opensoma open the project and sign in with the email, and in the app,
the same. The codes appear in the **"Puente"** window.

### If the script fails

| Message | What to do |
|---|---|
| "No encuentro el SDK de Android" (I cannot find the Android SDK) | Install Android Studio and the components (2.2) |
| "No hay ningún celular virtual" (There is no virtual phone) | Create it in Android Studio → Virtual Device Manager (2.2, point 4) |
| When pressing `a`: *"Activity class … HomeActivity does not exist"*, or on the emulator *"System UI isn't responding"* | The emulator got stuck (little memory, or it started with a saved state). Turn it off, turn it on cold (4.1), wait for the home screen and press `a` again. If it persists: `adb uninstall host.exp.exponent` and `a` (Expo reinstalls Expo Go) |
| "No pude conectar el emulador con la PC" (I could not connect the emulator with the PC) | The emulator is slow or got stuck: close it, turn it on cold (4.1) and run the script again. What is already running (emulator, bridge) is not opened again |
| One of the windows shows an error | It is the same step as in section 4: look for the error in section 8's table |

---

## 9.2 Turn everything off: the `stop-local.ps1` script

It turns off everything `run-local.ps1` starts, or what you started by hand following section 4:

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

### What it does, in order

1. **App:** stops Expo / Metro (the "App" window or your terminal's `npx expo start`).
2. **opensoma:** closes opensoma (the one in the `desktop` folder) and its panel.
3. **Bridge:** stops the local bridge (Wrangler and the `workerd` simulator).
4. **Emulator → PC connection:** removes port 8787's `adb reverse`.
5. **Emulator:** turns it off (first it asks through `adb`; if it does not answer, it kills the process).

At the end it shows **"Listo: todo apagado."** (Ready: everything off). Each part says ✓ if it turned it off, or "no
estaba corriendo" (it was not running).

It only stops processes of **this opensoma folder** (opensoma, `mobile\app`, `mobile\bridge`) and the Android emulator.
It does not touch other Node programs, other panels or the bridge published on Cloudflare.

> Expo is recognized by `expo start`: if you have **another** Expo project running at the same time, it is stopped too.

### Options

| Option | What it does |
|---|---|
| `-DejarEmulador` | Turns everything off except the emulator, so it starts faster next time |
| `-BorrarDatos` | Also deletes the local bridge's test data: accounts, PCs and phones. It is "start from scratch" (section 7) |
| `-Simular` | Shows what it would turn off, with each process, **without turning anything off**. Useful to check first |

Examples:

```powershell
# See what it would turn off, without turning anything off
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -Simular

# Turn everything off except the emulator
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -DejarEmulador

# Turn everything off and start from scratch next time
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -BorrarDatos
```

### Typical cycle

```powershell
# Start
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-local.ps1
# … test …
# Turn off (keeping the emulator for next time)
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -DejarEmulador
```
