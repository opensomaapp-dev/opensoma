# Cómo generar el arte de la Oficina con Qwen — paso a paso

> **Este documento es historia.** Describe los pedidos de arte de la primera Oficina (la de los robots, hecha con Qwen
> y limpiada con `art/clean.mjs`): ese arte y ese limpiador ya no están en el repositorio. El arte de hoy (los muebles
> y las personas) se hace en Blender (`panel/src/lib/office/art/blender/oficina_clara.py`, `persona.py`, `edificio.py`)
> y se arma con `art/light.mjs` y `art/building.mjs`: ver [16 · La Oficina](../16-oficina.md).

> Los prompts (los pedidos) de todas las imágenes de la Oficina. Las imágenes que devuelve Qwen se guardan en
> `panel/src/lib/office/art/raw/` y las procesa `panel/src/lib/office/art/clean.mjs` (ver el final). Cómo se usa el arte
> en el juego: [16 · La Oficina](../16-oficina.md) y [07 · Panel](../07-panel.md).

Esta guía te lleva de la mano para generar con Qwen todas las imágenes de la Oficina: los robots (nuestros agentes)
y la oficina futurista donde trabajan. Vas a ir pidiendo **una imagen por vez**, la guardás con un nombre que te
digo, y yo la meto en el juego.

No hace falta que salgan perfectas en tamaño: yo las achico, les saco el fondo y las acomodo. Lo que sí importa es que
se vean lindas, que estén enteras y que tengan **fondo rosa o magenta liso**.

> **¿Por qué magenta y no transparente?** En el juego todo va en PNG sin fondo. Pero si a Qwen le pedís «fondo
> transparente», casi siempre dibuja un cuadriculado gris y blanco (que *parece* transparente pero es parte del
> dibujo) o un fondo blanco, y eso es muy difícil de sacar. Un magenta liso, en cambio, lo saco limpio y te queda el
> PNG transparente. Si alguna vez Qwen te da un PNG transparente de verdad, también sirve.

Tiempo estimado: una tarde para la oficina y el primer robot. Los otros robots, de a poco.

---

## Parte 1 — Preparar Qwen (una sola vez, 5 minutos)

### Paso 1. Crear el proyecto

1. Entrá a Qwen Chat y tocá **Nuevo proyecto**.
2. En **Nombre del proyecto** escribí: `opensoma Oficina`
3. No elijas ninguna categoría (Inversión, Tarea, etc.).
4. En **Memoria** dejá «Por defecto».

### Paso 2. Pegar las instrucciones

En el cuadro **Instrucciones** copiá y pegá esto tal cual (está en inglés porque Qwen dibuja mejor así; le explica el
estilo que queremos en todas las imágenes):

```
You generate original pixel art assets for "opensoma Oficina", a cozy futuristic isometric office game where a team of cute hovering robots (AI agents) works and one human is the boss. Style: detailed 32-bit pixel art, crisp hard-edged pixels, no anti-aliasing, no blur, no text, no letters, no logos, no watermark. Mood: warm cyberpunk, friendly, never dark or scary. Palette: deep navy and graphite surfaces, glowing cyan and violet neon accents, warm amber lights, soft mint for "ok", coral for alerts, white highlights. Thin dark outline around every object. Isometric assets always face the same way: front toward the bottom-left, side toward the bottom-right. Wall assets are flat, straight, facing the camera. One object per image, centered, fully visible, on a solid flat magenta background with no floor and no shadow. Same style in every image.
```

### Paso 3. Tener a mano la imagen de referencia

1. Buscá en Qwen la imagen de prueba que te encantó (la oficina con los 3 robots) y **descargala** como `estilo.png`
   (ya hay una copia en la carpeta `raw`, y una más liviana, `estilo.jpg`, por si Qwen no acepta la otra).
2. **No la subas en Archivos del proyecto** (ahí Qwen solo acepta documentos). Se adjunta en cada chat, con el clip.
3. Tocá **Crear proyecto**.

---

## Parte 2 — Cómo se pide cada imagen (lo vas a repetir siempre)

1. Dentro del proyecto, abrí un **chat nuevo** para cada imagen (así no se mezclan).
2. Elegí el modo **Generación de imágenes**.
3. Tocá el clip y **adjuntá `estilo.png`** (así copia el estilo).
4. Pegá el texto que te doy para esa imagen y enviá.
5. Mirá el resultado:
   - **¿Te gusta?** Descargala.
   - **¿Salió con texto, borrosa, cortada, con piso de fondo o con otro estilo?** Pedí `otra vez, same style` o
     regenerala. Es normal tener que intentar 2 o 3 veces.
