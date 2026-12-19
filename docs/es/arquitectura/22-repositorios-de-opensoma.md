# 22 · Repositorios de opensoma: lo de opensoma, aparte del trabajo

Lo que opensoma comparte entre las PCs de un proyecto (el backlog, los sprints, la retro, las decisiones, la memoria)
puede ir en un **repositorio de git propio**, aparte de donde está el trabajo. Este documento cuenta qué hay hecho,
cómo está armado y qué falta.

> **Estado:** primera parte de la etapa 1 del [plan](../../../planificacion/01-donde-se-guarda-el-trabajo.md). Está
> probado con pruebas automáticas y repositorios de git de verdad en carpetas; **falta probarlo contra servidores
> reales** (GitHub, GitLab, Bitbucket, Azure DevOps) y entre dos PCs de verdad.

## La idea, en pocas líneas

- Son **dos lugares**: el **repositorio de opensoma** (siempre git, siempre privado) y el **lugar del trabajo** (hoy
  el repositorio del proyecto, o una carpeta sin git).
- El repositorio de opensoma se **conecta en el inicio** de la app, antes de crear o abrir un proyecto. Cada proyecto
  **lo usa solo**, sin configurar nada; en su **Configuración** se ve a cuál fue, se cambia o se desconecta.
- En el lugar del trabajo **no queda nada de opensoma**.
- **Con una sola PC no cambia nada**: conectar un repositorio es opcional. Un proyecto que no lo conecta sigue
  compartiendo como antes, por su propio remoto ([18](18-propuesta-varias-oficinas.md)).

## Qué se guarda y dónde

| Qué | Dónde |
|-----|-------|
| Los repositorios conectados en esta PC (nombre y dirección, **sin claves**) | `~/.opensoma/repositorios.json` |
| Una copia local de cada uno, sin archivos de trabajo, donde se arman los commits | `~/.opensoma/repositorios/<id>.git` |
| La cuenta para entrar a cada uno, si la persona la cargó en opensoma (el usuario a la vista; la clave, **cifrada**) | `~/.opensoma/repositorios-claves.json` |
| A qué repositorio y a qué proyecto está conectada una carpeta | `<proyecto>/.opensoma/repositorio.json` |
| La lista de proyectos del repositorio | rama `opensoma/proyectos`, archivo `proyectos.json` |
| El backlog de un proyecto | rama `opensoma/<proyecto>/tablero` |
| La memoria compartida de un proyecto | rama `opensoma/<proyecto>/memoria` |
| El relevo de cada sesión publicada (su informe y su resumen; la rama con el trabajo va al repositorio del trabajo) | rama `opensoma/<proyecto>/sesiones/<id>` |

Son **ramas comunes**, no referencias propias: andan en cualquier servidor de git. En un repositorio caben muchos
proyectos; cada uno tiene su identidad (16 caracteres), la misma en todas las PCs.

## La prueba de conexión

Antes de conectar un repositorio, `probeRepo` lo prueba con datos que después borra. Son cinco pasos, en orden; si
uno falla, los siguientes no se hacen y el repositorio **no se conecta**:

| Paso | Qué comprueba |
|------|---------------|
| `llega` | Se llega al repositorio con la cuenta de git de la PC |
| `privado` | **No** se puede leer sin cuenta |
| `escribe` | Se puede subir una rama |
| `arbitra` | Una subida que no continúa lo que hay se **rechaza** (lo que evita que dos PCs se pisen) |
| `borra` | Se puede borrar la rama de prueba |

Conectar **no deja nada** en el repositorio. En uno **vacío** (recién creado) la prueba va en una referencia que no
es una rama (`refs/opensoma/prueba-…`): la primera rama que recibe un repositorio queda como la principal, y GitLab y
GitHub no dejan borrar la principal (visto con GitLab 19.6). Si el servidor no acepta esa referencia, se prueba con
una rama como en los demás.

## Con qué cuenta se entra

Por defecto, con la cuenta de git que ya tiene la PC. Si la PC no tiene una, al conectar se cargan **un usuario y una
clave de acceso** del servidor (`repos/credentials.mjs`):

- La prueba de conexión corre con esa cuenta (`withAccount`), y se guarda recién si dio bien.
- La clave se cifra con el almacén del sistema (`sealItems`), en un archivo aparte del de las demás claves: esas se
  les pasan a las herramientas de IA en cada sesión, y esta es solo para git.
- A git le llega **solo por el entorno de su proceso** (`gitAuthEnv`, que `gitRemote` suma en cada llamada): con
  `GIT_CONFIG_COUNT`… se le indica, para esa dirección y con su ruta (`useHttpPath`), un ayudante que contesta el
  usuario y la clave que están en otras dos variables. No se escribe en archivos, no va en la línea de comandos, no
  se toca la configuración de git de la PC ni su administrador de credenciales, y no vale para otro repositorio del
  mismo servidor.
