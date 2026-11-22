# Flujos de la Oficina

> **Cómo se ve en la Oficina cada cosa que pasa en una sesión**, de punta a punta. Empezó como borrador para decidir
> (las casillas **❓ Decidí** quedaron marcadas con lo que elegiste) y hoy **todo lo de este documento está hecho**, en
> el panel. El juego estuvo también en el celular y después se sacó de la app: donde un flujo dice «en el celular»,
> es de cuando estaba (hoy, desde el celular, la sesión se sigue en su pantalla y con las otras oficinas se habla por
> Meet). En cada flujo, «Hoy» y «Propuesta» quedaron como se diseñaron, pero contados como se ven
> en la sala de hoy (la oficina de día, con personas); las diferencias con lo diseñado están en la **sección 6**. Lo
> que se sumó al juego después del diseño (la terminal de cada agente, las luces de ambiente, el fin de nivel, el
> panel de consumo, los tubos de luz, la aspiradora, el ascensor, la cocina, la sala de reuniones…) está en la
> **sección 7**. Cuando se suma algo al juego, se anota acá.
>
> Marcas: ✅ hecho · 🆕 nuevo (al diseñarlo) · 🔧 hecho, pero cambiado al probar · 🎨 con arte propio (hecho en Blender).

---

## 0. Reglas que valen para todos los flujos

1. **La oficina muestra lo que pasa de verdad, no inventa.** Cada animación sale de un evento real de la sesión
   (`events.jsonl`) o de su estado (`state.json`). Si no se sabe algo, el agente se queda tranquilo en vez de actuar.
   Así lo que ves en la oficina siempre coincide con la pantalla de la sesión.
2. **Agnóstica.** Habla de roles, tareas, revisiones y entregas, nunca de "código" o "tests" en los textos: el mismo
   juego sirve para un equipo de software, un estudio jurídico o una agencia de marketing. Lo que muestran los
   monitores de los puestos depende de lo que el agente diga que hace.
3. **Un agente = un rol.** Cada agente es una persona vestida como la elegiste. La herramienta y el modelo son "lo
   que usa": cambian sin que cambie el agente. Si un rol trabaja en dos tareas a la vez, aparece una **copia** del
   mismo agente (`dev·2`).
4. **Se entiende de un vistazo.** Un globito por agente a la vez (el más importante gana); lo que pasa muy rápido se
   resume. Todo queda en el **Diario** y en el historial de cada tarea.
5. **El juego está solo en la PC.** Se diseñó igual para la PC y el celular (el motor, el dibujo y el arte se
   copiaban a la app); después el juego se sacó del celular, y lo que este documento dice del celular quedó como
   historia del diseño.
6. **Tres formas de mirar:** *En vivo* (lo que ya pasó aparece de una, sin animar, y lo nuevo se anima), *Repetir*
   (la sesión desde el principio, con su ritmo comprimido, ×1 o ×3) y *Demo* (una sesión inventada que tiene que
   pasar por **todos** los flujos de este documento, así sirve para mostrar opensoma).
7. **La oficina está siempre en el mismo estado que la sesión** (FA) y **deja hacer lo mismo que la pantalla de la
   sesión:** arrancar una nueva, reanudarla, aprobar o pedir cambios, responder consultas, destrabarla (FR) y chatear
   con un agente. Usa exactamente lo mismo que Sesiones (las mismas validaciones y la misma API): no hay dos maneras
   distintas de hacer algo, hay dos puertas para lo mismo.

---

## 1. El mapa de la oficina (qué es cada lugar)

Lo que se lleva de un lado a otro son **carpetas** de colores (una tarea celeste, una devolución naranja, una
tarea hecha verde, una rama violeta, la orden dorada, tu respuesta blanca) y, en la entrega, una caja de archivo
(`drawFolder`, `CARRY_COLOR`).

| Lugar | Para qué se usa | Estado |
|-------|-----------------|--------|
| **Puesto** de cada rol (escritorio con tres monitores y su silla, sin divisiones: la sala queda abierta) | Donde trabaja, sentado. Los monitores muestran lo que hace (renglones que corren si trabaja, quietos si no, en rojo si se trabó, apagados si no está; el del medio, la videollamada con otro agente). Tocando el puesto se abre su terminal (sección 7) | ✅ |
| **Cocina** (al frente de la sala: cafetera, heladera, microondas, dispenser, máquinas de gaseosas y snacks, desayunador, mesas, sillón con tele para jugar) | Donde descansa el equipo sin trabajo; cada uno tiene su lugar y cada tanto pasa a otro. Al terminar un recado (llevar una carpeta, dejar la tarjeta) sin otra cosa que hacer, va directo a la cocina: si volviera a sentarse parecería que trabaja. Vos también pasa ahí su rato libre | ✅ 🎨 |
| **Pizarrón** (pared derecha) | Las tareas en 4 columnas: Por hacer · En curso · Hechas · Trabadas. Las chispas de lo barrido llegan a «Hechas» | ✅ |
| **Tu puerta** (pared derecha: de vidrio, corrediza, con lector de tarjetas) | Por donde entra Vos (y la visita de otra oficina); donde un agente espera tu aprobación y quedan las burbujas de las consultas | ✅ |
| **Sala de reuniones** (en un entrepiso al fondo a la derecha, con escalera, mesa larga, sillas y pizarra) | Donde el agente que te hace una consulta va a sentarse a esperarte con Vos, y donde se arma la reunión con la visita de otra oficina (sección 7) | ✅ 🎨 |
| **Rack** (fondo: gabinetes blancos con puerta de vidrio oscuro y sus leds) | La verificación (el comando que prueba todo lo integrado) y la integración | ✅ |
| **Dron** (de cuatro hélices) | Da vueltas; durante la verificación se queda sobre el rack; trae ramas y devoluciones de la verificación | ✅ 🎨 |
| **Pantallas de la pared** (consumo, tareas, calidad) | Observabilidad de la sesión. La de consumo es un **tablero de nave** (sección 7) | ✅ |
| **Archivador** (contra la pared izquierda; en el motor sigue llamándose `mesa`, y lo que guarda, `world.table`) | Donde Vos guarda las carpetas de **la orden** al arrancar (F1); de un cajón saca su carpeta quien toma una tarea y ahí la guarda quien la termina; arriba flota el **informe final** al terminar (F18) | ✅ 🎨 |
| **Tubos de luz del techo** | Por donde viajan las cápsulas de algunos pases y consultas entre puestos (sección 7) | ✅ |
| **Base de la aspiradora** (contra el borde derecho, delante de la sala de reuniones) | Donde duerme; sale a barrer cuando se cierra una tarea (sección 7) | ✅ 🎨 |
| **Ascensor** (una puerta de ascensor en la pared de atrás, al lado del rack) | Por donde llegan las copias en paralelo y por donde pasa un agente que cambia de herramienta (sección 7) | ✅ |
| **Ventana** | Por donde **sale la entrega** (F17) | ✅ |

❓ **Decidí — lugar de integración** (cuando opensoma junta el trabajo de una tarea con el del resto):
- [SI] A. El agente lleva la carpeta al **rack** (integrar y verificar quedan en el mismo lugar). *Mi recomendación.*
- [ ] B. Un lugar nuevo: una **terminal de integración** al lado del rack 🎨.
- [ ] C. No se muestra la integración: solo el cambio de columna en el pizarrón.

---

## 2. Cómo es una sesión (para ubicarse)

```
[Nueva sesión desde Sesiones, Nueva (celular) o la pantalla de la Oficina (FA)]
        ─▶ Arranque ─▶ Planificación (analista, arquitecto, líder…) ─▶ Se arman las tareas en el pizarrón
        ─▶ Por cada tarea (varias a la vez): quien hace ─▶ quien prueba ─▶ quien revisa (y devoluciones ↺)
                                              ─▶ integración ─▶ verificación
        ─▶ Verificación final ─▶ Cierre (documentar, juntar) ─▶ [tu aprobación] ─▶ Entrega ─▶ Reporte y fin
```

En cualquier momento pueden pasar: preguntas entre roles, consultas a vos, cambios de herramienta o de modelo,
esperas por falta de cupo, alertas de consumo, chats tuyos con un agente, que tomes el control de un paso, que la
detengas o la retomes.

---

## 3. Los flujos, en el orden en que aparecen

### F0 · Abrir la oficina

> **Luz de ambiente ✅:** la oficina se tiñe suave desde los bordes según cómo va la sesión (ver la sección 7).

**Qué pasa:** entrás a la Oficina (qué se muestra según cómo está la sesión: ver **FA**), o elegís otra sesión en
el selector para mirarla.
**Hoy ✅:** la oficina aparece armada como está la sesión ahora (cada uno en su lugar, el pizarrón al día), con la
pantalla de carga mientras lee la sesión, y las luces se encienden de atrás hacia adelante.
**Propuesta:**
1. 🆕 Una entrada corta (1 s): las luces del piso se encienden de atrás hacia adelante. Solo al abrir (y al retomar),
   nunca en medio de la sesión.
