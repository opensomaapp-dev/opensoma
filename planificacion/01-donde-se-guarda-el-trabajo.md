# Plan 1 — Dónde se guarda y se comparte el trabajo

**Estado:** versión 3 del plan. **En desarrollo:** la primera parte de la etapa 1 ya está hecha (ver «Avance del desarrollo»).
**Fecha:** 9 de diciembre de 2026.
**Sale de:** [la propuesta de áreas](00-propuesta-areas.md) y de tus respuestas a la versión 1 de este plan.

**Cómo dejar notas:** en las líneas `> NOTA:`.

---

## 0. Qué cambió en esta versión

Tus respuestas cambiaron el diseño de fondo. Las dejo acá para que quede registro:

| Lo que contestaste | Qué cambia en el plan |
|--------------------|-----------------------|
| «Dejá de pensar en un banco, siempre agnóstico» | Saqué toda mención a un tipo de empresa. El plan vale para cualquier organización y cualquier área |
| La organización define **varios** repositorios, y cada área o proyecto usa el suyo. Desarrollo puede usar git; un área de documentación comparte sus documentos en un drive | El lugar donde vive el trabajo se elige por área, y **no tiene que ser git** |
| Lo que opensoma necesita compartir (backlog, decisiones y demás) **siempre es git, sí o sí**. El trabajo puede estar en otro lado | Hay **dos lugares distintos**: el de opensoma (siempre git) y el del trabajo (el que la empresa quiera). Es el cambio más grande: ver el punto 3 |
| Las áreas no comparten el backlog. Se hablan por videollamada para consultarse | No hay pedidos ni backlog entre áreas. Entre áreas solo hay llamadas |
| Un área no toma el trabajo de otra. Si hace falta más gente, se suma una oficina con el mismo equipo y se le comparte el backlog | Sumar una PC a un área tiene que ser fácil y traer todo: el backlog, el equipo y el acceso al trabajo (punto 5.6) |
| Cuentas de prueba: solo las gratis. opensoma tiene que quedar preparado para probar otros a futuro | La etapa 0 usa solo servicios gratis, y la prueba de conexión queda dentro de la app para cualquier servidor nuevo |

**Versión 3** (tus dos notas sobre la versión 2):

| Lo que anotaste | Qué cambia en el plan |
|-----------------|-----------------------|
| Lo que opensoma comparte (backlog, decisiones y demás) es **siempre privado**, solo para la organización. Hay que estar preparados para GitLab o Bitbucket | Regla nueva: opensoma **no usa un repositorio público** para lo suyo. Lo comprueba al conectar y lo vuelve a comprobar cada tanto (punto 4.1 y 5.4). Además encontré un problema que ya existe hoy: ver 4.1 |
| El repositorio de opensoma se configura en la **pantalla de inicio**, antes de crear o abrir un proyecto. Los lugares del trabajo de cada área, en la **configuración de cada proyecto** | Son dos pantallas distintas, no una sección única (punto 5.2). Y cambia de dónde salen los proyectos: el inicio los puede listar desde el repositorio de opensoma (5.6) |

Siguen **sin contestar** las preguntas del final (la 2 y la 5 vienen de la versión 1).

> NOTA:

---

## Avance del desarrollo

**Rama:** `almacenes-opensoma`. **Última actualización:** 9 de diciembre de 2026.

### Lo que ya está desarrollado

Es la primera parte de la etapa 1. Cómo está hecho por dentro:
[doc 22](../docs/es/arquitectura/22-repositorios-de-opensoma.md).