- De la pantalla al motor la clave viaja por la entrada del proceso aparte (`input` de `queryAgents`), no por sus
  argumentos, y no vuelve a la pantalla.
- Vale para direcciones `https://`. Por ssh se entra con la llave de la PC.

### Iniciar sesión con el navegador (GitHub y GitLab)

La otra forma de entrar, igual en Windows, macOS y Linux (`repos/sign-in.mjs`). Es el «flujo de dispositivo» de OAuth
(RFC 8628): opensoma le pide un código al servidor, abre su página, la persona escribe ahí el código y acepta con su
cuenta, y el servidor le da un acceso a **esa PC**. No hay ningún servidor de opensoma en el medio ni clave secreta de
la aplicación: solo su identificador, que es público.

| | GitHub | GitLab |
|---|---|---|
| Cómo se registra opensoma | Como **GitHub App**, con «Enable Device Flow», permiso de **Contents** (leer y escribir) y **Metadata** (leer), y accesos de usuario que vencen | Como aplicación **no confidencial**, con «Device authorization grant» tildado (en las versiones nuevas es una casilla de cada aplicación y viene apagada; sin ella el servidor contesta `access_denied` y opensoma dice qué falta) y los permisos `read_user` y `write_repository` (GitLab 17.9 o posterior) |
| A qué llega el acceso | Solo a los repositorios donde el administrador **instaló** la aplicación y a los que la persona ya entra | A los proyectos a los que entra la persona (GitLab no deja acotarlo a uno) |
| Cuánto dura | 8 horas, y se renueva solo durante 6 meses | 2 horas, y se renueva solo |
| Usuario que recibe git | `x-access-token` | `oauth2` |

- **El registro** (`appFor`): el de github.com y gitlab.com viene con opensoma (`BUILT_IN`; mientras esté vacío se
  pide cargar uno). Para un servidor propio —GitHub Enterprise, GitLab instalado en la empresa— o si la empresa
  prefiere el suyo, quien administra carga en la app solo el identificador («Client ID») —si el servidor es GitHub o GitLab lo averigua opensoma pidiéndole un código de las dos maneras (`registerApp`)—, que queda
  en `~/.opensoma/repositorios-apps.json`. No es una clave.
  - Se carga **una vez por servidor**, no por repositorio: vale para todos los repositorios de ese servidor.
  - `registerApp` comprueba el identificador antes de guardarlo: si ningún tipo de servidor lo acepta, dice por qué
    y no guarda nada. Guardado, la pantalla sigue sola y abre el navegador para iniciar sesión.
  - Si pegan la **clave secreta** de la aplicación en vez del identificador (la de GitLab empieza con `gloas-`),
    opensoma lo dice, no la guarda y no la manda al servidor: nunca la usa.
  - Un registro que quedó con el tipo de servidor equivocado **se corrige solo** al iniciar sesión (`startSignIn`
    vuelve a averiguarlo si el servidor no contesta como se esperaba).
- **La página que se abre** tiene que ser del mismo servidor que el repositorio; si no, no se abre.
- **El acceso se guarda como la cuenta del repositorio** (`saveAccount` con su sesión): cifrado, junto con lo que
  sirve para renovarlo y cuándo vence. A git le llega igual que una clave de acceso.
- **Se renueva solo** (`refreshAccount`): al armar el entorno de git, una sesión a la que le quedan menos de cinco
  minutos se renueva antes, en un proceso aparte (`refresh-cli.mjs`). El proveedor cambia también lo que sirve para
  renovar, así que hay un candado entre procesos (`~/.opensoma/repositorios-claves.lock`). Sin red no se da por perdida.
- **Si el proveedor ya no la renueva** (la revocaron, o pasaron los meses) queda anotada como vencida: no se le pasa
  a git, el backlog avisa que hay que iniciar sesión de nuevo y lo que se hace mientras tanto queda en la cola de la
  PC, como sin conexión.
- **Cerrar sesión** borra el acceso de esa PC. Sacarle el permiso a opensoma del todo se hace en la cuenta del servidor.
- **Comprobado contra un servidor de verdad:** con un GitLab 19.6 propio (el de `planificacion/pruebas/gitlab-prueba/`)
  anduvo pedir el código, confirmar en el navegador, guardar la sesión y la prueba de conexión. Renovar la sesión,
  la revocación y GitHub siguen probados solo contra el servidor simulado de las pruebas.

### La invitación para las demás PCs

