# Flujos de la Oficina

> **Cómo se ve en la Oficina cada cosa que pasa en una sesión**, de punta a punta. Empezó como borrador para decidir
> (las casillas **❓ Decidí** quedaron marcadas con lo que elegiste) y hoy **todo lo de este documento está hecho**, en
> el panel y en el celular. En cada flujo, «Hoy» y «Propuesta» quedaron como se escribieron al diseñar: lo propuesto
> es lo que se construyó, con las diferencias de la **sección 6**. Lo que se sumó al juego después del diseño (la
> terminal de cada robot, las luces de ambiente, el fin de nivel, el mapa del código, el panel de consumo, los tubos de
> luz, el robot de limpieza, el teletransportador, la máquina de café…) está en la **sección 7**. Cuando se suma algo al juego, se anota acá.
>
> Marcas: ✅ hecho · 🆕 nuevo (al diseñarlo) · 🔧 hecho, pero cambiado al probar · 🎨 con arte propio de Qwen.

---

## 0. Reglas que valen para todos los flujos

1. **La oficina muestra lo que pasa de verdad, no inventa.** Cada animación sale de un evento real de la sesión
   (`events.jsonl`) o de su estado (`state.json`). Si no se sabe algo, el robot se queda tranquilo en vez de actuar.
   Así lo que ves en la oficina siempre coincide con la pantalla de la sesión.
2. **Agnóstica.** Habla de roles, tareas, revisiones y entregas, nunca de "código" o "tests" en los textos: el mismo
   juego sirve para un equipo de software, un estudio jurídico o una agencia de marketing. Lo que muestran las
   pantallas de los puestos (IDE, consola, documentos) depende de lo que el agente diga que hace.
3. **Un robot = un rol.** La herramienta y el modelo son "lo que tiene adentro": cambian sin que cambie el robot.
   Si un rol trabaja en dos tareas a la vez, aparece una **copia** del mismo robot (`dev·2`).
4. **Se entiende de un vistazo.** Un globito por robot a la vez (el más importante gana); lo que pasa muy rápido se
   resume. Todo queda en el **Diario** y en el historial de cada tarea.
5. **Mismo juego en la PC y en el celular.** Todo lo de este documento vale para los dos: el motor, el dibujo y el arte
   son los mismos (se copian al celular). Cambia solo cómo se abren las ventanas, por el tamaño de la pantalla (ver
   la sección 7).
6. **Tres formas de mirar:** *En vivo* (lo que ya pasó aparece de una, sin animar, y lo nuevo se anima), *Repetir*
   (la sesión desde el principio, con su ritmo comprimido, ×1 o ×3) y *Demo* (una sesión inventada que tiene que
   pasar por **todos** los flujos de este documento, así sirve para mostrar opensoma).
7. **La oficina está siempre en el mismo estado que la sesión** (FA) y **deja hacer lo mismo que la pantalla de la
   sesión:** arrancar una nueva, reanudarla, aprobar o pedir cambios, responder consultas, destrabarla (FR) y chatear
   con un agente. Usa exactamente lo mismo que Sesiones (las mismas validaciones y la misma API): no hay dos maneras
   distintas de hacer algo, hay dos puertas para lo mismo.

---

## 1. El mapa de la oficina (qué es cada lugar)

| Lugar | Para qué se usa | Estado |
|-------|-----------------|--------|
| **Puesto** de cada rol (emisor de luz + 2 pantallas holográficas, sin divisiones: la sala queda abierta) | Donde trabaja. Las pantallas muestran lo que hace; tocando al robot se abre su terminal (sección 7) | ✅ |
| **Base de carga** (una por robot, adelante) | Donde descansa sin trabajo, o espera que se renueve su plan. Al terminar un recado (llevar un cubo, dejar la tarjeta) sin otra cosa que hacer, va directo a su base: si volviera a sentarse parecería que trabaja | ✅ |
| **Pizarrón** (pared derecha) | Las tareas en 4 columnas: Por hacer · En curso · Hechas · Trabadas. Las chispas de lo barrido llegan a «Hechas» | ✅ |
| **Tu puerta** (pared derecha) | Por donde entra Vos; donde un robot espera tu aprobación y quedan las burbujas de las consultas | ✅ |
| **Rack** (fondo) | La verificación (el comando que prueba todo lo integrado) y la integración | ✅ |
| **Dron** | Da vueltas; durante la verificación se queda sobre el rack; trae ramas y devoluciones de la verificación | ✅ |
| **Pantallas de la pared** (consumo, tareas, calidad) | Observabilidad de la sesión. La de consumo es un **tablero de nave** (sección 7) | ✅ |
| **Mesa holográfica** | Donde Vos deja **la orden** al arrancar (F1), el **informe final** al terminar (F18) y el **mapa del código** flotando (sección 7) | ✅ |
| **Tubos de luz del techo** | Por donde viajan las cápsulas de algunos pases y consultas entre puestos (sección 7) | ✅ |
| **Base del robot de limpieza** (contra el borde derecho, entre el sofá y la mesa holográfica) | Donde duerme; sale a barrer cuando se cierra una tarea (sección 7) | ✅ 🎨 |
| **Ascensor** (antes, el teletransportador; contra la pared de atrás, al lado de los racks) | Por donde llegan las copias en paralelo y por donde pasa un robot que cambia a una herramienta de respaldo (sección 7) | ✅ |
| **Máquina de café** (a la derecha del sofá) | A donde va un robot que espera mucho (sin cupo o tu respuesta) (sección 7) | ✅ |
| **Sofá** | Decoración | — |
| **Ventana** | Por donde **sale la entrega** (F17) | ✅ |

❓ **Decidí — lugar de integración** (cuando opensoma junta el trabajo de una tarea con el del resto):
- [SI] A. El robot lleva el cubo al **rack** (integrar y verificar quedan en el mismo lugar). *Mi recomendación.*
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

> **Luz de ambiente ✅:** la oficina entera se tiñe según cómo va la sesión (ver la sección 7).

**Qué pasa:** entrás a la Oficina (qué se muestra según cómo está la sesión: ver **FA**), o elegís otra sesión en
el selector para mirarla.
**Hoy ✅:** la oficina aparece armada como está la sesión ahora (cada uno en su lugar, el pizarrón al día), con la
pantalla de carga mientras lee la sesión, y las luces se encienden de atrás hacia adelante.
**Propuesta:**
1. 🆕 Una entrada corta (1 s): las luces del piso se encienden de atrás hacia adelante y aparecen los robots con un
   destello. Solo al abrir, nunca en medio de la sesión.
2. Si la sesión ya terminó: el equipo está festejando (✅). Si se frenó: luces bajas (✅) y el robot que la frenó con
   su "!" (🆕, ver F18).

### FA · Al entrar a la Oficina: se pone sola en el estado de la sesión 🆕

**La regla:** la Oficina **siempre muestra el mismo estado que la sesión**, sin importar desde dónde se arrancó, se
retomó o se frenó (Sesiones en el panel, Nueva en el celular, o la misma Oficina). No hay que elegir nada: al entrar,
la Oficina se fija cómo está la sesión del proyecto y se pone en ese punto.

