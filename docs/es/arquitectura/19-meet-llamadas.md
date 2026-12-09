# 19 · Meet: las llamadas entre oficinas

**Meet** es cómo se hablan las oficinas de un proyecto: una PC llama a otra, o el celular llama a una de sus PCs. Se
llama, se atiende, se escriben mensajes, se mandan mensajes de voz y archivos, y se corta. Si del otro lado no hay nadie, atiende
el **Vos** de esa oficina y contesta solo, con lo que esa oficina sabe.

Este documento cuenta cómo está hecho: por dónde viaja cada mensaje, qué partes hay, qué se usa y dónde está el código.

> **Estado:** llamada, texto, mensajes de voz y archivos (entre PCs). No hay audio ni video en vivo (ver [Lo que falta](#lo-que-falta)). La
> línea está probada con pruebas automáticas y con una PC simulada; **falta probarla entre dos PCs de verdad y con un
> celular de verdad**.

## La idea, en pocas líneas

- Una llamada **no pasa por el repositorio** ni por el tablero del proyecto. Antes sí (se escribía en el tablero y se
  compartía con git): tardaba en llegar. Ahora viaja por la **línea directa**: la conexión en vivo que cada PC ya
  tiene abierta con el puente.
- Todo va **cifrado de punta a punta**: el puente pasa el mensaje pero no lo puede leer.
- La PC que recibe **no** le pasa el mensaje al servidor del panel ni toca archivos: se lo da a la pantalla, que es
  quien sabe si hay alguien y en qué llamada está.
- Solo pasa lo que está en una **lista cerrada** (once tipos de mensaje). Lo revisa quien manda y quien recibe.

## El dibujo

```mermaid
flowchart LR
  subgraph A["PC A (opensoma)"]
    direction TB
    A1["Pantalla (panel)<br/>MeetProvider · MeetChat<br/>use-meet · state · line"]
    A2["Proceso principal<br/>main.cjs · preload.cjs"]
    A3["Vínculo con el puente<br/>lib/mobile.cjs · lib/e2e.cjs"]
    A1 <-->|"IPC: studio:meet-enviar / studio:meet"| A2
    A2 <--> A3
  end
  subgraph P["Puente (Cloudflare Worker)"]
    P1["Durable Object por PC<br/>pasa el pedido cifrado, no lo lee"]
  end
  subgraph B["PC B (opensoma)"]
    direction TB
    B3["Vínculo con el puente<br/>meetProblem · allowedRemote"]
    B2["Proceso principal<br/>onMeet"]
    B1["Pantalla (panel)<br/>aviso de llamada · charla"]
    B4["Servidor del panel<br/>/api/meet/answer"]
    B5["Motor<br/>board/meet-answer.mjs"]
    B3 --> B2 -->|"IPC: studio:meet"| B1
    B1 -->|"si nadie atiende"| B4 --> B5
  end
  C["Celular (app)<br/>meet/index · meet/[office]<br/>lib/meet.ts · lib/api.ts"]
  A3 <-->|"WebSocket (wss)"| P1
  P1 <-->|"WebSocket (wss)"| B3
  C -->|"HTTPS: POST y GET /api/meet"| P1
```

Lo mismo, sin colores, para leerlo en cualquier lado:

```
 PC A                               PUENTE                            PC B
┌─────────────────────────┐      ┌───────────────┐      ┌──────────────────────────────┐
│ Pantalla (panel)        │      │ Cloudflare    │      │ Vínculo con el puente        │
│  MeetProvider, MeetChat │      │ Worker        │      │  desktop/lib/mobile.cjs      │
│  lib/meet/*             │      │               │      │  · lista cerrada (meetProblem)│
│        │ IPC            │      │ pasa el pedido│      │  · descifra (e2e.cjs)        │
│ Proceso principal       │      │ cifrado; no   │      │        │ onMeet              │
│  main.cjs               │      │ lo puede leer │      │ Proceso principal (main.cjs) │
│        │                │ wss  │               │ wss  │        │ IPC studio:meet     │
│ Vínculo con el puente ──┼─────►│               ├─────►│ Pantalla (panel)             │
│  mobile.cjs + e2e.cjs   │◄─────┤               │◄─────┤  aviso de llamada, charla    │
└─────────────────────────┘      └───────▲───────┘      │        │ si nadie atiende    │
                                         │ HTTPS        │ Servidor del panel           │
                                 ┌───────┴───────┐      │  /api/meet/answer            │
                                 │ Celular (app) │      │        │                     │
                                 │ POST /api/meet│      │ Motor: board/meet-answer.mjs │
                                 │ GET  /api/meet│      │  (tablero, sesiones, IA)     │
                                 └───────────────┘      └──────────────────────────────┘
```

## Qué se usa (protocolos y librerías)

No se sumó ninguna librería para Meet: se arma con lo que ya trae la plataforma (WebSocket, MediaRecorder, IPC de
Electron) y con lo que opensoma ya tenía (el puente y el cifrado con `tweetnacl`).

| Para | Qué se usa | Dónde |
|------|------------|-------|
| La línea en vivo entre cada PC y el puente | **WebSocket** seguro (`wss`), el de Node (`globalThis.WebSocket`) | `desktop/lib/mobile.cjs` |
| El puente | **Cloudflare Workers** con un **Durable Object** por PC (con hibernación de WebSocket) | `mobile/bridge/src/index.js` |
| Los pedidos del celular | **HTTPS** (`fetch`) al puente, que los pasa a la PC por su WebSocket | `mobile/app/src/lib/api.ts` |
| Que el puente no pueda leer nada | **Cifrado de punta a punta** con la librería **`tweetnacl`** (`nacl.box`: claves X25519 y cifrado XSalsa20-Poly1305), la misma en la PC y en el celular | `desktop/lib/e2e.cjs`, `mobile/app/src/lib/e2e.ts` |
| De la PC a su pantalla | **IPC de Electron** (`ipcMain`, `ipcRenderer`, `contextBridge`) | `desktop/main.cjs`, `desktop/preload.cjs` |
| Grabar un mensaje de voz | **MediaRecorder** del navegador con el códec **Opus** (24 kbps, contenedor WebM u Ogg) y `getUserMedia` para el micrófono | `panel/src/components/office/MeetChat.tsx` (`useRecorder`) |
| Escuchar un mensaje de voz | El `Audio` del navegador, con el audio en una dirección `data:` y un reproductor propio (botón, barra y tiempo) | `MeetChat.tsx` (`VoiceNote`) |
| Saber si el micrófono capta algo | **Web Audio** (`AnalyserNode`): el nivel se ve al grabar, y un mensaje mudo no se manda | `MeetChat.tsx` (`useRecorder`) |
| El estado de la llamada | Un **reductor puro** (sin React), con sus pruebas | `panel/src/lib/meet/state.ts` |
| El Vos que contesta solo | El motor: el tablero del proyecto y, si hace falta, un paso de **solo lectura** con la herramienta de IA por defecto de esa PC | `engine/src/board/meet-answer.mjs` |
| Dictar en el celular | El reconocimiento de voz que la app ya tenía (`VoiceButton`) | `mobile/app/src/components/voice.tsx` |

## Los mensajes

Cada mensaje es un objeto chico (`MeetWire`, en `panel/src/lib/meet/state.ts`) que siempre dice de qué tipo es y a qué
llamada pertenece. El id de la llamada lo inventa quien llama.

| `tipo` | Qué significa | Qué lleva además |
|--------|---------------|------------------|
| `ring` | Te estoy llamando | `proyecto`, `aspecto` (cómo está vestido el Vos de quien llama) |
| `accept` | Atendí | — |
| `busy` | No puedo atender (corté, o ya estoy en otra llamada) | — |
| `say` | Un mensaje de texto | `texto` (hasta 2000 letras) |
| `voice` | Un mensaje de voz | `audio` (base64, hasta 420.000 letras), `mime`, `segundos` |
| `auto` | Un mensaje que escribió el Vos solo, sin una persona | `texto` |
| `end` | Corté la llamada | — |
| `typing` | Estoy escribiendo (solo el aviso: **no** viaja lo que se escribe) | — |
| `recording` | Estoy grabando un mensaje de voz | — |
| `idle` | Dejé de escribir o de grabar | — |
| `file` | Un pedazo de un archivo | `archivo` (de cuál es), `nombre`, `datos` (base64, hasta 240.000 letras), `parte`, `partes`, `tamano` |

### La lista cerrada

`meetProblem(body)` en `desktop/lib/mobile.cjs` dice si un mensaje puede pasar. Lo usa la PC que manda y la que
recibe. Deja pasar **solo**:

- uno de esos once tipos;
- un id de llamada con forma conocida (letras, números y guiones, de 6 a 48);
- un texto de hasta 2000 letras (obligatorio en `say` y `auto`);
- en `voice`: audio en base64 de hasta 420.000 letras, de tipo `audio/webm`, `audio/ogg` o `audio/mp4`, y cuánto dura
  (hasta 120 segundos). En cualquier otro tipo, nada de audio;
- el nombre del proyecto (hasta 120 letras) y el aspecto del Vos (hasta 12 palabras o colores cortos).

- en `file`: un nombre **sin carpetas** y con una extensión conocida (md, txt, json, yaml, yml, xml, csv, pdf, png, jpg, jpeg, proto, graphql, sql, wsdl, xsd, docx, xlsx, log), hasta 32
  pedazos de hasta 240.000 letras en base64, y un archivo de hasta 4 MB. Nada que se ejecute (ni `.exe`, ni `.js`,
  ni `.html`), y ningún otro tipo de mensaje puede traer esos datos.

Los tres avisos (`typing`, `recording`, `idle`) no llevan nada más que el tipo y la llamada: si traen un texto o un
audio, se rechazan. Cualquier otro campo se rechaza. No pasan rutas, archivos ni HTML.

### Quién puede usar la línea

| Quién pide | Qué puede | Dónde se decide |
|------------|-----------|-----------------|
| Otra PC (de la cuenta o de la organización) | `POST /api/meet`, con el permiso de **mirar** | `allowedRemote()` |
| Otra PC | `GET /api/meet` → **no** (es solo para el celular) | `allowedRemote()` |
| Un celular vinculado a esa PC | `POST /api/meet` y `GET /api/meet` | `allowed()` |

Como todo lo que pasa por el puente, un dispositivo que tiene clave no puede pedir sin cifrar.

## Cómo viaja una llamada entre dos PCs

```mermaid
sequenceDiagram
  participant PA as Pantalla A
  participant MA as opensoma A
  participant P as Puente
  participant MB as opensoma B
  participant PB as Pantalla B
  PA->>MA: studio:meet-enviar { ring }
  MA->>P: pedido cifrado → POST /api/meet
  P->>MB: (por su WebSocket)
  MB->>MB: descifra · allowedRemote · meetProblem
  MB->>PB: studio:meet { de, mensaje }
  MB-->>P: 200
  P-->>MA: 200
  Note over PB: suena: aviso de llamada entrante
  PB->>MB: studio:meet-enviar { accept }
  MB->>P: POST /api/meet (hacia A)
  P->>MA: ...
  MA->>PA: studio:meet { accept }
  Note over PA,PB: en la llamada: say / voice van igual, en los dos sentidos
  PA->>MA: { end }
  MA->>P: ...
  P->>MB: ...
  MB->>PB: { end } → se cierra la charla
```

Paso a paso:

1. **La pantalla manda.** `sendMeet(pc, wire)` (`panel/src/lib/meet/line.ts`) llama a `window.studio.meet.enviar`,
   que es el IPC `studio:meet-enviar`.
2. **opensoma lo pasa al puente.** `desktop/main.cjs` usa `mobile.floorRequest` (el mismo camino de cualquier pedido
   entre PCs): lo cifra para la otra PC y lo manda como un pedido `POST /api/meet`.
3. **El puente lo entrega.** Busca la PC de destino y se lo pasa por su WebSocket. No puede leerlo.
4. **La otra PC lo revisa.** `desktop/lib/mobile.cjs` lo descifra, mira que esté permitido (`allowedRemote`, que llama
   a `meetProblem`) y, en vez de pasarlo al panel, llama a `onMeet`.
5. **Llega a la pantalla.** `onMeet` (en `main.cjs`) lo manda a la ventana del proyecto con el IPC `studio:meet`; el
   panel lo recibe con `onMeet()` de `line.ts`. Si esa PC no tiene el proyecto abierto, contesta 503 y quien llama ve
   que no se pudo.
6. **La respuesta vuelve por el mismo camino**, al revés. La PC que recibe sabe a cuál contestarle porque el puente le
   dice el **nombre** de quien mandó.

### Los tiempos

| Qué | Cuánto | Dónde |
|-----|--------|-------|
| Suena una llamada que entra | 30 s; después se avisa que no atendieron | `MEET_RING_IN_MS` en `state.ts` |
| Se espera a que atiendan | 45 s | `MEET_RING_OUT_MS` |
| El Vos atiende solo, si la oficina contesta sola | a los 15 s de sonar | `MEET_AUTO_AFTER_MS` |
| Un mensaje de voz | hasta 90 s | `MAX_SECONDS` en `MeetChat.tsx` |

| «Está escribiendo» / «está grabando»: cada cuánto se repite el aviso | 3 s (a un celular, 10 s) | `MEET_DOING_EVERY_MS` en `use-meet.ts` |
| Cuánto vale ese aviso si no se repite | 7 s (20 s si viene de un celular) | `MEET_DOING_LASTS_MS` |

Una llamada atendida **no se corta sola**: dura hasta que alguno aprieta **Cortar**.

### «Está escribiendo» y «está grabando»

Mientras escribís en la charla, tu PC le manda a la otra un `typing` cada tanto (`activity` en `use-meet.ts`); mientras
grabás un mensaje de voz, un `recording`. La otra PC lo guarda en `call.peerDoing` y la charla lo muestra: un globo con
renglones que se van llenando si escribe, o un micrófono con su onda si graba. Se apaga cuando llega el mensaje, cuando
llega un `idle` (borró lo que escribía, descartó la grabación) o cuando pasan unos segundos sin que el aviso se repita
(se cerró la ventana, se cortó la conexión). Cuando el **Vos contesta solo**, manda `typing` mientras arma la respuesta:
quien pregunta ve que le están contestando. En el celular se ve lo mismo, y el celular también avisa cuando escribe.

### Mandar un archivo

Para pasarle a otra oficina un contrato o un documento, **una persona** lo elige con el clip de la charla. Viaja por
la misma línea cifrada, partido en pedazos (cada uno entra en un mensaje):

1. La pantalla lee el archivo, lo pasa a base64 y revisa el tipo y el tamaño (`meetFileProblem` en `state.ts`).
2. El reductor arma un `file` por pedazo (`MEET_FILE_CHUNK`); `use-meet.ts` los manda **de a uno y en orden** (son
   pesados: no salen todos juntos). Si un pedazo no llega, el resto no se manda y el mensaje queda como no enviado.
3. La otra PC revisa cada pedazo con `meetProblem` y la pantalla los va juntando en el mensaje (`file.parts`), lleguen
   en el orden que lleguen. Mientras tanto la charla muestra «recibiendo 2 de 4».
4. Con el último queda entero (`file.data`) y aparece el botón **Guardar**: la persona elige dónde. **Nunca se guarda
   solo** ni se abre dentro de la app, y no toca el proyecto.

Dos límites puestos a propósito: **el Vos no manda archivos** (si le piden uno y no hay nadie, contesta con lo que
dice el archivo o avisa que lo manda la persona cuando vuelva: si no, cualquier PC con permiso de mirar podría sacar
archivos del proyecto con solo pedirlos), y **al celular no se le mandan** (`meetToPhone` los rechaza).

## El celular en la misma línea

El celular llama a una de sus PCs por la **misma línea y con los mismos mensajes**. La diferencia es cómo recibe: el
celular no tiene una conexión abierta por la que la PC le pueda escribir, así que **pasa a buscar** lo que la PC le
dejó dicho.

```mermaid
sequenceDiagram
  participant C as Celular
  participant P as Puente
  participant M as opensoma (PC)
  participant S as Pantalla de la PC
  C->>P: POST /api/meet { ring } (cifrado)
  P->>M: por su WebSocket
  M->>S: studio:meet { de, celular, mensaje }
  Note over S: suena como cualquier llamada; atiende quien esté o, a los 15 s, el Vos
  S->>M: studio:meet-enviar a «celular:ID» { accept }, { auto: saludo }
  M->>M: meetToPhone → queda en el buzón de ese celular
  loop cada 1,5 s, con la charla abierta
    C->>P: GET /api/meet
    P->>M: ...
    M-->>C: { items: [accept, auto] } (y se vacía el buzón)
  end
  C->>P: POST /api/meet { say: "¿Cómo vienen?" }
  P->>M: ...
  M->>S: studio:meet
  S->>S: el Vos arma la respuesta (/api/meet/answer)
  S->>M: { auto: respuesta }
  C->>P: GET /api/meet → la respuesta
```

- **Mandar:** `sendMeet(link, wire)` en `mobile/app/src/lib/meet.ts` → `request(link, 'POST', '/api/meet', …)`.
- **Recibir:** `takeMeet(link)` → `GET /api/meet`, cada 1,5 s mientras la pantalla de la llamada está abierta. La PC
  devuelve lo que juntó para ese celular y lo borra (`meetOutbox` y `meetTake` en `desktop/lib/mobile.cjs`). El buzón
  guarda hasta 60 mensajes y tres minutos; lo más viejo se pierde.
- **De la PC al celular:** la pantalla de la PC le contesta a `celular:<id>`; `main.cjs` lo reconoce y, en vez de ir
  al puente, lo deja en el buzón (`mobile.meetToPhone`).
- **Quién atiende:** la llamada del celular **suena en la PC igual que la de otra PC**: aparece el aviso para
  atender o no atender, y en la Oficina se ve la llamada entrante. Si nadie atiende y esa oficina contesta sola
  (viene así), a los 15 segundos atiende su Vos y se queda en la llamada hasta que alguien corta. (Antes el Vos
  atendía en el momento: en la PC no llegaba a verse la llamada y, en el juego, el Vos subía a la sala, contestaba y
  se iba.)
- **Qué pasa con la charla** en el celular lo dice `meetApply` (función pura): `accept` → en la llamada; `busy` → no
  atendieron; `end` → cortaron; `say`, `auto` y `voice` → un globo más.
- **Al salir** de la pantalla o tocar **Cortar**, el celular manda `end`.

**Límites del celular hoy:** escribe y **dicta** (hablás y queda escrito); no graba mensajes de voz. Si de la PC le
llega uno, avisa cuánto dura y que se escucha en la PC: la app todavía no trae con qué reproducir audio.

## El Vos que contesta solo

Cuando llaman a una oficina y no hay nadie, atiende su Vos. La pantalla de esa PC (`use-meet.ts`) hace esto:

1. **Atiende** (`takeCall`): manda `accept` y un saludo como `auto`. La llamada queda marcada `auto`.
2. **Cada pregunta** que llega (`say`) se la pasa a `answerAlone`, que pide la respuesta a `POST /api/meet/answer` (del
   panel de esa misma PC) y la manda como `auto`. Las preguntas se contestan de a una, en orden.
3. Si llega un **mensaje de voz**, el Vos avisa que solo no lo puede escuchar y pide que se lo escriban.
4. Si la persona de esa PC **escribe**, la llamada deja de ser `auto`, pero el Vos **sigue contestando** lo que pregunta
   la otra punta. Lo mismo si la atendió la persona: con el interruptor prendido, cada `say` que llega lo contesta el
   Vos (`vosAnswers` en `use-meet.ts`), porque es el agente con el contexto de la oficina; la persona habla igual y en
   la charla contestan los dos. Lo que manda un Vos de allá (`auto`) no se contesta (dos Vos no se hablan sin fin), y
   el aviso de «no puedo escuchar un mensaje de voz» va solo en una llamada `auto` (si hay alguien, lo escucha).

La respuesta la arma el motor, `answerMeet` en `engine/src/board/meet-answer.mjs`:

- **Si preguntan cómo viene el trabajo** («¿cómo vienen?», «¿en qué está cada tarea?», «¿hay algo frenado?»), contesta
  con el **tablero del proyecto** y las sesiones de esa PC. **No usa IA**: es al instante y no gasta nada.
- **Si preguntan otra cosa**, corre un paso de **solo lectura** con la herramienta de IA por defecto de esa PC (o la
  del rol que reparte los pedidos del equipo). Ese paso tiene como contexto el tablero, las sesiones, las tareas y los
  archivos del proyecto, y no puede cambiar nada.
- **Si no lo sabe**, lo dice: «Eso no lo sé con lo que tengo acá: lo contesta la persona de esta oficina cuando
  vuelva». No inventa.

Se prende y se apaga con el mismo interruptor de los pedidos entre oficinas (**Pisos → Pedidos entre oficinas**), por
PC y por proyecto. `/api/meet/answer` lo puede pedir solo la pantalla de esa PC: no está en la lista del celular ni en
la de otra PC.

## La llamada en la pantalla (panel)

```
panel/src/lib/meet/
  state.ts      qué pasa con la llamada: meetReduce(estado, evento) → [estado nuevo, qué mandar]. Puro, con pruebas.
  line.ts       mandar y recibir por window.studio.meet (sendMeet, onMeet, meetAvailable)
  use-meet.ts   une todo: el reductor, la línea, los relojes, el Vos que contesta solo y el juego de la Oficina
panel/src/components/meet/MeetProvider.tsx   arriba de todas las pantallas: el aviso de llamada entrante,
                                             el de «Llamando…» y la charla
panel/src/components/office/MeetChat.tsx     la ventanita de la charla: mensajes (los tuyos a la derecha en azul, los
                                             de la otra oficina a la izquierda con su color), «está escribiendo» y
                                             «está grabando», grabar y escuchar mensajes de voz, mandar un
                                             archivo (el clip) y guardar el que te mandan. Se estira, se
                                             maximiza y se minimiza (MeetPill); se ilumina al llegar un mensaje
panel/src/components/office/StartCall.tsx    la pantallita para elegir a quién llamar (botón «Videollamada»)
panel/src/app/api/meet/answer/route.ts       la respuesta del Vos (llama al motor con engineCall)
```

- `MeetProvider` está en el `layout` de la app: **la llamada suena estés en la pantalla que estés**.
- El reductor no manda nada por sí mismo: devuelve la lista de mensajes a mandar y `use-meet.ts` los manda. Por eso se
  prueba sin red (`panel/src/lib/test/meet.test.mjs`).
- Si está abierta la **Oficina**, la llamada también se ve en el juego: Vos va a la sala de reuniones y la pantalla de
  la sala muestra la videollamada ([16 · La Oficina](16-oficina.md)).

## Dónde está cada cosa

| Parte | Archivo | Qué hace |
|-------|---------|----------|
| PC | `desktop/lib/mobile.cjs` | `meetProblem` (lista cerrada), `allowed()` y `allowedRemote()`, la ruta `/api/meet`, el buzón del celular (`meetOutbox`, `meetTake`, `meetToPhone`) |
| PC | `desktop/main.cjs` | `onMeet` → IPC `studio:meet`; IPC `studio:meet-enviar` (a otra PC por el puente, o al buzón de un celular) |
| PC | `desktop/preload.cjs` | `window.studio.meet` (`enviar`, `alRecibir`) |
| PC | `desktop/lib/e2e.cjs` | El cifrado de punta a punta |
| Puente | `mobile/bridge/src/index.js` | Pasa el pedido a la PC por su WebSocket (no sabe nada de Meet) |
| Panel | `panel/src/lib/meet/` | El estado, la línea y el gancho de la llamada |
| Panel | `panel/src/components/meet/MeetProvider.tsx`, `components/office/MeetChat.tsx`, `StartCall.tsx` | Lo que se ve |
| Panel | `panel/src/app/api/meet/answer/route.ts` | Pedirle la respuesta al Vos |
| Motor | `engine/src/board/meet-answer.mjs` | La respuesta del Vos (`answerMeet`, `canAnswerMeet`) |
| Celular | `mobile/app/src/lib/meet.ts` | `sendMeet`, `takeMeet`, `meetApply` |
| Celular | `mobile/app/src/app/meet/index.tsx`, `meet/[office].tsx` | Tus PCs y la llamada con una |
| Pruebas | `desktop/test/mobile.test.cjs`, `panel/src/lib/test/meet.test.mjs`, `engine/test/meet-answer.test.mjs` | La lista cerrada y el celular; el reductor; el Vos |

## Lo que falta

- **Audio y video en vivo.** Hoy la «videollamada» es texto y mensajes de voz; la cámara que se ve es el Vos dibujado.
  Para hablar de verdad hace falta **WebRTC**: esta misma línea serviría para que las dos PCs se pongan de acuerdo
  (señalización), y el audio y el video irían directo entre ellas.
- **Mensajes de voz en el celular.** Falta sumar a la app con qué grabar y reproducir audio.
- **Archivos más grandes.** Hoy hasta 4 MB, y lo recibido vive en la memoria de la pantalla hasta que se corta.
- **Guardar la charla.** Lo que se dijo vive mientras dura la llamada; al cortar, no queda.
- **Probar con equipos de verdad**: dos PCs y un celular.