Para que el identificador de un servidor propio no haya que cargarlo en cada PC (`repos/invite.mjs`): la PC que ya
conectó el repositorio arma un código (**Invitar otra PC**) y la otra lo pega en el lugar de la dirección (se
reconoce con o sin el `opensoma:` del principio, que es fácil dejar afuera al copiarlo).

- Lleva la dirección, el nombre y, si el registro del servidor es propio, el tipo de servidor y su identificador.
- **No lleva ninguna clave, ninguna sesión ni el usuario**: la PC que lo recibe entra con su propia cuenta, y el
  repositorio se prueba igual antes de conectarlo. Por eso se puede mandar por cualquier lado.
- Al abrirlo (`openInvite`) se guarda el registro del servidor y se completa el formulario. Una dirección con una
  clave adentro o un tipo de servidor desconocido se rechazan.

## Siempre privado

- **Cómo se sabe:** se intenta leer **sin ninguna cuenta** (`anonymousRead`): sin la configuración de git de la
  persona ni del sistema, sin administrador de credenciales y sin nada que pueda contestar una clave. Si igual se
  lee, es público. Una dirección por ssh se prueba por https, que es por donde lee cualquiera.
- **Una carpeta** (local o de red) figura como «carpeta»: la protege quien da acceso a esa carpeta.
- **Se vuelve a mirar cada 6 horas** (`assertPrivate`, antes de subir). Si quedó público tira `OfflineError`: lo que
  se quería subir queda en la **cola de la PC**, igual que sin conexión, y las sesiones siguen. Cuando vuelve a ser
  privado, la cola se sube sola.
- **Sin red no se sabe:** vale lo último que se vio.
- **Una dirección con la clave escrita** (`https://usuario:clave@…`) se rechaza: no llega al archivo ni a la línea
  de comandos del proceso aparte.

## Conectar un proyecto

`linkProject(carpeta, repositorio, { project, name })`:

1. **Qué proyecto es:** el que se indica; si no, el que ya está anotado con el mismo repositorio de trabajo; si no,
   uno nuevo.
   La pantalla (`OpensomaRepo.tsx`, en **Configuración → Repositorio**, una pestaña propia) **no pide nada**: no
   hay lista de repositorios, ni «qué proyecto es», ni botón para conectar. Abrirla conecta el proyecto si todavía
   no lo estaba (`projectRepoAuto`) y muestra a cuál fue. Lo único que se puede hacer ahí es desconectar el
   proyecto a mano y volver a conectarlo; si todavía no se llegó al repositorio, dice por qué.
   **Se conecta solo** (`autoLink` en `opensoma-repos.mjs`). La regla entera, sin nada que configurar: si la PC
   tiene conectado un repositorio de opensoma, todo proyecto lo usa; si no tiene ninguno, comparte por su remoto de
   trabajo, como siempre. Antes había que conectar cada proyecto a mano, y sin ese paso el backlog seguía yendo al
   remoto del trabajo, callado (pasó en la primera prueba con tres PCs: el GitLab conectado y el backlog en GitHub).
   - Se conecta la primera vez que el proyecto **va a la red** por lo compartido (`sharedRef` con `network`); leer
     la copia de la PC no lo dispara.
   - Es el mismo proyecto en todas las PCs: el que ya está anotado con el mismo repositorio de trabajo; si el
     trabajo no está en un servidor, el que tiene el mismo nombre de carpeta.
   - Con más de un repositorio conectado va al que ya tiene anotado el proyecto y, si ninguno, al primero que se
     conectó.
   - Si no se llega al repositorio, **no se escribe en el del trabajo**: es un `OfflineError`, lo hecho queda en la
     cola de la PC y sube cuando vuelve (se reintenta como mucho una vez por minuto).
   - **Desconectar** en la Configuración queda anotado (`turnLinkOff` en `link.mjs`): ese proyecto no se vuelve a
     conectar solo.
2. **Lleva lo que ya había:** si el proyecto compartía su backlog o su memoria por su propio remoto
   (`refs/opensoma/tablero`, `refs/opensoma/memoria`) y en el repositorio de opensoma todavía no hay nada, los sube
   ahí con toda su historia.
3. Escribe `.opensoma/repositorio.json`.
4. **Deja el aviso de mudanza** en el remoto del trabajo (`refs/opensoma/mudado`, con el servidor y la ruta del
   repositorio de opensoma, el nombre del proyecto y quién lo conectó), solo si el proyecto ya compartía algo por ese
   remoto y el aviso todavía no está. En un proyecto que nunca compartió por ahí no se suma nada.

Desde ese momento `board/shared-ref.mjs` manda el backlog y la memoria de ese proyecto al repositorio de opensoma, y
`sharedProject` devuelve la identidad anotada ahí. Por eso un proyecto **sin remoto** (su trabajo no está en git)
también tiene backlog compartido.

