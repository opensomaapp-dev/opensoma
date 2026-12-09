# 08 · opensoma (app de escritorio, `desktop/`)

Electron (CommonJS `.cjs`). opensoma es la puerta de entrada para la persona: elige o crea un proyecto, levanta el
panel para ese proyecto y le suma lo que un navegador no puede (terminales reales, dictado, avisos del sistema,
conexión con el celular).

## Archivos

| Archivo | Qué hace |
|---------|----------|
| `main.cjs` | Proceso principal: ventana, menú, abrir proyecto, IPC (`ipcMain.handle("studio:…")`), avisos de sesiones, versión nueva del panel |
| `preload.cjs` | Expone `window.studio` al panel y a la pantalla de inicio (solo funciones puntuales vía `ipcRenderer.invoke`) |
| `ui/home.html`, `ui/loading.html`, `ui/studio.css` | Pantalla de inicio (tablero de todos los proyectos con filtros por período, proyecto y herramienta —se recuerdan en `localStorage`—: indicadores, una tarjeta por herramienta que al tocarla muestra su detalle de tokens y créditos, consumo por día apilado por proyecto o herramienta, reparto por herramienta y por proyecto, estadísticas —rendimiento por herramienta, composición de los tokens, sesiones por estado, llamadas y errores por día, mapa de actividad—, una tarjeta por proyecto con su sesión en curso —avance de sus tareas y quién trabaja ahora, actualizado cada 15 s mientras trabaja—; **Otros pisos**: las otras PCs de la cuenta de opensoma y sus sesiones trabajando, por `studio.pisos` (sin ninguna vinculada, la tarjeta igual se ve y dice cómo vincularlas) —tocar una abre la Oficina de un proyecto de esta PC con `?piso=…&proyecto=…&run=…`—; agentes y el por defecto con su modelo) y de carga. Los gráficos son SVG armados a mano (la pantalla no carga librerías). El botón **Vincular celular…** muestra el código QR sin abrir un proyecto: el inicio puede pedir `studio:movil-estado` y `studio:movil-qr` (`fromHome` en `main.cjs` revisa que el pedido venga de `ui/home.html`; lo demás de Mobile sigue siendo solo del panel) y opensoma dibuja el QR con la librería `qrcode` del panel, que viaja en el instalador |
| `ui/home.html` → `ui/home/` (sale de `panel/src/home/`) | **Cómo está hecho el inicio**: con lo mismo que el panel (React, TypeScript, Tailwind, sus componentes `ui/` y sus colores), pero como **página propia**: no la sirve Next, la abre Electron como archivo. `panel/scripts/build-home.mjs` la arma con esbuild y Tailwind en `desktop/ui/home/home.js` y `home.css` (carpeta que git ignora), y `ui/home.html` solo pone el idioma y el tema y la carga. Se arma sola: `npm run desktop` (`prestart`, solo si cambió algo de `panel/src/home/` o de lo que usa) y `npm run dist` / `dist:linux` (siempre, antes de `stage.cjs`); a mano, `npm run home` en `desktop/`. Sus textos van con `tr()` del panel y su inglés en `panel/messages/texts/en/home.json`. Lo de la app lo pide por `window.studio` (los tipos, en `panel/src/home/studio.ts`) |
| `lib/server.cjs` | Levanta el panel en un puerto libre de `127.0.0.1` y arma versiones nuevas |
| `lib/project-panels.cjs` | Hasta 2 paneles vivos (uno por proyecto), apaga el que queda sin uso 10 min |
| `lib/projects.cjs`, `lib/new-project.cjs` | Recientes (`studio.json` en la carpeta de datos de la app) y proyecto nuevo |
| `lib/terminals.cjs` | Terminales con `node-pty`: tomar el control de un paso, consola de una herramienta o de un rol, shell del editor |
| `lib/run-watch.cjs` | Mira `events.jsonl` de las sesiones y genera avisos (consulta de un agente, aprobación pendiente, sesión terminada, fallada, bloqueada o detenida, herramienta sin sesión o colgada, consumo muy alto, sin uso en las herramientas, y un paso sin novedades hace 10 min) |
| `lib/mobile.cjs` | Conexión con el puente: la lista cerrada del celular (`allowed()`) y la de otra PC, más corta y según el permiso (`allowedRemote()`); las otras PCs (`floors`, `floorRequest`), la organización, los avisos de que algo cambió y el cifrado de punta a punta de cada pedido (ver [09](09-celular-y-puente.md)) |
| `lib/mobile-identity.cjs` | La identidad de la PC ante el puente (`movil.json`); si el secreto no se puede descifrar, arranca con una nueva (ver [09](09-celular-y-puente.md)) |
| `lib/e2e.cjs` | Cifrado de punta a punta con el celular y las otras PCs (par de claves, cifrar y abrir, firma del QR, código de seguridad) |
| `lib/quota.cjs` | Las herramientas de esta PC sin cupo ahora (lee `limits.json`), para el estado que ven las otras PCs y el celular |
| `lib/links.cjs` | Qué direcciones son de confianza para la ventana: el panel por su origen exacto (`sameOrigin`), qué se abre afuera (`opensOutside`) y las pantallas propias (`isOwnScreen`). Ver [11](11-seguridad-y-secretos.md) |
| `lib/agents.cjs` + `lib/agents.mjs` | Estado de las herramientas, sus modelos y el resumen de los proyectos recientes (`proyectos` → `src/run/projects-overview.mjs`: consumo de 30 días, sesiones y tareas) **en un proceso hijo** (no traba la ventana) |
| `lib/dictation.cjs` | Dictado por voz del sistema: Windows (Win+H), macOS (`startDictation:`), Linux → mensaje |
| `lib/i18n.cjs`, `ui/i18n.js`, `ui/locales/en.json` | El idioma de opensoma por fuera del panel (menú, avisos, cargando): ver «Idioma» más abajo |
| `scripts/stage.cjs` | Compila el panel en modo «standalone» de Next (`OPENSOMA_STANDALONE=1`, en `panel/.next-instalador`) y prepara `build/opensoma` para los instaladores: `engine/` y `panel/` con su `server.js` y **solo los archivos de `node_modules` que usa al correr** (unos 6 mil archivos en vez de 51 mil: lo que hacía lenta la instalación en Windows). Suma lo que Next no ve (`EXTRA`: el QR, el diálogo de archivos; los complementos nativos con su paquete entero, por sus `.dll`) y al final **arranca ese panel y le pide cada pantalla**. Lo corren `npm run dist` (Windows) y `npm run dist:linux` (Linux: `.deb` y `.AppImage`, recompilando `node-pty` para Electron) |

