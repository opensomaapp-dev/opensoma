# opensoma en el celular: puente, cuentas y app

Documento de referencia de todo lo que hace falta para usar opensoma desde el celular:

- qué es cada pieza y cómo está armada la arquitectura;
- qué se configuró en **Cloudflare** (dash.cloudflare.com) y en **Resend** (resend.com), y por qué;
- todos los comandos;
- cómo está organizado el código y qué hace cada archivo;
- cómo probarlo, operarlo y resolver problemas.

> Avisos push (Expo + Firebase, armar el APK y probar): **`docs/es/celular/notificaciones.md`**.
>
> Para usuarios finales hay guías paso a paso más cortas: `guia/08-celular-puente.md` (puente propio) y
> `guia/09-celular-app.md` (emulador, Expo Go y APK).

---

## Índice

1. [Qué es y para qué sirve](#1-qué-es-y-para-qué-sirve)
2. [La arquitectura](#2-la-arquitectura)
3. [Cómo funciona cada flujo](#3-cómo-funciona-cada-flujo)
4. [Seguridad](#4-seguridad)
5. [Cloudflare: conceptos y lo que se hizo](#5-cloudflare-conceptos-y-lo-que-se-hizo)
6. [Resend: conceptos y lo que se hizo](#6-resend-conceptos-y-lo-que-se-hizo)
7. [Todos los comandos](#7-todos-los-comandos)
8. [Rutas del puente (API)](#8-rutas-del-puente-api)
9. [Mensajes entre opensoma y el puente (WebSocket)](#9-mensajes-entre-opensoma-y-el-puente-websocket)
10. [Estructura de archivos](#10-estructura-de-archivos)
11. [Dónde vive cada configuración](#11-dónde-vive-cada-configuración)
12. [Probar todo en la PC (sin Cloudflare ni emails)](#12-probar-todo-en-la-pc-sin-cloudflare-ni-emails)
13. [Operación: ver logs, actualizar, volver atrás](#13-operación-ver-logs-actualizar-volver-atrás)
14. [Problemas frecuentes](#14-problemas-frecuentes)
15. [Pendientes](#15-pendientes)

---

## 1. Qué es y para qué sirve

Con la **app de opensoma** en el celular (Android ahora, iOS más adelante) la persona puede:

- ver las corridas de su equipo en vivo: estado, tareas, actividad e informe de la entrega;
- **aprobar** o **pedir cambios** cuando el equipo espera su aprobación;
- **responder las consultas** que le hacen los agentes (`PARA: persona`);
- dar una **orden nueva** al equipo;
- **armar el equipo con IA**: ver propuestas, pedir cambios, instalarlas;
- recibir **avisos push** cuando algo necesita su atención o una corrida termina.

Lo que **no** está en el celular: el Revisor (el editor de archivos tipo IDE), las terminales, las claves y abrir
cosas en la PC. Eso queda solo en opensoma.

El problema a resolver: el equipo trabaja en la **PC** de la persona, dentro de opensoma, y la PC
normalmente está detrás de un router, sin una dirección pública. El celular no puede llegar directo. La solución es
un **puente** en internet al que se conectan los dos.

---

## 2. La arquitectura

```
┌──────────────────────┐        HTTPS         ┌───────────────────────────────────────┐   WebSocket (saliente)  ┌──────────────────────┐
│  App del celular     │ ───────────────────▶ │  Puente (Cloudflare Worker)            │ ◀────────────────────── │  opensoma     │
│  (Expo / React       │   pedidos, login     │                                       │   la PC se conecta      │  (Electron, en la PC)│
│   Native)            │                      │  ┌─────────────┐   ┌───────────────┐  │   hacia afuera          │                      │
│                      │ ◀─ avisos push ───┐  │  │ Cuenta (DO) │──▶│  PcHub (DO)   │  │                         │  ┌────────────────┐  │
└──────────────────────┘                   │  │  │ uno por     │   │  uno por PC   │  │                         │  │ Conector       │  │
                                           │  │  │ email       │   │               │  │                         │  │ (mobile.cjs)   │  │
                                           │  │  └─────────────┘   └───────────────┘  │                         │  └───────┬────────┘  │
                                           │  └──────────┬────────────────┬───────────┘                         │          │ HTTP local │
                                           │             │ email          │ push                                │  ┌───────▼────────┐  │
                                           │             ▼                ▼                                     │  │ Panel (Next)   │  │
                                           │      ┌────────────┐   ┌──────────────┐                             │  │ /api/...       │  │
                                           └──────│ Expo Push  │◀──│  (avisos)    │                             │  └───────┬────────┘  │
                                                  │ (+ FCM)    │   └──────────────┘                             │          │           │
                                                  └────────────┘   ┌──────────────┐                             │  ┌───────▼────────┐  │
                                                                   │   Resend     │ ◀── código de 6 dígitos      │  │ Motor          │  │
                                                                   │  (emails)    │                             │  │ corridas       │  │
                                                                   └──────────────┘                             │  └────────────────┘  │
                                                                                                                └──────────────────────┘
```

### Las piezas

| Pieza | Qué es | Dónde corre | Código |
|---|---|---|---|
| **App del celular** | App Android hecha con Expo (React Native). Pantallas: inicio con el tablero de proyectos, sesiones, consultas, nueva orden, chat, arquitecto, cuenta y varias PCs | En el celular | `mobile/app/` |
| **Puente** | Un *Worker* de Cloudflare: un programa chico que corre en los servidores de Cloudflare, siempre disponible en internet | Cloudflare, en la cuenta del producto | `mobile/bridge/` |
| **PcHub** | Un *Durable Object* por PC: guarda los datos de esa PC (celulares vinculados, a qué cuenta pertenece) y mantiene la conexión abierta con opensoma | Dentro del puente | `mobile/bridge/src/index.js` |
| **Cuenta** | Un *Durable Object* por email: el código de entrada vigente, las sesiones y las PCs de la cuenta | Dentro del puente | `mobile/bridge/src/account.js` |
| **Conector de opensoma** | La parte de opensoma que se conecta al puente, contesta los pedidos del celular (con una lista cerrada de lo permitido) y manda los avisos | En la PC, dentro de opensoma | `desktop/lib/mobile.cjs` |
| **Panel** | La interfaz de opensoma (Next.js). Tiene la pantalla **Mobile** y las rutas `/api/...` que usa el celular | En la PC | `panel/` |
| **Motor** | El que hace las corridas. Las **consultas a la persona** viven acá | En la PC | `engine/src/run/` |
| **Resend** | Servicio que manda los emails con el código de entrada | Internet (resend.com) | Se llama desde `account.js` |
| **Expo Push** | Servicio de Expo que hace llegar las notificaciones al celular. En Android usa FCM de Google por debajo | Internet (exp.host) | Se llama desde `index.js` |

### Por qué así

- **La PC no abre puertos.** opensoma se conecta *hacia afuera* al puente, como un navegador que abre una página.
  No hace falta tocar el router ni el firewall.
- **El puente no guarda el trabajo.** No guarda archivos, corridas ni conversaciones: solo pasa pedidos y avisos.
  Guarda lo mínimo para autenticar (sección 4).
- **opensoma decide qué se puede hacer desde el celular.** El puente transporta pero no decide. Aunque alguien
  tuviera un token, solo podría hacer lo que la lista cerrada de opensoma permite.
- **Durable Objects:** cada PC y cada cuenta tienen su propio "objeto" con su propia memoria y base de datos chica.
  Es lo que permite mantener abierta la conexión con una PC y que todos los pedidos de esa PC pasen por el mismo
  lugar.

---

## 3. Cómo funciona cada flujo

### 3.1 opensoma se conecta al puente

1. La primera vez, opensoma crea un **id de PC** (24 caracteres) y un **secreto** (64 caracteres). Los guarda en
   `movil.json`, en la carpeta de datos de opensoma. El secreto queda cifrado con el sistema (DPAPI en Windows).
2. opensoma abre un WebSocket a `wss://<puente>/pc/conectar?pc=<id>` con `Authorization: Bearer <secreto>`.
3. El PcHub de ese id compara el hash del secreto con el que tiene guardado. La primera vez lo registra.
4. opensoma manda `hola` (nombre de la PC y proyecto abierto). El puente contesta `bienvenida` con los celulares
   vinculados y la cuenta, si tiene.
5. Cada 30 segundos opensoma manda `ping`. Si se corta la conexión, reintenta cada vez más espaciado (2, 4, 8… hasta
   60 segundos).

### 3.2 Entrar con la cuenta en opensoma (email y código)

1. opensoma → **Mobile** → escribís tu email → **Enviarme el código**.
2. opensoma llama `POST /cuenta/codigo { email }`. El objeto **Cuenta** de ese email:
   - crea un código de 6 dígitos y guarda solo su hash, que vence en 10 minutos;
   - lo manda por email con **Resend**;
   - permite hasta 5 envíos por hora.
3. Escribís el código → **Entrar**. opensoma llama
   `POST /cuenta/entrar { email, codigo, tipo: "pc", pc: <id>, secreto: <secreto> }`.
4. La Cuenta verifica el código (5 intentos y es de un solo uso). Después le pide al **PcHub** que verifique el
   secreto de la PC (`/interno/reclamar`). Solo si coincide, la PC queda en la cuenta.
5. La Cuenta devuelve una **sesión** (`<id de cuenta>.<token>`). opensoma la guarda cifrada.

### 3.3 Entrar con la cuenta en el celular y elegir la PC

1. En la app: **Entrá con tu email** → mismo email → código.
2. La app llama `POST /cuenta/entrar { tipo: "celular" }` y recibe su propia sesión y la lista de **PCs de la
   cuenta**, con su estado: conectada o no, y qué proyecto tiene abierto.
3. Tocás una PC. La app llama `POST /cuenta/vincular { pc }`. La Cuenta verifica que la PC sea suya y le pide al
   PcHub que cree un celular nuevo (`/interno/celular`).
4. El PcHub crea un **token del celular** (guarda solo el hash), le avisa a opensoma (`vinculado`) y lo devuelve.
5. Desde ahí la app usa ese token para todos los pedidos a esa PC. La sesión de la cuenta solo sirve para
   "cambiar de PC".

### 3.4 Vincular con el código QR (la forma principal, sin cuenta)

1. opensoma → **Mobile** (dentro de un proyecto) o **Vincular celular…** (en el inicio, sin abrir un proyecto): el QR
   aparece grande apenas opensoma está conectado al puente. En Mobile se renueva solo cuando vence o después de
   vincular un celular; en el inicio, con **Generar otro código**. En el inicio opensoma dibuja el QR
   (`studio:movil-qr`), porque esa pantalla no carga librerías.
   Un celular puede vincular **varias PCs**: cada una le da su propio token (en la app, **PCs → Vincular otra PC**).
2. opensoma le pide un código al puente (`pedir-codigo` por el WebSocket): 8 caracteres, 10 minutos, un solo uso,
   5 intentos.
3. El QR contiene
   `{"v":1,"u":"<puente>","p":"<id de PC>","c":"<código>","k":"<clave pública de la PC>","s":"<secreto de un solo uso>"}`.
   `k` y `s` van solo si la PC tiene claves (3.7 quinquies). Hoy los lleva el QR de **Mobile**; el del inicio
   todavía no, así que un celular vinculado desde ahí queda con la clave **fija**, no **comprobada**.
4. La app lo escanea, o le pegás el texto, y llama `POST /celular/vincular?pc=<id> { codigo }`. Recibe su token
   igual que en 3.3.

Sirve para un **puente propio** sin emails configurados, o si no querés usar cuenta.

### 3.5 Un pedido del celular (por ejemplo, ver las corridas)

```
App ──POST /celular/pedido?pc=ID {metodo:"GET", ruta:"/api/runs"}──▶ Puente (PcHub)
                                                                      │ verifica el token del celular
                                                                      │ manda "pedido" por el WebSocket
opensoma (conector) ◀───────────────────────────────────────────────────┘
   │ ¿está en la lista cerrada?  no → responde 403 "No permitido desde el celular"
   │ sí → fetch http://127.0.0.1:<puerto del panel>/api/runs  (con la marca X-Opensoma-Celular)
   │ manda "respuesta" con el status y el cuerpo
Puente ──▶ App  (la misma respuesta que daría el panel)
```

- Si opensoma no está conectado, el puente responde **503** "La PC no está conectada".
- Si opensoma no contesta en 25 segundos, responde **504**.
- La app pide los datos cada pocos segundos, y **solo** mientras la pantalla está a la vista y la app en primer
  plano.

### 3.5 bis Ver cualquier proyecto (no solo el abierto en opensoma)

En la app, tocando el nombre del proyecto (arriba en Inicio) se elige qué proyecto mirar entre los **recientes de
opensoma**. Elegir otro **no cambia** lo que está abierto en la PC:

1. La app pide la lista con `GET /api/mobile/projects`. La contesta opensoma mismo, sin pasar por el panel:
   `{ id, nombre, ruta, abierto, equipo }`. El `id` es un hash corto de la ruta.
2. Desde ahí, cada pedido de la app lleva `?proyecto=<id>` (por ejemplo `/api/runs?proyecto=3f2a…`).
3. El conector de opensoma saca ese parámetro y elige el panel:
   - si es el proyecto abierto en la ventana, usa ese panel;
   - si no, levanta **en segundo plano** el panel de ese proyecto (`desktop/lib/project-panels.cjs`), sin mostrarlo.
     Lo apaga solo a los 10 minutos sin pedidos. Hay dos a la vez como máximo: si se pide un tercero, se apaga el
     usado hace más tiempo.
4. La lista cerrada vale igual para todos los proyectos.

Sin proyecto elegido en la app, se mira el abierto en opensoma. Si opensoma no tiene ninguno abierto (está en su pantalla
de inicio), contesta el **último que se abrió** (el primero de los recientes) en vez de dar error: así el celular sigue
viendo sesiones, consultas y herramientas.

La primera vez que se abre un proyecto en segundo plano tarda unos segundos (arranca su panel).

**Proyecto nuevo desde el celular.** En el mismo selector, **Nuevo proyecto**: el celular manda **solo el nombre**
(`POST /api/mobile/projects { nombre }`, lo contesta opensoma). opensoma:

1. valida el nombre: sin ` / : * ? " < > |`, sin `..`, sin nombres reservados de Windows, de 2 a 60 caracteres;
2. crea la carpeta **adentro de la carpeta de proyectos** que se eligió en opensoma → Mobile → *Proyectos nuevos desde el
   celular*. Por defecto es la carpeta del último proyecto abierto (por ejemplo `C:\Workspaces`), o `Documentos\opensoma`;
3. la prepara (el `init` del ejecutor interno) y la suma a los recientes;
4. la app pasa a ese proyecto y abre **Armar el equipo con IA**.

Desde el celular no se puede elegir una ruta ni crear nada fuera de esa carpeta (`desktop/lib/new-project.cjs`).

### 3.5 ter Consumo de IA y herramientas

- **Inicio** (pestaña Inicio, `(tabs)/index.tsx`): el mismo tablero de la pantalla de inicio de opensoma, con los datos
  de `GET /api/mobile/summary` y las mismas cuentas (`src/lib/dashboard.ts`): lo que necesita tu atención, filtros por
  período, proyecto y herramienta, indicadores, una tarjeta por herramienta (tocarla muestra su detalle), consumo
  por día, reparto por herramienta y por proyecto, estadísticas (rendimiento, composición de los tokens, sesiones
  por estado, llamadas y errores, mapa de actividad), los proyectos (con su sesión en curso: avance de las tareas y quién trabaja ahora; mientras alguna trabaja, el tablero se actualiza cada 15 s) y los agentes de la PC. Tocar un proyecto abre
  **Sesiones** (`sessions.tsx`, lo que antes era el inicio: el proyecto con su selector y sus sesiones).
- **Consumo de IA** (App → Más → *Consumo de IA*, pantalla `consumption/index.tsx`): arriba, una tarjeta por proyecto
  con sus tokens, sesiones y tareas de 30 días (`GET /api/mobile/summary`, lo contesta opensoma); tocar una pasa a ese
  proyecto. Debajo, el consumo del proyecto (`GET /api/observability?pagina=1&desde=…`): período, una tarjeta por
  herramienta (tocarla muestra su detalle de tokens por tipo y créditos), tokens por día, rendimiento por
  herramienta, por rol y por sesión. Tocar una sesión, o *Consumo de IA de esta sesión* en su pantalla, abre el
  mismo consumo de esa sesión (`&sesiones=<id>`).
- **Herramientas de IA** (App → Más → *Herramientas de IA*, pantalla `tools.tsx`): las instaladas en la PC con
  su sesión, la cuenta y el uso del plan (`/api/onboarding`, `/api/tools/limits`), y todas las que soporta opensoma
  con el comando para instalarlas o iniciar sesión (eso se hace en la PC). Al entrar y al tirar para refrescar pide
  `/api/onboarding?revisar=fondo`: la PC contesta lo que recuerda y revisa sus herramientas por detrás (tarda ~30 s,
  más de lo que espera el puente), y la app vuelve a leer a los 30 y a los 60 segundos. Así una cuenta nueva aparece
  sin reabrir nada.
- Los logos son los mismos de opensoma, en PNG: `node assets/tools/generate.mjs` (desde `mobile/app`) los vuelve
  a generar con la lista del catálogo (`src/constants/tool-icons.ts` y `tool-catalog.ts`). Correlo al sumar una
  herramienta al catálogo o un logo a `desktop/ui/tools`.

### 3.6 Avisos push

1. opensoma vigila las corridas de **todos los proyectos recientes**, no solo el abierto (`desktop/lib/run-watch.cjs`). Si el
   aviso es de un proyecto que no está abierto, el título empieza con su nombre. Avisa de:
   - una aprobación pendiente;
   - una consulta de un agente;
   - el fin de una corrida;
   - una herramienta sin sesión o colgada;
   - el equipo esperando que se renueve el uso de las herramientas;
   - consumo muy alto de una tarea o de la sesión;
   - un rol sin novedades hace varios minutos (puede estar trabado).
2. Muestra el aviso en el escritorio y además lo manda al puente (`aviso`).
3. El PcHub lo manda a **Expo Push** para cada celular vinculado que tenga un token de avisos.
4. Expo lo entrega al celular (en Android, por medio de FCM). Tocar el aviso pasa a ese proyecto y abre esa corrida
   en la app.

En **Expo Go** no hay avisos push en Android. Hace falta la app instalada (APK) con las credenciales de FCM
cargadas en Expo (sección 15).

### 3.7 Consultas a la persona

1. Un agente necesita una decisión que nadie del equipo puede tomar. Termina su paso con `PARA: persona` y
   `RESULTADO: pregunta`.
2. El motor guarda la consulta en `.opensoma/runs/<corrida>/consultas/<id>.json` y avisa (`person_question`).
   **Solo esa parte de la corrida espera**: el resto del equipo sigue.
3. La persona responde desde la app o el celular (`POST /api/questions`). La respuesta se guarda en
   otro archivo (`<id>.respuesta.json`), así nunca escriben el mismo archivo dos procesos.
4. El motor la lee (revisa cada 2 segundos) y el agente sigue con la respuesta.
5. Si la corrida se corta mientras espera, al retomarla no se vuelve a preguntar: se usa la misma consulta.
6. Se puede apagar por equipo con `limits.ask_person: false` en `team.yaml`.

### 3.7 bis Otra PC de la cuenta mira las sesiones de esta (los «pisos»)

Para ver desde opensoma las sesiones de otra PC (el selector **Piso** de la Oficina y **Otros pisos** en el inicio):

1. Las dos PCs entraron con el mismo email (3.2).
2. opensoma pide las PCs de la cuenta (`GET /cuenta/pcs` con su sesión) y saca la suya.
3. La primera vez que mira una, se vincula como **visor**: `POST /cuenta/vincular { pc }` con la sesión **de la PC**.
   La Cuenta revisa que las dos sean suyas y que no sea la misma PC, y le pide al PcHub un token marcado `visor`
   (sin avisos push). opensoma lo guarda cifrado en `movil.json` (`visores`).
4. Cada pedido va por `POST /celular/pedido?pc=ID` con ese token, como el celular. Si el token ya no sirve (la otra
   PC lo desvinculó), se vincula de nuevo una vez.
5. **Qué puede pedir otra PC lo decide la PC que contesta.** Mirar es lo mismo que puede el celular. Además puede
   **dirigir** una sesión, con una lista cerrada más corta (`allowedRemote` en `desktop/lib/mobile.cjs`): aprobar,
   pedir cambios y responder una consulta; retomar, detener, dar una indicación, saltear una tarea y lanzar una
   orden. Nada más. El `pedido` llega con `visor: true`, el nombre de la PC que pide (`visorNombre`) y, si es de
   otra persona de la organización, su email (`miembro`).
6. El opensoma que pide corta antes lo que no está en esa lista. El puente deja pasar lo que no es `GET` solo a los
   visores vinculados con esta versión (`opera`); a los de antes les sigue contestando 403 «Desde otra PC solo se
   puede mirar».

En la pantalla Mobile de la PC mirada, el visor aparece en la lista como **otra PC · de tu cuenta** (o de quién es) y
se puede desvincular. Al salir de la cuenta, opensoma olvida sus tokens de visor.

### 3.7 ter La organización: varias personas, cada una con su cuenta

1. Una persona crea la organización (`POST /cuenta/organizacion { nombre }`). Su objeto Cuenta queda como dueño y
   guarda la lista de miembros: `{ email, permiso, oficina }`. Ella queda con el permiso `administrar`.
2. Suma a otra por su email (`POST /cuenta/organizacion/miembro { email, permiso, oficina? }`). La Cuenta dueña le
   avisa a la Cuenta de esa persona a qué organización pertenece (`orgDe`). Una cuenta está en una sola organización.
3. Los permisos, de menos a más: `mirar`, `lanzar`, `aprobar`, `administrar`. Solo quien administra suma, cambia o
   quita gente; cualquiera se puede ir (`POST /cuenta/organizacion/quitar { email }`). Si se va la cuenta que la
   creó, la organización se disuelve.
4. `GET /cuenta/pcs` devuelve, además de las PCs propias, las de los otros miembros (`deLaOrganizacion`, cada una
   con `de: email`). Una PC se vincula con la de otro miembro igual que con una propia, como visor; el token queda
   marcado con el email de quien pide.
5. **El puente dice quién pide; el permiso lo aplica la PC.** La PC que recibe un pedido con `miembro` consulta la
   organización (`GET /cuenta/organizacion`, lo recuerda un minuto) y mira el permiso de ese email. Si ya no
   figura, no puede nada, ni mirar. Otra PC de la misma cuenta no trae `miembro`: es la misma persona.

### 3.7 quater Avisar que algo cambió

Cuando una PC cambia el tablero del proyecto, manda por su conexión `{ tipo: "novedad", tema: "tablero" }`. El PcHub
se lo pasa a la Cuenta, y la Cuenta a las otras PCs de la cuenta y, una vez, a las de los otros miembros de la
organización. Cada una recibe `{ tipo: "novedad", tema, proyecto }` y su pantalla vuelve a leer el tablero del
repositorio. El aviso **no lleva contenido**. Una PC sin cuenta no tiene a quién avisar. Hay un tope de 30 por minuto
por PC.

### 3.7 quinquies Cifrado de punta a punta

Lo que el celular (u otra PC) le pide a una PC, y lo que ella contesta, va cifrado entre las dos puntas. El puente
lo transporta sin leerlo.

1. **Claves.** Cada punta tiene un par de claves (X25519). La PC manda su clave pública en `hola`; el celular, al
   vincularse (`clave`). El puente guarda y reparte solo las **públicas**: al celular le devuelve `clavePc`, y a la
   PC le llega la del celular en `vinculado` y `celulares`. La privada no sale de cada dispositivo (en la PC, cifrada
   en `movil.json`; en el celular, en el almacenamiento cifrado, con el vínculo).
2. **Un pedido cifrado** va como `POST /celular/pedido { cifrado: { n, c } }` (`nacl.box`: X25519 +
   XSalsa20-Poly1305, en base64). El puente lo pasa tal cual en el `pedido` y devuelve tal cual la `respuesta`
   cifrada. Adentro del pedido van `{ t, metodo, ruta, cuerpo }`; adentro de la respuesta, `{ status, cuerpo, re }`.
3. **Que el puente no pueda cambiar las claves.** El código QR lleva la clave pública de la PC (`k`) y un secreto de
   un solo uso que no pasa por el puente (`s`). El celular usa la clave del QR y «firma» la suya con ese secreto
   (`firma`); la PC lo comprueba y el vínculo queda **comprobado**. Sin QR (por la cuenta, o entre PCs), la clave se
   acepta la primera vez y queda **fija** en la PC (`confianza` en `movil.json`); las dos puntas muestran un
   **código de seguridad** de seis dígitos, que sale de las dos claves, para comparar.
4. **Lo que la PC no acepta:** un pedido sin cifrar de un dispositivo que tiene clave (426: el puente no lo puede
   bajar a texto plano); uno con una hora de más de cinco minutos de diferencia, o repetido (`t` y el número de un
   solo uso `n`); uno que no abre con la clave fija de ese dispositivo; y cualquiera de un dispositivo cuya clave
   cambió. La respuesta nombra el pedido que contesta (`re`): no se puede cruzar con la de otro.
5. **Vínculos de antes.** Siguen andando sin cifrar. Cuando la app se actualiza, crea sus claves, las guarda y sube
   la pública (`POST /celular/clave`); desde ahí va cifrado. Una clave ya puesta no se cambia: hay que vincular de
   nuevo.
6. **Lo que queda sin cifrar:** los avisos push (el título y un texto corto, pasan por el servicio de avisos de
   Expo) y los nombres de la PC y del proyecto abierto que el puente muestra en la lista de PCs.

El código está en `desktop/lib/e2e.cjs` y `mobile/app/src/lib/e2e.ts` (el mismo formato; una prueba los cruza).

### 3.8 Desvincular y cerrar sesión

| Acción | Dónde | Qué pasa |
|---|---|---|
| Desvincular un celular | opensoma → Mobile → Desvincular | El PcHub borra ese token: el celular ya no puede pedir nada |
| Desvincular una PC | App → Más → Desvincular (la que se mira) o **PCs → ✕** | El celular le pide al puente de esa PC que borre su token (`/celular/desvincular`). Las otras PCs siguen vinculadas |
| Cambiar de PC | App → Inicio (la ficha de la PC) o Más → Cambiar de PC | Pasa a mirar otra de las PCs vinculadas. No borra nada: todas siguen mandando avisos |
| Vincular otra PC | App → **PCs → Vincular otra PC** | QR o cuenta, como la primera vez. Se suma a la lista |
| Salir de la cuenta | App → **Elegí tu PC** → **Salir** | Se borra la sesión de la cuenta en el celular |
| Cerrar sesión | opensoma → Mobile | La PC deja la cuenta: los celulares de la cuenta ya no la ven en la lista |

---

## 4. Seguridad

### Qué guarda el puente (nunca contraseñas)

| Dónde | Qué guarda |
|---|---|
| **Cuenta** (una por email) | El email; el **hash** del código vigente con su vencimiento e intentos; las fechas de los últimos envíos (para el límite por hora); el **hash** del token de cada sesión; la lista de PCs de la cuenta |
| **PcHub** (uno por PC) | El **hash** del secreto de la PC; a qué cuenta pertenece; nombre de la PC y proyecto abierto; los celulares vinculados (nombre, **hash** de su token, token de avisos de Expo); el código QR vigente |

Los tokens y secretos viajan solo por HTTPS y el puente guarda únicamente su hash (SHA-256). Si alguien leyera la
base del puente, no podría usarlos.

### Límites contra abusos

- **Código por email:** 6 dígitos, vence en 10 minutos, 5 intentos, un solo uso, máximo 5 envíos por hora por email.
- **Código QR:** 8 caracteres sin letras que se confundan, vence en 10 minutos, 5 intentos, un solo uso.
- **Las comparaciones** de códigos y tokens son de tiempo constante, para no dar pistas.
- **Una PC solo entra a una cuenta si prueba su secreto.** Saber el id de una PC no alcanza.
- **Las rutas `/interno/...`** solo se usan entre los objetos del puente. Desde afuera responden 404.

### Lista cerrada de opensoma (lo único que se puede pedir desde el celular)

Está en `desktop/lib/mobile.cjs` → `allowed()`.

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/api/runs`, `/api/runs/<id>` | Ver corridas |
| GET | `/api/team`, `/api/onboarding`, `/api/tools/limits`, `/api/board`, `/api/project` | Equipo, estado, herramientas, tablero |
| GET | `/api/teams` | Equipos instalados, para elegir con cuál trabajar en una orden nueva (instalar o quitar equipos, solo desde la PC) |
| GET | `/api/shared-board` | El tablero del proyecto y sus costos (solo verlo) |
| GET | `/api/tools`, `/api/tools/flows` | Integraciones de cada agente y si están conectadas (sin claves) |
| GET | `/api/attachments/<id>?ancho=N` | Un adjunto de un chat, achicado (sin `ancho` no se puede) |
| GET | `/api/runs/<id>/chat`, `/api/runs/<id>/chat/<chat>`, `/api/runs/<id>/cards` | Chat con un agente de la sesión (Oficina) y las cartas de los agentes |
| GET | `/api/architect`, `/api/architect/<id>` | Propuestas del arquitecto |
| GET | `/api/questions` | Consultas pendientes |
| GET | `/api/agent-chats`, `/api/agent-chats/<id>` | Chats con las herramientas de la PC |
| GET | `/api/mobile/projects` | Proyectos recientes de opensoma y la carpeta de proyectos (lo contesta opensoma) |
| GET | `/api/mobile/summary` | Consumo de IA (30 días, por día y herramienta), sesiones y tareas de todos los proyectos recientes: el mismo resumen del tablero de inicio de opensoma (lo contesta opensoma, con `engine/src/run/projects-overview.mjs`) |
| GET | `/api/observability?pagina=N` | Consumo de IA del proyecto o de una sesión (`&sesiones=<id>`), con filtros de fecha. Solo con `pagina`: la lista de llamadas viene de a 25 (sin ella vendrían todas y no entran en un mensaje del puente) |
| POST | `/api/runs` | Orden nueva, con `team` (equipo), `from` (sesión de la que parte) y `spec`. Una especificación de archivos solo puede ser de **adentro del proyecto** (rutas relativas, sin `..`): así nadie con el celular vinculado lee otros archivos de la PC |
| POST | `/api/runs/<id>` con `action`: `approve`, `reject`, `resume`, `stop`, `guide`, `skip`, `role` | Aprobar, pedir cambios, retomar, detener, dar una indicación, saltear una tarea, cambiar la herramienta de un rol para esa sesión |
| POST | `/api/runs/<id>/chat`, `/api/runs/<id>/chat/<chat>` con `action`: `send`, `retry` | Empezar el chat con un agente de la sesión, escribirle o reintentar |
| POST | `/api/attachments` | Subir un adjunto del chat, en partes |
| POST | `/api/architect` | Nueva propuesta |
| POST | `/api/architect/<id>` con `action`: `changes`, `retry`, `install` | Pedir cambios, reintentar, instalar |
| POST | `/api/questions` | Responder una consulta |
| POST | `/api/mobile/projects` | Proyecto nuevo: solo el nombre (lo contesta opensoma) |
| POST | `/api/agent-chats`, `/api/agent-chats/<id>` | Empezar un chat con una herramienta y escribirle |
| DELETE | `/api/runs/<id>` | Eliminar una sesión (nunca con `?rama=`: la rama de git solo se borra desde la PC) |
| DELETE | `/api/agent-chats/<id>` | Eliminar un chat con una herramienta |

Cualquiera de estas rutas puede llevar `?proyecto=<id>` para otro proyecto reciente (sección 3.5 bis).

`/api/runs/published` (el relevo entre PCs) y una orden con `projectTask` (una tarea del proyecto) no se pueden pedir
desde el celular.

Cualquier otro método o ruta responde **403**. Por ejemplo: el Revisor, los archivos, las terminales, las claves, abrir carpetas o
tomar el control de un paso.

### CORS

El puente acepta pedidos de cualquier origen (`Access-Control-Allow-Origin: *`) porque la app también corre en un
navegador (versión web, para pruebas). No hay cookies: todo va con tokens. Una página ajena no puede hacer nada
sin un token.

### Privacidad

Los pedidos del celular y de las otras PCs van **cifrados de punta a punta** (3.7 quinquies): el puente no puede
leer qué se pide ni qué se contesta. Lo que sí ve: qué dispositivo le habla a qué PC, cuándo y cuánto pesa; los
nombres de la PC y del proyecto abierto; quién integra cada organización y con qué permiso; y los avisos push (un
título y un texto corto). No guarda los pedidos. Un celular con una versión anterior de la app todavía pide sin
cifrar: ahí el puente los ve en memoria al pasarlos, hasta que se actualiza. Conviene decirlo en la política de
privacidad. Para quien no quiera pasar por el puente de opensoma existe el **puente propio**
(`guia/08-celular-puente.md`).

---

## 5. Cloudflare: conceptos y lo que se hizo

### Conceptos

| Concepto | Qué es |
|---|---|
| **Cuenta de Cloudflare** | Donde vive todo. Se creó una a nombre del producto: `opensoma.app@gmail.com` |
| **Workers** | Programas chicos que Cloudflare corre en sus servidores de todo el mundo. Responden pedidos HTTP y WebSocket. No hay servidor que mantener |
| **Subdominio `workers.dev`** | Dirección gratis que Cloudflare da a cada cuenta. La del producto es **`opensoma-app.workers.dev`**. Cada Worker queda en `<nombre-del-worker>.opensoma-app.workers.dev` |
| **El Worker `opensoma-puente`** | El puente. Su nombre sale de `name` en `wrangler.toml`. Dirección: **`https://opensoma-puente.opensoma-app.workers.dev`** |
| **Durable Objects** | Objetos con memoria propia y una base de datos SQLite chica, cada uno con un id. Todos los pedidos con el mismo id van al mismo objeto. Se usan dos clases: `PcHub` (id = id de la PC) y `Cuenta` (id = hash del email) |
| **Bindings** | Cómo el código del Worker accede a otras cosas. `env.PC` y `env.CUENTA` son los Durable Objects; `env.EMAIL_DESDE` es una variable |
| **Migraciones** | Avisan a Cloudflare que hay una clase nueva de Durable Object. `v1` creó `PcHub` y `v2` creó `Cuenta`. Se aplican solas al publicar |
| **Variables (`vars`)** | Valores de configuración que no son secretos. Están en `wrangler.toml`. Ejemplo: `EMAIL_DESDE` |
| **Secretos** | Valores que no se pueden ver ni en el código ni en el panel. Se cargan con `wrangler secret put`. Ejemplo: `RESEND_API_KEY` |
| **Wrangler** | La herramienta de línea de comandos de Cloudflare para probar y publicar Workers. Está instalada dentro de `mobile/bridge` |
| **Plan Free** | Unos 100.000 pedidos por día, Durable Objects con SQLite incluidos, sin tarjeta. Si se pasa del límite, el puente deja de responder hasta el día siguiente, sin cargo |
| **Plan Paid** | USD 5 por mes, con mucho más uso. Se pasa sin cambiar nada del puente |

### Lo que se hizo, paso a paso

1. **Se creó la cuenta** en `dash.cloudflare.com/sign-up` con `opensoma.app@gmail.com` y se confirmó el email.
2. **No se agregó ningún dominio.** "Add a domain" es para comprar o traer un dominio; no hace falta para empezar.
3. **Se eligió el subdominio** en **Compute → Workers & Pages**. En el panel de la derecha (*Account details →
   Subdomain*) quedó `opensoma-app.workers.dev`.
4. **Se autorizó Wrangler** desde la PC con `npx wrangler login`: se abrió el navegador, se entró con la cuenta del
   producto y se tocó **Allow**. Apareció "Authorization granted to Wrangler".
5. **Se publicó el puente** con `npm run deploy`. Wrangler subió el código, creó los dos Durable Objects (por las
   migraciones) y mostró la dirección `https://opensoma-puente.opensoma-app.workers.dev`.
6. **Se verificó** abriendo `/salud`: responde `{"ok":true,"servicio":"opensoma-puente"}`.
7. **Pendiente:** cargar la clave de Resend con `npx wrangler secret put RESEND_API_KEY` (sección 6).

### Dónde mirar en el panel de Cloudflare

| Qué querés ver | Dónde |
|---|---|
| El puente y sus versiones | **Compute → Workers & Pages → opensoma-puente** |
| Uso del día (pedidos) | Workers & Pages, panel derecho **Usage** |
| Variables y secretos | opensoma-puente → **Settings → Variables and Secrets** (los secretos se ven solo por nombre) |
| Logs en vivo | opensoma-puente → **Logs** / **Observability**, o desde la terminal con `npx wrangler tail` |
| Durable Objects | **Compute → Durable Objects** (`PcHub` y `Cuenta`) |

---

## 6. Resend: conceptos y lo que se hizo

### Conceptos

| Concepto | Qué es |
|---|---|
| **Resend** | Servicio para mandar emails desde programas. Lo usa el puente para mandar el código de 6 dígitos |
| **API Key** | La clave con la que el puente le pide a Resend que mande un email. Es un secreto: se carga solo en Cloudflare |
| **Permiso "Sending access"** | La clave solo puede mandar emails, no administrar la cuenta. Es el permiso mínimo necesario |
| **Remitente `onboarding@resend.dev`** | El remitente de prueba que da Resend. Con él **solo se puede mandar al email de la cuenta de Resend** |
| **Dominio verificado** | Con un dominio propio verificado se puede mandar a cualquiera y con un remitente propio, por ejemplo `hola@opensoma.app`. Se verifica agregando unos registros DNS (SPF y DKIM) que Resend indica |
| **Plan Free** | Unos 3.000 emails por mes y 100 por día. Cada login es un email |

### Lo que hay que hacer

1. **Crear la cuenta** en `resend.com/signup` con `opensoma.app@gmail.com` y confirmar el email.
2. **Crear la API Key:** en el panel, **API Keys → Create API Key**:
   - nombre: `opensoma-puente`;
   - permiso: **Sending access**;
   - dominio: *All domains*.

   Copiá la clave: se muestra **una sola vez**.
3. **Cargarla en Cloudflare**, sin pegarla en archivos ni en el chat:
   ```powershell
   cd D:\Workspaces\opensoma\mobile\bridge
   npx wrangler secret put RESEND_API_KEY
   ```
   Pegala cuando la terminal la pida y apretá Enter. Wrangler la guarda cifrada en el Worker y lo actualiza solo.
4. **Probar:** opensoma → Mobile → escribí `opensoma.app@gmail.com` → Enviarme el código → tiene que llegar
   "Tu código de opensoma: 123456". Mirá en spam la primera vez.

### Cuando haya dominio (para que les llegue a los clientes)

1. Comprá el dominio, por ejemplo `opensoma.app` (unos USD 10 al año). Se puede comprar en Cloudflare
   (**Domains**).
2. En Resend: **Domains → Add domain** → agregá los registros DNS que indica. Si el dominio está en Cloudflare,
   se agregan en **DNS → Records**. Esperá a que diga **Verified**.
3. Cambiá el remitente en `mobile/bridge/wrangler.toml`:
   ```toml
   [vars]
   EMAIL_DESDE = "opensoma <hola@opensoma.app>"
   ```
4. Publicá de nuevo con `npm run deploy`.

---

## 7. Todos los comandos

Todos se corren en **PowerShell**. Los de Wrangler, dentro de `D:\Workspaces\opensoma\mobile\bridge`.

### Puente (Cloudflare)

| Comando | Qué hace |
|---|---|
| `npm install` | Instala Wrangler y lo que necesita el puente (una vez, o después de actualizar) |
| `npx wrangler login` | Autoriza a Wrangler a usar tu cuenta de Cloudflare (abre el navegador) |
| `npx wrangler whoami` | Muestra con qué cuenta estás conectado |
| `npx wrangler logout` | Cierra la sesión de Wrangler en esta PC |
| `npm run deploy` | Publica el puente (`wrangler deploy`). La dirección no cambia |
| `npx wrangler secret put RESEND_API_KEY` | Carga o cambia la clave de Resend (la pide en la terminal) |
| `npx wrangler secret list` | Lista los secretos cargados (solo los nombres) |
| `npx wrangler secret delete RESEND_API_KEY` | Borra un secreto |
| `npx wrangler tail` | Muestra en vivo los pedidos y errores del puente publicado (Ctrl+C para salir) |
| `npx wrangler deployments list` | Lista las versiones publicadas |
| `npx wrangler rollback` | Vuelve a la versión anterior si una publicación salió mal |
| `npx wrangler delete` | Borra el puente de Cloudflare (cuidado: se pierden las cuentas y vínculos) |
| `npm run dev` | Corre el puente en la PC (`http://127.0.0.1:8787`), para pruebas |
| `npx wrangler dev --port 8787 --var MODO_PRUEBA:1` | Igual, pero sin mandar emails: el código vuelve en la respuesta |
| `npm test` | Pruebas del puente: corre un puente local y prueba vincular, pedidos, avisos y cuentas |

### opensoma

En `D:\Workspaces\opensoma\desktop`:

| Comando | Qué hace |
|---|---|
| `npm start` | Abre opensoma desde el repo |
| `npm test` | Pruebas de opensoma (incluye el conector con un puente local) |
| `$env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm start` | Abre opensoma usando otro puente (por ejemplo, el local) |

### Panel

En `D:\Workspaces\opensoma` (la raíz):

| Comando | Qué hace |
|---|---|
| `npm run build:panel` | Compila el panel, con opensoma cerrado. Después opensoma arma solo las versiones nuevas ([Compilar y levantar](../desarrollo/compilar-y-levantar.md), sección 3.2) |

### App del celular

En `D:\Workspaces\opensoma\mobile\app`:

| Comando | Qué hace |
|---|---|
| `npm install` | Instala las dependencias de la app |
| `npx expo start` | Arranca la app para probar. En la terminal: `a` abre el emulador de Android, `w` la versión web, `r` recarga. El QR sirve para Expo Go |
| `npx expo start --tunnel` | Igual, pero por un túnel de internet (celular en otra red) |
| `$env:EXPO_PUBLIC_PUENTE="http://127.0.0.1:8787"; npx expo start --clear` | La app usando otro puente (por ejemplo, el local) |
| `npx tsc --noEmit` | Revisa los tipos |
| `npx expo lint` | Revisa el código |
| `npm run icons` | Regenera los íconos desde la marca |
| `npx eas-cli@latest login` | Entra a tu cuenta de Expo (para armar el APK) |
| `npx eas-cli@latest init` | Crea el proyecto en Expo y anota su id en `app.json` (lo usan los avisos) |
| `npx eas-cli@latest build --profile preview --platform android` | Arma el APK en los servidores de Expo y da el link para bajarlo |
| `npx eas-cli@latest credentials` | Carga las credenciales de FCM para los avisos push |

### Emulador de Android

| Comando | Qué hace |
|---|---|
| `emulator -list-avds` | Lista los celulares virtuales (por ejemplo `Medium_Phone_API_37.0`) |
| `emulator -avd Medium_Phone_API_37.0` | Prende ese celular virtual |
| `adb devices` | Lista los celulares conectados o emulados |
| `adb reverse tcp:8787 tcp:8787` | Hace que `127.0.0.1:8787` del emulador sea el de la PC (para probar con el puente local) |

---

## 8. Rutas del puente (API)

Dirección base: `https://opensoma-puente.opensoma-app.workers.dev`

### Generales

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /salud` | Cualquiera | `{ ok: true, servicio: "opensoma-puente" }` |

### PC (opensoma)

| Ruta | Autenticación | Qué hace |
|---|---|---|
| `GET /pc/conectar?pc=ID` (WebSocket) | `Bearer <secreto de la PC>` | Conexión permanente de opensoma. La primera vez registra el secreto |

### Celular

| Ruta | Autenticación | Cuerpo | Respuesta |
|---|---|---|---|
| `POST /celular/vincular?pc=ID` | — (código QR) | `{ codigo, nombre, push?, clave?, firma? }` | `{ token, celular, pc, proyecto, clavePc }` |
| `GET /celular/estado?pc=ID` | `Bearer <token del celular>` | — | `{ enLinea, pc, proyecto, celular, clavePc? }` |
| `POST /celular/pedido?pc=ID` | `Bearer <token del celular>` | `{ metodo, ruta, cuerpo? }` | La respuesta del panel de opensoma |
| `POST /celular/push?pc=ID` | `Bearer <token del celular>` | `{ push }` | `{ ok }`: a dónde mandar los avisos |
| `POST /celular/desvincular?pc=ID` | `Bearer <token del celular>` | — | `{ ok }`: borra su token |
| `POST /celular/clave?pc=ID` | `Bearer <token del celular>` | `{ clave }` | `{ ok, clavePc }`: un vínculo de antes sube su clave pública. Una vez puesta no se cambia (409) |

### Cuentas

| Ruta | Autenticación | Cuerpo | Respuesta |
|---|---|---|---|
| `POST /cuenta/codigo` | — | `{ email }` | `{ ok, vence }` y manda el email |
| `POST /cuenta/entrar` | — | `{ email, codigo, tipo: "pc" \| "celular", nombre, pc?, secreto? }` | `{ sesion, email, pcs? }` |
| `GET /cuenta/pcs` | `Bearer <sesión>` | — | `{ email, pcs: [{ id, nombre, proyecto, enLinea, desde }], deLaOrganizacion: [{ …, de }] }`. Las segundas son las PCs de los otros miembros de la organización |
| `POST /cuenta/vincular` | `Bearer <sesión del celular o de otra PC>` | `{ pc, push?, clave? }` | `{ token, celular, pc, proyecto, clavePc }`. Con la sesión de una PC, el token es de **visor** (sin avisos; qué puede lo decide la PC que contesta) y vale también para la PC de otro miembro de la organización; una PC no se vincula consigo misma (400) |
| `POST /cuenta/salir` | `Bearer <sesión>` | — | `{ ok }`. Si es una PC, deja la cuenta |
| `GET /cuenta/organizacion` | `Bearer <sesión>` | — | `{ organizacion: { nombre, admin, miembros: [{ email, permiso, oficina }], yo: { email, permiso } } \| null }` |
| `POST /cuenta/organizacion` | `Bearer <sesión>` | `{ nombre }` | La crea: esta cuenta queda como dueña, con `administrar` |
| `POST /cuenta/organizacion/miembro` | `Bearer <sesión>` | `{ email, permiso, oficina? }` | Suma o cambia un miembro (pide `administrar`). `permiso`: `mirar`, `lanzar`, `aprobar` o `administrar` |
| `POST /cuenta/organizacion/quitar` | `Bearer <sesión>` | `{ email }` | Lo quita (pide `administrar`, o que sea uno mismo). Si es la cuenta que la creó, la disuelve |

### Internas (solo entre objetos; desde afuera responden 404)

En el PcHub: `/interno/info`, `/interno/reclamar`, `/interno/soltar`, `/interno/celular`, `/interno/avisar`. En la
Cuenta: `/interno/org`, `/interno/pcs`, `/interno/org-unir`, `/interno/org-dejar`, `/interno/org-miembro`,
`/interno/org-quitar`, `/interno/vincular-miembro`, `/interno/novedad`. Las usan la Cuenta y el PcHub para hablar
entre sí.

### Errores comunes

| Código | Significado |
|---|---|
| 400 | Falta un dato o es inválido |
| 401 | Token, sesión, secreto o código incorrecto o vencido |
| 403 | No permitido (por la lista cerrada de opensoma, o una PC que no es de tu cuenta) |
| 404 | Ruta desconocida, o ese proyecto ya no está entre los recientes |
| 409 | Ya estaba hecho o choca: clave ya puesta, pedido repetido, cuenta que ya está en una organización |
| 410 | El código venció: hay que pedir otro |
| 426 | Ese vínculo va cifrado: actualizá la app o vinculá de nuevo |
| 429 | Demasiados intentos o envíos |
| 502 | No se pudo mandar el email (por ejemplo, falta `RESEND_API_KEY`) |
| 503 | La PC no está conectada (opensoma cerrado) |
| 504 | La PC no respondió a tiempo |

---

## 9. Mensajes entre opensoma y el puente (WebSocket)

Todos son JSON con un campo `tipo`.

| De → a | `tipo` | Contenido | Para qué |
|---|---|---|---|
| opensoma → puente | `hola` | `nombre`, `proyecto`, `clave?` (su clave pública) | Presentarse y avisar el proyecto abierto |
| Puente → opensoma | `bienvenida` | `celulares`, `cuenta` | Estado al conectarse |
| opensoma → puente | `pedir-codigo` | — | Código QR nuevo |
| Puente → opensoma | `codigo` | `codigo`, `vence` | El código para el QR |
| Puente → opensoma | `vinculado` | `celular` | Se vinculó un celular |
| Puente → opensoma | `celulares` | `celulares` (cada uno con `visor: true` si es otra PC, `miembro` si es de otra persona de la organización, y su `clave` y `firma` si las tiene) | La lista cambió (alguien se desvinculó, o subió su clave) |
| Puente → opensoma | `cuenta` | `email` (o `null`) | La PC entró a una cuenta o la dejó |
| Puente → opensoma | `pedido` | `id`, `celular`, y `metodo`, `ruta`, `cuerpo` **o** `cifrado: { n, c }`; `visor?`, `visorNombre?`, `miembro?` | Un pedido del celular o de otra PC. Cifrado, el puente no sabe qué se pide |
| opensoma → puente | `respuesta` | `id`, y `status`, `cuerpo` **o** `cifrado: { n, c }` | La respuesta a ese pedido (cifrada, el estado de verdad va adentro) |
| opensoma → puente | `novedad` | `tema`, `proyecto?` | Avisar a las otras PCs que algo cambió (el tablero). Sin contenido |
| Puente → opensoma | `novedad` | `tema`, `proyecto` | Otra PC de la cuenta o de la organización cambió algo: volver a leerlo |
| opensoma → puente | `aviso` | `titulo` (empieza con el nombre de la PC), `texto`, `datos` (`corrida`, `tipo`, `consulta`, `proyecto`, `proyectoNombre`, `pc`, `pcNombre`) | Notificación para los celulares. Con `pc`, la app pasa a esa PC al tocarla (un celular puede tener varias) |
| opensoma → puente | `desvincular` | `celular` | Desvincular un celular desde opensoma |
| opensoma → puente | `ping` / Puente → opensoma `pong` | — | Mantener viva la conexión |

---

## 10. Estructura de archivos

```
opensoma/
├── mobile/
│   ├── bridge/                         ← el puente (Cloudflare Worker)
│   │   ├── wrangler.toml               configuración del Worker: nombre, Durable Objects, migraciones, variables
│   │   ├── package.json                scripts: dev, deploy, test (Wrangler como dependencia)
│   │   ├── src/
│   │   │   ├── index.js                entrada del Worker (ruteo) + PcHub: conexión con opensoma, celulares,
│   │   │   │                           pedidos, avisos, código QR, rutas internas para las cuentas
│   │   │   └── account.js              Cuenta: código por email (Resend), sesiones, PCs de la cuenta;
│   │   │                               también las ayudas comunes (json, hash, tokens, comparación segura)
│   │   └── test/bridge.test.mjs        pruebas con un puente local (wrangler dev) y un Expo Push falso
│   │
│   └── app/                            ← la app del celular (Expo, SDK 57)
│       ├── app.json                    nombre, ícono, permisos (cámara, avisos), paquete Android y
│       │                               extra.puente (el puente por defecto)
│       ├── eas.json                    perfiles para armar el APK (preview) y la versión de tienda
│       ├── README.md                   cómo probarla e instalarla
│       ├── scripts/                    copy-office.mjs (copia la Oficina); los íconos los escribe assets/brand/generate.mjs
│       └── src/
│           ├── app/                    pantallas (cada archivo es una ruta de Expo Router)
│           │   ├── _layout.tsx         raíz: sesión, avisos de todas las PCs (tocar uno pasa a esa PC),
│           │   │                       navegación protegida (sin vincular o sumando una PC → vincular)
│           │   ├── link.tsx            código QR o cuenta (email → código → elegir PC); también sumar otra PC
│           │   ├── (tabs)/_layout.tsx  pestañas: Inicio, Chat, Nueva (botón central), Consultas (con número), Más
│           │   ├── (tabs)/index.tsx    tablero de todos los proyectos (como el inicio de opensoma) y la PC
│           │   ├── (tabs)/new.tsx      orden nueva: especificación, equipo y de qué sesión parte
│           │   ├── (tabs)/chat.tsx     chatear con una herramienta o un rol
│           │   ├── (tabs)/questions.tsx consultas pendientes de todas las sesiones
│           │   ├── (tabs)/more.tsx     equipo, herramientas, avisos, cambiar de PC o vincular otra, desvincular
│           │   ├── sessions.tsx        sesiones de un proyecto
│           │   ├── run/[id].tsx        una sesión en vivo: aprobar, consultas, tareas, actividad, informe
│           │   ├── run/agent.tsx       lo que hizo un agente de la sesión
│           │   ├── office.tsx          la Oficina (el mismo juego de opensoma, en src/office/)
│           │   ├── floors.tsx          los pisos: las otras PCs de la cuenta y de la organización
│           │   ├── consumption/index.tsx   consumo de IA del proyecto o de una sesión
│           │   ├── tools.tsx, integrations.tsx, task/[task].tsx, chat/
│           │   ├── architect/index.tsx propuestas y nueva propuesta
│           │   └── architect/[id].tsx  una propuesta: equipo, pedir cambios, instalar
│           ├── components/
│           │   ├── ui.tsx              componentes visuales (tarjetas, botones, campos, estados)
│           │   ├── tab-bar.tsx         barra de pestañas flotante
│           │   ├── pc-picker.tsx       las PCs vinculadas: cambiar, desvincular una, vincular otra
│           │   ├── project-picker.tsx  qué proyecto de la PC mirar (o crear uno)
│           │   ├── charts.tsx          gráficos del inicio y del consumo (sin librería)
│           │   ├── role-card.tsx, exchanges.tsx  agentes de la sesión; devoluciones y preguntas entre ellos
│           │   ├── question-card.tsx   tarjeta para responder una consulta
│           │   ├── new-run-form.tsx, task-detail.tsx  formulario de orden nueva; detalle de una tarea
│           │   ├── events.ts           la actividad de una sesión en palabras simples
│           │   ├── attachments.tsx, voice.tsx    adjuntos y dictado de los chats
│           │   └── proposal-status.ts  estados de una propuesta del arquitecto
│           ├── office/                 la Oficina: el juego copiado del panel (game/) y sus ventanas
│           ├── constants/              theme.ts (colores), tool-catalog.ts, tool-icons.ts, integration-icons.ts
│           └── lib/
│               ├── account.ts          cuenta: pedir código, entrar, listar PCs, vincular, salir
│               ├── link.ts             vínculos con varias PCs (guardados cifrados) y vinculación por QR
│               ├── api.ts              pedidos al panel a través del puente
│               ├── e2e.ts              cifrado de punta a punta (mismo formato que desktop/lib/e2e.cjs)
│               ├── attachments.ts, floors.ts  adjuntos de los chats; los pisos (otras PCs)
│               ├── session.tsx         las PCs vinculadas, cuál se mira y el proyecto elegido en cada una
│               ├── push.ts             registrar los avisos push y mandar el token al puente de cada PC
│               ├── expo-go.ts          detecta Expo Go (ahí no se cargan las notificaciones)
│               ├── notification-tap.ts tocar un aviso pasa a su PC y abre la sesión (.web.ts: sin avisos)
│               ├── use-poll.ts         pedir datos cada N segundos solo con la pantalla a la vista
│               ├── dashboard.ts, roles.ts  cuentas del inicio; cómo le va a cada rol en la sesión
│               └── types.ts            tipos de lo que responde el panel
│
├── desktop/                            ← opensoma (Electron)
│   ├── package.json                    opensomaPuente: el puente de opensoma por defecto
│   ├── main.cjs                        configuración del celular (id, secreto y sesión cifrados en
│   │                                   movil.json), conexión al puente, mensajes con la pantalla Mobile
│   ├── preload.cjs                     lo que el panel puede pedirle a opensoma (window.studio.movil)
│   ├── ui/home.html                    inicio de opensoma: «Vincular celular…» (QR sin abrir un proyecto)
│   ├── lib/mobile.cjs                  el conector: WebSocket al puente, lista cerrada, pedidos al panel,
│   │                                   avisos, código QR, entrar y salir de la cuenta
│   ├── lib/mobile-identity.cjs         la identidad de la PC ante el puente (movil.json); si no se puede leer,
│   │                                   arranca con una nueva
│   ├── lib/e2e.cjs                     cifrado de punta a punta (mismo formato que mobile/app/src/lib/e2e.ts)
│   ├── lib/project-panels.cjs          los paneles en segundo plano de los otros proyectos
│   ├── lib/new-project.cjs             proyecto nuevo desde el celular (solo el nombre)
│   ├── lib/run-watch.cjs               qué avisar de las corridas (aprobaciones, consultas, fin…)
│   └── test/                           mobile.test.cjs (el conector con un puente local), e2e.test.cjs,
│                                       mobile-floors.test.cjs, mobile-identity.test.cjs
│
├── panel/src/                          ← el panel (Next.js)
│   ├── app/(app)/phone/page.tsx        la pantalla Mobile
│   ├── components/mobile/MobilePage.tsx cuenta, celulares vinculados, QR y puente propio
│   ├── lib/studio.ts                   tipos de window.studio.movil
│   ├── app/api/questions/route.ts      GET/POST de las consultas a la persona (la usa el celular)
│   ├── lib/fs/questions-fs.ts          leer y responder consultas
│   └── components/runs/PersonQuestions.tsx tarjeta de consulta en la pantalla de la corrida
│
├── engine/src/run/questions.mjs        ← motor: consultas a la persona (guardar, esperar, responder)
│
└── docs/es/                            (y su traducción en docs/en/)
    ├── celular/puente-opensoma.md       este documento
    └── guia/
        ├── 08-celular-puente.md        guía: publicar un puente propio
        └── 09-celular-app.md           guía: emulador, Expo Go y APK
```

---

## 11. Dónde vive cada configuración

| Valor | Dónde | Notas |
|---|---|---|
| Dirección del puente de opensoma (la app de escritorio) | `desktop/package.json` → `opensomaPuente` | Hoy `https://opensoma-puente.opensoma-app.workers.dev`. Se puede pisar con la variable de entorno `OPENSOMA_PUENTE` |
| Dirección del puente de opensoma (app) | `mobile/app/app.json` → `expo.extra.puente` | Se puede pisar con `EXPO_PUBLIC_PUENTE` al correr `expo start` |
| Puente propio de un cliente | opensoma → Mobile → Otras formas → Usar mi propio puente | Se guarda en `movil.json`. Vacío = puente de opensoma |
| Id de la PC, secreto y sesión de la cuenta | `%APPDATA%\opensoma\movil.json` | El secreto y la sesión, cifrados con DPAPI (Windows) |
| Vínculo y cuenta del celular | Almacenamiento seguro del celular (SecureStore) | En la versión web, en el navegador (solo para pruebas) |
| Remitente de los emails | `mobile/bridge/wrangler.toml` → `[vars] EMAIL_DESDE` | Cambiarlo cuando haya dominio verificado |
| Clave de Resend | Secreto del Worker: `npx wrangler secret put RESEND_API_KEY` | Nunca en archivos ni en git |
| Modo prueba (sin emails) | `--var MODO_PRUEBA:1` al correr el puente local | **Nunca** en el puente publicado |
| Servicio de avisos | `EXPO_PUSH_URL` (opcional) | Por defecto `https://exp.host/--/api/v2/push/send`. Las pruebas lo cambian por uno falso |
| Consultas a la persona por equipo | `team.yaml` → `limits.ask_person` | `true` por defecto |

---

## 12. Probar todo en la PC (sin Cloudflare ni emails)

> Guía completa y detallada, con requisitos, verificaciones, problemas y el script que levanta todo:
> **`docs/es/celular/desarrollo-local.md`** (con el emulador) y **`docs/es/celular/desarrollo-con-celular.md`** (con tu
> celular por el Wi-Fi). Acá va el resumen.

Sirve para desarrollar sin tocar el puente publicado ni mandar emails. Abrí cuatro terminales.

1. **Puente local en modo prueba:**
   ```powershell
   cd D:\Workspaces\opensoma\mobile\bridge
   npx wrangler dev --port 8787 --var MODO_PRUEBA:1
   ```
   En modo prueba no se mandan emails: el código aparece en esta terminal
   (`[modo prueba] código para tu@email.com: 123456`) y también vuelve en la respuesta de `POST /cuenta/codigo`.

2. **opensoma usando ese puente:**
   ```powershell
   cd D:\Workspaces\opensoma\desktop
   $env:OPENSOMA_PUENTE="http://127.0.0.1:8787"; npm start
   ```

3. **La app usando ese puente** (versión web con `w`, o el emulador con `a`):
   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   $env:EXPO_PUBLIC_PUENTE="http://127.0.0.1:8787"; npx expo start --clear
   ```
   Con el emulador, además: `adb reverse tcp:8787 tcp:8787`.

4. **Ver el código** (en modo prueba no llega email): pedilo a mano y usá el que devuelve.
   ```powershell
   Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8787/cuenta/codigo -ContentType "application/json" -Body '{"email":"prueba@opensoma.test"}'
   ```
   Pedir un código nuevo reemplaza al anterior, y el límite es de 5 por hora por email.

**Pruebas automáticas:** `npm test` en `mobile/bridge` y en `desktop`. Cada una levanta su propio puente local en
otro puerto y lo apaga al terminar.

---

## 13. Operación: ver logs, actualizar, volver atrás

- **Ver qué pasa en vivo:** `npx wrangler tail` en `mobile/bridge`. Muestra cada pedido y cualquier error.
- **Publicar una versión nueva:** `npm run deploy`. La dirección no cambia. Las cuentas, PCs y celulares
  vinculados se mantienen (viven en los Durable Objects).
- **Volver atrás:** `npx wrangler deployments list` para ver las versiones y `npx wrangler rollback` para volver a
  la anterior.
- **Cambiar la clave de Resend:** creá una nueva en Resend, `npx wrangler secret put RESEND_API_KEY` y borrá la
  vieja en Resend.
- **Uso del plan gratis:** panel de Cloudflare → Workers & Pages → **Usage** (pedidos del día contra 100.000), y en
  Resend → **Emails**.
- **Cambios en las clases de Durable Objects:** si alguna vez se renombra o agrega una clase, hay que sumar una
  migración nueva en `wrangler.toml` (`v3`…). Nunca editar ni borrar las existentes.

---

## 14. Problemas frecuentes

| Problema | Causa probable y solución |
|---|---|
| opensoma → Mobile dice **"Esta versión de opensoma no tiene el puente de opensoma configurado"** | `opensomaPuente` vacío en `desktop/package.json`. Completalo o usá un puente propio |
| **"No se pudo mandar el email"** o "falta RESEND_API_KEY" | No se cargó la clave: `npx wrangler secret put RESEND_API_KEY` |
| El email **no llega** | Mirá en spam. Sin dominio verificado, Resend solo manda al email de la cuenta de Resend. En Resend → **Emails** se ve si salió y por qué falló |
| **"Pediste muchos códigos"** | Límite de 5 envíos por hora por email: esperá |
| **"El código venció"** o **"Demasiados intentos"** | Pedí uno nuevo |
| **opensoma dice "Sin conexión · Se cortó la conexión con el puente"** y el celular no carga (en el log del puente: *Exceeded allowed duration in Durable Objects free tier*; por fuera, `error code: 1101`) | El puente se quedó sin el tiempo diario del plan gratis de Cloudflare. Pasaba con versiones viejas del puente, que dejaban despierta la conexión de cada opensoma todo el día. Publicá el puente nuevo (`npm run deploy` en `mobile/bridge`). El cupo vuelve a las 00:00 UTC (21:00 en Argentina); antes, solo con el plan pago de Workers |
| **"Secreto de la PC inválido"** | Esa PC ya se registró con otro secreto (por ejemplo, se copió `movil.json` de otra PC). Borrá `movil.json` en la carpeta de datos de opensoma: se crea otro id. Si `movil.json` no se puede descifrar (otra instalación, otro llavero en Linux), opensoma lo guarda solo como `movil.viejo-<fecha>.json` y arranca con una identidad nueva: hay que vincular de nuevo |
| La app dice **"La PC no está conectada"** | opensoma cerrado, la PC suspendida o sin internet. Abrí opensoma: se reconecta solo |
| La app no muestra **ninguna PC** después de entrar | En opensoma no se entró con el mismo email, o se cerró sesión. opensoma → Mobile → entrá → en la app tocá **Actualizar** |
| En la app, **"Tu sesión venció"** | Se cerró la sesión (o se borró la cuenta en el puente): volvé a entrar con el email |
| **Expo Go** muestra un error de `expo-notifications` | Versión vieja de la app. Las versiones actuales no cargan las notificaciones en Expo Go |
| No llegan **avisos push** | En Expo Go no hay en Android. Hace falta el APK (`eas build`) con las credenciales de FCM. En la app: **Más → Activar los avisos** dice qué falta |
| `npm run deploy` pide **login** | `npx wrangler login`. Verificá la cuenta con `npx wrangler whoami` |
| `npm run deploy` habla de **Durable Objects** o de un plan | Actualizá Wrangler (`npm install`). Los Durable Objects con SQLite están en el plan gratis |
| Las pruebas del puente fallan raro | Puede haber un puente de pruebas viejo prendido. En PowerShell: `Get-Process workerd \| Stop-Process` y repetí |

---

## 15. Pendientes

| Pendiente | Para qué | Quién |
|---|---|---|
| **Cargar la clave de Resend** | Que lleguen los códigos por email | Vos (`wrangler secret put`) |
| **Dominio propio** (ej. `opensoma.app`) | Que el código les llegue a todos los clientes y una dirección linda para el puente | Vos (compra), después lo configuramos |
| **Cuenta de Expo + APK** | Instalar la app sin Expo Go | Vos (cuenta), `eas build` |
| **Credenciales de FCM (Firebase)** | Avisos push en Android | Vos (proyecto de Firebase), se cargan en Expo |
| **Avisos en vez de preguntar** | El puente le avisa al celular cuando algo cambia, en vez de que la app pregunte cada pocos segundos: unas 10 veces menos pedidos | Desarrollo |
| **iOS** | La app para iPhone | Cuando haya una Mac |