| # | Qué | Punto del plan | Cómo lo probé yo |
|---|-----|----------------|------------------|
| D1 | **Conectar un repositorio de opensoma desde el inicio** (botón «Repositorio de opensoma…»): dirección, nombre, lista de conectados, quitar | 5.1, 5.2 | Pruebas automáticas del motor y de la app. **La pantalla no la abrí**: falta verla |
| D2 | **Prueba de conexión** antes de conectar: llega, es privado, escribe, dos PCs no se pisan, borra lo que usó | 5.4 | Automática, con repositorios de git de verdad en carpetas. También corrí el pedido que hace el inicio, de punta a punta, contra una carpeta |
| D3 | **Siempre privado**: uno público no se conecta; se vuelve a mirar cada 6 horas; si quedó público no se sube nada, queda en la cola de la PC y la sesión sigue | 4.1 | Automática. Además probé la lectura sin cuenta contra GitHub: detecta un repositorio público, por https y por ssh. Con un repositorio **privado de verdad** no lo probé |
| D4 | **Una dirección con la clave escrita se rechaza** y en el archivo de la PC no queda ninguna clave | 5.3 | Automática |
| D5 | **Elegir el repositorio en la Configuración del proyecto**: como proyecto nuevo o como uno que ya anotó otra PC; desconectar | 5.2 | Tipos, lint y textos en los dos idiomas. **La pantalla no la abrí** |
| D6 | **El backlog y la memoria van al repositorio de opensoma**; en el repositorio del trabajo no queda nada | 2, 3 | Automática, con dos oficinas |
| D7 | **La misma identidad del proyecto en todas las PCs**, anotada en el repositorio de opensoma | 5.5 | Automática |
| D8 | **Un proyecto sin git comparte su backlog** (no se le arma ningún repositorio a la carpeta) | 3 | Automática |
| D9 | **Al conectar, el backlog que ya se compartía se lleva solo** al repositorio nuevo, con su historia | 4.1 | Automática |
| D10 | **Los proyectos de hoy siguen igual** si no conectan nada | R8 | La tanda completa de pruebas del motor |

### Lo que salió de tus pruebas

| Fecha | Qué encontraste | Qué hice |
|-------|-----------------|----------|
| 9 de diciembre | P1: al conectar un repositorio privado de GitHub aparecía «Node.js v24.21.0» en rojo y no se conectaba | La conexión salía bien pero fallaba al borrar una carpeta temporal en Windows. Arreglado, y probado contra ese mismo repositorio: los cinco pasos dan bien y lo detecta como privado |
| 9 de diciembre | Faltaba que dijera que ya quedó conectado y que se validó que es privado | Al conectar ahora lo dice arriba de los pasos, y en la lista figura como «Privado» |

### Tus pruebas

Para probar hace falta un repositorio de git **privado y vacío** (por ejemplo en GitHub) al que la PC ya pueda entrar.

| # | Qué probar | Resultado | Notas |
|---|-----------|-----------|-------|
| P1 | Inicio → «Repositorio de opensoma…» → pegar la dirección del repositorio privado → «Probar y conectar». Tienen que salir los cinco pasos en verde y quedar en la lista | | |
| P2 | Lo mismo con un repositorio **público**. Tiene que frenar en «Es público» y no conectarlo | | |
| P3 | Lo mismo con una dirección que no existe, o a la que la PC no puede entrar. Tiene que decir que no llega | | |
| P4 | Abrir un proyecto → Configuración → «Repositorio de opensoma» → «Uno nuevo» + nombre → «Conectar este proyecto» | | |
| P5 | En ese proyecto, crear un ítem en el backlog (Pisos). Mirar en el servidor: tiene que aparecer en el repositorio de opensoma (rama `opensoma/…/tablero`) y **no** en el del trabajo | | |
| P6 | Conectar un proyecto que **ya tenía backlog** compartido. El backlog tiene que seguir ahí después de conectarlo | | |
| P7 | En una **segunda PC**: conectar el mismo repositorio en el inicio, abrir el mismo proyecto, y en Configuración elegir **ese proyecto** de la lista. Las dos PCs tienen que ver el mismo backlog | | |
| P8 | Un proyecto que es una **carpeta sin git**: conectarlo y crear un ítem | | |
| P9 | Volver **público** el repositorio en el servidor y esperar (o quitarlo y conectarlo de nuevo). No tiene que subir nada, y en Configuración tiene que avisar | | |
| P10 | Inicio → «Quitar» un repositorio. El proyecto que lo usaba tiene que avisar qué falta | | |
| P11 | La pantalla en **inglés** | | |
| P12 | Un proyecto que **no conecta nada** sigue compartiendo como antes | | |

> NOTA (lo que veas raro, o lo que quieras cambiar):

### Lo que quedó pendiente