| Cómo está la sesión del proyecto | Qué ves al entrar a la Oficina |
|----------------------------------|--------------------------------|
| **Trabajando** (arrancando, planificando, con tareas en curso…) | El juego **en el mismo estado**: cada robot en lo que está haciendo, el pizarrón con sus tareas en sus columnas, quien espera en tu puerta, los cambios de herramienta que ya pasaron. Lo que pasó antes se arma de una (sin animar) y desde ahí sigue en vivo |
| **Frenada o esperándote** (espera tu aprobación, tiene consultas para vos, la detuviste, se trabó, falló o se cortó) | El juego **en el mismo estado**, con las luces bajas, y arriba la barra **«Cómo seguir»** con lo que la destraba: reanudar, aprobar o pedir cambios, responder… (ver **FR**) |
| **No hay ninguna sesión en marcha** (nunca se arrancó una, o la última ya terminó) | Primero, **la pantalla de «Nueva sesión»** (la misma de Sesiones) que te pide los datos para arrancar. Al lanzarla, **entrás al juego con la puesta en escena** (F1) |

Esto vale igual si arrancás o retomás la sesión desde **Sesiones**: cuando después entrás a la Oficina, ya está en el
punto en que va la sesión. Y si tenés la Oficina abierta mientras arrancás o retomás desde otro lado, la Oficina se
pone sola en esa sesión.

**La pantalla de «Nueva sesión»** (sola, solo si el proyecto no tiene ninguna sesión; si no, cuando la pedís con ＋ Nueva sesión. Si apareciera cuando la última terminó, al terminar la que estás mirando taparía el festejo y el fin de nivel):
- Es una pantalla holográfica a pantalla completa, **antes** del juego; atrás, apagada y borrosa, se ve la oficina con
  tu equipo descansando en sus bases.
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
de atrás hacia adelante, los robots se despiertan en sus bases y van a sus puestos, y Vos entra por tu puerta con la
orden (F1). Desde ahí, todo sigue en vivo.

**Sesiones y Oficina, ida y vuelta:** en el detalle de la sesión del panel suma un botón **«Ver en la Oficina»** (el
celular ya lo tiene); en la Oficina, «Ir a la sesión» lleva al detalle (como hoy).

❓ **Decidí — si la última sesión terminó bien hace poco, al entrar:**
- [si] A. La pantalla de «Nueva sesión» (como cualquier vez que no hay una en marcha); la terminada se ve desde «Ver una
      sesión anterior». *Mi recomendación: lo que más vas a querer hacer es arrancar otra.*
- [ ] B. Primero la sesión terminada (el equipo festejando y el reporte) con un botón «Nueva sesión».

### FR · Sesión frenada o esperándote: reanudar o responder desde la Oficina 🆕

**Qué pasa:** la sesión no avanza por algo: espera tu aprobación, un agente te hizo una consulta, la detuviste, se
trabó una tarea, falló una herramienta, se terminó el tope de pasos o se cortó (se cerró opensoma, se apagó la PC).
**Qué ves:** la oficina en ese mismo estado (luces bajas si está frenada) y, arriba, la barra **«Cómo seguir»** con
el motivo en palabras simples (el mismo de la sesión) y los botones para destrabarla. Además, cada motivo se ve en la
escena, y tocar lo que corresponde abre lo mismo:

| Por qué está frenada | En la escena | Qué podés hacer (botón en «Cómo seguir» y tocando en la escena) |
|----------------------|--------------|------------------------------------------------------------------|
| **Espera tu aprobación** | El robot que la pidió espera en tu puerta con el paquete (F16) | **Aprobar** o **Pedir cambios** (con tus comentarios). Tocando tu puerta o al robot |
| **Consultas para vos** | El robot con la mano levantada; las burbujas "?" en tu puerta (F10) | **Responder** cada consulta (la pregunta del agente y tu respuesta, con sus opciones si las trae). Tocando la burbuja o al robot |
| **La detuviste** | Todos quietos donde estaban (no se van a cargar), pantallas en pausa; al reanudar siguen desde ahí | **Reanudar** |
| **Se trabó una tarea** | La tarjeta en «Trabadas»; el robot con el "!" y su motivo | **Reanudar** · **Darle una indicación** (a esa tarea o a todas) · **Saltear la tarea** · **Otra herramienta para el rol**. Tocando la tarjeta o al robot |
| **Un rol no pudo seguir (bloqueado)** | El robot con el "!" y luz roja en su puesto | **Darle una indicación y reanudar** · **Otra herramienta** |
| **Falló la herramienta / sin sesión / no instalada** | La plaquita de la herramienta en rojo con un candado o una ✕ | **Otra herramienta o modelo para el rol** · **Reanudar** (y cómo iniciar sesión, si es eso) |
| **Quien arma las tareas no creó ninguna** | El planificador frente al pizarrón vacío | **Volver a correr desde ese rol con una indicación** · **Otra herramienta** |
| **Se terminó el tope de pasos** | El reloj de la pantalla de consumo en rojo | Cómo subir el tope (va al editor del equipo) · **Reanudar** |
| **Se cortó** (opensoma cerrado, PC apagada) | Todos quietos, luces bajas | **Reanudar** |
| **Una integración no responde** (Notion…) | El rol que la usa con el "!" | Cómo reconectarla · **Reanudar** |

**Cómo se ve al destrabarla:** apenas elegís algo, la ventana se cierra y el juego se ve borroso con la pantalla de
carga («Aplicando tu decisión») hasta que **cambia lo que la sesión espera** (arrancó, pasó a otra aprobación; no
alcanza con que llegue un evento: «retomó la sesión» se anota al instante y el equipo arranca segundos después. A los
40 s se saca igual). Mientras tanto no se puede tocar nada: el botón Retomar queda apagado y el servidor rechaza un
segundo «retomar» de la misma sesión en esos segundos (`launchCli` en `runs-fs.ts`). Lo mismo en la pantalla de la
sesión (`acted` y `Applying` en `RunLive.tsx`) y en la Oficina del celular. Solo bloquea lo que cambia la marcha de la
sesión (aprobar, pedir cambios, retomar, detener, una indicación que retoma): saltear una tarea no, porque falta
retomar. Después:
- **Reanudar:** las luces vuelven a subir, cada uno sigue donde estaba (F18, «La retomaste»).
- **Aprobar / Pedir cambios:** las animaciones de F16 (Vos con pulgar arriba o con el lápiz).
- **Responder una consulta:** Vos lleva la respuesta al robot y él baja la mano (F10).
- **Indicación:** Vos le deja la nota en su puesto (F20).
- **Otra herramienta:** la plaquita del puesto gira a la nueva con tu color (F11).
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
1. Vos **abre tu puerta**, aparece en el marco y entra caminando; adentro, **saluda** (animación «saludando»). La
   puerta queda abierta mientras está en la oficina.
2. Camina hasta la **mesa holográfica** con un **cubo dorado = la orden** y lo deja ahí; el título de la orden aparece
   flotando sobre la mesa unos segundos.
3. Si viene con **especificación**: el cubo trae un ícono de documento. Si **sigue de otra sesión** (`continuesFrom`):
   un segundo cubo gris "lo de la sesión anterior". Si trae **revisiones de PRs** (`pr_review_loaded`): un tercer
   cubo naranja "revisiones pendientes".
4. Vos camina hasta su puerta, **sale cruzando el marco y la cierra** (o se queda, ver ❓). Nunca aparece ni
   desaparece en el medio de la sala: siempre entra y sale por su puerta. Cuando te necesitan (aprobación,
   consultas, chat) también entra por ella y espera adentro; al resolverse, sale y la cierra.