## Consultas lentas del inicio

`lib/agents.cjs` → `cachedQuery(clave, consulta, { maxAgeMs })`: lo de `agents.mjs` que tarda (el estado de cada
herramienta, ~20 s) se recuerda en memoria y en disco (`~/.opensoma/cache/studio/`) y se devuelve al instante; pasado
`maxAgeMs` se renueva por detrás para la próxima vez. `studio:agentes-estado` lo usa (5 min) y le suma las
preferencias leídas al momento (la herramienta por defecto la elige la persona). `forgetQuery` lo olvida.
Iniciar sesión o cambiar de cuenta en una herramienta pasa por fuera de opensoma y no avisa: por eso el inicio, después
de pintar lo recordado, pide una revisión nueva con `{ fresh: true }` (espera la consulta y no usa lo guardado, ni la
cuenta que el motor recuerda de las herramientas lentas), y la repite cada vez que la ventana vuelve a tener el foco
(no más seguido que cada 20 s) y con el botón **Actualizar**.

## Cómo corre el panel

- Se lanza con **el mismo ejecutable de Electron como Node** (`ELECTRON_RUN_AS_NODE=1`): la persona no necesita
  Node instalado.
- En la app instalada, el `server.js` del panel «standalone» (`startPanel` le pasa el puerto y la dirección por `PORT` y `HOSTNAME`). Desde el código: `next start` si hay versión armada (rápido); si no, `next dev` mientras se arma en segundo plano.
- Variables que recibe: `SKILLFORGE_PROJECT_ROOT` (el proyecto), `OPENSOMA_STUDIO=1`, `OPENSOMA_LOCALE` (el idioma de
  la PC, para «El de la PC») y `OPENSOMA_PANEL_TOKEN` (la credencial de la API de ese arranque: ver
  [11](11-seguridad-y-secretos.md)). El puerto va como argumento (`-p <puerto> -H 127.0.0.1`).