6. Guardala con el **nombre exacto** que te digo, en esta carpeta:
   `D:\Workspaces\opensoma\panel\src\lib\office\art\raw\`

El nombre importa: así sé qué es cada cosa.

---

## Parte 3 — La oficina (17 imágenes)

> **El sillón, la ventana, las bases de carga, las plantas, el dron y el robot de limpieza (con su base) ya se hacen en Blender**
> (`panel/src/lib/office/art/blender/muebles.py`), igual que los robots y «Vos». Sus pedidos de abajo y los de la
> Parte 4 ter quedan como referencia. También la pared, el pizarrón, las pantallas, la puerta y la mesa holográfica
> salen de Blender; el piso, los puestos y los racks los dibuja el juego con código. Ya no queda arte de Qwen en uso.

Empezá por las cuatro primeras: con eso ya se ve la oficina en el juego.

### Las cuatro primeras

**1. El puesto de trabajo** → guardalo como `puesto.png`
```
Single isometric game asset: a sleek futuristic workstation pod for a robot. Curved graphite desk with a glowing cyan edge, two floating holographic screens above it facing the top-right, a holographic keyboard on the bottom-left side. Square footprint. Match the exact style of the attached image.
```

**2. La baldosa del piso** → `piso.png`
```
Single isometric game asset: one floor tile, a flat diamond shape (twice as wide as tall), dark navy panel with thin glowing cyan edges, seamless when repeated. Match the exact style of the attached image.
```

**3. El segmento de pared** → `pared.png`
```
Single flat game asset, straight front view, no perspective: one tall futuristic wall panel, dark navy with subtle tech lines and a thin violet neon strip near the bottom, seamless when repeated side by side. Match the exact style of the attached image.
```

**4. El tablero de tareas** → `tablero.png` (va vacío: las tareas las dibuja el juego, con movimiento)
```
Single flat game asset, straight front view, no perspective: a wide holographic task board, dark glass with a glowing cyan frame and four empty columns separated by thin light lines, nothing written. Match the exact style of the attached image.
```

Cuando tengas estas cuatro, **avisame** y te muestro cómo queda antes de seguir.

### El resto de la oficina

**5. Tablerito de estadísticas** → `pantalla.png` (lo uso varias veces: consumo, costo, verificaciones; los gráficos
los dibuja el juego)
```
Single flat game asset, straight front view, no perspective: a small futuristic stats screen, dark glass with a thin violet glowing frame, empty, nothing written. Match the exact style of the attached image.
```

**6. Tu puerta** → `puerta.png`
```
Single flat game asset, straight front view, no perspective: a futuristic sliding door, closed, dark metal with an amber glowing light strip. Match the exact style of the attached image.
```

**7. Tu puerta abierta** → **ya no hace falta.** El juego abre la puerta corriendo las dos hojas de `puerta.png` hacia
los costados, dentro del marco (`drawDoorOpening` en `draw.ts`): con una imagen aparte, Qwen dibujaba la puerta abierta
con otra forma y la puerta cambiaba de tamaño al abrirse. Si regenerás `puerta.png`, que sea de dos hojas que se juntan
en el medio. El pedido viejo, por si alguna vez se quiere otra apertura → `puerta-abierta.png`
```
Single flat game asset, straight front view, no perspective: the same futuristic sliding door half open, warm amber light coming through. Match the exact style of the attached image.
```

**8. Ventana a la ciudad** → `ventana.png`
```
Single flat game asset, straight front view, no perspective: a wide window showing a night city with neon skyscrapers and flying lights. Match the exact style of the attached image.
```

**9. Base de carga** (cada robot tiene la suya para descansar) → `carga.png`
```
Single isometric game asset: a round robot charging pad on the floor with a glowing cyan ring. Match the exact style of the attached image.
```

**10. Servidor** (parpadea cuando se verifican las tareas) → `rack.png`
```
Single isometric game asset: a tall futuristic server tower with dark glass panels and rows of small status lights turned off. Match the exact style of the attached image.
```

**11. Otra baldosa** (para que el piso no sea tan repetido) → `piso-2.png`
```
Single isometric game asset: the same floor tile diamond with a small vent grille. Match the exact style of the attached image.
```

**12. Sofá** → `sofa.png`
```
Single isometric game asset: a modern two-seat lounge sofa for a futuristic tech office, seen in 3/4 view with the seat facing the bottom-left. Dark charcoal-blue fabric, wide flat seat cushions, low backrest and low armrests, thin cyan neon trim along the base and a soft cyan glow on the floor underneath. Empty, nobody sitting. Match the exact style of the attached image. Magenta background.
```

**13. Mesa de reuniones** → `mesa-holo.png`
```
Single isometric game asset: a round meeting table projecting a small blue hologram of a chart. Match the exact style of the attached image.
```

**14. Planta** → `planta.png`
```
Single isometric game asset: a futuristic potted plant in a glowing glass capsule pot. Match the exact style of the attached image.
```

**15. Cubo de datos** (lo que se pasan los robots) → `cubo.png`
```
Single isometric game asset: a small glowing cyan data cube. Match the exact style of the attached image.
```

**16. Dron** (decoración que vuela) → `dron.png`
```
Single isometric game asset: a tiny cute drone with a glowing light. Match the exact style of the attached image.
```

**17. Vos** (opcional: aparece en la puerta cuando aprobás) → `vos.png`
```
Single isometric game asset: one friendly human office boss standing, facing the bottom-left, casual smart clothes, holding a tablet, cute chibi proportions. Match the exact style of the attached image.
```

---

## Parte 4 — Los robots (con animación)

> **Los robots del equipo ya no se piden a Qwen: se hacen en Blender** (`panel/src/lib/office/art/blender/robot.py`),
> porque Qwen dibujaba cada fila con otro tamaño y otras proporciones (cabezones, enanos, otro robot de espaldas). Para
> cambiar un robot (color, forma, un accesorio, una pose) se toca su entrada en `DISENOS` o la animación en `filas()` y
> se vuelve a correr el script; después, `node src/lib/office/art/clean.mjs`. Las imágenes de Qwen siguen en
> `art/raw/` y lo de abajo queda como referencia, por si alguna vez se quiere volver (`ARTE_ENCIMA=no`).

Cada robot tiene **9 animaciones de 4 cuadros**. Para que el robot salga igual en todas, se hace así: primero
generás el robot quieto una vez, y después **editás esa misma imagen** para pedirle cada animación.

### Paso 1. El robot base

Chat nuevo, adjuntá `estilo.png` y pegá (cambiando la descripción por la del robot que estés haciendo, de la tabla de
abajo):

```
Single isometric game asset: ONE cute hovering office robot, <DESCRIPCIÓN>. No legs, it floats over a small glowing thruster. Chibi proportions, big head with a dark face screen and two simple glowing eyes. Standing still, facing the bottom-left. Match the exact style of the attached image.
```

Cuando te guste, guardalo como `robot-1-base.png` (el número es el del robot).

| Robot | Descripción (pegala donde dice `<DESCRIPCIÓN>`) |
|-------|------------------------------------------------|
| 1 | `rounded white body with cyan accents, round head, small antenna` |
| 2 | `compact graphite body with violet glowing lines, wide rectangular head, two short antennas` |
| 3 | `tall slim mint-green body, oval head, floating hands` |
| 4 | `chubby amber-orange body, big round head, headphones` |
| 5 | `navy blue body with a cape-like back panel, visor face screen` |
| 6 | `small coral-pink body, bubble glass dome head with a tiny screen inside` |
| 7 | `sleek silver-chrome body with golden accents, square head with rounded corners, a single round antenna light` |
| 8 | `sturdy forest-green body with lime glowing stripes, cube head, small shoulder lamps` |
| 9 | `tiny lavender drone-like body, flat disc-shaped head with two little propellers on top` |
| 10 | `bulky deep-red body with yellow warning stripes, helmet-like head with a visor` |

Los robots 7 a 10 son opcionales: con más agentes que modelos, el juego reusa los modelos con **otro color** (ver
abajo), así que cada modelo nuevo suma variedad pero no es obligatorio. Elegí colores de cuerpo distintos a los que ya
hay, así no se confunden con las variantes de color.

### Paso 2. Sus animaciones

Para cada animación:

1. Chat nuevo, modo **Editar imagen** (o adjuntá la imagen y pedí que la edite).
2. Adjuntá `robot-1-base.png`.
3. Pegá el texto de la animación (abajo) y enviá.
4. Revisá que sean **4 dibujos en una fila, del mismo robot, del mismo tamaño**. Si no, regenerá.
5. Guardala con el nombre de la tabla (cambiando el `1` por el número del robot).

| Archivo | Animación | Texto para pegar |
|---------|-----------|------------------|
| `robot-1-fila-1.png` | Flotando quieto | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, gently floating idle (the robot bobs up and down slightly, the thruster glow pulses). Magenta background.` |
| `robot-1-fila-2.png` | Trabajando | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, seen from behind facing the top-right, typing fast on a floating holographic keyboard (hands move between frames). Magenta background.` |
| `robot-1-fila-3.png` | Yendo hacia adelante | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, flying toward the bottom-left, leaning forward, thruster trail flickering. Magenta background.` |
| `robot-1-fila-4.png` | Yendo hacia atrás | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, seen from behind flying toward the top-right, leaning forward, thruster trail flickering. Magenta background.` |
| `robot-1-fila-5.png` | Llevando un cubo | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, flying toward the bottom-left carrying a glowing cyan data cube in both hands. Magenta background.` |
| `robot-1-fila-6.png` | Levantando la mano (te quiere preguntar algo) | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, raising one arm and waving it to ask a question, a question mark on its face screen. Magenta background.` |
| `robot-1-fila-7.png` | Festejando | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, cheering and jumping with both arms up, happy eyes on its face screen. Magenta background.` |
| `robot-1-fila-8.png` | Sin batería y cargándose | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left: battery running out and slumping forward with eyes off, then charging with a glowing lightning bolt on its face screen. Magenta background.` |
| `robot-1-fila-9.png` | Error | `Make a sprite strip of this exact same robot: exactly 4 frames in one row, equal size, facing the bottom-left, glitching with small sparks and an exclamation mark on its face screen. Magenta background.` |

**Para ir más rápido:** hacé el robot 1 completo (las 9). De los otros alcanza con las filas 1, 2, 3 y 7; para
lo que falte, el juego usa la animación más parecida. Siempre empezá por el `robot-N-base.png`: es la medida con la
que se igualan todas sus animaciones.

**Cuando hay más agentes que modelos**, el juego repite los modelos con otro color: el 7.º agente (si hay 6 modelos)
es el robot 1 con las luces y los detalles de colores cambiados, el 8.º el robot 2, y así. Lo blanco, gris y negro del
robot no cambia, solo lo que tiene color. No hace falta generar nada para eso.

---

## Parte 4 bis — Vos (con animación)

> **«Vos» tampoco se pide más a Qwen: se hace en Blender** (`panel/src/lib/office/art/blender/vos.py`), con brazos y
> piernas articulados, así mide lo mismo parado, caminando, festejando o sentado. Para cambiarle algo (el pelo, el
> saco, una pose) se toca ese archivo y se vuelve a correr; después, `node src/lib/office/art/clean.mjs`. Lo de abajo
> queda como referencia (`ARTE_ENCIMA=no` vuelve al Vos de Qwen, con sus imágenes del sillón).

«Vos» es la persona que dirige al equipo: aparece en la oficina cuando el equipo te necesita y va a participar del
flujo (aprobar, responder consultas, chatear con los agentes). Tiene sus animaciones igual que los robots: 9 filas de
4 cuadros.

**La base es `vos.png`** (el jefe con la tablet, de pie). Todas las animaciones se piden **editando esa misma
imagen**, así la persona sale igual en todas. **Tiene que tener la misma silueta que las filas**: si es de otro estilo
(por ejemplo más petiso o cabezón), quieto y parado con la taza se ven distintos al resto. Para pedirla de nuevo con el
estilo de tus filas: chat nuevo en **Editar imagen**, adjuntá `vos-fila-4.png`, pegá este texto y guardala como
`vos.png`; después rehacé desde ella la fila 1 (quieto) y la 13 (parado con la taza).

`Draw only one figure: this exact same person as a single full-body character, standing still, facing the bottom-left in 3/4 front view, holding the tablet with both hands in front of the chest. Exactly the same face, hair, clothes and body proportions as in this image (not taller, not shorter, not chubbier). Pixel art. Magenta background.`

Si no tenés tiempo, el limpiador igual anda: alcanza con un cuadro de la fila 4 recortado como `vos.png`.

Para cada animación:

1. Chat nuevo, modo **Editar imagen** (o adjuntá la imagen y pedí que la edite).
2. Adjuntá `vos.png`.
3. Pegá el texto de la animación (abajo) y enviá.
4. Revisá que sean **4 dibujos en una fila, de la misma persona (misma cara, pelo y ropa), del mismo tamaño**. Si no,
   regenerá.
5. Guardala con el nombre de la tabla en la carpeta `raw`.

| Archivo | Animación | Para qué se va a usar | Texto para pegar |
|---------|-----------|-----------------------|------------------|
| `vos-fila-1.png` | Quieto | Esperando en la oficina | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, standing idle holding the tablet, breathing gently and glancing at the tablet. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-2.png` | Caminando hacia adelante | Ir hasta un agente | `Make a walk-cycle sprite strip of this exact same person: exactly 4 frames in one row, equal size and equal spacing, all in 3/4 front view walking toward the bottom-left, holding the tablet with both hands. Each frame is a clearly different pose: frame 1, left foot forward on the floor and right leg stretched back, a wide step; frame 2, legs together under the body with the right knee bent and lifted, body a little higher; frame 3, right foot forward on the floor and left leg stretched back, a wide step; frame 4, legs together with the left knee bent and lifted, body a little higher. The two legs are clearly separated and change a lot from one frame to the next. Same face, hair, clothes and size in every frame, feet on the same ground line. Pixel art. Magenta background.` |
| `vos-fila-3.png` | Caminando hacia atrás | Volver a tu puerta | `Make a walk-cycle sprite strip of this exact same person: exactly 4 frames in one row, equal size and equal spacing, all seen from behind in 3/4 back view walking toward the top-right, holding the tablet in front (only its edge visible). Each frame is a clearly different pose: frame 1, left foot forward and right leg stretched back with the right heel up, a wide step; frame 2, legs together with the right knee bent and lifted, body a little higher; frame 3, right foot forward and left leg stretched back with the left heel up, a wide step; frame 4, legs together with the left knee bent and lifted, body a little higher. The two legs are clearly separated and change a lot from one frame to the next. Same hair, clothes and size in every frame, feet on the same ground line. Pixel art. Magenta background.` |
| `vos-fila-4.png` | Escribiendo en la tablet | Chateando con un agente o respondiendo una consulta | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, typing quickly on the tablet with one finger, the tablet screen glowing cyan. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-5.png` | Aprobando | Aprobás la entrega | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, smiling and giving a thumbs up, a small green check mark appears above the head. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-6.png` | Pidiendo cambios | Pedís cambios | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, shaking the head and pointing at the tablet, a small orange pencil icon appears above the head. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-7.png` | Festejando | La sesión terminó | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, cheering and jumping with both arms up, very happy. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-8.png` | Saludando | Llegás a la oficina o a un agente | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, waving hello with one hand, friendly smile. Same face, hair and clothes in every frame. Magenta background.` |
| `vos-fila-9.png` | Pensando | Una consulta difícil o una decisión | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, thinking with a hand on the chin, a small question mark appears above the head. Same face, hair and clothes in every frame. Magenta background.` |

