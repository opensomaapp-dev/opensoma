# Plan 1 — Dónde se guarda y se comparte el trabajo

**Estado:** versión 3 del plan. **En desarrollo:** hay 11 cambios hechos (C1 a C11) y casi todos esperan tus pruebas (ver «Avance del desarrollo»). El 9 y 10 de diciembre se probó por primera vez contra un GitLab de verdad: lo que salió de ahí está en «Lo que salió de probar con un GitLab de verdad».
**Fecha:** 10 de diciembre de 2026.
**Sale de:** [la propuesta de áreas](00-propuesta-areas.md) y de tus respuestas a la versión 1 de este plan.

**Cómo dejar notas:** en las líneas `> NOTA:`. **Cómo dejar el resultado de una prueba:** en las columnas **Resultado** y **Notas** de su tabla, y el resumen de cada cambio en su línea `> RESULTADO DE C…:`.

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

**Rama:** `almacenes-opensoma` (sin subir). **Última actualización:** 11 de diciembre de 2026.

**Cómo usar esta sección:** cada cambio tiene su tabla de pruebas. Poné el resultado en la columna **Resultado**
(anduvo / no anduvo) y lo que veas en **Notas**. Debajo de cada cambio hay una línea `> NOTA:` para lo que no entre
en la tabla.

**Para probar:** desde `D:\Workspaces\opensoma`, con el opensoma instalado cerrado, `npm run desktop`. Hace falta un
repositorio de git **privado y vacío** (por ejemplo en GitHub) al que la PC ya pueda entrar, y uno público cualquiera.
Para probar contra un servidor de empresa sin tener uno, está el GitLab local de [`gitlab-prueba`](pruebas/gitlab-prueba/README.md).

### Resumen

**Desarrollado:** 13 cambios, más los arreglos que salieron de probar con un GitLab de verdad y con tres PCs (abajo). Pruebas automáticas después del último cambio, la tanda completa en verde: motor 689, escritorio 73, panel 191.
**Tus pruebas:** 87 en total, **faltan 79 según lo anotado**. Varias de C11 y C2 ya las hiciste a medias con el GitLab local y no están anotadas: ver «Lo que vi en tus capturas».

| Cambio | Qué es | Estado | Pruebas | Faltan | Qué hace falta para probarlo |
|--------|--------|--------|---------|--------|------------------------------|
| C1 | Conectar un repositorio de opensoma desde el inicio | Hecho | 11 | **5** | Un repositorio privado y uno público, y uno privado **vacío** |
| C2 | Elegir el repositorio en la Configuración del proyecto | Hecho | 7 | **7** | Un proyecto y el repositorio de C1 |
| C3 | El backlog y la memoria van al repositorio de opensoma | Hecho | 6 | **6** | El proyecto conectado |
| C4 | Siempre privado | Hecho | 3 | **3** | Un repositorio público |
| C5 | El inicio muestra el estado en los botones (repositorio y celular) | Hecho | 6 | **4** | Nada |
| C6 | Elegir el tema del inicio | Hecho | 4 | **4** | Nada |
| C7 | El inicio, hecho con lo mismo que el resto de la interfaz | Hecho | 9 | **9** | Nada |
| C8 | Avisar a la PC que todavía no conectó el repositorio | Hecho | 5 | **5** | Dos PCs con el mismo proyecto |
| C9 | Las sesiones publicadas dejan su resumen en el repositorio de opensoma | Hecho | 3 | **3** | Dos PCs con el proyecto conectado |
| C10 | Entrar con usuario y clave de acceso cargados en la app | Hecho | 8 | **8** | Una clave de acceso del servidor |
| C11 | Iniciar sesión con el navegador en GitHub y en GitLab, y la invitación | Hecho | 14 | **14** | El GitLab local, o el identificador de la GitHub App |
| C12 | **Cada proyecto usa solo el repositorio de opensoma de la PC** (sin configurar nada) | Hecho | 8 | **8** | Un repositorio conectado y un proyecto; para dos de ellas, dos PCs |
| C13 | Avisar antes de sumar una propuesta que repite el backlog | Hecho | 3 | **3** | Un backlog con ítems y una segunda propuesta |

**En qué orden probar** (cada tanda usa lo que dejó la anterior):

1. **Con una sola PC:** C5, C6 y C7 (el inicio), y lo que falta de C1 (C1.7 a C1.10).
2. **Con un proyecto:** C12 (que se conecte solo), y después C2, C3 y C4.
3. **Entrar desde la app:** C10 (con una clave de acceso) y C11. Para C11 con GitLab está el servidor local de
   [`gitlab-prueba`](pruebas/gitlab-prueba/README.md); para GitHub hace falta registrar la aplicación (pregunta D).
4. **Con dos PCs:** C12.4 y C12.5, C8, C9 y C13. Para hacerlo con el GitLab local, ver «Con dos PCs» en su [README](pruebas/gitlab-prueba/README.md).

**Registro de tandas de prueba** (una fila cada vez que te sentás a probar):

| Fecha | Qué probé (C…) | Con qué (PC, sistema, servidor) | Resultado | Comentarios |
|-------|----------------|---------------------------------|-----------|-------------|
| | | | | |
| | | | | |
| | | | | |
| | | | | |

> NOTA:

### Lo que salió de probar con un GitLab de verdad (9 y 10 de diciembre)

Primera vez que el inicio de sesión corrió contra un servidor real (GitLab 19.6 en Docker). **Anduvo** pedir el
código, confirmar en el navegador, guardar la sesión y la prueba de conexión. En el camino aparecieron estas fallas,
todas arregladas:

| Qué pasó | Qué se decidió | Commit |
|----------|----------------|--------|
| Había que elegir si el servidor era GitHub o GitLab, y el desplegable venía en GitHub: quedó mal guardado | **No se pregunta más.** opensoma lo averigua pidiéndole un código al servidor de las dos maneras, y de paso comprueba el identificador antes de guardarlo | `4531b07` |
| Un registro ya guardado con el tipo equivocado daba un «404» | **Se corrige solo** al iniciar sesión | `f5b50b9` |
| GitLab rechazaba el pedido: en las versiones nuevas cada aplicación trae apagado «Device authorization grant» | opensoma **dice qué casilla falta**. Los instructivos ya la incluyen | `f5b50b9` |
| Después de guardar el identificador había que tocar otro botón, y cambiar un registro decía «todavía no está registrado» | Al guardar **sigue solo** y abre el navegador; el texto de cambiar dice lo que es | `402e809` |
| En un repositorio vacío la rama de la prueba quedaba como la principal y GitLab no la dejaba borrar: quedó `prueba.txt` | **Conectar no deja nada en el repositorio.** En uno vacío la prueba va en una referencia que no es una rama | `16d1624`, `d85ce75` |
| Se pegó la clave secreta de la aplicación (`gloas-…`) en vez del identificador | opensoma **lo dice**, no la guarda y no la manda a ningún lado | `c7e5115` |
| Conectar el proyecto pedía elegir repositorio, «qué proyecto es» y un nombre | **Un botón.** No se pregunta lo que no hay que elegir y el nombre viene puesto. ~~No se hace solo~~ **Cambiado el 11 de diciembre: se hace solo (C12)** | `21e8c35`, `ec24e33` |

**Decisiones que quedan de esto:**

- El identificador de un servidor propio se carga **una vez por servidor** (no por repositorio) y en **una sola PC**:
  a las demás les llega con la invitación.
