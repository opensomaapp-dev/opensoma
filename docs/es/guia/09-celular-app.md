# 9. Probar la app del celular (emulador y celular de verdad)

Dos formas de probar la app de opensoma **antes de instalarla como app definitiva**:

| Forma | Para qué | Avisos push |
|---|---|---|
| **Emulador de Android** en la PC | Probar sin el celular, desde VS Code | No |
| **Tu celular con Expo Go** | Probarla en tu mano, con la cámara para escanear el QR | No (Expo Go no los soporta) |

Para tener los avisos push hay que instalarla como app (APK, sección 9.4).

**Antes:** el puente publicado y opensoma en **Conectado** (documento 8).

---

## 9.1 Preparar la app (una sola vez)

En PowerShell o en la terminal de VS Code:

```powershell
cd D:\Workspaces\opensoma\mobile\app
npm install
```

## 9.2 Emulador de Android desde VS Code

### Qué instalar

| Qué | Para qué |
|---|---|
| **Android Studio** | Trae el SDK de Android y el emulador. Después casi no lo abrís: se usa desde VS Code |
| Extensión de VS Code **Android iOS Emulator** (de Diemas Michiels) | Opcional: arranca el emulador con un comando de VS Code |
| Extensión de VS Code **Expo Tools** | Opcional: autocompletado de `app.json` y depuración |

> **Memoria:** el emulador usa unos 3 a 4 GB de RAM. Con 16 GB anda bien; con 8 GB va justo. Cerrá lo que no
> uses.

### Paso 1: instalar Android Studio

1. Bajalo de **https://developer.android.com/studio** e instalalo con las opciones por defecto.
2. La primera vez que lo abrís, en el asistente elegí **Standard** y aceptá las licencias. Baja el SDK y el
   emulador (varios GB, tarda un rato).
3. Si al final avisa de la **aceleración por hardware**, aceptá lo que propone. Si pide activar la **Plataforma del
   hipervisor de Windows**: menú Inicio → "Activar o desactivar las características de Windows" → tildá
   **Plataforma del hipervisor de Windows** → Aceptar → reiniciá.

### Paso 2: revisar los componentes del SDK

En Android Studio: **More Actions → SDK Manager**, o Settings → Languages & Frameworks → Android SDK.

- Pestaña **SDK Platforms**: tildá **Android 16 (Android SDK Platform 36)**.
- Pestaña **SDK Tools**: que estén tildados **Android SDK Build-Tools**, **Android Emulator** y **Android SDK
  Platform-Tools**.
- Anotá la **Android SDK Location**. Normalmente es `C:\Users\<tu usuario>\AppData\Local\Android\Sdk`.
- Tocá **Apply**.

### Paso 3: variables de entorno

Así VS Code y Expo encuentran el SDK. En PowerShell (no hace falta que sea como administrador):

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $sdk, "User")
$path = [Environment]::GetEnvironmentVariable("Path", "User")
[Environment]::SetEnvironmentVariable("Path", "$path;$sdk\platform-tools;$sdk\emulator", "User")
```

Agrega las carpetas del SDK a tu PATH de usuario sin tocar el resto. No uses `setx PATH`: corta el PATH si es
largo.

**Cerrá VS Code y PowerShell y abrilos de nuevo.** Si no, no ven las variables nuevas.

**Verificación**, en una terminal nueva:

```powershell
adb --version
emulator -list-avds
```

`adb` tiene que mostrar su versión. La lista de emuladores puede estar vacía todavía.

### Paso 4: crear el celular virtual

En Android Studio: **More Actions → Virtual Device Manager → Create virtual device**.

1. Elegí un modelo, por ejemplo **Pixel 8** → Next.
2. Elegí una imagen del sistema con **Google Play** (ícono de Play), Android 16 o 15. Tocá la flechita para bajarla
   → Next → **Finish**.
3. Ya podés cerrar Android Studio.

### Paso 5: levantar el emulador desde VS Code

En la terminal de VS Code:

```powershell
emulator -list-avds
emulator -avd Pixel_8
```

Usá el nombre exacto que muestra la lista. Con la extensión **Android iOS Emulator**: `Ctrl+Shift+P` →
**Emulator** → elegís el celular virtual.

La primera vez tarda uno o dos minutos en arrancar.

### Paso 6: abrir la app en el emulador

Con el emulador ya prendido, en otra terminal de VS Code:

```powershell
cd D:\Workspaces\opensoma\mobile\app
npx expo start
```

Cuando aparezca el menú, apretá **`a`**. Expo instala **Expo Go** en el emulador y abre la app de opensoma.

**Vincular en el emulador:** la cámara del emulador no ve tu pantalla, así que en vez del código QR se entra con el
email. Con el puente local en modo prueba, el código aparece en la terminal del puente (ver
[desarrollo local](../celular/desarrollo-local.md), sección 5):

1. En opensoma → **Configuración → Mobile → Tu cuenta de opensoma**: tu email → el código de la terminal del puente → **Entrar**.
2. En la app: **Entrar con mi email** → el mismo email → el código nuevo → **Entrar** → elegí tu PC.

Mientras `npx expo start` sigue corriendo, cada cambio en el código se ve al instante en el emulador.

## 9.3 Tu celular con Expo Go

1. En el celular, instalá **Expo Go** desde Google Play.
2. Conectá **el celular y la PC a la misma red Wi-Fi**.
3. En la PC:

   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   npx expo start
   ```