❓ **Decidí — ¿Vos se queda en la oficina toda la sesión?**
- [SI] A. No: aparece solo cuando hace algo (dar la orden, aprobar, responder, chatear). *Mi recomendación: se entiende mejor quién mueve qué.*
- [ ] B. Sí: queda parado al lado de su puerta mirando la tablet, siempre.

### F2 · Planificación (roles que trabajan una vez por sesión)

**Qué pasa:** el analista, el arquitecto, el líder técnico… trabajan uno detrás de otro (en el orden del equipo).
Cada uno recibe lo que dejaron los anteriores. El último arma las tareas.
**Hoy ✅:** cada uno trabaja en su puesto cuando le toca; no se ve que se pasan nada.
**Propuesta 🆕:**
1. El primero de la planificación va a la mesa, **toma el cubo de la orden** y lo lleva a su puesto. Trabaja (pantallas
   según lo que hace: documentos si lee, IDE si escribe).
2. Cuando termina y empieza el siguiente rol de planificación, el que terminó **le lleva una carpeta celeste = su plan**
   hasta el puesto del siguiente (se infiere: paso terminado de uno + paso que empieza del otro, sin tarea).
3. Si quien arma las tareas dice «nada pendiente»: globito "No hay nada que hacer" y la sesión termina bien (F18).
   Si opensoma le pide que lo revise (`run_status` con motivo "nada pendiente…"): globito "Me piden que lo revise".

❓ **Decidí — ¿la planificación se hace en reunión?**
- [SI] A. Cada uno trabaja en su computadora (cambiado al probar: la mesa es solo de Vos).
- [ ] B. Todos los de planificación van a la mesa holográfica y trabajan ahí, de pie, alrededor del cubo.

### F3 · Se arman las tareas en el pizarrón (`task` con estado `pending`)

**Qué pasa:** quien planifica crea las tareas.
**Hoy ✅🔧:** las tarjetas aparecen solas en "Por hacer".
**Decidido ✅:** quien arma las tareas **vuelve a su computadora y trabaja**; cada tarea que crea **aparece sola en
el pizarrón**, en "Por hacer", con un brillo (sin caminar a pegarla, aunque sean muchas).

### F4 · Despacho de un pedido tuyo (`dispatch_started`, `dispatch`)

**Qué pasa:** cuando pedís cambios (desde el Revisor, el Código o el celular), opensoma decide qué roles tienen que
intervenir en esa tarea (su "ruta").
**Hoy ✅:** una línea en el Diario.
**Propuesta 🆕:** el **dron** vuela hasta la tarjeta en el pizarrón, la "escanea" (un haz de luz) y aparece sobre la
tarjeta la ruta como una fila de mini-robots (`dev → tester → revisor`) durante unos segundos. Si después se suman
roles al controlar (`added`), aparecen con un "+".

### F5 · Un robot toma una tarea (`task` → `running`, `task_phase: preparando`, `step_started`)

**Qué pasa:** empieza el trabajo de una tarea: opensoma prepara su copia de trabajo y arranca el paso del rol.
**Hoy ✅🔧:** el robot va a su puesto y dice "Me pongo con TASK-3"; la tarjeta se desliza a "En curso".
**Propuesta:**
1. 🆕 El robot camina al pizarrón, **toca la tarjeta** (la tarjeta se desliza a "En curso" en ese momento) y sale con
   un **cubo de la tarea** (el cubo lleva el color de la columna y el número de tarea arriba).
2. Va a su puesto. Mientras opensoma prepara (`preparando`), las pantallas del puesto muestran una barra de carga.
3. Si la tarea trae una rama para integrar (`branch_integrated`): el dron le trae un **cubo violeta = la rama**; si
   vino con conflictos, las pantallas muestran los archivos en rojo.
4. Si es la **segunda tarea a la vez** del mismo rol: aparece la copia (`dev·2`) con un destello en su base de carga y
   se suma un puesto (✅ la sala crece sola). 🔧 Hecho distinto: la copia **llega por el teletransportador** (sección 7).

❓ **Decidí — las copias en paralelo, al terminar:**
- [SI] A. Se desvanecen y su puesto queda apagado (la sala no se achica, para que nada salte de lugar). *Mi recomendación.*
- [ ] B. Se quedan como un robot más hasta que termina la sesión (como hoy).

### F6 · Trabajar en el puesto (`activity`)

**Qué pasa:** el agente va contando lo que hace (lee, edita, corre un comando, busca).
**Hoy ✅:** pantallas según lo que hace (IDE, consola, documentos, pruebas); globitos con cada actividad.
**Propuesta 🔧:**
1. Menos globitos: uno cada ~8 s como mucho, y solo los que dicen algo (no "leyendo archivo" diez veces). El resto,
   en las pantallas.
2. 🆕 Sobre el puesto, una **plaquita holográfica chica con el logo de la herramienta** (y el modelo al tocarla).
   Así se ve de un vistazo con qué trabaja cada uno y los cambios de F11 tienen dónde mostrarse.

### F7 · Pasar la tarea a la siguiente etapa (dev → tester → revisor)

**Qué pasa:** cuando un rol termina bien su parte, la tarea sigue con el próximo de la cadena (para esto el motor no
manda un evento propio: se ve como "terminó el paso de A en TASK-3" y "empezó el paso de B en TASK-3").
**Hoy:** el que termina dice "¡Listo!"; el siguiente aparece trabajando. No se ve el pase.
**Propuesta 🆕:** el que terminó **lleva el cubo de la tarea al puesto del siguiente**, se lo da ("Te paso TASK-3") y
vuelve. El que recibe dice "Recibido" y arranca. (La misma animación que hoy tiene `handoff`, ver F8.)

### F8 · Devoluciones (`handoff`)

**Qué pasa:** alguien le devuelve el trabajo a otro rol para que lo corrija. Puede venir de:
un revisor o tester (`changes_requested` u otra condición), la **verificación** (`tests_fallan`), la **integración**
(`conflicto`), la **verificación final** o quien hace la **entrega** (el revisor del PR pide cambios).
Trae el número de vuelta (`attempt`) y el motivo (`text`). Hay un tope de vueltas por tarea (3).
**Hoy ✅🔧:** quien devuelve camina con el cubo hasta el puesto del otro y se lo da.
**Propuesta:**
1. 🆕 El cubo de una devolución es **naranja** (no del color normal) y sobre el puesto del que lo recibe aparece
   **"Vuelta 2 de 3"**.
2. El globito de quien devuelve resume el motivo (la primera línea de `text`): "Faltan validaciones del DNI".
3. Si la devolución viene de la **verificación**: el dron lleva el cubo desde el rack. De la **integración**: el cubo
   sale del lugar de integración (ver ❓ del mapa) con un ícono de choque.
4. La tarjeta en el pizarrón muestra un **↺2** en la esquina.
5. Si se llega al tope y escala o arbitra: ver F9 (arbitraje) y F11 (escalar).

### F9 · Preguntas entre roles (`question`, `answer`, `question_to_return`) y arbitrajes

