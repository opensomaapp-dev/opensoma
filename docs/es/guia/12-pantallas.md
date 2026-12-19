# 12. Las pantallas de opensoma

Un recorrido por lo que ves en opensoma y en el panel, para qué sirve cada pantalla y qué mirar en cada una.

Las pantallas del panel **se actualizan solas cuando algo cambia** en el proyecto (una sesión avanza, se mueve una
tarea, cambia el consumo): no hace falta recargar ni esperar. Lo que tarda en calcularse (revisar las herramientas
instaladas y sus cuentas) se recuerda, también entre un arranque y otro de opensoma, así el Inicio aparece al instante
y se renueva por detrás.

## Inicio de opensoma: todos tus proyectos

Al abrir opensoma ves un tablero con **todos los proyectos** a la vez:

- Arriba a la derecha: **Abrir carpeta…** (un proyecto que ya tenés), **Nuevo proyecto…** (elegís o creás una carpeta
  y opensoma la prepara), **Vincular celular…** e **Idioma**.
- **Filtros** arriba: período (7, 30 o 90 días, o todo), proyectos y herramientas.
- **Indicadores** (proyectos, sesiones, tareas, tokens, tiempo y errores), con **cuánto cambiaron** frente al período
  anterior del mismo largo (en verde o rojo cuando subir es bueno o malo; con **Todo** no hay con qué comparar).
- **Lo que necesita tu atención**, de todos los proyectos: sesiones que esperan tu **aprobación**, **consultas** de los
  agentes sin responder, sesiones **frenadas** en los últimos 2 días y avisos de **consumo muy alto** del último día.
  Tocá uno y opensoma abre ese proyecto directo en esa sesión.
- **La ventanita de la Oficina**: si algún proyecto tiene una sesión trabajando, abajo a la derecha aparece su
  oficina en chico, en vivo, sin abrir el proyecto (la misma ventanita que ves en el panel al salir de la Oficina).
  Tocala (o el botón ⤢) y opensoma abre ese proyecto directo en la Oficina de esa sesión; con **–** queda como una
  pastilla y con **✕** se cierra para esa sesión. Tarda unos segundos en aparecer la primera vez.
- **Otros pisos**: si tenés opensoma en varias PCs (por ejemplo, una oficina con varios pisos), las demás PCs de tu
  **cuenta de opensoma**, si están conectadas, y sus **sesiones trabajando** con su avance. Tocá una y se abre en la
  **Oficina** de esa PC, para mirarla. Para vincularlas, entrá con el mismo email en cada PC (un proyecto →
  Configuración → **Mobile** → **Tu cuenta de opensoma**); mientras no haya ninguna, la tarjeta dice cómo. Desde otra PC **solo se mira**: aprobar, responder o chatear se hace en esa PC o desde el celular (desde **Pisos** sí se puede
  aprobar, pedir cambios, detener y retomar).
- **Uso de los planes**: cuánto queda de cada plan (Claude, Codex, Kiro…) y, al ritmo actual, **a qué hora se termina**
  (avisa arriba si alguno se queda sin uso antes de renovarse). El cupo es tuyo, no de un proyecto: por eso está acá.
  opensoma lo mide cuando un paso de una sesión corre con esa herramienta: si una ventana ya se renovó y desde entonces
  ningún paso la usó, dice «se renovó y no hay datos nuevos» (no 0 %), porque si la usás por fuera también consume.
- **Tarjetas por herramienta**: tokens, llamadas y créditos de cada una, con la **cuenta** con la que está iniciada
  (el correo). Tocá una para ver su detalle.
- **Gráficos**: consumo por día (por proyecto o por herramienta), reparto por herramienta y por proyecto, rendimiento
  de cada herramienta, sesiones por estado, llamadas y errores, y un mapa de actividad.
- **Eficiencia por proyecto**: tareas terminadas, **tokens por tarea** (con cuánto cambió) y **% de retrabajo** de cada
  proyecto, para ver cuál gasta de más. **Ver detalle** abre su Observabilidad.
- **Tarjetas de proyecto**: abrir, quitar de la lista y, si hay una sesión trabajando, **su avance en vivo**
  (tareas hechas sobre el total y qué rol está trabajando ahora).

La app del celular tiene el mismo inicio (ver [9](09-celular-app.md)).

## En el panel de un proyecto

