# 11 · Seguridad y secretos

## Invariantes (no se negocian)

1. **Los secretos nunca van en archivos del proyecto, en git, en la línea de comandos ni en el chat.**
   Se cargan desde la app (Configuración → Claves) y se guardan cifrados en la carpeta del usuario.
2. **La configuración generada nunca lleva el valor de un secreto**, solo la referencia (`${NOTION_TOKEN}`); el valor
   llega por variable de entorno al proceso de la herramienta.
3. **Nada se ejecuta a través de un shell con texto armado a mano.** Siempre `spawn(exe, [args])`.
4. **El panel solo atiende pedidos de su propia interfaz** (`panel/src/proxy.ts` con las reglas de
   `panel/src/lib/request-guard.ts`): `Host` local (corta el DNS rebinding), `Origin` **igual al del panel, con su
   puerto**, y nada con `Sec-Fetch-Site` `cross-site` ni `same-site`. Que el origen sea «localhost» no alcanza: otra
   página servida en la misma máquina (el servidor de desarrollo del proyecto que arman los agentes) no puede lanzar
   sesiones ni pisar claves. Lo que no viene de un navegador (opensoma reenviando lo del celular) pasa; la única entrada
   entre sitios es la vuelta del login OAuth. Además, la API exige **una credencial por arranque**: opensoma genera un
   token al azar cada vez que levanta un panel (`startPanel` en `desktop/lib/server.cjs`), se lo pasa en
   `OPENSOMA_PANEL_TOKEN` y el panel rechaza con 403 lo que no lo traiga en `x-opensoma-token`. Así otro programa de
   la PC que encuentre el puerto no puede usarla. La ventana no conoce el token: se lo agrega el proceso principal a
   cada pedido que va a un panel suyo (`sendPanelTokens` en `main.cjs`, también para los marcos y lo que reenvía del
   celular), y nunca a otro lado. El panel lo lee una vez y lo **saca de su entorno** (`panel-token.ts`), para que
   no lo hereden las sesiones que lanza. Sin opensoma (el panel con `next dev`) no se exige.
5. **La ventana de opensoma no confía en lo que muestra** (`desktop/lib/links.cjs`): el panel se reconoce por su
   **origen exacto** (`sameOrigin`), no por cómo empieza la dirección —`http://127.0.0.1:52110.otro.com` empieza igual
   y es otro sitio: con la comparación floja se abría adentro como si fuera el panel y recibía lo que el panel puede
   pedirle a opensoma, hasta una terminal—; afuera solo se abren `http`, `https` y `mailto` (`opensOutside`: un `file:`
   o el protocolo de otro programa puede ejecutar cosas); y la ventana solo navega al panel y a sus pantallas propias
   (`isOwnScreen`).
6. **El celular solo puede lo que opensoma permite** (lista cerrada en `desktop/lib/mobile.cjs`).
7. **El equipo no toca el trabajo de la persona sin permiso** (rama / worktree / versiones propias; `assertCleanProject`).

## Secretos ([`src/lib/secrets.mjs`](../../../engine/src/lib/secrets.mjs))

| Sistema | Dónde | Cómo |
|---------|-------|------|
| Windows | `~/.opensoma/secrets.json` | Cifrado con **DPAPI** (CurrentUser): solo tu usuario de Windows lo descifra. Los valores viajan a PowerShell por la **entrada estándar**, nunca por argumentos |
| macOS | `~/.opensoma/secrets.json` | Cifrado con **AES-256-GCM** y una **clave maestra** al azar guardada en el **Llavero** (Keychain), con el programa `security` del sistema. **Sin probar en una Mac todavía.** |
| Linux | `~/.opensoma/secrets.json` | Igual, con la clave maestra en el **Secret Service** del escritorio (GNOME Keyring, KWallet), con `secret-tool` (paquete `libsecret-tools`). |
| Sin almacén (Linux sin escritorio o sin `secret-tool`) | `~/.opensoma/secrets.json` | Archivo con permisos `600` (como las claves de ssh). La pantalla Claves lo avisa y dice qué instalar; apenas hay almacén, lo guardado sin cifrar se cifra solo (`upgraded`). |

- Nombres: `SECRET_NAME = /^[A-Z_][A-Z0-9_]*$/`.
- `setSecret`, `deleteSecret`, `listSecrets` (sin valores), `hasSecret`, `loadSecrets`, `applySecrets` (los pone en
  `process.env` antes de lanzar agentes), `secretsNeededBy(team)` (qué `${VAR}` usa el equipo).
- Compatibilidad: lo que haya en `.opensoma/.env` del proyecto se sigue leyendo (lo guardado manda) y se puede migrar.
- En las pruebas (`NODE_TEST_CONTEXT`) nunca se toca el almacén real del usuario (ni el Llavero de quien las corre: el
  de macOS y Linux se prueba con uno de mentira, `useKeystoreForTests`).