### Las sesiones publicadas

Publicar una sesión (`run/relay.mjs`) sube dos cosas. La **rama** es trabajo: va siempre al remoto del proyecto. El
**relevo** (el informe y el resumen con el que otra PC la trae) es de opensoma: con el proyecto conectado va al
repositorio de opensoma, y antes de subirlo se comprueba que siga privado. Las que se publicaron antes de conectar
quedaron en el remoto del trabajo (`refs/opensoma/sesiones/…`): se siguen listando y se pueden traer.

### La PC que todavía no lo conectó

Una PC sin conectar sigue yendo al remoto del trabajo. Antes de leer o de subir, `ref-store.mjs` pregunta en el mismo
viaje a la red si está el aviso de mudanza. Si está, **no toca el backlog viejo** y tira `MovedError`, que es un
`OfflineError`: las pantallas muestran la última copia con el aviso de adónde se fue, lo que la persona o una sesión
hacen queda en la cola de la PC, y cuando esa PC conecta el repositorio en su inicio el proyecto pasa a usarlo solo
y la cola se sube al repositorio de opensoma. La
Configuración del proyecto lo muestra con `movedTo` de `projectRepoStatus` (lee la copia del aviso, sin ir a la red).

El aviso no se borra al desconectar una PC: las otras siguen en el repositorio de opensoma.

## Las piezas

| Archivo | Qué hace |
|---------|----------|
| `engine/src/board/ref-store.mjs` | Un archivo en una referencia de un remoto: bajar, cambiar y subir sin forzar |
| `engine/src/board/shared-ref.mjs` | Decide a qué repositorio va lo compartido de cada proyecto (`sharedRef`, `canShare`) |
| `engine/src/repos/opensoma-repos.mjs` | La lista de la PC, la prueba de conexión, si es privado, los proyectos, conectar una carpeta |
| `engine/src/repos/sign-in.mjs` y `refresh-cli.mjs` | Iniciar sesión con el navegador en GitHub y GitLab: el registro de la aplicación por servidor, pedir el código, esperar la confirmación, renovar y cerrar la sesión |
| `engine/src/repos/invite.mjs` | La invitación: el código sin claves que una PC le pasa a otra (`makeInvite`, `openInvite`) |
| `panel/src/home/SignIn.tsx` | La parte de la pantalla: el botón, el código a escribir y el registro propio de un servidor |
| `engine/src/repos/credentials.mjs` | La cuenta cargada en opensoma para cada repositorio: guardarla cifrada y pasársela a git por el entorno |
| `engine/src/repos/link.mjs` | El archivo `.opensoma/repositorio.json` (sin correr programas) y el formato del aviso de mudanza |
| `engine/src/lib/shared-project.mjs` | `sharedProject` (la identidad) y `workRepo` (el repositorio del trabajo) |
| `desktop/lib/agents.mjs` (`repositorios`), `desktop/main.cjs` (`studio:repositorios`), `desktop/preload.cjs` | El pedido desde el inicio, en un proceso aparte |
| `panel/src/home/ReposDialog.tsx` | El diálogo **Repositorio de opensoma…** (el inicio está hecho con lo del panel) |
| `panel/src/components/project/OpensomaRepo.tsx`, `panel/src/lib/fs/opensoma-repo-fs.ts`, `/api/project/repo` | La sección en Configuración del proyecto |

`/api/project/repo` **no está** en la lista de lo que puede pedir el celular ni otra PC.

Pruebas: `engine/test/opensoma-repos.test.mjs`, `engine/test/repo-credentials.test.mjs`.

## Lo que falta

- **Entrar desde la app**, lo que falta: iniciar sesión con el navegador (GitHub, GitLab…), generar una llave ssh, y
  cambiar o sacar la cuenta de un repositorio ya conectado sin quitarlo.
- **Un proyecto cuyo repositorio es público y no conectó uno de opensoma** sigue compartiendo por ahí. Falta
  decidir si se le pide uno privado.
- **Todas las PCs de un proyecto tienen que conectarlo.** Una que no lo hizo sigue escribiendo en el backlog viejo,
  y no hay aviso.
- **Sumar una oficina en un paso:** el equipo todavía no viaja por el repositorio de opensoma.
- **Cerrar el sprint fuera de GitHub** y con el trabajo en una carpeta.
- **Preguntarle al proveedor** si el repositorio es privado (hoy se comprueba leyendo sin cuenta, que vale para
  cualquier servidor pero no distingue «interno de la organización»).
- **Servidores con lectura anónima por `git://`:** no se detectan.