- `startRoute(panelRoot)`: abre en `/home`; si el panel armado es anterior a esa pantalla, abre en `/sessions`.

## El PATH en macOS y Linux

Una app abierta desde el menú del escritorio no trae el PATH de la terminal: lo que el perfil agrega solo en
terminales interactivas (nvm y, con él, Node y todo lo instalado con `npm install -g`: Codex, OpenCode, Kilo Code…) no
está, y esas herramientas figuraban como «no instalada». Al arrancar, `lib/shell-path.cjs` le pregunta el PATH a la
terminal del usuario (`$SHELL -ilc`, sin frenar la ventana) y suma las carpetas que falten, más las conocidas por si
la terminal no contesta (`~/.local/bin`, la versión más nueva de nvm, npm, pnpm, volta, bun). Lo heredan el panel, las
sesiones y las consultas de herramientas; la marca `OPENSOMA_SHELL_PATH` les avisa que ya está hecho. El motor hace lo
mismo por su cuenta si corre sin opensoma (`refreshPathFromSystem` en `engine/src/lib/system-path.mjs`).

## Versión nueva del panel (sin cortar el trabajo)

Solo corriendo **desde el código**. La app instalada trae el panel armado y sin su código (`src`): `isPanelStale`
contesta que no y `updatePanelInBackground` no hace nada. (Antes la instalada se creía desactualizada, porque el
armado del instalador deja `public` y el motor con fecha más nueva que `.next`, y trataba de rearmar: en Linux, con la
carpeta de la app de solo lectura, eso hacía que ningún proyecto abriera.)

Cuando opensoma se actualiza (`isPanelStale`: el código es más nuevo que `.next/BUILD_ID`):

1. `buildPanel` arma en **`.next-nuevo`** sin tocar el `.next` en uso (con `SKILLFORGE_DIST=.next-nuevo` y
   `SKILLFORGE_SIN_TIPOS=1`); se lleva la caché de compilación renombrando la carpeta. Al terminar deja `LISTO`.
2. `main.cjs` avisa al panel (`studio:panel-nuevo`) → aviso "Hay una versión nueva del panel · Usar ahora"
   (`PanelUpdateNotice.tsx`). No hay cartel que bloquee.
3. "Usar ahora" (o el menú **Ver → Usar la versión nueva del panel**, o abrir opensoma de nuevo) → `useNewBuild`:
   apaga los paneles, renombra `.next` → `.next-viejo-<fecha>` y `.next-nuevo` → `.next` (instantáneo), y los
   vuelve a levantar. Lo viejo se borra en segundo plano.