- La persona **nunca elige** el tipo de servidor.
- opensoma **nunca usa** la clave secreta de la aplicación, y si la recibe por error no sale de la PC.
- Conectar un repositorio **no escribe nada** que quede: ni ramas ni archivos de ejemplo.
- Registrar la aplicación en el servidor es trabajo del **administrador**, una vez. El usuario común solo ve el botón,
  el código y aceptar.

**Lo que sigue sin comprobarse contra un servidor de verdad:**

- Que la sesión se **renueve sola** a las 2 horas (C11.7) y que la **revocación** avise (C11.8).
- Que GitLab acepte la referencia que no es una rama en un repositorio **vacío** (C1.11). Cuando lo quise probar el
  contenedor estaba apagado. Si no la acepta, opensoma prueba con una rama y volvería a quedar la rama suelta.
- Todo lo de **dos PCs** y lo de **GitHub**.
- Las pantallas nuevas (el registro sin desplegable, el proyecto con un botón): pasan tipos, lint y pruebas, pero no
  las abrí.

**Lo que vi en tus capturas** (no son veredictos: anotalos vos en las tablas):

- C11.1: pidió el identificador. C11.6: se abrió el navegador, entraste como `root` y **Probar y conectar** llegó
  hasta el último paso (falló el de borrar, ya arreglado). Después dijiste que conectó.
- C2.2: llegaste a la pantalla de conectar el proyecto (la versión de antes de simplificarla).
- En tu repositorio `aurora` quedó la rama `opensoma/prueba-00425ea3` con `prueba.txt`, de antes del arreglo. No se
  borra sola: cambiá la rama principal en GitLab y borrala, o creá el proyecto de nuevo.

> NOTA:

### Lo que salió de la primera prueba con tres PCs (10 y 11 de diciembre)

Dos oficinas en Windows y una en Linux sobre `wa-banking-channel`: el código en GitHub y un GitLab en un servidor de
la red para lo de opensoma. **Anduvo** lo central: cada PC tomó un ítem distinto del sprint sin pisarse, y el gasto de
cada una se vio en las otras. Y aparecieron estas fallas:

| Qué pasó | Qué se decidió | Commit |
|----------|----------------|--------|
| El inicio quedaba **en blanco** al pegar una invitación | Dos causas. La invitación pegada sin el «opensoma:» del principio se tomaba como una dirección; y el inicio se caía entero cuando otra PC de la cuenta tenía agentes trabajando (quién trabaja llega como rol, herramienta y tarea, y se lo trataba como una lista de nombres). Además **el inicio ya no puede quedar en blanco**: si una pantalla falla, dice qué falló y ofrece volver a cargar | `f0329ff`, `2c0d604`, `274ae68` |
| «Sesión iniciada» en verde al lado de un «No se conectó» en rojo | El rojo era de la prueba de antes de iniciar sesión. Al iniciar sesión **se borra el resultado anterior y opensoma prueba y conecta solo** | `03189aa` |
| **El backlog seguía en GitHub** aunque el GitLab estaba conectado en la PC | Conectar el repositorio en el inicio no hacía que los proyectos lo usaran: faltaba un paso por proyecto, que nadie pedía. **Ahora cada proyecto lo usa solo** (C12). Un aviso con botón que hice primero se descartó: no tiene que haber nada que tocar | `b486439` (descartado), `ec24e33` |
| **El backlog quedó duplicado**: 17 historias, 34 ítems | Dos PCs planificaron el mismo pedido y cada una sumó su propuesta (a las 02:36 y a las 21:12 del 10 de diciembre). opensoma no comparaba nada. **Ahora avisa antes de sumar** y marca lo repetido (C13). Falta la otra mitad: que el equipo Scrum mire el backlog que ya hay antes de proponer | `703ac3e` |
| Los textos de Pisos decían que hacía falta un «repositorio remoto» | Corregidos en el panel y en el celular (que además dice «backlog» y no «tablero») | `fa0cc56` |

**Decisiones que quedan de esto:**

- **Conectar opensoma a un repositorio de la compañía alcanza.** Todos los proyectos de esa PC lo usan sin configurar
  nada. Sin ninguno conectado, cada proyecto comparte por su repositorio de trabajo. Con una sola PC y nada conectado,
  no se comparte nada y no hay edificio.
- **La app del celular no necesitó cambios** para los repositorios de opensoma: todo se lo pide a la PC. Solo textos.
- Un pedido **se planifica en una sola PC**.

**Lo que sigue sin comprobarse de verdad:**

- **C12 con el GitLab y las tres PCs**: está probado con git de verdad y dos oficinas, pero en carpetas de prueba. En
  especial, llevar al GitLab un backlog que ya está en uso y con sesiones corriendo.
- La pantalla del aviso de C13: no la abrí.
- En el backlog de `wa-banking-channel` siguen los 17 ítems repetidos (P-18 a P-34): se borran con el tachito, de a
  uno. No hay todavía cómo deshacer una propuesta entera.

**Pendiente que salió de esta prueba** (sin número todavía):

- Que el equipo Scrum reciba el backlog que ya existe y proponga solo lo que falta.
- Deshacer una propuesta sumada por error (quitar de una vez los ítems que entraron juntos y nadie empezó).

> NOTA:

**Pendiente de desarrollar:** está en «Lo que falta desarrollar» (F1 a F12) y en la tabla de seguridad (S1 a S11),
más abajo. Lo próximo es el paso 2 de ese orden.

Cómo está hecho por dentro: [doc 22](../docs/es/arquitectura/22-repositorios-de-opensoma.md).

---

### C1 — Conectar un repositorio de opensoma desde el inicio

**Qué se desarrolló** (puntos 5.1, 5.2 y 5.4 del plan; commits `17f9770`, `4b052d7`):

- En el inicio, el botón **Repositorio de opensoma…** abre un diálogo con los repositorios conectados en la PC y un
  formulario para conectar uno (dirección y nombre).
- Antes de conectar lo **prueba**, en cinco pasos: llega, es privado, escribe, dos PCs no se pisan, borra lo que usó.
- **Conectar no deja nada en el repositorio** (10 de diciembre, `d85ce75`): en uno vacío la prueba va en una
  referencia que no es una rama, para que no quede como la principal.
  Si uno falla, no lo conecta y dice cuál.
- Al conectar dice que quedó conectado y que se comprobó que es privado.
- Se puede **quitar** de la PC (no borra nada en el servidor).
- De cada repositorio conectado muestra los proyectos que ya tiene anotados.
- Una dirección con la clave escrita (`https://usuario:clave@…`) se rechaza, y en el archivo de la PC no queda
  ninguna clave.
- Se entra con la cuenta de git que ya tiene la PC.

**Cómo lo probé yo:** pruebas automáticas con repositorios de git de verdad en carpetas. Además corrí el pedido que
hace la pantalla contra tu repositorio privado de GitHub: los cinco pasos dan bien.

**Lo que ya salió de tus pruebas:**