| Qué | Por qué no lo hice todavía |
|-----|----------------------------|
| **Entrar desde la app** (inicio de sesión en GitHub, GitLab, etc., claves cifradas, llave SSH) — 5.3 | Es grande y toca seguridad. Por ahora se usa la cuenta de git que ya tiene la PC. Va en la próxima tanda |
| **Probar en servidores gratis** (etapa 0) | Necesita tus cuentas de GitLab, Bitbucket y Azure DevOps |
| **Sumar una oficina en un paso** (5.6): que el equipo viaje por el repositorio de opensoma | Antes tengo que comprobar cómo llegan hoy los equipos a una segunda PC |
| **Avisar a la PC que no conectó el repositorio**: hoy sigue escribiendo en el backlog viejo, sin aviso | Lo vi al desarrollar. Por ahora hay que conectarlo en todas las PCs |
| **Las sesiones publicadas** siguen dejando su resumen en el repositorio del trabajo | Es otra pieza (`relay.mjs`); la separo en la próxima tanda |
| **Preguntarle al proveedor si es privado** (4.1) | Hoy se comprueba leyendo sin cuenta, que vale para cualquier servidor. No distingue «interno de la organización», y no detecta lectura anónima por `git://` |
| **Cerrar el sprint fuera de GitHub** y con revisión en opensoma (5.7, etapa 2) | Depende de la pregunta 4 |
| **El trabajo en una carpeta o en la nube** (etapas 3 y 5): la lista del trabajo, entregar un ítem sin git | Depende de las preguntas 2, 3, 4 y 5, y arranca con un prototipo |
| **Varias áreas** (5.8, etapa 4) | Va en su propio plan |
| **Usuarios y permisos de cada lugar desde opensoma** (5.9, etapa 6) | Es lo último |
| **Un proyecto de hoy con repositorio público** | Depende de la pregunta 7 |

Las preguntas del punto 9 siguen abiertas. Para lo desarrollado tomé estas dos decisiones, que podés cambiar:

- En un repositorio de opensoma caben **varios proyectos**, cada uno con su backlog (pregunta 1).
- Una PC puede tener conectado **más de un repositorio** de opensoma (pregunta 6).

---

## 1. Qué hay hoy (comprobado en el código)

| Qué | Cómo está hoy | Dónde |
|-----|---------------|-------|
| Punto de encuentro | Todo lo compartido (backlog, sprints, memoria, costos, sesiones publicadas) viaja por el **remoto de git del proyecto**, mezclado con el trabajo, en referencias propias (`refs/opensoma/…`) | `engine/src/board/shared-ref.mjs`, `engine/src/run/relay.mjs` |
| Quién arbitra | Nadie: git rechaza la subida si otra PC subió antes, y la operación se vuelve a aplicar | `shared-ref.mjs` (`apply`) |
| Sin conexión | Lo que se hace sin conexión queda en una cola de la PC y se sube solo al volver | `engine/src/board/shared.mjs` |
| Entrar al repositorio | Con la cuenta de git que ya tenga la PC. opensoma no la configura | `shared-ref.mjs` |
| Saber que dos PCs tienen el mismo proyecto | Por la dirección del remoto del proyecto | `engine/src/lib/shared-project.mjs` |
| Cerrar el sprint | Sube la rama a cualquier git, pero el pull request se abre **solo en GitHub** | `engine/src/board/sprint.mjs` |
| Proyectos sin git | Guardan versiones propias en la carpeta, las tareas van de a una y **no se pueden compartir** con otra PC | `engine/src/run/workspace/` |
| Llamadas entre oficinas (Meet) | No pasan por el repositorio: van por la línea directa entre las PCs, cifradas | doc 19 |

> NOTA:

---

## 2. Las dos cosas que se guardan

Hasta ahora eran una sola. Desde este plan son dos:

| | **El repositorio de opensoma** | **El lugar del trabajo** |
|---|-------------------------------|--------------------------|
| Qué guarda | El backlog, los sprints, la retro, las decisiones, la memoria compartida, los costos, quién hizo qué, el equipo del área | Lo que el área produce: código, documentos, planillas, diseños, lo que sea |
| Dónde vive | **Siempre en git.** No se negocia | Donde el área quiera: git, una carpeta de red, un drive, la nube |
| Quién lo ve | Las oficinas de esa área | Quien la empresa decida, con sus propios permisos |
| Tamaño | Chico (texto) | Puede ser enorme |

> NOTA:

---

## 3. La decisión central

**Lo de opensoma va siempre en un repositorio de git propio de cada área. El trabajo va donde el área elija.**

