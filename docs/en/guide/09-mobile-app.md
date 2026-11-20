# 9. Try the phone app (emulator and real phone)

Two ways to try the opensoma app **before installing it as the final app**:

| Way | For what | Push notifications |
|---|---|---|
| **Android emulator** on the PC | Try it without the phone, from VS Code | No |
| **Your phone with Expo Go** | Try it in your hand, with the camera to scan the QR | No (Expo Go does not support them) |

To get push notifications you have to install it as an app (APK, section 9.4).

**Before:** the bridge deployed and opensoma **Conectado** (Connected) (document 8).

---

## 9.1 Prepare the app (only once)

In PowerShell or in the VS Code terminal:

```powershell
cd D:\Workspaces\opensoma\mobile\app
npm install
```

## 9.2 Android emulator from VS Code

### What to install

| What | For what |
|---|---|
| **Android Studio** | Brings the Android SDK and the emulator. After that you hardly open it: it is used from VS Code |
| VS Code extension **Android iOS Emulator** (by Diemas Michiels) | Optional: starts the emulator with a VS Code command |
| VS Code extension **Expo Tools** | Optional: `app.json` autocompletion and debugging |

> **Memory:** the emulator uses about 3 to 4 GB of RAM. With 16 GB it runs fine; with 8 GB it is tight. Close what you
> do not use.

### Step 1: install Android Studio

1. Download it from **https://developer.android.com/studio** and install it with the default options.
2. The first time you open it, in the wizard choose **Standard** and accept the licenses. It downloads the SDK and the
   emulator (several GB, it takes a while).
3. If at the end it warns about **hardware acceleration**, accept what it proposes. If it asks to enable the **Windows
   Hypervisor Platform**: Start menu → "Turn Windows features on or off" → check **Windows Hypervisor Platform** → OK →
   restart.

### Step 2: check the SDK components

In Android Studio: **More Actions → SDK Manager**, or Settings → Languages & Frameworks → Android SDK.

- **SDK Platforms** tab: check **Android 16 (Android SDK Platform 36)**.
- **SDK Tools** tab: make sure **Android SDK Build-Tools**, **Android Emulator** and **Android SDK Platform-Tools** are
  checked.
- Note the **Android SDK Location**. It is usually `C:\Users\<your user>\AppData\Local\Android\Sdk`.
- Click **Apply**.

### Step 3: environment variables

So VS Code and Expo find the SDK. In PowerShell (it does not need to be as administrator):

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdk, "User")
$path = [Environment]::GetEnvironmentVariable("Path", "User")
[Environment]::SetEnvironmentVariable("Path", "$path;$sdk\platform-tools;$sdk\emulator", "User")
```

It adds the SDK folders to your user PATH without touching the rest. Do not use `setx PATH`: it cuts the PATH if it is
long.

**Close VS Code and PowerShell and open them again.** Otherwise they do not see the new variables.

**Check**, in a new terminal:

```powershell
adb --version
emulator -list-avds
```

`adb` has to show its version. The list of emulators may still be empty.

### Step 4: create the virtual phone

In Android Studio: **More Actions → Virtual Device Manager → Create virtual device**.

1. Choose a model, for example **Pixel 8** → Next.
2. Choose a system image with **Google Play** (Play icon), Android 16 or 15. Click the little arrow to download it →
   Next → **Finish**.
3. You can close Android Studio now.

### Step 5: start the emulator from VS Code

In the VS Code terminal:

```powershell
emulator -list-avds
emulator -avd Pixel_8
```

Use the exact name the list shows. With the **Android iOS Emulator** extension: `Ctrl+Shift+P` → **Emulator** → choose
the virtual phone.

The first time it takes one or two minutes to start.

### Step 6: open the app on the emulator

With the emulator already on, in another VS Code terminal:

```powershell
cd D:\Workspaces\opensoma\mobile\app
npx expo start
```

When the menu appears, press **`a`**. Expo installs **Expo Go** on the emulator and opens the opensoma app.

**Linking on the emulator:** the emulator's camera does not see your screen, so instead of the QR code you sign in with
the email. With the local bridge in test mode, the code appears in the bridge's terminal (see
[local development](../mobile/local-development.md), section 5):

1. In opensoma → **Configuración → Mobile → Tu cuenta de opensoma** (Settings → Mobile → Your opensoma account): your email → the
   code from the bridge's terminal → **Entrar** (Sign in).
2. In the app: **Entrar con mi email** → the same email → the new code → **Entrar** → choose your PC.

While `npx expo start` keeps running, every change in the code shows instantly on the emulator.

## 9.3 Your phone with Expo Go

1. On the phone, install **Expo Go** from Google Play.
2. Connect **the phone and the PC to the same Wi-Fi network**.
3. On the PC:

   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   npx expo start
   ```