| Qué encontraste | Qué hice |
|-----------------|----------|
| Al conectar aparecía «Node.js v24.21.0» en rojo y no se conectaba | La conexión salía bien pero fallaba al borrar una carpeta temporal en Windows. Arreglado |
| Faltaba que dijera que ya quedó conectado y que se validó que es privado | Ahora lo dice arriba de los pasos, y en la lista figura como «Privado» |
| Los avisos tienen que verse más profesionales, con colores de bien, cuidado y error (C1.2 a C1.5) | El resultado de la prueba ahora es una alerta con ícono y color: verde si conectó, ámbar si el repositorio es público, rojo si falló. Cada paso lleva su ícono verde o rojo. Las ventanas del sistema («¿Quitar…?», los errores, «¿La preparo?» al abrir una carpeta) pasaron a ser ventanitas propias de opensoma, con el mismo código de colores |
| El botón **Listo** no tiene que estar habilitado hasta que la conexión se probó y dio todo bien | **Listo** arranca deshabilitado y se habilita cuando una prueba da bien. Mientras tanto el botón principal es **Probar y conectar**. Sumé **Cerrar** para salir sin conectar nada (si no, no había cómo cerrar el diálogo) |

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C1.1 | Pegar la dirección del repositorio privado → **Probar y conectar** | Cinco pasos en verde, el mensaje de que quedó conectado y es privado, y aparece en la lista | Anduvo | |
| C1.2 | Lo mismo con un repositorio **público** | Frena en «Es público» y no lo conecta | Anduvo | Mejorar los avisos y el botón Listo → hecho, ver C1.7 a C1.10 |
| C1.3 | Una dirección que no existe | Dice que no se pudo llegar | Anduvo | Ídem |
| C1.4 | Una dirección con la clave escrita (`https://usuario:clave@github.com/…`, con una clave inventada) | La rechaza y pide sacarla | Anduvo | Ídem |
| C1.5 | **Quitar** el repositorio y volver a conectarlo | Pide confirmar, sale de la lista, y se puede conectar de nuevo | Anduvo | Ídem |
| C1.6 | Cuánto tarda **Probar y conectar** | Anotá los segundos | Aprobado | |
| C1.7 | **Nueva.** Conectar el privado, el público y una dirección que no existe, uno después del otro | Alerta **verde** al conectar, **ámbar** con el público, **roja** con la que no existe. Los pasos con su ícono verde o rojo | | |
| C1.8 | **Nueva.** Abrir el diálogo y mirar **Listo**. Probar una dirección que falla. Después conectar una que anda | **Listo** deshabilitado al abrir y después de la falla; se habilita cuando conecta. **Cerrar** anda siempre | | |
| C1.9 | **Nueva.** **Quitar** un repositorio | La pregunta sale en una ventanita de opensoma (ámbar), no en la del sistema. Al aceptar, alerta verde de que se quitó | | |
| C1.10 | **Nueva.** Las alertas y la ventanita en tema **Claro**, y en **inglés** | Se leen bien y están traducidas | | |
| C1.11 | **Nueva.** Conectar un repositorio privado **vacío** (recién creado, sin README) y mirarlo en el servidor | Los cinco pasos dan bien y el repositorio **sigue vacío**: ni ramas ni archivos | | |

> RESULTADO DE C1 (todo bien / con fallas / sin probar):

> NOTA:

---

### C2 — Elegir el repositorio en la Configuración del proyecto

**Qué se desarrolló** (puntos 5.2 y 5.5; commit `17f9770`):

- En **Configuración** de cada proyecto, la sección **Repositorio de opensoma**.
- Si la PC no tiene ninguno conectado, explica que se conecta desde el inicio.
- Se elige el repositorio y **qué proyecto es**: uno nuevo (con su nombre) o uno que ya anotó otra PC.
- **Simplificado el 10 de diciembre** (`21e8c35`): con un solo repositorio no se pregunta cuál, si ninguna PC anotó
  un proyecto no se pregunta cuál es, el nombre viene puesto y en las demás PCs queda elegido el mismo proyecto.
- Cada proyecto queda con una **identidad** anotada en el repositorio, la misma en todas las PCs.
- Se puede **desconectar** (no borra nada del repositorio).
- Avisa si el repositorio ya no está conectado en la PC, o si quedó público.
- **Desde el 11 de diciembre esta pantalla ya no hace falta para empezar** (C12): el proyecto se conecta solo. Queda
  para ver a cuál fue o desconectarlo. Las pruebas de abajo siguen valiendo para eso.
- **Desde el 13 de diciembre la pantalla no pide nada** (lo pediste al probar: seguía mostrando «Qué proyecto es» y
  el botón «Conectar este proyecto», y estaba dentro de Apariencia). Ahora está en su pestaña, **Configuración →
  Repositorio**; abrirla conecta el proyecto sola y muestra a cuál fue. Solo quedan «Desconectar este proyecto» y
  «Volver a conectarlo». Ver C12.8.

**Cómo lo probé yo:** el motor, con pruebas automáticas de dos oficinas. De la pantalla solo tipos, lint y textos en
los dos idiomas: **no la abrí**.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C2.1 | Abrir un proyecto → Configuración. Mirar la sección nueva | Se ve bien, en claro y en oscuro | | |
| C2.2 | **Cambió con C12.** Con un repositorio conectado en la PC, abrir la sección (después de haber abierto el backlog en Pisos) | Ya dice «Conectado a … como el proyecto …», sin haber tocado nada | | |
| C2.3 | Volver al inicio → **Repositorio de opensoma…** | En el repositorio figura el proyecto con ese nombre | | |
| C2.4 | **Desconectar este proyecto** y volver a conectarlo: ahora aparece la lista, con el proyecto ya elegido | Vuelve a quedar conectado al mismo proyecto | | |
| C2.5 | **Cambió con C12** (es C12.4). En una **segunda PC**: conectar el repositorio en el inicio, abrir el mismo proyecto y mirar la sección | Ya está conectado al **mismo proyecto** que anotó la primera | | |
| C2.6 | En el inicio, **Quitar** el repositorio. Abrir el proyecto → Configuración | Avisa que el repositorio ya no está conectado en esta PC | | |
| C2.7 | La sección en **inglés** | Todo traducido | | |

> RESULTADO DE C2 (todo bien / con fallas / sin probar):

> NOTA:

---

### C3 — El backlog y la memoria van al repositorio de opensoma

**Qué se desarrolló** (puntos 2 y 3; commit `17f9770`):

- En un proyecto conectado, el backlog y la memoria compartida se guardan en el repositorio de opensoma, en ramas
  propias del proyecto. En el repositorio del trabajo **no queda nada de opensoma**.
- Un proyecto que es una **carpeta sin git** también comparte su backlog (no se le arma ningún repositorio).
- Si el proyecto **ya compartía** su backlog por su propio remoto, al conectarlo se lleva solo, con su historia.
- Un proyecto que **no conecta nada** sigue como antes.

**Cómo lo probé yo:** pruebas automáticas con dos oficinas, y la tanda completa del motor (666 pruebas) para ver
que no se rompió lo de antes.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C3.1 | En un proyecto conectado, crear un ítem en el backlog (Pisos). Mirar las ramas en GitHub | En el repositorio de opensoma aparece `opensoma/…/tablero`. En el del proyecto no aparece nada nuevo | | |
| C3.2 | Conectar un proyecto que **ya tenía backlog** compartido | El backlog sigue ahí, con los mismos ítems | | |
| C3.3 | Con **dos PCs** conectadas al mismo proyecto: crear un ítem en una | La otra lo ve | | |
| C3.4 | Una **carpeta sin git**: conectarla y crear un ítem | Se crea, y en la carpeta no aparece ninguna carpeta `.git` | | |
| C3.5 | Un proyecto que **no conectaste**: usar su backlog | Funciona como siempre | | |
| C3.6 | En un proyecto conectado, lanzar una sesión corta de un ítem | Arranca y termina como siempre. Ojo: gasta cupo de la herramienta | | |