Por qué queda mejor que la versión 1:

- **git arbitra lo que importa.** Que dos oficinas no se pisen depende de que git rechace una subida cuando otra
  llegó antes. Eso sigue igual, y ahora en un repositorio que es solo de opensoma.
- **El lugar del trabajo no necesita arbitrar nada.** Alcanza con que guarde y devuelva archivos. Por eso sirve
  casi cualquier cosa: una carpeta de red, un drive, un bucket.
- **En el lugar del trabajo no queda nada de opensoma.** Ya era una regla; ahora se cumple sola.
- **Desaparece un riesgo.** En la versión 1 había que averiguar si cada servidor aceptaba las referencias propias
  de opensoma. En un repositorio propio se usa una rama común, que anda en cualquier git.
- **Desaparece una pieza difícil.** Ya no hace falta un programa para que git hable con la nube.

### Cómo se evita que dos oficinas se pisen cuando el trabajo no está en git

En el repositorio de opensoma se guarda una **lista del trabajo**: cada archivo con su huella (un número que cambia
si el archivo cambia). El archivo en sí está en el lugar del trabajo.

1. Una oficina toma un ítem y baja los archivos a su disco. Trabaja ahí, nunca directo sobre el drive.
2. Al entregar, opensoma anota en git «este ítem cambió estos archivos, que estaban en esta versión».
3. Si otra oficina ya había cambiado alguno, **git rechaza la anotación**: se sabe en el momento, antes de pisar
   nada. Se le muestran las dos versiones a la persona, o se le devuelve a quien lo hizo.
4. Si no hubo choque, opensoma sube los archivos al lugar del trabajo.

Dos cosas más que salen de esto:

- **Alguien editó un archivo a mano en el drive**, por fuera de opensoma: la huella no coincide. opensoma lo toma
  como un cambio de una persona y no lo pisa.
- **El drive tarda en sincronizar** y a otra PC todavía no le llegó: la huella no coincide, opensoma espera. Si
  tarda mucho, le avisa a la persona; la sesión no se cae.

Esto es **diseño, no está probado**. Va con un prototipo antes de construir todo (etapa 3).

> NOTA:

---

## 4. Los lugares posibles

### 4.1 Para el repositorio de opensoma (siempre git)

Cualquier servidor de git sirve, porque se usa git común: GitHub, GitLab, Bitbucket, Azure DevOps, Gitea o Forgejo,
un servidor propio por SSH, o los servicios de git de la nube. La empresa da una dirección y una cuenta.

Para los proyectos de código que ya existen, el repositorio de opensoma puede seguir siendo **el mismo del
proyecto**, como hoy: no hay que migrar nada. Salvo que ese repositorio sea público (ver abajo).

**Siempre privado.** Lo que opensoma comparte es interno de la organización y nunca se publica:

- opensoma **no acepta un repositorio público** para lo suyo. Lo comprueba al conectar (5.4).
- Si opensoma crea el repositorio, lo crea privado.
- Lo vuelve a comprobar cada tanto, por si alguien lo hizo público después. Si pasa, **deja de subir** y le avisa a
  quien administra. Las sesiones siguen: lo nuevo queda en la cola de la PC, como cuando no hay conexión, y se
  sube cuando el repositorio vuelve a ser privado o se elige otro.
- Cómo se comprueba: en GitHub, GitLab, Bitbucket, Azure DevOps y Gitea, preguntándole al proveedor. En cualquier
  otro servidor, intentando leer **sin cuenta**: si deja, es público.

**Un problema que ya existe hoy.** Hoy el backlog viaja dentro del repositorio del proyecto. Si ese repositorio es
público (un proyecto de código abierto), el backlog y las decisiones **quedan a la vista de cualquiera** que sepa
dónde mirar. Es una deducción mía a partir de cómo funciona git; no lo probé contra un repositorio público. Con la
regla nueva se arregla: un proyecto con repositorio público guarda lo de opensoma en otro, privado.

### 4.2 Para el lugar del trabajo