2. Si la sesión ya terminó: el equipo está festejando (✅). Si se frenó: la sala en pausa, con un velo oscuro (✅), y
   el agente que la frenó con su "!" (🆕, ver F18).

### FA · Al entrar a la Oficina: se pone sola en el estado de la sesión 🆕

**La regla:** la Oficina **siempre muestra el mismo estado que la sesión**, sin importar desde dónde se arrancó, se
retomó o se frenó (Sesiones en el panel, Nueva en el celular, o la misma Oficina). No hay que elegir nada: al entrar,
la Oficina se fija cómo está la sesión del proyecto y se pone en ese punto.

| Cómo está la sesión del proyecto | Qué ves al entrar a la Oficina |
|----------------------------------|--------------------------------|
| **Trabajando** (arrancando, planificando, con tareas en curso…) | El juego **en el mismo estado**: cada agente en lo que está haciendo, el pizarrón con sus tareas en sus columnas, quien espera en tu puerta o en la sala de reuniones, los cambios de herramienta que ya pasaron. Lo que pasó antes se arma de una (sin animar) y desde ahí sigue en vivo |
| **Frenada o esperándote** (espera tu aprobación, tiene consultas para vos, la detuviste, se trabó, falló o se cortó) | El juego **en el mismo estado**, en pausa si está frenada, y arriba la barra **«Cómo seguir»** con lo que la destraba: reanudar, aprobar o pedir cambios, responder… (ver **FR**) |
| **No hay ninguna sesión en marcha** (nunca se arrancó una, o la última ya terminó) | Primero, **la pantalla de «Nueva sesión»** (la misma de Sesiones) que te pide los datos para arrancar. Al lanzarla, **entrás al juego con la puesta en escena** (F1) |

Esto vale igual si arrancás o retomás la sesión desde **Sesiones**: cuando después entrás a la Oficina, ya está en el
punto en que va la sesión. Y si tenés la Oficina abierta mientras arrancás o retomás desde otro lado, la Oficina se
pone sola en esa sesión.

**La pantalla de «Nueva sesión»** (sola, solo si el proyecto no tiene ninguna sesión; si no, cuando la pedís con ＋ Nueva sesión. Si apareciera cuando la última terminó, al terminar la que estás mirando taparía el festejo y el fin de nivel):
- Es una ventana a pantalla completa, **antes** del juego; atrás, borrosa, se ve la oficina con tu equipo
  descansando.
- Tiene **los mismos campos, avisos y validaciones que Sesiones**: equipo (si hay más de uno) con su chequeo y los
  datos del proyecto, de qué sesión parte, qué hay que construir, la especificación (Notion, link, texto o archivos;
  en el celular, archivos del proyecto), el aviso si esa especificación ya se trabajó, y los motivos por los que no se
  puede (falta el equipo, faltan claves, falta la orden).
- Para que nunca se separen, el formulario de Sesiones pasa a ser **un solo componente** que usan las dos pantallas
  (en el celular, lo mismo con la pestaña Nueva).
- Abajo, dos salidas por si no querés arrancar: **«Ver una sesión anterior»** (abre el selector) y **«Ver la demo»**.
- Al tocar **«Poner a trabajar al equipo»**: se lanza igual que desde Sesiones; si faltan datos del proyecto, se
  abre el mismo formulario de datos y, al guardarlos, se vuelve a lanzar; si falla, el error aparece ahí mismo.

**La puesta en escena** (al lanzar desde la Oficina): la pantalla se desvanece, las luces de la oficina se encienden
de atrás hacia adelante, el equipo va a sus puestos y Vos entra por tu puerta con la orden (F1). Desde ahí, todo
sigue en vivo.

**Sesiones y Oficina, ida y vuelta:** en el detalle de la sesión del panel suma un botón **«Ver en la Oficina»** (el
celular lo tenía, cuando el juego estaba en la app); en la Oficina, «Ir a la sesión» lleva al detalle (como hoy).

❓ **Decidí — si la última sesión terminó bien hace poco, al entrar:**
- [si] A. La pantalla de «Nueva sesión» (como cualquier vez que no hay una en marcha); la terminada se ve desde «Ver una
      sesión anterior». *Mi recomendación: lo que más vas a querer hacer es arrancar otra.*
- [ ] B. Primero la sesión terminada (el equipo festejando y el reporte) con un botón «Nueva sesión».

### FR · Sesión frenada o esperándote: reanudar o responder desde la Oficina 🆕

**Qué pasa:** la sesión no avanza por algo: espera tu aprobación, un agente te hizo una consulta, la detuviste, se
trabó una tarea, falló una herramienta, se terminó el tope de pasos o se cortó (se cerró opensoma, se apagó la PC).
**Qué ves:** la oficina en ese mismo estado (en pausa si está frenada) y, arriba, la barra **«Cómo seguir»** con
el motivo en palabras simples (el mismo de la sesión) y los botones para destrabarla. Además, cada motivo se ve en la
escena, y tocar lo que corresponde abre lo mismo:

| Por qué está frenada | En la escena | Qué podés hacer (botón en «Cómo seguir» y tocando en la escena) |
|----------------------|--------------|------------------------------------------------------------------|
| **Espera tu aprobación** | El agente que la pidió espera en tu puerta con el paquete (F16) | **Aprobar** o **Pedir cambios** (con tus comentarios). Tocando tu puerta o al agente |
| **Consultas para vos** | El agente te espera sentado en la sala de reuniones, con su "?"; las burbujas "?" en tu puerta (F10) | **Responder** cada consulta (la pregunta del agente y tu respuesta, con sus opciones si las trae). Tocando la burbuja o al agente |
| **La detuviste** | Todos quietos donde estaban (no se van a la cocina), los monitores en pausa; al reanudar siguen desde ahí | **Reanudar** |
| **Se trabó una tarea** | La tarjeta en «Trabadas»; el agente con el "!" y su motivo | **Reanudar** · **Darle una indicación** (a esa tarea o a todas) · **Saltear la tarea** · **Otra herramienta para el rol**. Tocando la tarjeta o al agente |
| **Un rol no pudo seguir (bloqueado)** | El agente con el "!" y sus monitores en rojo | **Darle una indicación y reanudar** · **Otra herramienta** |
| **Falló la herramienta / sin sesión / no instalada** | La plaquita de la herramienta con una ✕ o un candado | **Otra herramienta o modelo para el rol** · **Reanudar** (y cómo iniciar sesión, si es eso) |
| **Quien arma las tareas no creó ninguna** | El planificador en su puesto y el pizarrón vacío | **Volver a correr desde ese rol con una indicación** · **Otra herramienta** |
| **Se terminó el tope de pasos** | El reloj de la pantalla de consumo en rojo | Cómo subir el tope (va al editor del equipo) · **Reanudar** |
| **Se cortó** (opensoma cerrado, PC apagada) | Todos quietos, la sala en pausa | **Reanudar** |
| **Una integración no responde** (Notion…) | El rol que la usa con el "!" | Cómo reconectarla · **Reanudar** |

**Cómo se ve al destrabarla:** apenas elegís algo, la ventana se cierra y el juego se ve borroso con la pantalla de
carga («Aplicando tu decisión») hasta que **cambia lo que la sesión espera** (arrancó, pasó a otra aprobación; no
alcanza con que llegue un evento: «retomó la sesión» se anota al instante y el equipo arranca segundos después. A los
40 s se saca igual). Mientras tanto no se puede tocar nada: el botón Retomar queda apagado y el servidor rechaza un
segundo «retomar» de la misma sesión en esos segundos (`launchCli` en `runs-fs.ts`). Lo mismo en la pantalla de la
sesión (`acted` y `Applying` en `RunLive.tsx`). Solo bloquea lo que cambia la marcha de la
sesión (aprobar, pedir cambios, retomar, detener, una indicación que retoma): saltear una tarea no, porque falta
retomar. Después:
- **Reanudar:** se va la pausa y las luces vuelven a encenderse, cada uno sigue donde estaba (F18, «La retomaste»).
- **Aprobar / Pedir cambios:** las animaciones de F16.
- **Responder una consulta:** Vos le lleva la respuesta al agente en la sala de reuniones y él vuelve a lo suyo (F10).
- **Indicación:** Vos le deja la nota en su puesto (F20).
- **Otra herramienta:** la plaquita del puesto gira a la nueva con tu color y el agente pasa por el ascensor (F11).
- **Saltear una tarea:** la tarjeta pasa a «Hechas» en gris, «salteada» (F14).

**Reglas:**
- Son **las mismas acciones que la pantalla de la sesión** («Cómo seguir», aprobar, consultas), con la misma API: la
  Oficina no tiene acciones propias. Si cambia algo en la sesión, cambia en la Oficina.