**Las dos de caminar (2 y 3):** revisá que en los 4 dibujos **las piernas estén en posiciones distintas** (paso largo
con la izquierda, piernas juntas, paso largo con la derecha, piernas juntas). Si salen 4 casi iguales, el caminar se ve
duro: regenerá. Con estas dos alcanza para las cuatro diagonales: el juego espeja la de adelante para ir hacia abajo a
la derecha y la de atrás para ir hacia arriba a la izquierda (en la oficina isométrica se camina siempre en diagonal).

### Vos con su café: en el sillón y caminando con la taza (filas 10 a 13)

De tanto en tanto, con la sesión trabajando, Vos entra, pasa por la máquina de café y se sienta en el sillón a mirar
trabajar al equipo; si entregan una tarea, va al pizarrón con el café en la mano. **La taza va siempre en el dibujo**
(el juego no la dibuja aparte, porque flotaría). Mientras no tengas estas filas, hace lo mismo pero sin taza, y en vez
de sentarse se queda parado delante del sillón.

Las filas 11, 12 y 13 se piden **editando tus filas actuales**: así el caminar sale con las mismas piernas y los mismos
pasos, y solo cambia lo que tiene en las manos.

1. Chat nuevo, modo **Editar imagen**.
2. Adjuntá la imagen de la columna «Adjuntá».
3. Pegá el texto y enviá.
4. Revisá que sean **4 dibujos en una fila, de la misma persona y del mismo tamaño**, con la taza en la mano en los 4.
   En la 10, **sentado sin sillón ni silla** (el juego lo sienta sobre el sillón de la oficina): si dibuja un sillón,
   regenerá. En la 11 y la 12, que las piernas sigan cambiando como en tu fila de caminar.