| Tipo | Qué es | Cómo llega opensoma | Etapa |
|------|--------|---------------------|-------|
| **git** | Un repositorio (el mismo de opensoma u otro) | Como hoy: ramas, una rama por ítem, pedido de revisión al cerrar el sprint | 1 y 2 |
| **Una carpeta** | Cualquier carpeta que la PC vea: un servidor de archivos, o la carpeta de un drive que ya sincroniza la PC (Google Drive, OneDrive, Dropbox u otro) | Lee y escribe archivos. No necesita cuenta: usa lo que la PC ya tiene | 3 |
| **La nube directa** | Un bucket (Amazon S3, Google Cloud Storage, Azure Blob) o un drive por su API, sin programa instalado en la PC | Con las claves de esa nube, cargadas en la app | 5 |

**«Una carpeta» es el tipo más agnóstico:** cubre el servidor de archivos y cualquier drive con un solo desarrollo,
sin depender de ningún proveedor ni registrar opensoma en Google o Microsoft.

En la versión 1 recomendaba dejar afuera las carpetas sincronizadas, porque una PC podía pisar a otra sin aviso. Con
la lista del trabajo en git ese riesgo queda cubierto, así que **ahora sí las incluyo**.

> NOTA:

---

## 5. Lo que hay que construir

### 5.1 Los repositorios de la organización

- La organización puede tener **varios repositorios de opensoma** (uno por área) y **varios lugares de trabajo**,
  de cualquier tipo.
- El **repositorio de opensoma** se conecta en el inicio de la app. El **lugar del trabajo** se elige en cada
  proyecto (5.2).
- El lugar del trabajo de cada proyecto queda **anotado en el repositorio de opensoma**: así una PC nueva sabe
  dónde está el trabajo sin que nadie se lo cargue de nuevo.
- Las **claves no se comparten**: cada persona entra con su cuenta, en su PC.

> NOTA:

### 5.2 Las dos pantallas

Cada cosa se configura en su lugar:

**En el inicio de opensoma, antes de crear o abrir un proyecto: el repositorio de opensoma.**

1. **Elegir el servidor** (GitHub, GitLab, Bitbucket, Azure DevOps, Gitea, otro git), con su ícono.
2. **Dar la dirección**, o elegir de una lista donde el proveedor deja listar.
3. **Entrar** con la cuenta (5.3).
4. **Probar** (5.4): que llega, que es privado y que no deja que dos PCs se pisen.

Una vez conectado, el inicio muestra los proyectos que ya hay en ese repositorio, y los que se creen desde ahí
quedan anotados en él.

**En la configuración de cada proyecto: el lugar de su trabajo.**

1. **Elegir el tipo**: git, una carpeta, la nube.
2. **Dar la dirección** o elegir la carpeta.
3. **Entrar**, si hace falta.
4. **Probar**.

Sin comandos y sin editar archivos. En castellano y en inglés.

**Con una sola PC no cambia nada:** conectar un repositorio de opensoma es opcional. Quien no lo conecta trabaja
como hoy.

El inicio está por fuera del panel (`desktop/ui/home.html`), así que esa pantalla se hace ahí, con sus textos en
los dos idiomas donde corresponde (`desktop/ui/locales/en.json`).

> NOTA:

### 5.3 Las cuentas y las claves

Hoy opensoma depende de que la PC ya tenga git configurado. Eso no sirve para quien no es programador.

- **Proveedores con inicio de sesión** (GitHub, GitLab, Bitbucket, Azure DevOps): se entra desde opensoma, con el
  navegador. opensoma ya hace algo así para las integraciones (`engine/src/lib/mcp-oauth.mjs`).
- **Servidores propios**: una clave de acceso que se carga en la app, o una llave SSH que opensoma genera y muestra
  para registrarla en el servidor.
- **Una carpeta**: no pide nada; usa el acceso que la PC ya tiene.
- **La nube directa**: las claves de esa nube, cargadas en la app.
- Todo se guarda **cifrado**, como las demás claves (`engine/src/lib/secrets.mjs`). opensoma le pasa la clave a git
  en el momento, sin escribirla en archivos ni en la línea de comandos, y **sin tocar la configuración de git de
  la PC**.

> NOTA:

### 5.4 La prueba de conexión

Queda dentro de la app y sirve para **cualquier** servidor, también los que no probemos nosotros. Usa datos de
prueba que después borra.

Para el repositorio de opensoma:
1. ¿Llega? ¿Puede leer y escribir?
2. **¿Es privado?** Si es público, **no se puede usar**, y se dice así.
3. ¿Rechaza una subida cuando otra llegó antes? Si no, tampoco se puede usar.