- En el **celular**, las mismas que ya permite hoy (reanudar, detener, aprobar, pedir cambios, responder consultas);
  indicación, saltear y otra herramienta llevan a hacerlo en la PC, salvo que decidas sumarlas a lo que el celular
  puede (ver ❓).
- Mientras la sesión trabaja, en la barra de arriba también está **Detener** (con confirmación), igual que en la
  sesión.

❓ **Decidí — en el celular, las acciones de «Cómo seguir» que hoy son solo de la PC (indicación, saltear, otra
herramienta):**
- [SI] A. Sumarlas al celular también (con su prueba en la lista de lo permitido). *Mi recomendación: si la oficina te
      deja destrabar, que sea en los dos.*
- [ ] B. Dejarlas solo en la PC; en el celular, el botón dice «Hacelo desde la PC».

### F1 · Arranca la sesión (`run_started`)

**Qué pasa:** le diste una orden al equipo (a veces con una especificación, o siguiendo de otra sesión, o con PRs
que tienen revisiones pendientes).
**Hoy ✅:** solo una línea en el Diario.
**Propuesta 🆕:**
1. Vos **abre tu puerta**, aparece en el marco y entra caminando; adentro, **saluda**. La puerta queda abierta
   mientras está en la oficina.
2. Camina hasta el **archivador** con una **carpeta dorada = la orden**, abre un cajón y la guarda; el título de la
   orden aparece en un cartel sobre el archivador unos segundos.
3. Si viene con **especificación**, o **sigue de otra sesión** (`continuesFrom`), o trae **revisiones de PRs**
   (`pr_review_loaded`), cada cosa es una carpeta más que queda guardada con la orden (adentro: no se ven).
4. Vos **se queda en la oficina**: entra por su puerta una sola vez (la abre, cruza el marco y la cierra) y ya no
   sale. Antes salía cada vez que no lo necesitaban y volvía a entrar a cada rato. Cuando te necesitan (aprobación,
   consultas, chat) espera en su lugar; cuando no, pasa el rato en la cocina (ver «El rato libre de Vos»).

❓ **Decidí — ¿Vos se queda en la oficina toda la sesión?**
- [SI] A. No: aparece solo cuando hace algo (dar la orden, aprobar, responder, chatear). *Mi recomendación: se entiende mejor quién mueve qué.*
- [ ] B. Sí: queda parado al lado de su puerta mirando la tablet, siempre.

### F2 · Planificación (roles que trabajan una vez por sesión)

**Qué pasa:** el analista, el arquitecto, el líder técnico… trabajan uno detrás de otro (en el orden del equipo).
Cada uno recibe lo que dejaron los anteriores. El último arma las tareas.
**Hoy ✅:** cada uno trabaja en su puesto cuando le toca; no se ve que se pasan nada.
**Propuesta 🆕:**
1. El primero de la planificación va a su puesto y trabaja (los monitores muestran que escribe).
2. Cuando termina y empieza el siguiente rol de planificación, el que terminó **le lleva una carpeta celeste = su plan**
   hasta el puesto del siguiente (se infiere: paso terminado de uno + paso que empieza del otro, sin tarea).
3. Si quien arma las tareas dice «nada pendiente»: globito "No hay nada que hacer" y la sesión termina bien (F18).
   Si opensoma le pide que lo revise (`run_status` con motivo "nada pendiente…"): globito "Me piden que lo revise".

❓ **Decidí — ¿la planificación se hace en reunión?**
- [SI] A. Cada uno trabaja en su computadora (cambiado al probar: el archivador es solo de Vos y de las carpetas de las tareas).
- [ ] B. Todos los de planificación se juntan a trabajar alrededor de la orden.

### F3 · Se arman las tareas en el pizarrón (`task` con estado `pending`)

**Qué pasa:** quien planifica crea las tareas.
**Hoy ✅🔧:** las tarjetas aparecen solas en "Por hacer".
**Decidido ✅:** quien arma las tareas **vuelve a su computadora y trabaja**; cada tarea que crea **aparece sola en
el pizarrón**, en "Por hacer", con un brillo (sin caminar a pegarla, aunque sean muchas).

### F4 · Despacho de un pedido tuyo (`dispatch_started`, `dispatch`)

**Qué pasa:** cuando pedís cambios (desde el Revisor, el Código o el celular), opensoma decide qué roles tienen que
intervenir en esa tarea (su "ruta").
**Hoy ✅:** una línea en el Diario.
**Propuesta 🆕:** el **dron** vuela del rack al pizarrón, "escanea" la tarjeta (un haz de luz hacia abajo) y sobre el
pizarrón aparece un cartel con la ruta (`dev → tester → revisor`) durante unos segundos. Si después se suman roles al
controlar (`added`), aparecen con un "+".

### F5 · Un agente toma una tarea (`task` → `running`, `task_phase: preparando`, `step_started`)

**Qué pasa:** empieza el trabajo de una tarea: opensoma prepara su copia de trabajo y arranca el paso del rol.
**Hoy ✅🔧:** el agente va a su puesto y dice "Me pongo con TASK-3"; la tarjeta se desliza a "En curso".
**Propuesta:**
1. 🆕 El agente va al **archivador**, abre un cajón y saca la **carpeta celeste de la tarea**; con ella va al
   pizarrón, **toca la tarjeta** (la tarjeta se desliza a "En curso" en ese momento) y vuelve a su puesto.
2. Mientras opensoma prepara (`preparando`), el agente ya está en su puesto (el motor lo anota en `phase`, pero los
   monitores no lo muestran aparte).
3. Si la tarea trae una rama para integrar (`branch_integrated`): el dron le trae una **carpeta violeta = la rama**
   colgando y el agente avisa ("Llegó…", o cuántos conflictos trae).
4. Si es la **segunda tarea a la vez** del mismo rol: aparece la copia (`dev·2`) y se suma un puesto (✅ la sala crece
   sola). 🔧 Hecho distinto: la copia **llega por el ascensor** (sección 7).

❓ **Decidí — las copias en paralelo, al terminar:**
- [SI] A. Se desvanecen y su puesto queda apagado (la sala no se achica, para que nada salte de lugar). *Mi recomendación.*
- [ ] B. Se quedan como un agente más hasta que termina la sesión (como hoy).

### F6 · Trabajar en el puesto (`activity`)

**Qué pasa:** el agente va contando lo que hace (lee, edita, corre un comando, busca).
**Hoy ✅:** sentado en su puesto, con los monitores llenos de renglones que corren; globitos con cada actividad.
**Propuesta 🔧:**
1. Menos globitos: uno cada ~8 s como mucho, y solo los que dicen algo (no "leyendo archivo" diez veces). El resto,
   en los monitores y en su terminal.
2. 🆕 Sobre el puesto, una **plaquita chica con la herramienta** (y el modelo al tocarla).
   Así se ve con qué trabaja cada uno y los cambios de F11 tienen dónde mostrarse.

### F7 · Pasar la tarea a la siguiente etapa (dev → tester → revisor)

**Qué pasa:** cuando un rol termina bien su parte, la tarea sigue con el próximo de la cadena (para esto el motor no
manda un evento propio: se ve como "terminó el paso de A en TASK-3" y "empezó el paso de B en TASK-3").
**Hoy:** el que termina dice "¡Listo!"; el siguiente aparece trabajando. No se ve el pase.
**Propuesta 🆕:** el que terminó **lleva la carpeta de la tarea al puesto del siguiente**, se la da ("Te paso TASK-3")
y vuelve. El que recibe dice "Recibí TASK-3" y arranca. (La misma animación que hoy tiene `handoff`, ver F8.)

### F8 · Devoluciones (`handoff`)

**Qué pasa:** alguien le devuelve el trabajo a otro rol para que lo corrija. Puede venir de:
un revisor o tester (`changes_requested` u otra condición), la **verificación** (`tests_fallan`), la **integración**
(`conflicto`), la **verificación final** o quien hace la **entrega** (el revisor del PR pide cambios).
Trae el número de vuelta (`attempt`) y el motivo (`text`). Hay un tope de vueltas por tarea (3).
**Hoy ✅🔧:** quien devuelve camina con la carpeta hasta el puesto del otro y se la da.
**Propuesta:**
1. 🆕 La carpeta de una devolución es **naranja** (no del color normal) y sobre el puesto del que la recibe aparece
   **"Vuelta 2 de 3"**.
2. El globito de quien devuelve resume el motivo (la primera línea de `text`): "Faltan validaciones del DNI".
3. Si la devolución viene de la **verificación** o de la **integración** (que no son agentes): el dron lleva la
   carpeta desde el rack hasta el puesto de quien corrige.
4. La tarjeta en el pizarrón muestra un **↺2** en la esquina.
5. Si se llega al tope y escala o arbitra: ver F9 (arbitraje) y F11 (escalar).

### F9 · Preguntas entre roles (`question`, `answer`, `question_to_return`) y arbitrajes