4. Abrí **Expo Go** → **Scan QR code** → escaneá el QR que aparece en la terminal. Se abre la app de opensoma.
5. **Vincular:** en el inicio de opensoma, **Vincular celular…** (no hace falta abrir un proyecto), o dentro de un
   proyecto, **Configuración → Mobile**: el código QR aparece ahí, grande. En la app tocá **Permitir la cámara** y
   apuntá al QR de la pantalla de la PC.
6. Listo: vas a ver las corridas del proyecto abierto en opensoma.

> La primera vez Windows puede preguntar si **Node.js** puede usar la red: permitilo en **redes privadas**. Si no,
> el celular no llega a la PC.

**Si el celular no carga la app** (redes distintas, Wi-Fi de la empresa que aísla equipos, datos móviles):

```powershell
npx expo start --tunnel
```

Pasa por un túnel de internet. La primera vez puede pedir instalar `@expo/ngrok`: respondé que sí.

> Expo Go sirve mientras `npx expo start` está corriendo en la PC. Para tener la app siempre, instalala como APK
> (9.4).

## 9.4 Instalarla como app (APK, con avisos push)

Hace falta una cuenta gratis en **https://expo.dev/signup**. Desde `mobile\app`:

```powershell
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --profile preview --platform android
```

- `login` abre el navegador para entrar a tu cuenta de Expo.
- `init` crea el proyecto en tu cuenta y anota su id en `app.json`. La app lo usa para los avisos.
- `build` arma el APK en los servidores de Expo (gratis, 10 a 20 minutos). Al terminar te da un link y un QR para
  bajarlo.

En el celular: abrí el link, bajá el APK e instalalo. Android pide permitir **instalar apps de esta fuente**:
aceptá. Después abrí **opensoma** y vinculalo como en 9.3.

**Avisos push:** para Android, Expo necesita las credenciales de Firebase (FCM) de tu proyecto. Se cargan una vez:
https://docs.expo.dev/push-notifications/fcm-credentials/. Sin eso la app anda igual, pero sin avisos. En la app:
**Más → Activar los avisos** te dice si quedaron activos o qué falta.

**Qué se sube:** el `.easignore` de la raíz del repositorio hace que EAS suba solo la app (~1 MB) con el
`google-services.json` de Firebase. Para ver qué subiría, sin gastar uno de los builds gratis del mes:

```powershell
npx eas-cli build:inspect -p android -e preview --stage archive --output C:\temp\eas-archivo
```

**Plan gratis de Expo:** trae una cantidad de builds de Android por mes. Si se terminan, `build` ofrece pasarte a un
plan pago: respondé **N** y esperá a que se renueve (el mensaje dice la fecha), o seguí probando con Expo Go (9.3).

## Qué tiene la app