Para el lugar del trabajo:
1. ¿Puede leer, escribir y borrar?
2. ¿Aguanta un archivo pesado?
3. Si es una carpeta sincronizada: ¿cuánto tarda en llegar un archivo a otra PC? (para saber cuánto esperar)

> NOTA:

### 5.5 Reconocer el mismo proyecto en todas las PCs

Hoy se reconoce por la dirección del remoto del proyecto. Con el trabajo en una carpeta eso no existe.

Cambio: cada proyecto tiene una **identidad anotada en el repositorio de opensoma** de su área. Todas las PCs leen
la misma. Los proyectos de hoy conservan la suya.

> NOTA:

### 5.6 Sumar una oficina a un área

Es tu forma de escalar: «pongo una PC nueva, le comparto el backlog y la pongo a trabajar». Tiene que ser un solo
paso para la persona:

1. En la PC nueva, en el inicio, conectar el repositorio de opensoma del área y elegir el proyecto de la lista.
2. opensoma baja lo del área: llegan el backlog, los sprints, la memoria y **el equipo**.
3. opensoma prepara el acceso al lugar del trabajo y avisa si a esa PC le falta algo (una cuenta, una carpeta, una
   herramienta de IA).
4. La PC ya puede tomar ítems.

Para eso **el equipo del área tiene que viajar por el repositorio de opensoma**, y cada PC conserva solo qué
herramienta usa cada rol (como ya hace el equipo scrum que viene con opensoma).

**A comprobar antes de diseñarlo:** cómo llegan hoy los equipos que no son el scrum a una segunda PC. Creo que se
importan a mano en cada una; no lo verifiqué.

> NOTA:

### 5.7 Cerrar el sprint según el lugar del trabajo

- **git con pedido de revisión** (GitHub, GitLab, Bitbucket, Azure DevOps, Gitea): opensoma lo abre con la API de
  cada uno. Deja de depender de la herramienta de GitHub instalada en la PC.
- **git sin pedido de revisión, carpeta o nube**: la revisión se hace **en opensoma**. La persona ve lo que trae
  el sprint, aprueba, y recién ahí opensoma lo publica en el lugar del trabajo.

Sigue valiendo la regla: nada se publica sin que una persona lo decida.

Mientras el sprint no se cierra, lo entregado por cada ítem espera en un **depósito aparte**, no en la carpeta
que usa la gente. Dónde está ese depósito es una pregunta del final.

> NOTA:

### 5.8 Entre áreas: solo llamadas

- Cada área tiene su repositorio de opensoma: una oficina de un área **no puede leer** el backlog de otra, porque
  no tiene acceso a ese repositorio. El aislamiento lo da el propio servidor de git de la empresa.
- Las áreas se consultan por **videollamada** (Meet), que ya no pasa por ningún repositorio.

**A comprobar:** que hoy Meet pueda llamar a una PC de la organización que no comparte ningún proyecto con la que
llama. La documentación habla de «las oficinas de un proyecto». El detalle va en el plan de áreas, no en este.

> NOTA:

### 5.9 Usuarios y permisos

Dos capas, separadas:

1. **Cada lugar decide quién entra**, con lo que la empresa ya usa (los permisos de su servidor de git, de su
   servidor de archivos, de su drive). opensoma nunca lo saltea: si tu cuenta solo puede leer, en opensoma solo
   podés mirar.
2. **opensoma decide qué puede hacer cada uno adentro** (mirar, lanzar, aprobar, administrar). Ya existe.

Más adelante (etapa 6): invitar personas y dar permisos **desde opensoma**, en los proveedores que lo permiten por
su API. En una carpeta o un drive, esos permisos los sigue dando la empresa; opensoma muestra qué le falta a cada
persona.

> NOTA:

---

## 6. Etapas

Cada etapa se usa y se prueba antes de empezar la siguiente. El tamaño es relativo.

### Etapa 0 — Probar en servidores gratis · chica

Sin código nuevo. Correr lo que ya existe (backlog compartido, dos subidas a la vez) contra un repositorio de
prueba en cada servicio gratis: **GitLab, Bitbucket y Azure DevOps** en sus planes sin costo.

