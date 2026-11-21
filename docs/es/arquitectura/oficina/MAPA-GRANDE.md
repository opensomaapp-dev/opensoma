# La Oficina para equipos grandes: un mapa grande con cámara, como un juego de rol

Análisis y propuesta. **Hechos: el paso 1** (la cámara: `camera.ts`, `minimap.ts`) **el paso 2** (las zonas: `layoutRoom`
con `zoneKeyOf` en `engine.ts`, `drawZones` en `draw.ts`) **el paso 3** (avisos al borde: `edgeAlerts`; atajos:
`focusOn`, desde la ficha y el pizarrón) **el paso 4** (el celular; después el juego se sacó de la app y quedó solo en la PC) **y el paso 5** (el pedido de arte de las zonas; el juego
usa las imágenes cuando estén). Para verlo: Demo → Equipo grande. Cómo mostrar un equipo de muchos agentes (30, 50 o más) sin que la
oficina se achique hasta no verse nada.

## El problema

Hoy la sala crece con el equipo (`layoutRoom` en `engine.ts`): un puesto de 2 × 2 por agente, en filas. La cámara
(`viewOf` en `draw.ts`) **encaja la sala entera** en el lienzo. Con 50 agentes la sala ocupa unas 25 × 40 baldosas y la
escala baja tanto que los agentes, los globitos y los monitores de los puestos ya no se leen.

## Lo que se descartó: pisos

La primera idea fue apilar 4 o 5 pisos, con un ascensor entre ellos. Se descartó porque:

- **Los pases entre roles cruzarían de piso.** Un agente que le lleva la tarea a otro (dev → tester → revisor) tendría
  que tomar el ascensor y desaparecer de la vista: el flujo, que es lo que la Oficina quiere mostrar, se corta.
- **No hay con qué agrupar al principio.** Repartir los puestos por tareas no sirve: al arrancar la sesión todavía no
  hay pizarrón.

## La propuesta: un solo mapa grande y una cámara que se mueve

Como en un juego de rol: el mundo es **un solo plano continuo**, más grande que la pantalla, y la cámara está cerca
(con un zoom en el que todo se lee) y **se mueve por el mapa** siguiendo la acción.

### 1. El mapa: zonas por etapa del flujo

No hace falta el pizarrón para ordenar los puestos: el orden sale del **equipo** (`team.yaml`), que se conoce desde
el arranque:

- quiénes planifican, quiénes cierran y quiénes entregan (`world.stages`: `plan`, `close`, `publish`);
- por qué roles pasa cada tarea (por ejemplo dev → tester → revisor): el orden de los roles en el equipo.

Con eso se arman **zonas** unidas por pasillos, y los roles que se pasan trabajo seguido quedan **cerca**:

| Zona | Qué tiene |
|------|-----------|
| **Entrada** (el centro, el lugar común) | Tu puerta, el archivador, el pizarrón grande, el rack y el ascensor (la cocina, donde descansa el equipo, queda al frente de toda la sala) |
| **Planificación** | Los puestos de quienes planifican (analista, arquitecto, tech lead…) |
| **Trabajo** | Los puestos de quienes hacen las tareas, en el orden del flujo (quien hace, quien prueba, quien revisa) |
| **Cierre y entrega** | Los puestos de quienes cierran y entregan, cerca de la ventana por donde sale la entrega |

- Cada zona con su **cartel** en el piso o la pared y un **piso de otro tono**, para ubicarse de un vistazo.
- Para descansar, el equipo va a la cocina. Cada zona guarda igual un lugar por agente en su pasillo (`chargers`, en
  tresbolillo), que se usa si la sala no tiene cocina.
- Las copias en paralelo de un rol, al lado del puesto original.
- Es agnóstico: las zonas salen de las etapas del equipo, no de que sea software (sirve igual para legal o marketing).

**Distancias.** Si un pase queda lejos (de una zona a otra, o hasta el rack), va por los **tubos de luz** del techo,
que ya existen (`sendTube`). Si queda cerca, camina, como hoy.

**Equipos chicos, igual que hoy.** Si toda la sala entra en la pantalla con el zoom legible (aprox. 12 agentes o
menos), no cambia nada: se ve entera y la cámara no se mueve.

### 2. La cámara

- **Zoom fijo y legible**: el que tiene hoy una sala chica. Nunca se aleja tanto que no se lean los agentes.
- **Moverse a mano**: arrastrando el mapa (con el dedo en el celular), con la rueda del mouse o con las flechas. El
  zoom se puede cambiar dentro de un rango (con la rueda + Ctrl, o pellizcando), con topes.
- **Seguir la acción** (modo de siempre): la cámara viaja suave hasta donde pasa algo importante. Por ejemplo, alguien
  que te consulta o espera tu aprobación, un pase o una devolución, una tarea que termina, la verificación, algo
  trabado. Con prioridades (lo que te necesita a vos, primero) y un tiempo mínimo en cada lugar, para que no salte de
  un lado a otro.
- **Seguir a un agente**: tocás un agente y la cámara lo sigue mientras camina, como al personaje de un juego de rol
  (además de abrir su terminal, como hoy).
- Si movés la cámara a mano, **deja de seguir sola** hasta que tocás «Seguir» (un botón en la esquina).

### 3. Ubicarse en el mapa

- **Minimapa** en una esquina: la oficina entera en chiquito, las zonas, un punto por agente (de su color; **amarillo**
  si te necesita, **rojo** si se trabó) y el **recuadro** de lo que estás viendo. Tocás el minimapa y la cámara va ahí.
  Se puede achicar a un botón.
