# Levantar todo localmente usando tu celular (en vez del emulador)

Cómo probar opensoma con la app en un **celular Android de verdad**, conectado por el **Wi-Fi** a la PC, sin
Cloudflare y sin mandar emails. El celular abre la app con **Expo Go**, y la PC corre el puente local, opensoma
y el servidor de la app.

Es la opción recomendada cuando:

- la PC tiene **poca memoria** (por ejemplo 8 o 12 GB): el emulador usa 3 a 4 GB y con todo lo demás no alcanza;
- querés ver **cómo se siente de verdad** la app: tacto, cámara para el QR, velocidad;
- no tenés **Android Studio** instalado: con el celular no hace falta.

> La versión con el emulador está en `docs/es/celular/desarrollo-local.md`. La arquitectura completa (puente, cuentas,
> seguridad, Cloudflare y Resend), en `docs/es/celular/puente-opensoma.md`. Al final de este documento, en la
> [sección 10](#10-opción-rápida-el-script), está el **script** que levanta todo de una vez.

---

## Índice

1. [Qué vas a levantar](#1-qué-vas-a-levantar)
2. [Requisitos](#2-requisitos)
3. [Preparar la red (lo más importante)](#3-preparar-la-red-lo-más-importante)
4. [Levantar todo a mano, paso a paso](#4-levantar-todo-a-mano-paso-a-paso)
5. [Entrar con la cuenta de prueba](#5-entrar-con-la-cuenta-de-prueba)
6. [Qué probar](#6-qué-probar)
7. [Si cambia la dirección de la PC](#7-si-cambia-la-dirección-de-la-pc)
8. [Apagar todo y empezar de cero](#8-apagar-todo-y-empezar-de-cero)
9. [Problemas frecuentes](#9-problemas-frecuentes)
10. [Opción rápida: el script](#10-opción-rápida-el-script)
11. [Otra forma: con el puente publicado](#11-otra-forma-con-el-puente-publicado)

---

## 1. Qué vas a levantar

```
        Celular (Android)                                   Tu PC (Windows), en el mismo Wi-Fi
┌──────────────────────────┐                ┌────────────────────────────────────────────────────────┐
│ Expo Go                  │  Wi-Fi         │  ┌──────────────────────────┐                          │
│  └ app de opensoma ──────┼── :8081 ──────▶│  │ Metro (Expo)             │  le pasa el código       │
│      │                   │                │  │ puerto 8081              │  de la app al celular    │
│      │                   │                │  └──────────────────────────┘                          │
│      └───────────────────┼── :8787 ──────▶│  ┌──────────────────────────┐   WebSocket   ┌────────┐ │
│                          │                │  │ Puente local (modo prueba)│ ◀──────────── │ opensoma │ │
└──────────────────────────┘                │  │ puerto 8787, abierto a    │               │ +panel │ │
                                            │  │ la red (0.0.0.0)          │               │ +motor │ │
                                            │  └──────────────────────────┘               └────────┘ │
                                            └────────────────────────────────────────────────────────┘
```

| Parte | Qué es | Puerto | Diferencia con el emulador |
|---|---|---|---|
| **Expo Go** (celular) | La app de Expo que corre la app de opensoma sin instalarla | — | Se instala desde Google Play |
| **Metro** (PC) | El servidor de desarrollo de la app: le manda el código al celular | 8081 | El celular llega por la **red**, no por `adb` |
| **Puente local** (PC) | El puente de opensoma en modo prueba: no manda emails, los códigos aparecen en su ventana | 8787 | Se levanta con `--ip 0.0.0.0` para que acepte conexiones del Wi-Fi |
| **opensoma** (PC) | La app de escritorio, con el panel y el motor | elige uno | Igual |

**La clave:** el celular tiene que llegar a la PC por el Wi-Fi, a la **dirección de la PC en la red** (por
ejemplo `192.168.1.5`), en los puertos **8081** (la app) y **8787** (el puente). Por eso todo depende de que la red
esté bien preparada (sección 3).

No hace falta `adb reverse` ni Android Studio.

---

## 2. Requisitos

### 2.1 En el celular

| Qué | Cómo |
|---|---|
| Android 10 o más nuevo | Ajustes → Acerca del teléfono |
| **Expo Go**, la versión más nueva | Google Play → "Expo Go" → Instalar (o Actualizar). La app usa Expo SDK 57: si Expo Go es viejo, avisa que el proyecto es de otra versión |
| Conectado al **mismo Wi-Fi** que la PC | No sirven los datos móviles ni otra red Wi-Fi |

### 2.2 En la PC

| Qué | Dónde está explicado |
|---|---|
| Node.js 22.6 o más nuevo, y Git | `docs/es/guia/01-preparar-windows.md` |
| Las dependencias instaladas (`npm run install:all` en la raíz) | `docs/es/celular/desarrollo-local.md`, sección 3.1 |
| El panel compilado (`npm run build:panel` en la raíz, con opensoma cerrado) | `docs/es/celular/desarrollo-local.md`, sección 3.2 |
| Un proyecto para probar (por ejemplo `C:\Workspaces\prueba-documento`) | `docs/es/celular/desarrollo-local.md`, sección 3.3 |

**No** hace falta Android Studio.

---

## 3. Preparar la red (lo más importante)

Si algo falla con el celular, casi siempre es esto. Hacelo una vez y verificalo.

### 3.1 Saber la dirección de la PC en la red

En PowerShell:

```powershell
Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" } | Select-Object InterfaceAlias, @{n="IP";e={$_.IPv4Address.IPAddress}}, @{n="Red";e={$_.NetProfile.Name}}, @{n="Tipo";e={$_.NetProfile.NetworkCategory}}
```

Muestra algo así:

```
InterfaceAlias IP           Red                    Tipo
-------------- --           ---                    ----
Wi-Fi          192.168.1.5  Personal-WiFi-C5D-5Ghz Public
```

- **IP**: la dirección de la PC en el Wi-Fi. En este documento usamos `192.168.1.5`: **cambiala por la tuya en
  todos los comandos**.
- **Tipo**: tiene que ser **Private**. Si dice **Public**, seguí con 3.2.

> También aparece en la terminal de Expo cuando arranca: `Metro: exp://192.168.1.5:8081`.

### 3.2 Marcar la red como Privada

Windows trata distinto las redes **Públicas** (un bar, un aeropuerto) y las **Privadas** (tu casa, tu oficina). En
una red Pública el firewall no deja que otros equipos, como el celular, se conecten a la PC.

Si es la red de tu casa u oficina:

1. **Configuración** (Windows + I) → **Red e Internet** → **Wi-Fi**.
2. Tocá el nombre de tu red (la conectada).
3. En **Tipo de perfil de red**, elegí **Privada**.

Verificá repitiendo el comando de 3.1: **Tipo** tiene que decir **Private**.

> **En una red pública de verdad no lo cambies.** Usá el celular como **zona Wi-Fi portátil** (hotspot): conectá la PC
> a la red del celular y marcá esa red como Privada.

### 3.3 Permitir a Node en el firewall

La primera vez que el puente o Expo empiecen a escuchar en la red, Windows muestra **"Firewall de Windows Defender
bloqueó algunas características de esta aplicación"** para **Node.js**:

- tildá **Redes privadas**;
- destildá **Redes públicas**;
- tocá **Permitir acceso**.

Hace falta ser administrador de la PC para confirmarlo. Si el cartel no apareció o lo cerraste, se arregla desde:
**Seguridad de Windows → Firewall y protección de red → Permitir una aplicación a través del firewall → Cambiar
la configuración →** buscá **Node.js JavaScript Runtime** → tildá **Privada** → Aceptar.

### 3.4 Redes que no sirven

Algunas redes **aíslan a los equipos entre sí**, aunque estén en el mismo Wi-Fi: muchas redes de empresas, hoteles,
universidades o "redes de invitados" del router. Ahí el celular nunca va a llegar a la PC. Soluciones:

- usá el celular como **hotspot** y conectá la PC a esa red;
- o usá el **puente publicado** (sección 11), que no necesita que el celular llegue a la PC.

---

## 4. Levantar todo a mano, paso a paso

Vas a usar **tres terminales** en la PC. En VS Code: panel **Terminal** → **+**. Ponerles nombre ayuda: `Puente`,
`opensoma`, `App`. Recordá cambiar `192.168.1.5` por tu IP (3.1).

### 4.1 Terminal "Puente": el puente local, abierto a la red

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npx wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1
```

- `--ip 0.0.0.0`: escucha en **todas** las conexiones de la PC, incluido el Wi-Fi. Sin esto, solo atiende pedidos de
  la misma PC y el celular no llega.
- `--var MODO_PRUEBA:1`: no manda emails, **los códigos aparecen en esta terminal**.

**Verificación en la PC:** tiene que mostrar `Ready on http://0.0.0.0:8787` y una lista de direcciones, entre ellas
`http://192.168.1.5:8787`.

**Verificación en el celular (importante):** en el navegador del celular (Chrome) entrá a
`http://192.168.1.5:8787/salud`. Tiene que mostrar `{"ok":true,"servicio":"opensoma-puente"}`.

> Si el celular no carga esa página, **no sigas**: es la red o el firewall (sección 3). Nada de lo que sigue va a
> andar hasta que esto ande.

### 4.2 Terminal "opensoma": opensoma con el puente local

```powershell
cd D:\Workspaces\opensoma\desktop
$env:OPENSOMA_PUENTE="http://192.168.1.5:8787"; npm start
```

Se usa la dirección de **red**, y no `127.0.0.1`, por un motivo: el código QR que muestra opensoma lleva adentro la
dirección del puente, y así ese QR también sirve desde el celular.

Cuando abra:

1. Abrí el proyecto de prueba.
2. En el menú: **Mobile**.

**Verificación:** **"Tu cuenta de opensoma"** con el estado **Conectado** (verde).

### 4.3 Terminal "App": la app, para abrirla con Expo Go

```powershell
cd D:\Workspaces\opensoma\mobile\app
$env:EXPO_PUBLIC_PUENTE="http://192.168.1.5:8787"; npx expo start --clear
```

- `EXPO_PUBLIC_PUENTE`: la app usa el puente local, en la dirección de red.
- `--clear`: borra lo que Expo tenía guardado, así no ves una versión vieja.

**Verificación:** muestra un **QR** y la línea `Metro: exp://192.168.1.5:8081`.

### 4.4 Abrir la app en el celular

1. En el celular, abrí **Expo Go**.
2. Tocá **Scan QR code** y apuntá al QR de la terminal "App". La primera vez, Expo Go pide permiso para la cámara.
3. Expo Go baja la app (la primera vez tarda unos segundos) y la abre.

**Verificación:** aparece **"opensoma en tu celular"** con el recuadro **"Entrá con tu email"**.

> **Si no carga:** en la terminal "App" fijate si dice `Opening on …` o muestra un error. Lo más común es la red
> (sección 3). Otra opción: en Expo Go, **Enter URL manually** → `exp://192.168.1.5:8081`.

> Cada vez que guardás un cambio en `mobile/app/src`, la app se actualiza sola en el celular. Para recargarla a mano,
> sacudí el celular (abre el menú de Expo) → **Reload**, o apretá `r` en la terminal "App".

---

## 5. Entrar con la cuenta de prueba

La cuenta es de prueba: vive en el puente local de tu PC.

### 5.1 En opensoma

1. **Mobile** → un email, por ejemplo `prueba@opensoma.test` → **Enviarme el código**.
2. En la terminal **"Puente"** aparece:
   ```
   [modo prueba] código para prueba@opensoma.test: 482913
   ```
3. Escribilo en opensoma → **Entrar**. Tiene que decir *"Entraste como prueba@opensoma.test"*.

### 5.2 En el celular

1. **Entrá con tu email** → **el mismo email** → **Enviarme el código**.
2. En la terminal **"Puente"** aparece un **código nuevo**: escribilo en el celular → **Entrar**.
3. En **Elegí tu PC**, tocá tu PC (la que dice **Conectada**).

**Verificación:** el celular muestra el **Inicio** con el tablero de tus proyectos, y en opensoma → Mobile → **Celulares y PCs vinculados** aparece tu
celular, con su marca y modelo.

> El código vence a los **10 minutos**, sirve **una vez**, y se pueden pedir **5 por hora** por email. Pedir uno
> nuevo anula el anterior: usá siempre el **último**.

---

## 6. Qué probar

Todo lo de `docs/es/celular/desarrollo-local.md`, sección 6 (sesiones, aprobar, consultas, orden nueva, equipo,
arquitecto, varias PCs, desvincular). Con el celular de verdad, además:

| Qué | Cómo | Qué tiene que pasar |
|---|---|---|
| **Vincular con el código QR** (con la cámara) | Si ya estás vinculado: **PCs → Vincular otra PC**. Si no, **Escanear el código QR → Permitir la cámara**, y apuntá al QR de opensoma (**Vincular celular…** en el inicio, o **Mobile** dentro de un proyecto) | El celular escanea el QR de la pantalla de la PC y queda vinculado sin email |
| **Tirar para refrescar** | En Inicio, Sesiones o Consultas, deslizá hacia abajo | Se actualiza la lista |
| **Segundo plano** | Salí de la app y volvé | La app deja de pedir datos mientras no la mirás y retoma al volver |
| **Rotación y tamaños de letra** | Ajustes del celular → tamaño de fuente | La app sigue legible |

**Avisos push:** con Expo Go en Android no llegan; Expo los quitó de Expo Go. Para probarlos hace falta la app
instalada (APK) con las credenciales de FCM: `docs/es/guia/09-celular-app.md`, sección 9.4.

---

## 7. Si cambia la dirección de la PC

El router puede darle **otra IP** a la PC, por ejemplo al día siguiente o al reconectarte. Si pasa:

1. Averiguá la nueva (3.1).
2. Apagá todo (sección 8) y levantalo de nuevo con la IP nueva (sección 4, o el script de la sección 10, que la
   detecta solo).
3. En el celular, la PC vinculada queda con la dirección vieja: **Más → Desvincular** → **Salir** (en **Elegí tu PC**) y
   entrá de nuevo.

Para que no cambie, se puede reservar la IP de la PC en el router ("DHCP estático" o "reserva de dirección"). Cada
router lo hace distinto.

---

## 8. Apagar todo y empezar de cero

### Apagar

**A mano:** `Ctrl+C` en las terminales App, opensoma y Puente (en ese orden). En el celular podés cerrar Expo Go.

**Con el script** (sirve igual para esta forma y para la del emulador):

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

Si no estás usando el emulador, no importa: el script dice "no estaba corriendo" y sigue. Opciones:
`-BorrarDatos` (además borra las cuentas de prueba) y `-Simular` (muestra qué apagaría, sin apagar nada).

### Empezar de cero

- **Cuentas, PCs y celulares de prueba:** con el puente apagado,
  `Remove-Item -Recurse -Force D:\Workspaces\opensoma\mobile\bridge\.wrangler\state`, o el script con `-BorrarDatos`.
- **Lo que guardó la app en el celular:** **Más → Desvincular** y **Salir** (en **Elegí tu PC**). O en el celular: Ajustes →
  Apps → Expo Go → Almacenamiento → **Borrar datos**.
- **La configuración de celular de opensoma** (id de la PC, sesión): con opensoma cerrado, borrá
  `%APPDATA%\opensoma\movil.json`.

---

## 9. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| En el celular, `http://<IP>:8787/salud` **no carga** | 1) ¿Mismo Wi-Fi? 2) ¿La red es **Privada** (3.2)? 3) ¿Node permitido en el firewall para redes privadas (3.3)? 4) ¿El puente se levantó con `--ip 0.0.0.0`? 5) ¿La red aísla equipos (3.4)? Probá con el hotspot del celular |
| Expo Go: *"Could not connect to the server"* o se queda cargando | Lo mismo que arriba, pero con el puerto 8081. Si la red aísla equipos: `npx expo start --tunnel --clear` (la app viaja por internet). Igual el puente tiene que alcanzarse: si no, usá el puente publicado (sección 11) |
| Expo Go: *"Project is incompatible with this version of Expo Go"* | Actualizá Expo Go desde Google Play (la app usa el SDK 57) |
| La app muestra la **pantalla vieja** (solo QR) | `r` en la terminal App, o reiniciala con `--clear`. En el celular: sacudir → **Reload** |
| La app dice **"Sin conexión a internet"** al pedir el código | El celular no llega al puente: verificá `http://<IP>:8787/salud` desde el celular (4.1) |
| opensoma → Mobile no pasa a **Conectado** | ¿El puente está corriendo? ¿Usaste la misma IP en `OPENSOMA_PUENTE`? ¿Cambió la IP de la PC (sección 7)? |
| **"La PC no está conectada"** en el celular | Estás mirando una PC con opensoma cerrado: en el Inicio, tocá la ficha de una PC con el punto verde, o abrí opensoma en esa PC |
| Los códigos no aparecen en la terminal **"Puente"** | La app o opensoma están usando otro puente: revisá que `EXPO_PUBLIC_PUENTE` y `OPENSOMA_PUENTE` tengan la misma dirección, y reiniciá con `--clear` |
| **"Pediste muchos códigos"** | Límite de 5 por hora por email: usá otro email (`prueba2@opensoma.test`) |
| El script dice que la red es **PÚBLICA** | Marcala como Privada (3.2), o usá el hotspot del celular |
| El cartel del firewall no aparece y no conecta | Revisá la regla a mano (final de 3.3) |

---

## 10. Opción rápida: el script

`mobile\run-phone.ps1` hace todo lo de la sección 4 en la PC: detecta la IP, levanta el puente abierto a la red,
opensoma y la app. Lo único que hacés vos es escanear el QR con Expo Go.

### Requisitos

Los de la sección 2 y la **red preparada** (sección 3). El script **no** cambia la red ni el firewall: eso lo decidís
vos.

### Correrlo

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-phone.ps1
```

Si la PC tiene varias conexiones (por ejemplo Wi-Fi y cable) y detecta la que no es, indicá la IP:

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\run-phone.ps1 -Ip 192.168.1.5
```

### Qué hace, en orden

1. **Detecta la dirección de la PC** en la red, la conexión que sale a internet, y la muestra.
2. **Revisa el tipo de red:** si es **Pública**, avisa en amarillo cómo pasarla a Privada. No la cambia.
3. **Puente:** abre la ventana **"Puente (acá aparecen los códigos)"** con
   `wrangler dev --port 8787 --ip 0.0.0.0 --var MODO_PRUEBA:1`. Si ya hay un puente en el puerto 8787, avisa.
4. **opensoma:** abre la ventana **"opensoma"** con `OPENSOMA_PUENTE=http://<IP>:8787`.
5. **App:** abre la ventana **"App (escaneá el QR con Expo Go)"** con `EXPO_PUBLIC_PUENTE=http://<IP>:8787` y
   `--clear`.

Al final muestra los pasos que siguen:

1. abrir `http://<IP>:8787/salud` en el navegador del celular para verificar;
2. escanear el QR con Expo Go;
3. entrar en opensoma y en el celular con los códigos de la ventana "Puente" (sección 5).

### Apagar

```powershell
powershell -ExecutionPolicy Bypass -File D:\Workspaces\opensoma\mobile\stop-local.ps1
```

### Si el script falla

| Mensaje | Qué hacer |
|---|---|
| "No encuentro una conexión de red activa" | Conectate al Wi-Fi y corré el script de nuevo |
| "la red … está marcada como PÚBLICA" | Sección 3.2 (o el hotspot del celular) |
| "Ya hay un puente local en el puerto 8787" | Apagá todo con `stop-local.ps1` y corré este script de nuevo (el puente tiene que estar abierto a la red) |
| Detecta una IP que no es la del Wi-Fi | Usá `-Ip <tu IP>` (sección 3.1) |
| Una ventana muestra un error | Buscalo en la sección 9 |

---

## 11. Otra forma: con el puente publicado

Si ya está cargada la clave de Resend en el puente de opensoma (`docs/es/celular/puente-opensoma.md`, sección 6), no
hace falta el puente local: el celular y opensoma usan el puente publicado en Cloudflare y **el celular no necesita
llegar a la PC**. Sirve aunque estén en redes distintas, o con el celular en datos móviles.

1. **opensoma**, sin variables:
   ```powershell
   cd D:\Workspaces\opensoma\desktop
   npm start
   ```
2. **La app**, sin variables. Con `--tunnel` el celular baja la app aunque no esté en tu Wi-Fi:
   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   npx expo start --tunnel --clear
   ```
3. Escaneá el QR con Expo Go.
4. Entrá en opensoma y en el celular con tu email: **el código llega por email** de verdad. Mientras no haya dominio
   propio, Resend solo manda al email de la cuenta de Resend.

En esta forma las cuentas son las **reales** del puente publicado, no las de prueba.