5. Guardala con el nombre de la tabla en la carpeta `raw`.

| Archivo | Adjuntá | Animación | Texto para pegar |
|---------|---------|-----------|------------------|
| `vos-fila-10.png` | `vos-fila-4.png` | Sentado en el sillón tomando café | `Make a sprite strip of this exact same person: exactly 4 frames in one row, equal size, facing the bottom-left, sitting relaxed on an invisible seat (as if on a sofa, but do not draw any sofa or chair), knees bent forward and both feet on the ground, the tablet resting on the lap, holding a white coffee mug with a little steam. Frame 1: the mug held at chest height, looking ahead; frame 2: bringing the mug to the mouth; frame 3: sipping with the eyes closed; frame 4: lowering the mug and smiling. Same face, hair, clothes and size in every frame. Pixel art. Magenta background.` |
| `vos-fila-11.png` | `vos-fila-2.png` | Caminando de frente con la taza | `Edit this sprite strip: keep exactly the same 4 frames, the same person, the same size and spacing and exactly the same leg positions in every frame. Only change the hands: instead of the tablet, he holds a white coffee mug with a little steam in his right hand at chest height, and the tablet is tucked under his left arm. The mug is clearly in his hand in all 4 frames. Pixel art. Magenta background.` |
| `vos-fila-12.png` | `vos-fila-3.png` | Caminando de espaldas con la taza | `Edit this sprite strip: keep exactly the same 4 frames, the same person seen from behind, the same size and spacing and exactly the same leg positions in every frame. Only change the hands: instead of holding the tablet in front, he carries a white coffee mug in his right hand (the mug and a little steam visible beside his body) and the tablet under his left arm. Pixel art. Magenta background.` |
| `vos-fila-13.png` | `vos-fila-1.png` | Parado con la taza (leyendo el pizarrón, esperando) | `Edit this sprite strip: keep exactly the same 4 frames, the same person, pose, size and spacing. Only change the hands: instead of typing on the tablet, he holds a white coffee mug with a little steam at chest height in his right hand and the tablet tucked under his left arm; in frame 3 he takes a small sip. Pixel art. Magenta background.` |