| Pantalla | Qué ves |
|----------|---------|
| **Inicio** | El mismo tablero que el inicio de opensoma: consumo de todos tus proyectos, tarjetas por herramienta, gráficos y las **sesiones que están trabajando ahora**, con su avance. También está la tarjeta **Meet**, para hablar con las otras oficinas del proyecto |
| **Nueva** | Dar una orden al equipo de un proyecto, como en opensoma: la orden, una **especificación** opcional (un link de Notion u otra página, o archivos del proyecto como `REQUEST.md`, uno por línea; con especificación, la orden es opcional), el **equipo** si el proyecto tiene más de uno y de qué sesión **parte** (por defecto, donde está el proyecto ahora). Archivos de otras carpetas de la PC se eligen desde opensoma |
| **Consultas** | Preguntas de los agentes que esperan tu respuesta |
| **Chat** | Hablar con una herramienta o un rol |
| **Más** | Sesiones del proyecto, **Armar equipo con IA**, chatear con un agente, consumo de IA, herramientas, **Meet**, **Pisos**, integraciones, avisos y vinculación |
| Proyecto nuevo | Crear un proyecto escribiendo solo su nombre: queda como una carpeta dentro de la que elegiste en la PC (**Configuración → Mobile → Proyectos nuevos desde el celular**) |
| Una sesión | Equipo, tareas y actividad en vivo; **aprobar**, pedir cambios y **retomar**. La actividad cuenta lo mismo que la del panel, en corto: pasos, devoluciones, consultas, verificaciones, integraciones de ramas, el pull request y su revisión, y cada vez que un rol sigue con otra herramienta (respaldo, sin uso, colgada, sin sesión) y con cuál. Después de tocar uno, los botones se ocultan hasta que la sesión cambia de estado (así no se aprieta dos veces) |
| Consumo | Todo lo que muestra **Observabilidad** en la PC, del proyecto o de una sesión (desde la sesión: "Consumo de IA de esta sesión"), en cuatro pestañas: **Resumen** (tokens, créditos, llamadas, tiempo, caché y cobertura, con cuánto cambiaron frente al período anterior; por día; de qué están hechos los tokens), **Desglose** (por herramienta, equipo, rol, modelo y sesión), **Rendim.** (tareas terminadas, lo que cuesta una, retrabajo, consumo por etapa, si funcionan los ahorros, lecturas de archivos y salidas gigantes) y **Llamadas** (cada una; tocala para ver su detalle) |
| Herramientas | Las que soporta opensoma y las que tenés instaladas en la PC, con sus logos |
| **Meet** | Llamar al **Vos** de cada una de tus PCs cuando no estás frente a ella: le preguntás cómo viene el trabajo y le contestás lo que necesite. Arriba, **Te necesitan**: las consultas de tus agentes que esperan respuesta (tocá para ir a **Consultas**) y lo que otra oficina te pidió y todavía no respondiste (tocá para ir a **Pisos**). Abajo, **Tus PCs**, cada una con su color y si está conectada. Tocá una y la llamás: dice «Llamando…» y, como no estás en la PC, atiende su Vos en unos segundos y te saluda. Ahí escribís abajo y tocás **Enviar**, usás el micrófono para **dictar** (hablás y queda escrito) o una pregunta de un toque («¿Cómo vienen?», «¿En qué está cada tarea?», «¿Hay algo frenado?»). El Vos contesta con lo que sabe esa oficina: cómo viene el trabajo lo responde al instante, por el tablero; para otras preguntas mira el proyecto y puede tardar un poco; si no lo sabe, te lo dice. Si hay alguien frente a la PC, puede escribirte ella. Para terminar tocá **Cortar** (o salí de la pantalla); **Llamar de nuevo** vuelve a llamar. La PC tiene que tener opensoma abierto con el proyecto. Los mensajes de voz por ahora se graban y se escuchan solo en la PC. Se abre desde el **Inicio** (la tarjeta **Meet**), desde **Más → Meet** o desde **Pisos**. El juego de la Oficina (y el edificio) está solo en la PC |
| **Pisos** | El proyecto como un edificio: un piso por cada PC que tenés vinculada y que tiene el mismo proyecto (el mismo repositorio), con su equipo (encendido el que trabaja), su sesión, las tareas del proyecto que tomó y, si tiene alguna herramienta sin cupo, cuál y hasta cuándo. Con dos o más PCs, cada oficina tiene su color (un punto en su piso), el mismo que en las PCs; el botón **Meet: hablar con las oficinas** abre **Meet**, y lo que las oficinas se pidieron está también en **Pedidos entre oficinas** (con **Mensaje** les escribís). El piso que late te está esperando. La planta baja es el tablero del proyecto, el que comparten todas las PCs: cuántas tareas hay, lo que está en curso y lo que se puede empezar. Arriba de eso, **Marcha del proyecto** dice en qué sprint está el proyecto (con su objetivo), cuántos ítems van, cuándo termina a este ritmo, si llega a la fecha objetivo (se pone desde la PC) y qué ítems conviene mirar (sin cupo, esperando a una persona, trabados). Cada piso lleva adelante el **equipo por defecto** que ese proyecto tiene en esa PC («Equipo backend») y, más chico, el nombre de la PC: así sabés a cuál pasarte para pedirle un trabajo de ese oficio (lo mismo en la lista de PCs al vincular). Tocá un piso para pasar a esa PC. El tablero se mira desde el celular; las tareas se toman y se lanzan desde la PC. Se abre desde **Más → Pisos** |