> RESULTADO DE C3 (todo bien / con fallas / sin probar):

> NOTA:

---

### C4 — Siempre privado

**Qué se desarrolló** (punto 4.1; commit `17f9770`):

- Un repositorio **público no se conecta**.
- Cómo se sabe: opensoma intenta leerlo **sin ninguna cuenta**. Si puede, es público. Vale para cualquier servidor.
- Se vuelve a mirar **cada 6 horas**. Si quedó público, **no se sube nada más**: lo que se hace queda en la cola de
  la PC, igual que sin conexión, y las sesiones siguen. Cuando vuelve a ser privado, se sube solo.
- El inicio y la Configuración del proyecto lo avisan en rojo.

**Cómo lo probé yo:** pruebas automáticas. Contra GitHub probé que detecta uno público (por https y por ssh) y que
el tuyo da privado.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C4.1 | Con el repositorio ya conectado, volverlo **público** en GitHub. Quitarlo en opensoma y conectarlo de nuevo | No lo conecta: frena en «Es público» | | |
| C4.2 | Volverlo **privado** de nuevo y conectarlo | Conecta | | |
| C4.3 | (Larga, opcional) Dejarlo conectado, volverlo público y esperar más de 6 horas. Crear un ítem | El ítem queda «sin subir», el botón del inicio pasa a rojo, y al volverlo privado se sube solo | | |

> RESULTADO DE C4 (todo bien / con fallas / sin probar):

> NOTA:

---

### C5 — El inicio muestra el estado en los botones

**Qué se desarrolló** (commits `f013577`, `b1bf7f5`, `6986c78`; lo pediste al probar):

- El botón del **repositorio** muestra un punto verde, el nombre y «Privado». Con varios, cuántos hay. Si uno quedó
  público, pasa a rojo.
- El botón del **celular** muestra el celular vinculado (o cuántos) y si hay conexión con el puente. Sin conexión,
  pasa a rojo.
- Sin nada conectado, los botones dicen lo de siempre.

**Cómo lo probé yo:** pruebas automáticas de los textos. El diseño lo viste vos en las capturas.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C5.1 | Abrir opensoma con un repositorio conectado | El botón dice «Repositorio · nombre · Privado» | Anduvo (lo vi en tu captura) | |
| C5.2 | Abrir opensoma con celulares vinculados | El botón dice «Celular · … · Conectado» | Anduvo (lo vi en tu captura) | |
| C5.3 | Quitar el repositorio | El botón vuelve a «Repositorio de opensoma…» sin reabrir opensoma | | |
| C5.4 | Cortar internet un momento | El botón del celular pasa a «Sin conexión» en rojo, y vuelve solo | | |
| C5.5 | Pasar el mouse por los dos botones | Muestran el detalle | | |
| C5.6 | Achicar la ventana | Los botones bajan de renglón sin romperse | | |

> RESULTADO DE C5 (todo bien / con fallas / sin probar):

> NOTA:

---

### C6 — Elegir el tema del inicio

**Qué se desarrolló** (commit `45b9643`; lo pediste al probar):

- Al lado del idioma, el selector **Tema**: Claro, Oscuro o El de la PC.
- Se aplica al momento y queda guardado. No toca la configuración de Windows.
- Vale para el **inicio**. El panel de cada proyecto sigue con su propio tema (Configuración → Apariencia).

**Cómo lo probé yo:** pruebas automáticas de los textos. **El tema claro del inicio nunca lo vi.**

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C6.1 | Pasar a **Claro** | Cambia al momento. Mirar que los botones con estado y el diálogo del repositorio se lean bien | | |
| C6.2 | Pasar a **Oscuro** y a **El de la PC** | Cambia al momento | | |
| C6.3 | Cerrar opensoma y abrirlo de nuevo | Abre con el tema que elegiste | | |
| C6.4 | Abrir un proyecto | El panel mantiene su propio tema | | |

> RESULTADO DE C6 (todo bien / con fallas / sin probar):

> NOTA:

---

### C7 — El inicio, hecho con lo mismo que el resto de la interfaz

**Qué se desarrolló** (lo pediste: «no como html, usá las mismas tecnologías que lo demás de la UI»):

- El inicio se reescribió entero con lo del panel: React, TypeScript, Tailwind, y sus mismos componentes (botones,
  diálogos, paginador) y colores. Tiene lo mismo que antes: abrir y crear proyectos, el celular, el repositorio de
  opensoma, tema e idioma, los filtros, los indicadores, lo que necesita tu atención, pisos, planes, herramientas,
  gráficos, proyectos y agentes.
- Sigue siendo una pantalla aparte del panel (abre sin levantar ningún servidor). Se arma sola al abrir opensoma desde
  el código y al armar el instalador.
- **Cambia cómo se ve**: ahora tiene los colores del panel (acento azul en vez de violeta) y sus mismos botones y
  ventanitas.
- **Antes de probar**: `npm run install:all` (hay una dependencia nueva para armarlo).

**Cómo lo probé yo:** pruebas automáticas (panel 187, opensoma 72), tipos y lint. La vi en un navegador con datos
inventados: en oscuro y en claro, en castellano y en inglés, los tres diálogos (celular, repositorio, preparar
carpeta) y un aviso de error. **No la vi dentro de opensoma ni con tus datos**, y no armé el instalador.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C7.1 | `npm run install:all` y `npm run desktop` | Dice «Inicio de opensoma armado» y abre el inicio con tus proyectos | | |
| C7.2 | Recorrer el inicio entero | Están todos los números, gráficos, proyectos y agentes de antes, sin huecos ni textos cortados | | |
| C7.3 | Cambiar período, proyectos y herramientas en los filtros; cerrar y abrir | Todo se recalcula y los filtros se recuerdan | | |
| C7.4 | Abrir un proyecto, quitar uno de la lista, **Nuevo proyecto…** | Igual que antes | | |
| C7.5 | **Celular** y **Repositorio** | Los dos diálogos andan como en C1 y C5 (repetir C1.7 a C1.10 acá) | | |
| C7.6 | Tema claro, oscuro, y pasar a inglés | Cambia al momento y todo se lee bien | | |
| C7.7 | Elegir el agente por defecto y su modelo; instalar o iniciar sesión en una herramienta | Igual que antes | | |
| C7.8 | Achicar la ventana | Se acomoda sin barra horizontal | | |
| C7.9 | Armar el instalador e instalarlo | El inicio abre igual en la app instalada | | |

> RESULTADO DE C7 (todo bien / con fallas / sin probar):

> NOTA:

---

### C8 — Avisar a la PC que todavía no conectó el repositorio

**Qué se desarrolló** (era F2):

- Cuando una PC conecta un proyecto que ya compartía su backlog, deja un aviso para las demás: «esto se mudó».
- La PC que todavía no lo conectó **ya no escribe en el backlog viejo**. Ve el backlog como estaba, con el aviso de
  adónde se fue y quién lo conectó, en el backlog y en la Configuración del proyecto.
- Lo que esa PC hace mientras tanto (ítems nuevos, lo que anota una sesión) queda guardado en ella y **se sube solo
  al repositorio de opensoma cuando lo conecta**. La sesión no se frena.
- En un proyecto que nunca compartió por su repositorio de trabajo no se deja nada ahí.

**Cómo lo probé yo:** prueba automática con git de verdad y dos oficinas: A conecta, B se entera, B crea un ítem sin
conectar, el backlog viejo no cambia, B conecta y las dos ven los tres ítems. **No lo vi en pantalla.**