La más importante es la **10** (sentado); con la 11 y la 12 deja de ir sin taza de la cafetera al sillón. El limpiador
deja la 10 al 90% de lo que mide parado (así la cabeza queda del mismo tamaño).

#### Mejor: el sillón con Vos sentado (`sofa-vos-1.png`, `sofa-vos-2.png`…)

Pegar a Vos encima del sillón nunca calza del todo (queda flotando o sentado en el respaldo). Lo que mejor queda es que
Qwen **edite el sillón vacío y le agregue a Vos sentado**, una imagen por pose. Si le pedís varias poses en una sola
imagen, redibuja el sillón en cada cuadro y sale distinto: por eso va **una pose por imagen**. Editando, el sillón queda
igual y en el mismo lugar, y el limpiador le aplica el mismo recorte que al vacío: calza justo. En el juego, mientras
Vos está sentado se dibuja este en lugar del sillón vacío, alternando las poses (y si no está, la fila 10).

1. Primero el **sillón vacío nuevo** (`sofa.png`, el 12 de la Parte 3).
2. Para cada pose: chat nuevo, modo **Editar imagen**. Adjuntá **las dos**: primero `sofa.png` y después
   `vos-fila-10.png` (de ahí saca cómo es Vos).
3. Pegá el texto de la pose y enviá.
4. Revisá que **el sillón no haya cambiado** (misma forma, color y lugar) y que Vos esté con el mismo estilo de siempre
   (cabeza grande, cuerpo chico), apoyado en el asiento con los pies en el piso. Si no, regenerá.