4. **Borrar un armado** (`.next-nuevo` a medias, un `.next-viejo-*`) va siempre por `removeBuild` de `server.cjs`:
   Next deja en `<armado>/node_modules/` un acceso directo (en Windows, una unión) por cada paquete que no empaqueta
   (sharp, mammoth, exceljs, node-unrar-js, shiki), y dentro de Electron `fs.rm` recursivo **sigue** esas uniones y
   vacía los paquetes de verdad: el panel se queda sin ellos y el armado siguiente falla («Can't resolve 'sharp'»).
   `removeBuild` saca primero esos accesos, de a uno, y recién después borra lo demás.

> Por esto **nunca** hay que compilar sobre `panel/.next` mientras opensoma está abierto (ver [13](13-desarrollo-pruebas-y-convenciones.md)).

## Puente `window.studio` (preload)

| Función | Para qué |
|---------|----------|
| `terminal.*` | Abrir/escribir/redimensionar/cerrar terminales (tomar el control, consolas, shell del editor) |
| `movil.*` | Estado y vinculación del celular, cuenta, carpeta de proyectos |
| `pisos.{lista, pedir, operar, avisar, alCambiar}` | Las otras PCs de la cuenta y de la organización: la lista (`studio:pisos`), leer algo de una (`studio:piso-pedido`, `GET`; el panel y el inicio), pedirle que haga algo sobre una de sus sesiones (`studio:piso-operar`, solo el panel: lo de `allowedRemote`, según el permiso de quien pide), avisarles que algo cambió (`studio:piso-avisar`) y enterarse cuando otra avisa (`studio:piso-novedad`). Ver [09](09-celular-y-puente.md) |
| `organizacion.{ver, cambiar}` | La organización de la cuenta: verla, crearla, y sumar, cambiar o quitar miembros (`studio:organizacion`, `studio:organizacion-cambiar`; solo el panel) |
| `recent()`, `pick(title)`, `info(dir)`, `init(dir)`, `forget(dir)`, `version()` | Pantalla de inicio: recientes, elegir carpeta, estado de una carpeta, prepararla, sacarla de recientes y la versión de la app |
| `herramientas()` | Todo el catálogo de herramientas del motor, con su logo (`studio:herramientas`) |
| `oficinaMini(dir, runId)` | Solo el inicio: la dirección de la pantalla `/mini` de una sesión que trabaja en un proyecto reciente (`studio:oficina-mini`); opensoma levanta el panel de ese proyecto en segundo plano |
| `dictado()` | Dictado por voz del sistema |
| `agentesEstado()`, `modelos(tool)`, `agenteDefecto(tool, model)` | Pantalla de inicio: herramientas y agente por defecto (`~/.opensoma/preferencias.json`) |
| `proyectosResumen()`, `planes()` | Pantalla de inicio: resumen de cada proyecto (`projects-overview.mjs`, con lo que necesita tu atención y la eficiencia) y uso de los planes con su proyección (`usage.mjs`); los dos en el proceso aparte (`lib/agents.mjs`) |
| `open(dir, route?)` | Abre un proyecto; `route` (solo rutas del panel, `safeRoute`) lleva directo a una pantalla, ej. `/sessions/<sesión>` desde «Lo que necesita tu atención» |
| `panelNuevo.{hay, usar, onListo}` | Versión nueva del panel |
| `i18n`, `idioma(v)`, `idiomaCambiado()` | El idioma (y el elegido: `preference`) y su diccionario para las pantallas propias (el preload los pide al cargar, sincrónico: `studio:i18n`); elegirlo desde el inicio (`studio:idioma`, solo el inicio: lo guarda con `lib/i18n.cjs` → `setLanguage`, rearma el menú y vuelve a cargar lo que se ve; lo mismo hace **Ver → Idioma** del menú); avisar que el panel lo cambió (`studio:idioma-cambiado`: se rearma el menú) |

Agregar una función: `ipcMain.handle("studio:<nombre>", …)` en `main.cjs` → exponerla en `preload.cjs` → tiparla en
`panel/src/lib/studio.ts` → usarla en el panel con `window.studio?.…` (el panel tiene que andar sin opensoma).

## Idioma

opensoma usa el mismo idioma que el panel (Configuración → Apariencia → Idioma, en `~/.opensoma/preferencias.json`; con
«El de la PC», `app.getLocale()`). Por fuera del panel no hay next-intl: **el texto en castellano es la clave**.

- `ui/i18n.js` es el traductor; sirve al proceso principal (`require`) y a las pantallas (`<script src>`):
  `tr("Abrir carpeta…")`, con variables `tr("{n} en esta PC", { n })` y plurales ICU
  (`{n, plural, one {# proyecto} other {# proyectos}}`). `translateDom` traduce el HTML fijo de una pantalla (los
  textos y `title`, `aria-label`, `alt`, `placeholder`, `data-periodo`).
- `ui/locales/en.json`: castellano → inglés. Lo que no está se ve en castellano.
- El **inicio** es aparte: está hecho con lo del panel, así que usa su `tr()` (`panel/src/i18n/text.ts`) y su inglés
  está en `panel/messages/texts/en/home.json`. `ui/home.html` le pone el idioma en el `lang` de la página antes de
  cargarlo.
- `lib/i18n.cjs` lee la preferencia (otra vez con `studio:idioma-cambiado`) y le da `tr()` al menú y a los avisos de
  `run-watch.cjs` (los del celular salen de ahí: van en el idioma de la PC).
- Las pantallas reciben el idioma y el diccionario del preload (`window.studio.i18n`) y se dibujan ya traducidas;
  números y fechas, con `Intl` en ese idioma.
- `test/i18n.test.cjs` junta todos los `tr("…")` y el HTML fijo de las pantallas y revisa que `en.json` tenga
  exactamente esos, con las mismas variables. Por eso `tr()` va siempre con un texto fijo, nunca con una variable.
- Todavía en castellano: lo que viene armado del motor (los textos de «Lo que necesita tu atención», las notas e
  instrucciones del catálogo de herramientas) y los errores de los procesos. Es otra etapa.

## Reglas de procesos (Windows)

- Todo `spawn` de algo que no muestra ventana va con `windowsHide: true`.
- Lo que opensoma lanza con el ejecutable de Electron como Node lleva `ELECTRON_RUN_AS_NODE=1` (si no, abre otra
  instancia de la app). Lo mismo para el servidor MCP del tablero y `ollamaStatus`.
- Nada pesado en el proceso principal: consultas lentas (detectar herramientas, listar modelos) van a un proceso
  hijo (`agents.cjs`), si no la ventana se congela.
- Las sesiones las lanza el panel con el esquema *lanzador → sitter*: ver [11](11-seguridad-y-secretos.md#procesos-en-windows).

## Al cerrar: las sesiones que siguen trabajando

Una sesión corre en un proceso aparte y **sigue aunque se cierre opensoma** (también la que quedó esperando una
respuesta de la persona, que no termina nunca sola). Ese proceso trabaja adentro de la carpeta del proyecto, y en
Windows una carpeta en uso no se puede borrar ni mover: pasó en Aurora, donde la carpeta quedó trabada hasta
desinstalar opensoma (el desinstalador cierra esos procesos).

Por eso, al salir (`before-quit` en `main.cjs`), `lib/live-runs.cjs` mira las sesiones de los proyectos recientes que
están corriendo con su proceso vivo (`liveRuns`) y, si hay, pregunta una sola vez: **Dejarlas trabajando**,
**Detenerlas y salir** (`stopRuns`: cierra el árbol entero de cada una; quedan cortadas y se pueden retomar) o
**Cancelar**. Sin sesiones vivas no pregunta nada.

## Pruebas

`cd desktop && npm test` (`desktop/test/*.test.cjs`: panel-build, project-panels, run-watch, mobile, mobile-floors, mobile-identity, e2e, links, quota, shell-path, terminals, agents, dictation, new-project, studio, i18n).

Datos de la app (carpeta `userData` de Electron): `studio.json` (recientes, la carpeta de proyectos nuevos del celular
y si ya se mostró la bienvenida), `movil.json` (el puente propio, la identidad de la PC, la sesión de la cuenta, el par
de claves del cifrado, las claves fijas de cada dispositivo y los tokens de visor de otras PCs; lo secreto, cifrado con
el sistema), `logs/panel.log`. Si existe la carpeta de datos de cuando la app se llamaba «opensoma Studio» y la nueva
no tiene datos, se muda sola al arrancar.
