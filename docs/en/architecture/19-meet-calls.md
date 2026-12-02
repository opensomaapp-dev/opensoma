# 19 · Meet: calls between offices

**Meet** is how the offices of a project talk to each other: one PC calls another, or the phone calls one of its PCs.
You call, the other side answers, you write messages, send voice messages and files, and hang up. If nobody is there on the other
side, that office's **You** (the "Vos" character) answers and replies alone, with what that office knows.

This document explains how it is built: the path each message takes, the parts involved, what is used and where the
code is.

> **Status:** calling, text, voice messages and files (between PCs). There is no live audio or video (see [What is missing](#what-is-missing)).
> The line is covered by automated tests and was tried with a simulated PC; **it still has to be tested between two
> real PCs and with a real phone**.

## The idea, in a few lines

- A call **does not go through the repository** or the project board. It used to (it was written to the board and
  shared with git): it took a while to arrive. Now it travels over the **direct line**: the live connection every PC
  already keeps open with the bridge.
- Everything is **end-to-end encrypted**: the bridge forwards the message but cannot read it.
- The receiving PC does **not** hand the message to the panel server or touch any file: it gives it to the screen,
  which is the one that knows whether somebody is there and which call it is in.
- Only what is on a **closed list** gets through (eleven message types). Both the sender and the receiver check it.

## The drawing

```mermaid
flowchart LR
  subgraph A["PC A (opensoma)"]
    direction TB
    A1["Screen (panel)<br/>MeetProvider · MeetChat<br/>use-meet · state · line"]
    A2["Main process<br/>main.cjs · preload.cjs"]
    A3["Link to the bridge<br/>lib/mobile.cjs · lib/e2e.cjs"]
    A1 <-->|"IPC: studio:meet-enviar / studio:meet"| A2
    A2 <--> A3
  end
  subgraph P["Bridge (Cloudflare Worker)"]
    P1["One Durable Object per PC<br/>forwards the encrypted request, cannot read it"]
  end
  subgraph B["PC B (opensoma)"]
    direction TB
    B3["Link to the bridge<br/>meetProblem · allowedRemote"]
    B2["Main process<br/>onMeet"]
    B1["Screen (panel)<br/>incoming call notice · chat"]
    B4["Panel server<br/>/api/meet/answer"]
    B5["Engine<br/>board/meet-answer.mjs"]
    B3 --> B2 -->|"IPC: studio:meet"| B1
    B1 -->|"if nobody answers"| B4 --> B5
  end
  C["Phone (app)<br/>meet/index · meet/[office]<br/>lib/meet.ts · lib/api.ts"]
  A3 <-->|"WebSocket (wss)"| P1
  P1 <-->|"WebSocket (wss)"| B3
  C -->|"HTTPS: POST and GET /api/meet"| P1
```

The same, in plain text, readable anywhere:

```
 PC A                               BRIDGE                            PC B
┌─────────────────────────┐      ┌───────────────┐      ┌──────────────────────────────┐
│ Screen (panel)          │      │ Cloudflare    │      │ Link to the bridge           │
│  MeetProvider, MeetChat │      │ Worker        │      │  desktop/lib/mobile.cjs      │
│  lib/meet/*             │      │               │      │  · closed list (meetProblem) │
│        │ IPC            │      │ forwards the  │      │  · decrypts (e2e.cjs)        │
│ Main process            │      │ encrypted     │      │        │ onMeet              │
│  main.cjs               │      │ request; it   │      │ Main process (main.cjs)      │
│        │                │ wss  │ cannot read it│ wss  │        │ IPC studio:meet     │
│ Link to the bridge ─────┼─────►│               ├─────►│ Screen (panel)               │
│  mobile.cjs + e2e.cjs   │◄─────┤               │◄─────┤  incoming call notice, chat  │
└─────────────────────────┘      └───────▲───────┘      │        │ if nobody answers   │
                                         │ HTTPS        │ Panel server                 │
                                 ┌───────┴───────┐      │  /api/meet/answer            │
                                 │ Phone (app)   │      │        │                     │
                                 │ POST /api/meet│      │ Engine: board/meet-answer.mjs│
                                 │ GET  /api/meet│      │  (board, sessions, AI)       │
                                 └───────────────┘      └──────────────────────────────┘
```

## What is used (protocols and libraries)

No library was added for Meet: it is built with what the platform already provides (WebSocket, MediaRecorder, Electron
IPC) and with what opensoma already had (the bridge and the encryption with `tweetnacl`).

| For | What is used | Where |
|-----|--------------|-------|
| The live line between each PC and the bridge | Secure **WebSocket** (`wss`), Node's own (`globalThis.WebSocket`) | `desktop/lib/mobile.cjs` |
| The bridge | **Cloudflare Workers** with one **Durable Object** per PC (with WebSocket hibernation) | `mobile/bridge/src/index.js` |
| The phone's requests | **HTTPS** (`fetch`) to the bridge, which forwards them to the PC over its WebSocket | `mobile/app/src/lib/api.ts` |
| So the bridge cannot read anything | **End-to-end encryption** with the **`tweetnacl`** library (`nacl.box`: X25519 keys and XSalsa20-Poly1305), the same on the PC and on the phone | `desktop/lib/e2e.cjs`, `mobile/app/src/lib/e2e.ts` |
| From the PC to its screen | **Electron IPC** (`ipcMain`, `ipcRenderer`, `contextBridge`) | `desktop/main.cjs`, `desktop/preload.cjs` |
| Recording a voice message | The browser's **MediaRecorder** with the **Opus** codec (24 kbps, WebM or Ogg container) and `getUserMedia` for the microphone | `panel/src/components/office/MeetChat.tsx` (`useRecorder`) |
| Playing a voice message | The browser's `Audio`, with the audio in a `data:` address and its own player (button, bar and time) | `MeetChat.tsx` (`VoiceNote`) |
| Knowing whether the microphone picks up anything | **Web Audio** (`AnalyserNode`): the level shows while recording, and a silent message is not sent | `MeetChat.tsx` (`useRecorder`) |
| The state of the call | A **pure reducer** (no React), with its tests | `panel/src/lib/meet/state.ts` |
| The You that answers alone | The engine: the project board and, if needed, a **read-only** step with that PC's default AI tool | `engine/src/board/meet-answer.mjs` |
| Dictating on the phone | The speech recognition the app already had (`VoiceButton`) | `mobile/app/src/components/voice.tsx` |

## The messages

Each message is a small object (`MeetWire`, in `panel/src/lib/meet/state.ts`) that always says its type and which call
it belongs to. The call id is made up by the caller. Field names are in Spanish, as in the code.

| `tipo` | Meaning | What else it carries |
|--------|---------|----------------------|
| `ring` | I am calling you | `proyecto`, `aspecto` (how the caller's You is dressed) |
| `accept` | I answered | — |
| `busy` | I cannot answer (I declined, or I am in another call) | — |
| `say` | A text message | `texto` (up to 2000 characters) |
| `voice` | A voice message | `audio` (base64, up to 420,000 characters), `mime`, `segundos` |
| `auto` | A message the You wrote alone, without a person | `texto` |
| `end` | I hung up | — |
| `typing` | I am typing (only the notice: what is being typed does **not** travel) | — |
| `recording` | I am recording a voice message | — |
| `idle` | I stopped typing or recording | — |
| `file` | One piece of a file | `archivo` (which file), `nombre`, `datos` (base64, up to 240,000 characters), `parte`, `partes`, `tamano` |

### The closed list

`meetProblem(body)` in `desktop/lib/mobile.cjs` says whether a message may pass. Both the sending and the receiving PC
use it. It lets through **only**:

- one of those eleven types;
- a call id of a known shape (letters, digits and hyphens, 6 to 48);
- a text of up to 2000 characters (required in `say` and `auto`);
- in `voice`: base64 audio of up to 420,000 characters, of type `audio/webm`, `audio/ogg` or `audio/mp4`, and how long
  it lasts (up to 120 seconds). In any other type, no audio at all;
- the project name (up to 120 characters) and the look of the You (up to 12 short words or colours).

- in `file`: a name **without folders** and with a known extension (md, txt, json, yaml, yml, xml, csv, pdf, png, jpg, jpeg, proto, graphql, sql, wsdl, xsd, docx, xlsx, log), up to 32
  pieces of up to 240,000 base64 characters, and a file of up to 4 MB. Nothing that runs (no `.exe`, `.js` or
  `.html`), and no other message type may carry those fields.

The three notices (`typing`, `recording`, `idle`) carry nothing but the type and the call: if they bring a text or an
audio, they are rejected. Any other field is rejected. No paths, files or HTML get through.

### Who may use the line

| Who asks | What it may do | Where it is decided |
|----------|----------------|---------------------|
| Another PC (of the account or the organization) | `POST /api/meet`, with the **mirar** (look) permission | `allowedRemote()` |
| Another PC | `GET /api/meet` → **no** (it is only for the phone) | `allowedRemote()` |
| A phone linked to that PC | `POST /api/meet` and `GET /api/meet` | `allowed()` |

As with everything that goes through the bridge, a device that has a key cannot ask unencrypted.

## How a call travels between two PCs

```mermaid
sequenceDiagram
  participant PA as Screen A
  participant MA as opensoma A
  participant P as Bridge
  participant MB as opensoma B
  participant PB as Screen B
  PA->>MA: studio:meet-enviar { ring }
  MA->>P: encrypted request → POST /api/meet
  P->>MB: (over its WebSocket)
  MB->>MB: decrypts · allowedRemote · meetProblem
  MB->>PB: studio:meet { de, mensaje }
  MB-->>P: 200
  P-->>MA: 200
  Note over PB: it rings: incoming call notice
  PB->>MB: studio:meet-enviar { accept }
  MB->>P: POST /api/meet (towards A)
  P->>MA: ...
  MA->>PA: studio:meet { accept }
  Note over PA,PB: in the call: say / voice travel the same way, both directions
  PA->>MA: { end }
  MA->>P: ...
  P->>MB: ...
  MB->>PB: { end } → the chat closes
```

Step by step:

1. **The screen sends.** `sendMeet(pc, wire)` (`panel/src/lib/meet/line.ts`) calls `window.studio.meet.enviar`, which
   is the `studio:meet-enviar` IPC.
2. **opensoma hands it to the bridge.** `desktop/main.cjs` uses `mobile.floorRequest` (the same path as any request
   between PCs): it encrypts it for the other PC and sends it as a `POST /api/meet` request.
3. **The bridge delivers it.** It finds the target PC and passes it over its WebSocket. It cannot read it.
4. **The other PC checks it.** `desktop/lib/mobile.cjs` decrypts it, checks it is allowed (`allowedRemote`, which calls
   `meetProblem`) and, instead of passing it to the panel, calls `onMeet`.
5. **It reaches the screen.** `onMeet` (in `main.cjs`) sends it to the project window with the `studio:meet` IPC; the
   panel receives it with `onMeet()` from `line.ts`. If that PC does not have the project open, it answers 503 and the
   caller sees it could not be done.
6. **The answer comes back the same way**, reversed. The receiving PC knows which one to answer because the bridge
   tells it the **name** of the sender.

### Timings

| What | How long | Where |
|------|----------|-------|
| An incoming call rings | 30 s; then the caller is told nobody answered | `MEET_RING_IN_MS` in `state.ts` |
| Waiting for the other side to answer | 45 s | `MEET_RING_OUT_MS` |
| The You answers alone, if the office answers alone | after 15 s of ringing | `MEET_AUTO_AFTER_MS` |
| A voice message | up to 90 s | `MAX_SECONDS` in `MeetChat.tsx` |

| "Is typing" / "is recording": how often the notice is repeated | 3 s (to a phone, 10 s) | `MEET_DOING_EVERY_MS` in `use-meet.ts` |
| How long that notice lasts if it is not repeated | 7 s (20 s if it comes from a phone) | `MEET_DOING_LASTS_MS` |

An answered call **never ends by itself**: it lasts until one of the two presses **Cortar** (hang up).

### "Is typing" and "is recording"

While you type in the chat, your PC sends the other one a `typing` every so often (`activity` in `use-meet.ts`); while
you record a voice message, a `recording`. The other PC keeps it in `call.peerDoing` and the chat shows it: a bubble
with lines filling up if they type, or a microphone with its wave if they record. It goes off when the message arrives,
when an `idle` arrives (they deleted what they were typing, discarded the recording) or when a few seconds pass without
the notice being repeated (the window was closed, the connection dropped). When the **You answers alone**, it sends
`typing` while it builds the answer: whoever asked sees they are being answered. The phone shows the same, and the
phone also tells when it is typing.

### Sending a file

To hand another office a contract or a document, **a person** picks it with the paperclip in the chat. It travels over
the same encrypted line, split into pieces (each fits in one message):

1. The screen reads the file, turns it into base64 and checks type and size (`meetFileProblem` in `state.ts`).
2. The reducer builds one `file` per piece (`MEET_FILE_CHUNK`); `use-meet.ts` sends them **one at a time, in order**
   (they are heavy: they do not all go at once). If a piece does not arrive, the rest is not sent and the message is
   left as not sent.
3. The other PC checks each piece with `meetProblem` and the screen gathers them in the message (`file.parts`), in
   whatever order they arrive. Meanwhile the chat shows "receiving 2 of 4".
4. With the last one it is whole (`file.data`) and the **Guardar** (Save) button appears: the person chooses where.
   It is **never saved by itself** nor opened inside the app, and it does not touch the project.

Two limits set on purpose: **the You does not send files** (if it is asked for one and nobody is there, it answers
with what the file says or says the person will send it when they are back: otherwise any PC with the look permission
could pull files out of the project just by asking), and **files are not sent to the phone** (`meetToPhone` rejects
them).

## The phone on the same line

The phone calls one of its PCs over the **same line and with the same messages**. The difference is how it receives:
the phone has no open connection the PC could write to, so it **comes to collect** what the PC left for it.

```mermaid
sequenceDiagram
  participant C as Phone
  participant P as Bridge
  participant M as opensoma (PC)
  participant S as PC screen
  C->>P: POST /api/meet { ring } (encrypted)
  P->>M: over its WebSocket
  M->>S: studio:meet { de, celular, mensaje }
  Note over S: it rings like any call; whoever is there answers or, after 15 s, the You
  S->>M: studio:meet-enviar to «celular:ID» { accept }, { auto: greeting }
  M->>M: meetToPhone → kept in that phone's mailbox
  loop every 1.5 s, while the chat is open
    C->>P: GET /api/meet
    P->>M: ...
    M-->>C: { items: [accept, auto] } (and the mailbox is emptied)
  end
  C->>P: POST /api/meet { say: "¿Cómo vienen?" }
  P->>M: ...
  M->>S: studio:meet
  S->>S: the You builds the answer (/api/meet/answer)
  S->>M: { auto: answer }
  C->>P: GET /api/meet → the answer
```

- **Sending:** `sendMeet(link, wire)` in `mobile/app/src/lib/meet.ts` → `request(link, 'POST', '/api/meet', …)`.
- **Receiving:** `takeMeet(link)` → `GET /api/meet`, every 1.5 s while the call screen is open. The PC returns what it
  gathered for that phone and deletes it (`meetOutbox` and `meetTake` in `desktop/lib/mobile.cjs`). The mailbox keeps
  up to 60 messages and three minutes; older ones are lost.
- **From the PC to the phone:** the PC screen answers to `celular:<id>`; `main.cjs` recognizes it and, instead of
  going to the bridge, leaves it in the mailbox (`mobile.meetToPhone`).
- **Who answers:** a call from the phone **rings on the PC just like one from another PC**: the notice to answer or
  not appears, and the Office shows the incoming call. If nobody answers and that office answers alone (the
  default), after 15 seconds its You picks up and stays in the call until someone hangs up. (Before, the You picked
  up right away: the incoming call was never seen on the PC and, in the game, the You went up to the room, answered
  and left.)
- **What happens to the chat** on the phone is decided by `meetApply` (a pure function): `accept` → in the call;
  `busy` → nobody answered; `end` → they hung up; `say`, `auto` and `voice` → one more bubble.
- **On leaving** the screen or tapping **Cortar**, the phone sends `end`.

**Phone limits today:** it writes and **dictates** (you speak and it gets written); it does not record voice messages.
If one arrives from the PC, it says how long it is and that it can be played on the PC: the app does not yet include
anything to play audio.

## The You that answers alone

When an office is called and nobody is there, its You answers. That PC's screen (`use-meet.ts`) does this:

1. **It picks up** (`takeCall`): sends `accept` and a greeting as `auto`. The call is marked `auto`.
2. **Each question** that arrives (`say`) goes to `answerAlone`, which asks `POST /api/meet/answer` (on that same PC's
   panel) for the answer and sends it as `auto`. Questions are answered one at a time, in order.
3. If a **voice message** arrives, the You says it cannot listen to it alone and asks for it in writing.
4. If the person at that PC **writes**, the call stops being `auto`, but the You **keeps answering** what the other end
   asks. The same if the person answered: with the switch on, each `say` that arrives is answered by the You
   (`vosAnswers` in `use-meet.ts`), because it is the agent with the office's context; the person still talks and
   both answer in the chat. What a You over there sends (`auto`) is not answered (two Yous do not talk forever), and
   the "I cannot listen to a voice message" notice goes only in an `auto` call (if someone is there, they listen).

The answer is built by the engine, `answerMeet` in `engine/src/board/meet-answer.mjs`:

- **If they ask how the work is going** ("how is it going?", "where is each task?", "is anything stuck?"), it answers
  from the **project board** and that PC's sessions. **No AI is used**: it is instant and costs nothing.
- **If they ask something else**, it runs a **read-only** step with that PC's default AI tool (or the one of the role
  that dispatches the team's requests). That step has the board, the sessions, the tasks and the project files as
  context, and cannot change anything.
- **If it does not know**, it says so: "I don't know that with what I have here: the person of this office will
  answer when they are back". It does not make things up.

It is turned on and off with the same switch as requests between offices (**Pisos → Pedidos entre oficinas**), per PC
and per project. `/api/meet/answer` can only be called by that PC's own screen: it is not on the phone's list nor on
another PC's.

## The call on the screen (panel)

```
panel/src/lib/meet/
  state.ts      what happens to the call: meetReduce(state, event) → [new state, what to send]. Pure, with tests.
  line.ts       send and receive through window.studio.meet (sendMeet, onMeet, meetAvailable)
  use-meet.ts   ties it all: the reducer, the line, the timers, the You that answers alone and the Office game
panel/src/components/meet/MeetProvider.tsx   above every screen: the incoming call notice, the «Llamando…»
                                             (calling) one and the chat
panel/src/components/office/MeetChat.tsx     the chat window: messages (yours on the right in blue, the other
                                             office's on the left in its colour), "is typing" and "is recording",
                                             recording and playing voice messages, sending a file (the
                                             paperclip) and saving the one you get. It stretches, maximizes and
                                             minimizes (MeetPill); it lights up when a message arrives
panel/src/components/office/StartCall.tsx    the small screen to choose whom to call («Videollamada» button)
panel/src/app/api/meet/answer/route.ts       the You's answer (calls the engine with engineCall)
```

- `MeetProvider` is in the app `layout`: **the call rings whatever screen you are on**.
- The reducer sends nothing by itself: it returns the list of messages to send and `use-meet.ts` sends them. That is
  why it is tested without a network (`panel/src/lib/test/meet.test.mjs`).
- If the **Office** is open, the call also shows in the game: You goes to the meeting room and the room's screen shows
  the video call ([16 · The Office](16-office.md)).

## Where everything is

| Part | File | What it does |
|------|------|--------------|
| PC | `desktop/lib/mobile.cjs` | `meetProblem` (closed list), `allowed()` and `allowedRemote()`, the `/api/meet` route, the phone's mailbox (`meetOutbox`, `meetTake`, `meetToPhone`) |
| PC | `desktop/main.cjs` | `onMeet` → `studio:meet` IPC; `studio:meet-enviar` IPC (to another PC through the bridge, or to a phone's mailbox) |
| PC | `desktop/preload.cjs` | `window.studio.meet` (`enviar`, `alRecibir`) |
| PC | `desktop/lib/e2e.cjs` | End-to-end encryption |
| Bridge | `mobile/bridge/src/index.js` | Forwards the request to the PC over its WebSocket (knows nothing about Meet) |
| Panel | `panel/src/lib/meet/` | The state, the line and the hook of the call |
| Panel | `panel/src/components/meet/MeetProvider.tsx`, `components/office/MeetChat.tsx`, `StartCall.tsx` | What you see |
| Panel | `panel/src/app/api/meet/answer/route.ts` | Asking the You for the answer |
| Engine | `engine/src/board/meet-answer.mjs` | The You's answer (`answerMeet`, `canAnswerMeet`) |
| Phone | `mobile/app/src/lib/meet.ts` | `sendMeet`, `takeMeet`, `meetApply` |
| Phone | `mobile/app/src/app/meet/index.tsx`, `meet/[office].tsx` | Your PCs and the call with one |
| Tests | `desktop/test/mobile.test.cjs`, `panel/src/lib/test/meet.test.mjs`, `engine/test/meet-answer.test.mjs` | The closed list and the phone; the reducer; the You |

## What is missing

- **Live audio and video.** Today the "video call" is text and voice messages; the camera you see is the drawn You.
  Really talking needs **WebRTC**: this same line would serve for the two PCs to agree (signalling), and audio and
  video would go straight between them.
- **Voice messages on the phone.** The app still needs something to record and play audio.
- **Bigger files.** Today up to 4 MB, and what is received lives in the screen's memory until the call ends.
- **Keeping the chat.** What was said lives while the call lasts; after hanging up, nothing remains.
- **Testing with real devices**: two PCs and a phone.
