# Push notices on the phone: Expo + Firebase

Reference document of how the opensoma app's **push notices** were set up on Android, with everything that was done in
**Expo** (expo.dev) and in **Firebase** (console.firebase.google.com). Also how the app is built and installed, how to
test that the notices arrive and what to do if they do not.

> Context: the complete architecture (bridge, accounts, security) is in `docs/en/mobile/opensoma-bridge.md`. How to
> start everything to test, in `docs/en/mobile/local-development.md` (emulator) and
> `docs/en/mobile/development-with-phone.md` (phone over Wi-Fi).

---

## Index

1. [How a notice travels](#1-how-a-notice-travels)
2. [Concepts: what each thing is](#2-concepts-what-each-thing-is)
3. [What was done in Expo](#3-what-was-done-in-expo)
4. [What was done in Firebase](#4-what-was-done-in-firebase)
5. [What was done in the code](#5-what-was-done-in-the-code)
6. [Load the Firebase key in Expo](#6-load-the-firebase-key-in-expo)
7. [Build and install the app (APK)](#7-build-and-install-the-app-apk)
8. [Link the phone and turn on the notices](#8-link-the-phone-and-turn-on-the-notices)
9. [Test the notices](#9-test-the-notices)
10. [Common problems](#10-common-problems)
11. [Maintenance](#11-maintenance)
12. [What is secret and where it is](#12-what-is-secret-and-where-it-is)
13. [Command summary](#13-command-summary)

---

## 1. How a notice travels

```
 Run on your PC                  opensoma                       Bridge (Cloudflare)          Expo Push           Google (FCM)        Phone
┌──────────────────┐  event   ┌──────────────┐  "aviso"   ┌────────────────────┐  HTTPS  ┌───────────┐  FCM V1 ┌────────────┐  push ┌─────────┐
│ events.jsonl:    │ ───────▶ │ run-watch    │ ─────────▶ │ PcHub: to each     │ ──────▶ │ exp.host  │ ──────▶ │ Firebase   │ ────▶ │ opensoma│
│ gate, question,  │          │ (watches the │ WebSocket  │ phone with a       │         │ (Expo's   │         │ Cloud      │       │ app     │
│ end of run…      │          │ projects)    │            │ notice token       │         │ service)  │         │ Messaging  │       │         │
└──────────────────┘          └──────────────┘            └────────────────────┘         └───────────┘         └────────────┘       └─────────┘
```

1. The **engine** writes what happens in `.opensoma/runs/<run>/events.jsonl`: a pending approval (`gate`), a question
   (`person_question`), the end of the run (`run_status`)…
2. **opensoma** watches the runs of all the recent projects (`desktop/lib/run-watch.cjs`) and sends the bridge an `aviso`
   (notice) message.
3. The **bridge** (Durable Object `PcHub`) asks **Expo Push** to send it to each linked phone that turned on the
   notices. For that it uses each phone's **notice token**.
4. **Expo Push** passes it to **Firebase Cloud Messaging (FCM)**, Google's service that delivers the notices on Android.
   To talk to FCM, Expo uses the **service account key** loaded in section 6.
5. **FCM** delivers it to the phone even if the app is closed. Tapping the notice opens that run.

> **In Expo Go there are no push notices on Android** (Expo removed them in SDK 53). The installed app (APK), built with
> EAS, is needed, which is what this document describes.

---

## 2. Concepts: what each thing is

| Concept | What it is | Where it is |
|---|---|---|
| **Expo** | The platform the app is made with (React Native) | — |
| **EAS** (Expo Application Services) | Expo's services to **build** the app on its servers (EAS Build) and keep its **credentials** | expo.dev |
| **Expo account** | The product's account | expo.dev, with `opensoma.app@gmail.com` |
| **`opensoma-app` organization** | Owner of the Expo project. People can be added without sharing the account. The `opensoma` identifier was already used by another organization | expo.dev → Accounts |
| **EAS project `@opensoma-app/opensoma`** | The app's project in Expo. Its id (`projectId`) is in `app.json` | `mobile/app/app.json` → `expo.extra.eas.projectId` |
| **Expo Push** | Expo's service that receives the notice request and passes it to Google (Android) or Apple (iOS) | `https://exp.host/--/api/v2/push/send` |
| **Notice token** (`ExponentPushToken[…]`) | A phone's address for Expo Push. The app asks for it when turning on the notices and gives it to the bridge | Stored in the bridge, per phone |
| **Firebase** | Google's platform; we only use **Cloud Messaging (FCM)** | console.firebase.google.com, project `opensoma` |
| **FCM V1** | The current version of the FCM API. The previous one (Legacy) is no longer used | — |
| **Android app in Firebase** | The app's registration with its package `com.opensoma.app` | Firebase → Project settings → Your apps |
| **`google-services.json`** | Firebase configuration **for the app**: it tells the app which Firebase project it belongs to. It goes inside the APK | `mobile/app/google-services.json` (outside git) |
| **Service account key** (`…firebase-adminsdk-….json`) | **Secret** key with which **Expo** can ask FCM to send notices. It does **not** go in the app or in git | Loaded in Expo (project credentials). The original file, on the owner's PC, outside the project |
| **Package** (`com.opensoma.app`) | The app's unique identifier on Android. It has to match in `app.json`, in Firebase and in the APK | `app.json` → `expo.android.package` |
| **Keystore** | The app's signature. Android only updates an installed app with an APK signed with the **same** signature | Generated and kept by EAS |
| **`preview` profile** | A way of building the app: an **APK** to install directly (without the store) | `mobile/app/eas.json` |
| **Play Protect** | Android's security check. It warns about any app that does not come from the store | On the phone |

---

## 3. What was done in Expo

1. **Account:** at https://expo.dev/signup the account was created with the product's email
   (`opensoma.app@gmail.com`).
   - Account type: **Business**, because it is a commercial product. The plan is the same: **Free**.
2. **Organization:**
   - name: `opensoma`;
   - identifier (*slug*): **`opensoma-app`**, because `opensoma` was already taken in Expo;
   - *Invite members*: empty (it is optional; you cannot invite yourself).
3. **Create a project** (sign-up screen): **Skip** was clicked. The project is created from the terminal, so it matches
   the app's configuration.
4. **EAS project:** it was created from the terminal (section 6) as **`@opensoma-app/opensoma`**, with id
   `c2656923-3e82-4857-8f7a-be134dc78f0a`. It is seen at https://expo.dev/accounts/opensoma-app/projects/opensoma.

---

## 4. What was done in Firebase

1. **Project:** at https://console.firebase.google.com, with the product's Google account → **Create a project** → name
   **`opensoma`**. Google Analytics is not needed. **Spark** plan (free).
2. **Android app:** in the project → **+ Add app** → **Android**:
   - **Package name:** `com.opensoma.app`. It has to be exactly this.
   - **Nickname:** `opensoma` (optional).
   - **SHA-1:** empty (not needed for the notices).
   - **Register app** → **Download `google-services.json`**.
   - The "Add the Firebase SDK" steps are **not** needed: Expo handles it when building. **Next** was clicked until
     **Continue to the console**.
3. **`google-services.json`:** it was copied to `D:\Workspaces\opensoma\mobile\app\google-services.json`. Check: it has
   to say the `opensoma` project and the `com.opensoma.app` package.
4. **Service account key:** ⚙️ (next to "Project overview") → **Project settings** → **Service accounts** tab →
   **Generate new private key** → **Generate key**. `opensoma-firebase-adminsdk-fbsvc-xxxxxxxxxx.json` was downloaded to
   the **Downloads** folder, **outside the project**.

---

## 5. What was done in the code

| File | Change | Why |
|---|---|---|
| `mobile/app/app.json` | `expo.android.package: "com.opensoma.app"` | The same package as in Firebase |
| `mobile/app/app.json` | `expo.android.googleServicesFile: "./google-services.json"` | So the APK includes the Firebase configuration |
| `mobile/app/app.json` | `expo.owner: "opensoma-app"` | The project belongs to the organization. Without this EAS would look for it in the personal account and fail |
| `mobile/app/app.json` | `expo.extra.eas.projectId: "c2656923-…"` | EAS wrote it when creating the project. The app uses it to ask for its notice token |
| `mobile/app/app.json` | `expo-notifications` plugin (white icon, violet color, `avisos` channel) | How the notice looks on Android |
| `mobile/app/.gitignore` | `google-services.json` | The Firebase account's configuration does not go to git |
| `.easignore` (at the **repository root**) | Lets only `mobile/app` through (without `node_modules`, `.expo`, `android`, `ios`) and does **not** ignore `google-services.json` | EAS uploads the repo from the git root and only reads this file: that way it uploads ~1 MB and the Firebase configuration travels to the APK even though it is not in git |
| `mobile/app/eas.json` | `preview` profile with `android.buildType: "apk"` | Builds an APK to install directly |
| `mobile/app/src/lib/push.ts` | Asks for permission, creates the `avisos` channel, gets the token with the `projectId` and sends it to the bridge | The phone signs up to receive notices |
| `mobile/app/src/lib/expo-go.ts` | In Expo Go it does not load the notices module | In Expo Go (Android) the notices do not exist, and loading it gives an error |
| `mobile/app/src/lib/notification-tap.ts` | Tapping a notice opens the run, and if it is from another project, switches to that project | The interaction with the notice |
| `desktop/lib/run-watch.cjs` and `desktop/main.cjs` | What is notified and from which projects (all the recent ones) | The source of the notices |
| `mobile/bridge/src/index.js` | `push()`: passes the notice to Expo Push for each phone with a token | The sending |

---

## 6. Load the Firebase key in Expo

All in PowerShell, in the app's folder:

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

### 6.1 Sign in to Expo

```powershell
npx eas-cli@latest login
```

It asks for Expo's email (or user) and password, and they are typed there, in the terminal. Check:
`npx eas-cli@latest whoami`.

### 6.2 Create the project and load the key

```powershell
npx eas-cli@latest credentials
```

Answers, in order:

| Question | Answer |
|---|---|
| *Which account should own this project?* | **`opensoma-app` (Organization)** |
| *Would you like to automatically create an EAS project for @opensoma-app/opensoma?* | **Y** |
| *Select platform* | **Android** |
| *Which build profile do you want to configure?* | **preview** |
| *What do you want to do?* | **Google Service Account** |
| *What do you want to do?* | **Manage your Google Service Account Key for Push Notifications (FCM V1)**. Careful: not the "Play Store Submissions" one |
| *What do you want to do?* | **Set up a Google Service Account Key for Push Notifications (FCM V1)** |
| *Path to Google Service Account file* | Delete the example text and paste the key's path, for example `C:\Users\<you>\Downloads\opensoma-firebase-adminsdk-fbsvc-xxxxxxxxxx.json` |

Check: the menu shows **"Push Notifications (FCM V1): Google Service Account Key For FCM V1"** with
`Project ID opensoma`. Then exit with **Exit**.

> Shortcut for the path: in File Explorer, right click on the file → **Copy as path**, and paste in the terminal with a
> right click.

> `credentials` also creates the EAS project if it does not exist (the same as `eas init`) and writes the `projectId`
> in `app.json`. If `"owner": "opensoma-app"` is missing in `app.json`, it has to be added.

---

## 7. Build and install the app (APK)

### 7.1 Build

```powershell
cd D:\Workspaces\opensoma\mobile\app
npx eas-cli@latest build --profile preview --platform android
```

- The first time it asks **"Generate a new Android Keystore?"** → **Y**. EAS creates and keeps the signature.
- It uploads only `mobile/app` (a few MB, because of the root `.easignore`) and builds it on Expo's servers in about
  **10 to 20 minutes**. The free plan has a limited number of builds per month and sometimes there is a queue.
- At the end it shows a **QR** and a **link** like
  `https://expo.dev/accounts/opensoma-app/projects/opensoma/builds/<id>`.
- It asks **"Install and run the Android build on an emulator?"** → **n** (it is installed on the phone).

The builds are also seen at https://expo.dev/accounts/opensoma-app/projects/opensoma/builds.

### 7.2 Install on the phone

1. Scan the QR with the camera, or open the link on the phone → **Install** → open the `.apk`.
2. Android asks to allow **installing apps from this source** (the browser): turn it on.
3. **Play Protect** says *"App blocked to protect your device"*: tap **"Install anyway"**, not "Got it". It happens
   with any app that does not come from the store. When it is published on Google Play it stops happening.
4. It stays installed as **opensoma**, with the violet icon. It is a separate app from Expo Go.

---

## 8. Link the phone and turn on the notices

### 8.1 opensoma with the published bridge

The installed app uses the **published bridge** (`https://opensoma-puente.opensoma-app.workers.dev`). opensoma has to use
the same one: open it **without** variables.

```powershell
cd D:\Workspaces\opensoma\desktop
npm start
```

opensoma → open the project → **Mobile**: it has to say **Conectado** (Connected).

> If a local test environment was running, first:
> `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1`.

### 8.2 Link

While the published bridge does not have the Resend key (see `docs/en/mobile/opensoma-bridge.md`, section 6), signing
in with email does not work. Link with the **QR code**:

1. opensoma → **Vincular celular…** (Link phone…, on Home) or **Mobile** (inside a project): the QR code appears there,
   big.
2. **opensoma** app → **Permitir la cámara** (Allow the camera) → scan the QR on the screen.

### 8.3 Turn on the notices

App → **Más → Activar los avisos** (More → Turn on the notices) → the phone asks for permission for notifications →
**Allow**. It has to say **"Listo: los avisos están activos en este celular."** (Done: the notices are active on this
phone.)

What it does inside: it creates the `avisos` channel, asks for the permission, gets the token with the `projectId` from
`app.json` and sends it to the bridge (`POST /celular/push`). The app also tries it on its own every time it opens
linked.

---

## 9. Test the notices

### 9.1 Quick test (no agents, no spending)

With opensoma open (published bridge) and the phone linked with the notices active:

```powershell
node D:\Workspaces\opensoma\mobile\test-notification.mjs C:\Workspaces\prueba-documento
```

- It creates a test run in that project, waits 10 seconds (so opensoma sees it) and adds a "pending approval" to it.
  After 15 seconds it deletes it: nothing is left.
- On the phone **"Aprobación pendiente"** (Pending approval) has to arrive with the text *"Este es un aviso de prueba de
  opensoma…"* (This is an opensoma test notice…). If you have another project open in opensoma, the title starts with the
  project's name.
- **Test it with the app closed and the phone locked:** it is the real test.
- The project has to be among opensoma's recent ones (having opened it at some point).
- Tapping that notice opens a run that no longer exists: it is normal in the test.

### 9.2 End-to-end test (with agents)

With an order that makes the team ask and request approval (see the bakery example in section 9.3):

| Step | Where | What happens |
|---|---|---|
| 1. Give the order | App → **+** button | The run starts on your PC |
| 2. Lock the phone | — | — |
| 3. An agent asks | Notice **"<agent> te hace una consulta"** (<agent> is asking you a question) | Tapping it opens the run; answer in **Consultas** (Questions) or in the run |
| 4. The team finishes and asks for OK | Notice **"Aprobación pendiente"** | Open → **Aprobar** (Approve) or **Pedir cambios** (Ask for changes) |
| 5. It finishes | Notice **"Sesión terminada"** (Session finished) | — |

Other notices that can arrive: a tool without a signed-in session, a hung tool, the team waiting for the tools' usage to
renew, **very high usage** (a task or the session already consumed 3 times what that team usually spends) and
**"<rol>: sin novedades hace N min"** (<role>: no news for N min; a step that may be stuck).

### 9.3 Example: build a team and run it from the phone

1. App → **Más → Armar equipo con IA** (More → Build team with AI):
   - **La empresa** (The company): *Panadería La Espiga: panadería de barrio en Córdoba con 2 empleados. Vendemos pan,
     facturas y tortas, y publicamos el menú de la semana en Instagram y en un cartel del local.* (A neighborhood
     bakery in Córdoba with 2 employees; it sells bread, pastries and cakes, and posts the weekly menu on Instagram and
     on a sign in the shop.)
   - **El proceso** (The process): *Armar el menú semanal: elegir 5 productos destacados con precio, escribir el texto
     del cartel del local y el posteo de Instagram. Quiero un equipo chico, de 2 o 3 agentes. Antes de entregar tiene
     que pedirme aprobación, y si le falta un dato (un precio, un producto) que me pregunte en vez de inventarlo.*
     (Build the weekly menu: 5 featured products with price, the shop sign's text and the Instagram post; a small team
     of 2 or 3 agents; it must ask for approval before delivering, and ask for missing data instead of inventing it.)
   - **Armar la propuesta** (Build the proposal) → when it says *Lista para revisar* (Ready to review) → **Instalar el
     equipo** (Install the team).
2. **+** button:
   - Order: *Armá el menú de la semana del 19 al 25 de octubre con 5 productos destacados. No te paso los precios:
     preguntame los que necesites.* (Build the menu for the week of October 19 to 25 with 5 featured products; ask me
     for the prices you need.)
   - **Poner a trabajar al equipo** (Put the team to work).

The architect and the team use the tools' plans (Claude, Codex…). With a small team it is little.

### 9.4 Test without opensoma (straight to Expo)

To know whether the problem is in Expo/Firebase or in opensoma, you can send a notice straight to a token with Expo's
tool: https://expo.dev/notifications. You need the phone's token (`ExponentPushToken[…]`); today the app does not show
it. If it arrives with that tool, Expo and Firebase are fine.

---

## 10. Common problems

| Problem | Cause and solution |
|---|---|
| "Activar los avisos" says **"Estás probando con Expo Go"** (You are testing with Expo Go) | You are in Expo Go: the notices only work in the installed app (section 7) |
| It says **"necesitan un celular de verdad"** (they need a real phone) | It is an emulator: test on a phone |
| It says **"No diste permiso"** (You did not give permission) | Phone settings → Apps → opensoma → Notifications → turn on |
| It says **"falta el proyecto de EAS"** (the EAS project is missing) | The APK was built without `projectId` in `app.json`. Check section 5 and build again |
| It says **"No se pudieron activar los avisos: …"** (The notices could not be turned on: …) | No internet, or a problem with the credentials. Check section 6 (FCM V1 loaded) and that the package is `com.opensoma.app` everywhere |
| The test script runs but **nothing arrives** | 1) Is opensoma open and **Conectado** to the published bridge? 2) Does the phone appear in opensoma → Mobile → Celulares y PCs vinculados (Linked phones and PCs)? 3) Did you turn on the notices on that phone? 4) Is the project among opensoma's recent ones? 5) Does the phone have opensoma's notifications on and is it not in "Do not disturb"? |
| They arrive with the app open but not closed | Settings → Apps → opensoma → **Battery → Unrestricted** (some brands, like Xiaomi or Samsung, cut apps in the background) |
| The build fails with *"Project config: owner…"* | `"owner": "opensoma-app"` is missing in `app.json` |
| The build fails with something about `google-services.json` | The file is not in `mobile/app` or the repository root's `.easignore` excludes it. It has to be in the folder and not in `.easignore` |
| Play Protect does not let you install | Tap "Install anyway" (not "Got it") |
| When installing a new version: *"App not installed"* | The new APK was signed with another signature. It happens if the keystore was deleted in EAS. Uninstall the old one and install the new one |
| Tapping the test notice shows an error | Normal: the test run was already deleted |

---

## 11. Maintenance

- **Changes to the app's code** (screens, logic): a **new APK** is needed (`eas build`, section 7), installed over the
  old one. It keeps the data and the link, because the signature is the same.
- **Changes in `app.json`** (permissions, icon, Firebase): new APK.
- **Change the Firebase key:** Firebase → Service accounts → generate another key → `npx eas-cli@latest credentials` →
  Android → Google Service Account → *Manage… FCM V1* → upload the new one. Then, in Google Cloud (IAM → service
  accounts), delete the old key.
- **Add people to the Expo project:** expo.dev → `opensoma-app` organization → Members. Do not share the account.
- **Publish on Google Play** (later): the `production` profile of `eas.json` (it builds an AAB) and `eas submit`. For
  that the "Play Store Submissions" key is used.
- **iOS** (when there is a Mac or with EAS): an Apple Developer account (annual fee) and Apple's notices key (APNs) are
  needed. The app's code is already prepared.

---

## 12. What is secret and where it is

| Data | Secret? | Where it is | Where it must **not** be |
|---|---|---|---|
| Expo password | Yes | In the owner's head | In no file or chat |
| Firebase service account key (`…adminsdk….json`) | **Yes** (it allows sending notices and using Firebase) | Loaded in Expo. The original, in a private folder of the owner | In the project, in git, in chats, by email |
| `google-services.json` | It is not a password, but it identifies the Firebase project | `mobile/app/` (outside git, travels in the APK) | In a public git |
| Keystore (the app's signature) | Yes | Kept by EAS | — (it can be downloaded from `eas credentials` to have a backup copy) |
| EAS `projectId` | No | `app.json` | — |
| Each phone's notice token | Semi: it is used to send notices to that phone | In the bridge | — |

---

## 13. Command summary

All in `D:\Workspaces\opensoma\mobile\app`, unless another folder is indicated.

| Command | What for |
|---|---|
| `npx eas-cli@latest login` | Sign in to Expo |
| `npx eas-cli@latest whoami` | See which account you are using |
| `npx eas-cli@latest init` | Create or link the EAS project (`credentials` also does it) |
| `npx eas-cli@latest credentials` | See and load credentials: FCM V1 key, keystore |
| `npx eas-cli@latest build --profile preview --platform android` | Build the APK |
| `npx eas-cli@latest build:list` | See the earlier builds |
| `node D:\Workspaces\opensoma\mobile\test-notification.mjs <project>` | Test notice to the phone, without agents (opensoma open) |
| `npm start` (in `D:\Workspaces\opensoma\desktop`) | opensoma with the published bridge |