5. Guardala con el nombre de la tabla en la carpeta `raw`. Con las dos primeras alcanza; la 3 y la 4 suman movimiento.

| Archivo | Pose | Texto para pegar |
|---------|------|------------------|
| `sofa-vos-1.png` | Con la taza, mirando la oficina | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, holding a white coffee mug with a little steam at chest height, looking at the room. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |
| `sofa-vos-2.png` | Tomando un sorbo | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, bringing the white coffee mug to his mouth and taking a sip with the eyes closed. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |
| `sofa-vos-3.png` | Bajando la taza, sonriendo (opcional) | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, lowering the white coffee mug and smiling. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |
| `sofa-vos-4.png` | Mirando la tablet (opcional) | `Edit the first image: keep the sofa exactly as it is — same shape, size, color, angle and position; do not redraw or move it. Add the person from the second image sitting relaxed on the right seat cushion of this sofa (next to the armrest), facing the bottom-left, his back against the backrest and his feet on the floor in front of the sofa, the tablet resting on his lap, holding the white coffee mug in one hand and looking down at the tablet on his lap. Draw him in exactly the same chibi pixel-art style and proportions as the second image (big head, small body). Only one person, nothing else changes. Magenta background.` |

**Para ir más rápido:** las más importantes son la **1** (quieto), la **2** (caminando), la **4** (escribiendo) y la
**5** (aprobando). Con esas ya se puede armar casi todo; lo que falte, el juego lo reemplaza por la más parecida.