> **Lo pendiente se ve ✅ (F8, F9):** una consulta entre roles sin responder y una devolución sin corregir quedan en
> `world.links` (`addLink`): un hilo de luz en arco entre los dos puestos, con chispas y su ícono («?» cian, «↺» naranja;
> la de la verificación sale del rack), y un ícono que late sobre el agente («?» sobre quien espera, «↺ N» sobre quien
> corrige). La consulta se resuelve con su `answer`; la devolución, cuando quien corrige termina bien su paso con esa
> tarea; las dos, si la tarea se cierra o se traba, o al terminar la sesión (`resolveLinks`). Resuelta, el hilo se pone
> verde `LINK_DONE_MS` y se va. Al llegar, el puesto que la recibe hace una onda en el piso y sus monitores parpadean
> (`world.ripples`, `RIPPLE_MS`). Al ponerse al día (`instant`) no hay ondas y lo resuelto no se dibuja. Un arbitraje y
> las consultas a la persona no hacen hilo.

> **Videollamada ✅ (F8, F9):** mientras la consulta o la devolución sigue pendiente, los dos agentes se ven: en el
> puesto de cada uno, el monitor del medio muestra al otro «en cámara» (`deskCall` y `drawMeet` en `draw.ts`), con el
> marco celeste (consulta) o naranja (devolución), las barras de la voz de quien habla y la lucecita de la cámara
> encendida. Al resolverse queda verde un momento y vuelve el monitor de siempre. Solo entre agentes del equipo: lo que
> viene de la verificación, de opensoma o de la persona no abre llamada.

> **Los dos en su puesto ✅ (F8, F9):** mientras la consulta o la devolución sigue pendiente, **ninguno de los dos deja
> su puesto** (`inPendingLink` en `engine.ts`): quien preguntó y quien tiene que contestar, quien devolvió y quien
> corrige. No se van a descansar, y una copia en paralelo no se desvanece; si ya se había desvanecido, vuelve (y la
> devolución le toca a quien hizo la tarea, no al primero del rol). Al resolverse, cada uno sigue con lo suyo: a
> descansar, o a desvanecerse si era una copia sin trabajo. Antes solo se quedaba quien preguntaba: el otro puesto
> quedaba vacío con el hilo llegando, como si nadie fuera a contestar.

> **Tubos de luz ✅ (F7, F8, F9):** los pases de tarea, las devoluciones y las consultas entre roles a veces viajan como
> una cápsula por un tubo del techo, de puesto a puesto, en vez de caminando: siempre si quien la manda está ocupado y,
> si no, alternado (uno caminando, el siguiente por el tubo). Al llegar, quien la recibe avisa («Recibí…», «Dejame ver…»).

**Qué pasa:** un agente necesita una definición de otro rol: el motor le pregunta y vuelve con la respuesta. Cuando
un revisor y quien hace el trabajo no se ponen de acuerdo, opensoma le pregunta al líder (`from: "opensoma"`) y él
decide.
**Hoy ✅:** quien pregunta **se queda en su puesto** hasta que le contestan: la pregunta viaja por el tubo del techo,
los dos se ven por la videollamada de sus monitores y, mientras espera, no se va a la cocina (`waitingAnswer`). Si
estaba lejos de su puesto, vuelve a esperar ahí. El otro dice "Dejame ver…". Con **copias en paralelo** (un rol con
varias tareas a la vez), la consulta, su hilo, la videollamada y el «?» son del agente que tiene esa tarea (`actorOf`;
cada pendiente guarda de qué agente es cada punta: `fromKey` y `toKey`), no del primero de su rol; la copia que espera
no se desvanece, y cuando le contestan (o le devuelven la tarea) la sigue **ese mismo agente en su puesto**
(`sameWorker` en `actorFor`), en vez de tomarla el primero que esté libre. Una **devolución** sigue a quien la
corrige de verdad: al empezar el paso de esa tarea, su hilo y su «↺» pasan al puesto del agente que la tomó; y al abrir
una sesión con historia (donde las copias ya se desvanecieron) queda a nombre de las copias que la trabajaron, no del
primer agente de cada rol. Si no, el hilo llegaba a un puesto y el agente que corregía estaba sentado en otro.
**Propuesta:**
1. Pregunta normal: quien pregunta va al puesto del otro con un globito "?" y la primera línea de la pregunta. El que
   responde gira hacia él; su globito muestra el comienzo de la respuesta. Vuelven a lo suyo. (Casi como hoy.)
2. 🆕 **Arbitraje:** el líder y los dos que no se ponen de acuerdo se reúnen. Arriba: "¿Se entrega así o falta
   algo?". Cuando el líder decide (`answer`), su globito dice la decisión y cada uno vuelve a su puesto.

❓ **Decidí — preguntas entre roles:**
- [SI] A. Quien pregunta se queda en su puesto hasta que le contestan (la pregunta va por el tubo); un arbitraje lo
  decide el líder en su puesto (globito «Decido: …»; cambiado al probar: antes caminaba al puesto del otro).
- [ ] B. Las dos partes se reúnen (todas las preguntas son una mini reunión).

### F10 · Consultas para vos (`person_question`, `person_answer`)

**Qué pasa:** un agente necesita algo de vos. Esa parte espera tu respuesta; el resto sigue.
**Hoy ✅:** el agente dice "Tengo una consulta para vos", con su "?" encima, y Vos entra por tu puerta.
**Propuesta:**
1. 🔧 El agente **sube a la sala de reuniones** (en el entrepiso, por la escalera) y **se sienta a esperarte**; en tu
   puerta queda una **burbuja con "?"** por consulta (si hay 3, se ven 3). Si no puede ir o no queda silla libre, va
   hasta tu puerta, deja la consulta y vuelve a su puesto a esperar.
2. Vos entra por su puerta y espera **en la sala, de pie junto a la pizarra**, mientras haya consultas (✅).
3. Cuando respondés (desde la sesión, el celular o donde sea): lo conversan un momento, Vos le da la respuesta
   (**carpeta blanca**) en la mano, el agente dice "¡Gracias!" y recién ahí se levanta y vuelve a lo suyo (si todavía
   tiene otra consulta, o está en la reunión con una visita, se queda).

### F11 · Cambios de herramienta y de modelo

**Qué pasa:** el motor cambia la herramienta (o el modelo) de un paso cuando: se quedó sin plan (`tool_limit`),
falló (`tool_failed`), no tiene sesión iniciada (`tool_no_session`), se colgó (`tool_idle`), tardó demasiado
(`tool_slow`), abría ventanas de consola (`console_storm`), un modelo local no pudo (`local_escalated`), se rescató
con otra que venía andando (`tool_rescue`), se escaló a una más capaz (`escalated`) o la cambiaste vos para la
sesión (`role_changed`). Si **todas** las del rol están sin cupo, espera que se renueve (`waiting_limit`).
**Hoy ✅🔧:** globito "Cambio de turno: codex → claude-code" y una línea en el Diario. Con `waiting_limit`, el agente
se duerme.
**Propuesta 🆕** (con la plaquita de la herramienta de F6; en cada motivo, la plaquita muestra primero su ícono y en
la mitad **gira** a la herramienta nueva):

| Motivo | Animación |
|--------|-----------|
| Sin plan / sin créditos | La plaquita con un "0%" en gris, **gira y aparece la nueva herramienta**. Globito: "Sin cupo en Codex: sigo con Claude Code" |
| Falló | La plaquita con una ✕ en rojo, gira a la nueva |
| Sin sesión iniciada | Un candado sobre la plaquita, gira a la nueva. En el Diario: cómo iniciar sesión |
| Colgada / muy lenta | Un reloj de arena en la plaquita, gira a la nueva |
| Ventanas de consola | Un rayo en la plaquita, gira a la nueva |
| Rescate | El **dron** baja con la herramienta nueva (una carpetita) y se la entrega en su puesto |
| Escalar a una más capaz | La plaquita gira con un **brillo dorado** ("upgrade"): "Lo resuelve Claude Code" |
| La cambiaste vos (desde la pantalla de la sesión o desde **la ficha del agente**: «Cambiar herramienta», `CambiarHerramienta` en `AgentCard.tsx`) | La plaquita gira con tu color (dorado) y, si cambió la herramienta, el agente va al **ascensor**, se va y **vuelve** con la nueva; su rol cambia de color en el minimapa y en la ficha (`lookShift`; con la herramienta del principio vuelve al de antes). Si no puede caminar ahora (está trabajando, dormido), cambia en su lugar |
| Esperando cupo de todas | El agente va a **su lugar de la cocina** y se queda dormido («z z») con un reloj que muestra la hora de renovación (`until`) |
| ✅ Sumado después: sigue con una de respaldo | Además de girar la plaquita, el agente **va al ascensor, entra, baja y vuelve a subir con la nueva** (sección 7) |