> **Lo pendiente se ve ✅ (F8, F9):** una consulta entre roles sin responder y una devolución sin corregir quedan en
> `world.links` (`addLink`): un hilo de luz en arco entre los dos puestos, con chispas y su ícono («?» cian, «↺» naranja;
> la de la verificación sale del rack), y un ícono que late sobre el robot («?» sobre quien espera, «↺ N» sobre quien
> corrige). La consulta se resuelve con su `answer`; la devolución, cuando quien corrige termina bien su paso con esa
> tarea; las dos, si la tarea se cierra o se traba, o al terminar la sesión (`resolveLinks`). Resuelta, el hilo se pone
> verde `LINK_DONE_MS` y se va. Al llegar, el puesto que la recibe hace una onda en el piso y sus pantallas parpadean
> (`world.ripples`, `RIPPLE_MS`). Al ponerse al día (`instant`) no hay ondas y lo resuelto no se dibuja. Un arbitraje y
> las consultas a la persona no hacen hilo.

> **Videollamada ✅ (F8, F9):** mientras la consulta o la devolución sigue pendiente, los dos agentes se ven: en el
> puesto de cada uno, la pantalla del medio muestra al otro «en cámara» (`deskCall` en `draw.ts`, `videoCall` en
> `desk.ts`), con el marco cian (consulta) o naranja (devolución) y las barras de la voz en la de quien escucha. Al
> resolverse queda verde un momento y vuelve el panel de siempre. Solo entre agentes del equipo: lo que viene de la
> verificación, de opensoma o de la persona no abre llamada.

> **Tubos de luz ✅ (F7, F8, F9):** los pases de tarea, las devoluciones y las consultas entre roles a veces viajan como
> una cápsula por un tubo del techo, de puesto a puesto, en vez de caminando: siempre si quien la manda está ocupado y,
> si no, alternado (uno caminando, el siguiente por el tubo). Al llegar, quien la recibe avisa («Recibí…», «Dejame ver…»).

**Qué pasa:** un agente necesita una definición de otro rol: el motor le pregunta y vuelve con la respuesta. Cuando
un revisor y quien hace el trabajo no se ponen de acuerdo, opensoma le pregunta al líder (`from: "opensoma"`) y él
decide.
**Hoy ✅:** quien pregunta **se queda en su puesto** hasta que le contestan: la pregunta viaja por el tubo del techo,
los dos se ven por la videollamada de sus pantallas y, mientras espera, no se va a cargar (`waitingAnswer`). Si
estaba lejos de su puesto, vuelve a esperar ahí. El otro dice "Respondo…". Con **copias en paralelo** (un rol con
varias tareas a la vez), la consulta, su hilo, la videollamada y el «?» son del robot que tiene esa tarea (`actorOf`;
cada pendiente guarda de qué robot es cada punta: `fromKey` y `toKey`), no del primero de su rol; la copia que espera
no se desvanece, y cuando le contestan (o le devuelven la tarea) la sigue **ese mismo robot en su puesto**
(`sameWorker` en `actorFor`), en vez de tomarla el primero que esté libre. Una **devolución** sigue a quien la
corrige de verdad: al empezar el paso de esa tarea, su hilo y su «↺» pasan al puesto del robot que la tomó; y al abrir
una sesión con historia (donde las copias ya se desvanecieron) queda a nombre de las copias que la trabajaron, no del
primer robot de cada rol. Si no, el hilo llegaba a un puesto y el robot que corregía estaba sentado en otro.
**Propuesta:**
1. Pregunta normal: quien pregunta va al puesto del otro con un globito "?" y la primera línea de la pregunta. El que
   responde gira hacia él; su globito muestra el comienzo de la respuesta. Vuelven a lo suyo. (Casi como hoy.)
2. 🆕 **Arbitraje:** el líder y los dos que no se ponen de acuerdo van a la **mesa holográfica** (reunión). Sobre la
   mesa: "¿Se entrega así o falta algo?". Cuando el líder decide (`answer`), su globito dice la decisión y cada uno
   vuelve a su puesto.

❓ **Decidí — preguntas entre roles:**
- [SI] A. Quien pregunta se queda en su puesto hasta que le contestan (la pregunta va por el tubo); un arbitraje lo
  decide el líder en su puesto (cambiado al probar: antes caminaba al puesto del otro; la mesa es solo de Vos).
- [ ] B. Las dos partes van a la mesa holográfica (todas las preguntas son una mini reunión).

### F10 · Consultas para vos (`person_question`, `person_answer`)

**Qué pasa:** un agente necesita algo de vos. Esa parte espera tu respuesta; el resto sigue.
**Hoy ✅:** el robot levanta la mano, globito "Tengo una consulta para vos", y Vos aparece en su puerta pensando.
**Propuesta:**
1. El robot **camina hasta tu puerta con la mano levantada**, deja una **burbuja con "?"** pegada a la puerta (una por
   consulta: si hay 3, se ven 3) y vuelve a su puesto a esperar con la mano levantada (✅ animación).
2. Vos aparece en la puerta con la animación **«pensando»** mientras haya consultas (✅).
3. Cuando respondés (desde la sesión, el celular o donde sea): Vos camina hasta el robot, le entrega la respuesta
   (cubo blanco) con la animación «escribiendo en la tablet», el robot baja la mano y dice "¡Gracias!".

### F11 · Cambios de herramienta y de modelo

**Qué pasa:** el motor cambia la herramienta (o el modelo) de un paso cuando: se quedó sin plan (`tool_limit`),
falló (`tool_failed`), no tiene sesión iniciada (`tool_no_session`), se colgó (`tool_idle`), tardó demasiado
(`tool_slow`), abría ventanas de consola (`console_storm`), un modelo local no pudo (`local_escalated`), se rescató
con otra que venía andando (`tool_rescue`), se escaló a una más capaz (`escalated`) o la cambiaste vos para la
sesión (`role_changed`). Si **todas** las del rol están sin cupo, espera que se renueve (`waiting_limit`).
**Hoy ✅🔧:** globito "Cambio de turno: codex → claude-code" y una línea en el Diario. Con `waiting_limit`, el robot
se duerme.
**Propuesta 🆕** (con la plaquita de la herramienta de F6):

| Motivo | Animación |
|--------|-----------|
| Sin plan / sin créditos | Las pantallas del puesto se apagan con un "0%", la plaquita se pone gris, **gira y aparece la nueva herramienta**. Globito: "Sin cupo en Codex: sigo con Claude Code" |
| Falló | Las pantallas parpadean en rojo, la plaquita gira a la nueva |
| Sin sesión iniciada | Un candado sobre la plaquita, gira a la nueva. En el Diario: cómo iniciar sesión |
| Colgada / muy lenta | Las pantallas se congelan (reloj de arena), el robot cabecea, la plaquita gira |
| Ventanas de consola | Las pantallas se llenan de ventanitas, un rayo las corta, la plaquita gira |
| Rescate | El **dron** baja con la herramienta nueva y la "enchufa" en el puesto |
| Escalar a una más capaz | La plaquita gira con un **brillo dorado** ("upgrade"): "Lo resuelve Claude Code" |
| La cambiaste vos (desde la pantalla de la sesión o desde **la ficha del agente**: «Cambiar herramienta», `CambiarHerramienta` en `AgentCard.tsx`) | La plaquita gira con tu color (dorado de la puerta) y el robot va al **ascensor**, se va en el haz y **vuelve otro**: otro modelo de robot y otro color (`lookShift`; con la herramienta del principio vuelve a ser el de antes). Si no puede caminar ahora (está trabajando, dormido), cambia en su lugar |
| Esperando cupo de todas | El robot va a su **base de carga** y se queda "dormido" con un reloj que cuenta hasta la hora de renovación (`until`) |
| ✅ Sumado después: sigue con una de respaldo | Además de girar la plaquita, el robot **va al teletransportador, se desvanece en un haz de luz y vuelve con la nueva** (sección 7) |