- **Necesito de vos:** que crees esas cuentas y un repositorio vacío en cada una. Yo no creo cuentas ni cargo claves.
- **Listo cuando:** hay una tabla con qué anda y qué no en cada uno.

> NOTA:

### Etapa 1 — El repositorio de opensoma, separado y configurable · grande

Los repositorios de la organización (5.1), la pantalla guiada (5.2), las cuentas (5.3), la prueba de conexión (5.4)
y la identidad del proyecto (5.5). El trabajo sigue en git, como hoy.

- **Toca:** una carpeta nueva en el motor para los repositorios; `shared-ref.mjs`, `relay.mjs`, `shared-project.mjs`
  y `board/shared.mjs` (para que lo compartido pueda vivir en un repositorio distinto al del trabajo);
  `secrets.mjs`; el inicio de opensoma (`desktop/ui/home.html`, `desktop/lib/`) para conectar el repositorio de
  opensoma; la configuración de cada proyecto en el panel para el lugar del trabajo. Configurar repositorios
  **no** entra en lo que puede hacer el celular ni otra PC.
- **Pruebas:** dos PCs subiendo a la vez; un repositorio público se rechaza, y uno que se vuelve público deja de
  recibir subidas sin frenar las sesiones; una clave que nunca aparece en archivos ni en la línea de comandos; los
  proyectos de hoy siguen andando sin configurar nada.
- **Listo cuando:** una persona sin git configurado conecta un área a un servidor de git desde la app, y otra PC
  ve su backlog.

> NOTA:

### Etapa 2 — Sumar una oficina y cerrar el sprint en cualquier git · grande

Lo de 5.6 y la primera mitad de 5.7.

- **Toca:** `core-packs.mjs` y la instalación de equipos (para que el equipo viaje), `sprint.mjs`, `pr-review.mjs`,
  la pantalla de Pisos.
- **Listo cuando:** una PC nueva se suma a un área en un paso y toma un ítem; y se cierra un sprint en un servidor
  que no es GitHub.

> NOTA:

### Etapa 3 — El trabajo en una carpeta · grande

La lista del trabajo en git (punto 3), el tipo «una carpeta» (4.2) y la revisión dentro de opensoma (5.7). Es lo
que habilita a las áreas que no son de código.

- **Primero un prototipo** de la lista del trabajo con dos PCs y una carpeta, para confirmar el diseño.
- **Toca:** `engine/src/run/workspace/`, la entrega de un ítem (`project-task.mjs`), la integración
  (`integrate.mjs`), el cierre del sprint.
- **Listo cuando:** dos PCs trabajan sobre documentos en una carpeta de red y en una carpeta de un drive, con
  backlog y sprint, sin pisarse y sin que nadie vea git.

> NOTA:

### Etapa 4 — Varias áreas en la misma organización · va en su propio plan

El área como nivel, con sus personas y permisos. Depende de las etapas 1 a 3. Lo planifico aparte, en el
siguiente documento de esta carpeta.

> NOTA:

### Etapa 5 — La nube directa · mediana

Buckets y drives por su API, para PCs que no tienen la carpeta sincronizada. Ahora es mucho más simple que en la
versión 1: solo guardar y bajar archivos.

> NOTA:

### Etapa 6 — Usuarios y permisos de cada lugar desde opensoma · mediana

Lo último de 5.9.

> NOTA:

---

## 7. Riesgos de este plan