❓ **Decidí — la herramienta de cada agente:**
- [SI] A. Plaquita sobre el puesto, **solo mientras la herramienta cambia o tiene un problema** (cambiado al probar:
  fija ensuciaba la sala); el resto del tiempo, en la ficha del agente.
- [ ] B. Un color o una marca en la ropa del agente según la herramienta 🎨 (necesita una variante por herramienta).
- [ ] C. No mostrarla en la escena: solo en la ficha del agente (como hoy).

### F12 · Verificación (`verify_started`, `verify`, `regenerated_saved`)

**Qué pasa:** opensoma corre el comando que prueba el proyecto integrado (por tarea y al final de todo).
**Hoy ✅:** los leds del rack se aceleran y una luz barre los gabinetes, el dron se queda dando vueltas sobre él;
verde si pasó, rojo si falló; la pantalla de calidad cuenta.
**Propuesta:**
1. 🆕 El agente dueño de la tarea **lleva la carpeta al rack** y espera al lado mientras corre (el dron vuela encima).
2. Pasó: el rack se pone verde (una ola de leds) y el agente dice "✓ Pasó", deja la carpeta ahí y, si no tiene otra
   cosa que hacer, se va directo a la cocina (no vuelve a sentarse).
   Falló: leds rojos, "Falló", vuelve a su puesto con la carpeta y empieza una devolución desde la verificación (F8).
   ✅ Si la Oficina se abre (o se pone al día de golpe) mientras corren los tests, quien tiene la tarea ya está
   esperando en el rack: los tests pueden tardar minutos y, sin nadie ahí, parecía que la sesión se había frenado.
3. **Verificación final** (sin tarea): el dron hace una vuelta grande por toda la oficina y se queda en el rack; todos
   los agentes miran hacia el rack hasta que termina.
4. ✅ Tocar el rack abre la ventana de la **verificación**: la que corre y el historial con lo que devolvió cada una
   (`world.verifs`).

### F13 · Integración (`task_phase: integrando`, `merge_combined`, `integration_autoresolved`, `integration_unblocked`)

**Qué pasa:** el trabajo de la tarea se junta con el del resto. A veces opensoma resuelve solo choques de archivos que
se regeneran, o guarda archivos que estaban sin guardar; si el choque es real, vuelve al dueño (F8).
**Hoy:** no se ve.
**Propuesta 🆕** (según lo que elijas en el ❓ del mapa): la carpeta va al lugar de integración; si opensoma lo
resolvió solo, "Resuelto solo"; si quien hizo la tarea juntó las dos versiones (`merge_combined`), "Se juntaron las
dos versiones: no hace falta volver a revisar".

### F14 · Tarea terminada, trabada o salteada (`task` → `done` / `blocked`)

**Qué pasa:** la tarea termina (pasó todo), se traba (nadie pudo, se llegó al tope de vueltas, o un rol respondió
"bloqueado"), o la salteás desde "Cómo seguir".
**Hoy ✅:** la tarjeta se desliza a su columna.
**Propuesta:**
1. 🆕 **Hecha:** el último que la tuvo **lleva la carpeta (verde) al pizarrón y toca la tarjeta**, que se desliza a
   "Hechas" con un brillo verde ("¡TASK-3 hecha!"); después **guarda la carpeta en el archivador** y vuelve.
2. 🆕 **Trabada:** la tarjeta pasa a "Trabadas" en rojo; el agente que la tenía se queda en su puesto con el "!" (✅)
   y su globito dice el motivo (la primera línea).
3. 🆕 **Salteada:** la tarjeta pasa a "Hechas" en gris con la palabra "salteada".

> **Aspiradora ✅ (F14, F15):** cada tarea que llega a «Hechas» (también las del cierre) deja unos papelitos en el
> piso, delante del puesto donde se hizo (o frente al pizarrón si no se sabe). Una aspiradora robot, que duerme en su
> base contra el borde derecho de la sala, sale, los barre de a uno (cada papelito se va como una chispa a la columna
> «Hechas» del pizarrón), salta contenta y vuelve a dormir. Lo que pasó antes de abrir la Oficina no deja papelitos.

### F15 · Cierre (`close_task`, `close_task_done`)

**Qué pasa:** los roles de cierre (documentación, integración final…) trabajan sobre todo lo que cambió en la sesión.
**Hoy:** trabajan en su puesto como cualquier paso.
**Propuesta 🆕:** en el pizarrón aparece un cartel **"Cierre"**. El rol de cierre dice "Junto lo de la sesión",
recorre los puestos que trabajaron "juntando" su trabajo y vuelve a su puesto a trabajar con todo. Al terminar
(`close_task_done`), su tarjeta de cierre pasa a "Hechas".

### F16 · Tu aprobación (`gate`, `gate_resolved`)

**Qué pasa:** la sesión espera que apruebes (después de cierto rol, o antes de la entrega). Si pedís cambios, el
trabajo vuelve con tus comentarios.
**Hoy ✅:** el agente que la pidió va a tu puerta y espera; Vos aparece; al aprobar dice "¡Aprobado!", al pedir
cambios "Pidió cambios".
**Propuesta 🔧:**
1. El agente espera en tu puerta **con el paquete de lo hecho** (la caja de archivo) y sobre la puerta un cartel
   "Espera tu aprobación" (el lector de tarjetas de la puerta, en ámbar).
2. Vos entra y espera adentro (quieto ✅).
3. **Aprobás:** Vos lo festeja con un gesto, el agente dice "¡Aprobado!" un segundo y sigue (a la entrega o a su
   puesto).
4. **Pedís cambios:** Vos le explica qué cambiar, moviendo las manos, y el agente vuelve a su puesto con una
   **carpeta naranja** con tus comentarios ("Pediste cambios: voy con eso").

✔ **Decidido:** sí, se aprueba y se responde desde la Oficina (tocando tu puerta, al agente que espera o desde la
barra «Cómo seguir»): ver **FR**.

### F17 · Entrega (`deliverable`, `pr_opened`, `delivery_skipped`, devoluciones y arbitraje de la entrega)

**Qué pasa:** el rol de entrega publica el resultado (abre el PR, envía el escrito, publica la campaña). Puede que no
aplique (`delivery_skipped`: entrega por git en un proyecto sin git). El revisor del PR puede pedir cambios (F8),
escalar (F11) o el líder decide si se entrega así (F9).
**Hoy ✅🔧:** globito "¡Entregado!" y la línea en el Diario.
**Propuesta 🆕:**
1. El rol de entrega dice "Armo la entrega", va al pizarrón (las tarjetas de "Hechas" brillan) y **sale con el
   paquete** (una caja de archivo).
2. Lo lleva a la **ventana** (o a tu puerta, ver ❓) y el paquete sale volando con una estela; aparece "Entregado:
   <link>" en un cartel junto a la ventana unos segundos (el link es el del PR o lo que entregó).
3. **No aplica:** globito "La entrega no aplica: <motivo>".
4. Si después el revisor del PR devuelve: el paquete **vuelve por la ventana** (como carpeta naranja) al puesto de
   quien corrige.

❓ **Decidí — por dónde sale la entrega:**
- [SI] A. Por la **ventana**, con una estela (se ve que "sale al mundo"). *Mi recomendación.*
- [ ] B. Se la da a **Vos** en tu puerta.

### F18 · Fin de la sesión (`report`, `run_status`)

**Qué pasa:** la sesión termina bien (`done`, también "nada pendiente"), se frena con error (`failed`), se traba
(`blocked`), la detenés (`stopped`) o la retomás (`running` con motivo "retomada").
**Hoy ✅:** al terminar bien, todos festejan frente al pizarrón con papelitos y aparece la **pantalla de fin de nivel**
(`LevelComplete.tsx`): estrellas (3 si todo salió a la primera, 2 con correcciones, 1 si quedaron tareas trabadas o
salteadas), las tareas, el tiempo, el consumo, las correcciones, las verificaciones y quién más trabajó, con botones al
informe final, a una nueva sesión y a la sesión. Solo aparece si la viste terminar; después, con «Resultado» (en el
panel y en el celular, sección 7). Si se frena, la sala queda en pausa. Al detenerla o frenarse, el paso que estaba en
curso se corta (opensoma no manda su `step_finished` y lo rehace al retomar): su agente queda libre, con «Paso cortado»
en su terminal (`cutSteps`); antes se quedaba «trabajando» en su puesto para siempre. Lo mismo con un agente libre que
quedó sentado marcado como «descansando» (`idleSince` infinito: iba a la cocina, pero otro movimiento o la puesta al
día de una sesión abierta a la mitad lo dejó en el puesto): `tick` igual lo manda a la cocina; antes quedaba quieto en
el puesto, como si trabajara.
**Propuesta:**
1. **Terminó bien:** 🆕 aparece el **informe** como una hoja de luz que flota sobre el archivador, con el cartel
   «Informe final · tocá para leer» (el `ENTREGA.md` resumido: tareas hechas, verificación, entrega); Vos entra y
   **festeja** con el equipo frente al pizarrón.
