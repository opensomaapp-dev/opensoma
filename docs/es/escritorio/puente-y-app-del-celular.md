# Levantar el puente y compilar la app del celular

Lo que hay que hacer, además del instalador, para que una versión de opensoma quede andando **en varias PCs y en el
celular**: publicar el **puente** (el túnel por el que el celular y las otras PCs llegan a cada opensoma) y armar el
**APK** de la app.

Es la receta corta. El detalle de cada parte está en [Compilar y levantar](../desarrollo/compilar-y-levantar.md),
[Puente de opensoma](../celular/puente-opensoma.md) y [Notificaciones](../celular/notificaciones.md). Los instaladores:
[Windows](instalador-windows.md) y [Linux](instalador-linux.md).

Todo se hace en PowerShell, en **una sola PC** (la que tiene el repositorio). Las rutas son las de
`D:\Workspaces\opensoma`: cambialas si lo tenés en otra carpeta.

## Índice

1. [Qué se arma y en qué orden](#1-qué-se-arma-y-en-qué-orden)
2. [Qué necesitás](#2-qué-necesitás)
3. [Publicar el puente](#3-publicar-el-puente)
4. [El puente en tu PC, para probar sin publicar](#4-el-puente-en-tu-pc-para-probar-sin-publicar)
5. [El túnel de Expo (no es el puente)](#5-el-túnel-de-expo-no-es-el-puente)
6. [Compilar la app del celular (APK)](#6-compilar-la-app-del-celular-apk)
7. [Comprobar que todo se ve](#7-comprobar-que-todo-se-ve)
8. [Problemas frecuentes](#8-problemas-frecuentes)

---

## 1. Qué se arma y en qué orden

| Orden | Qué | Dónde queda | Cuándo hay que repetirlo |
|-------|-----|-------------|--------------------------|
| 1 | **El puente** | Publicado en Cloudflare, uno solo para todas las PCs y celulares | Cuando cambia el código de `mobile\bridge` |
| 2 | **El instalador de opensoma** | Un `.exe` (o `.deb` / `.AppImage`) que se instala en cada PC | Cuando cambia el motor, el panel o `desktop` |
| 3 | **El APK de la app** | Un link de Expo para instalarla en cada celular | Cuando cambia `mobile\app` o la Oficina |

**Primero el puente.** opensoma y la app nuevas le piden cosas que un puente viejo no conoce (por ejemplo el cifrado
de punta a punta, la organización o los avisos de que cambió el tablero): con el puente sin actualizar, esas partes
fallan aunque las apps estén bien.

**Todas las PCs con la misma versión de opensoma.** En Pisos, cada piso muestra su versión y avisa si alguna es
distinta.

La dirección del puente va escrita **adentro** de las dos apps:

| App | Dónde está la dirección |
|-----|-------------------------|
| opensoma (instalador) | `desktop\package.json` → `opensomaPuente` |
| La app del celular (APK) | `mobile\app\app.json` → `expo.extra.puente` |

Si publicás el puente en la cuenta de Cloudflare de opensoma, la dirección no cambia y no hay que tocar nada. Si lo
publicás en **otra cuenta**, cambiá las dos antes de armar el instalador y el APK (o dejalas y, en cada PC, cargá la
tuya en **Mobile → Otras formas → Usar mi propio puente**; el celular la toma del código QR).

---

## 2. Qué necesitás

| Qué | Para qué |
|-----|----------|
| Node.js 22.6 o más nuevo, git y las dependencias (`npm run install:all` en la raíz) | Todo |
| La **cuenta de Cloudflare** donde vive el puente | Publicarlo (sección 3) |
| La **cuenta de Expo** dueña del proyecto (`owner` en `mobile\app\app.json`) | Armar el APK (sección 6) |
| El archivo `mobile\app\google-services.json` (la configuración de Firebase) | Armar el APK. **No está en git**: copialo de la PC donde se armó la vez anterior, o bajalo de nuevo de Firebase ([Notificaciones](../celular/notificaciones.md), sección 4) |

Las claves (la de Resend, la de Firebase para los avisos) **no van en archivos, en git ni en el chat**: se cargan
con los comandos que las piden en la terminal.

---

## 3. Publicar el puente

### 3.1 Entrar a Cloudflare (una vez por PC)

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler login
```

Abre el navegador: entrá con la cuenta del puente y tocá **Allow**. Para ver con qué cuenta quedó:

```powershell
npx wrangler whoami
```

### 3.2 Probarlo antes (opcional, recomendado)

```powershell
npm test
```

Levanta un puente en tu PC con el simulador de Cloudflare y prueba vincular, pedidos, avisos, cuentas y organización.
No toca el publicado.

### 3.3 Publicar

```powershell
npm run deploy
```

Al final muestra la dirección: `https://opensoma-puente.<subdominio>.workers.dev`. Publicar de nuevo **no borra**
las cuentas ni los vínculos: las PCs y los celulares ya vinculados siguen andando, y cada opensoma abierto se
reconecta solo en unos segundos.

### 3.4 Comprobarlo

Abrí en el navegador la dirección con `/salud` al final. Tiene que mostrar:

```
{"ok":true,"servicio":"opensoma-puente"}
```

### 3.5 La clave de los emails (una sola vez)

Entrar con email y código necesita la clave de Resend cargada en el puente. Si ya se cargó alguna vez, sigue ahí:
publicar no la borra. Para ver si está (muestra solo los nombres):

```powershell
npx wrangler secret list
```

Si falta, este comando la **pide en la terminal** (no la escribas en la línea de comandos):

```powershell
npx wrangler secret put RESEND_API_KEY
```

> El comando va tal cual, con el **nombre** `RESEND_API_KEY`. La clave (`re_…`) se pega después, cuando pregunta
> *Enter a secret value*. Si ponés la clave en el comando, queda cargada como nombre de un secreto: el puente sigue
> sin clave y esa clave queda a la vista (cambiala en Resend).

A la clave de Resend le alcanza el permiso **Sending access**.

También se puede cargar en dash.cloudflare.com → Workers & Pages → `opensoma-puente` → Settings → Variables and
Secrets → Add: tipo **Secret**, nombre `RESEND_API_KEY`, valor la clave. Tiene que ser **Secret** y no texto: las
variables de texto cargadas a mano en la página se pierden la próxima vez que se publica el puente con
`npm run deploy`; los secretos no.

Sin dominio propio verificado en Resend, los códigos solo llegan al email de la cuenta de Resend
([Puente de opensoma](../celular/puente-opensoma.md), sección 6). Para probar con varias personas mientras tanto,
vinculá los celulares con el **código QR**, que no usa emails.

### 3.6 Si algo salió mal

| Para… | Comando (en `mobile\bridge`) |
|-------|------------------------------|
| Ver en vivo los pedidos y errores | `npx wrangler tail` |
| Ver las versiones publicadas | `npx wrangler deployments list` |
| Volver a la versión anterior | `npx wrangler rollback` |

---

## 4. El puente en tu PC, para probar sin publicar

Sirve para probar cambios del puente antes de publicarlos. No manda emails: los códigos aparecen en esa terminal.

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1
```

Está listo cuando dice `Ready on http://0.0.0.0:8787`. Después, opensoma y la app apuntando a ese puente, con la IP
de tu PC en el Wi-Fi:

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

El celular tiene que estar en el mismo Wi-Fi, con la red marcada como privada. El script `mobile\run-phone.ps1` hace
todo esto solo. El paso a paso, con la red y el firewall:
[Desarrollo con el celular](../celular/desarrollo-con-celular.md).

Este puente es **de esa PC**: las otras PCs solo lo usan si están en la misma red y abren opensoma con la misma
`OPENSOMA_PUENTE`. Para la prueba en varias PCs, el publicado.

---

## 5. El túnel de Expo (no es el puente)

`--tunnel` es otra cosa: hace que el celular baje **el código de la app** desde tu PC por internet, cuando no está en
tu Wi-Fi o la red aísla los equipos. Solo sirve para probar la app en **Expo Go**, sin armar el APK.

```powershell
cd D:\Workspaces\opensoma\mobile\app
```

```powershell
npx expo start --tunnel --clear
```

La primera vez pide instalar `@expo/ngrok`: decí que sí. Escaneá el QR con Expo Go. Funciona mientras esa terminal
está abierta. Sin `EXPO_PUBLIC_PUENTE`, la app usa el puente publicado.

En Expo Go no llegan los avisos push: para eso, el APK.

---

## 6. Compilar la app del celular (APK)

Se arma en los servidores de Expo (EAS), en 10 a 20 minutos. No hace falta Android Studio.

### 6.1 Antes de armar

1. **Copiar la Oficina** (el juego es el mismo de opensoma y se copia a la app):

   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   ```

   ```powershell
   node scripts/copy-office.mjs
   ```

2. **Comprobar que está `google-services.json`** en `mobile\app` (sección 2). Sin ese archivo el armado falla.

3. **Comprobar los tipos:**

   ```powershell
   npx tsc --noEmit
   ```

4. **Subir la versión**, si es una versión nueva: `expo.version` en `mobile\app\app.json`.

EAS sube lo que hay **en la carpeta** (no lo que está en git), pero necesita que el repositorio sea de git, y solo
deja pasar `mobile\app` (`.easignore` de la raíz). No hace falta commitear ni hacer push para armar.

### 6.2 Entrar a Expo (una vez por PC)

```powershell
npx eas-cli@latest login
```

```powershell
npx eas-cli@latest whoami
```

Tiene que ser la cuenta dueña del proyecto, o una con acceso.

### 6.3 Armar

Desde `mobile\app`:

```powershell
npx eas-cli@latest build --profile preview --platform android
```

- **Generate a new Android Keystore?** → **Y** la primera vez. EAS guarda la firma: las versiones siguientes se
  instalan encima de la anterior.
- **Install and run the Android build on an emulator?** → **n**.
- Al final da un **QR** y un **link**. Los armados anteriores: `npx eas-cli@latest build:list`.

El plan gratis de Expo tiene una cantidad limitada de armados por mes, y a veces hay cola.

### 6.4 Instalar en cada celular

1. Abrí el link en el celular (o escaneá el QR) → **Install** → abrí el `.apk`.
2. Android pide permitir **instalar apps de esta fuente**: activalo.
3. Play Protect avisa que la bloqueó: **Instalar de todas formas**.

Instalarla encima de una versión anterior conserva las PCs vinculadas.

Los avisos push necesitan, además, la clave de Firebase cargada en Expo (una sola vez):
[Notificaciones](../celular/notificaciones.md), sección 6.

---

## 7. Comprobar que todo se ve

1. En cada PC, instalá opensoma y abrí un proyecto → **Mobile**: el estado tiene que decir **Conectado**.
2. En el celular, abrí la app → **Escanear el código QR** y apuntá al QR de esa pantalla. Repetilo con cada PC
   (**PCs → Vincular otra PC**).
3. Para que las PCs se vean entre sí (Pisos), entrá en todas con el **mismo email**, o sumalas a la organización:
   [Vincular PCs](../guia/16-vincular-pcs.md).
4. En **Pisos**, cada PC tiene que figurar en línea, con la misma versión.

---

## 8. Problemas frecuentes

| Qué pasa | Qué hacer |
|----------|-----------|
| `npm run deploy` dice que no estás autenticado, o publica en otra cuenta | `npx wrangler whoami`; si no es la cuenta del puente, `npx wrangler logout` y `npx wrangler login` |
| `/salud` no responde después de publicar | Mirá `npx wrangler tail` y, si hace falta, `npx wrangler rollback` |
| opensoma → Mobile no pasa a **Conectado** | ¿Responde `/salud`? ¿La PC tiene cargado un puente propio viejo (**Mobile → Otras formas**)? Borralo y **Guardar** |
| El código por email no llega | Falta `RESEND_API_KEY`, o el email no es el de la cuenta de Resend (3.5). Usá el código QR |
| **El puente no tiene configurado el envío de emails (falta RESEND_API_KEY)** | El secreto no está o quedó con otro nombre: `npx wrangler secret list` tiene que mostrar uno llamado exactamente `RESEND_API_KEY` (3.5) |
| Después de publicar una versión nueva del puente, una PC o un celular dejan de andar | Cerrá y abrí opensoma en cada PC; si un celular vinculado antes deja de andar, vinculalo de nuevo con el QR |
| Pisos no muestra las otras PCs, o una función nueva da error | El puente quedó sin actualizar (sección 3), o esa PC tiene una versión anterior de opensoma |
| El celular dice que no puede pedir sin cifrar, o que la clave cambió | Desvinculá esa PC en la app y vinculala de nuevo con el QR |
| El armado del APK falla con algo de `google-services.json` | El archivo no está en `mobile\app` (sección 2) |
| El armado falla con `Entity not authorized` o pide crear otro proyecto | Entraste a Expo con otra cuenta: `npx eas-cli@latest whoami` |
| La Oficina del celular se ve vieja | Faltó `node scripts/copy-office.mjs` antes de armar (6.1) |
| El APK no se instala encima del anterior | Se armó con otra firma (otra cuenta de Expo): desinstalá la anterior y vinculá de nuevo |