4. Open **Expo Go** → **Scan QR code** → scan the QR that appears in the terminal. The opensoma app opens.
5. **Link:** on opensoma's home screen, **Vincular celular…** (Link phone; there is no need to open a project), or inside a
   project, **Configuración → Mobile**: the QR code appears there, big. In the app click **Permitir la cámara** (Allow the
   camera) and point at the QR on the PC's screen.
6. Done: you will see the runs of the project open in opensoma.

> The first time Windows may ask whether **Node.js** can use the network: allow it on **private networks**. Otherwise
> the phone does not reach the PC.

**If the phone does not load the app** (different networks, company Wi-Fi that isolates devices, mobile data):

```powershell
npx expo start --tunnel
```

It goes through an internet tunnel. The first time it may ask to install `@expo/ngrok`: answer yes.

> Expo Go works while `npx expo start` is running on the PC. To have the app always, install it as an APK (9.4).

## 9.4 Install it as an app (APK, with push notifications)

You need a free account at **https://expo.dev/signup**. From `mobile\app`:

```powershell
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --profile preview --platform android
```

- `login` opens the browser to sign in to your Expo account.
- `init` creates the project on your account and writes its id in `app.json`. The app uses it for notifications.
- `build` builds the APK on Expo's servers (free, 10 to 20 minutes). When it finishes it gives you a link and a QR to
  download it.

On the phone: open the link, download the APK and install it. Android asks to allow **installing apps from this
source**: accept. Then open **opensoma** and link it as in 9.3.

**Push notifications:** for Android, Expo needs your project's Firebase (FCM) credentials. They are uploaded once:
https://docs.expo.dev/push-notifications/fcm-credentials/. Without that the app works the same, but without
notifications. In the app: **Más → Activar los avisos** (More → Turn on notifications) tells you whether they are
active or what is missing.

**What gets uploaded:** the `.easignore` at the repository root makes EAS upload only the app (~1 MB) with Firebase's
`google-services.json`. To see what it would upload, without spending one of the month's free builds:

```powershell
npx eas-cli build:inspect -p android -e preview --stage archive --output C:\temp\eas-archive
```

**Expo free plan:** it brings a number of Android builds per month. If they run out, `build` offers to move you to a
paid plan: answer **N** and wait for it to renew (the message says the date), or keep testing with Expo Go (9.3).

## What the app has