2. **Se frenó / se trabó:** la sala en pausa (✅); 🆕 el agente del rol donde se frenó con su "!" y sus monitores en
   rojo; tocándolo, la ficha muestra el motivo y "Cómo seguir" (lo mismo que la sesión).
3. **La detuviste:** 🆕 la sala en pausa y todos quietos donde están, con los monitores en pausa.
4. **La retomaste:** 🆕 las luces vuelven a encenderse (como al abrir, F0) y cada uno sigue donde estaba.

### F19 · Consumo alto (`consumption_alert`)

**Hoy ✅:** la pantalla de consumo se pone roja, el agente dice "Esto consume mucho" / "Uy, salida enorme".
La pantalla de consumo es un tablero de nave: una barra por herramienta que sube en vivo y su reserva de energía;
sin cupo (`tool_limit`, `waiting_limit`), la reserva se vacía y parpadea, y salta una alarma suave en la pantalla.

Además ✅, una **alarma suave** (luz roja que gira) sobre el puesto del rol durante unos segundos.
Relacionado: el **mapa del código** (los archivos que tocan y, en rojo, si dos agentes cambian el mismo) ya no se
dibuja en la sala: se ve en «La sesión».

### F20 · Indicación tuya (`guidance`) y chats

**Qué pasa:** le das una indicación a un rol para destrabar la sesión, o chateás con un agente.
**Hoy ✅:** chat completo y parte del juego: el agente va a su puesto mientras responde y **dice lo que va haciendo**
(`chatDoing`), Vos escribe en la tablet; al terminar dice cómo empieza su respuesta y, con el chat minimizado, la
respuesta aparece en un globo sobre el agente con «Ver completo»; arriba de donde escribís hay pedidos rápidos. Desde
el segundo mensaje el chat retoma la conversación de la herramienta (contesta más rápido). La indicación es solo una
línea en el Diario.
**Propuesta 🆕 (indicación):** Vos camina hasta el puesto del rol y le deja una **nota** (una carpetita dorada); el
agente la "lee" (globito «Nota: …» con la primera línea).

### F21 · Tomar el control de un paso (`step_handoff`, `step_returned`)

**Qué pasa:** vos tomás un paso en curso y trabajás en la terminal; después lo devolvés.
**Hoy ✅🔧:** globito "Tomaste el control" / "Sigo yo".
**Propuesta 🆕:** Vos camina al puesto y se sienta en su silla, el agente **se corre a un costado** y Vos queda frente
a los monitores. Al devolver, Vos se va y el agente vuelve a su lugar: "Sigo yo".

### F22 · Pedidos entre oficinas (`office_request`, `office_waiting`, `office_answer`)

**Qué pasa:** un agente necesita algo que hace otra oficina y la persona se lo pide (Pisos → Pedidos entre oficinas);
si todavía no está, el pedido espera al frente que lo entrega y la respuesta llega sola (`board/requests.mjs`).
**Hoy ✅:** al pedir, Vos va al puesto del agente, se lleva el pedido (una carpetita de nota) y dice «Se lo pido a …»;
el puesto muestra «Pedido a …». Si queda en espera, el puesto dice «Espera a P-3 (PC-B)». Cuando llega, dice «Llegó
de …» y la entrega en mano es la de F10 (`person_answer`, que viene enseguida). Todo queda en el Diario.
**En el edificio:** no se muestra a nadie cruzando de una oficina a otra. Se mostraba (la persona de la oficina que respondió iba hasta la otra y volvía) y se sacó: cada PC arrancaba esa caminata cuando **se enteraba** de la respuesta —al traer el tablero del repositorio, cada una a su tiempo— y la corría con su propio reloj, así que en una PC se la veía antes, después o directamente no se la veía; mostraba algo que no estaba pasando igual en la otra oficina. Lo que pasó con el pedido se ve donde es cierto para todos: en la videollamada, en la lista de pedidos y en el Diario.
**Pedir desde el juego ✅:** el botón «Pedidos entre oficinas» (o «Pedirle algo a esta oficina», mirando la de otra PC).
**Hacer una llamada ✅:** el botón «Videollamada» de la barra del juego abre la pantallita de inicio (`StartCall.tsx`): tu cámara y a quién llamás (sin escribir nada). Al apretar «Llamar» queda «Llamando a …» con la cámara de la otra oficina y el botón rojo para cortar, hasta que la otra oficina atiende de verdad; recién ahí se abre la charla y se le puede escribir. Si no atienden en 45 segundos, se corta y avisa. En la demo se puede llamar a Frontend, Diseño o QA.
**Atender y cortar ✅:** al apretar **Atender**, Vos deja lo que estaba haciendo, va a **sentarse a la sala de reuniones** y se abre la charla (`CallChat`). Desde ahí es una llamada entre personas (`held`): los dos se escriben mensajes, no hay charla de relleno ni corte por tiempo, y Vos **no deja la sala** (lo que tuviera que hacer —leer una tarjeta trabada, dejar una nota— queda para cuando corten: `boss.later`). La llamada termina **solo** cuando alguien aprieta **Cortar** en la charla, de cualquiera de los dos lados (`closeCall`): viaja como un mensaje `ended`, que además cierra el pedido si era solo la llamada (`hungUp`); en la otra oficina se despiden y avisa «cortó la llamada». Un pedido que espera la consulta de una sesión sigue como antes: lo que manda quien lo recibe es la respuesta.
**Por dónde viaja la llamada:** por la **línea directa** entre las dos PCs (Meet: la conexión en vivo con el puente, cifrada de punta a punta; ver [09 · El celular y el puente](../09-celular-y-puente.md)), no por el tablero del proyecto. Llamar, atender, cada mensaje y cortar llegan en el momento. La llamada vive arriba de todas las pantallas (`MeetProvider`): suena estés donde estés, y si la Oficina está abierta se ve además en el juego. En la charla se escribe o se graba un **mensaje de voz**. Antes la llamada iba por el tablero (archivos en el repositorio): tardaba en entrar y los mensajes llegaban tarde. Por el tablero siguen yendo solo los pedidos que esperan la consulta de una sesión.
**Llamada entrante ✅:** cuando el Vos de otra oficina te escribe, arriba del juego aparece el aviso (`IncomingCall.tsx`) con su cámara, su nombre y de qué se trata, y suena hasta que la persona **atiende** (empieza la llamada en la sala y se abre la charla) o **corta** (se corta; a la otra oficina se le avisa que no pudiste atender y que intente más tarde —un mensaje `busy` en la charla del pedido, con el que su juego corta la llamada y lo avisa—; el pedido sigue esperando y se responde después desde la charla). Si nadie hace nada en 25 segundos, queda como llamada perdida. La demo lo muestra con su llamada de «Frontend», y el caso inverso con una llamada a «QA» que no atienden.
**Otra oficina viene a pedir ✅:** su Vos (con la ropa del color de su oficina y su cartel) entra por tu puerta y se
sienta en la sala de reuniones; Vos arma la reunión con quien lidera y los roles que nombra el pedido, conversan, y
cuando se le responde Vos le da la respuesta en la mano y la visita se va por tu puerta (sección 7).

---

## 4. Ritmo y prioridades

- **En vivo:** si llegan muchos eventos juntos, los viejos se aplican sin animar (✅, tope 25). Las caminatas largas
  (llevar al rack, a la ventana) se acortan si el siguiente evento del mismo agente ya llegó.
- **Repetir:** respeta el ritmo real, comprimido (✅). A ×3, los pases (F7) y pegar tarjetas (F3) van rápido.
- **Globitos — prioridad de mayor a menor:** consulta para vos › falla / trabado › devolución › cambio de herramienta
  › pase de tarea › actividad.
- **Nadie camina a través de nada:** los caminos esquivan puestos y muebles (✅).

---

## 5. El arte que hace falta 🎨

Las carpetas, el paquete, la plaquita, el ascensor, el rack y los carteles se dibujan con código, con el color que
haga falta. Los muebles y las personas son arte hecho en Blender (ver [16 · La Oficina](../16-oficina.md)).

| Pieza | Para qué flujo | Necesaria |
|-------|----------------|-----------|
| Paquete de entrega (caja de archivo) | F16, F17 | ✅ Dibujado con código |
| Carpeta / nota | F2, F5, F7, F8, F20 | ✅ Dibujadas con código (`drawFolder`) |
| Agente dormido | F11 (esperando cupo) | ✅ Una fila de la animación de las personas |
| Aspiradora (andando, dormida, contenta) y su base | Sección 7 (al cerrarse una tarea) | ✅ Hecho |
| Archivador (cerrado y con un cajón abierto) | F1, F5, F14, F18 | ✅ Hecho |
| Cocina y sala de reuniones | Sección 7 | ✅ Hechas |
| Terminal de integración | F13, solo si elegís la opción B | Solo con B |
| Una marca de la herramienta en la ropa | F11, solo si elegís la opción B | Solo con B |