❓ **Decidí — la herramienta de cada robot:**
- [SI] A. Plaquita sobre el puesto, **solo mientras la herramienta cambia o tiene un problema** (cambiado al probar:
  fija ensuciaba la sala); el resto del tiempo, en la ficha del agente.
- [ ] B. Un color o "núcleo" en el pecho del robot según la herramienta 🎨 (necesita una variante por herramienta).
- [ ] C. No mostrarla en la escena: solo en la ficha del agente (como hoy).

### F12 · Verificación (`verify_started`, `verify`, `regenerated_saved`)

**Qué pasa:** opensoma corre el comando que prueba el proyecto integrado (por tarea y al final de todo).
**Hoy ✅:** el rack se enciende, el dron se queda sobre él; verde si pasó, rojo si falló; la pantalla de calidad
cuenta.
**Propuesta:**
1. 🆕 El robot dueño de la tarea **lleva el cubo al rack** y espera al lado mientras corre (el dron escanea).
2. Pasó: el rack se pone verde, el cubo gana una **tilde ✓** (y la tarjeta del pizarrón también); el robot deja el
   cubo ahí y, si no tiene otra cosa que hacer, se va directo a su base de carga (no vuelve a sentarse).
   Falló: rojo, y empieza una devolución desde la verificación (F8).
   ✅ Si la Oficina se abre (o se pone al día de golpe) mientras corren los tests, quien tiene la tarea ya está
   esperando en el rack: los tests pueden tardar minutos y, sin nadie ahí, parecía que la sesión se había frenado.
3. **Verificación final** (sin tarea): el dron hace una vuelta grande por toda la oficina y se queda en el rack; todos
   los robots miran hacia el rack hasta que termina.
4. ✅ Tocar el rack abre la **verificación** holográfica: la que corre y el historial con lo que devolvió cada una
   (`world.verifs`).

### F13 · Integración (`task_phase: integrando`, `merge_combined`, `integration_autoresolved`, `integration_unblocked`)

**Qué pasa:** el trabajo de la tarea se junta con el del resto. A veces opensoma resuelve solo choques de archivos que
se regeneran, o guarda archivos que estaban sin guardar; si el choque es real, vuelve al dueño (F8).
**Hoy:** no se ve.
**Propuesta 🆕** (según lo que elijas en el ❓ del mapa): el cubo va al lugar de integración, se ve un "encastre" de
piezas; si opensoma lo resolvió solo, una chispa verde y "Resuelto solo"; si quien hizo la tarea juntó las dos
versiones (`merge_combined`), "Se juntaron las dos versiones: no hace falta volver a revisar".

### F14 · Tarea terminada, trabada o salteada (`task` → `done` / `blocked`)

**Qué pasa:** la tarea termina (pasó todo), se traba (nadie pudo, se llegó al tope de vueltas, o un rol respondió
"bloqueado"), o la salteás desde "Cómo seguir".
**Hoy ✅:** la tarjeta se desliza a su columna.
**Propuesta:**
1. 🆕 **Hecha:** el último que la tuvo **lleva el cubo al pizarrón y lo "mete" en la tarjeta**, que se desliza a
   "Hechas" con un brillo verde.
2. 🆕 **Trabada:** la tarjeta pasa a "Trabadas" en rojo; el robot que la tenía se queda en su puesto con el "!" (✅)
   y su globito dice el motivo (la primera línea).
3. 🆕 **Salteada:** la tarjeta pasa a "Hechas" en gris con la palabra "salteada".

> **Robot de limpieza ✅ (F14, F15):** cada tarea que llega a «Hechas» (también las del cierre) deja unos papelitos en el
> piso, delante del puesto donde se hizo (o frente al pizarrón si no se sabe). Un robot de limpieza, que duerme en su
> base a la derecha de la mesa holográfica, sale, los barre de a uno (cada papelito se va como una chispa a la columna
> «Hechas» del pizarrón), salta contento y vuelve a dormir. Lo que pasó antes de abrir la Oficina no deja papelitos.

### F15 · Cierre (`close_task`, `close_task_done`)

**Qué pasa:** los roles de cierre (documentación, integración final…) trabajan sobre todo lo que cambió en la sesión.
**Hoy:** trabajan en su puesto como cualquier paso.
**Propuesta 🆕:** en el pizarrón aparece un cartel **"Cierre"**. El rol de cierre recorre los puestos que trabajaron
"juntando" los cubos (cada cubo vuela hacia él al pasar) y vuelve a su puesto a trabajar con todos. Al terminar
(`close_task_done`), su tarjeta de cierre pasa a "Hechas".

### F16 · Tu aprobación (`gate`, `gate_resolved`)

**Qué pasa:** la sesión espera que apruebes (después de cierto rol, o antes de la entrega). Si pedís cambios, el
trabajo vuelve con tus comentarios.
**Hoy ✅:** el robot que la pidió va a tu puerta y espera; Vos aparece; al aprobar dice "¡Aprobado!", al pedir
cambios "Pidió cambios".
**Propuesta 🔧:**
1. El robot espera en tu puerta **con el paquete de lo hecho** (cubo grande) y un cartel "Espera tu aprobación".
2. Vos aparece con la tablet (quieto ✅).
3. **Aprobás:** Vos hace **«aprobando»** (pulgar arriba ✓), el robot festeja un segundo y sigue (a la entrega o a su
   puesto).
4. **Pedís cambios:** Vos hace **«pidiendo cambios»** (lápiz), le da un cubo naranja con tus comentarios y el robot
   vuelve a su puesto con él.

✔ **Decidido:** sí, se aprueba y se responde desde la Oficina (tocando tu puerta, al robot que espera o desde la
barra «Cómo seguir»): ver **FR**.

### F17 · Entrega (`deliverable`, `pr_opened`, `delivery_skipped`, devoluciones y arbitraje de la entrega)

**Qué pasa:** el rol de entrega publica el resultado (abre el PR, envía el escrito, publica la campaña). Puede que no
aplique (`delivery_skipped`: entrega por git en un proyecto sin git). El revisor del PR puede pedir cambios (F8),
escalar (F11) o el líder decide si se entrega así (F9).
**Hoy ✅🔧:** globito "¡Entregado!" y la línea en el Diario.
**Propuesta 🆕:**
1. El rol de entrega va al pizarrón, **junta las tarjetas de "Hechas" en un paquete** (las tarjetas se encogen y
   vuelan al paquete) y camina con él.
2. Lo lleva a la **ventana** (o a tu puerta, ver ❓) y el paquete sale con una estela; aparece "Entregado: <link>" en
   holograma unos segundos (el link es el del PR o lo que entregó).
3. **No aplica:** el robot se encoge de hombros, globito "La entrega no aplica: <motivo>".
4. Si después el revisor del PR devuelve: el paquete **vuelve por la ventana** (naranja) al puesto de quien corrige.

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
panel y en el celular, sección 7). Si se frena, luces bajas. Al detenerla o frenarse, el paso que estaba en curso
se corta (opensoma no manda su `step_finished` y lo rehace al retomar): su robot queda libre, con «Paso cortado» en su
terminal (`cutSteps`); antes se quedaba «trabajando» en su puesto para siempre. Lo mismo con un robot libre que
quedó sentado marcado como «descansando» (`idleSince` infinito: iba a su base, pero otro movimiento o la puesta al día
de una sesión abierta a la mitad lo dejó en el puesto): `tick` igual lo manda a su base; antes quedaba quieto en el
puesto, como si trabajara.
**Propuesta:**
1. **Terminó bien:** 🆕 aparece el **reporte** como un holograma grande sobre la mesa (el `ENTREGA.md` resumido: tareas
   hechas, verificación, entrega) que se puede tocar para leerlo; Vos entra y **festeja** con el equipo («festejando»).