Si en opensoma no hay un proyecto abierto, la app usa el más reciente.

## Varias PCs en el mismo celular

El celular puede tener **varias PCs vinculadas a la vez** (por ejemplo, tres máquinas de prueba). Cada una tiene su
propio vínculo y **todas te mandan avisos**. El título del aviso dice de qué PC es y, al tocarlo, la app pasa a esa
PC y abre la sesión.

- **Sumar otra PC:** en el Inicio, arriba, están tus PCs, una ficha por cada una; al lado, **Vincular otra PC** (o
  **Más → Vincular otra PC**). Escaneá el QR de **Vincular celular…** (inicio de opensoma) de la otra máquina, o elegila con tu cuenta. Las que ya
  tenías siguen vinculadas. **Cancelar** vuelve sin cambiar nada.
- **Pasar de una PC a otra:** en el Inicio (o en Sesiones), tocá la ficha de la PC: se cambia con un toque. Cada
  ficha se ve como en **Pisos** de la PC: su equipo (lo que hace, ej. «Equipo Backend Java»: el equipo por defecto del proyecto que tiene abierto, el mismo dato que usa Pisos), abajo el nombre de la PC (así
  dos PCs con el mismo equipo se distinguen) y el proyecto que tiene abierto; con un punto verde o rojo, si está
  conectada, y si el proyecto está en varias PCs, el punto de color de cada oficina, el mismo de Pisos. (**Más → Cambiar de PC**
  abre la lista completa, que además dice **Conectada** u **opensoma cerrado**.) La app recuerda qué proyecto mirabas en cada PC.
- **Desvincular una sola:** en la lista de PCs (**Vincular otra PC** o **Más → Cambiar de PC**), la **✕** de la PC. En **Más → Desvincular** se desvincula la que
  estás mirando. Las demás siguen vinculadas.

## 9.5 Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| `adb` o `emulator` "no se reconoce como comando" | No cerraste y abriste VS Code después del paso 3. Si sigue, revisá que la carpeta del SDK sea la de 9.2 paso 2. |
| El emulador no arranca o va muy lento | Activá la **Plataforma del hipervisor de Windows** (9.2 paso 1) y reiniciá. Cerrá programas que usen mucha memoria. |
| Al apretar `a` dice que no hay ningún dispositivo | El emulador todavía está arrancando: esperá a ver la pantalla de inicio de Android y apretá `a` de nuevo. |
| Expo Go dice que el proyecto es de otra versión (SDK) | Actualizá Expo Go desde Google Play. La app usa el SDK 57. |
| El celular no abre la app desde el QR | Misma Wi-Fi, permitir Node.js en el firewall, o `npx expo start --tunnel`. |
| "Ese código no es de opensoma" | Escaneaste otro QR (por ejemplo el de la terminal de Expo). Escaneá el de opensoma → Configuración → Mobile. |
| Vinculé otra PC y la primera dejó de avisar | Con versiones viejas de la app, vincular otra PC reemplazaba a la anterior. Instalá el APK nuevo y vinculá de nuevo la primera (**PCs → Vincular otra PC**). |
| opensoma → Configuración → Mobile dice **Sin conexión · Se cortó la conexión con el puente** y el celular no carga | El puente se quedó sin el cupo diario del plan gratis de Cloudflare. Vuelve solo a las 21:00 (hora de Argentina). Para que no se repita, publicá el puente nuevo: ver [puente-opensoma.md](../celular/puente-opensoma.md), Problemas frecuentes. |
| "No hay un código de vinculación vigente" | El código vence a los 10 minutos y sirve una sola vez: generá otro en opensoma. |
| "La PC no está conectada" | opensoma está cerrado o sin internet. Abrilo: se reconecta solo. |
| "opensoma no tiene proyectos" | No hay ningún proyecto en opensoma: abrí uno en la PC. |
| La app solo conecta en la Wi-Fi de tu casa | Estás probando con Expo Go en modo LAN: usá `npx expo start --tunnel`, o instalá el APK (9.4), que va siempre por el puente. |
