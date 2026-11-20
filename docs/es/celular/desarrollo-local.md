# Levantar todo localmente: opensoma + la app del celular en el emulador

Cómo correr en **una sola PC con Windows**, sin Cloudflare y sin mandar emails, todo lo que hace falta para probar
opensoma con la app del celular:

- el **emulador de Android**, con la app;
- el **puente** corriendo en la PC, en *modo prueba*;
- **opensoma** conectado a ese puente;
- la **app** abierta en el emulador y vinculada a opensoma con una cuenta de prueba.

Sirve para desarrollar, para hacer demos y para probar cambios antes de publicarlos. Primero se explica cómo
levantar cada parte **a mano**, entendiendo qué hace cada una. Al final, en la [sección 9](#9-opción-rápida-el-script),
está el **script** que hace todo de una vez.

> Para la arquitectura completa (qué es el puente, las cuentas, la seguridad, Cloudflare y Resend) ver
> `docs/es/celular/puente-opensoma.md`.
>
> **¿Poca memoria en la PC (8 o 12 GB) o preferís tu celular de verdad?** Ver `docs/es/celular/desarrollo-con-celular.md`:
> lo mismo, pero con la app en tu celular por el Wi-Fi, sin emulador.

---

## Índice

1. [Qué vas a levantar](#1-qué-vas-a-levantar)
2. [Requisitos (una sola vez)](#2-requisitos-una-sola-vez)
3. [Preparar el código (una sola vez)](#3-preparar-el-código-una-sola-vez)
4. [Levantar todo a mano, paso a paso](#4-levantar-todo-a-mano-paso-a-paso)
5. [Entrar con la cuenta de prueba](#5-entrar-con-la-cuenta-de-prueba)
6. [Qué probar](#6-qué-probar)
7. [Apagar todo y empezar de cero](#7-apagar-todo-y-empezar-de-cero)
8. [Problemas frecuentes](#8-problemas-frecuentes)
9. [Opción rápida: el script](#9-opción-rápida-el-script) (y [9.2 apagar todo](#92-apagar-todo-el-script-stop-localps1))

---

## 1. Qué vas a levantar

```
┌──────────────────────────── tu PC ─────────────────────────────────────────────────────────────┐
│                                                                                                 │
│  ┌─────────────────────┐    adb reverse     ┌─────────────────────────┐   WebSocket   ┌───────────────────┐
│  │ Emulador de Android │ ─── 127.0.0.1:8787 ─▶ │ Puente local (modo      │ ◀──────────── │ opensoma   │
│  │  └ Expo Go          │                    │ prueba) wrangler dev    │               │  └ panel (Next)   │
│  │     └ app opensoma  │ ◀── código JS ───┐ │ puerto 8787             │               │  └ motor          │
│  └─────────────────────┘                  │ └─────────────────────────┘               └───────────────────┘
│                                           │
│                              ┌────────────┴────────┐
│                              │ Metro (Expo)        │
│                              │ puerto 8081         │
│                              └─────────────────────┘
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Parte | Qué es | Puerto | Cómo se levanta |
|---|---|---|---|
| **Emulador** | Un celular Android virtual (lo da Android Studio). Ahí corre la app | — | `emulator -avd <nombre>` |
| **Puente local** | El mismo puente que se publica en Cloudflare, pero corriendo en tu PC con el simulador de Cloudflare (*wrangler dev*). En **modo prueba** no manda emails: el código de entrada aparece en su ventana | 8787 | `npx wrangler dev --port 8787 --var MODO_PRUEBA:1` |
| **adb reverse** | Hace que, dentro del emulador, `127.0.0.1:8787` sea el puerto 8787 de **tu PC**. Sin esto, para el emulador "127.0.0.1" es él mismo y no encuentra el puente | — | `adb reverse tcp:8787 tcp:8787` |
| **opensoma** | La app de escritorio. Al abrir un proyecto arranca el **panel** (Next.js, en un puerto libre que elige solo) y se conecta al puente | elige uno | `npm start` en `desktop`, con `OPENSOMA_PUENTE` apuntando al puente local |
| **Metro (Expo)** | El servidor de desarrollo de la app: le pasa el código a Expo Go en el emulador y lo recarga cuando cambiás algo | 8081 | `npx expo start` en `mobile/app`, con `EXPO_PUBLIC_PUENTE` apuntando al puente local |
| **Expo Go** | La app de Expo que corre la app de opensoma sin instalarla. Expo la instala sola en el emulador la primera vez | — | La abre Expo al apretar `a` |

**Las dos variables clave:**

- `OPENSOMA_PUENTE=http://127.0.0.1:8787` → opensoma usa el **puente local** en vez del publicado.
- `EXPO_PUBLIC_PUENTE=http://127.0.0.1:8787` → la app usa el **puente local** en vez del publicado.

Sin estas variables, opensoma y la app usan el puente de opensoma publicado en Cloudflare. Ese manda los códigos por
email de verdad.

---

## 2. Requisitos (una sola vez)

### 2.1 Programas

| Programa | Para qué | Cómo verificar |
|---|---|---|
| **Node.js 22.6 o más nuevo** | Corre el motor, opensoma, el panel, el puente y Expo | `node -v` |
| **Git** | Bajar y actualizar el código | `git --version` |
| **Android Studio** | Trae el SDK de Android y el emulador | Se abre y muestra *Welcome to Android Studio* |
| **VS Code** (opcional) | Editor; sus terminales sirven para todo esto | — |

La instalación de Node y Git está en `docs/es/guia/01-preparar-windows.md`.

> **Memoria:** el emulador usa unos 3 a 4 GB de RAM; opensoma y el panel, otro tanto. Con 16 GB anda bien. Con 8 GB
> va justo: cerrá lo que no uses.

### 2.2 Android Studio, el SDK y el celular virtual

1. **Instalar Android Studio** desde https://developer.android.com/studio con las opciones por defecto. La primera
   vez, en el asistente elegí **Standard** y aceptá las licencias. Baja el SDK y el emulador, varios GB.
2. **Componentes del SDK:** en Android Studio, **More Actions → SDK Manager**:
   - pestaña **SDK Platforms**: tildá **Android 16 (Android SDK Platform 36)**;
   - pestaña **SDK Tools**: tildá **Android SDK Build-Tools**, **Android Emulator** y **Android SDK Platform-Tools**;
   - tocá **Apply**.
3. **Aceleración:** si el emulador no arranca o va muy lento, activá la virtualización: menú Inicio → "Activar o
   desactivar las características de Windows" → **Plataforma del hipervisor de Windows** → Aceptar → reiniciar.
4. **Crear el celular virtual:** **More Actions → Virtual Device Manager → Create virtual device**. Elegí un modelo
   (por ejemplo *Medium Phone* o *Pixel 8*) y una imagen del sistema con **Google Play**, Android 16 o 15. Tocá
   **Finish**.

### 2.3 Variables de entorno (para usar `emulator` y `adb` desde cualquier terminal)

En PowerShell, no hace falta que sea como administrador:

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdk, "User")
$path = [Environment]::GetEnvironmentVariable("Path", "User")
[Environment]::SetEnvironmentVariable("Path", "$path;$sdk\platform-tools;$sdk\emulator", "User")
```

Agrega las carpetas del SDK a tu PATH de usuario sin tocar el resto. No uses `setx PATH`: corta el PATH si es largo.

**Cerrá todas las terminales y VS Code, y abrilos de nuevo.** Después verificá:

```powershell
adb --version
emulator -list-avds
```

`adb` tiene que mostrar su versión y la lista, el nombre del celular virtual (por ejemplo `Medium_Phone_API_37.0`).
**Anotá ese nombre**: lo vas a usar en el paso 4.1.

> Si no querés tocar las variables, en todos los comandos podés usar la ruta completa:
> `& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe"` y `& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"`.

---

## 3. Preparar el código (una sola vez)

En estos ejemplos el código está en `D:\Workspaces\opensoma`. Si lo tenés en otro lado, cambiá la ruta en todos los
comandos.

### 3.1 Instalar las dependencias de cada parte

Cada parte tiene sus propias dependencias (motor, panel, opensoma, puente y app). Un solo comando las instala todas:

```powershell
cd D:\Workspaces\opensoma
npm run install:all
```

Repetilo cada vez que actualices el código con `git pull`, por si cambiaron las dependencias.

### 3.2 Compilar el panel

Con opensoma cerrado:

```powershell
cd D:\Workspaces\opensoma
npm run build:panel
```

opensoma usa el panel compilado, que es lo que encuentra en `panel\.next`. Después, cuando cambia el código del panel o
del motor, opensoma arma la versión nueva solo, en segundo plano ([Compilar y levantar](../desarrollo/compilar-y-levantar.md),
sección 3.2). **Con opensoma abierto, nunca compiles sobre `panel\.next`.**

### 3.3 Un proyecto para probar

opensoma trabaja sobre un **proyecto**, una carpeta con un equipo de agentes. Para probar conviene uno que ya tenga una
corrida hecha, por ejemplo `C:\Workspaces\prueba-documento`. Si no tenés ninguno, en opensoma: **Abrir carpeta** → una
carpeta vacía → **Inicializar**, y armá el equipo desde **Primeros pasos**.

> No uses un proyecto real de un cliente para probar: usá una copia o una carpeta de prueba.

---

## 4. Levantar todo a mano, paso a paso

Vas a usar **cinco terminales**. En VS Code: panel **Terminal** → botón **+** para cada una. Conviene ponerles
nombre (clic derecho en la pestaña → *Rename*): `Emulador`, `Puente`, `adb`, `opensoma`, `App`.

**El orden importa:** el emulador y el puente primero, después la conexión entre los dos, después opensoma y por
último la app.

### 4.1 Terminal "Emulador": prender el celular virtual

```powershell
emulator -avd Medium_Phone_API_37.0 -no-snapshot-load
```

Usá el nombre que anotaste en 2.3. Se abre una ventana con el celular.

`-no-snapshot-load` hace un **arranque en frío**. Tarda un poco más, pero evita un problema: al restaurar el estado
guardado de la vez anterior, a veces el emulador queda con `adb` colgado, y Expo no puede abrir la app.

**Verificación:** esperá a ver la **pantalla de inicio de Android**, con íconos y la barra de búsqueda de Google. La
primera vez puede tardar 1 o 2 minutos. Dejá esta terminal abierta: si la cerrás, se apaga el emulador.

### 4.2 Terminal "Puente": el puente local en modo prueba

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npx wrangler dev --port 8787 --var MODO_PRUEBA:1
```

- `--port 8787`: el puerto donde escucha.
- `--var MODO_PRUEBA:1`: modo prueba. No manda emails: **los códigos de entrada aparecen en esta terminal**.

**Verificación:** tiene que decir `Ready on http://127.0.0.1:8787`. Abrí `http://127.0.0.1:8787/salud` en el
navegador: tiene que mostrar `{"ok":true,"servicio":"opensoma-puente"}`.

**Dejá esta terminal a la vista:** acá vas a leer los códigos.

> El puente local guarda sus datos (cuentas, PCs, celulares) en `mobile\bridge\.wrangler\state`. Se mantienen
> entre una vez y otra. Para borrarlos, ver la sección 7.

### 4.3 Terminal "adb": conectar el emulador con tu PC

```powershell
adb reverse tcp:8787 tcp:8787
```

No muestra nada si sale bien.

**Verificación:**

```powershell
adb reverse --list
```

Tiene que mostrar una línea con `tcp:8787 tcp:8787`.

> **Repetilo cada vez que reinicies el emulador:** al apagarlo se pierde.

### 4.4 Terminal "opensoma": opensoma con el puente local

```powershell
cd D:\Workspaces\opensoma\desktop
$env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm start
```

- `$env:OPENSOMA_PUENTE=...` le dice a opensoma que use el puente local. Vale solo para esta terminal.
- `npm start` abre opensoma desde el código (no la versión instalada).

Cuando abra:

1. Abrí el proyecto de prueba (por ejemplo `C:\Workspaces\prueba-documento`).
2. En el menú de la izquierda: **Mobile**.

**Verificación:** arriba tiene que decir **"Tu cuenta de opensoma"** con el estado **Conectado**, en verde. Si dice
"Conectando…" más de unos segundos, revisá que la terminal "Puente" siga abierta.

### 4.5 Terminal "App": la app en el emulador

```powershell
cd D:\Workspaces\opensoma\mobile\app
$env:EXPO_PUBLIC_PUENTE="http://127.0.0.1:8787"; npx expo start --clear
```

- `$env:EXPO_PUBLIC_PUENTE=...` hace que la app use el puente local.
- `--clear` borra lo que Expo tenía guardado de antes. Evita ver una versión vieja de la app.

Cuando aparezca el QR y el menú, **apretá `a`** en esta terminal. Expo instala **Expo Go** en el emulador (la
primera vez) y abre la app de opensoma.

**Verificación:** en el emulador tiene que aparecer **"opensoma en tu celular"** con el recuadro **"Entrá con tu
email"**. Si ves la pantalla vieja, la que solo tiene el código QR, apretá **`r`** en esta terminal para recargar.

> Las teclas de esta terminal: `a` abre en Android, `r` recarga la app, `j` abre las herramientas de depuración y
> `Ctrl+C` la apaga. Cada vez que guardás un cambio en `mobile/app/src`, la app se actualiza sola.

---

## 5. Entrar con la cuenta de prueba

La cuenta es solo de prueba: vive en el puente local y no tiene nada que ver con la publicada.

### 5.1 En opensoma

1. **Mobile** → escribí un email cualquiera, por ejemplo `prueba@opensoma.test` → **Enviarme el código**.
2. En la terminal **"Puente"** aparece:
   ```
   [modo prueba] código para prueba@opensoma.test: 482913
   ```
3. Escribí ese código en opensoma → **Entrar**.

**Verificación:** dice *"Entraste como prueba@opensoma.test"*.

### 5.2 En la app (emulador)

1. **Entrá con tu email** → **el mismo email** → **Enviarme el código**.
2. En la terminal **"Puente"** aparece un **código nuevo**: escribilo en la app → **Entrar**.
3. Aparece **Elegí tu PC**, con tu PC (nombre de la PC, proyecto abierto, **Conectada**). Tocala.

**Verificación:**

- la app muestra el **Inicio** con el tablero de los proyectos de la PC;
- en opensoma → Mobile, en **Celulares y PCs vinculados** aparece el emulador (por ejemplo "Google sdk_gphone64").

> El código vence a los **10 minutos** y sirve **una sola vez**. Se pueden pedir **5 por hora** por email. Si te
> pasás, usá otro email (`prueba2@opensoma.test`).

> Si en **Elegí tu PC** aparecen dos con el mismo nombre, elegí la que dice **Conectada**. La otra es de una prueba
> anterior; para limpiarla, ver la sección 7.

---

## 6. Qué probar

| Qué | Dónde | Qué tiene que pasar |
|---|---|---|
| Ver los proyectos | App → **Inicio** | El tablero de todos los proyectos de la PC (como el inicio de opensoma), con las sesiones que están trabajando |
| Ver las sesiones | **Inicio** → tocá un proyecto | La lista de sesiones del proyecto, con estado, tareas y costo |
| Una sesión en vivo | Tocá una sesión | Estado, tareas, actividad (se actualiza sola) e informe de la entrega |
| Aprobar | Una corrida que espera aprobación | **Aprobar y seguir** o **Pedir cambios**: en opensoma la corrida sigue o vuelve a trabajar |
| Consultas | App → **Consultas** | Las preguntas de los agentes. Al responder, en opensoma la corrida sigue |
| Orden nueva | App → **Nueva** (botón central) | Se crea una sesión en opensoma, con especificación, equipo y de qué sesión parte si los elegís. **Ojo: pone a trabajar a los agentes de verdad y gasta uso de tus planes** |
| Equipo y herramientas | App → **Más** | El equipo del proyecto y si alguna herramienta se quedó sin uso |
| Arquitecto | App → **Más → Armar el equipo con IA** | Lista de propuestas; una nueva propuesta pone a trabajar al arquitecto (gasta uso) |
| Vincular otra PC | App → Inicio → **Vincular otra PC** (al lado de las fichas de tus PCs) | Se suma a la lista; las que ya estaban siguen vinculadas y mandan avisos |
| Cambiar de PC | App → Inicio → tocá la ficha de la PC | Pasa a mirar esa PC sin volver a vincular |
| Desvincular | App → **Más → Desvincular** (la que mirás) o la **✕** de esa PC en **Más → Cambiar de PC**, o opensoma → Mobile → **Desvincular** | El celular deja de ver esa PC; las otras siguen |
| Lista cerrada | — | Desde el celular no se puede abrir el Revisor, las terminales ni las claves (lo bloquea opensoma) |

**Probar una consulta sin gastar uso**, simulando la pregunta de un agente. En otra terminal, con una corrida
existente:

```powershell
cd C:\Workspaces\prueba-documento
node --input-type=module -e "import { askPerson } from 'file:///D:/Workspaces/opensoma/engine/src/run/questions.mjs'; console.log(askPerson(process.cwd(), '<id-de-la-corrida>', { from: 'redactor', label: 'prueba', question: '¿El informe lleva logo?' }).id)"
```

Cambiá `<id-de-la-corrida>` por uno de `.opensoma\runs`. La consulta aparece en la app (Consultas y la corrida) y en
opensoma. Después de probar, borrá la carpeta `.opensoma\runs\<id>\consultas` de esa corrida.

**Los avisos push no se pueden probar en el emulador con Expo Go:** hacen falta la app instalada (APK) y las
credenciales de FCM. Ver `docs/es/guia/09-celular-app.md`, sección 9.4.

---

## 7. Apagar todo y empezar de cero

### Apagar a mano

En cada terminal, **`Ctrl+C`**, en este orden: App, opensoma (o cerrá su ventana), Puente. Por último cerrá el
emulador (su ventana o `Ctrl+C` en la terminal "Emulador").

### Apagar con el script

`mobile\stop-local.ps1` apaga todo de una vez, se haya levantado a mano o con el script (ver 9.2):

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

### Empezar de cero (borrar cuentas, PCs y celulares de prueba)

Con el puente apagado:

```powershell
Remove-Item -Recurse -Force D:\Workspaces\opensoma\mobile\bridge\.wrangler\state
```

Esto borra **solo** los datos del puente local de prueba. El puente publicado en Cloudflare no se toca.

### Borrar la configuración de celular de opensoma (id de PC, sesión)

Si querés que opensoma arranque como una PC nueva: con opensoma cerrado, borrá
`%APPDATA%\opensoma\movil.json`. Se vuelve a crear solo, con otro id.

### Borrar lo que guardó la app en el emulador

En el emulador: **Ajustes → Apps → Expo Go → Almacenamiento → Borrar datos**. O, en la app, **Más → Desvincular** y
después **Salir** (en **Elegí tu PC**).

---

## 8. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| `emulator` o `adb` "no se reconoce como comando" | No cerraste y abriste la terminal después del paso 2.3, o no hiciste ese paso. Usá la ruta completa (nota del paso 2.3) |
| `adb` se queda colgado, o Expo no abre la app al apretar `a` | El emulador restauró un estado guardado y quedó trabado. Cerralo y prendelo **en frío**: `emulator -avd <nombre> -no-snapshot-load` (o Android Studio → Device Manager → ⋮ → **Cold Boot Now**) |
| El emulador no arranca o va muy lento | Activá la **Plataforma del hipervisor de Windows** (2.2) y reiniciá. Cerrá programas pesados |
| La terminal "Puente" dice que el puerto 8787 está ocupado | Quedó otro puente prendido. `Get-Process workerd \| Stop-Process` y repetí el 4.2 |
| opensoma → Mobile no pasa a **Conectado** | ¿La terminal "Puente" dice `Ready`? ¿Abriste opensoma con `$env:OPENSOMA_PUENTE=...` **en la misma línea** que `npm start`? |
| opensoma muestra una versión vieja del panel | Esperá el aviso de versión nueva, o **Ver → Usar la versión nueva del panel** (3.2) |
| En la app: **"Sin conexión a internet"** | Falta el `adb reverse` (4.3), o se reinició el emulador: repetilo |
| La app muestra la **pantalla vieja** (solo QR) | `r` en la terminal "App"; si sigue, `Ctrl+C` y `npx expo start --clear`. Si sigue, cerrá Expo Go en el emulador y apretá `a` |
| La app no usa el puente local (los códigos no aparecen en "Puente") | Arrancaste Expo sin `$env:EXPO_PUBLIC_PUENTE=...`. Repetí el 4.5 tal cual |
| Al apretar `a`: *"Activity class … HomeActivity does not exist"*, o *"System UI isn't responding"* en el emulador | El emulador quedó trabado: apagalo, prendelo en frío (`-no-snapshot-load`), esperá la pantalla de inicio y apretá `a`. Si sigue: `adb uninstall host.exp.exponent` y `a` |
| Al apretar `a`: "no hay ningún dispositivo" | El emulador todavía está arrancando: esperá la pantalla de inicio y apretá `a` de nuevo |
| **"La PC no está conectada"** en la app | Estás mirando una PC vieja o con opensoma cerrado: en el Inicio, tocá la ficha de la que tiene el punto verde (la vieja la sacás con su **✕** en **Más → Cambiar de PC**) |
| **"Pediste muchos códigos"** | Límite de 5 por hora por email: usá otro email o esperá |
| **"El código venció"** o **"Código incorrecto"** | Usá el **último** código que apareció en "Puente" (pedir uno nuevo anula el anterior) |
| Expo avisa *"An update for expo is available"* | Se puede ignorar. Para actualizar: `npx expo install --fix` en `mobile/app` |
| Error de `expo-notifications` en Expo Go | Versión vieja de la app: actualizá el código (`git pull`) y repetí el 4.5 con `--clear` |

---

## 9. Opción rápida: el script

Todo lo de la sección 4 (emulador, puente, adb reverse, opensoma y la app) lo hace un solo script:
`mobile\run-local.ps1`.

### Requisitos

Los mismos de las secciones 2 y 3: Android Studio con un celular virtual creado, las dependencias instaladas
(`npm run install:all`) y el panel compilado (`npm run build:panel`). El script **no** instala nada.

### Correrlo

En una PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-local.ps1
```

`-ExecutionPolicy Bypass` permite correr el script solo esta vez, sin cambiar la configuración de Windows.

### Qué hace, en orden

1. **Emulador:** si no hay uno prendido, prende el primer celular virtual que encuentra, en frío y minimizado (sus
   mensajes van a `%TEMP%\opensoma-emulador.log`).
2. **Puente:** si no está corriendo ya, abre una ventana **"Puente (acá aparecen los códigos)"** con el puente local en modo prueba.
3. **Conecta el emulador con la PC** (`adb reverse tcp:8787 tcp:8787`): reintenta hasta que Android esté listo, unos
   3 minutos como máximo. Si no puede, te muestra el comando para hacerlo a mano.
4. **opensoma:** abre una ventana **"opensoma"** que arranca opensoma con `OPENSOMA_PUENTE` apuntando al puente
   local.
5. **App:** abre una ventana **"App"** que arranca Expo con `EXPO_PUBLIC_PUENTE` y `--clear`. Cuando el emulador
   muestre la pantalla de inicio, **apretá `a` en esa ventana** para abrir la app. No se abre sola a propósito: si el
   emulador todavía no respondía, Expo se cerraba entero.

Cuando termina muestra **"Listo"** con los pasos que siguen. Desde ahí seguí con la
[sección 5](#5-entrar-con-la-cuenta-de-prueba): en opensoma abrí el proyecto y entrá con el email, y en la app, igual.
Los códigos aparecen en la ventana **"Puente"**.

### Si el script falla

| Mensaje | Qué hacer |
|---|---|
| "No encuentro el SDK de Android" | Instalá Android Studio y los componentes (2.2) |
| "No hay ningún celular virtual" | Crealo en Android Studio → Virtual Device Manager (2.2, punto 4) |
| Al apretar `a`: *"Activity class … HomeActivity does not exist"*, o en el emulador *"System UI isn't responding"* | El emulador quedó trabado (poca memoria, o arrancó con un estado guardado). Apagalo, prendelo en frío (4.1), esperá la pantalla de inicio y apretá `a` de nuevo. Si sigue: `adb uninstall host.exp.exponent` y `a` (Expo reinstala Expo Go) |
| "No pude conectar el emulador con la PC" | El emulador tarda o quedó trabado: cerralo, prendelo en frío (4.1) y corré el script de nuevo. Lo que ya esté corriendo (emulador, puente) no se vuelve a abrir |
| Una de las ventanas muestra un error | Es el mismo paso de la sección 4: buscá el error en la tabla de la sección 8 |

---

## 9.2 Apagar todo: el script `stop-local.ps1`

Apaga todo lo que levanta `run-local.ps1`, o lo que levantaste a mano siguiendo la sección 4:

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

### Qué hace, en orden

1. **App:** corta Expo / Metro (la ventana "App" o el `npx expo start` de tu terminal).
2. **opensoma:** cierra opensoma (el de la carpeta `desktop`) y su panel.
3. **Puente:** corta el puente local (Wrangler y el simulador `workerd`).
4. **Conexión emulador → PC:** quita el `adb reverse` del puerto 8787.
5. **Emulador:** lo apaga (primero se lo pide por `adb`; si no responde, corta el proceso).

Al final muestra **"Listo: todo apagado."** Cada parte dice ✓ si la apagó, o "no estaba corriendo".

Solo corta procesos de **esta carpeta de opensoma** (opensoma, `mobile\app`, `mobile\bridge`) y el emulador de
Android. No toca otros programas de Node, otros paneles ni el puente publicado en Cloudflare.

> Expo se reconoce por `expo start`: si tenés **otro** proyecto de Expo corriendo al mismo tiempo, también se corta.

### Opciones

| Opción | Qué hace |
|---|---|
| `-DejarEmulador` | Apaga todo menos el emulador, así la próxima vez arranca más rápido |
| `-BorrarDatos` | Además borra los datos de prueba del puente local: cuentas, PCs y celulares. Es "empezar de cero" (sección 7) |
| `-Simular` | Muestra qué apagaría, con cada proceso, **sin apagar nada**. Sirve para revisar antes |

Ejemplos:

```powershell
# Ver qué apagaría, sin apagar nada
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -Simular

# Apagar todo menos el emulador
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -DejarEmulador

# Apagar todo y empezar de cero la próxima vez
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -BorrarDatos
```

### Ciclo típico

```powershell
# Levantar
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-local.ps1
# … probar …
# Apagar (dejando el emulador para la próxima)
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1 -DejarEmulador
```