2. **Se frenó / se trabó:** luces bajas (✅); 🆕 el robot del rol donde se frenó con su "!" y una **luz roja** en su
   puesto; tocándolo, la ficha muestra el motivo y "Cómo seguir" (lo mismo que la sesión).
3. **La detuviste:** 🆕 luces bajas y todos quietos en sus puestos con las pantallas en pausa.
4. **La retomaste:** 🆕 las luces vuelven a subir (como al abrir, F0) y cada uno sigue donde estaba.

### F19 · Consumo alto (`consumption_alert`)

**Hoy ✅:** la pantalla de consumo se pone roja, el robot dice "Esto consume mucho" / "Uy, salida enorme".
La pantalla de consumo es un tablero de nave: una barra por herramienta que sube en vivo y su reserva de energía;
sin cupo (`tool_limit`, `waiting_limit`), la reserva se vacía y parpadea, y salta una alarma suave en la pantalla.

Además ✅, una **alarma suave** (luz roja que gira) sobre el puesto del rol durante unos segundos.
Relacionado (sección 7): el **mapa del código** sobre la mesa muestra los archivos que tocan y avisa en rojo si dos
robots cambian el mismo.

### F20 · Indicación tuya (`guidance`) y chats

**Qué pasa:** le das una indicación a un rol para destrabar la sesión, o chateás con un agente.
**Hoy ✅:** chat completo y parte del juego: el robot va a su puesto mientras responde y **dice lo que va haciendo**
(`chatDoing`), Vos escribe en la tablet; al terminar dice cómo empieza su respuesta y, con el chat minimizado, la
respuesta aparece en un globo sobre el robot con «Ver completo»; arriba de donde escribís hay pedidos rápidos. Desde
el segundo mensaje el chat retoma la conversación de la herramienta (contesta más rápido). La indicación es solo una
línea en el Diario.
**Propuesta 🆕 (indicación):** Vos camina hasta el puesto del rol y le deja una **nota** (cubo dorado chico); el robot
la "lee" (globito con la primera línea).

### F21 · Tomar el control de un paso (`step_handoff`, `step_returned`)

**Qué pasa:** vos tomás un paso en curso y trabajás en la terminal; después lo devolvés.
**Hoy ✅🔧:** globito "Tomaste el control" / "Sigo yo".
**Propuesta 🆕:** Vos camina al puesto, el robot **se corre a un costado** y Vos queda frente a las pantallas
(animación «escribiendo en la tablet»). Al devolver, Vos se va y el robot vuelve a su lugar: "Sigo yo".

### F22 · Pedidos entre oficinas (`office_request`, `office_waiting`, `office_answer`)

**Qué pasa:** un agente necesita algo que hace otra oficina y la persona se lo pide (Pisos → Pedidos entre oficinas);
si todavía no está, el pedido espera al frente que lo entrega y la respuesta llega sola (`board/requests.mjs`).
**Hoy ✅:** al pedir, Vos va al puesto del robot, se lleva el pedido (cubo de nota) y dice «Se lo pido a …»; el puesto
muestra «Pedido a …». Si queda en espera, el puesto dice «Espera a P-3 (PC-B)». Cuando llega, dice «Llegó de …» y
la entrega en mano es la de F10 (`person_answer`, que viene enseguida). Todo queda en el Diario.
**En el edificio ✅:** la persona de la oficina que respondió sale de su sala con el cubo, cruza el hall, sube o baja por
el hueco de su ascensor sobre una plataforma de luz, entra a la otra oficina (su ala destella en verde al recibirlo)
y vuelve a la suya (`deliveryPose`). Se ve una vez por pedido y solo si se respondió hace poco.
**Pedir desde el juego ✅:** el botón «Pedidos entre oficinas» (o «Pedirle algo a esta oficina», mirando la de otra PC).

---

## 4. Ritmo y prioridades

- **En vivo:** si llegan muchos eventos juntos, los viejos se aplican sin animar (✅, tope 25). Las caminatas largas
  (llevar al rack, a la ventana) se acortan si el siguiente evento del mismo robot ya llegó.
- **Repetir:** respeta el ritmo real, comprimido (✅). A ×3, los pases (F7) y pegar tarjetas (F3) van rápido.
- **Globitos — prioridad de mayor a menor:** consulta para vos › falla / trabado › devolución › cambio de herramienta
  › pase de tarea › actividad.
- **Nadie camina a través de nada:** los caminos esquivan puestos y muebles (✅).

---

## 5. Lo que haría falta generar en Qwen 🎨

La mayoría se resuelve con lo que ya hay (cubos y plaquitas se dibujan con código, con el color que haga falta). Para
que se vea mejor, opcional:

| Pieza | Para qué flujo | Necesaria |
|-------|----------------|-----------|
| Paquete de entrega (caja holográfica) | F16, F17 | Opcional (si no, un cubo grande) |
| Carpeta / nota holográfica | F2, F20 | Opcional |
| Robot "dormido" en la base | F11 (esperando cupo) | Ya existe (fila 8 de cada robot) |
| Robot de limpieza (4 animaciones) y su base de carga | Sección 7 (al cerrarse una tarea) | ✅ Hecho («Parte 4 ter» de [los pedidos de arte](PEDIDOS-DE-ARTE.md)) |
| Teletransportador y máquina de café | Sección 7 | Opcional: ya andan dibujados con formas («Parte 4 quater» de [los pedidos de arte](PEDIDOS-DE-ARTE.md)) |
| Terminal de integración | F13, solo si elegís la opción B | Solo con B |
| Núcleo de color en el pecho | F11, solo si elegís la opción B | Solo con B |

---

## 6. Cómo lo construiría (para tu información)

1. **Primero el motor** (`engine.ts`, sin dibujo): cada flujo como una secuencia de pasos de los robots (ir a, llevar,
   dar, esperar, mirar), con pruebas por flujo (`test/flows.test.mjs`: "llega este evento → el robot hace esto").
2. **Después el dibujo** (`draw.ts`): cubos de colores, plaquita de herramienta, carteles holográficos, el reporte.
3. **La demo** (`demo.ts`) pasa por todos los flujos, así se puede ver todo sin un proyecto.
4. Se copia al celular (`scripts/copy-office.mjs`) y se prueba en los dos.
5. Por partes, en este orden (cada parte se puede ver y ajustar antes de la siguiente):
   - **Parte 1 ✅ hecha:** F5, F7, F8, F14 (el ciclo de una tarea: tomar, pasar, devolver, terminar) + pizarrón.
     Queda para más adelante de F5 la parte de la integración (F13, parte 5). En «Vuelta N» se muestra el número de
     vuelta, sin "de 3": el tope real depende del equipo (`max_attempts_per_task`) y la oficina no lo inventa.
   - **Partes 2 a 5 ✅ hechas** (FA, FR, F0 a F21), en el panel y en el celular.