| Pantalla | Para qué |
|----------|----------|
| **Inicio** | Resumen del proyecto: consumo, sesiones recientes |
| **Sesiones** | Dar una orden (la especificación puede ser un link de Notion, texto pegado o uno o varios archivos: con **Elegir archivos…** los buscás en tus carpetas y discos, y lo que está fuera del proyecto se copia a `specs/fuentes/`), ver cada sesión en vivo (equipo, tareas, actividad), aprobar, pedir cambios, retomar. Si el proyecto tiene varios equipos, **Equipo** elige cuál trabaja; **Parte de** elige de qué sesión anterior arranca (por defecto, donde está el proyecto ahora: así se encadenan equipos, ver [sesiones en cadena](../funcionalidades/sesiones-en-cadena.md)). **Revisar que esté todo listo** chequea el proyecto, las herramientas de ese equipo y las conexiones antes de lanzar. Si la especificación ya la trabajó otra sesión terminada, avisa cuál. La lista va de a 10 por página. Desde una sesión abrís el **Revisor de la entrega** (los cambios, con comentarios que vuelven al equipo como tareas) y, en un paso en curso, **Tomar el control** para entrar a la terminal del agente y devolvérsela después |
| **Avance** | Todas las sesiones y sus tareas en una lista compacta, con filtros por estado: qué está hecho, qué falta, qué se bloqueó |
| **Especificaciones** | Lo que el equipo tiene que construir (`specs/`), escrito por el analista |
| **Memoria** | El cerebro que opensoma les da a los agentes, en cinco vistas. En todos los dibujos: la rueda del mouse acerca y aleja (o los botones **+** y **−** de la esquina), arrastrar el fondo te mueve, arrastrar un nodo o un bloque lo cambia de lugar, **Encuadrar** vuelve todo a como estaba y **Pantalla completa** muestra solo ese gráfico en todo el monitor (Esc para salir). Los gráficos ocupan todo el ancho y el alto de la ventana. **Cerebro**: el proyecto como neuronas; cada área brilla según cuánto la leyeron los agentes, se une con las que se leyeron en el mismo paso y muestra cuántas notas tiene; al tocarla se abre por dentro con sus archivos indexados y lo que el equipo anotó sobre ella. **Arquitectura**: las áreas como bloques sobre un plano (en 3D o visto desde arriba), con la altura según cuánto contenido tienen; elegí una para ver a quién usa y quién la usa, y abrí sus archivos. **Explorar**: el árbol de archivos; el archivo elegido con lo que define (tocá una definición para ir a su línea), cuántos lo usan, hasta dónde llega un cambio y cuántas pruebas hay en el camino, y al costado su galaxia chica. **Galaxia**: una función, clase o tabla en el centro, quién la usa y qué usa, de 1 a 3 capas; tocá otra para centrarte en ella o abrir su archivo. **Notas**: lo que aprendieron y anotaron para el resto (cómo se compila, trampas del entorno, decisiones); podés buscar y borrar lo que ya no vale. Las relaciones salen del texto (quién nombra qué), así que sirven también para documentos: son una guía, no un análisis del compilador |
| **Código** | Editor del proyecto con terminales y comentarios para el equipo |
| **Oficina** | Tu equipo de agentes trabajando como personas en una oficina de día, en vista isométrica. Ver [La Oficina](#la-oficina), más abajo |
| **Pisos** | Este proyecto en todas tus PCs: qué está haciendo cada una, el **backlog** que comparten (**El backlog del proyecto**), el **sprint** en curso con su cierre y las retros, la **Marcha del proyecto**, el **Consumo del proyecto**, la organización y la **Auditoría**. Desde acá también aprobás, pedís cambios, detenés o retomás una sesión de otra PC. Ver [16](16-vincular-pcs.md) |
| **Observabilidad** | Consumo de IA: tokens y créditos (sin dinero), por día, herramienta, sesión, equipo, rol y modelo (cada tabla con su paginador); **Rendimiento**: lo que cuesta una tarea terminada (tokens, tiempo y pasos), en qué etapa se va el consumo, cuánto es **retrabajo**, las tareas más caras y los errores, el tiempo por paso y los respaldos de cada herramienta y cada rol; **¿Funcionan los ahorros?**: por semana (por día mientras todas las sesiones sean de una misma semana), tokens por tarea terminada, retrabajo, relecturas y salidas gigantes; cada número de arriba dice cuánto cambió frente al período anterior del mismo largo (en verde o rojo cuando subir es bueno o malo); **Uso de los planes**, con a qué hora se termina cada plan al ritmo actual; la lista de llamadas (de a 25 por página), **Lecturas de archivos** (cuánto releen los agentes) y **Salidas gigantes** (comandos que les devolvieron demasiado texto); ver [14](14-ahorro-de-tokens.md) |
| **Equipos** | Todo lo del equipo en una pantalla (no hay «packs» ni «plantillas» aparte: un equipo son sus agentes y lo que saben). Arriba, **Equipos instalados**: una tarjeta por equipo, con su **versión** al lado del nombre (la del equipo que importaste o la del que viene con opensoma; uno armado a mano no tiene); el que dice **por defecto** es el que ves y editás abajo (y el que usan las sesiones si no elegís otro), y **Usar por defecto** pone otro en su lugar. Los que armó el arquitecto traen su **Manual**: cómo usarlo para tu pedido y qué hace cada agente, skill, regla y plantilla. **Nuevo equipo** te guía en tres pasos: cómo se llama y para qué sirve; si arranca de cero (dos agentes de ejemplo), como copia de otro equipo o con IA; y el resumen. **Importar equipo** trae uno que te pasaron (`.zip` o `.rar`) y lo deja instalado. El equipo **scrum** viene con opensoma: ya está en cada proyecto, se pone al día solo y no hace falta importarlo; le podés cambiar la herramienta, el modelo y el respaldo de cada agente, pero sus instrucciones y su recorrido son los de opensoma (si los cambiás, vuelven). Debajo, el equipo por defecto: sus **agentes**, una tarjeta por agente (la persona que lo representa en la Oficina, su etapa, qué hace, y su herramienta y su modelo, que se cambian ahí mismo con dos combos, sin abrir nada: se guarda al elegir); **Editar** abre una ventana para cambiarle todo —su **apariencia** y lo del agente: etapa, nombre, qué hace, herramienta, modelo, sus **instrucciones** (un solo campo, propias del agente: no hay «agente base» ni herencias) y sus skills, reglas y plantillas—; **Eliminar** lo saca; **Nuevo agente** suma uno (en blanco o partiendo de otro). Y lo que sabe el equipo, en tres bloques: **Skills**, **Reglas** y **Plantillas**; cada tarjeta dice para qué sirve y qué agentes la usan (o «sin usar»), y se abre en una ventana donde cambiás su contenido y marcás quién la usa; cada bloque tiene su botón para crear una nueva. Una skill puede tener, además de su contenido, **Archivos de la skill**: las guías que el agente abre cuando el tema toca (`references/`), plantillas y datos (`assets/`) y programas (`scripts/`), como en el estándar de las skills; en su ventana los agregás, los subís desde la PC, los cambiás o los quitás, y opensoma los copia con la skill a cada herramienta. **Importar skill** trae una skill que ya tenés en una carpeta (la que tiene el `SKILL.md`, o una carpeta con varias skills adentro), con todos sus archivos; si ya hay una con ese nombre, pregunta antes de reemplazarla. Debajo, el bloque **Integraciones**: los servicios de afuera que usa el equipo (Notion, Jira, GitHub…), cada uno con si está **lista**, **falta conectar** o **falta la clave**, y qué agentes lo usan; se abre en una ventana para marcar quién la usa o sacarla del equipo, y **Nueva integración** la suma eligiéndola de la lista y marcando sus agentes. Conectarla (iniciar sesión o cargar su clave) se hace una vez, en Configuración → Integraciones (el botón **Conectar** de su ventana lleva ahí). A quién le pregunta cada agente no se configura: le puede preguntar a cualquiera del equipo y elige él. **Exportar** baja el equipo como archivo, y **Editar equipo** abre el orden del trabajo, las integraciones, las aprobaciones y los límites |
| **Equipos → editar (Armar equipo)** | Las etapas del equipo una debajo de la otra, numeradas en el orden del trabajo (Planificación, Por cada tarea, Cierre, Entrega), con los agentes en tarjetas compactas: quién es, en qué herramienta y con qué modelo corre (se cambia ahí mismo), su respaldo y cuántas skills y reglas tiene. Todo agente que no es de Planificación hace las tareas que le asigna quien planifica (si no tiene, se las pide); en **Por cada tarea**, **Cuando termina una tarea, se la pasa a…** arma la fila (quién la revisa o la prueba después), y se separan quienes **hacen las tareas** de quienes **las reciben después**. Los agentes de la misma familia (redactor-1 … redactor-8) van juntos en un grupo con su resumen (cuántos y en qué herramientas); desde 4 arranca plegado: cada uno se ve como una ficha chica que se toca para editarlo, y **Ver uno por uno** despliega las tarjetas. A la derecha, integraciones, packs y calidad y límites |
| **Armar con IA** | Que un agente te proponga uno o varios equipos (ver [13](13-armar-equipos-con-ia.md)) |
| **Configuración → Herramientas de IA** | Las herramientas de IA instaladas, si tienen la sesión iniciada y con qué cuenta están; desde ahí se instalan y se inicia sesión. Los modelos de cada una se ven en el inicio de opensoma, tocando la herramienta |
| **Configuración** | **Herramientas de IA** (instaladas, sesión y cuenta), **Consolas**, **Integraciones** (Notion, Jira, GitHub, Drive…: las **conexiones del proyecto**, que se configuran acá aunque todavía no tengas equipo; las usa **Armar con IA** para leer de dónde sale el trabajo, y en **Equipos → Integraciones** elegís qué agentes las usan), **Claves** (cifradas), **Mobile** (el celular y tu cuenta de opensoma), **Repositorio** (a qué repositorio de opensoma fue este proyecto: se conecta solo, no hay nada que elegir); en **Apariencia**, el tema, la densidad y el **idioma** |

Cada tarjeta carga por su cuenta y muestra un ícono girando mientras tanto (por ejemplo, **Herramientas de IA**
la primera vez puede tardar unos segundos: le pregunta a cada herramienta con qué cuenta está). Mientras carga podés
seguir usando el resto de la pantalla y cambiar de pantalla. Después recuerda el resultado un minuto; para verlo al
instante, **Configuración → Herramientas de IA → Volver a revisar**.

## Cambiar el idioma

opensoma está en castellano y en inglés. Elegí **Español**, **English** o **El de la PC** (la que viene de entrada:
sigue el idioma del sistema) desde cualquiera de estos lugares:

- **El inicio de opensoma**: arriba a la derecha, **Idioma**, al lado de «Vincular celular…».
- **El menú de la ventana**: **Ver → Idioma** (anda en el inicio y dentro de un proyecto).
- **Dentro de un proyecto**: **Configuración → Apariencia → Idioma**.

Cambia enseguida lo que estás viendo y el menú de la ventana. Los avisos de escritorio y del celular también salen en
ese idioma.

Todo el panel y opensoma pasan al idioma elegido; por ahora siguen en castellano la app del celular y algunos textos que arma el motor (por ejemplo, las notas de cada herramienta). El idioma en que trabajan los agentes de un
equipo es otra cosa y no cambia con esto.

## La Oficina

> Con la app en inglés, la Oficina también habla en inglés: los globos de los agentes, el diario, el pizarrón y las
> pantallas de la pared. Lo que es de tu sesión (el pedido, las tareas, lo que escriben los agentes) queda en el
> idioma en que se escribió; la demo es una sesión de ejemplo en castellano.

Tu equipo de agentes trabajando como personas en una oficina de día, en vista isométrica. La oficina ocupa toda la
pantalla, con los controles en una barra arriba.

### El puesto de cada rol

- Cada rol en su **puesto**: un escritorio con tres monitores y su silla. Los monitores muestran lo que está haciendo
  (renglones que corren mientras escribe, más tenues si espera, una alarma roja si se trabó, apagados si no está).
- Cuando un agente le **consulta o le devuelve un trabajo** a otro, se ven como en una videollamada: en el monitor del
  medio de cada puesto aparece el otro agente en grande, con el borde del color de lo que es (una consulta o una
  devolución) y las barritas de la voz de quien habla. Dura mientras sigue pendiente; al resolverse queda verde un
  momento y vuelve lo de siempre.
- Sobre el puesto aparece una **plaquita con la herramienta** solo cuando cambia o tiene un problema, y gira con un
  efecto distinto si se quedó sin cupo, falló, no tenía sesión, se colgó, abría consolas, la rescató otra herramienta, se escaló
  a una más capaz o la cambiaste vos (si todas se quedan sin cupo, el agente se duerme en su puesto con un reloj hasta
  la renovación).
- Lo que dice cada agente aparece en un **globito de diálogo**, como en una historieta: blanco y redondeado, con la
  colita hacia el agente y un circulito con el color de lo que pasa (celeste, verde con ✓ si salió bien, amarillo con !
  si es un aviso, rojo con ✕ si falló). El texto se escribe letra por letra, con tres puntitos mientras escribe. Lo que
  dice Vos sale en el mismo globito.
- Cada agente es una **persona** con su ropa, su peinado y sus colores (los podés cambiar con **Vestir al equipo**, más
  abajo). Su nombre está en su ficha.

### El ciclo de cada tarea

- Quien la empieza saca la **tablet** de la tarea del archivador, va al **pizarrón**, toca su tarjeta (recién ahí
  pasa a «En curso») y vuelve a su puesto con la tablet; cuando sigue otro rol (de quien hace a quien prueba o revisa), le lleva la tablet.
- Una **devolución** es una tablet **naranja** con el motivo en el globito y el cartel «Vuelta N» sobre el puesto de quien
  la corrige (si la devuelve la verificación, le llega directo al puesto).
- Al terminar, el último que la tuvo lleva la tablet **verde** al pizarrón y la tarjeta pasa a «Hechas»; una tarea
  trabada queda en rojo con el motivo, y una salteada en gris. Las tarjetas muestran ↺ con las veces que se devolvieron
  y ✓ si la verificación pasó.
- **Vos** está siempre en la oficina: entra una vez y se queda. Sin nada para vos, pasa el rato en la cocina (un café,
  un sillón, la consola). Cuando una tarjeta llega a «Trabadas» va al pizarrón y la lee un ratito (un globito con
  renglones que se cargan, como si leyera); con una «Hecha» ya no va.
- Si un rol trabaja en dos tareas a la vez, aparece una copia suya, que llega por el **ascensor** (la puerta de
  ascensor en la pared del fondo, al lado del rack: se abre mientras llega) y se desvanece al terminar (su puesto queda
  apagado). Un agente que sigue con una herramienta de respaldo, o al que le cambiaste la herramienta, va hasta el
  ascensor: la puerta se abre, entra, se cierra, el indicador de arriba muestra que el ascensor baja y vuelve a subir,
  se abre otra vez y sale con la herramienta nueva.

### Consultas y devoluciones

- Mientras una **consulta entre agentes** no se responde o una **devolución** no se corrige, queda un **hilo de luz**
  en arco entre los dos puestos, con chispas que viajan hacia quien tiene que responder o corregir (cian con «?» si es
  una consulta, naranja con «↺» si es una devolución; si devolvió la verificación, sale del rack).
- Sobre el agente late un ícono: «?» sobre quien preguntó y espera, «↺» con el número de vuelta sobre quien corrige.
- Cuando se resuelve, el hilo se pone verde y se desvanece. En el momento en que llega, del piso del puesto que la
  recibe sale una onda de luz.
- En una **pregunta entre roles**, quien pregunta se queda en su puesto hasta que le contestan: la pregunta viaja por
  el tubo del techo y los dos se ven en la videollamada de sus monitores.
- Los pases y las consultas entre agentes también viajan por los **tubos de luz** del techo: una cápsula brillante sale
  del puesto de quien la manda, cruza en arco por arriba y baja en el de quien la recibe (cian con «?» si es una
  consulta, del color de la tablet si es una tarea o una devolución). Va por el tubo cuando quien la manda está ocupado en
  otra cosa y, si no, una vez caminando y la siguiente por el tubo.

### Vos y tu puerta

- La **mano levantada** cuando alguien tiene una consulta para vos; quien **espera tu aprobación sentado en la sala de reuniones** (y vos
  aparecés al lado, animado: con la tablet si falta tu aprobación, pensando si hay consultas, escribiendo mientras
  chateás con un agente).
- **Vos** entra por tu puerta (una puerta de vidrio corrediza) a dejar las tablets de la orden en el **archivador**
  (con la especificación y lo de la sesión anterior), a llevar tus respuestas, a dejar tus indicaciones, a tomar el
  control de un paso y a festejar al final. Cada agente trabaja en su escritorio, también los que planifican, y
  mientras se crean las tareas **aparecen solas en el pizarrón**.
- Quien te consulta va a tu puerta y deja la burbuja «?»; quien espera tu aprobación sube a la sala de reuniones con la carpeta de lo hecho, Vos se para junto a la pantalla y el
  cartel «Espera tu aprobación» queda arriba hasta que apruebes o pidas cambios. Tu
  puerta, sin nada que aprobar, muestra su detalle.
- Si un agente espera mucho (sin cupo o tu respuesta) va a la **cafetera de la cocina** y vuelve con la taza.
- De tanto en tanto, mientras el equipo trabaja y nadie te necesita, **Vos va a la cocina**: se hace un café y después
  se queda en algún lugar (un sillón, una mesa, la heladera, las máquinas), como los agentes que descansan.

### Las paredes, el rack y el resto de la sala

- El **cambio de turno** cuando una herramienta se queda sin cupo.
- El **pizarrón** con una tarjeta por tarea que se mueve de columna.
- Tres pantallas de **observabilidad** en la pared:
  - **consumo**, como el tablero de una nave: los tokens de la sesión y una barra por herramienta del equipo que sube en
    vivo con lo que consumió, con su **reserva de energía** al lado (llena mientras tiene cupo, vacía y parpadeando en
    rojo cuando se quedó sin). Cuando una se queda sin cupo, o hay un aviso de consumo alto, el borde titila en rojo y
    gira una alarma suave unos segundos (las herramientas no dicen cuánto cupo les queda, solo cuándo se acabó);
  - **tareas**: el avance y lo que consumió cada una;
  - **calidad**: pruebas que pasaron y fallaron, pasos con error y retrabajo.
- El **rack** (dos gabinetes blancos de servidores con la puerta de vidrio oscuro y leds que titilan: verdes en reposo, ámbar y cian con una luz que los
  barre mientras corre la verificación, todos verdes si pasó y rojos si falló). La **verificación y la integración** se
  hacen en el rack.
- La **cocina**, adelante, donde descansan los agentes sin trabajo (ver «La oficina y su equipo», más abajo).
- Por la **ventana** se ve la ciudad a la hora de tu PC: amanece, es de día (con sol y nubes), atardece y anochece
  (con luna y estrellas); las ventanitas de los edificios se van prendiendo al caer el sol.
- El **cierre** recorre los puestos juntando el trabajo; la **entrega** sale por la ventana (y si vuelve con cambios,
  entra por ahí).
- Un pedido tuyo muestra su ruta sobre el pizarrón.
- El **informe final** queda flotando sobre el archivador (tocá el archivador, la hoja que flota o su cartel «Informe final · tocá para leer» para leerlo).
- El **mapa del código** (qué archivos tocó cada agente en la sesión y si dos cambiaron el mismo, en rojo y primero) está en la ventana **La sesión**: ves venir el conflicto antes de juntar el trabajo.

### Luz de ambiente

La **luz de ambiente** te dice de un vistazo cómo va la sesión: **cian** mientras trabajan, **amarilla** y latiendo si
te espera (una aprobación o consultas), **violeta** si alguien se quedó sin cupo, **roja** y latiendo si se frenó,
**gris** si la detuviste y **verde** cuando terminó bien; al cambiar, pasa de un color a otro de a poco.

### Fin de nivel

Cuando la sesión que estás mirando termina bien, aparece la **pantalla de fin de nivel**, como en un juego, con
**estrellas** (tres si todo salió a la primera, dos si hubo correcciones, una si quedaron tareas trabadas o salteadas),
el equipo festejando, las tareas hechas, el tiempo, el consumo, las correcciones, las verificaciones y **quién más
trabajó**. Desde ahí leés el **informe final**, arrancás una **nueva sesión** o vas a la sesión. Si la cerrás, la volvés
a abrir con **Resultado**, arriba.

### Equipos grandes: cámara, minimapa y zonas

La sala crece si el equipo es grande. Si es tan grande que no se leería entera en la pantalla, la Oficina se acerca a un
tamaño legible y se mueve como en un juego de rol:

- **Arrastrá** para moverte (o usá las flechas del teclado); la **rueda** (o **＋** y **－** arriba a la derecha) acerca y
  aleja.
- Arriba a la derecha está el **minimapa** con toda la oficina, un punto por agente (amarillo si te necesita, rojo si se
  trabó) y el recuadro de lo que estás viendo: tocalo para ir ahí.
- Sola, la cámara **sigue la acción** (lo que te necesita primero: una aprobación, una consulta, algo trabado; después
  los pases y quien está hablando). Si tocás un agente, lo sigue mientras camina; si la movés a mano, se queda donde la
  dejaste hasta que tocás **Seguir la acción**.
- Si alguien te necesita fuera de lo que estás viendo (espera tu aprobación, te consulta o se trabó), aparece un aviso
  en el borde de la pantalla, del lado donde está, por ejemplo «tester-3 te consulta →»: tocalo y la cámara va hasta él.
- En la ficha de cada agente está **su mazo**, como en un juego de rol. Cada carta es algo de verdad de tu equipo: la
  **clase** (su rol), el **arma** (la herramienta y el modelo con que trabaja), las de **respaldo** (a cuál pasa si la
  suya se queda sin cupo), los **poderes** (sus skills) y los **objetos** (las integraciones que puede usar). Tocá una
  carta para darla vuelta y leer para qué sirve. Solo muestran: el equipo se cambia en **Equipos**. En la sesión de
  otra PC se ve solo el arma. En la **app del celular** está el mismo mazo (se desliza de costado) y los mismos logros.
- Cada agente va ganando **cartas de logro** por lo que hace de verdad en la sesión: **A la primera** (sus tareas no
  volvieron ni una vez), **Ojo de halcón** (devolvió trabajos para corregir), **Incansable** (quien más trabajó),
  **Segunda vida** (siguió con una herramienta de respaldo), **Buen compañero** (respondió consultas), **Pregunta a
  tiempo**, **Maestro de cartas** (usó tres o más cartas distintas), **Ahorrador** (quien menos gastó por paso) y
  **Entrega**. Cada una tiene su **rareza** —común, rara, épica o legendaria— según el número que la explica. Aparecen
  primeras en el mazo del agente y, cuando la sesión termina, se **revelan de a una** en la pantalla de fin de nivel.
  Si la sesión termina con tres estrellas, el equipo entero gana la legendaria **Nivel perfecto**.
- La **demo** también tiene mazos (inventados) y logros, y sus agentes usan una carta en cada paso: sirve para ver todo
  esto sin una sesión de verdad.
- Cuando un agente **usa un poder o un objeto** (abre una skill o llama a una integración), esa carta salta un momento
  sobre su agente, con su nombre.
- Para ir a un agente desde las ventanas: en su ficha, **Ver en la oficina**; en el pizarrón, tocá el agente de una
  tarea. La cámara va hasta él, lo sigue y se abre su terminal.

Con un equipo grande, además, la oficina se arma **por zonas**, de atrás hacia adelante: **Planificación**, una zona por
cada grupo de roles que trabaja (por ejemplo **Dev backend**, **Tester**, **Revisor**) y **Cierre y entrega**:

- Cada zona tiene el piso cuadriculado de su color, un pasillo detrás de sus puestos y, en la pared de la
  izquierda, a la altura de la zona, **el tablero de la zona**: una pantalla con el marco de su color (en la pared no
  tapa ni puestos ni agentes). En ella, un cuadradito por cada tarea que tiene esa zona, en las mismas cuatro columnas del
  pizarrón (las que ya pasó a otra zona cuentan como hechas; si hay una trabada, el marco titila en rojo). **Tocando el
  tablero de la zona** se abre el tablero de esa zona, con sus tareas en las cuatro columnas, y tocando una tarea ves
  su detalle, como en el pizarrón.
- Las tres pantallas de observabilidad pasan a la pared de la derecha, junto al pizarrón. En lo que queda libre de esa
  pared aparecen el **avance por zona** (una barra por zona con su color que se llena con lo hecho, más tenue lo que
  está en curso y en rojo lo trabado) y el **cartel de noticias** (una tira de luces por la que pasa lo último del
  diario de la oficina). Tocando cualquiera de los dos se abre el pizarrón.
- El pizarrón de la pared pasa a ser el resumen de toda la sesión: cuántas tareas hay en cada columna. Las zonas chicas
  van una al lado de la otra.
- Lo que se pasan entre zonas viaja por los tubos de luz del techo.

### Lo que abrís y cómo queda

- Si salís de la Oficina y volvés (o recargás la página), la encontrás **como la dejaste**: cada agente donde estaba, con
  lo que llevaba, y lo que pasó mientras no mirabas se anima al volver. Con la sesión detenida o frenada, todos se
  quedan quietos donde están, y al retomarla siguen desde ahí.
- **Al entrar, la Oficina se pone sola en el estado de la sesión**, la hayas arrancado o retomado desde Sesiones, desde
  el celular o desde la Oficina: si una está trabajando, la ves en ese punto (cada agente en lo suyo, el pizarrón al
  día); si quedó frenada o esperándote, la ves así, con luces bajas y la barra **«Cómo seguir»** arriba; si la última
  terminó, la ves terminada (con **Resultado** arriba); y si el proyecto todavía no tiene ninguna sesión, primero
  aparece la pantalla de **«Nueva sesión»** (también con **＋ Nueva sesión**, en el selector), con el mismo formulario
  de Sesiones, y al lanzarla entrás al juego.
- **«Cómo seguir»** tiene lo mismo que la sesión: **aprobar o pedir cambios**, **responder las consultas**,
  **retomar**, **detener** y destrabarla (indicación al rol, saltear una tarea, otra herramienta). También se abre
  tocando tu puerta, a Vos, o desde la ficha del agente que te consulta o se trabó. Apenas aprobás, pedís cambios,
  retomás o la destrabás, se cierra y el juego se ve borroso con una pantalla de carga hasta que la oficina se pone al
  día; así no queda la ventana abierta como si no hubiera pasado nada.
- Mientras se abre (o mientras una sesión recién lanzada arranca) aparece una pantalla de carga con los agentes, y la
  oficina entra sola cuando el equipo empieza (si la sesión arrancó hace menos de un minuto, ves desde el principio: Vos
  entrando con la orden).
- Arriba a la izquierda, una **consola** transparente muestra lo mismo que la sesión: la **actividad** en
  vivo (cada paso de cada agente y lo que hace), las **consultas** entre agentes (pregunta y respuesta) y las
  **devoluciones**; con **–** se minimiza a una pastilla (en el celular arranca minimizada).
- Si tenés opensoma en varias PCs con la misma cuenta, el selector **Piso** (arriba, a la izquierda) cambia a la
  oficina de otra PC: elegís la PC y, si tiene varios proyectos, cuál mirar (si no, el que tiene abierto). Mientras
  mirás otro piso aparece **Solo mirar**: ves sus sesiones en vivo, el pizarrón, las pantallas y el fin de nivel, pero
  no aprobás, ni respondés, ni chateás (eso, en esa PC o desde el celular).
- Arriba elegís la sesión (o **＋ Nueva sesión**) y qué mirar: **En vivo** (cómo está ahora y lo que va pasando),
  **Repetir** (la sesión desde el principio, con su ritmo comprimido, ×1 o ×3) o **Demo** (un equipo inventado, para
  mostrar opensoma sin un proyecto; con **Equipo grande**, unos 50 agentes, para ver cómo se mueve la cámara por la
  oficina y el minimapa; con **Varias oficinas**, un edificio con dos oficinas por piso (en cada una se ve su equipo) y
  sus ascensores: pasá el puntero por una oficina para ver de quién es, tocala para entrar y **Volver al edificio**
  para salir; la rueda acerca y arrastrando se mueve).
- **El archivador** (contra la pared izquierda): cuando un agente toma una tarea, pasa por ahí, abre un cajón y saca
  su tablet antes de ir al pizarrón; cuando la termina, la guarda ahí. Vos también deja ahí las
  tablets de la orden al empezar, y ahí queda el informe final (tocá el archivador para leerlo).
- **Carpetas**: lo que los agentes y Vos llevan de un lado a otro (una tarea, una devolución, la orden, tu respuesta)
  es una tablet del color de lo que es. El mapa del código (qué archivos toca cada agente y si dos chocan) está en la ventana
  **La sesión**.
- **La sala de reuniones** (en el entrepiso del fondo a la derecha, al que se sube por la escalera): cuando un agente te hace una consulta, va a sentarse ahí y
  Vos entra y se para junto a la pantalla hasta que la respondés; y cuando otra oficina del proyecto te pide algo, su
  Vos entra por tu puerta, se sienta, y el tuyo arma la reunión con quien lidera tu equipo hasta que le respondés.
- **La oficina y su equipo**: la Oficina es una oficina de día, con escritorios y **personas** (y el edificio de varias oficinas, igual: de día, y cada oficina con su cocina). Arriba está
  **Vestir al equipo**: elegís el género, la ropa de arriba y de abajo, el peinado y los colores de la piel, el pelo,
  la ropa y el calzado de cada agente, y lo ves caminando mientras probás. Queda guardado en el proyecto (lo ves igual
  en todas las sesiones y en el celular); también podés vestir a **Vos**, que va primero en la lista; **Al azar** arma uno cualquiera y **Como estaba** vuelve al que le tocaba.
  El equipo descansa en la **cocina**, adelante de la sala: el que no tiene trabajo se hace un café, saca
  algo de la heladera y lo come, calienta algo en el microondas, compra una gaseosa o un snack en las máquinas, se sienta en el desayunador, en una mesa o en el
  sillón, y charla con quien tenga al lado; quien está solo agarra el celular de a ratos (habla o escribe mensajes). En
  el **rincón de lectura**, en la esquina de adelante (dos bibliotecas en L y, sobre una alfombra, dos sillones con una mesita y una lámpara), siempre que haya
  quien descanse, uno saca un libro de una biblioteca, lo lleva a un sillón y se sienta a leerlo. Cada tanto cambian de lugar. También hay un rincón de juegos: cuando dos se
  sientan frente a la tele, se prende con un juego de plataformas. La oficina arranca viéndose entera y la
  podés acercar con la rueda, moverla arrastrando y usar el minimapa y los botones **+** y **−** de arriba a la derecha.
- **Con el proyecto en dos o más PCs**, la Oficina arranca en ese edificio con las oficinas de verdad, una por PC,
  y los ítems del proyecto en la vereda para lanzarlos desde ahí. Cada oficina tiene **su color**: su Vos lleva el
  saco de ese color y un cartel con su equipo («Backend Java»), en el edificio y dentro de su oficina, así sabés de
  quién es cada uno; el mismo color marca su piso en Pisos y se ve igual en el celular. Está explicado en
  [16 · Vincular tus PCs](16-vincular-pcs.md).

### Ventanas

- Tocá **un agente** y se abre su **ficha** (más abajo). Tocá **su puesto** (su escritorio, sus monitores) y se
  despliega al lado su **terminal** (su consola): lo que está haciendo
  en vivo, línea por línea (cada archivo que lee o edita, cada comando, lo que escribe, y cuándo empieza y termina cada
  paso, con la hora), unida a su puesto por un cono de luz (lo proyecta el puesto: por dentro viajan puntitos de datos, más rápido si está trabajando). Queda junto al puesto aunque el agente camine, y se abre del lado donde
  hay lugar; podés tener hasta tres abiertas (una por agente) y se cierra con **✕** o tocando de nuevo el puesto.
- Todas las ventanas de la Oficina (la terminal, la consola, el chat, el pizarrón, la ficha, las pantallas de la pared,
  la verificación, «Cómo seguir», el informe y el fin de nivel) se **mueven** arrastrándolas desde arriba (la rayita
  del medio, o cualquier lugar de arriba que no sea un botón) y se **agrandan o achican** desde la esquina de abajo a la
  derecha; quedan así la próxima vez, y con **doble clic arriba** vuelven a su lugar y su tamaño de siempre. Una
  terminal que movés se queda donde la pusiste (el haz de luz sigue apuntando a su puesto); con doble
  clic vuelve a su lugar. Si subís a leer algo anterior, deja de bajar sola hasta que vuelvas al final.
- Tocando al agente (o desde la terminal, con el botón de la tarjeta) se abre su **ficha**: su retrato grande, qué está
  haciendo, con qué herramienta y modelo, la tarea en la que está, en cuántas trabajó, si tiene consultas para vos, lo
  último que hizo, sus tareas (tocá una y se abre en el pizarrón) y su historial.
- Tocá una pantalla de la pared y se abre su detalle, con pestañas **Consumo** (por agente y por
  herramienta), **Tareas** (tocá una y se abre en el pizarrón) y **Calidad** (errores, retrabajo y comandos con salidas
  gigantes): son los datos de la pantalla Observabilidad para esa sesión (en la demo, inventados).
- Tocá el **rack** y se abre la **verificación**: la que está corriendo (de qué tarea, qué agente
  la llevó, con qué comando y hace cuánto), cuántas pasaron y fallaron en la sesión, y el historial paginado; abrí una
  del historial para ver el final de lo que devolvió (la última que falló aparece abierta).
- El **pizarrón** abre el **pizarrón de tareas**: cada tarea en su columna (Por hacer, En curso,
  Hechas, Trabadas), con desplazamiento para ver todas, y los retratos de los agentes que trabajan o trabajaron en ella
  (el que trabaja ahora, latiendo); en el detalle, cada paso de «Lo que hizo el equipo» lleva el retrato de su agente.
  Tocá una para ver su detalle completo en la misma ventana, igual que en la pantalla de la sesión (descripción,
  criterios, plan, notas, lo que hizo el equipo); con **Volver al pizarrón** regresás a las columnas. Arriba, **La
  sesión** muestra el resumen y **Diario** el **diario de la oficina**, paginado; **Ir a la sesión** lleva a responder o
  aprobar.
- Con **Abrir sola al iniciar una sesión** prendido, cuando una sesión arranca aparece una ventanita en la esquina con
  la oficina en vivo, en cualquier pantalla: la podés agrandar, minimizar o cerrar para esa sesión. Si ya estás en la
  Oficina (mirando otra sesión o el edificio), pasa sola a la que arrancó: también a una que llegó sin que la lances
  vos, como la ayuda a otra oficina.

### Chatear con un agente

La ficha de cada agente tiene un botón **Chat**: abre al costado de la escena un chat con ese agente para
darle indicaciones o preguntarle algo, con archivos adjuntos (el clip, pegar una captura con Ctrl+V o arrastrar); es el
mismo chat de la pantalla de la sesión (la conversación queda guardada ahí).

- **El chat es parte del juego:** mientras el agente responde ves en la burbuja qué está haciendo (qué archivo lee, qué
  consulta) y cuántos segundos lleva, y su agente lo va diciendo desde su puesto. Si minimizás el chat para seguir
  mirando la oficina, la respuesta aparece en un globo sobre el agente, con el principio del texto y **Ver completo**
  para abrirla entera. Arriba de donde escribís hay **pedidos rápidos** («¿En qué andás?», «Resumime lo último»,
  «Explicame el cambio», «¿Algún problema?»): un toque y se manda.
- **El chat sigue la conversación de la herramienta:** el primer mensaje arranca al agente de cero; los siguientes
  retoman esa misma conversación, así que no vuelve a leer todo y contesta más rápido. Si la herramienta ya no la
  tiene guardada, arranca de nuevo solo (lo avisa en el chat) y tarda como el primero.
- **Si el agente está trabajando** en un paso de la sesión, no le podés mandar el mensaje: el chat muestra un aviso
  amarillo animado («está ocupado», con la tarea en la que está) y su agente te lo dice desde su puesto. Podés dejar
  escrito el mensaje; cuando termina, el chat avisa «ya está libre» y lo mandás. (Si los dos trabajaran a la vez,
  su herramienta correría dos veces sobre los mismos archivos.)
- Podés tener un chat con cada agente: el que abrís queda desplegado y los demás se **minimizan** como pastillas abajo
  (también con el botón **–**); al pasar el mouse por una pastilla aparece una **✕** para cerrar ese chat (la
  conversación queda guardada en la sesión).
- Cuando le escribís, el agente va a su puesto y trabaja mientras te responde; al terminar, vuelve a quedar libre.
- Si un agente te responde mientras su chat está minimizado, su pastilla se pone amarilla, late y dice «respondió»;
  tocala para ver la respuesta.

Fuera del chat, la Oficina solo mira: no cambia nada de la sesión. En la demo no se puede chatear.

## Mientras una sesión trabaja

En la actividad en vivo de la sesión aparecen, además de lo que hace cada agente, los avisos de opensoma cuando algo
no sale como se esperaba: una herramienta sin uso, un modelo que no existe, una herramienta colgada. En casi todos
los casos **la sesión sigue sola** con otra herramienta (respaldo o **rescate**) y no se pierde nada. Qué significa
cada aviso: [Problemas frecuentes → Durante la corrida](07-problemas.md#durante-la-corrida).

Cada agente tiene un **avatar**: el mismo agente para todos, con un color propio. Dentro de un equipo no se repite
(hasta 12 agentes) y un agente conserva su color en la sesión y en **Armar equipo**. No depende de qué hace el rol:
los equipos son de cualquier área.

El botón **Cambiar** de cada rol cambia su herramienta o modelo para lo que queda de la sesión (no el que está
trabajando en ese momento).