- **Flechas en el borde de la pantalla** para lo importante que pasa fuera de cuadro: «tester te consulta →». Tocás la
  flecha y la cámara va.
- **Atajos**: desde el pizarrón, la ficha o la consola, tocar un agente o una tarea lleva la cámara a ese agente (y abre
  su terminal).

## Qué cambia por dentro

| Parte | Hoy | Con el mapa grande |
|-------|-----|--------------------|
| `engine.ts` · `layoutRoom` | Filas de puestos, muebles fijos en las esquinas | Zonas por etapa (recibe los roles con su etapa, no solo cuántos son), pasillos con un lugar por agente; lo común en la entrada |
| `engine.ts` · caminos (`route`) | Grilla de medias baldosas de toda la sala | Igual; la grilla es más grande (50 agentes ≈ 120 × 120 celdas, sigue siendo poco) |
| `engine.ts` · pases | Caminando o por el tubo, alternando | Además, por el tubo siempre que el otro puesto quede en otra zona o lejos |
| `draw.ts` · `viewOf` | Encaja la sala entera | Una **cámara** (centro y zoom) que vive fuera del mundo (estado del dibujo, como `cards`); `viewOf` la usa si el mapa no entra |
| `draw.ts` · dibujo | Dibuja todo | Dibuja solo lo que se ve (más un margen): 50 agentes no pesan |
| `draw.ts` · qué hay en cada punto (`hit`) | Con la vista fija | Con la cámara (la misma cuenta, otra vista) |
| `actorScreen` (terminales que siguen al agente) | Con `viewOf` | Con la cámara; si el agente sale de cuadro, la terminal se queda en el borde o se oculta |
| `OfficeCanvas.tsx` | Toques y movimiento del mouse | Además: arrastrar para mover, rueda o pellizco para el zoom, distinguir arrastre de toque |
| Nuevo: minimapa | — | Un lienzo chico aparte (o dibujado en una esquina) con la sala en escala |
| Nuevo: «seguir la acción» | — | Elige el punto de interés con lo que ya tiene el mundo (`gate`, `questions`, `trouble`, pases, el rack) |
| Celular | El mismo motor copiado | Lo mismo con deslizar y pellizcar (se hizo; después el juego se sacó de la app) |

El motor casi no cambia: la simulación de todos los agentes ya corre siempre. Lo nuevo es sobre todo **cómo se arma
la sala** y **cómo se mira**.

## En qué orden hacerlo

1. ✅ **La cámara sobre la sala de hoy.** Zoom fijo legible, mover arrastrando, «Seguir la acción», seguir al agente
   tocado y el minimapa. Con esto solo ya se pueden mirar 50 agentes (en la sala que crece como hoy), y no cambia nada
   para los equipos chicos.
2. ✅ **Las zonas por etapa del flujo**, con pasillos, carteles, un lugar por agente en el pasillo de su zona, y los pases lejanos por los tubos.
3. ✅ **Las flechas del borde** y los saltos desde el pizarrón y la ficha. Falta el salto desde la consola: su fila es
   un botón entero del componente compartido con Sesiones (`ActivityFeed`), y no admite otro botón adentro.
4. ✅ **El celular**: deslizar y pellizcar (umbral `LEGIBLE_MOVIL`), minimapa, avisos al borde y «Ver en la oficina» en
   la ficha. Después el juego se sacó del celular: hoy está solo en la PC.
5. ✅ **El arte de las zonas**, con código: el piso de cada zona es una cuadrícula de su color con lucecitas en los
   cruces, el pasillo de adelante de cada zona es más oscuro, con el borde de su color, y cada zona tiene su tablero colgado en la pared izquierda, a
   la altura de la zona (sin cartel con el nombre, con el marco de su color). Antes fue un tótem en la punta del
   pasillo, parado y después flotando, pero en la vista isométrica tapaba los puestos de atrás; en la pared no tapa
   nada. Las tres pantallas de observabilidad pasan a la pared derecha y, en lo libre de esa pared, van el avance por zona (una
   barra por zona) y un cartel de noticias con lo último del diario.
6. ✅ **Un tablero por zona**: el tablero de la pared muestra las tareas de su zona en las cuatro columnas
   (`zoneBoards`) y el pizarrón de la pared queda como resumen con los totales. Solo visual: los agentes siguen yendo al
   pizarrón de la pared a tomar las tareas. Tocarlo abre el tablero de esa zona (en la PC y en el celular). Con un
   equipo chico no cambia nada. Primero se pidieron texturas a Qwen, pero al achicarlas a
   la medida del juego se perdía el detalle.

## Cómo se prueba

- `test/` del motor de la Oficina: con 50 roles, `layoutRoom` arma las zonas sin que nada se pise, cada rol queda en la zona de su
  etapa, y hay camino entre cualquier puesto y la entrada.
- Pases entre zonas: van por el tubo; dentro de la zona, caminando.
- La cámara: «seguir la acción» elige primero lo que te necesita; al moverla a mano deja de seguir.
- En el navegador, con la demo (un equipo inventado de 50 agentes) y con una sesión real.

## Preguntas abiertas

- ¿Cuántos agentes como mínimo para pasar del «todo en pantalla» a la cámara? (propuesta: cuando el zoom para verla
  entera queda por debajo del legible).
- ✅ La zona de trabajo se ordena **por rol**: cada grupo de roles (sin el número del final: `dev-backend-1` y
  `dev-backend-2` van juntos) es una zona, en el orden en que aparecen en el equipo. Por cadena (un dev con su tester y
  su revisor al lado) quedó descartado: un mismo tester atiende a varios dev.
- ¿El minimapa va siempre o solo cuando el mapa no entra en la pantalla?