**Lo que quedó distinto de lo escrito arriba (para que lo sepas al probar):**
- F6 / F11: la plaquita muestra el **nombre** de la herramienta con su color (no un logo: los logos no están en el
  arte del juego); el modelo está en la ficha.
- F9: en un arbitraje van a la mesa el líder y los roles que trabajaron en esa tarea (el evento no dice cuáles son
  «los dos que no se ponen de acuerdo»).
- F12: con la verificación final los robots no giran hacia el rack (solo el dron da la vuelta).
- F16: si la clave de la aprobación no dice de qué rol es (la final), espera en tu puerta el rol que entrega.
- F18: Vos festeja con el equipo unos segundos y se va (decidiste que aparece solo cuando hace algo).
- F14 (sumado al probar): cuando una tarjeta llega a «Hechas» o «Trabadas», Vos entra, la lee un ratito frente al
  pizarrón (globito con renglones «esqueleto» que brillan) y se va; si llegan varias seguidas, lee en la misma visita.
- Al salir de la Oficina y volver, sigue como la dejaste (cada robot donde estaba): se guarda el mundo de la sesión.
- En vivo, el estado de la sesión se aplica **después** de animar sus eventos (antes se aplicaba primero y, en una
  sesión real, el pizarrón ya estaba al día cuando llegaba el evento: no había nada que animar).
- F7, F8, F9: no todos los pases van caminando: algunos viajan por los **tubos de luz** del techo (sección 7).

---

## 7. Lo que se sumó al juego después del diseño

Todo sale de lo que ya pasa en la sesión (regla 1): nada de esto inventa datos. Lo que se dibuja en la escena viene
con el motor y anda igual en el celular; lo que es una ventana tiene su versión para cada uno.

### Tocar las cosas de la escena (ventanas holográficas)

| Qué tocás | Qué se abre | En el celular |
|-----------|-------------|---------------|
| **Un robot** | Su **ficha** (estado, herramienta y modelo, sus cartas, sus tareas, su historial) y, desde ella, el **chat** con el agente | Igual |
| **El puesto de un agente** (sus paneles, su «PC»: `Hit` `desk`) | Su **terminal holográfica** (su consola): lo que hace en vivo (cada acción de su herramienta, lo que escribe, cuándo empieza y termina cada paso), en un vidrio transparente al lado del puesto, con un haz de luz que sale del puesto (`deskScreen`): queda ahí aunque el robot camine, y se abre del lado donde hay lugar. Hasta tres a la vez. Desde ella: su ficha; si te necesita, «Responder», «Aprobar» o «Cómo seguir» | Una sola, fija al costado contrario al puesto (la pantalla es chica); desde ella, la ficha |
| **El pizarrón** | Las tareas como holograma; tocando una, su detalle (el mismo de la sesión) | Igual |
| **Una pantalla de la pared** | La observabilidad: consumo, tareas o calidad, con gráficos y tablas | Igual |
| **La mesa** (con el informe) | El informe final | Igual |
| **Tu puerta / Vos** | «Cómo seguir» cuando te esperan (aprobar, responder) | Igual |
| **El rack** | La verificación holográfica: la que corre (tarea, robot, comando, hace cuánto), cuántas pasaron y fallaron, y el historial con lo que devolvió cada una | Igual |

Además: la **consola** holográfica (arriba a la izquierda, minimizable) con la actividad, las consultas entre agentes
y las devoluciones; la **pantalla de carga** como la de un juego mientras se lee la sesión; y en el panel, la
**ventanita flotante** de la Oficina que aparece sola cuando una sesión está trabajando.

### Luces de ambiente (F0, F16, F18 y siempre) ✅

La oficina entera se tiñe según cómo va la sesión (`ambientOf`): **verde** si terminó bien, **roja latiendo** si se
frenó o se trabó, **gris** si la detuviste, **amarilla latiendo** si te espera (aprobación o consultas), **violeta** si
alguien se quedó sin cupo, **cian** mientras trabajan y **azul calmo** si no pasa nada. El resplandor sale de los bordes
y del techo (el medio queda limpio para ver a los robots) y pasa de un color a otro de a poco.

### Pantalla de fin de nivel (F18) ✅

Cuando la sesión que estás mirando termina bien (en vivo, al repetirla o en la demo), como al pasar un nivel:
**estrellas** (3 si todo salió a la primera; 2 si todo se hizo, con algunas correcciones; 1 si quedaron tareas
trabadas o salteadas o costó mucho), el equipo saltando, y los números que suben desde cero: tareas hechas (y
salteadas o trabadas), el tiempo del primer al último paso, el consumo (tokens y llamadas a la IA), las correcciones,
las verificaciones y **quién más trabajó**. Botones: leer el informe final, nueva sesión, ir a la sesión o seguir
mirando. Si abrís una sesión que ya había terminado no aparece sola: queda el botón **Resultado** arriba. Igual en el
celular.

### Mapa del código sobre la mesa (F6, F19) ✅

La mesa holográfica proyecta hacia arriba, con un cono de luz, un holograma grande como una ciudad chiquita: un
edificio por cada uno de **los archivos que tocaron los agentes** en la sesión (los que nombran sus acciones,
`activity`). Los de una misma carpeta quedan juntos sobre un piso del mismo tono (un barrio por carpeta) y cada edificio
tiene su altura, siempre la misma. Se **iluminan** y crecen los que se están tocando en ese momento, con un haz de luz
y el nombre del archivo: cian si se leen, del color del robot si se cambian. La mesa está separada del sofá, con lugar
alrededor, para que el mapa se lea (antes medía un par de píxeles por archivo y se perdía entre los muebles). Si **dos robots cambian el mismo archivo** con poco tiempo entre uno y otro,
el bloque se pone **rojo** latiendo con el nombre del archivo: se ve venir el conflicto antes de la integración. Con
la sesión terminada ya no marca conflictos. Sirve para cualquier equipo: un escrito, una pieza de campaña o un archivo
de código son bloques igual.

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
color del cubo (tarea, devolución) o cian con «?» si es una consulta; el tubo brilla solo mientras viaja. Al llegar,
quien la recibe avisa («Recibí…», «Recibí la devolución de…», «Dejame ver…»).

### Robot de limpieza (F14, F15) ✅ 🎨

Los papelitos se ven como **fragmentos de datos** (plaquitas con brillo propio): caen girando de a uno, dejan un
anillo al tocar el piso y, al barrerlos, giran en espiral hacia el robot de limpieza antes de salir como chispa.

Cada tarea que llega a «Hechas» (también las del cierre) **deja unos papelitos en el piso**, delante del puesto donde
se hizo (o frente al pizarrón si no se sabe quién la hizo). Un **robot de limpieza** —una aspiradora redonda blanca y
ámbar, más chica que los del equipo, que duerme con su «z» en su base a la derecha de la mesa holográfica— sale, va a
los papelitos y **los barre de a uno**: cada papelito se va como una **chispa** que vuela en arco hasta la columna
«Hechas» del pizarrón. Al terminar salta contento y vuelve a dormir; si mientras vuelve se cierra otra tarea, sale de
nuevo. Lo que pasó antes de abrir la Oficina no deja papelitos (el piso arranca limpio). Arte: «Parte 4 ter» de
[los pedidos de arte](PEDIDOS-DE-ARTE.md); sin arte, se dibuja con formas.

### Teletransportador (F5, F11) ✅

