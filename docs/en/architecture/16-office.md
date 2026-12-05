# 16 · The Office

The Office is part of opensoma: a session's team drawn as a daytime office, in isometric view, where each agent is a
person. Each role is at its desk, they pass the task's tablet, raise their hand when they have a question for the
person and, when they ask for approval, wait seated in the meeting room with the work done (with Vos by the screen;
`openGate` gives them a seat with `room`, and if there is no room left they wait at the door). You also see the tool change (the agent leaves in the elevator
and comes back), the verification rack, the usage, progress and quality screens, the whiteboard with
one card per task, the kitchen where the team rests and the celebration at the end. The room grows with the team and, with a large team, it is laid out by
zones with a camera that follows the action. The layout is decided **when the session starts**, from the team, and does not change afterwards (`OfficeWorld.layout`): if parallel copies show up in the middle, the room stays the same — same columns, same width, board and door in place — and the new workstation takes the next spot (before, past 12 workstations the whole office was rebuilt by zones in front of whoever was watching).

How the person sees it: [guide · Screens](../guide/12-screens.md#the-office). How each thing that happens in a session looks:
[`office/FLOWS.md`](office/FLOWS.md). The design for large teams (zones, camera, minimap):
[`office/BIG-MAP.md`](office/BIG-MAP.md).

## How it is integrated

- **It reads the same as the session's screen**: `GET /api/runs`, `GET /api/runs/<id>?since=N` and
  `GET /api/observability`. What changes something uses **the same components and the same API as Sessions**: start a
  session (`NewRunForm`), «Cómo seguir» (How to continue: approve, answer, resume, stop, unblock: `GatePanel`,
  `PersonQuestions`, `RecoveryPanel`…) and the **chat with an agent** (`/api/runs/<id>/chat`). It has no actions of its
  own.
- **The game does not import opensoma's engine** (`engine/src/`): it has its own engine (`lib/office/engine.ts`), which
  reads the events of `events.jsonl` defensively (an unknown or incomplete event is ignored). That way a change in the
  session engine does not break the Office, and the Office never changes a session.
- **In the panel**: the screen is `src/app/(app)/office/page.tsx`; the menu (`Sidebar.tsx`), the bar's title
  (`AppShell.tsx`), the small window that appears on its own when a session starts (`OficinaFlotante`, in
  `AppShell.tsx`) and the «Ver en la Oficina» (See in the Office) button on a session's screen (`VerEnLaOficina`, in
  `RunLive.tsx`) use it like any other screen.
- **On the phone** it is not there: the game is only on the PC. From the phone you talk to each office through **Meet**
  (see below).
- **Other PCs (the floors)**: with opensoma and the opensoma account signed in, the **Piso** (Floor) selector watches the
  office of another PC of the account. `useOffice(source, floor)` reads the session with `leerPiso`
  (`src/lib/floors.ts`, which asks through `window.studio.pisos`), and that PC's list of sessions, usage and projects
  too. On another floor there is nothing that changes anything (`localRun` is `null`: without «Cómo seguir», console,
  chat, new session or «Ir a la sesión»). The screen accepts `?piso=<pc>&proyecto=<id>&run=<id>` (opensoma's home **Otros
  pisos**, Other floors, uses it).

## Where each thing is

**The game** — [`panel/src/lib/office/`](../../../panel/src/lib/office/). Without React or anything from the panel (not
even `@/…`).

