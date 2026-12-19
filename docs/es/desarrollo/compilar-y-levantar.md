# Compilar y levantar opensoma, el puente y la app del celular

Cómo armar todo **desde el código** (el repositorio), para desarrollar o probar: opensoma (con el motor y su
interfaz), el puente del celular (local o publicado) y la app del celular (en Expo Go o como APK instalable). Para
instalar opensoma como usuario, con el instalador: [Instalador de Windows](../escritorio/instalador-windows.md) o
[Instalador de Linux](../escritorio/instalador-linux.md).

opensoma son **dos apps**: opensoma (escritorio) y la del celular. No hay CLI para la persona ni versión web.

Todo se hace en una terminal (PowerShell en Windows). Cada comando va en su bloque. Las rutas son las de este
repositorio en `D:\Workspaces\opensoma`: cambialas si lo tenés en otra carpeta.

## Índice

1. [Qué necesitás](#1-qué-necesitás)
2. [Cómo está armado el repositorio](#2-cómo-está-armado-el-repositorio)
3. [opensoma](#3-opensoma)
4. [El puente del celular](#4-el-puente-del-celular)
5. [La app del celular](#5-la-app-del-celular)
6. [Las pruebas](#6-las-pruebas)
7. [Resumen de comandos](#7-resumen-de-comandos)

---

## 1. Qué necesitás

| Qué | Para qué | Cómo comprobarlo |
|-----|----------|------------------|
| **Node.js 22.6 o más nuevo** | Todo: el motor, el panel, opensoma, el puente y la app | `node --version` |
| **git** | El motor trabaja con ramas en los proyectos | `git --version` |
| **Cuenta de Cloudflare** | Solo para **publicar** el puente (sección 4.2) | — |
| **Cuenta de Expo** | Solo para **armar el APK** de la app (sección 5.3) | — |
| **Android Studio** (opcional) | Solo para probar la app en un celular virtual (sección 5.2) | `adb --version` |

Cómo preparar Windows desde cero (Node, git, PowerShell): [guía 1](../guia/01-preparar-windows.md).

---

## 2. Cómo está armado el repositorio

| Carpeta | Qué es | Sus dependencias |
|---------|--------|------------------|
| `engine\` | El motor: equipos, sesiones, tablero, biblioteca, arquitecto. Tiene un ejecutor interno (`engine\bin\opensoma.mjs`) que la app lanza en procesos aparte | `engine\package.json` |
| `panel\` | La interfaz de opensoma (Next.js): opensoma la levanta en un puerto local y la muestra | `panel\package.json` |
| `desktop\` | opensoma (Electron) y sus instaladores | `desktop\package.json` |
| `mobile\app\` | La app del celular (Expo) | `mobile\app\package.json` |
| `mobile\bridge\` | El puente (Cloudflare Worker) | `mobile\bridge\package.json` |

Cada parte tiene sus dependencias en su carpeta. El `package.json` de la raíz no tiene dependencias: solo atajos
(`install:all`, `build:panel`, `desktop`, `test`, `lint`).

---

## 3. opensoma

### 3.1 Bajar las dependencias

```powershell
cd D:\Workspaces\opensoma
```

```powershell
npm run install:all
```

Instala las de cada parte (motor, panel, opensoma, puente y app). Repetilo cada vez que actualices el código
(`git pull`), por si cambiaron.

### 3.2 Compilar la interfaz

La interfaz (el panel, Next.js) tiene que estar compilada para que opensoma la use. **La primera vez, con opensoma
cerrado:**

```powershell
npm run build:panel
```

Queda en `panel\.next`. Tarda unos minutos.

**Después, opensoma se encarga solo:** cuando cambia el código del panel o del motor, al abrir opensoma arma la versión
nueva en segundo plano (en `panel\.next-nuevo`), sin cortar lo que estás usando. Cuando termina, aparece un aviso en
la app, o **Ver → Usar la versión nueva del panel** en el menú. Si no la ponés en uso, queda puesta la próxima vez que
abras opensoma.

> **Con opensoma abierto, nunca compiles sobre `panel\.next`**: lo está usando. Para comprobar que el panel compila sin
> tocarlo, compilá en otra carpeta y después borrala:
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
> Va con `rd` y no con `Remove-Item`: la compilación tiene accesos directos a paquetes de `node_modules`.
>
> No toques `.next`, `.next-nuevo` ni las `.next-viejo-*`.

### 3.3 Abrir opensoma desde el código

```powershell
cd D:\Workspaces\opensoma
```

```powershell
npm run desktop
```

Se abre el **Inicio** (antes de abrir, opensoma lo arma solo si cambió algo de `panel/src/home/`; tarda un par de
segundos). **Abrir carpeta…** abre un proyecto: opensoma lo prepara la primera vez, levanta su panel en un
puerto libre y lo muestra.

Para que opensoma use un puente propio o uno local (sección 4.1) en vez del de opensoma, en la misma línea:

```powershell
$env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm run desktop
```

### 3.4 Para programar la interfaz

Con opensoma no hace falta nada más: al cambiar el código, opensoma arma la versión nueva (3.2). Si querés ver los cambios
al instante, mientras programás, podés levantar el panel solo con recarga en vivo, sobre una **copia** de un proyecto
(nunca uno real):

```powershell
cd D:\Workspaces\opensoma\panel
```

```powershell
$env:SKILLFORGE_PROJECT_ROOT="C:\ruta\a\la-copia"; npx next dev
```

Se abre en el navegador. Es solo para programar: lo que es de la app (terminales, el celular, los pisos, el dictado)
no aparece.

---

## 4. El puente del celular

El puente conecta el celular (y las otras PCs de tu cuenta) con opensoma. Es un Worker de Cloudflare
(`mobile\bridge`). Cómo funciona por dentro: [Puente de opensoma](../celular/puente-opensoma.md).

### 4.1 Levantarlo en tu PC (para desarrollar)

Corre en tu PC con el simulador de Cloudflare. En **modo prueba** no manda emails: los códigos de entrada aparecen en
esa terminal.

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1
```

- `--ip 0.0.0.0` lo deja alcanzable desde el Wi-Fi (para un celular de verdad). Para el emulador alcanza sin eso.
- Está listo cuando dice `Ready on http://0.0.0.0:8787`.
- Comprobalo en el navegador (del celular, con la IP de tu PC): `http://<IP de tu PC>:8787/salud` tiene que mostrar
  `{"ok":true,"servicio":"opensoma-puente"}`.
- Guarda sus datos en `mobile\bridge\.wrangler\state`. Para empezar de cero, cortalo y borrá esa carpeta.

Después abrí opensoma apuntando a ese puente (sección 3.3, con `OPENSOMA_PUENTE`) y la app también (sección 5.1).

**Todo de una, con los scripts** (puente, opensoma y la app, cada uno en su ventana):

| Para probar con… | Comando |
|------------------|---------|
| Un celular de verdad por Wi-Fi | `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-phone.ps1` |
| El emulador de Android | `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-local.ps1` |
| Apagar todo lo anterior | `powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1` |

Con `-Ip 192.168.1.5` le indicás la IP si detecta mal la del Wi-Fi. El paso a paso y los problemas frecuentes:
[desarrollo con el celular](../celular/desarrollo-con-celular.md) y [desarrollo local](../celular/desarrollo-local.md).

### 4.2 Publicarlo en Cloudflare

El puente publicado es el que usan la app instalada (APK) y opensoma sin `OPENSOMA_PUENTE`. **Publicarlo lo pone en
internet: hacelo cuando cambie el código del puente.**

La primera vez, entrá a Cloudflare (abre el navegador):

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler login
```

```powershell
npx wrangler whoami
```

Publicar (o actualizar) el puente:

```powershell
npm run deploy
```

Al final muestra la dirección, por ejemplo `https://opensoma-puente.<tu-subdominio>.workers.dev`. Comprobala con
`/salud`, como arriba.

**La clave de Resend** (los emails con el código de entrada a la cuenta) se carga una vez como secreto del Worker. El
comando la pide en la terminal: **nunca la pegues en un archivo, en el chat ni en la línea de comandos**.

```powershell
npx wrangler secret put RESEND_API_KEY
```

Más (logs, volver atrás, borrar el puente, costos): [guía 8](../guia/08-celular-puente.md) y
[Puente de opensoma](../celular/puente-opensoma.md), secciones 5, 6 y 13.

---

## 5. La app del celular

La app (`mobile\app`) está hecha con Expo (React Native).

### 5.1 Probarla con Expo Go (sin armar nada)

Instalá **Expo Go** en el celular (Play Store). Después, en la PC, desde `mobile\app`:

```powershell
npx expo start
```

Escaneá el QR con Expo Go: se abre la app. Funciona mientras esa terminal está abierta.

| Situación | Comando |
|-----------|---------|
| Con el puente local de la sección 4.1 | `$env:EXPO_PUBLIC_PUENTE="http://<IP de tu PC>:8787"; npx expo start --clear` |
| El celular no está en tu Wi-Fi (o la red aísla equipos) | `npx expo start --tunnel --clear` (la primera vez pide instalar `@expo/ngrok`: sí) |
| Ves una versión vieja de la app | Agregá `--clear` |

En Expo Go no llegan las notificaciones push: para eso, el APK.

### 5.2 Probarla en el emulador de Android

Con Android Studio y un celular virtual creado ([guía 9](../guia/09-celular-app.md), sección 9.2):

```powershell
emulator -list-avds
```

```powershell
emulator -avd Pixel_8
```

(usá el nombre que muestra la lista). Con el emulador prendido, `npx expo start` y apretá **`a`**. Para que el
emulador llegue al puente local de tu PC:

```powershell
adb reverse tcp:8787 tcp:8787
```

(se repite cada vez que reiniciás el emulador). `run-local.ps1` (sección 4.1) hace todo esto solo.

### 5.3 Armar el APK (la app instalable)

Se arma en los servidores de Expo (EAS), gratis, en 10 a 20 minutos. EAS sube el proyecto desde la raíz del
repositorio de git (y solo lo que deja pasar `.easignore`): el repositorio tiene que estar en git. La primera vez,
entrá a Expo:

```powershell
npx eas-cli@latest login
```

```powershell
npx eas-cli@latest whoami
```

Armar, desde `mobile\app`:

```powershell
npx eas-cli@latest build --profile preview --platform android
```

- La primera vez pregunta **Generate a new Android Keystore?** → **Y** (EAS guarda la firma).
- Al final da un **QR** y un **link**: abrilo en el celular → **Install** → abrí el `.apk`. Android pide permitir
  instalar desde esa fuente, y Play Protect avisa: **Instalar de todas formas**.
- **Install and run on an emulator?** → **n**.
- Los armados anteriores: `npx eas-cli@latest build:list`.

La app instalada usa el **puente publicado** (sección 4.2): abrí opensoma sin `OPENSOMA_PUENTE` y vinculala desde
**Configuración → Mobile** (o **Vincular celular…** en el Inicio).

Las notificaciones (Firebase), las credenciales y publicar en Google Play (perfil `production`, que arma un AAB, y
`eas submit`): [notificaciones](../celular/notificaciones.md), secciones 6, 7 y 11.

### 5.4 Armar el APK en tu PC (sin los servidores de Expo)

Para cuando EAS no arma (el plan gratis tiene un tope de armados de Android por mes: *This account has used its
Android builds from the Free plan this month*) o querés probar enseguida con el celular por cable. Sale el **mismo
APK** que el de la sección 5.3, firmado con **la misma firma** que guarda Expo: se instala **encima** del que ya
tenés y **no perdés las PCs vinculadas**. La primera vez tarda bastante (Gradle baja lo que necesita); las
siguientes, unos minutos.

**Qué necesitás** (además de lo de la sección 1):

| Qué | Para qué | Cómo comprobarlo |
|-----|----------|------------------|
| **Android SDK** (viene con Android Studio) | Compilar y firmar | `echo $env:ANDROID_HOME` muestra una carpeta |
| **Java 17 o más nuevo** (JDK) | Gradle | `java -version` |
| **El celular por cable**, con **Depuración USB** prendida (Ajustes → Opciones de desarrollador) | Instalar el APK | `adb devices` lo muestra como `device` |

**1. Bajar la firma de Expo (una sola vez).** La firma no va nunca en el repositorio: guardala en una carpeta tuya,
fuera de `D:\Workspaces\opensoma`.

```powershell
mkdir $env:USERPROFILE\.opensoma-firma
```

```powershell
cd $env:USERPROFILE\.opensoma-firma
```

```powershell
npx eas-cli@latest credentials -p android
```

Elegí: el perfil **preview** → **Keystore: Manage everything needed to build your project** → **Download existing
keystore**. Deja un archivo `.jks` en esa carpeta y muestra en la terminal **la contraseña del keystore**, el **alias
de la clave** y **la contraseña de la clave**: anotalos en tu gestor de contraseñas (no en un archivo del proyecto ni
en el chat). En la misma pantalla figura la huella **SHA-256** de la firma: sirve para comprobar el paso 5.

**2. Generar el proyecto de Android** (la carpeta `mobile\app\android`, que git ignora). Desde `mobile\app`:

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
npx expo prebuild --platform android --clean
```

**3. Compilar** (la primera vez, 15 a 30 minutos):

```powershell
cd android
```

```powershell
.\gradlew.bat assembleRelease
```

Deja `android\app\build\outputs\apk\release\app-release.apk`, firmado con una firma de prueba (todavía no se puede
instalar encima del tuyo).

**4. Firmarlo con la firma de Expo.** `apksigner` pide las dos contraseñas en la terminal (no van en el comando).
Cambiá `36.0.0` por la versión que tengas en `$env:ANDROID_HOME\build-tools` y `TU-ALIAS` por el alias del paso 1:

```powershell
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" sign --ks (Get-ChildItem $env:USERPROFILE\.opensoma-firma\*.jks).FullName --ks-key-alias TU-ALIAS --out $env:USERPROFILE\.opensoma-firma\opensoma.apk app\build\outputs\apk\release\app-release.apk
```

**5. Comprobar la firma** (la huella SHA-256 tiene que ser la misma que mostró Expo en el paso 1):

```powershell
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" verify --print-certs $env:USERPROFILE\.opensoma-firma\opensoma.apk
```

**6. Instalarlo en el celular**, encima del que tenés:

```powershell
adb install -r $env:USERPROFILE\.opensoma-firma\opensoma.apk
```

Tiene que decir `Success`. Abrí la app: siguen tus PCs vinculadas.

**7. Limpiar.** Borrá la carpeta generada (no se sube a git, pero ocupa mucho):

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
cmd /c "rd /s /q android"
```

Las veces siguientes: pasos 2 a 7 (la firma ya la tenés).

| Si pasa esto | Qué hacer |
|--------------|-----------|
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` (las firmas no coinciden) | El APK no quedó firmado con la de Expo: revisá el paso 4 y comprobalo con el 5. **No desinstales** la app para forzarlo: perderías las PCs vinculadas |
| `INSTALL_FAILED_VERSION_DOWNGRADE` | El instalado tiene un número de versión más alto (un armado de EAS lo sube solo): poné en `app.json` → `expo.android.versionCode` uno mayor que el que da `adb shell dumpsys package com.opensoma.app \| findstr versionCode`, y volvé al paso 2 |
| `SDK location not found` | Falta `ANDROID_HOME`: apuntala a la carpeta del SDK (Android Studio → Settings → Android SDK) y abrí otra terminal |
| Gradle se queda sin memoria | Cerrá opensoma y otros programas pesados y repetí el paso 3 |

---

## 6. Las pruebas

Antes de commitear tienen que pasar todas.

| Qué | Comando |
|-----|---------|
| Motor, opensoma y panel (Oficina, idiomas y pisos), todo junto | `npm test` (en la raíz) |
| Solo el motor | `cd engine && npm test` |
| Solo opensoma | `cd desktop && npm test` |
| Solo las pruebas del panel: Oficina, idiomas y pisos (Node 22.6 o más nuevo) | `cd panel && npm test` |
| Lint del panel | `cd panel && npm run lint` |
| Tipos del panel (ignorá lo que venga de `.next*/`) | `cd panel && npx tsc --noEmit` |
| El puente (levanta el simulador de Cloudflare) | `cd mobile\bridge && npm test` |
| Tipos de la app | `cd mobile\app && npx tsc --noEmit` |

Probá siempre sin tocar proyectos reales: carpetas temporales o una copia, y `OPENSOMA_HOME` apuntando a una carpeta
temporal para no tocar tu `~/.opensoma`.

---

## 7. Resumen de comandos

| Para… | Dónde | Comando |
|-------|-------|---------|
| Dependencias de todo | raíz | `npm run install:all` |
| Compilar la interfaz (opensoma cerrado) | raíz | `npm run build:panel` |
| Abrir opensoma desde el código | raíz | `npm run desktop` |
| Todas las pruebas | raíz | `npm test` |
| Puente local | `mobile\bridge` | `npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1` |
| Publicar el puente | `mobile\bridge` | `npm run deploy` |
| La app en Expo Go | `mobile\app` | `npx expo start` |
| El APK | `mobile\app` | `npx eas-cli@latest build --profile preview --platform android` |
| Instalador de Windows | `desktop` | `npm run dist` ([ver](../escritorio/instalador-windows.md)) |
| Instalador de Linux (en Linux, o en Windows con WSL) | `desktop` | `npm run dist:linux` ([ver](../escritorio/instalador-linux.md)) |