**Lo que no resuelve:** el aviso dice el servidor y la ruta del repositorio de opensoma (no su contenido); si el
repositorio del trabajo es público, ese nombre se ve. Y si todas las PCs se desconectan para volver a lo de antes, el
aviso sigue ahí: decime si ese caso te importa.

**Tus pruebas** (necesitan dos PCs con el mismo proyecto, que ya compartan el backlog):

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C8.1 | En la PC 1, conectar el repositorio de opensoma en el inicio y abrir el backlog del proyecto (ya no hay que conectar el proyecto: C12) | El backlog sigue igual, y ahora está en el repositorio de opensoma | | |
| C8.2 | En la PC 2 (sin conectar), abrir el backlog | Se ve el backlog de antes con el aviso de que ahora está en el repositorio de opensoma | | |
| C8.3 | En la PC 2, Configuración del proyecto | Aviso amarillo arriba de «Repositorio de opensoma», con dónde está | | |
| C8.4 | En la PC 2, crear un ítem sin conectar | Se crea y se ve en la PC 2; en la PC 1 todavía no | | |
| C8.5 | En la PC 2, conectar el repositorio en el inicio (con la invitación) y volver al backlog. Nada más | El aviso se va; el ítem de C8.4 aparece en las dos PCs junto con lo nuevo de la PC 1 | | |

> RESULTADO DE C8 (todo bien / con fallas / sin probar):

> NOTA:

---

### C9 — Las sesiones publicadas dejan su resumen en el repositorio de opensoma

**Qué se desarrolló** (era F3):

- Al publicar una sesión, la **rama** con el trabajo sigue yendo al repositorio del trabajo. El **resumen y el
  informe** con los que otra PC la trae ahora van al repositorio de opensoma, si el proyecto está conectado.
- Las que publicaste antes de conectar siguen apareciendo y se pueden traer.
- Si el repositorio de opensoma quedó público, no se sube el resumen y lo dice.
- Con esto, en un proyecto conectado **ya no queda nada de opensoma en el repositorio del trabajo**, salvo lo que
  estaba de antes y el aviso de mudanza de C8.

**Cómo lo probé yo:** prueba automática con git de verdad y dos oficinas (publicar, listar, traer, lo de antes de
conectar, repositorio público). **No lo vi en pantalla.**

**Tus pruebas** (dos PCs con el proyecto conectado):

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C9.1 | En la PC 1, publicar una sesión terminada | Publica. En el servidor: la rama `feature/…` está en el repositorio del trabajo y hay una rama `opensoma/…/sesiones/…` en el de opensoma | | |
| C9.2 | En la PC 2, ver las sesiones publicadas y traerla | Aparece y se trae con su informe | | |
| C9.3 | En la PC 2, traer una publicada antes de conectar | También aparece y se trae | | |

> RESULTADO DE C9 (todo bien / con fallas / sin probar):

> NOTA:

---

### C10 — Entrar con usuario y clave de acceso cargados en la app

**Qué se desarrolló** (primera parte de F1; me dijiste que arranque):

- En **Repositorio de opensoma…**, al conectar, hay una parte nueva: **Cuenta para entrar (opcional)**, con usuario
  y clave de acceso (token). Sirve para la PC que nunca usó git.
- La prueba de conexión se hace con esa cuenta. Si da bien, la clave se guarda **cifrada** en esa PC.
- opensoma se la pasa a git en el momento: no queda escrita en ningún archivo, no va en la línea de comandos y **no
  toca la configuración de git de la PC**. Vale solo para ese repositorio, no para los demás del mismo servidor.
- En la lista se ve con qué cuenta entra cada repositorio.
- Si dejás los dos vacíos, todo sigue como antes (la cuenta de git de la PC).

**Cómo lo probé yo:** pruebas automáticas con git de verdad: que git recibe el usuario y la clave enteros para ese
repositorio y nada para otro, que la clave no queda en el archivo ni en la línea de comandos. **No lo probé contra un
servidor de verdad** (no tengo cuentas ni debo cargar claves): eso lo tenés que probar vos.

**Lo que no hace todavía:** iniciar sesión con el navegador, llaves SSH, y cambiar la cuenta de un repositorio ya
conectado (hoy: quitarlo y conectarlo de nuevo, o conectar otra vez la misma dirección con la cuenta nueva).

**Tus pruebas** (lo ideal: una PC o un usuario de Windows que nunca entró a ese servidor con git):

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C10.1 | Conectar un repositorio privado **https** con tu usuario y una clave de acceso con permiso de escritura | Los cinco pasos dan bien; en la lista dice «Entra como …» | | |
| C10.2 | Lo mismo con una clave mal escrita | Falla el primer paso: «no aceptó ese usuario y esa clave» | | |
| C10.3 | Con una clave de solo lectura | Falla en «escribe», diciendo que esa cuenta no tiene permiso | | |
| C10.4 | Poner solo el usuario, o solo la clave | Aviso amarillo: faltan los dos datos | | |
| C10.5 | Con usuario y clave en una dirección `git@…` (ssh) | Dice que usuario y clave valen solo para https | | |
| C10.6 | Conectar un proyecto a ese repositorio, crear un ítem, cerrar opensoma, abrirlo y crear otro | Los dos se suben sin que git pida nada | | |
| C10.7 | Mirar el Administrador de credenciales de Windows y `~/.opensoma/repositorios-claves.json` | En Windows no aparece esa cuenta; en el archivo la clave no se lee | | |
| C10.8 | Quitar el repositorio | Se va también su cuenta | | |

> RESULTADO DE C10 (todo bien / con fallas / sin probar):

> NOTA:

---

### C11 — Iniciar sesión con el navegador en GitHub y en GitLab

**Qué hace.** En el diálogo del repositorio, al escribir una dirección `https://` aparece **Iniciar sesión con
GitHub** (o GitLab). opensoma abre la página del servidor y muestra un código; lo escribís ahí, aceptás con tu cuenta
y la PC queda con la sesión iniciada. Es igual en Windows, macOS y Linux.

- **El acceso vence solo** (8 horas en GitHub, 2 en GitLab) y opensoma lo renueva sin que hagas nada.
- **Si te sacan el acceso** en el servidor, la PC se entera al renovar: avisa que hay que iniciar sesión de nuevo y
  lo que hagas mientras tanto queda guardado en ella.
- **Cerrar sesión** borra el acceso de esa PC.
- **Un servidor propio** (GitHub Enterprise, GitLab de la empresa): la primera vez opensoma pide el
  identificador con el que el administrador lo registró (si es GitHub o GitLab lo averigua solo). Ese identificador no es una clave,
  y es **uno por servidor**: vale para todos sus repositorios. Al guardarlo se abre el navegador solo.
- **Si algo del registro está mal, opensoma dice qué**: falta la casilla «Device authorization grant» de GitLab, el
  servidor no reconoce el identificador, o pegaron la clave secreta en vez del identificador.
- **La invitación**: el identificador se carga en **una sola PC**. Esa PC toca **Invitar otra PC** y le pasa el
  código a las demás, que lo pegan en el lugar de la dirección. No lleva ninguna clave: cada PC entra con su cuenta.
- **No hay nada de opensoma en el medio**: la PC habla directo con el servidor, y opensoma no tiene clave secreta.
- En GitHub el acceso llega **solo a los repositorios donde el administrador instaló opensoma**. En GitLab llega a
  todos los proyectos de la persona: GitLab no deja acotarlo. Para acotarlo en GitLab sigue estando C10 con una
  clave de acceso del proyecto.