Hoy es un **ascensor de tubo**, contra la pared de atrás al lado de los racks: una plataforma con su aro de luz, una
columna con guía, dos parantes y una tapa con baliza (hechos en Blender), y por delante un tubo de vidrio con anillos
de luz que suben. Quien viaja **sube por el tubo y se mete en la tapa** (o baja de ella al llegar); mientras tanto los
anillos se aceleran, se enciende el haz de la plataforma y la baliza destella. La sala es dos baldosas más ancha y lo
que cuelga de la pared de atrás empieza después de él (`LIFT_WALL`). Sin ese arte queda el teletransportador de antes:
una plataforma redonda con anillos de luz y dos pilares. Dos
cosas pasan por ahí, siempre con un haz de luz y chispas que suben:

- **Las copias en paralelo** (`dev·2`, F5): no aparecen en su puesto. Llegan por el teletransportador: se
  materializan dentro del haz y recién ahí caminan a lo que les toca (al pizarrón a buscar su tarea, o a su puesto).
- **Una herramienta de respaldo** (F11: sin cupo, falla, sin sesión, colgada, lenta, consolas, un modelo local que no
  pudo, escalar a una más capaz, o un paso que arranca «con respaldo»): además de girar la plaquita, el robot va al
  teletransportador, se desvanece en el haz y vuelve a aparecer con la herramienta nueva («Volví con Claude Code») y
  regresa a su lugar. Si no hay herramienta que siga, o el robot está ocupado caminando o esperando cupo, solo gira la
  plaquita. El rescate (`tool_rescue`) sigue siendo el dron que trae la herramienta. Es el mismo robot: un robot es
  un rol (regla 3), la herramienta es lo que tiene adentro.

Lo que ya pasó antes de abrir la Oficina no se anima: las copias ya están en su puesto.

### Vos se toma un café en el sillón 🆕 🎨

Con la sesión trabajando y sin nada para vos (aprobaciones, consultas, chats), **de tanto en tanto** Vos entra por su
puerta, pasa por la máquina de café (agarra una taza humeante) y **se sienta en el sillón** a mirar trabajar al equipo
un rato (entre 30 y 45 segundos). La primera vez, no antes de los 40 segundos de sesión; después, cada dos o tres
minutos como mucho.

- **Si mientras está sentado un agente entrega una tarea** (F14), se levanta y va al pizarrón **desde el sillón** (no
  vuelve a entrar por la puerta), la lee con el café en la mano y, si le queda tiempo de café, vuelve a sentarse.
- **Si lo necesitan** (F10, F16, F20), se queda: espera sentado hasta terminar el café y después en su lugar al lado de
  la puerta. Mientras te esperan, no entra a tomar café: entra a esperar.
- Al terminar el café se levanta y sale por su puerta, con la taza.

Arte: las filas 10 a 13 de Vos (sentado, caminando de frente y de espaldas, y parado, todas con la taza: «Vos con su
café» en [los pedidos de arte](PEDIDOS-DE-ARTE.md)), y para que se siente bien, el sillón con Vos en un solo dibujo
(`sofa-vos-1.png`, `-2`…: mientras está sentado se dibuja ese en lugar del sillón vacío). La taza va en el dibujo, nunca aparte; sin esas filas hace lo
mismo sin taza y, en vez de sentarse, se queda parado delante del sillón.

### Máquina de café (F10, F11) ✅

Una máquina de café holográfica en el rincón de descanso, a la derecha del sofá, con su vapor. Si un robot **espera
mucho** —sin cupo esperando que se renueve su plan (F11), o con una consulta para vos sin responder (F10)— después de
15 segundos dice «Mientras espero tu respuesta, un café» (o «Mientras se renueva, un café»), va a la máquina, espera
que salga y vuelve a esperar a su lugar (su puesto o su base de carga) con la taza humeante en la mano un rato. Va
como mucho una vez por minuto. Con la sesión detenida o frenada, no: todos se quedan quietos. En la demo lo hace el
documentador, que se queda sin cupo antes de su turno.

---

## Apéndice · Cada evento de la sesión y su flujo

| Evento | Flujo | Hoy |
|--------|-------|-----|
| *(no son eventos: el estado de la sesión al entrar, `POST /api/runs` para arrancar)* | FA | ✅ se pone sola en el estado; «Nueva sesión» si no hay ninguna |
| *(acciones de la sesión: `resume`, `stop`, `approve`, `reject`, `guide`, `skip`, `role`, `retry_start` y `POST /api/questions`)* | FR | ✅ «Cómo seguir», en el panel y en el celular (`retry_start`, solo en el panel) |
| `run_started`, `pr_review_loaded` | F1 | ✅ Vos entra y deja la orden (y sus cubos) en la mesa |
| `step_started` (rol de planificación) / `step_finished` | F2, F6 | ✅ trabaja en su puesto, pasa su plan; la terminal muestra cada paso; una copia en paralelo llega por el teletransportador |
| `task` (pending / running / done / blocked) | F3, F5, F14 | ✅ el pizarrón, tomar y llevar el cubo; al cerrarse, papelitos y el robot de limpieza |
| `dispatch_started`, `dispatch` | F4 | ✅ el dron escanea la tarjeta y muestra la ruta |
| `task_phase` (preparando / integrando), `branch_integrated` | F5, F13 | ✅ barra de carga en el puesto, el cubo al rack, el dron trae la rama |
| `activity` | F6 | ✅ pantallas del puesto, la terminal, el mapa del código |
| *(paso de A termina + paso de B empieza en la misma tarea)* | F7 | ✅ lleva el cubo caminando o por el tubo de luz |
| `handoff` | F8 | ✅ cubo naranja (caminando o por el tubo), «Vuelta N», ↺ en la tarjeta |
| `question`, `answer`, `question_to_return` | F9 | ✅ quien pregunta espera en su puesto; la cápsula «?» va por el tubo |
| `person_question`, `person_answer` | F10 | ✅ mano levantada, burbuja en tu puerta, Vos lleva la respuesta; si espera mucho, va por un café |
| `tool_limit`, `tool_failed`, `tool_no_session`, `tool_idle`, `tool_slow`, `console_storm`, `local_escalated`, `tool_rescue`, `escalated`, `role_changed`, `waiting_limit` | F11 | ✅ la plaquita gira y, con una de respaldo, el robot pasa por el teletransportador; sin cupo, la reserva del panel de consumo se vacía, luz violeta y, si espera mucho, va por un café |
| `verify_started`, `verify`, `regenerated_saved` | F12 | ✅ rack y dron, la vuelta grande al final |
| `merge_combined`, `integration_autoresolved`, `integration_unblocked` | F13 | ✅ globito en el rack |
| `close_task`, `close_task_done` | F15 | ✅ cartel «Cierre»; al terminar, papelitos y el robot de limpieza |
| `gate`, `gate_resolved` | F16 | ✅ espera en tu puerta, luz amarilla |
| `deliverable`, `pr_opened`, `delivery_skipped` | F17 | ✅ el paquete sale por la ventana |
| `report`, `run_status` | F18 | ✅ informe en la mesa, festejo, luz de ambiente, pantalla de fin de nivel |
| `consumption_alert` | F19 | ✅ pantalla en rojo y alarma sobre el puesto |
| `guidance` | F20 | ✅ Vos deja la nota en el puesto |
| `step_handoff`, `step_returned` | F21 | ✅ el robot se corre y Vos queda en su lugar |