---

## Parte 4 ter — El robot de limpieza (con animación)

Un robotito de servicio que **no es del equipo**: cuando se cierra una tarea, sale a barrer el piso y junta los
papelitos (las tareas hechas se van como chispas al pizarrón). Va **a ras del piso**, más chico y más bajo que los
agentes, para que nunca se confunda con uno. Las chispas y los papelitos los dibuja el juego: a Qwen solo le pedimos
el robot.

Se hace igual que los otros robots: primero el robot quieto y después **editás esa misma imagen** para cada
animación.

### Paso 1. El robot base → `limpieza-base.png`

Chat nuevo, adjuntá `estilo.png` y pegá:

```
Single isometric game asset: ONE small cute cleaning robot that rolls on the floor, NOT a hovering office robot. Low round disc-shaped body like a robot vacuum, white and warm amber colors with a thin cyan glowing ring around the base, a tiny dome on top with a small dark face screen and two happy glowing eyes, two little spinning brush arms in front. Much smaller and lower than the office robots. Standing still on its wheels, facing the bottom-left. Match the exact style of the attached image.
```

### Paso 2. Sus animaciones

Para cada una: chat nuevo, modo **Editar imagen**, adjuntá `limpieza-base.png`, pegá el texto y revisá que sean
**4 dibujos en una fila, del mismo robot, del mismo tamaño**. Guardala con el nombre de la tabla.