| File | What it does |
|---------|----------|
| `engine.ts` | The game's engine: builds the office (`createWorld`) and the room according to the team (`layoutRoom`: workstations, zones, what goes on each wall; `layoutKitchen`: the kitchen), applies events (`applyEvent`), animates (`tick`), paths along the aisles (`route`), each zone's boards (`zoneBoards`, `zoneTasks`) and the pending questions and send-backs (`pendingLinks`). It also holds **the game's language**: what the game says in its own words (the agents' bubbles, the diary, the board, the wall screens, the camera alerts) is written in Spanish tagged with «L» (``L`Me pongo con ${task}` ``; `tl(text)` for a fixed text that arrives in a variable) and, with the app in English (`setGameLang`, called by `use-office.ts` with the panel's language), comes out translated with the `EN` dictionary (the key is the template with «{}» for each value). It lives inside `engine.ts` because the engine imports nothing. The test `test/lang.test.mjs` warns when a tagged text has no English and runs a whole session in English. What belongs **to the session** (the request, the task titles, what the agents write, the role names) is not translated: it goes as it was written; that is why the demo, a made-up session in Spanish, shows its content in Spanish. Texts already stored in the world do not change when the language changes. |
| `draw.ts` | Draws the office on a `<canvas>` (camera that fits the room, tilted walls, back to front) and says what is at a point (`hitOffice`). With code: the floor, the walls and what hangs on them (the board, the screens, the window with the sky of the current hour, the door, the elevator), the zones, the rack, the folders, the threads of what is pending and what the monitors show. The furniture and the people come from the art made in Blender (`people.ts`, `art/atlas-clara.ts`). While the art loads (or if it could not load) the empty room shows: the floor and the walls, without furniture or people. Each agent's workstation is a desk with three monitors and its chair (`drawLightDesk`); with a **pending question or return** between two team agents, each one's middle monitor shows the **video call** with the other (`drawMeet`). Who the call is with is decided by `deskCall`, using `pendingLinks`: only between team agents (what comes from the verification, from opensoma or from the person is not a call) |
| `sprites.ts` | What the room and the building share: `Art` (the art from `people.ts`), `loadLightArt()` (loads it only once), `frameOf` (which frame of a person's sheet to use according to what they do), `bossRow` (what You is doing) and `setMyVos` / `myVos` (this PC's You) |
| `people.ts` | The people you dress and the room's art: each one's look (`Look`, `defaultLook`, `resolveLook`), how their sheet is built (`personSheet`, `recolor`) and how a person and a piece of furniture are drawn (`person`, `lightPiece`). See «The room» |
| `camera.ts` | The camera: it zooms in and out and moves (drag, wheel, arrows), follows the action or the touched agent (`stepCam`, `interest`); the drawing, the touches and the terminals use it with `viewFor` (from `draw.ts`). The mode that follows an agent is called `"robot"` (the name from when the agents were robots) |
| `minimap.ts` | The minimap: the room in small, a dot per agent and the frame of what is seen |
| `source.ts` | Reads the session (live, replay or demo) and passes the events to the engine. If the session has not written its state yet (just launched), it waits and reads again (`waiting`). **Live keeps up to date**: the PC reads every 2 s; events are animated one at a time, but if they pile up the queue speeds up (`liveDelay`) and, past 12 waiting, the oldest are applied without animating; on opening a session that was already running only the last 8 s are animated (a just-launched one, from the start: you see You come in with the order). That way another PC's office, or the same one on the phone, shows what is happening now and not a few seconds ago |
| `stats.ts` | The session's observability (from `/api/observability`, read-only) summarized for the screens and the end of level (`levelResult`); in the demo, invented numbers |
| `demo.ts` | The demo: an invented session to show opensoma without a project (`demoRun`, 7 agents) and another with a large team (`demoBigRun`, about 50: the camera and the minimap). The tests use it too |
| `art/blender/oficina_clara.py` | The **furniture**, made in Blender with code (without opening its window): the desk with its three monitors, the chair, the filing cabinet, the plant, the bookshelf, the kitchen pieces, the meeting room, the vacuum and its dock, and the drone. It writes `art/blender/raw-clara/` (`<piece>.png` and `clara.json`). Usage: `blender --background --python src/lib/office/art/blender/oficina_clara.py` from `panel/` (`-- --solo escritorio,silla` for some) |
| `art/blender/persona.py` | The **people**: the mannequin that gets dressed, one strip per dressed body and one per hairstyle, in marker colours. It writes `art/blender/raw-personas/` (not in git: it is regenerated). Usage: `blender --background --python src/lib/office/art/blender/persona.py` from `panel/` |
| `art/blender/robot.py` | The **base parts** imported by `oficina_clara.py`, `persona.py` and `edificio.py`: the scene (the game's camera and light), the materials and the shapes (`caja`, `esfera`, `cono`, `vacio`, `texto`). It keeps that name because the first Office's robots were built there; it no longer builds any |
| `art/light.mjs` | Builds `art/atlas-clara.ts` from what `oficina_clara.py` and `persona.py` leave: `node src/lib/office/art/light.mjs` from `panel/`. |
| `art/atlas-clara.ts` | Generated: the furniture (cropped, with the floor point it is placed by and, for the desk, the corners of its monitors' screens) and one sheet per dressed body and per hairstyle |
| `test/` | The tests: engine, flows («this event arrives → the agents do this»), kitchen, people, camera, session reading, observability, what You does (`sprites.test.mjs`), office colours, achievements, the building and the game's language (`ts-ext.mjs` resolves their imports without extension) |

**The screens** — [`panel/src/components/office/`](../../../panel/src/components/office/).

| File | What it does |
|---------|----------|
| `OfficePage.tsx` | The **Oficina** (Office) screen: the game full screen with a bar at the top (session; live, replay or demo); what you touch, the session and the diary open in windows on top |
| `OfficeCanvas.tsx` | The animated canvas |
| `Loading.tsx` | The loading screen, like a game's and daytime like the scene: the team (the same people) on a light floor, a moving bar and office messages («Making the coffee…»); if the session was just launched, it says it is starting. |
| `NewSession.tsx` | The «Nueva sesión» (New session) screen (on its own if the project has no sessions; otherwise, with ＋ Nueva sesión): Sessions' form (`NewRunForm`), with the team resting behind |
| `NextSteps.tsx` | The «Cómo seguir» bar and window and the final report: the same components as the session's screen |
| `Console.tsx` | The Office's console: the live activity, the questions between agents and the send-backs (`ActivityFeed`, `ExchangesList`); it minimizes to a pill |
| `TaskBoard.tsx` | The task whiteboard in a window (or a zone's); when touching a task, the same detail as in the session (`TaskDetailView`) |
| `Terminal.tsx` | An agent's terminal: what it does live; it follows it while it walks. Up to three open |
| `AgentCard.tsx` | An agent's card, with the Chat button |
| `Cards.tsx` | An agent's deck inside its card (`Mazo`): cards for class (its role), weapon (tool and model), backup, powers (skills) and items (integrations); they flip when tapped and use the pager. The data comes from `/api/runs/<id>/cards`; in another PC's session only the weapon is shown, and in the demo the decks are made up (`demoCards`). Also the **achievement** cards with their rarity (`achievements` in `stats.ts`): first in the deck and revealed one by one at the end of the level (`Logros`) |
| `AgentChat.tsx` | The chat with an agent (the same as the session's), with attachments; one per agent, minimizable. It is part of the game: while answering it shows what the tool is doing and for how long (the chat activity after your message, tidied with `tidyActivity`) and the agent says it in the scene (`chatDoing`); when done, the agent says how the answer starts (`setChatting(…, answer)`, `chatExcerpt`) and, with the chat minimized, the answer shows up in a bubble over the agent (`GloboRespuesta`, it follows it with `actorScreen`) with «Ver completo»; above the text box there are **quick requests** (`RAPIDOS`) sent with one tap. |
| `Verification.tsx` | The rack's window: the running verification, how many passed and failed, and the history |
| `ObservabilityPanel.tsx` | The detail of the wall screens: usage, tasks and quality |
| `LevelComplete.tsx` | The end-of-level screen: it appears on its own when the session you watch finishes well; afterwards, with «Resultado» (Result) |
| `AgentAvatar.tsx` | A role's portrait: the same person, dressed as in the office, as a small image for the cards and the tasks' detail (`AgentAvatar`; while it loads, a circle in the role's colour). In the same file, `VosAvatar` |
| `OfficeFloating.tsx` | The small window that appears on its own when a session is working |
| `ViewInOffice.tsx` | The «Ver en la Oficina» button on a session's screen |
| `OfficeMini.tsx` | A session's office on its own, with nothing to click (the `/mini?run=<id>` screen): opensoma's home frames it in its little window |
| `BuildingScene.tsx` | The building's canvas (several offices): see «The building» |
| `holo.tsx` | The style the windows share (`HoloFrame`, `HoloDialog`): light panels, see «The room» |
| `window.tsx` | Move and enlarge the windows; it is remembered per window in `localStorage` |

**The hooks** — in [`panel/src/lib/hooks/`](../../../panel/src/lib/hooks/): `use-office.ts` (`source.ts` for React,
reading with `fetch`) and `office-preferences.ts` («Abrir sola al iniciar una sesión», Open on its own when a session
starts, for this browser).

## The phone

The app (`mobile/app/`) **does not have the game**: the Office and the building were removed from the phone and are
only in the panel, that is, on the PC (nothing is copied to the app any more). From the phone you talk to each
office's You through **Meet** (asking how it is going, answering what it needs), which is built from the same requests
between offices on the project board. More in [09 · Phone and bridge](09-mobile-and-bridge.md).

## The building (several offices)

When a project is worked on from several offices (one per PC), the game shows them as a **cutaway building, with two
offices per floor**: a wing on each side, and the hall with the lifts in the middle (so it is wide and uses the
screen, instead of a tower). Each wing shows **its real office** (the same room as the Office screen, alive, with its workstations,
its board and its team working, at half size), and on the front three lifts go up and down with each office's person,
with their sign. **Each office has its colour**: each one's You wears a jacket of that colour and their sign says its
default team ("Backend Java"; without a team, the PC's name), in the building (walking, riding the lift or crossing to
deliver a request) and **inside its room**, where they also get a ring of that colour at their feet; that is how you
tell whose each You is, since otherwise they all look the same. The colour comes from the PC's name (`officeHues` in
`building.ts`), so it is the same on every PC and on the phone without them agreeing on it; only the colour of the
top changes (`vosLook` in `draw.ts`: the rest stays as the person dressed them). With a single office there is nothing to
tell apart and You stays as always. A floor waiting for a person pulses amber; an offline one stays dark. From the lift, each person
crosses the hall to their wing; on the ground floor they get in and out
from inside the building, without stepping on the pavement. Hovering an office shows its sign (whose it is, how many are
working, whether it is waiting for you) and clicking it goes in; with the keyboard, each office is a button. It fills the whole screen; the wheel zooms, dragging moves
it, and a double click shows it whole again.

**When it appears.** If the project is on two or more PCs, the Office starts in the building, with **the real
offices**: one wing per PC (this one first, always in the same place; the others by name), with its team (those
working, sitting at their workstation; the rest, scattered around the room), whether it is waiting for you, and dark
if it is not connected. Clicking this PC's office goes into the usual Office; another PC's is watched through the
bridge, on its current session. The **Edificio** (Building) button goes back. A link to a session (or to another PC)
goes straight to that office. With a single PC nothing changes. What comes from the other PCs is summarised and
arrives every so often: that is why nobody walks there.

**The ground floor is the project's reception.** On the pavement are the **fronts of the project board**, one
**signage totem** each (`drawFronts`; like those in a modern building's lobby): a slim white stand with a screen in the colour of its state and a light strip on top. Lit (and pulsing) when it can start, off when it waits for another, amber with a moving progress bar when an office has it, and green with a tick when finished. They sit on the **fronts deck**: a platform on the pavement with a marked slot for each folder (27; the art says where, `medidas.frentes`, and `frontSpot` places them there), with the plants at its ends, away from the folders. If there are more fronts than slots they are **stacked** (up to three per slot: 81; `frontSlot`), and the first ones in the list — those that can start — always stay on top, visible and within reach; below go the rest (in progress, waiting, finished). All of them can be clicked (`frontAt` answers for the one in front, in drawing order: `frontOrder`); only past 81 does the «+N» appear. The one that can start projects a beam upwards, the one in progress makes its slot pulse and the finished one carries a tick.
Clicking one opens its card, a window like the others in the Office (`HoloDialog`) (status, who it waits for, who it is assigned to, what it delivers) with **Lanzar sesión**
(Launch session) and, if there is more than one team, which one.

**Launching from a front is shown.** The session is launched right away (the same request «Nueva sesión» (New session)
makes from a project task, with the order built by `lib/project-task-order.ts`) and, while it starts, this PC's person
runs the **errand** (`Errand` in `building.ts`): if it was upstairs it comes down in the elevator, walks out to the
pavement, stops in front of the totem, takes its tablet, goes back to the cabin with the tablet in hand (`carriedTablet`),
rides to its floor and walks into its wing. When it has arrived **and** the session already has its id, the Office
enters this PC's office on its own with that session live. If the launch fails (another PC took the front first, there
is no connection), the errand is cancelled (`cancelErrand`), the folder stays in its place and the reason is shown at
the top. It is the only time someone is seen on the ground floor: the rest of the time they come and go from inside.
**Con más detalle…** (With more detail…) opens «Nueva sesión» (`/sessions?tarea=<id>`) to refine the order before
launching.

**A modern building, on its block.** The **rooftop** (`terraza_verde` in `edificio.py`) is a green roof: on one
wing, a garden (lawn, planters with trees, a wooden deck with benches and a parasol); on the other, solar panels; over
the hall, two skylights; and at the back, the air units. It is part of the Blender picture (the `techo` piece): the
game draws nothing on top of it. Around it goes its **block** (`drawLandscape` in `building-draw.ts`, drawn with code
before the building), small on purpose: the asphalt, the sidewalk with rounded corners and its curb, the crosswalks, a
few lawn beds with trees at the corners, a green island with pines across the street and a car that passes now and
then.

The **demo** is still there (Office → Demo → **Varias oficinas**, Several offices): nine invented offices, to show it
without other PCs.

**On the phone** the building is not there: the **Pisos** (Floors) screen shows one floor per PC and the project
board, and with two or more PCs it leads to **Meet**, to talk to each office. From the phone the fronts are viewed:
they are taken and launched from the PC.

Still to do: make the lift trips mean something (a session starting, a front finishing) and replace the flat building
on the panel's Floors screen (`components/floors/Building.tsx`).

| What | Where |
|------|-------|
| The model, in Blender: the ground floor with its entrance, an empty floor that stacks (two wings, each the size of an Office room, and the hall), the green roof and the lift cabin. The atlas has four pieces: `base`, `piso`, `techo` and `cabina` | `lib/office/art/blender/edificio.py` → `art/blender/raw/edificio-*.png` and `edificio.json` |
| The pieces at the game's size, in an image apart from the Office atlas (only downloaded by whoever sees a building) | `lib/office/art/building.mjs` → `art/building-atlas-clara.ts` |
| Where each thing goes (`slotOf`: each office's floor and wing), which office was clicked (`officeAt`) and the building's life (lifts and people). No React | `lib/office/building.ts` |
| The drawing: stacks the pieces, pastes each floor's office (`renderRoom` draws it with `drawOffice` on a separate canvas), the glass and the lifts | `lib/office/building-draw.ts` |
| The canvas, the sign of the hovered office or front, and the zoom | `components/office/BuildingScene.tsx` |
| This project on all the PCs (which offices have it, what each one is doing, the board): the same thing Floors reads | `lib/hooks/use-project-building.ts` |

All the pieces are rendered with the same camera, and Blender writes down where the model's origin falls and how much
a unit measures towards each side (`ejes`): the game places everything with `project`, without repeating the
camera's maths. The model's measures (a floor's height, the room that fits in it, where the lifts are) travel in the
same file: if they change in `edificio.py`, the game picks them up.

**The room fits exactly because it is the same view.** The Office and the building use the same perspective (2 to 1):
the game's X is the model's X and its Y goes the other way, so a game tile falls exactly on its place on the floor
(`roomPlace`; a test checks it). For this `drawOffice` has the `bare` mode: it draws only the room, without what tints
the whole canvas (the ambient light, the pause veil, the switch-on). The floors are tall on purpose: the slab above
hides what is behind it, and with less height the room would not be seen. To redo the art, from `panel/`:

```bash
blender --background --python src/lib/office/art/blender/edificio.py
```

```bash
node src/lib/office/art/building.mjs
```

**The building is daytime**, like the office: the model was first built at night and its colours are turned into the
daytime ones in a single place (`CLAROS` in `edificio.py`: white, light-blue glass, no outlines, the even light of
`oficina_clara.py`). It is **deep** (each room brings its kitchen at the front: `SALA` is 27.5 tiles deep) and **tall**
(otherwise the slab above would only let the kitchen show). `building.mjs` builds `art/building-atlas-clara.ts`. The
drawing (`building-draw.ts`) puts the hall floor with the light tiles, a glass that veils (instead of darkening)
another PC's office, white labels, and whoever rides the lift as **a person in a
jacket** in their office's colour (`vosLook`), the same as in their room: they walk facing where they go (the rows of
the people sheet). The screen turns on each room's kitchen (`setKitchen`) and puts
the sky behind.

**Light on purpose.** Drawing and advancing several whole offices on every frame was very slow. In the building the
agents stay still, scattered at random around their room (`scatterTeam`, with a repeatable random), and each room is
redrawn one at a time and a few times per second: enough for the workstation screens and the wall panels to move. On
every frame only the light part is animated: the lifts with their people. **This PC's office has its light on** (`mine`: a warm tone and its golden frame with a glow) and
the others are in half-light (a bluish veil); hovering one brightens it. In the demo, where each office lands changes every time.

Each cabin has its **door** (`door`): two leaves that slide apart, like the Office door, on the side facing the
building (seen through the glass, with the floor's light behind). It opens when stopping at a floor and the cabin does
not leave until it has finished closing.

A called cabin waits for whoever called it (`calledBy`): otherwise, with two people on the same lift, one took it
away before the other got in.

## The room (people you dress)

The Office is a **daytime** office, with desks, monitors, chairs and **people** you dress. It is the only scene: the
futuristic style with robots from the first versions was removed entirely, with its art. In the code, the daytime
things are still called «clara» (`clara`, `LIGHT`, `atlas-clara.ts`), and three earlier names were kept on purpose:
the engine's `mesa` furniture is the **filing cabinet** (and `world.table`, what is on it), the camera's `"robot"`
mode is «follow an agent» and `art/blender/robot.py` holds the art's base parts.

- **How it is drawn**: `loadLightArt()` (`sprites.ts`) loads the art (`LightArt`, from `people.ts`). `drawOffice`
  records it in `LIGHT` and with it draws the floor and the walls (bright, with code), what hangs on the walls (the
  board, the screens, the window, the door: also with code), the workstation (`drawLightDesk`: the desk, what its
  three monitors show depending on what the agent is doing —typing, stuck or idle— and the chair, which goes after
  whoever is sitting; when the agent talks to another over a question or a return, the middle monitor —the one with
  the camera— shows the **video call**, `drawMeet`: the other one large, oneself in a small tile, the buttons, the
  border in the colour of what it is and the voice bars of whoever is speaking), the furniture (filing cabinet,
  bookshelf, plants, the kitchen, the meeting room), the agents and You. While the art loads, or if it could not
  load, the empty room shows: the floor and the walls, without furniture or people.
- **The people** (`people.ts`): each agent is a mannequin with a **look** (`Look`): gender (two silhouettes), top
  (T-shirt, shirt, jacket, hoodie), bottom (trousers, shorts, skirt), hairstyle (seven, or no hair) and the colours of
  skin, hair, clothes and shoes. The art brings one sheet per dressed body and one per hairstyle, with the same
  animations (the 9 that `frameOf` picks and those of the kitchen, the meeting room and the filing cabinet, which
  `draw.ts` picks), painted with **marker colours** (one per zone). `personSheet`
  builds the sheet for each look —the body, with the hair on top— and `recolor` swaps each marker for the chosen
  colour keeping shadow and highlight. That way no colour combination has to be drawn: 24 bodies and 5 hairstyles (short, shaved, long, ponytail and mane) are
  enough for any colour.
- **The default look** comes from the role's name and its place in the team (`defaultLook`): always the same, and two
  neighbours do not end up identical. **Vestir al equipo** (Dress the team, `LookEditor.tsx`) changes it: it is saved
  per role in the project (`.opensoma/oficina/aspectos.json`, `engine/src/lib/office-looks.mjs`,
  `/api/office/looks`), so it applies to every session. In the demo, what you choose stays for that view only.
- **The art** is made in Blender, without a dark outline and with soft shadows: `art/blender/persona.py` (the
  mannequin; it renders the dressed body and, separately, each hairstyle already cut by what hides it) and
  `art/blender/oficina_clara.py` (the furniture, one unit per tile, with the floor point it is placed by and the
  corners of the monitors' screens). `art/light.mjs` builds `art/atlas-clara.ts` from that, which loads in its own chunk
  of code: the panel does not download it unless someone opens the Office. The people are separate sheets and only
  the ones needed are loaded.
- **The kitchen**: the team rests in a **kitchen** added at the front of the room (`setKitchen` in `engine.ts`, which
  the screen and the building always turn on: the floor grows `KITCHEN_DEPTH` tiles; without a kitchen, each one would
  rest at their own spot, `chargers`, marked with a small rug). `layoutKitchen` builds its furniture and its **spots**: against the left
  wall the fridge, the counter (coffee machine, sink, microwave, cupboards), the water dispenser and two vending
  machines (soft drinks and snacks: whoever buys chooses with their back to you, the slot lights up, the can or the
  packet drops and they turn around drinking or eating); then, across the
  width and repeating while it fits, a breakfast bar with stools, tables with chairs, a sofa with its coffee table and
  a place to chat standing. Whoever is left without work picks a free spot (`chargerOf` returns theirs) and every 14 to
  30 seconds moves to another (`kitchenTick`; with the session stopped they stay where they are). The drawing shows
  what is done at each spot (`kitchenFrame`, with the people's rows 10 to 14 and 17 to 20): they use the coffee machine, the fridge,
  the microwave or the dispenser from behind and then turn around drinking or eating; they sit facing you with their
  mug; they chat. While someone uses them, the fridge opens, the coffee machine steams and the microwave lights up; and
  two who end up side by side (`mate`) talk in turns, with a little bubble. There is also a **games corner**: the TV
  with the console and, facing it, a sofa seen from behind; the two who sit there play (backs to you, controller in
  hand) and while someone is there the TV shows an original platform game, drawn with code (`drawTvGame`); with nobody,
  it stays off. The breakfast bar is drawn in slices, so
  whoever sits behind it or walks in front looks right.
  In the front right corner (the one that was empty) is the **reading corner**: two tall cube bookshelves (binders,
  books and small plants) in an L — one at the back, facing front (`biblioteca-frente`, drawn in slices like the
  breakfast bar), and one on the left, facing right — open towards the camera so nothing hides whoever reads; in the
  middle, a rug with two armchairs at an angle facing a small table (one facing front, from the back, and one sideways,
  `sillon-lectura-lado`, from the left) and the floor lamp in the corner between them, off the rug. Whoever goes to a
  bookshelf takes a book with their back to you (`BOOK_PICK_MS`; facing left at the side one, facing back at the back
  one), carries it in both hands (`a.book`: row 5 with the book, `heldBook`) to a free armchair and reads it (row 17:
  holds it open and turns the pages); while they have it, **that** bookshelf is missing the book (`shelf` on the spot,
  `a.bookFrom` on whoever carries it; the `…-sin-libro` pieces). The reading armchairs are reached only from a
  bookshelf (`freeKitchenSpot` skips them), You does not use them (`pickLounge`) and whoever has to go back to work
  leaves the book (and the armchair). So the corner is seen in use, if nobody is reading or going for a book and an
  armchair is free, whoever arrives at the kitchen (after the two who play) or changes spot goes to a bookshelf
  (`libraryFor`); whoever finishes reading leaves the turn to someone else. With the session stopped nobody changes
  spot, except whoever already took the book, who carries it to the armchair.
  **The phone**: whoever is alone — standing at a chat spot without a partner, or sitting with nobody next to them —
  picks up the phone now and then (`PHONE_MS`, each one starting differently): standing they talk (row 18) or text
  (19), sitting they text (20); the rest of the time, their mug. These animations are only for free time: whoever is
  working does not use them.
- **The game's windows** (an agent's card, the board, the diary, observability, the chat, the requests, the level
  end, each agent's console) are **light panels**, the same daytime as the scene (`HoloFrame` and `HoloDialog`, in
  `holo.tsx`): frosted white glass, dark text, the office's blue as the accent, a colour strip on top and a soft
  shadow. (They went through black glass with cyan, a translucent lilac and a midnight blue: over the daytime
  office, dark clashed and translucent washed the texts out.) The colours come from variables (`--holo-line`,
  `--holo-text`…); the content uses the panel's **light** colours even when the panel is in dark mode (the
  `oficina-dia` class, which in `globals.css` carries the same colours as `:root`). The **deck cards** are light too: white, with
  their kind's colour in the top strip, in a veil coming down from it and in the border, and the lettering in that
  colour darkened (`--tinta` in `Cards.tsx`). An agent's console is the same glass, more transparent.
- **The filing cabinet** (against the left wall, next to the bookshelf; `cabinetOf` in `engine.ts`): an office filing
  cabinet with two columns of drawers, made in Blender closed and with one drawer open (`archivador` and
  `archivador-abierto` in `oficina_clara.py`). It is where tablets come from and go back to: whoever **takes a task**
  goes by it first, opens a drawer (the `file` step, which lasts `FILE_MS`; `world.cabinet` says who is using it and
  until when), takes the tablet out, goes to the board to touch its card and returns to their desk; whoever
  **finishes a task** takes the green tablet to the board and then files it in the cabinet. **You also leaves the order's tablets there** when the
  session starts, and on it stay the order's label and, floating, the final report; touching it opens the report
  (`drawTable`). That is why, for the game, the cabinet is the `mesa`
  furniture (the name from when all that was left on a table): whatever looks for «the table» finds it; the long
  table in the meeting room is `mesa-sala`. While the drawer is open, whoever uses it is seen from behind reaching
  out (row 14).
- **The tablets.** What is carried from one place to another (a task, a return, the order, your answer, the delivery
  package) is a slim **tablet**, its screen lit in the colour of what it is, with a few lines; the delivery package is a briefcase (they used to be cardboard folders, almost the size of the carrier's torso) (`drawFolder`
  and `heldFolder` in `draw.ts`; in the engine it is `carrying`, with its colour in `CARRY_COLOR`). The order's tablets
  are kept in the filing cabinet. The **code map** is not drawn in the room: it lives in the «La sesión» window, as a
  list of the files the team touches, with clashes (two agents changing the same file) first and in red (`CodeFiles`
  in `OfficePage.tsx`, with `codeMap` from the engine). In the building, whoever goes down for a front
  carries a tablet in hand, with its screen lit (`carriedTablet`; it used to be an amber folder floating over the head, which looked like a stuck-on sign), and the **fronts on the sidewalk** are totems with a screen (they used to be standing folders, which did not fit the building),
  in the colour of their state (`drawFronts`). Wherever an older document says «cube» for something someone carries,
  today it is a tablet.
- **The board and the screens, by day.** The board, the three screens and the wall panels (each zone's board, the
  progress, the news) are drawn for dark glass. In the office they are light —a white board and light-background
  screens— without redrawing them in another palette: each is drawn on a separate canvas and pasted **inverted with
  the hues rotated** (`dayLayer` in `draw.ts`: `invert` + `hue-rotate`), so dark becomes light and each colour keeps
  its hue. If the browser cannot filter a canvas (`canDay`), they stay dark as before.
- **You gets dressed too.** Their look is saved with the roles', under the key `VOS_KEY` (`.vos`), and `vosLook`
  builds it: the usual one (in a jacket) plus what the person chose; with the project in several offices, the top
  takes their office's colour. In «Vestir al equipo» it comes first in the list. In the **building**, this PC's room
  shows its team dressed as the person left it (`renderRoom` takes `looks` for the `mine` office); other PCs' rooms use
  the default looks, because theirs are not known from here.
- **The mezzanine.** The meeting room sits on a **mezzanine**: a slab raised `MEZZ_H` pixels at the back right, on
  columns, with a glass railing, reached by a **staircase** at the front; underneath there is a filing corner with
  plants (decoration: nobody walks there). How it is made:
  - **The height** comes from `elevationAt(world, x, y)` (`engine.ts`): 0 on the ground floor, `MEZZ_H` on the slab
    and whatever applies on each step. The drawing uses it inside `iso()`: since everything is placed by its tile (a
    person, a chair, a bubble, a tap), it **rises by itself** when going up; `isoG` is the same, always on the ground.
  - **The paths** keep the same algorithm: the edges of the slab and of the staircase are boxes that cannot be
    crossed (`mezzanineEdges`, `borde` furniture), so the slab is only reached by the staircase.
  - **The drawing order**: whatever is on the slab or the staircase is drawn after everything on the ground floor
    (`UP` in `drawOffice`): first the slab with the staircase and the back railing (`drawMezzDeck`), then the rug, the
    furniture and the people upstairs, and finally the front railing (`drawMezzFront`). The shadow on the floor
    (`drawMezzShadow`) and what is underneath (`mezzUnder`: columns, shelves, plants) go with the ground floor.
  - It is taller than a person, so whoever walks in front is not covered by the slab.
- **The meeting room** goes to the right of the workstations (`meetingRoomOf` in `engine.ts`: its rug, the long
  table, six chairs, the presentation screen and where You stands; the strip is `MEETING_STRIP` tiles wide, which is
  why the room of a team of seven is 24 wide, and the building measures the same). What needs the person is settled
  there:
  - **An agent's question** (`person_question`): instead of leaving it at your door and going back to its desk, it
    goes to sit in the room (`sitInMeeting`: `a.room` is its seat, and it is its place until this is settled, whatever happens to its work) and You comes in and stands by the screen
    (`bossHome` returns that spot while `meetingOn`). With your answer (`person_answer`), You goes by the screen, they talk for
    a moment, You hands it over and only then the agent gets up (`release` → `leaveMeeting`): even if you answer right
    away, the whole meeting shows. If there is no seat or it cannot walk, it all works as before.
  - **The video call with another office** (`setVisit`, which is not a session event: the screen sets it, like
    `setChatting`). Nobody crosses offices: each stays in its own and they talk through the **meeting room screen**,
    like a meeting with a camera on both sides. It happens while a request between offices is open
    (`project.board.requests`): the one another office made to this one (`dir: "in"`) or the one this one made to
    another and is waiting for (`dir: "out"`; one at a time, and the one asking you goes first). It rings for a few
    seconds («{office} llama» / «Llamando a…»), and once answered the screen shows the other office's You as through
    their camera (`drawCallScreen`: from the waist up, dressed as the person of that office dressed them —the request
    carries their clothes, `look`—, with the jacket in their office's colour, their name below, «EN VIVO» and your small
    camera in a corner). Here, You **sits at the table with their laptop** in the front chair closest to the screen
    (`callSeat`, kept for them during the call), facing the table, looking at their laptop and typing, with the call screen beside them (`drawCallLaptop`), and those
    concerned sit down: the lead and the roles the
    request names (or, in the one you make, the role that asked). What the other office says shows in a bubble over the
    screen (`visit.say`); yours, in You's. The **real messages** go in the call's little window (`CallChat.tsx`: on top
    the other office's camera, `CallVideo`: both cameras live with `CamFeed`. The person is seen **from the front, from the shoulders up, with a
    headset and a mic**: it is the call's own art (`lib/office/call-art.ts`), made in Blender with the same dress-up
    mannequin (`art/blender/llamada.py` → `art/call.mjs` → `art/atlas-llamada.ts`: one sheet per silhouette and top
    and one per hairstyle, in the marker colours, and three animations —`escucha`, `habla`, `saluda`—). The office's
    little figure does not work here: it is seen from the side and is 60 pixels tall. They wave on connecting, open
    their mouth and move their hands when talking, and when listening they breathe, smile, blink and nod
    (`callFrame`); the border turns green when they speak; below, the conversation), with a single
    button: if the person is being asked, what they send is the answer (`answer`); if they asked, a message (`say` on
    the board); each new message also shows in its
    bubble (`last`). Once answered, they say the answer, say goodbye and hang up (`endCall`). If nobody answers for a
    while (`VISIT_WAIT_MS`, 2 min) the call **hangs up by itself**: the request keeps waiting for its answer, the
    conversation stays in the little window and that request does not call again (`visitsGone`). The visitor used to
    walk in through your door and sit at the table: they could stay chatting forever. The demo brings a call (the
    `office_visit` and `office_visit_done` events, which the game understands for the demo and replays).
  The drawing (`draw.ts`): the rug on the floor, the table in stretches (those at the back stay behind and those at
  the front, in front), a chair per seat (`silla-sala-*`; the front one, seen from behind, goes after whoever sits),
  those seated facing us with their cup (row 12) or with their back to us (row 2), You talking (row 13) and the call
  on the screen (`drawCallScreen`, over the sheet of `pizarra_sala`). The pieces come from `oficina_clara.py`
  (`mesa_sala`, `silla_sala`, `pizarra_sala`).
- **There is no sitting corner in the room**: **You's free time is in the kitchen**, like the team's (`bossLounge`, `pickLounge` in `engine.ts`): You comes in,
  makes a coffee and then moves to any other spot (a sofa or a table, the console, the fridge, the vending machines),
  with the same animations as the agents (`kitchenFrame`). Whoever goes for a coffee while waiting for its quota to renew also goes to the
  kitchen's coffee maker (`coffeeOf`); whoever asked you a question does not: it stays in the meeting room until you answer. The order's folders and the report stay in the **filing cabinet** (see above). The workstations start at the
  fourth tile (`X0`); the room of a team of seven is 24 wide.
- **Your door** (where You comes in) is a modern office door, drawn with code in `drawWallItem`: glass, sliding, with
  a slim dark-aluminium frame, a fixed pane beside it, the bar to open it and a card reader on the wall (green with
  the door open, pulsing amber if someone is waiting for your approval). It is sized to a person (it does not take the
  whole height of the wall nor its whole stretch); when it opens, the leaf slides behind the fixed pane and the
  corridor shows.
- **The elevator** is an elevator door in the back wall, drawn with code (so its leaves can move): `drawLiftCabin`
  (the cabin, which goes behind whoever travels, and the light it throws on the floor) and `drawLiftDoor` (the two
  steel leaves, the frame, the indicator and the button panel, which go in front only when someone is inside). The
  trip of whoever changes tool comes entirely from time (`a.beam`, which lasts `BEAM_MS`; `liftTrip(k)` says, for each
  moment, how open the door is, how far in they are, whether they are out of sight and which way the elevator goes):
  it opens, they walk in with their back to us, it closes, the indicator's arrow goes down and then up, it opens, they
  walk out facing us and it closes. With a parallel copy arriving or leaving, the door stays open while it appears or
  fades.
- **The verification rack** is a rack drawn with code, with its LEDs and its status bar (`drawRack`), as white
  cabinets with a dark glass door. Whoever verifies or integrates stands in front of it, back to the camera and feet
  still, and **works on the equipment** (presses something up high, checks at mid height, leans to look at a lower
  unit): row 16 of `persona.py`, which `drawAgentBody` uses while `isAtRack`; there they hold nothing (they used to
  "walk" in place holding the tablet). The **bookshelf** stays as decoration: a low unit against the left wall, under the
  screens.
- **No vacuum, no drone and no bits of paper.** There used to be a robot vacuum sweeping up the bits of paper left on
  the floor when a task closed, and a drone circling above, hovering over the rack during verification and carrying
  send-backs from the rack to the workstations. They were removed: too many things moving, and it is enough for the
  agent to move its card on the whiteboard. What the drone used to bring now reaches the workstation directly, with its
  bubble (`droneTo`, `flyTo`). The pieces are still in the art (`aspiradora*`, `dock-limpieza`, `dron` in
  `oficina_clara.py`) but are not drawn; the engine still carries the vacuum's state (`cleaner`, `scraps`), which stays
  still.
- **The camera**: the office can always be zoomed and moved, not only with a large team (`cam.free` in `camera.ts`,
  which the screen always turns on). It starts showing the whole room, with the kitchen up to the front tip, and stays
  where the viewer takes it; it has the same minimap and the same buttons.
- **In the building** each wing is the same room, with its kitchen; **You** is one more person, in a jacket (in their
  office's colour if the project has several).

## The art

It is opensoma's own: the furniture and the people are made in Blender with code (`art/blender/oficina_clara.py`,
`persona.py` and, for the building, `edificio.py`, all on top of the base parts in `robot.py`) and are put together
for the game with `art/light.mjs` and `art/building.mjs`; it does not use bought kits or other games' art. What changes
with the session (cards, charts, what the monitors show, lights, the rack, the zones' boards, the tablets) is drawn
with code on top. If the art does not load, the Office shows the empty room (the floor and the walls). The
[art requests](office/ART-REQUESTS.md) remain as history: they are those of the first Office's robots.

## Tests

```bash
cd panel && npm test
```

Runs `src/lib/office/test/*.test.mjs`, and also those in `src/i18n/test/` and `src/lib/test/`, with Node 22.6 or newer
(it loads the `.ts` without compiling).

**The questions waiting for an answer come from the server, not from the events.** The bar "Un agente tiene una consulta para vos" and each agent's raised hand are corrected with `pendingQuestions`, which `readRun` computes from the saved questions and `syncRun` applies after animating the events. A question answered while the session is stopped does not leave its answer event until the agent uses it: before, the bar stayed on with the question already answered, and "Cómo seguir" opened empty. With the session working and nothing pending, that window says so.