- La clave maestra nunca va por la línea de comandos: `secret-tool` la lee de la entrada estándar y `security` se usa
  en su modo interactivo (`-i`). Si el almacén está bloqueado no se genera otra (se pisaría la buena y lo guardado
  quedaría ilegible): se avisa que hay que desbloquearlo. `secretsProtection()` dice cuál está en uso.

## OAuth de servidores MCP ([`src/lib/mcp-oauth.mjs`](../../../engine/src/lib/mcp-oauth.mjs))

Flujo estándar de MCP: descubrir el servidor de autorización → registro dinámico de cliente → login en el navegador
con PKCE (S256) → access + refresh token. Para Google (no deja registrar clientes solos) se usa un cliente OAuth
propio de la persona (`OWN_CLIENTS`; id y secreto en Claves).

- Tokens en `<proyecto>/.opensoma/oauth/<nombre>.json` (fuera de git); se renuevan solos antes de cada paso.
- **Van cifrados con el almacén del sistema, como las claves** (`sealItems` / `unsealItems` de `secrets.mjs`): el
  token de acceso, el de renovación, el secreto del cliente y el verificador del login quedan en `sealed` (en Windows,
  DPAPI de tu usuario; en macOS y Linux, AES-256-GCM con la clave maestra del Llavero o del Secret Service, igual que
  las claves; sin almacén, el archivo con permisos `600`). Lo que no es secreto (de qué
  servidor es, hasta cuándo vale, si se puede renovar) va a la vista: saber si está conectada no descifra nada. Antes
  iban en texto plano, al alcance de quien abriera la carpeta del proyecto, una copia o un zip. Un archivo de antes se
  sigue leyendo y queda cifrado la primera vez que se usa (`readPrivate` avisa `plain`).
- **Qué no cubre:** el cifrado es de tu usuario del sistema, así que un programa que corra como vos puede descifrarlo, y
  el agente recibe el token de acceso vigente en su entorno porque lo necesita para usar la integración.
- **A cada agente, solo las claves de sus integraciones** (`lib/secret-scope.mjs`): las claves y los accesos de las
  integraciones le llegan al agente por su entorno, y el motor los cargaba todos en cada paso, así que el agente de un
  rol veía también los de las integraciones de los demás. Ahora, al lanzar un paso o el chat con un rol, se sacan de su
  entorno los de las integraciones que ese rol no tiene (`secretsOutOfScope` → `dropEnv` → `withoutSecrets`); el
  entorno del motor no se toca, el rol siguiente las necesita. Solo en las herramientas que cargan los MCP por agente
  o por paso (`PER_AGENT_MCP`: Claude Code, Codex, Kiro): OpenCode y Cursor arrancan los servidores de todo el equipo
  y sin la clave de uno ajeno fallarían al conectar. No se tocan las claves de las propias herramientas ni las de los
  proveedores de modelos. El chat directo con una herramienta (sin rol) todavía las recibe todas.
- A los agentes les llega `Authorization: Bearer ${OPENSOMA_OAUTH_<NOMBRE>}` (`withOAuthHeader`, `oauthEnvVar`):
  la variable se completa al lanzar cada agente.
- Servicios que solo aceptan clientes de su lista (Figma): `auth: tool`. opensoma no se hace pasar por otro cliente
  (sería saltarse la regla del servicio): cada herramienta inicia sesión con su propio login y guarda el acceso ella
  misma ([`src/lib/mcp-tool-login.mjs`](../../../engine/src/lib/mcp-tool-login.mjs)).

## La cuenta de git de un repositorio de opensoma ([`src/repos/credentials.mjs`](../../../engine/src/repos/credentials.mjs))

El usuario y la clave de acceso que la persona carga para entrar a un repositorio de opensoma no van con las demás
claves (esas llegan a las herramientas de IA en cada sesión): se guardan en `~/.opensoma/repositorios-claves.json`,
la clave cifrada con el almacén del sistema. A git le llegan solo por el entorno de su proceso, para esa dirección y
nada más, sin tocar la configuración de git de la PC; de la pantalla al motor viajan por la entrada del proceso
aparte, nunca por la línea de comandos. El detalle está en [22](22-repositorios-de-opensoma.md).

Lo mismo vale para una **sesión iniciada con el navegador** en GitHub o GitLab (`src/repos/sign-in.mjs`): el acceso
y lo que sirve para renovarlo se guardan cifrados en ese archivo, vencen en horas y se renuevan solos. opensoma no
tiene clave secreta de aplicación ni servidor en el medio: el identificador de la aplicación es público, y el código
con el que espera la confirmación también se guarda cifrado mientras dura. Solo se abre en el navegador una página
del mismo servidor que el repositorio. Si alguien pega la clave secreta de la aplicación donde va el identificador
(la de GitLab empieza con `gloas-`), opensoma lo avisa y no la guarda ni la manda a ningún lado. Y conectar un
repositorio no deja nada adentro: lo que la prueba de conexión escribe, lo borra.

## Ejecución sin inyección ([`src/lib/spawn-safe.mjs`](../../../engine/src/lib/spawn-safe.mjs))

