# Avisos push en el celular: Expo + Firebase

Documento de referencia de cómo se configuraron los **avisos push** de la app de opensoma en Android, con todo lo que
se hizo en **Expo** (expo.dev) y en **Firebase** (console.firebase.google.com). También cómo se arma e instala la
app, cómo probar que los avisos lleguen y qué hacer si no llegan.

> Contexto: la arquitectura completa (puente, cuentas, seguridad) está en `docs/es/celular/puente-opensoma.md`. Cómo
> levantar todo para probar, en `docs/es/celular/desarrollo-local.md` (emulador) y
> `docs/es/celular/desarrollo-con-celular.md` (celular por Wi-Fi).

---

## Índice

1. [Cómo viaja un aviso](#1-cómo-viaja-un-aviso)
2. [Conceptos: qué es cada cosa](#2-conceptos-qué-es-cada-cosa)
3. [Lo que se hizo en Expo](#3-lo-que-se-hizo-en-expo)
4. [Lo que se hizo en Firebase](#4-lo-que-se-hizo-en-firebase)
5. [Lo que se hizo en el código](#5-lo-que-se-hizo-en-el-código)
6. [Cargar la clave de Firebase en Expo](#6-cargar-la-clave-de-firebase-en-expo)
7. [Armar e instalar la app (APK)](#7-armar-e-instalar-la-app-apk)
8. [Vincular el celular y activar los avisos](#8-vincular-el-celular-y-activar-los-avisos)
9. [Probar los avisos](#9-probar-los-avisos)
10. [Problemas frecuentes](#10-problemas-frecuentes)
11. [Mantenimiento](#11-mantenimiento)
12. [Qué es secreto y dónde está](#12-qué-es-secreto-y-dónde-está)
13. [Resumen de comandos](#13-resumen-de-comandos)

---

## 1. Cómo viaja un aviso

```
 Corrida en tu PC                opensoma                       Puente (Cloudflare)          Expo Push           Google (FCM)        Celular
┌──────────────────┐  evento  ┌──────────────┐  "aviso"   ┌────────────────────┐  HTTPS  ┌───────────┐  FCM V1 ┌────────────┐  push ┌─────────┐
│ events.jsonl:    │ ───────▶ │ run-watch    │ ─────────▶ │ PcHub: a cada      │ ──────▶ │ exp.host  │ ──────▶ │ Firebase   │ ────▶ │ app     │
│ gate, consulta,  │          │ (vigila los  │ WebSocket  │ celular con token  │         │ (servicio │         │ Cloud      │       │ opensoma│
│ fin de corrida…  │          │ proyectos)   │            │ de avisos          │         │ de Expo)  │         │ Messaging  │       │         │
└──────────────────┘          └──────────────┘            └────────────────────┘         └───────────┘         └────────────┘       └─────────┘
```

1. El **motor** escribe lo que pasa en `.opensoma/runs/<corrida>/events.jsonl`: una aprobación pendiente (`gate`), una
   consulta (`person_question`), el fin de la corrida (`run_status`)…
2. **opensoma** vigila las corridas de todos los proyectos recientes (`desktop/lib/run-watch.cjs`) y le manda al puente un
   mensaje `aviso`.
3. El **puente** (Durable Object `PcHub`) le pide a **Expo Push** que lo mande a cada celular vinculado que activó los
   avisos. Para eso usa el **token de avisos** de cada celular.
4. **Expo Push** se lo pasa a **Firebase Cloud Messaging (FCM)**, el servicio de Google que entrega los avisos en
   Android. Para hablar con FCM, Expo usa la **clave de la cuenta de servicio** que se cargó en la sección 6.
5. **FCM** lo entrega al celular aunque la app esté cerrada. Tocar el aviso abre esa corrida.

> **En Expo Go no hay avisos push en Android** (Expo los quitó en el SDK 53). Hace falta la app instalada (APK), armada
> con EAS, que es lo que describe este documento.

---

## 2. Conceptos: qué es cada cosa

| Concepto | Qué es | Dónde está |
|---|---|---|
| **Expo** | La plataforma con la que está hecha la app (React Native) | — |
| **EAS** (Expo Application Services) | Los servicios de Expo para **armar** la app en sus servidores (EAS Build) y guardar sus **credenciales** | expo.dev |
| **Cuenta de Expo** | La cuenta del producto | expo.dev, con `opensoma.app@gmail.com` |
| **Organización `opensoma-app`** | Dueña del proyecto de Expo. Se puede sumar gente sin compartir la cuenta. El identificador `opensoma` ya lo usaba otra organización | expo.dev → Accounts |
| **Proyecto de EAS `@opensoma-app/opensoma`** | El proyecto de la app en Expo. Su id (`projectId`) está en `app.json` | `mobile/app/app.json` → `expo.extra.eas.projectId` |
| **Expo Push** | El servicio de Expo que recibe el pedido de aviso y lo pasa a Google (Android) o Apple (iOS) | `https://exp.host/--/api/v2/push/send` |
| **Token de avisos** (`ExponentPushToken[…]`) | La dirección de un celular para Expo Push. La app lo pide al activar los avisos y se lo da al puente | Guardado en el puente, por celular |
| **Firebase** | La plataforma de Google; usamos solo **Cloud Messaging (FCM)** | console.firebase.google.com, proyecto `opensoma` |
| **FCM V1** | La versión actual de la API de FCM. La anterior (Legacy) ya no se usa | — |
| **App de Android en Firebase** | El registro de la app con su paquete `com.opensoma.app` | Firebase → Configuración del proyecto → Tus apps |
| **`google-services.json`** | Configuración de Firebase **para la app**: le dice a la app a qué proyecto de Firebase pertenece. Va adentro del APK | `mobile/app/google-services.json` (fuera de git) |
| **Clave de la cuenta de servicio** (`…firebase-adminsdk-….json`) | Clave **secreta** con la que **Expo** puede pedirle a FCM que mande avisos. **No** va en la app ni en git | Cargada en Expo (credenciales del proyecto). El archivo original, en la PC del dueño, fuera del proyecto |
| **Paquete** (`com.opensoma.app`) | El identificador único de la app en Android. Tiene que coincidir en `app.json`, en Firebase y en el APK | `app.json` → `expo.android.package` |
| **Keystore** | La firma de la app. Android solo actualiza una app instalada con un APK firmado con la **misma** firma | Generada y guardada por EAS |
| **Perfil `preview`** | Forma de armar la app: un **APK** para instalar directo (sin la tienda) | `mobile/app/eas.json` |
| **Play Protect** | El control de seguridad de Android. Avisa con cualquier app que no viene de la tienda | En el celular |

---

## 3. Lo que se hizo en Expo

1. **Cuenta:** en https://expo.dev/signup se creó la cuenta con el email del producto (`opensoma.app@gmail.com`).
   - Tipo de cuenta: **Business**, porque es un producto comercial. El plan es el mismo: **Free**.
2. **Organización:**
   - nombre: `opensoma`;
   - identificador (*slug*): **`opensoma-app`**, porque `opensoma` ya estaba tomado en Expo;
   - *Invite members*: vacío (es opcional; a uno mismo no se puede invitar).
3. **Crear un proyecto** (pantalla del registro): se tocó **Skip**. El proyecto se crea desde la terminal, para que
   coincida con la configuración de la app.
4. **Proyecto de EAS:** se creó desde la terminal (sección 6) como **`@opensoma-app/opensoma`**, con id
   `c2656923-3e82-4857-8f7a-be134dc78f0a`. Se ve en https://expo.dev/accounts/opensoma-app/projects/opensoma.

---

## 4. Lo que se hizo en Firebase

1. **Proyecto:** en https://console.firebase.google.com, con la cuenta de Google del producto → **Crear un proyecto**
   → nombre **`opensoma`**. Google Analytics no hace falta. Plan **Spark** (gratis).
2. **App de Android:** en el proyecto → **+ Agregar app** → **Android**:
   - **Nombre del paquete:** `com.opensoma.app`. Tiene que ser exactamente este.
   - **Sobrenombre:** `opensoma` (opcional).
   - **SHA-1:** vacío (no hace falta para los avisos).
   - **Registrar app** → **Descargar `google-services.json`**.
   - Los pasos de "Agregar el SDK de Firebase" **no** hacen falta: Expo lo resuelve al armar. Se tocó **Siguiente**
     hasta **Ir a la consola**.
3. **`google-services.json`:** se copió a `D:\Workspaces\opensoma\mobile\app\google-services.json`. Verificación: tiene
   que decir el proyecto `opensoma` y el paquete `com.opensoma.app`.
4. **Clave de la cuenta de servicio:** ⚙️ (al lado de "Descripción general") → **Configuración del proyecto** →
   pestaña **Cuentas de servicio** → **Generar nueva clave privada** → **Generar clave**. Se bajó
   `opensoma-firebase-adminsdk-fbsvc-xxxxxxxxxx.json` a la carpeta **Descargas**, **fuera del proyecto**.

---

## 5. Lo que se hizo en el código

| Archivo | Cambio | Por qué |
|---|---|---|
| `mobile/app/app.json` | `expo.android.package: "com.opensoma.app"` | El mismo paquete que en Firebase |
| `mobile/app/app.json` | `expo.android.googleServicesFile: "./google-services.json"` | Para que el APK incluya la configuración de Firebase |
| `mobile/app/app.json` | `expo.owner: "opensoma-app"` | El proyecto es de la organización. Sin esto EAS lo buscaría en la cuenta personal y fallaría |
| `mobile/app/app.json` | `expo.extra.eas.projectId: "c2656923-…"` | Lo escribió EAS al crear el proyecto. La app lo usa para pedir su token de avisos |
| `mobile/app/app.json` | plugin `expo-notifications` (ícono blanco, color violeta, canal `avisos`) | Cómo se ve el aviso en Android |
| `mobile/app/.gitignore` | `google-services.json` | La configuración de la cuenta de Firebase no va a git |
| `.easignore` (en la **raíz del repositorio**) | Deja pasar solo `mobile/app` (sin `node_modules`, `.expo`, `android`, `ios`) y **no** ignora `google-services.json` | EAS sube el repo desde la raíz de git y solo lee este archivo: así sube ~1 MB y la configuración de Firebase viaja al APK aunque no esté en git |
| `mobile/app/eas.json` | Perfil `preview` con `android.buildType: "apk"` | Arma un APK para instalar directo |
| `mobile/app/src/lib/push.ts` | Pide permiso, crea el canal `avisos`, obtiene el token con el `projectId` y se lo manda al puente | El celular se anota para recibir avisos |
| `mobile/app/src/lib/expo-go.ts` | En Expo Go no carga el módulo de avisos | En Expo Go (Android) los avisos no existen, y cargarlo da error |
| `mobile/app/src/lib/notification-tap.ts` | Tocar un aviso abre la corrida, y si es de otro proyecto, pasa a ese proyecto | La interacción con el aviso |
| `desktop/lib/run-watch.cjs` y `desktop/main.cjs` | Qué se avisa y de qué proyectos (todos los recientes) | El origen de los avisos |
| `mobile/bridge/src/index.js` | `push()`: le pasa el aviso a Expo Push para cada celular con token | El envío |

---

## 6. Cargar la clave de Firebase en Expo

Todo en PowerShell, en la carpeta de la app:

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

### 6.1 Entrar a Expo

```powershell
npx eas-cli@latest login
```

Pide el email (o usuario) y la contraseña de Expo, y se escriben ahí, en la terminal. Verificación:
`npx eas-cli@latest whoami`.

### 6.2 Crear el proyecto y cargar la clave

```powershell
npx eas-cli@latest credentials
```

Respuestas, en orden:

| Pregunta | Respuesta |
|---|---|
| *Which account should own this project?* | **`opensoma-app` (Organization)** |
| *Would you like to automatically create an EAS project for @opensoma-app/opensoma?* | **Y** |
| *Select platform* | **Android** |
| *Which build profile do you want to configure?* | **preview** |
| *What do you want to do?* | **Google Service Account** |
| *What do you want to do?* | **Manage your Google Service Account Key for Push Notifications (FCM V1)**. Ojo: no la de "Play Store Submissions" |
| *What do you want to do?* | **Set up a Google Service Account Key for Push Notifications (FCM V1)** |
| *Path to Google Service Account file* | Borrar el texto de ejemplo y pegar la ruta de la clave, por ejemplo `C:\Users\pc-laptop\Downloads\opensoma-firebase-adminsdk-fbsvc-xxxxxxxxxx.json` |

Verificación: el menú muestra **"Push Notifications (FCM V1): Google Service Account Key For FCM V1"** con
`Project ID opensoma`. Después se sale con **Exit**.

> Atajo para la ruta: en el Explorador de archivos, clic derecho sobre el archivo → **Copiar como ruta**, y pegar en la
> terminal con clic derecho.

> `credentials` también crea el proyecto de EAS si no existe (lo mismo que `eas init`) y escribe el `projectId` en
> `app.json`. Si falta `"owner": "opensoma-app"` en `app.json`, hay que agregarlo.

---

## 7. Armar e instalar la app (APK)

### 7.1 Armar

```powershell
cd D:\Workspaces\opensoma\mobile\app
npx eas-cli@latest build --profile preview --platform android
```

- La primera vez pregunta **"Generate a new Android Keystore?"** → **Y**. EAS crea y guarda la firma.
- Sube solo `mobile/app` (unos pocos MB, por el `.easignore` de la raíz) y lo arma en los servidores de Expo en unos
  **10 a 20 minutos**. El plan gratis tiene una cantidad limitada de armados por mes y a veces hay cola.
- Al final muestra un **QR** y un **link** del tipo
  `https://expo.dev/accounts/opensoma-app/projects/opensoma/builds/<id>`.
- Pregunta **"Install and run the Android build on an emulator?"** → **n** (se instala en el celular).

Los armados también se ven en https://expo.dev/accounts/opensoma-app/projects/opensoma/builds.

### 7.2 Instalar en el celular

1. Escanear el QR con la cámara, o abrir el link en el celular → **Install** → abrir el `.apk`.
2. Android pide permitir **instalar apps de esta fuente** (el navegador): activarlo.
3. **Play Protect** dice *"Se bloqueó la app para proteger tu dispositivo"*: tocar **"Instalar de todas formas"**, no
   "Entendido". Pasa con cualquier app que no viene de la tienda. Al publicarla en Google Play deja de pasar.
4. Queda instalada como **opensoma**, con el ícono violeta. Es una app aparte de Expo Go.

---

## 8. Vincular el celular y activar los avisos

### 8.1 opensoma con el puente publicado

La app instalada usa el **puente publicado** (`https://opensoma-puente.opensoma-app.workers.dev`). opensoma tiene que
usar el mismo: abrirlo **sin** variables.

```powershell
cd D:\Workspaces\opensoma\desktop
npm start
```

opensoma → abrir el proyecto → **Mobile**: tiene que decir **Conectado**.

> Si había un entorno de prueba local levantado, antes:
> `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1`.

### 8.2 Vincular

Mientras el puente publicado no tenga la clave de Resend (ver `docs/es/celular/puente-opensoma.md`, sección 6), el
ingreso con email no funciona. Se vincula con el **código QR**:

1. opensoma → **Vincular celular…** (en el inicio) o **Mobile** (dentro de un proyecto): el código QR aparece ahí, grande.
2. App **opensoma** → **Permitir la cámara** → escanear el QR de la pantalla.

### 8.3 Activar los avisos

App → **Más → Activar los avisos** → el celular pide permiso para notificaciones → **Permitir**. Tiene que decir
**"Listo: los avisos están activos en este celular."**

Qué hace por dentro: crea el canal `avisos`, pide el permiso, obtiene el token con el `projectId` de `app.json` y se lo
manda al puente (`POST /celular/push`). La app también lo intenta sola cada vez que se abre vinculada.

---

## 9. Probar los avisos

### 9.1 Prueba rápida (sin agentes, sin gasto)

Con opensoma abierto (puente publicado) y el celular vinculado con los avisos activos:

```powershell
node D:\Workspaces\opensoma\mobile\test-notification.mjs C:\Workspaces\prueba-documento
```

- Crea en ese proyecto una corrida de prueba, espera 10 segundos (para que opensoma la vea) y le agrega una "aprobación
  pendiente". A los 15 segundos la borra: no queda nada.
- En el celular tiene que llegar **"Aprobación pendiente"** con el texto *"Este es un aviso de prueba de opensoma…"*.
  Si tenés otro proyecto abierto en opensoma, el título empieza con el nombre del proyecto.
- **Probalo con la app cerrada y el celular bloqueado:** es la prueba de verdad.
- El proyecto tiene que estar entre los recientes de opensoma (haberlo abierto alguna vez).
- Tocar ese aviso abre una corrida que ya no existe: es normal en la prueba.

### 9.2 Prueba de punta a punta (con agentes)

Con una orden que haga preguntar al equipo y pida aprobación (ver el ejemplo de la panadería en la sección 9.3):

| Paso | Dónde | Qué pasa |
|---|---|---|
| 1. Dar la orden | App → botón **+** | Empieza la corrida en tu PC |
| 2. Bloquear el celular | — | — |
| 3. Un agente pregunta | Aviso **"<agente> te hace una consulta"** | Tocarlo abre la corrida; responder en **Consultas** o en la corrida |
| 4. El equipo termina y pide OK | Aviso **"Aprobación pendiente"** | Abrir → **Aprobar** o **Pedir cambios** |
| 5. Termina | Aviso **"Sesión terminada"** | — |

Otros avisos que pueden llegar: una herramienta sin sesión iniciada, una herramienta colgada, el equipo esperando que
se renueve el uso de las herramientas, **consumo muy alto** (una tarea o la sesión ya consumió 3 veces lo que suele
gastar ese equipo) y **"<rol>: sin novedades hace N min"** (un paso que puede estar trabado).

### 9.3 Ejemplo: armar un equipo y ponerlo a correr desde el celular

1. App → **Más → Armar equipo con IA**:
   - **La empresa:** *Panadería La Espiga: panadería de barrio en Córdoba con 2 empleados. Vendemos pan, facturas y
     tortas, y publicamos el menú de la semana en Instagram y en un cartel del local.*
   - **El proceso:** *Armar el menú semanal: elegir 5 productos destacados con precio, escribir el texto del cartel del
     local y el posteo de Instagram. Quiero un equipo chico, de 2 o 3 agentes. Antes de entregar tiene que pedirme
     aprobación, y si le falta un dato (un precio, un producto) que me pregunte en vez de inventarlo.*
   - **Armar la propuesta** → cuando diga *Lista para revisar* → **Instalar el equipo**.
2. Botón **+**:
   - Orden: *Armá el menú de la semana del 19 al 25 de octubre con 5 productos destacados. No te paso los precios:
     preguntame los que necesites.*
   - **Poner a trabajar al equipo**.

El arquitecto y el equipo usan los planes de las herramientas (Claude, Codex…). Con un equipo chico es poco.

### 9.4 Probar sin opensoma (directo a Expo)

Para saber si el problema está en Expo/Firebase o en opensoma, se puede mandar un aviso directo a un token con la
herramienta de Expo: https://expo.dev/notifications. Hace falta el token del celular (`ExponentPushToken[…]`); hoy la app
no lo muestra. Si con esa herramienta llega, Expo y Firebase están bien.

---

## 10. Problemas frecuentes

| Problema | Causa y solución |
|---|---|
| "Activar los avisos" dice **"Estás probando con Expo Go"** | Estás en Expo Go: los avisos solo andan en la app instalada (sección 7) |
| Dice **"necesitan un celular de verdad"** | Es un emulador: probá en un celular |
| Dice **"No diste permiso"** | Ajustes del celular → Apps → opensoma → Notificaciones → activar |
| Dice **"falta el proyecto de EAS"** | El APK se armó sin `projectId` en `app.json`. Revisar la sección 5 y armar de nuevo |
| Dice **"No se pudieron activar los avisos: …"** | Sin internet, o problema con las credenciales. Revisar la sección 6 (FCM V1 cargada) y que el paquete sea `com.opensoma.app` en todos lados |
| El script de prueba corre pero **no llega nada** | 1) ¿opensoma abierto y **Conectado** al puente publicado? 2) ¿El celular aparece en opensoma → Mobile → Celulares y PCs vinculados? 3) ¿Activaste los avisos en ese celular? 4) ¿El proyecto está entre los recientes de opensoma? 5) ¿El celular tiene las notificaciones de opensoma activadas y no está en "No molestar"? |
| Llegan con la app abierta pero no cerrada | Ajustes → Apps → opensoma → **Batería → Sin restricciones** (algunas marcas, como Xiaomi o Samsung, cortan las apps en segundo plano) |
| El armado falla con *"Project config: owner…"* | Falta `"owner": "opensoma-app"` en `app.json` |
| El armado falla con algo de `google-services.json` | El archivo no está en `mobile/app` o el `.easignore` de la raíz del repositorio lo excluye. Tiene que estar en la carpeta y no en `.easignore` |
| Play Protect no deja instalar | Tocar "Instalar de todas formas" (no "Entendido") |
| Al instalar una versión nueva: *"La app no se instaló"* | El APK nuevo se firmó con otra firma. Pasa si se borró el keystore en EAS. Desinstalar la anterior e instalar la nueva |
| Tocar el aviso de prueba muestra un error | Normal: la corrida de prueba ya se borró |

---

## 11. Mantenimiento

- **Cambios de código de la app** (pantallas, lógica): hace falta un **APK nuevo** (`eas build`, sección 7) e instalarlo
  encima. Mantiene los datos y el vínculo, porque la firma es la misma.
- **Cambios en `app.json`** (permisos, ícono, Firebase): APK nuevo.
- **Cambiar la clave de Firebase:** Firebase → Cuentas de servicio → generar otra clave → `npx eas-cli@latest credentials`
  → Android → Google Service Account → *Manage… FCM V1* → subir la nueva. Después, en Google Cloud (IAM → cuentas de
  servicio), borrar la clave vieja.
- **Sumar gente al proyecto de Expo:** expo.dev → organización `opensoma-app` → Members. No compartas la cuenta.
- **Publicar en Google Play** (más adelante): perfil `production` de `eas.json` (arma un AAB) y `eas submit`. Para eso sí
  se usa la clave de "Play Store Submissions".
- **iOS** (cuando haya Mac o con EAS): hace falta una cuenta de Apple Developer (pago anual) y la clave de avisos de
  Apple (APNs). El código de la app ya está preparado.

---

## 12. Qué es secreto y dónde está

| Dato | ¿Secreto? | Dónde está | Dónde **no** tiene que estar |
|---|---|---|---|
| Contraseña de Expo | Sí | En la cabeza del dueño | En ningún archivo ni chat |
| Clave de la cuenta de servicio de Firebase (`…adminsdk….json`) | **Sí** (permite mandar avisos y usar Firebase) | Cargada en Expo. El original, en una carpeta privada del dueño | En el proyecto, en git, en chats, por email |
| `google-services.json` | No es una contraseña, pero identifica el proyecto de Firebase | `mobile/app/` (fuera de git, viaja en el APK) | En git público |
| Keystore (firma de la app) | Sí | Guardado por EAS | — (se puede bajar desde `eas credentials` para tener una copia de respaldo) |
| `projectId` de EAS | No | `app.json` | — |
| Token de avisos de cada celular | Semi: sirve para mandarle avisos a ese celular | En el puente | — |

---

## 13. Resumen de comandos

Todos en `D:\Workspaces\opensoma\mobile\app`, salvo que se indique otra carpeta.

| Comando | Para qué |
|---|---|
| `npx eas-cli@latest login` | Entrar a Expo |
| `npx eas-cli@latest whoami` | Ver con qué cuenta estás |
| `npx eas-cli@latest init` | Crear o vincular el proyecto de EAS (lo hace también `credentials`) |
| `npx eas-cli@latest credentials` | Ver y cargar credenciales: clave FCM V1, keystore |
| `npx eas-cli@latest build --profile preview --platform android` | Armar el APK |
| `npx eas-cli@latest build:list` | Ver los armados anteriores |
| `node D:\Workspaces\opensoma\mobile\test-notification.mjs <proyecto>` | Aviso de prueba al celular, sin agentes (opensoma abierto) |
| `npm start` (en `D:\Workspaces\opensoma\desktop`) | opensoma con el puente publicado |