| # | Riesgo | Cómo se cubre |
|---|--------|---------------|
| R1 | La lista del trabajo en git no alcanza para evitar choques en una carpeta | Prototipo con dos PCs antes de construir (etapa 3). Si falla, se replantea antes de gastar más |
| R2 | Las claves quedan expuestas | Cifradas, pasadas a git en el momento, nunca en archivos, direcciones ni línea de comandos. Con su prueba |
| R3 | Un drive tarda en sincronizar, o sincroniza mal | La huella de cada archivo lo detecta; opensoma espera y, si tarda, avisa. Nunca trabaja con un archivo a medias |
| R4 | Alguien edita en el drive por fuera de opensoma | Se detecta por la huella y se toma como cambio de una persona; no se pisa |
| R5 | Dos oficinas cambian el mismo documento, que no se puede mezclar | Se sabe al entregar. Se muestran las dos versiones a la persona o se devuelve a quien lo hizo. El backlog ya evita la mayoría, porque cada ítem dice qué toca |
| R6 | Archivos pesados | No pasan por git: van directo al lugar del trabajo. En git queda solo la lista |
| R7 | Cada proveedor de git tiene su API para el pedido de revisión | Una pieza chica por proveedor; si falla, se sube la rama igual y la revisión se hace en opensoma |
| R8 | Los proyectos de hoy dejan de andar | Un proyecto con su remoto sigue igual, sin configurar nada. Con prueba desde la etapa 1 |
| R9 | Se construye de más | Cada etapa se usa antes de la siguiente; la nube directa va al final y solo si hace falta |
| R11 | El backlog o las decisiones quedan a la vista de gente de afuera | opensoma no usa un repositorio público para lo suyo: lo comprueba al conectar y cada tanto; si se vuelve público deja de subir y avisa (4.1) |
| R12 | Un servidor de git que no dice si un repositorio es público | Se comprueba intentando leer sin cuenta. Si tampoco se puede saber así, se le pregunta a quien administra y queda registrado quién lo confirmó |
| R10 | El historial de versiones de un documento | En una carpeta se guarda solo la última versión; las anteriores dependen del drive. Ver pregunta 3 |

> NOTA:

---

## 8. Lo que no se hace

- Un servidor de opensoma que guarde el trabajo de los clientes.
- Guardar lo de opensoma (backlog, decisiones) en algo que no sea git.
- Backlog o pedidos compartidos entre áreas.
- Que opensoma saltee los permisos de un lugar de la empresa.
- Edición del mismo archivo en tiempo real desde dos oficinas.

> NOTA:

---

## 9. Preguntas que necesito que contestes

1. **¿Un repositorio de opensoma por área, con un backlog por cada proyecto adentro?** Es lo que propongo. La otra
   opción es un solo backlog para toda el área.
   > NOTA:
2. **Carpetas sincronizadas (Google Drive, OneDrive, Dropbox): ¿las incluimos como «una carpeta»?** Ahora
   recomiendo que sí. Es lo que pediste para el área de documentación, y el riesgo que tenían queda cubierto.
   > NOTA:
3. **Versiones anteriores de un documento en una carpeta: ¿las guarda opensoma o alcanza con las del drive?**
   Guardarlas ocupa lugar; no guardarlas deja sin «volver atrás» a quien usa un servidor de archivos común.
   > NOTA:
4. **El depósito donde espera lo entregado hasta cerrar el sprint: ¿una carpeta aparte en el mismo lugar del
   trabajo?** Es lo que propongo; la gente no lo ve mezclado con sus documentos.
   > NOTA:
5. **La nube directa (etapa 5): ¿la dejamos al final?** Con «una carpeta» ya se llega a cualquier drive.
   > NOTA:
6. **¿Una PC puede tener conectado más de un repositorio de opensoma** (trabajar para más de un área)? Propongo
   que sí: el inicio muestra los proyectos agrupados por área.
   > NOTA:
7. **Un proyecto de hoy cuyo repositorio es público: ¿opensoma le pide un repositorio privado para lo suyo antes
   de seguir compartiendo?** Propongo que sí, avisando, sin frenar las sesiones.
   > NOTA:
8. **¿Arranco por la etapa 0 apenas tengas las cuentas, o primero planifico las áreas (etapa 4)?**
   > NOTA:

---

## 10. Fuentes de la investigación

- Amazon CodeCommit vuelve a estar disponible (noviembre de 2025):
  <https://aws.amazon.com/blogs/devops/aws-codecommit-returns-to-general-availability>
- Página de precios de CodeCommit, que dice que no acepta clientes nuevos (se contradice con la anterior; no pude
  confirmar cuál vale hoy): <https://aws.amazon.com/jp/codecommit/pricing/>
- Google Cloud Source Repositories, cerrado a clientes nuevos desde junio de 2024:
  <https://docs.cloud.google.com/source-repositories/docs/getting-support>
- Cómo git sube a referencias que no son ramas: <https://git-scm.com/docs/git-push.html>
- Repositorios dañados sobre SMB (reportes de usuarios, no una guía oficial). Es por lo que ya no se pone un
  repositorio dentro de una carpeta de red:
  <https://community.atlassian.com/questions/17026/source-tree-corrupts-git-index-file-on-smb-share>