- POSIX: `spawn` directo, sin shell.
- Windows: los bins de npm son `.cmd` y Node solo los lanza vía `cmd.exe`. `spawn-safe` arma la línea escapando
  cada argumento (mismo criterio que cross-spawn, doble escape para `.cmd`), así un valor con `&`, `|`, `%` o comillas
  llega literal. Tiene pruebas propias (`test/spawn-safe.test.mjs`).
- Un comando escrito sin extensión (`docker`, `npx`) se busca como lo haría `cmd.exe`, en el PATH con PATHEXT
  (`resolveWinCommand`): si es un `.exe` se lanza directo y si es un `.cmd` o `.bat`, por `cmd.exe` con doble escape.
  Antes todo lo que no decía `.exe` iba por `cmd.exe` con doble escape, y a un `.exe` le llegaban los `^`
  (`docker: unknown command: docker ^run^`): la integración de SonarQube, que corre con `docker`, no conectaba.
- El prompt va en un archivo; a la herramienta solo se le pasa una orden corta (límite de 8191 caracteres de `cmd.exe`).

## Permisos de los agentes

- `access: read-only` se traduce a lo más restrictivo de cada herramienta (ver la tabla en [04](04-adaptadores-de-herramientas.md)).
- Cada paso recibe **solo** el tablero + los MCP de su rol (`--strict-mcp-config` en Claude, plugin del paso en
  Cursor, `--additional-mcp-config` en Copilot…).
- Topes: el de pasos de la sesión (`limits.max_steps`) y, en una sesión lanzada desde un frente del tablero del
  proyecto, el tope de consumo que una persona le puso al frente o a la PC (en tokens; en dólares los de antes).
  `limits.max_cost_usd` se sigue aceptando en el `team.yaml` pero ya no frena nada.

## Procesos en Windows

| Problema | Solución |
|----------|----------|
| Ventanas de consola que aparecen | `windowsHide: true` en todo `spawn` (da `CREATE_NO_WINDOW` cuando no se hereda stdio) |
| Cerrar opensoma mata la sesión (libuv mata a los hijos no separados con un *job object*) | Lanzador → **sitter**: el lanzador deja al sitter `detached` y termina; la sesión queda fuera del árbol del panel |
| Una sesión `detached` no tiene consola, y cada `node`/`git` que lanzan las herramientas abriría la suya | El **sitter** lanza la sesión con una **consola oculta** que heredan todos sus hijos (`panel/src/lib/fs/runs-fs.ts`: `ORPHAN_LAUNCHER`, `SITTER`) |
| Lanzar Node desde opensoma abre otra instancia de Electron | `ELECTRON_RUN_AS_NODE=1` |
| Parar una sesión | `taskkill /F /T /PID` (árbol completo) |

## Puente del celular

Solo se guardan hashes de secretos y tokens; códigos de un solo uso que vencen en 10 minutos con pocos intentos;
la PC se conecta hacia afuera (sin puertos abiertos). Ver [09](09-celular-y-puente.md).

- **Cada PC vinculada es un vínculo aparte:** el celular guarda un token por PC (cifrado en SecureStore). Desvincular
  una PC borra solo ese token; vincular de nuevo la misma PC reemplaza el token viejo y lo borra en el puente.
- **Otra PC tiene su propia lista cerrada, más corta que la del celular** (`allowedRemote` en
  `desktop/lib/mobile.cjs`): se vincula como visor (token propio, cifrado en `movil.json`), lee lo mismo que el celular
  y, según el **permiso** de quien pide (mirar, lanzar, aprobar, administrar), puede aprobar, pedir cambios, responder
  consultas, retomar, detener, dar una indicación, saltear una tarea y lanzar una orden. Lo decide la PC que recibe el
  pedido; el puente solo dice quién pide. Otra PC de la misma cuenta puede todo lo de esa lista; un miembro que ya no
  está en la organización, nada. Una PC no se vincula consigo misma, ni con una PC que no sea de su cuenta o de su
  organización.
- **Cifrado de punta a punta** (`desktop/lib/e2e.cjs`, `mobile/app/src/lib/e2e.ts`): lo que pide el celular u otra PC
  y lo que se le contesta va cifrado entre las dos puntas; el puente lo pasa sin leerlo y solo reparte claves
  públicas. La clave de cada dispositivo queda fija en la PC la primera vez; si después el puente informa otra, no se
  le contesta. Un dispositivo con clave no puede pedir sin cifrar, cada pedido lleva su hora y no se acepta dos veces.
  Los avisos (push) y los nombres de la PC y del proyecto no van cifrados.
- **Qué pantalla de opensoma puede pedir qué (IPC):** lo de Mobile es del panel del proyecto (`fromPanel`). El inicio de
  opensoma (`ui/home.html`, `fromHome`) solo puede ver el estado del puente, pedir el código QR, listar las otras PCs y
  leer algo de una (`studio:pisos`, `studio:piso-pedido`), elegir el idioma y pedir la ventanita de la Oficina
  (`studio:oficina-mini`): no desvincula, no cambia el puente ni la cuenta, no opera sesiones de otra PC ni toca la
  organización.