---

## 6. Cómo lo construiría (para tu información)

1. **Primero el motor** (`engine.ts`, sin dibujo): cada flujo como una secuencia de pasos de los agentes (ir a,
   llevar, dar, esperar, mirar), con pruebas por flujo (`test/flows.test.mjs`: "llega este evento → el agente hace
   esto").
2. **Después el dibujo** (`draw.ts`): carpetas de colores, plaquita de herramienta, carteles, el informe.
3. **La demo** (`demo.ts`) pasa por todos los flujos, así se puede ver todo sin un proyecto.
4. Se prueba en el panel (antes también se copiaba al celular; el juego ya no está en la app).
5. Por partes, en este orden (cada parte se puede ver y ajustar antes de la siguiente):
   - **Parte 1 ✅ hecha:** F5, F7, F8, F14 (el ciclo de una tarea: tomar, pasar, devolver, terminar) + pizarrón.
     Queda para más adelante de F5 la parte de la integración (F13, parte 5). En «Vuelta N» se muestra el número de
     vuelta, sin "de 3": el tope real depende del equipo (`max_attempts_per_task`) y la oficina no lo inventa.
   - **Partes 2 a 5 ✅ hechas** (FA, FR, F0 a F21).

**Lo que quedó distinto de lo escrito arriba (para que lo sepas al probar):**
- F6 / F11: la plaquita muestra el **nombre** de la herramienta con su color (no un logo: los logos no están en el
  arte del juego); el modelo está en la ficha.
- F9: en un arbitraje nadie camina: el líder decide en su puesto (globito «Decido: …»).
- F12: con la verificación final los agentes no giran hacia el rack (solo el dron da la vuelta).
- F16: si la clave de la aprobación no dice de qué rol es (la final), espera en tu puerta el rol que entrega.
- F18: Vos festeja con el equipo unos segundos y vuelve a lo suyo (ya no sale de la oficina).
- F14: cuando una tarjeta llega a «Trabadas», Vos va al pizarrón, la lee un ratito (globito con renglones
  «esqueleto» que brillan) y vuelve; si llegan varias seguidas, las lee en la misma ida. Con una «Hecha» **ya no va**
  (cruzaba la oficina una vez por cada tarea entregada): la tarjeta brilla y sale la limpieza.
- Al salir de la Oficina y volver, sigue como la dejaste (cada agente donde estaba): se guarda el mundo de la sesión.
- En vivo, el estado de la sesión se aplica **después** de animar sus eventos (antes se aplicaba primero y, en una
  sesión real, el pizarrón ya estaba al día cuando llegaba el evento: no había nada que animar).
- F7, F8, F9: no todos los pases van caminando: algunos viajan por los **tubos de luz** del techo (sección 7).
- F10: el agente que te consulta te espera sentado en la sala de reuniones, no en su puesto.

---

## 7. Lo que se sumó al juego después del diseño

Todo sale de lo que ya pasa en la sesión (regla 1): nada de esto inventa datos. Lo que se dibuja en la escena viene
con el motor. La columna «En el celular» de las tablas es de cuando el juego estaba en la app: hoy no aplica.

### Tocar las cosas de la escena (ventanas)

| Qué tocás | Qué se abre | En el celular |
|-----------|-------------|---------------|
| **Un agente** | Su **ficha** (estado, herramienta y modelo, sus cartas, sus tareas, su historial) y, desde ella, el **chat** con el agente | Igual |
| **El puesto de un agente** (su escritorio y sus monitores: `Hit` `desk`) | Su **terminal** (su consola): lo que hace en vivo (cada acción de su herramienta, lo que escribe, cuándo empieza y termina cada paso), en un vidrio al lado del puesto, unida a él (`deskScreen`): queda ahí aunque el agente camine, y se abre del lado donde hay lugar. Hasta tres a la vez. Desde ella: su ficha; si te necesita, «Responder», «Aprobar» o «Cómo seguir» | Una sola, fija al costado contrario al puesto (la pantalla es chica); desde ella, la ficha |
| **El pizarrón** | Las tareas; tocando una, su detalle (el mismo de la sesión) | Igual |
| **Una pantalla de la pared** | La observabilidad: consumo, tareas o calidad, con gráficos y tablas | Igual |
| **El archivador** (con el informe) | El informe final | Igual |
| **Tu puerta / Vos** | «Cómo seguir» cuando te esperan (aprobar, responder) | Igual |
| **El rack** | La verificación: la que corre (tarea, agente, comando, hace cuánto), cuántas pasaron y fallaron, y el historial con lo que devolvió cada una | Igual |

Además: la **consola** (arriba a la izquierda, minimizable) con la actividad, las consultas entre agentes
y las devoluciones; la **pantalla de carga** como la de un juego mientras se lee la sesión; y en el panel, la
**ventanita flotante** de la Oficina que aparece sola cuando una sesión está trabajando.

### Luces de ambiente (F0, F16, F18 y siempre) ✅

La oficina se tiñe según cómo va la sesión (`ambientOf`): **verde** si terminó bien, **roja latiendo** si se
frenó o se trabó, **gris** si la detuviste, **amarilla latiendo** si te espera (aprobación o consultas), **violeta** si
alguien se quedó sin cupo, **celeste** mientras trabajan y **azul calmo** si no pasa nada. Como la oficina es de día,
es apenas un tinte suave que sale de los bordes y del techo (el medio queda limpio para ver al equipo) y pasa de un
color a otro de a poco. Con la sesión frenada, además, un velo oscuro pone la sala en pausa.

### Pantalla de fin de nivel (F18) ✅

Cuando la sesión que estás mirando termina bien (en vivo, al repetirla o en la demo), como al pasar un nivel:
**estrellas** (3 si todo salió a la primera; 2 si todo se hizo, con algunas correcciones; 1 si quedaron tareas
trabadas o salteadas o costó mucho), el equipo saltando, y los números que suben desde cero: tareas hechas (y
salteadas o trabadas), el tiempo del primer al último paso, el consumo (tokens y llamadas a la IA), las correcciones,
las verificaciones y **quién más trabajó**. Botones: leer el informe final, nueva sesión, ir a la sesión o seguir
mirando. Si abrís una sesión que ya había terminado no aparece sola: queda el botón **Resultado** arriba. Igual en el
celular.

### Mapa del código (F6, F19) ✅

Los **archivos que tocaron los agentes** en la sesión (los que nombran sus acciones, `activity`), agrupados por
carpeta, con los que se están tocando iluminados y en **rojo** si dos agentes cambian el mismo con poco tiempo entre
uno y otro. Ya no se dibuja en la sala (sobre la mesa se perdía entre los muebles): se ve en «La sesión». El motor
sigue anotando qué archivo tocó cada uno (`touchFile`).

### Panel de consumo como tablero de nave (F11, F19) ✅

La pantalla de consumo de la pared muestra el total de tokens arriba, una **barra por herramienta** que sube en vivo
y la **reserva de energía** del plan de cada una (cuatro celdas). Cuando una herramienta se queda **sin cupo**
(`tool_limit`, `waiting_limit`), su reserva se vacía y parpadea en rojo y salta una **alarma suave** (el marco titila
y gira una baliza) unos segundos; la reserva se vuelve a llenar cuando esa herramienta trabaja de nuevo. El gráfico de
consumo en el tiempo quedó en el detalle (tocando la pantalla).

### Tubos de luz entre puestos (F7, F8, F9) ✅

Los pases de tarea, las devoluciones y las consultas entre roles **a veces viajan como una cápsula brillante** por un
tubo del techo, de puesto a puesto, en vez de caminando: siempre si quien la manda está ocupado en otra cosa y, si no,
alternado (el primero caminando, el siguiente por el tubo, así una sesión repetida se ve igual). La cápsula es del
color de la carpeta (tarea, devolución) o celeste con «?» si es una consulta; el tubo brilla solo mientras viaja. Al
llegar, quien la recibe avisa («Recibí…», «Recibí la devolución de…», «Dejame ver…»).

### Aspiradora (F14, F15) ✅ 🎨

Los papelitos se ven como **fragmentos** de colores: caen girando de a uno, dejan un anillo al tocar el piso y, al
barrerlos, giran en espiral hacia la aspiradora antes de salir como chispa.

Cada tarea que llega a «Hechas» (también las del cierre) **deja unos papelitos en el piso**, delante del puesto donde
se hizo (o frente al pizarrón si no se sabe quién la hizo). Una **aspiradora robot** —redonda, que duerme con su «z»
en su base contra el borde derecho de la sala, delante de la sala de reuniones— sale, va a los papelitos y **los
barre de a uno**: cada papelito se va como una **chispa** que vuela en arco hasta la columna «Hechas» del pizarrón. Al
terminar salta contenta y vuelve a dormir; si mientras vuelve se cierra otra tarea, sale de nuevo. Lo que pasó antes
de abrir la Oficina no deja papelitos (el piso arranca limpio).

### Ascensor (F5, F11) ✅

Una **puerta de ascensor** en la pared de atrás, al lado del rack (`drawLiftDoor`, `drawLiftCabin`): dos hojas de
acero que se corren a los costados, su marco, un indicador arriba y la botonera al lado. Un viaje (`liftTrip`, que
dura `BEAM_MS`): el agente va hasta la puerta, la puerta se abre (la luz de la cabina cae sobre el piso), entra, la
puerta se cierra, el indicador muestra con una flecha que el ascensor baja y vuelve a subir, la puerta se abre y sale.
Dos cosas pasan por ahí:

- **Las copias en paralelo** (`dev·2`, F5): no aparecen en su puesto. Llegan por el ascensor: aparecen frente a la
  puerta abierta y recién ahí caminan a lo que les toca (al archivador a buscar su tarea, o a su puesto). Al
  terminar, se desvanecen y su puesto queda apagado.
- **Una herramienta de respaldo** (F11: sin cupo, falla, sin sesión, colgada, lenta, consolas, un modelo local que no
  pudo, escalar a una más capaz, o un paso que arranca «con respaldo»): además de girar la plaquita, el agente va al
  ascensor, hace el viaje y sale con la herramienta nueva («Volví con Claude Code») y regresa a su lugar. Si no hay
  herramienta que siga, o el agente está ocupado caminando o esperando cupo, solo gira la plaquita. El rescate
  (`tool_rescue`) sigue siendo el dron que trae la herramienta. Es el mismo agente: un agente es un rol (regla 3), la
  herramienta es lo que usa.

Lo que ya pasó antes de abrir la Oficina no se anima: las copias ya están en su puesto.

### La cocina: donde descansa el equipo (y Vos) 🆕 🎨

Al frente de la sala hay una **cocina** (`setKitchen`, `kitchenAt`): cafetera, heladera, microondas, dispenser de
agua, máquinas de gaseosas y de snacks, un desayunador con banquetas, mesas con sillas, un sillón y un rincón con tele
y sillón para jugar. Quien se queda sin trabajo un rato va ahí, a su lugar, y hace lo que se hace en ese lugar
(`kitchenFrame`): de espaldas usando la cafetera o la heladera y después tomando o comiendo, sentado a una mesa, en el
sillón o jugando frente a la tele (que se prende mientras alguien juega); si tiene a alguien al lado, charlan. Cada
tanto pasa a otro lugar libre.

**El rato libre de Vos** (`bossLounge`): Vos está siempre adentro. Sin nada para vos (aprobaciones, consultas,
chats), pasa el rato en la cocina **de un lugar a otro**: se hace un café, se sienta en un sillón o a una mesa, juega
a la consola, saca algo de la heladera o de las máquinas. Cada rato dura entre 30 y 55 segundos y después elige otro
lugar libre. Sin cocina, se queda en su lugar.

- **Si un agente entrega una tarea**, sigue con lo suyo: ya no va al pizarrón por cada tarea hecha.
- **Si lo necesitan** (F10, F16, F20), termina su rato y va a su lugar (junto a la puerta, o en la sala de reuniones
  si hay una consulta), sin salir ni volver a entrar.

### Café mientras se espera (F10, F11) ✅

Si un agente **espera mucho** —sin cupo esperando que se renueve su plan (F11), o con una consulta para vos sin
responder (F10)— después de 15 segundos dice «Mientras espero tu respuesta, un café» (o «Mientras se renueva, un
café»), va a la cafetera de la cocina, espera que salga y vuelve a esperar a su lugar (la sala de reuniones, su
puesto o la cocina) con la taza humeante en la mano un rato. Va como mucho una vez por minuto. Con la sesión detenida o frenada,
no: todos se quedan quietos. En la demo lo hace el documentador, que se queda sin cupo antes de su turno.

### La sala de reuniones (F10, F22) ✅ 🎨

En un **entrepiso** al fondo a la derecha (se sube por una escalera de frente, con baranda de vidrio): una mesa larga
con sillas de colores y una pizarra (`meetingRoomOf`). Ahí se resuelve lo que necesita a la persona:

- **Una consulta para vos** (F10): el agente sube y se sienta a esperarte; Vos entra y se para junto a la pizarra
  hasta que respondés; le das la respuesta en la mano y recién ahí se levanta y vuelve a lo suyo.
- **Otra oficina viene a pedir algo** (`world.visit`, `setVisit`, `drawVisit`): su Vos, con la ropa del color de su
  oficina y su cartel, entra por tu puerta («¡Hola! Vengo de …»), sube y se sienta en el medio de la mesa; a la reunión van
  quien lidera el equipo y los roles que nombra el pedido. Conversan de a un globo por vez (lo que pide, «Lo vemos
  con el equipo», «Lo reviso y te digo»…). Cuando se le responde, Vos le lleva la respuesta, la visita agradece («¡Gracias!
  Se lo llevo a mi equipo») y sale por tu puerta, y cada uno vuelve a lo suyo.

---

## Apéndice · Cada evento de la sesión y su flujo

| Evento | Flujo | Hoy |
|--------|-------|-----|
| *(no son eventos: el estado de la sesión al entrar, `POST /api/runs` para arrancar)* | FA | ✅ se pone sola en el estado; «Nueva sesión» si no hay ninguna |
| *(acciones de la sesión: `resume`, `stop`, `approve`, `reject`, `guide`, `skip`, `role`, `retry_start` y `POST /api/questions`)* | FR | ✅ «Cómo seguir», en el panel y en el celular (`retry_start`, solo en el panel) |
| `run_started`, `pr_review_loaded` | F1 | ✅ Vos entra y guarda la orden (y sus carpetas) en el archivador |
| `step_started` (rol de planificación) / `step_finished` | F2, F6 | ✅ trabaja en su puesto, pasa su plan; la terminal muestra cada paso; una copia en paralelo llega por el ascensor |
| `task` (pending / running / done / blocked) | F3, F5, F14 | ✅ el pizarrón; sacar la carpeta del archivador, tocar la tarjeta y guardarla al terminar; al cerrarse, papelitos y la aspiradora |
| `dispatch_started`, `dispatch` | F4 | ✅ el dron escanea la tarjeta y muestra la ruta |
| `task_phase` (preparando / integrando), `branch_integrated` | F5, F13 | ✅ la carpeta al rack, el dron trae la rama |
| `activity` | F6 | ✅ los monitores del puesto, la terminal, el mapa del código (en «La sesión») |
| *(paso de A termina + paso de B empieza en la misma tarea)* | F7 | ✅ lleva la carpeta caminando o por el tubo de luz |
| `handoff` | F8 | ✅ carpeta naranja (caminando o por el tubo), «Vuelta N», ↺ en la tarjeta |
| `question`, `answer`, `question_to_return` | F9 | ✅ quien pregunta espera en su puesto; la cápsula «?» va por el tubo; videollamada en los monitores |
| `person_question`, `person_answer` | F10 | ✅ el agente te espera sentado en la sala de reuniones, burbuja en tu puerta, Vos le da la respuesta; mientras espera **no deja la sala** (antes bajaba por un café y Vos quedaba hablando solo) |
| `office_visit`, `office_visit_done` | F22 | ✅ el Vos de otra oficina entra por tu puerta y se arma la reunión en la sala |
| `tool_limit`, `tool_failed`, `tool_no_session`, `tool_idle`, `tool_slow`, `console_storm`, `local_escalated`, `tool_rescue`, `escalated`, `role_changed`, `waiting_limit` | F11 | ✅ la plaquita gira y, con una de respaldo, el agente pasa por el ascensor; sin cupo, la reserva del panel de consumo se vacía, luz violeta, duerme en la cocina y, si espera mucho, va por un café |
| `verify_started`, `verify`, `regenerated_saved` | F12 | ✅ rack y dron, la vuelta grande al final |
| `merge_combined`, `integration_autoresolved`, `integration_unblocked` | F13 | ✅ globito en el rack |
| `close_task`, `close_task_done` | F15 | ✅ cartel «Cierre»; al terminar, papelitos y la aspiradora |
| `gate`, `gate_resolved` | F16 | ✅ espera en tu puerta, luz amarilla |
| `deliverable`, `pr_opened`, `delivery_skipped` | F17 | ✅ el paquete sale por la ventana |
| `report`, `run_status` | F18 | ✅ informe sobre el archivador, festejo, luz de ambiente, pantalla de fin de nivel |
| `consumption_alert` | F19 | ✅ pantalla en rojo y alarma sobre el puesto |
| `guidance` | F20 | ✅ Vos deja la nota en el puesto |
| `step_handoff`, `step_returned` | F21 | ✅ el agente se corre y Vos queda en su lugar |