| Screen | What you see |
|----------|---------|
| **Inicio** (Home) | The same board as opensoma's home screen: consumption of all your projects, cards per tool, charts and the **sessions working right now**, with their progress |
| **Nueva** (New) | Give an order to a project's team, as in opensoma: the order, an optional **specification** (a Notion link or another page, or project files such as `REQUEST.md`, one per line; with a specification, the order is optional), the **team** if the project has more than one and which session it **starts from** (by default, where the project is now). Files from other folders of the PC are chosen from opensoma |
| **Consultas** (Questions) | Questions from the agents waiting for your answer |
| **Chat** | Talk with a tool or a role |
| **Más** (More) | The project's sessions, **Armar equipo con IA** (Build a team with AI), chatting with an agent, AI consumption, tools, the **Oficina** (Office), **Pisos** (Floors), integrations, notifications and linking |
| New project | Create a project by typing only its name: it becomes a folder inside the one you chose on the PC (**Configuración → Mobile → Proyectos nuevos desde el celular**, New projects from the phone) |
| A session | Team, tasks and live activity; **approve**, request changes and **resume**. The activity tells the same as the panel's, in short: steps, send-backs, questions, verifications, branch integrations, the pull request and its review, and every time a role continues with another tool (fallback, out of usage, hung, no session) and with which one. After you tap one, the buttons hide until the session changes state (so it is not pressed twice) |
| Consumption | Everything **Observability** shows on the PC, for the project or for a session (from the session: "Consumo de IA de esta sesión"), in four tabs: **Resumen** (Summary: tokens, credits, calls, time, cache and coverage, with how much they changed against the previous period; per day; what the tokens are made of), **Desglose** (Breakdown: by tool, team, role, model and session), **Rendim.** (Performance: finished tasks, what one costs, rework, usage by stage, whether the savings work, file reads and giant outputs) and **Llamadas** (Calls: each one; tap it to see its detail) |
| Tools | The ones opensoma supports and the ones you have installed on the PC, with their logos |
| **Oficina** (Office) | Your team working as agents, just like in the panel, **full screen and with the phone sideways** (the screen rotates on its own; when you leave it goes back to portrait). It opens from **Más → Oficina** or, in a session, with **Ver en la Oficina** (View in the Office); it sets itself to the session's state (if the project has no session yet, it first asks you for a **Nueva sesión**, like the New tab; if the last one finished, you see it finished) and, if it is stopped or waiting for you, the **Cómo seguir** (How to continue) bar lets you approve, answer, resume, stop and unblock it (a hint, skipping a task or another tool) without going to the PC. The **Consola** pill opens the activity, the questions between agents and the session's send-backs. At the top you choose the session and what to watch (**En vivo** live, **Repetir** replay, **Demo**; in the demo, **Chico** small or **Grande** large, a team of about 50 agents). With a large team the office is laid out in zones, each one with its board hanging on the left wall (tap it and that zone's board opens), and the camera zooms in: drag with one finger to move, pinch with two to zoom in or out; on its own it **follows the action** (and the agent you tap), at the top right is the **minimap** (tap it to go there) and, if someone needs you outside what you see, a warning appears on the edge: tap it and the camera goes to them. In an agent's card, **Ver en la oficina** takes you to its agent. Tap an agent to open its **terminal**, on the side, with what it does live (from there, its **card** with the **Chat** button); when the session finishes well, the **level complete** screen appears with stars and the result (later, with **Resultado** at the top). Tap the whiteboard for the **tasks** (tap one for its detail, with **Volver al pizarrón**, back to the whiteboard), a wall screen for **observability**, the door or the rack. The chat goes on the side of the scene, with attachments; you can have one per agent and minimize them: the pill turns yellow when the agent answers you. If you just updated the app, the Office needs the new version installed to rotate the screen (in Expo Go it works directly) Tapping an agent shows its card with its **deck of cards** (its class, its tool, its powers and items) and its achievements, and from there you open its **chat**: while it answers you see what it is doing and how many seconds it has taken, you have one-tap **quick requests** ("What are you up to?", "Sum up the latest"…), and if you minimize the chat the answer shows up in a bubble over its pill with **See it all**. |
| **Pisos** (Floors) | The project as a building: one floor for each PC you have linked that has the same project (the same repository), with its team (lit up when working), its session, the project tasks it took and, if it has a tool out of quota, which one and until when. With two or more PCs, the **Entrar al edificio** button (Enter the building; it is also on **Inicio**) opens, full screen and with the phone sideways, the game's building (each PC, an office with its team; on the pavement, the project's fronts): tap an office to switch to that PC or a folder to see that front; each office has its colour (the suit and the sign of its You, and a dot on its floor), the same as on the PCs; in the Office, the people are dressed as you left them on the PC, and while another office asks you for something (or you wait for what you asked) the video call shows on the meeting room screen, as on the PC, and the conversation is in **Pedidos entre oficinas** (with **Mensaje** you write to them); two fingers zoom. The floor that pulses is waiting for you. The ground floor is the project board, the one all PCs share: how many tasks there are, what is in progress and what can be started. Above it, **Marcha del proyecto** (Project progress) says how many fronts are done, when it ends at this pace, whether it will make the target date (set from the PC) and which fronts are worth a look (out of quota, waiting for a person, stuck). Each floor shows first the **default team** that project has on that PC ("Equipo backend") and, smaller, the PC's name: that way you know which one to switch to when you want work of that trade (the same in the list of PCs when linking). Tap a floor to switch to that PC. The board is viewed from the phone; tasks are taken and launched from the PC. It opens from **Más → Pisos** |