**Qué falta para probarlo de verdad.** Registrar opensoma en GitHub y en GitLab (pregunta D). Mientras tanto se
puede probar cargando un identificador propio: es el mismo camino que usa un servidor de empresa. Para GitLab
está el servidor local de [`gitlab-prueba`](pruebas/gitlab-prueba/README.md), con el paso a paso. Lo probé contra un
servidor simulado (9 pruebas). Contra un **GitLab de verdad** (19.6, el local) anduvo iniciar sesión y conectar; contra
GitHub todavía nada.

**Tus pruebas**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|---|---|---|---|
| C11.1 | Escribir una dirección `https://github.com/…` y tocar **Iniciar sesión con…** sin haber cargado el identificador | Pide solo el identificador (si es GitHub o GitLab lo averigua opensoma) | | |
| C11.2 | Cargar el identificador de la GitHub App y tocar **Guardar e iniciar sesión** | Se abre el navegador y opensoma muestra el código | | |
| C11.3 | Escribir el código y aceptar | «Sesión iniciada como …»; **Probar y conectar** da los cinco pasos bien | | |
| C11.4 | En el navegador, cancelar en vez de aceptar | «No se inició sesión» | | |
| C11.5 | Tocar **Cancelar** en opensoma mientras espera | Deja de esperar, sin sesión | | |
| C11.6 | Lo mismo que C11.2 y C11.3 con un repositorio de GitLab | Igual, con GitLab | | |
| C11.7 | Dejar opensoma abierto más de 8 horas (GitHub) o 2 (GitLab) y crear un ítem | Se sube sin pedir nada | | |
| C11.8 | Revocar opensoma en tu cuenta del servidor y, cuando venza el acceso, crear un ítem | El backlog avisa que hay que iniciar sesión de nuevo; el ítem queda en la PC y se sube al volver a entrar | | |
| C11.9 | **Cerrar sesión** | La lista vuelve a decir «Entra con la cuenta de git de esta PC» | | |
| C11.10 | Con un repositorio de GitHub donde la aplicación **no** está instalada | La prueba de conexión falla: no llega o no puede escribir | | |
| C11.11 | En un repositorio conectado, tocar **Invitar otra PC** | Dice «Invitación copiada» y muestra el código | | |
| C11.12 | En otra PC (o en la misma, como PC nueva: ver [PRUEBAS.md](pruebas/gitlab-prueba/PRUEBAS.md)), pegar la invitación en el lugar de la dirección | Se completan la dirección y el nombre, y se puede iniciar sesión **sin cargar el identificador** | | |
| C11.13 | **Nueva.** Donde va el identificador, pegar algo que empiece con `gloas-` (inventado, no una clave real) | Dice que eso es la clave secreta y no el identificador, y no guarda nada | | |
| C11.14 | **Nueva.** En GitLab, destildar «Device authorization grant» de la aplicación y tocar **Iniciar sesión con GitLab** | Dice que falta tildar esa casilla. Al tildarla de nuevo, anda | | |

> RESULTADO DE C11 (todo bien / con fallas / sin probar):

> NOTA:

---

### C12 — Cada proyecto usa solo el repositorio de opensoma de la PC

**Qué se desarrolló** (11 de diciembre, commit `ec24e33`; salió de la prueba con tres PCs):

- **La regla entera, sin nada que configurar:** si la PC tiene conectado un repositorio de opensoma, todo proyecto lo
  usa. Si no tiene ninguno, el proyecto comparte por su repositorio de trabajo, como siempre. Con una sola PC y nada
  conectado, no comparte nada.
- El proyecto se conecta **la primera vez que comparte algo** (al abrir su backlog, al crear un ítem, al anotar una
  sesión). Mirar si ya compartía no lo conecta.
- Si ya tenía backlog o memoria en el repositorio de trabajo, **los lleva con su historia** y deja el aviso para las
  otras PCs (C8).
- En las otras PCs es **el mismo proyecto**, sin elegir nada: se reconoce por su repositorio de trabajo; si el trabajo
  no está en un servidor, por el nombre de la carpeta.
- Con **más de un** repositorio conectado va al que ya tiene anotado el proyecto y, si ninguno, al primero que se
  conectó.
- Si **no se llega** al repositorio de opensoma, no se escribe en el del trabajo: lo hecho queda en la PC y sube solo
  cuando vuelve.
- **Desconectar** el proyecto en su Configuración queda anotado: no se vuelve a conectar solo.

**Cómo lo probé yo:** pruebas automáticas con git de verdad y dos oficinas (se conecta solo, lleva lo que había, la
segunda oficina cae en el mismo proyecto, un proyecto sin remoto, el servidor caído, desconectar a mano). Tanda
completa en verde. **No lo probé con un servidor real ni con tu proyecto.**

**Lo que cambia para quien ya usaba opensoma:** en una PC con un repositorio conectado, cualquier proyecto que se abra
queda anotado ahí, también uno que se trabaja en una sola PC. Si eso molesta, decímelo.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C12.1 | Con el repositorio conectado en el inicio, abrir un proyecto **nuevo** y crear un ítem en el backlog | Se crea. En Configuración → Repositorio de opensoma ya dice «Conectado a …», sin haber tocado nada | | |
| C12.2 | Mirar el repositorio de opensoma en el servidor (GitLab) | Hay una rama `opensoma/<proyecto>/tablero`. En el repositorio del código (GitHub) no hay nada de opensoma | | |
| C12.3 | Abrir `wa-banking-channel` (su backlog está hoy en GitHub) con el GitLab conectado | El backlog se ve igual que antes y pasó al GitLab, con su historia | | |
| C12.4 | En una **segunda PC** con el repositorio conectado (por la invitación), abrir el mismo proyecto | Ve el mismo backlog. En Configuración figura conectado al mismo proyecto | | |
| C12.5 | Una PC **sin actualizar** opensoma, después de C12.3 | No escribe en el backlog viejo: muestra el aviso de que se mudó, y lo que hace queda en ella hasta actualizar | | |
| C12.6 | Apagar el servidor del repositorio de opensoma y crear un ítem en un proyecto todavía sin conectar | El ítem queda en la PC («sin subir»). En GitHub no aparece nada. Al prender el servidor, sube solo | | |
| C12.7 | En una PC **sin ningún** repositorio de opensoma conectado: un proyecto con remoto, y uno sin remoto | El primero comparte por su repositorio de trabajo, como antes. El segundo no comparte nada y no muestra el edificio | | |
| C12.8 | Con el repositorio conectado en el inicio, abrir un proyecto y entrar directo a **Configuración → Repositorio** (sin pasar por Pisos) | Dice «Conectado a … como el proyecto …». No hay lista, ni «Qué proyecto es», ni botón para conectar. La sección ya no está en Apariencia | | |

> RESULTADO DE C12 (todo bien / con fallas / sin probar):

> NOTA:

---

### C13 — Avisar antes de sumar una propuesta que repite el backlog

**Qué se desarrolló** (11 de diciembre, commit `703ac3e`; salió de la prueba con tres PCs):

- Cuando el backlog ya tiene ítems sin terminar, la propuesta del equipo **avisa antes de sumar**.
- Marca cada ítem propuesto que parece repetido («ya está: P-1»): el mismo título, o el mismo código al principio
  («H0.1 — …»). Lo terminado no cuenta.
