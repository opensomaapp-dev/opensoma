# Build and run opensoma, the bridge and the phone app

How to put everything together **from the code** (the repository), to develop or test: opensoma (with the engine
and its interface), the phone bridge (local or published) and the phone app (in Expo Go or as an installable APK). To
install opensoma as a user, with the installer: [Windows installer](../desktop/windows-installer.md) or
[Linux installer](../desktop/linux-installer.md).

opensoma is **two apps**: opensoma (desktop) and the phone one. There is no CLI for the person and no web version.

Everything is done in a terminal (PowerShell on Windows). Each command goes in its block. The paths are this
repository's in `D:\Workspaces\opensoma`: change them if you have it in another folder.

## Index

1. [What you need](#1-what-you-need)
2. [How the repository is laid out](#2-how-the-repository-is-laid-out)
3. [opensoma](#3-opensoma)
4. [The phone bridge](#4-the-phone-bridge)
5. [The phone app](#5-the-phone-app)
6. [The tests](#6-the-tests)
7. [Command summary](#7-command-summary)

---

## 1. What you need

| What | What for | How to check it |
|-----|----------|------------------|
| **Node.js 22.6 or newer** | Everything: the engine, the panel, opensoma, the bridge and the app | `node --version` |
| **git** | The engine works with branches in the projects | `git --version` |
| **Cloudflare account** | Only to **publish** the bridge (section 4.2) | — |
| **Expo account** | Only to **build the APK** of the app (section 5.3) | — |
| **Android Studio** (optional) | Only to test the app on a virtual phone (section 5.2) | `adb --version` |

How to prepare Windows from scratch (Node, git, PowerShell): [guide 1](../guide/01-prepare-windows.md).

---

## 2. How the repository is laid out

| Folder | What it is | Its dependencies |
|---------|--------|------------------|
| `engine\` | The engine: teams, sessions, board, library, architect. It has an internal runner (`engine\bin\opensoma.mjs`) that the app launches in separate processes | `engine\package.json` |
| `panel\` | opensoma's interface (Next.js): opensoma starts it on a local port and shows it | `panel\package.json` |
| `desktop\` | opensoma (Electron) and its installers | `desktop\package.json` |
| `mobile\app\` | The phone app (Expo) | `mobile\app\package.json` |
| `mobile\bridge\` | The bridge (Cloudflare Worker) | `mobile\bridge\package.json` |

Each part has its dependencies in its folder. The root `package.json` has no dependencies: only shortcuts
(`install:all`, `build:panel`, `desktop`, `test`, `lint`).

---

## 3. opensoma

### 3.1 Get the dependencies

```powershell
cd D:\Workspaces\opensoma
```

```powershell
npm run install:all
```

It installs each part's (engine, panel, opensoma, bridge and app). Repeat it every time you update the code (`git pull`),
in case they changed.

### 3.2 Build the interface

The interface (the panel, Next.js) has to be built for opensoma to use it. **The first time, with opensoma closed:**

```powershell
npm run build:panel
```

It stays in `panel\.next`. It takes a few minutes.

**Afterwards, opensoma takes care of it:** when the panel's or the engine's code changes, when opensoma opens it builds the
new version in the background (in `panel\.next-nuevo`), without cutting what you are using. When it finishes, a notice
appears in the app, or **Ver → Usar la versión nueva del panel** (View → Use the new panel version) in the menu. If you
do not put it in use, it is applied the next time you open opensoma.

> **With opensoma open, never build over `panel\.next`**: it is using it. To check that the panel builds without touching
> it, build in another folder and then delete it:
>
> ```powershell
> cd D:\Workspaces\opensoma\panel
> ```
>
> ```powershell
> $env:SKILLFORGE_DIST=".next-prueba"; $env:SKILLFORGE_SIN_TIPOS="1"; npx next build
> ```
>
> ```powershell
> cmd /c "rd /s /q .next-prueba"
> ```
>
> Use `rd`, not `Remove-Item`: the build has shortcuts to packages in `node_modules`.
>
> Do not touch `.next`, `.next-nuevo` or the `.next-viejo-*` ones.

### 3.3 Open opensoma from the code

```powershell
cd D:\Workspaces\opensoma
```

```powershell
npm run desktop
```

**Inicio** (Home) opens (before opening, opensoma builds it on its own if something in `panel/src/home/` changed; it
takes a couple of seconds). **Abrir carpeta…** (Open folder…) opens a project: opensoma prepares it the first time, starts
its panel on a free port and shows it.

For opensoma to use your own bridge or a local one (section 4.1) instead of opensoma's, on the same line:

```powershell
$env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm run desktop
```

### 3.4 To program the interface

With opensoma nothing else is needed: when the code changes, opensoma builds the new version (3.2). If you want to see the
changes instantly, while you program, you can start the panel alone with live reload, on a **copy** of a project (never
a real one):

```powershell
cd D:\Workspaces\opensoma\panel
```

```powershell
$env:SKILLFORGE_PROJECT_ROOT="C:\path\to\the-copy"; npx next dev
```

It opens in the browser. It is only for programming: what belongs to the app (terminals, the phone, the floors,
dictation) does not appear.

---

## 4. The phone bridge

The bridge connects the phone (and the other PCs of your account) with opensoma. It is a Cloudflare Worker
(`mobile\bridge`). How it works inside: [opensoma bridge](../mobile/opensoma-bridge.md).

### 4.1 Run it on your PC (to develop)

It runs on your PC with Cloudflare's simulator. In **test mode** it sends no emails: the sign-in codes appear in that
terminal.

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1
```

- `--ip 0.0.0.0` makes it reachable from the Wi-Fi (for a real phone). For the emulator it is enough without it.
- It is ready when it says `Ready on http://0.0.0.0:8787`.
- Check it in the browser (the phone's, with your PC's IP): `http://<your PC's IP>:8787/salud` has to show
  `{"ok":true,"servicio":"opensoma-puente"}`.
- It stores its data in `mobile\bridge\.wrangler\state`. To start from scratch, stop it and delete that folder.

Then open opensoma pointing to that bridge (section 3.3, with `OPENSOMA_PUENTE`) and the app too (section 5.1).

**All at once, with the scripts** (bridge, opensoma and the app, each in its window):

| To test with… | Command |
|------------------|---------|
| A real phone over Wi-Fi | `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-phone.ps1` |
| The Android emulator | `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-local.ps1` |
| Turn off all the above | `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1` |

With `-Ip 192.168.1.5` you tell it the IP if it detects the Wi-Fi's wrong. The step by step and the common problems:
[development with the phone](../mobile/development-with-phone.md) and [local development](../mobile/local-development.md).

### 4.2 Publish it on Cloudflare

The published bridge is the one the installed app (APK) and opensoma without `OPENSOMA_PUENTE` use. **Publishing it puts
it on the internet: do it when the bridge's code changes.**

The first time, sign in to Cloudflare (it opens the browser):

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler login
```

```powershell
npx wrangler whoami
```

Publish (or update) the bridge:

```powershell
npm run deploy
```

At the end it shows the address, for example `https://opensoma-puente.<your-subdomain>.workers.dev`. Check it with
`/salud`, as above.

**The Resend key** (the emails with the account sign-in code) is loaded once as a Worker secret. The command asks for
it in the terminal: **never paste it in a file, in the chat or on the command line**.

```powershell
npx wrangler secret put RESEND_API_KEY
```

More (logs, rolling back, deleting the bridge, costs): [guide 8](../guide/08-mobile-bridge.md) and
[opensoma bridge](../mobile/opensoma-bridge.md), sections 5, 6 and 13.

---

## 5. The phone app

The app (`mobile\app`) is made with Expo (React Native).

### 5.1 Test it with Expo Go (without building anything)

Install **Expo Go** on the phone (Play Store). Then, on the PC, from `mobile\app`:

```powershell
npx expo start
```

Scan the QR with Expo Go: the app opens. It works while that terminal is open.

| Situation | Command |
|-----------|---------|
| With the local bridge from section 4.1 | `$env:EXPO_PUBLIC_PUENTE="http://<your PC's IP>:8787"; npx expo start --clear` |
| The phone is not on your Wi-Fi (or the network isolates devices) | `npx expo start --tunnel --clear` (the first time it asks to install `@expo/ngrok`: yes) |
| You see an old version of the app | Add `--clear` |

Push notifications do not arrive in Expo Go: for that, the APK.

### 5.2 Test it on the Android emulator

With Android Studio and a virtual phone created ([guide 9](../guide/09-mobile-app.md), section 9.2):

```powershell
emulator -list-avds
```

```powershell
emulator -avd Pixel_8
```

(use the name the list shows). With the emulator on, `npx expo start` and press **`a`**. For the emulator to reach your
PC's local bridge:

```powershell
adb reverse tcp:8787 tcp:8787
```

(it is repeated every time you restart the emulator). `run-local.ps1` (section 4.1) does all of this on its own.

### 5.3 Build the APK (the installable app)

It is built on Expo's servers (EAS), for free, in 10 to 20 minutes. EAS uploads the project from the root of the git
repository (and only what `.easignore` lets through): the repository has to be in git. The first time, sign in to
Expo:

```powershell
npx eas-cli@latest login
```

```powershell
npx eas-cli@latest whoami
```

Build, from `mobile\app`:

```powershell
npx eas-cli@latest build --profile preview --platform android
```

- The first time it asks **Generate a new Android Keystore?** → **Y** (EAS keeps the signature).
- At the end it gives a **QR** and a **link**: open it on the phone → **Install** → open the `.apk`. Android asks to
  allow installing from that source, and Play Protect warns: **Install anyway**.
- **Install and run on an emulator?** → **n**.
- Earlier builds: `npx eas-cli@latest build:list`.

The installed app uses the **published bridge** (section 4.2): open opensoma without `OPENSOMA_PUENTE` and link it from
**Configuración → Mobile** (or **Vincular celular…**, Link phone…, on Home).

Notifications (Firebase), credentials and publishing on Google Play (`production` profile, which builds an AAB, and
`eas submit`): [notifications](../mobile/notifications.md), sections 6, 7 and 11.

### 5.4 Build the APK on your PC (without Expo's servers)

For when EAS does not build (the free plan has a monthly cap on Android builds: *This account has used its Android
builds from the Free plan this month*) or you want to try right away with the phone over a cable. You get the **same
APK** as in section 5.3, signed with **the same signature** Expo keeps: it installs **over** the one you have and
**you do not lose the linked PCs**. The first time takes a while (Gradle downloads what it needs); later ones, a few
minutes.

**What you need** (besides section 1):

| What | What for | How to check |
|------|----------|--------------|
| **Android SDK** (comes with Android Studio) | Build and sign | `echo $env:ANDROID_HOME` shows a folder |
| **Java 17 or newer** (JDK) | Gradle | `java -version` |
| **The phone over a cable**, with **USB debugging** on (Settings → Developer options) | Install the APK | `adb devices` lists it as `device` |

**1. Download Expo's signature (once).** The signature never goes in the repository: keep it in a folder of yours,
outside `D:\Workspaces\opensoma`.

```powershell
mkdir $env:USERPROFILE\.opensoma-firma
```

```powershell
cd $env:USERPROFILE\.opensoma-firma
```

```powershell
npx eas-cli@latest credentials -p android
```

Pick: the **preview** profile → **Keystore: Manage everything needed to build your project** → **Download existing
keystore**. It leaves a `.jks` file in that folder and shows in the terminal **the keystore password**, the **key
alias** and **the key password**: write them down in your password manager (not in a project file nor in the chat).
The same screen shows the signature's **SHA-256** fingerprint: it is used to check step 5.

**2. Generate the Android project** (the `mobile\app\android` folder, which git ignores). From `mobile\app`:

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
npx expo prebuild --platform android --clean
```

**3. Build** (the first time, 15 to 30 minutes):

```powershell
cd android
```

```powershell
.\gradlew.bat assembleRelease
```

It leaves `android\app\build\outputs\apk\release\app-release.apk`, signed with a test signature (it cannot yet be
installed over yours).

**4. Sign it with Expo's signature.** `apksigner` asks for both passwords in the terminal (they do not go in the
command). Replace `36.0.0` with the version you have in `$env:ANDROID_HOME\build-tools` and `YOUR-ALIAS` with the alias
from step 1:

```powershell
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" sign --ks (Get-ChildItem $env:USERPROFILE\.opensoma-firma\*.jks).FullName --ks-key-alias YOUR-ALIAS --out $env:USERPROFILE\.opensoma-firma\opensoma.apk app\build\outputs\apk\release\app-release.apk
```

**5. Check the signature** (the SHA-256 fingerprint must be the same Expo showed in step 1):

```powershell
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" verify --print-certs $env:USERPROFILE\.opensoma-firma\opensoma.apk
```

**6. Install it on the phone**, over the one you have:

```powershell
adb install -r $env:USERPROFILE\.opensoma-firma\opensoma.apk
```

It must say `Success`. Open the app: your linked PCs are still there.

**7. Clean up.** Delete the generated folder (it is not pushed to git, but it takes a lot of space):

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
cmd /c "rd /s /q android"
```

Next times: steps 2 to 7 (you already have the signature).

| If this happens | What to do |
|-----------------|------------|
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` (the signatures do not match) | The APK was not signed with Expo's: check step 4 and verify it with step 5. **Do not uninstall** the app to force it: you would lose the linked PCs |
| `INSTALL_FAILED_VERSION_DOWNGRADE` | The installed one has a higher version number (an EAS build raises it by itself): set in `app.json` → `expo.android.versionCode` one higher than what `adb shell dumpsys package com.opensoma.app \| findstr versionCode` gives, and go back to step 2 |
| `SDK location not found` | `ANDROID_HOME` is missing: point it to the SDK folder (Android Studio → Settings → Android SDK) and open another terminal |
| Gradle runs out of memory | Close opensoma and other heavy programs and repeat step 3 |

---

## 6. The tests

They all have to pass before committing.

| What | Command |
|-----|---------|
| Engine, opensoma and panel (Office, languages and floors), all together | `npm test` (at the root) |
| Only the engine | `cd engine && npm test` |
| Only opensoma | `cd desktop && npm test` |
| Only the panel's tests: Office, languages and floors (Node 22.6 or newer) | `cd panel && npm test` |
| Panel lint | `cd panel && npm run lint` |
| Panel types (ignore what comes from `.next*/`) | `cd panel && npx tsc --noEmit` |
| The bridge (starts Cloudflare's simulator) | `cd mobile\bridge && npm test` |
| App types | `cd mobile\app && npx tsc --noEmit` |

Always test without touching real projects: temporary folders or a copy, and `OPENSOMA_HOME` pointing to a temporary
folder so your `~/.opensoma` is not touched.

---

## 7. Command summary

| To… | Where | Command |
|-------|-------|---------|
| Dependencies of everything | root | `npm run install:all` |
| Build the interface (opensoma closed) | root | `npm run build:panel` |
| Open opensoma from the code | root | `npm run desktop` |
| All the tests | root | `npm test` |
| Local bridge | `mobile\bridge` | `npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1` |
| Publish the bridge | `mobile\bridge` | `npm run deploy` |
| The app in Expo Go | `mobile\app` | `npx expo start` |
| The APK | `mobile\app` | `npx eas-cli@latest build --profile preview --platform android` |
| Windows installer | `desktop` | `npm run dist` ([see](../desktop/windows-installer.md)) |
| Linux installer (on Linux, or on Windows with WSL) | `desktop` | `npm run dist:linux` ([see](../desktop/linux-installer.md)) |