If there is no project open in opensoma, the app uses the most recent one.

## Several PCs on the same phone

The phone can have **several PCs linked at the same time** (for example, three test machines). Each one has its own link
and **they all send you notifications**. The notification's title says which PC it is from and, when you tap it, the app
switches to that PC and opens the session.

- **Add another PC:** on Inicio, at the top, are your PCs, one card each; next to them, **Vincular otra PC** (Link
  another PC; or **Más → Vincular otra PC**). Scan the QR from **Vincular celular…** (opensoma's home screen) of the other machine, or choose it
  with your account. The ones you already had stay linked. **Cancelar** (Cancel) goes back without changing anything.
- **Switch from one PC to another:** on Inicio (or in Sesiones), tap the PC's card: one tap switches. Each card shows
  the project it has open and, with a green or red dot, whether it is connected. (**Más → Cambiar de PC**, Switch PC,
  opens the full list, which also says **Conectada**, Connected, or **opensoma cerrado**, opensoma closed.) The app remembers which
  project you were looking at on each PC.
- **Unlink just one:** in that same list, the PC's **✕**. In **Más → Desvincular** (Unlink) you unlink the one you are
  looking at. The others stay linked.

## 9.5 Common problems

| Problem | What to do |
|---|---|
| `adb` or `emulator` "is not recognized as a command" | You did not close and reopen VS Code after step 3. If it persists, check that the SDK folder is the one from 9.2 step 2. |
| The emulator does not start or is very slow | Enable the **Windows Hypervisor Platform** (9.2 step 1) and restart. Close programs that use a lot of memory. |
| When you press `a` it says there is no device | The emulator is still starting: wait until you see Android's home screen and press `a` again. |
| Expo Go says the project is from another version (SDK) | Update Expo Go from Google Play. The app uses SDK 57. |
| The phone does not open the app from the QR | Same Wi-Fi, allow Node.js in the firewall, or `npx expo start --tunnel`. |
| "Ese código no es de opensoma" (That code is not from opensoma) | You scanned another QR (for example Expo's terminal one). Scan the one in opensoma → Configuración → Mobile. |
| I linked another PC and the first one stopped notifying | With old versions of the app, linking another PC replaced the previous one. Install the new APK and link the first one again (**PCs → Vincular otra PC**). |
| opensoma → Configuración → Mobile says **Sin conexión · Se cortó la conexión con el puente** and the phone does not load | The bridge ran out of the daily quota of Cloudflare's free plan. It comes back on its own at 21:00 (Argentina time). So it does not happen again, deploy the new bridge: see [opensoma-bridge.md](../mobile/opensoma-bridge.md), Common problems. |
| "No hay un código de vinculación vigente" (There is no valid linking code) | The code expires after 10 minutes and works only once: generate another one in opensoma. |
| "La PC no está conectada" (The PC is not connected) | opensoma is closed or without internet. Open it: it reconnects on its own. |
| "opensoma no tiene proyectos" (opensoma has no projects) | There is no project in opensoma: open one on the PC. |
| The app only connects on your home Wi-Fi | You are testing with Expo Go in LAN mode: use `npx expo start --tunnel`, or install the APK (9.4), which always goes through the bridge. |