| Archivo | Animación | Texto para pegar |
|---------|-----------|------------------|
| `limpieza-fila-1.png` | Barriendo hacia adelante | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, rolling toward the bottom-left while sweeping, the two brush arms spin (their angle changes between frames), a few tiny dust specks fly into it. Magenta background.` |
| `limpieza-fila-2.png` | Barriendo hacia atrás | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, seen from behind rolling toward the top-right while sweeping, the brush arms spin (their angle changes between frames). Magenta background.` |
| `limpieza-fila-3.png` | Esperando (dormido en un rincón) | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, facing the bottom-left, resting and asleep, eyes closed as two short lines, the cyan ring slowly pulsing brighter and dimmer, a tiny "z" floating up. Magenta background.` |
| `limpieza-fila-4.png` | Contento (terminó de barrer) | `Make a sprite strip of this exact same cleaning robot: exactly 4 frames in one row, equal size, facing the bottom-left, a happy little hop with happy eyes and a few small sparkles around it. Magenta background.` |

**Para ir más rápido:** con la base y la **fila 1** ya alcanza para que barra; la 2 hace que se vea de espaldas
cuando va hacia el fondo, y las 3 y 4 le dan vida (si faltan, el juego usa la más parecida).

### Paso 3 (opcional). Su base de carga → `limpieza-dock.png`

Donde espera en un rincón mientras no hay nada que barrer. Si no la hacés, el robot espera dormido en el piso.

```
Single isometric game asset: a small low charging dock for a floor cleaning robot, a flat rounded graphite pad with a thin glowing cyan ring and a tiny amber light on its back edge. Square footprint, very low. Match the exact style of the attached image.
```

---

## Parte 4 quater — El teletransportador y la máquina de café (opcional)

Dos muebles nuevos. **Ya andan sin arte** (el juego los dibuja con formas); con estas imágenes se ven como el resto
de la oficina. Los haces de luz, las chispas y el vapor los dibuja el juego: a Qwen solo le pedimos el mueble quieto.

| Archivo | Para qué | Texto para pegar (chat nuevo, adjuntá `estilo.png`) |
|---------|----------|------------------------------------------------------|
| `teletransportador.png` | Por donde llegan las copias en paralelo y los robots que cambian a una herramienta de respaldo (rincón de adelante a la izquierda) | `Single isometric game asset: a sci-fi teleporter pad for small robots, a low round metal platform with two glowing cyan rings on top and two thin pylons at the back with glowing cyan tips, graphite and dark navy colors. Empty, no robot, no beam. Match the exact style of the attached image.` |
| `cafetera.png` | La máquina de café holográfica del rincón de descanso (a la derecha del sofá): ahí van los robots cuando esperan mucho | `Single isometric game asset: a small futuristic coffee machine, a tall narrow graphite box with a small glowing cyan holographic screen showing a coffee cup icon, a dark spout and a tray at the bottom, a warm amber light. No cup, no steam. Match the exact style of the attached image.` |

---

## Parte 4 quinquies — Filas para volver a pedir (opcional, para que quede perfecto)

El limpiador ya iguala el tamaño y el lugar de todas las animaciones (por la cabeza), así que el juego no salta. Lo que
no puede arreglar es cuando Qwen **dibujó otro robot** en una fila (otro cuerpo, otros colores). Estas son las filas
donde pasa; volvé a pedirlas adjuntando el robot base y agregando al pedido la frase de abajo:

| Imagen | Qué tiene |
|--------|-----------|
| `robot-1-fila-9.png` | El robot sale rojo (es blanco) |
| `robot-1-fila-2.png`, `robot-2-fila-2.png` | De espaldas el cuerpo es otro (más grande, otro color) |
| `robot-6-fila-7.png` | Festejando tiene otro cuerpo, mucho más grande |
| `robot-7-fila-4.png` | De espaldas la cabeza es una caja gris el doble de grande |
| `robot-10-fila-4.png` (cuadro 4), `robot-10-fila-8.png` (cuadro 1) | Ese cuadro está dibujado con otro zoom |
| `vos-fila-2.png`, `-3`, `-11`, `-12` | Vos caminando salió con el cuerpo largo; el limpiador lo corrige, pero dibujado de entrada con las proporciones de `vos-fila-1.png` queda más prolijo |

```
Keep EXACTLY the same character as the attached image in all 4 frames: same body shape, same proportions (head size versus body size), same colors, same size in every frame. Only the pose changes.
```

## Parte 5 — Avisame

Cada vez que guardes algunas imágenes en la carpeta `raw`, avisame. Yo las limpio, las meto en el juego y te muestro
cómo quedan. No hace falta tener todo: lo que falte, el juego lo sigue dibujando como ahora.

---

### Para mí (detalles técnicos)

- Lo de `raw/` lo procesa `art/clean.mjs` (desde `panel/`: `node src/lib/office/art/clean.mjs`):
  toma como fondo el color más repetido en todo el borde de la imagen, lo borra desde los bordes, achica cada pieza a
  su medida (`PIEZAS`) y arma `art/atlas.ts`. `estilo.png` y `robot-N-base.png` se saltean (son referencias).
  Después, `node scripts/copy-office.mjs` en `mobile/app` lleva el atlas nuevo al celular.
- Robots: filas sueltas `robot-N-fila-F.png` (4 cuadros), celdas de 48 × 56 guardadas al doble de resolución
  (`ESCALA = 2`); la hoja final es de 4 × 9.
- Isométrico 2:1, frente hacia abajo a la izquierda; lo de pared va plano y el juego lo inclina.
- Teletransportador y cafetera: piezas sueltas de `PIEZAS` (`teletransportador` 40 × 48 y `cafetera` 24 × 40); el
  juego (`drawPortal`, `drawCoffee`) las usa si están y si no, las dibuja con formas.
- Robot de limpieza: `limpieza-base.png` y `limpieza-fila-1..4.png` arman la hoja `limpieza`, con su propia medida
  (`HOJAS` en `clean.mjs`: celdas de 32 × 30 del juego y el robot de unos 20 de alto; la celda lleva lugar para la
  «z»); el atlas le guarda su `celda` y el juego la respeta.
- Zonas de los equipos grandes: no llevan arte. Se probaron texturas de Qwen para el piso y un tótem, pero al achicarse
  a la medida del juego se perdían; el piso (cuadrícula de su color, pasillo con su senda) y el tablero de cada zona en
  la pared se dibujan con código (`drawZones`, `drawZoneWall` en `draw.ts`).
- `limpieza-dock.png` es una pieza suelta de 32 × 20; como
  Qwen le pinta la sombra sobre el magenta, se le borra todo lo rosado (`SIN_ROSA`). Hacia la derecha se espeja.