- Con repetidos, el botón principal pasa a ser **Descartar**, y el otro dice **Sumar igual**. No decide nada solo.

**Cómo lo probé yo:** prueba automática de la comparación, con los títulos de tu backlog. **La pantalla no la abrí.**

**Lo que no resuelve:** no impide que otra PC planifique de nuevo; solo avisa al sumar. Y no deshace lo ya sumado.

**Tus pruebas:**

| # | Qué probar | Qué tiene que pasar | Resultado | Notas |
|---|-----------|---------------------|-----------|-------|
| C13.1 | Con el backlog ya cargado, planificar el mismo pedido en otra PC y mirar la propuesta | Aviso amarillo con cuántos ítems hay sin terminar y cuántos parecen repetidos; cada repetido marcado con «ya está: P-…» | | |
| C13.2 | En esa propuesta, mirar los botones | El principal es **Descartar**; el otro dice **Sumar igual** | | |
| C13.3 | Una propuesta en un backlog **vacío** | Sin aviso, y el botón dice **Sumar al backlog**, como siempre | | |

> RESULTADO DE C13 (todo bien / con fallas / sin probar):

> NOTA:

---

### Lo que falta desarrollar

En el orden en que lo haría. Lo marcado con ❓ espera una respuesta tuya.

| # | Qué | Punto del plan | Por qué todavía no |
|---|-----|----------------|--------------------|
| F1 | **Entrar desde la app**, lo que falta: iniciar sesión con el navegador en Azure DevOps y Bitbucket, llave SSH generada por opensoma, y las cuentas del lugar del trabajo | 5.3 | Usuario y clave ya está (**C10**) y el navegador con GitHub y GitLab también (**C11**) |
| F2 | ~~Avisar a la PC que no conectó el repositorio~~ | 5.5 | **Hecho: es C8** |
| F3 | ~~Las sesiones publicadas~~ | 2 | **Hecho: es C9** |
| F4 | **Sumar una oficina en un paso**: que el equipo viaje por el repositorio de opensoma | 5.6 | Antes tengo que comprobar cómo llegan hoy los equipos a una segunda PC |
| F5 | **Probar en servidores gratis** (GitLab, Bitbucket, Azure DevOps) | Etapa 0 | Necesita tus cuentas de prueba |
| F6 | **Preguntarle al proveedor si es privado** | 4.1 | Hoy se comprueba leyendo sin cuenta. No distingue «interno de la organización» ni detecta lectura anónima por `git://` |
| F7 | **Un proyecto de hoy con repositorio público** que no conectó nada: sigue compartiendo por ahí | 4.1 | ❓ pregunta 7 del punto 9 |
| F8 | **Cerrar el sprint fuera de GitHub**, y la revisión dentro de opensoma | 5.7, etapa 2 | ❓ pregunta 4 del punto 9 |
| F9 | **El trabajo en una carpeta o un drive**: la lista del trabajo, entregar un ítem sin git | Etapa 3 | Arranca con un prototipo ❓ preguntas 2, 3 y 4 del punto 9 |
| F10 | **Varias áreas** en la misma organización | 5.8, etapa 4 | Va en su propio plan |
| F11 | **La nube directa** (buckets, drives por su API) | Etapa 5 | ❓ pregunta 5 del punto 9 |
| F12 | **Usuarios y permisos de cada lugar** desde opensoma | 5.9, etapa 6 | Es lo último |

> NOTA (si querés cambiar el orden):

---

### Como empresa que compra opensoma: cómo resguardo lo que comparto

Lo pediste así: nada para después, sin huecos. Me puse del lado de la empresa que lo compra y anoté qué preguntaría
su responsable de seguridad, qué contesta opensoma hoy y qué falta. Lo que falta queda como trabajo con número (S1 a
S11), no como «más adelante».

**Qué información sale de cada PC, y por dónde**

| Qué | Por dónde va | Quién la puede leer |
|-----|--------------|---------------------|
| El backlog, los sprints, las decisiones, la memoria y el informe de las sesiones publicadas | El **repositorio de opensoma** de la empresa (su servidor o su cuenta) | Quien tenga permiso en ese repositorio. Ahí queda **sin cifrar** |
| El trabajo (código, documentos) | El repositorio o la carpeta del trabajo, de la empresa | Lo que la empresa ya tenga definido |
| Lo que ven el celular y las otras PCs (estado, pedidos, llamadas) | El **puente**, cifrado de punta a punta | Solo los dispositivos vinculados; el puente no lo puede leer |
| Lo que cada herramienta de IA manda a su proveedor | Directo de la PC al proveedor, con la cuenta de la empresa | opensoma no llama a modelos ni pasa por un servidor nuestro |
| Las claves y cuentas | No salen de la PC | Cifradas con el almacén del sistema de esa PC |

Revisé el código de la app por arriba y no encontré que mande nada a un servidor nuestro (ni estadísticas ni
actualizaciones automáticas). **Falta una revisión completa para poder afirmarlo por escrito (S11).**

**Lo que preguntaría la empresa**

| # | Pregunta | Hoy | Qué falta |
|---|----------|-----|-----------|
| S1 | ¿Quién decide a qué repositorios entra opensoma? | Con la cuenta de git de la PC o con una clave de acceso, opensoma puede todo lo que pueda esa cuenta | **Hecho en GitHub (C11).** En GitLab el acceso llega a todos los proyectos de la persona: para acotarlo, un token de proyecto con C10. Antes: **Iniciar sesión con una aplicación que el administrador instala solo en los repositorios que elige** (ver abajo). Es lo que cierra este punto |
| S2 | ¿opensoma (ustedes) ve nuestras claves o accesos? | No: se guardan en la PC. No hay servidor nuestro en el medio | **Hecho (C11).** Antes: Que el inicio de sesión nuevo tampoco lo tenga: el acceso va del proveedor a la PC, sin clave secreta de la aplicación |
| S3 | Se va un empleado: ¿cómo le corto el acceso? | Se lo sacan en el servidor (como a cualquiera). Una clave de acceso cargada sigue valiendo hasta que la revoquen | **Hecho (C11):** vencen, se renuevan, Cerrar sesión y el aviso. Antes: Accesos que **vencen solos** (horas) y se renuevan; un botón **Cerrar sesión** en la app; y que opensoma avise «tu acceso fue revocado» en vez de fallar raro |
| S4 | ¿Y lo que quedó copiado en su PC? | Queda: la copia del backlog y lo que tenía sin subir | Al quitar el repositorio ya se borra la copia. Falta decirlo claro y que el administrador sepa que es como cualquier repositorio clonado: lo protege el cifrado del disco de la PC |
| S5 | ¿Puede alguien borrar o pisar el backlog? | opensoma nunca fuerza una subida. Pero quien tiene permiso de escritura puede borrar la rama por fuera de opensoma | Que la prueba de conexión **compruebe y explique** la protección de ramas (`opensoma/*` sin forzar ni borrar), y poder **recuperar** el backlog desde la copia de cualquier PC |
| S6 | ¿Es privado de verdad? | Se comprueba leyendo sin cuenta. No distingue «interno» (lo ve toda la organización) | Con la sesión iniciada, **preguntarle al proveedor** (era F6) y avisar si es interno |
| S7 | ¿Queda registro de quién hizo qué? | Sí: cada cambio del backlog es un commit con el nombre de la persona, y hay auditoría en la app | Que el nombre salga de la **cuenta con la que inició sesión**, no de lo que diga el git de la PC (hoy se puede poner cualquiera) |
| S8 | ¿Todos pueden todo en el backlog? | Sí: el que escribe en el repositorio puede cambiar cualquier ítem. Los permisos de la organización valen para pedidos entre PCs, no para el repositorio | Decidirlo: o se acepta (es un equipo), o los cambios sensibles (cerrar el sprint, cambiar el tope de gasto) piden un rol. ❓ pregunta E |
| S9 | ¿Por dónde pasan el celular y las llamadas? | Por el puente que se configure, cifrado de punta a punta | Documentar para la empresa cómo poner **su propio puente** y qué ve el puente (nada del contenido) |
| S10 | ¿Dónde quedan las claves si la PC no tiene almacén (un Linux sin escritorio)? | En un archivo con permisos de solo el usuario, y la app lo avisa | Que en ese caso **no se pueda** cargar una cuenta de repositorio sin que la persona lo acepte a sabiendas |
| S11 | ¿El instalador es de ustedes y no manda datos? | No vi nada que mande datos. No vi firma del instalador | Revisión completa de lo que sale a la red, y firmar los instaladores |

**Cómo queda «entrar desde la app», completo**

Cambia lo que te propuse: para una empresa, en GitHub no alcanza con una «OAuth App» (le da a opensoma todos los
repositorios de la persona). Va una **GitHub App**: el administrador de la empresa la instala **solo en el repositorio
de opensoma** (y en los del trabajo que quiera), y cada persona inicia sesión con un código en el navegador. El
acceso de esa persona vale solo donde la app está instalada **y** ella tiene permiso, vence a las 8 horas y se renueva
solo. Lo verifiqué en la documentación de GitHub.

| Dónde está el repositorio | Cómo se entra | Quién registra la aplicación |
|---------------------------|---------------|------------------------------|
| github.com | GitHub App + código en el navegador. Acceso solo a los repositorios elegidos, vence y se renueva | Vos, una vez. Cada empresa solo la **instala** en su organización |
| GitHub Enterprise (servidor propio) | Lo mismo | La empresa, en su servidor, y carga el identificador en opensoma |
| gitlab.com | Código en el navegador (GitLab 17.9 o más nuevo). El acceso vale para **todos** los proyectos de la persona: GitLab no deja limitarlo a uno | Vos, una vez |
| GitLab propio | Lo mismo, o un **token de proyecto** (limitado a ese proyecto) con lo de C10 | La empresa |
| Azure DevOps | Con la cuenta de Microsoft de la empresa | Vos, una vez; el administrador de la empresa lo aprueba |
| Bitbucket | **Sin verificar todavía** | — |
| Cualquier otro servidor de git | Usuario y clave de acceso (C10, hecho), o llave SSH | Nadie |
| Una carpeta o un disco de red | El acceso que ya tiene la PC | Nadie |

Y lo que va con eso, en el mismo desarrollo y no después:

- **Una empresa puede usar su propio registro** en vez del tuyo (hace falta sí o sí para los servidores propios, así
  que se hace una vez y sirve para las dos cosas).
- **La invitación**: el administrador conecta el repositorio una vez y opensoma le arma un archivo o un código para
  pasarle a las demás PCs, con la dirección y el identificador de la aplicación (**sin ninguna clave**). La PC nueva
  lo abre, inicia sesión y queda conectada. Es también lo de «sumar una oficina en un paso» (F4).
- **Cerrar sesión**, ver con qué cuenta se entró y cuándo vence, y el aviso cuando el acceso fue revocado.
- Con la sesión iniciada: preguntarle al proveedor si es privado (S6), mirar la protección de ramas (S5) y usar el
  nombre de la cuenta en los cambios (S7).

**El orden en que lo haría**, cada paso entero con sus pruebas antes de pasar al siguiente:

1. ~~GitHub (github.com y Enterprise): GitHub App, iniciar y cerrar sesión, renovar, revocado, registro propio.~~ **Hecho: C11.** Falta registrar la aplicación (pregunta D).
2. Lo que la sesión permite comprobar: privado de verdad, protección de ramas, el nombre de la cuenta (S5, S6, S7).
3. ~~La invitación para las demás PCs.~~ **Hecho: C11** (lleva la dirección y el registro del servidor). Que además traiga el equipo es F4.
4. ~~GitLab (gitlab.com y propio).~~ **Hecho: C11**, junto con el paso 1.
5. Azure DevOps y Bitbucket, verificando antes su documentación.
6. Llave SSH generada por opensoma, para los servidores que no tengan nada de lo anterior.
7. S3, S4, S9, S10, S11: lo que es avisos, documentación para la empresa y la revisión de red.

> NOTA:

---

### Mis preguntas

**Nuevas, de esta tanda:**

- **A. ~~¿Hago ahora «entrar desde la app» (F1)?~~ Contestada: sí. La primera parte es C10.** ~~Pregunta original:~~ Recomiendo que sí: sin eso una PC que nunca
  usó git no puede conectar un repositorio privado.
  > NOTA:
- **D. Registrar opensoma en GitHub y en GitLab.** El código ya está (C11); falta este trámite, que te toca a vos:
  - **GitHub**, como «GitHub App» (no «OAuth App»): nombre «opensoma», permiso **Contents: lectura y escritura** y
    **Metadata: lectura**, marcar **Enable Device Flow** y que los accesos de usuario **venzan**.
  - **GitLab**, como aplicación de usuario o de grupo: **sin** marcar «Confidential», **con** «Device authorization grant» tildado (visto en GitLab 19.6: viene apagado en las aplicaciones nuevas), con los permisos `read_user`
    y `write_repository`. Pide una dirección de retorno aunque no se use: sirve cualquiera https tuya.
  - Me pasás los dos **identificadores** (Client ID / Application ID): son públicos y van en `BUILT_IN` de
    `engine/src/repos/sign-in.mjs`. El *client secret* y la clave privada no hacen falta: no me los pases.
  - Mientras tanto podés probar cargando el identificador en la pantalla (C11.1).
  - **Por qué importa:** sin esto, en github.com y gitlab.com cada persona tendría que cargar un identificador. Con
    los dos identificadores adentro de opensoma, el usuario común solo toca **Iniciar sesión**.
  > NOTA:
- **E. ¿Todos los que escriben en el repositorio pueden todo en el backlog (S8)?** Es así hoy. Si una empresa
  necesita que cerrar el sprint o cambiar el tope de gasto lo haga solo cierto rol, hay que diseñarlo.
  > NOTA:
- **B. ¿Un solo tema para toda la app?** Hoy el inicio tiene el suyo y el panel de cada proyecto el suyo. Puedo
  hacer que el del inicio mande en los dos.
  > NOTA:
- **C. ¿Vas a usar una carpeta como repositorio de opensoma?** Si es así ajusto el botón del inicio, que hoy dice
  «Privado» también para una carpeta.
  > NOTA:

**Dos decisiones que tomé para poder avanzar**, y que podés cambiar:

- En un repositorio de opensoma caben **varios proyectos**, cada uno con su backlog (pregunta 1 del punto 9).
  > NOTA:
- Una PC puede tener conectado **más de un repositorio** de opensoma (pregunta 6 del punto 9).
  > NOTA:

**Siguen abiertas las ocho preguntas del [punto 9](#9-preguntas-que-necesito-que-contestes)**, cada una con su
lugar para la nota. Las que frenan desarrollo son la 2, 3, 4, 5 y 7.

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
