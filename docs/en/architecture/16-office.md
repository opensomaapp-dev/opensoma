# 16 · The Office

The Office is part of opensoma: a session's team drawn as a futuristic office with robots, in isometric pixel art.
Each role is at its workstation, they pass the task's cube, raise their hand when they have a question for the person
and wait at the door when they ask for approval. You also see the shift change when a tool runs out of quota, the rack
and the verification's drone, the usage, progress and quality screens, the whiteboard with one card per task, the
charging bases and the celebration at the end. The room grows with the team and, with a large team, it is laid out by
zones with a camera that follows the action. The layout is decided **when the session starts**, from the team, and does not change afterwards (`OfficeWorld.layout`): if parallel copies show up in the middle, the room stays the same — same columns, same width, board and door in place — and the new workstation takes the next spot (before, past 12 workstations the whole office was rebuilt by zones in front of whoever was watching).

How the person sees it: [guide · Screens](../guide/12-screens.md#the-office) and, on the phone,
[guide · The app](../guide/09-mobile-app.md). How each thing that happens in a session looks:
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
- **On the phone**: the same game (see below), with its own windows.
- **Other PCs (the floors)**: with opensoma and the opensoma account signed in, the **Piso** (Floor) selector watches the
  office of another PC of the account. `useOffice(source, floor)` reads the session with `leerPiso`
  (`src/lib/floors.ts`, which asks through `window.studio.pisos`), and that PC's list of sessions, usage and projects
  too. On another floor there is nothing that changes anything (`localRun` is `null`: without «Cómo seguir», console,
  chat, new session or «Ir a la sesión»). The screen accepts `?piso=<pc>&proyecto=<id>&run=<id>` (opensoma's home **Otros
  pisos**, Other floors, uses it).

## Where each thing is

**The game** — [`panel/src/lib/office/`](../../../panel/src/lib/office/). Without React or anything from the panel (not
even `@/…`): it is copied as is to the phone.

| File | What it does |
|---------|----------|
| `engine.ts` | The game's engine: builds the office (`createWorld`) and the room according to the team (`layoutRoom`: workstations, zones, charging bases, what goes on each wall), applies events (`applyEvent`), animates (`tick`), paths along the aisles (`route`), each zone's boards (`zoneBoards`, `zoneTasks`) and the pending questions and send-backs (`pendingLinks`) It also holds **the game's language**: what the game says in its own words (the robots' bubbles, the diary, the board, the wall screens, the camera alerts) is written in Spanish tagged with «L» (``L`Me pongo con ${task}` ``; `tl(text)` for a fixed text that arrives in a variable) and, with the app in English (`setGameLang`, called by `use-office.ts` with the panel's language), comes out translated with the `EN` dictionary (the key is the template with «{}» for each value). It lives inside `engine.ts` because the engine imports nothing. The test `test/lang.test.mjs` warns when a tagged text has no English and runs a whole session in English. What belongs **to the session** (the request, the task titles, what the agents write, the role names) is not translated: it goes as it was written; that is why the demo, a made-up session in Spanish, shows its content in Spanish. Texts already stored in the world do not change when the language changes. |
| `draw.ts` | Draws the office on a `<canvas>` (camera that fits the room, tilted walls, back to front) and says what is at a point (`hitOffice`); it uses its own art for each piece that exists and shapes for what is missing. With code: the zones, the rack, the wall boards, the threads of what is pending |
| `desk.ts` | Each agent's workstation: the console on the floor (an arc-shaped rail with the projector, the Blender piece `puesto`), the emitter ring and three holographic panels in an arc that wrap around the robot: two animated according to what it does (IDE, console, documentation, tests) The third panel (narrow: from the camera it is seen almost edge-on) shows the agent's vital signs (`vitals`). The arc is `ARC` (the same as `ARCO` in `muebles.py`, which builds the rail: if one changes, so does the other) and the piece is placed from the emitter with `CONSOLE_AT`; each panel is drawn standing on its segment using the projection of its direction on the floor. Each workstation belongs to **its role's trade** (`stationOf`: plans, tests, reviews, delivers or does the work; it comes from the team's stages —who plans and who publishes— and, failing that, from the role's name in Spanish or English; a role that is not recognized does the work, since the team need not be about software): while it waits, its two panels show its own thing, with the header in the trade's colour (`idle`: a small board, the test list, a diff with its magnifier, the package). While working, `screensOf` rules. With a **pending question or return** between two agents, each one's middle panel becomes a **video call** with the other (`videoCall`: its whole robot from the front, cropped from its sheet with `FACE`, on a screen larger than a regular panel —`CALL`—, centred over the middle segment and in front of the other panels; cyan frame for a question, orange for a return, green for a moment once resolved; the "live" light and the voice bars, which move on the listener's panel). Which call each workstation has is decided by `deskCall` in `draw.ts` using `pendingLinks`: only between team agents (what comes from the verification, from opensoma or from the person is not a call). |
| `sprites.ts` | Loads the art atlas, fits each piece by what is drawn, chooses each robot's frame according to what it does and recolors it when there are more roles than models |
| `camera.ts` | The large teams' camera: if the room does not fit readably, it zooms in to a fixed zoom and moves (drag, wheel, arrows), follows the action or the touched robot (`stepCam`, `interest`); the drawing, the touches and the terminals use it with `viewFor` (from `draw.ts`) |
| `minimap.ts` | The large teams' minimap: the room in small, a dot per robot and the frame of what is seen |
| `source.ts` | Reads the session (live, replay or demo) and passes the events to the engine. If the session has not written its state yet (just launched), it waits and reads again (`waiting`) |
| `stats.ts` | The session's observability (from `/api/observability`, read-only) summarized for the screens and the end of level (`levelResult`); in the demo, invented numbers |
| `demo.ts` | The demo: an invented session to show opensoma without a project (`demoRun`, 7 agents) and another with a large team (`demoBigRun`, about 50: the camera and the minimap). The tests use it too |
| `art/raw/` | What Qwen generates, as is |
| `art/clean.mjs` | Cleans it (removes the magenta, erases the Qwen watermark from each sheet frame, shrinks, keeps hard pixels; the rows of You are matched by head size —`medirCabeza`, from the hair to the chin— and the sofa with You seated is built at that same scale, so You never change size when walking, celebrating or sitting down; the rows where Qwen drew a longer body —walking— are brought to the proportions of the idle row with `proporcionar`: the head stays and the body shrinks towards the neck. The **robots** are matched and anchored by their **core** —`nucleo`: the largest circle that fits in the drawing with nothing thick above it, which is the head seen from the front or the back—: all their animations end up with the head at the same size and at the same point of the cell (64 × 64), even with a trail, sparks or raised arms; matched by area they shrank when flying, and centred by the drawing box they jumped sideways. `nucleosDe` measures it in two passes per row, so a badly measured frame does not end up shifted) and builds `art/atlas.ts`: `node src/lib/office/art/clean.mjs` from `panel/`. Then `node scripts/copy-office.mjs` from `mobile/app/` passes it to the phone |
| `art/blender/robot.py` | The **team robots, made in Blender** with code (without opening its window): one shared skeleton (head with visor, torso, two jointed arms ending in claws —the pose says where each claw goes and the elbow settles by itself, `Brazo`—, thruster; when working, a single wide light keyboard in front: since in the game it works seen from behind, that animation turns it three-quarters so its body does not hide it) and the 9 animations, and each robot with its shape, colours and accessories in `DISENOS`. Since the camera never moves, the 36 frames of each robot come out at the same size and in the same place, and from behind it is the same model turned around. It writes `art/blender/raw/robot-N-fila-M.png` and a `robot-N.json` (already aligned, how big a unit is, where the floor is); the cleaner puts that folder **on top of** `art/raw/` (the Qwen art is still there: `ARTE_ENCIMA=no` builds the atlas without Blender). Usage: `blender --background --python src/lib/office/art/blender/robot.py` from `panel/` (`-- --robots 3,7 --filas 1,3` for some) |
| `art/blender/vos.py` | **"You", made in Blender** with the parts, light and camera of `robot.py`: a big-headed figure with jointed arms and legs (shoulder and elbow, hip and knee), the tablet and the mug; each of its 16 animations is a list of 4 poses (`filas()`); the last three are carrying a cube in the free hand (from the front, from behind and standing). Cubes are not in the art: the game draws them, in their colour, in the hand of whoever carries them (`HOLD` in `draw.ts`; Blender reports the spot when it renders those rows, and for the robots it is between the two claws of their row 5). It writes `art/blender/raw/vos-fila-N.png` and `vos.json`. With that You, sitting is drawn with its row 10 on the sofa (the cleaner does not build the Qwen `sofa-vos-N` pieces). Usage: `blender --background --python src/lib/office/art/blender/vos.py` from `panel/` |
| `art/blender/muebles.py` | More pieces made in Blender, with what `robot.py` provides: the **sofa** (`sofa.png`), the **window** with the city at night (the game draws the sky of the current hour on top, on the glass: `drawSky`) (`ventana.png`, front view: the game slants it onto the wall) and the **cleaning robot** (`limpieza-fila-1` to `-4`: sweeping from the front and from behind, asleep and happy; `limpieza.json`; and its dock, `limpieza-dock.png`), the agents' **charging base** (`carga.png`) and the **plant** in its glass dome (`planta.png`: the dome has its faces flipped, so its back wall shows as a backdrop with the plant in front). Usage: `blender --background --python src/lib/office/art/blender/muebles.py` from `panel/` (`-- --solo sofa,ventana,limpieza,carga,planta,dron`); also the **drone** (`dron.png`) and the **elevator** (`ascensor.png`: only the structure; the game adds the glass and the lights) Also the **holo table** (`mesa-holo.png`: the table with its emitter; what floats above is drawn by the game) and the wall pieces, seen from the front like the window (`de_frente`): the **wall** (`pared.png`, a texture that fills the frame and repeats every two tiles, with matching edges), the **board** (`tablero.png`, with the dividers at 28, 50 and 72 % that `drawBoard` expects), the **screen** (`pantalla.png`) and the **door** (`puerta.png`, with its two leaves exactly where `DOOR_LEAVES` in `draw.ts` says, which slides them to open it). With this, all the Office art comes from Blender; the floor, the desks and the racks are drawn by the game in code. **Careful when testing the panel with `next dev` in another folder** (`SKILLFORGE_DIST`): that folder holds links into `node_modules`; delete it with `cmd /c rd /s /q`, not `rm -rf`, which empties the packages they point to. And **each workstation's console** (`puesto.png`: the arc-shaped rail with its posts and the projector; the model's origin, the emitter, falls at the centre of the frame, and `desk.ts` places it from there). |
| `art/atlas.ts` | Generated: a single image with all the pieces and where each one is (`null` if there is no art yet) |
| `test/` | The tests: engine, flows («this event arrives → the robots do this»), camera, session reading, observability, workstations, colors, achievements, the building, the game's language and art cleaning (`ts-ext.mjs` resolves their imports without extension) |

**The screens** — [`panel/src/components/office/`](../../../panel/src/components/office/).

| File | What it does |
|---------|----------|
| `OfficePage.tsx` | The **Oficina** (Office) screen: the game full screen with a bar at the top (session; live, replay or demo); what you touch, the session and the diary open in windows on top |
| `OfficeCanvas.tsx` | The animated canvas |
| `Loading.tsx` | The loading screen, like a game's; if the session was just launched, it says it is starting |
| `NewSession.tsx` | The «Nueva sesión» (New session) screen (on its own if the project has no sessions; otherwise, with ＋ Nueva sesión): Sessions' form (`NewRunForm`), with the team resting behind |
| `NextSteps.tsx` | The «Cómo seguir» bar and window and the final report: the same components as the session's screen |
| `Console.tsx` | The holographic console: the live activity, the questions between agents and the send-backs (`ActivityFeed`, `ExchangesList`); it minimizes to a pill |
| `TaskBoard.tsx` | The task whiteboard as a hologram (or a zone's); when touching a task, the same detail as in the session (`TaskDetailView`) |
| `Terminal.tsx` | A robot's holographic terminal: what it does live; it follows it while it walks. Up to three open |
| `AgentCard.tsx` | An agent's holographic card, with the Chat button |
| `Cards.tsx` | An agent's deck inside its card (`Mazo`): cards for class (its role), weapon (tool and model), backup, powers (skills) and items (integrations); they flip when tapped and use the pager. The data comes from `/api/runs/<id>/cards`; in another PC's session only the weapon is shown, and in the demo the decks are made up (`demoCards`). Also the **achievement** cards with their rarity (`achievements` in `stats.ts`): first in the deck and revealed one by one at the end of the level (`Logros`) |
| `AgentChat.tsx` | The chat with an agent (the same as the session's), with attachments; one per agent, minimizable. It is part of the game: while answering it shows what the tool is doing and for how long (the chat activity after your message, tidied with `tidyActivity`) and the robot says it in the scene (`chatDoing`); when done, the robot says how the answer starts (`setChatting(…, answer)`, `chatExcerpt`) and, with the chat minimized, the answer shows up in a bubble over the robot (`GloboRespuesta`, it follows it with `actorScreen`) with «Ver completo»; above the text box there are **quick requests** (`RAPIDOS`) sent with one tap. On the phone (`mobile/app/src/office/chat.tsx`): the live activity and the quick requests |
| `Verification.tsx` | The rack's window: the running verification, how many passed and failed, and the history |
| `ObservabilityPanel.tsx` | The detail of the wall screens: usage, tasks and quality |
| `LevelComplete.tsx` | The end-of-level screen: it appears on its own when the session you watch finishes well; afterwards, with «Resultado» (Result) |
| `RobotAvatar.tsx` | A role's robot as a small image, for the cards and the tasks' detail |
| `OfficeFloating.tsx` | The small window that appears on its own when a session is working |
| `ViewInOffice.tsx` | The «Ver en la Oficina» button on a session's screen |
| `OfficeMini.tsx` | A session's office on its own, with nothing to click (the `/mini?run=<id>` screen): opensoma's home frames it in its little window |
| `BuildingScene.tsx` | The building's canvas (several offices): see «The building» |
| `holo.tsx` | The hologram style (frame, glow, sweep) the windows share |
| `window.tsx` | Move and enlarge the windows; it is remembered per window in `localStorage` |

**The hooks** — in [`panel/src/lib/hooks/`](../../../panel/src/lib/hooks/): `use-office.ts` (`source.ts` for React,
reading with `fetch`) and `office-preferences.ts` («Abrir sola al iniciar una sesión», Open on its own when a session
starts, for this browser).

## The phone

The app (`mobile/app/`) has the same Office. `engine.ts`, `draw.ts`, `camera.ts`, `minimap.ts`, `sprites.ts`,
`desk.ts`, `stats.ts`, `demo.ts`, `source.ts` and `art/atlas.ts`, and the building's files (`building.ts`,
`building-draw.ts` and `art/building-atlas-clara.ts`), are copied to `mobile/app/src/office/game/` with
`node scripts/copy-office.mjs` (from `mobile/app/`): after changing them or regenerating the art, they have to be
copied again. That is why `lib/office/` cannot import anything from the panel. The phone's windows are its own
(`mobile/app/src/office/`), adapted from the panel's. More in [09 · Phone and bridge](09-mobile-and-bridge.md).

## The building (several offices)

When a project is worked on from several offices (one per PC), the game shows them as a **cutaway building, with two
offices per floor**: a wing on each side, and the hall with the lifts in the middle (so it is wide and uses the
screen, instead of a tower). Each wing shows **its real office** (the same room as the Office screen, alive, with its workstations,
its board and its team working, at half size), and on the front three lifts go up and down with each office's person,
with their sign. **Each office has its colour**: each one's You wears a suit of that colour and their sign says its
default team ("Backend Java"; without a team, the PC's name), in the building (walking, riding the lift or crossing to
deliver a request) and **inside its room**, where they also get a ring of that colour at their feet; that is how you
tell whose each You is, since otherwise they all look the same. The colour comes from the PC's name (`officeHues` in
`building.ts`), so it is the same on every PC and on the phone without them agreeing on it; only the blue of the suit
is painted (`dyeSuit` in `sprites.ts`: skin, hair and tablet stay the same). With a single office there is nothing to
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

**The ground floor is the project's reception.** On the pavement are the **fronts of the project board**, one cube
each: lit when it can start, dark when it waits for another, amber when an office has it and green when finished. They sit on the **fronts deck**: a platform on the pavement with a marked slot for each cube (27; the art says where, `medidas.frentes`, and `frontSpot` places them there), with the plants at its ends, away from the cubes. If there are more fronts than slots they are **stacked** (up to three per slot: 81; `frontSlot`), and the first ones in the list — those that can start — always stay on top, visible and within reach; below go the rest (in progress, waiting, finished). All of them can be clicked (`frontAt` answers for the one in front, in drawing order: `frontOrder`); only past 81 does the «+N» appear. The one that can start projects a beam upwards, the one in progress makes its slot pulse and the finished one carries a tick.
Clicking one opens its card, a holographic window like the others in the Office (`HoloDialog`) (status, who it waits for, who it is assigned to, what it delivers) with **Lanzar sesión**
(Launch session) and, if there is more than one team, which one.

**Launching from a cube is shown.** The session is launched right away (the same request «Nueva sesión» (New session)
makes from a project task, with the order built by `lib/project-task-order.ts`) and, while it starts, this PC's person
runs the **errand** (`Errand` in `building.ts`): if it was upstairs it comes down in the elevator, walks out to the
pavement, stops in front of the cube, picks it up, goes back to the cabin holding the cube up, rides to its floor and
walks into its wing. When it has arrived **and** the session already has its id, the Office enters this PC's office on
its own with that session live. If the launch fails (another PC took the front first, there is no connection), the
errand is cancelled (`cancelErrand`), the cube stays in its place and the reason is shown at the top. It is the only
time someone is seen on the ground floor: the rest of the time they come and go from inside. **Con más detalle…** (With
more detail…) opens «Nueva sesión» (`/sessions?tarea=<id>`) to refine the order before launching.

**The rooftop is alive** (`roofLife` in `building-draw.ts`, drawn on top of the art, which is a still picture): the fans
of the air units spin, the communications gear comes alive (it is in the Blender picture — a lattice tower with panels and links, the radar pedestal, a radome, a satellite dish and two masts — and its measures come in `medidas.terraza`; `roofGear` draws what moves on top: the radar antenna turning with its beam and, floating above, its **holographic screen**, which marks each drone where it really is when the sweep passes over it; the waves leaving the tip of the tower and the lights of its platform; the pulsing radome; the signal going up from the dish; and the beacons) and a few drones (a quadcopter made in Blender, the `dron` piece of the art; the game adds the spinning propellers, the belly light and the beacon, each in its own colour, using `medidas.dron`) come and go between the two helipads.
The positions are those of `art/blender/edificio.py`. When one of the rooftop ones lands on its helipad it **charges its battery** (`charge`): the ring lights up and projects a tube of light, energy rings rise and close over it, and above it a battery in its colour fills up until it is time to leave again. Three more drones are the **guards**, which fly around the whole building on the outside (`patrolDrones`) doing their round in stops: they advance a stretch, hover in front of the building and sweep it with their searchlight (a beam in their colour to the face in front of them, with a pulsing reticle), and move on: two circle it in a spiral, from the pavement up past the rooftop and back, each in its own direction, and another one inspects the front, going back and forth across it. They never cross the building's footprint, so which side they are on is enough to know whether they are hidden (`droneHidden`): the ones passing behind are drawn before the building and the rest at the end.

The **demo** is still there (Office → Demo → **Varias oficinas**, Several offices): nine invented offices, to show it
without other PCs.

**On the phone** there is the same building, on the **Pisos** (Floors) screen
(`mobile/app/src/office/building.tsx`, a DOM component like the Office scene, with the logic, the drawing and the art
copied from the panel). It appears at the top when the project is on two or more of the linked PCs: each PC is an
office with its team, with its name written over the wing (`labels`: there is no pointer to hover with), and the
fronts are on the pavement. Tapping an office switches to that PC (the one already being watched opens its Office) and
tapping a front shows what it is; one finger drags and two pinch to zoom. From the phone the fronts are viewed: they
are taken and launched from the PC.

Still to do: make the lift trips mean something (a session starting, a front finishing) and replace the flat building
on the panel's Floors screen (`components/floors/Building.tsx`).

| What | Where |
|------|-------|
| The model, in Blender: the ground floor with its entrance, an empty floor that stacks (two wings, each the size of an Office room, and the hall), the roof, the lift cabin and the rooftop drone | `lib/office/art/blender/edificio.py` → `art/blender/raw/edificio-*.png` and `edificio.json` |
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

**A smart building, in a park.** Nothing robotic is left: the drones (rooftop and patrol), the communications tower,
the radar with its screen, the radome, the dish and the beacons were removed, with everything that animated them. The
**rooftop** (`terraza_verde` in `edificio.py`) is that of a modern building: on one wing, a garden (lawn, planters
with trees, a wooden deck with benches and a parasol); on the other, solar panels; over the hall, two skylights; and
at the back, the air units. Around it goes its **block** (`drawLandscape` in `building-draw.ts`, drawn with code
before the building), small on purpose: the asphalt, the sidewalk with rounded corners and its curb, the crosswalks,
a few lawn beds with trees at the corners, a green island with pines across the street and a car that passes now and
then. What follows describes things from the earlier rooftop (drones, radar) that are no longer there.

**The building is daytime**, like the office: the model was first built at night and its colours are turned into the
daytime ones in a single place (`CLAROS` in `edificio.py`: white, light-blue glass, no outlines, the even light of
`oficina_clara.py`). It is **deep** (each room brings its kitchen at the front: `SALA` is 25.5 tiles deep) and **tall**
(otherwise the slab above would only let the kitchen show). `building.mjs` builds `art/building-atlas-clara.ts`. The
drawing (`building-draw.ts`) puts the hall floor with the light tiles, a glass that veils (instead of darkening)
another PC's office, white labels, and whoever rides the lift or crosses to deliver something as **a person in a
jacket** in their office's colour (`vosLook`), the same as in their room: they walk facing where they go (the rows of
the people sheet, not those of the earlier You sheet). The screen turns on each room's kitchen (`setKitchen`) and puts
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

## The bright office (people you dress)

The Office is a **daytime** office, with desks, monitors, chairs and **people** you dress. There used to be a
futuristic scene with robots as well, chosen at the top of the screen: it was removed (the selector, the night
building and the robot portraits). The engine did not change for that: who walks where, the workstations, the board,
the cubes, the questions. `draw.ts` still holds some drawing from that scene —what shows for an instant while the art
loads, and the board and the wall screens, which keep their earlier art—: it goes away as each thing moves to the
daytime art. In the code, the daytime things are still called «clara» (`clara`, `LIGHT`, `atlas-clara.ts`).

- **How it is chosen**: `loadLightArt()` (`sprites.ts`) returns the usual art plus `clara` (`LightArt`, from
  `people.ts`). `drawOffice` records that art in `LIGHT` and each part that changes checks it: the floor and the
  walls (bright, drawn with code), the frames of what hangs on the walls (screens, window, door), the workstation
  (`drawLightDesk`: the desk, what its three monitors show depending on what the agent is doing, and the chair, which
  goes after whoever is sitting; when the agent talks to another over a question or a return, the middle monitor —the
  one with the camera— shows the **video call**, `drawMeet`: the other one large, oneself in a small tile, the
  buttons, the border in the colour of what it is and the voice bars of whoever is speaking), the furniture (filing cabinet, sofa, meeting table, plant, coffee bar), the agents
  and You. The rest is the usual. Edges are smoothed (the usual office uses hard pixels).
- **The people** (`people.ts`): each agent is a mannequin with a **look** (`Look`): gender (two silhouettes), top
  (T-shirt, shirt, jacket, hoodie), bottom (trousers, shorts, skirt), hairstyle (seven, or no hair) and the colours of
  skin, hair, clothes and shoes. The art brings one sheet per dressed body and one per hairstyle, with the same 9
  animations as the robots (`frameOf` does not change), painted with **marker colours** (one per zone). `personSheet`
  builds the sheet for each look —the body, with the hair on top— and `recolor` swaps each marker for the chosen
  colour keeping shadow and highlight. That way no colour combination has to be drawn: 24 bodies and 7 hairstyles are
  enough for any colour.
- **The default look** comes from the role's name and its place in the team (`defaultLook`): always the same, and two
  neighbours do not end up identical. **Vestir al equipo** (Dress the team, `LookEditor.tsx`) changes it: it is saved
  per role in the project (`.opensoma/oficina/aspectos.json`, `engine/src/lib/office-looks.mjs`,
  `/api/office/looks`), so it applies to every session and both the PC and the phone see it (the phone only reads
  it). In the demo, what you choose stays for that view only.
- **The art** is made in Blender, without a dark outline and with soft shadows: `art/blender/persona.py` (the
  mannequin; it renders the dressed body and, separately, each hairstyle already cut by what hides it) and
  `art/blender/oficina_clara.py` (the furniture, one unit per tile, with the floor point it is placed by and the
  corners of the monitors' screens). `art/light.mjs` builds `art/atlas-clara.ts` from that, kept apart from the usual
  atlas: it is only downloaded if someone opens the bright office.
- **The kitchen**: in the bright office nobody charges; the team rests in a **kitchen** added at the front of the room
  (`setKitchen` in `engine.ts`, which the screen turns on with the bright style: the floor grows `KITCHEN_DEPTH` tiles;
  the usual office keeps its charging bases). `layoutKitchen` builds its furniture and its **spots**: against the left
  wall the fridge, the counter (coffee machine, sink, microwave, cupboards), the water dispenser and two vending
  machines (soft drinks and snacks: whoever buys chooses with their back to you, the slot lights up, the can or the
  packet drops and they turn around drinking or eating); then, across the
  width and repeating while it fits, a breakfast bar with stools, tables with chairs, a sofa with its coffee table and
  a place to chat standing. Whoever is left without work picks a free spot (`chargerOf` returns theirs) and every 14 to
  30 seconds moves to another (`kitchenTick`; with the session stopped they stay where they are). The drawing shows
  what is done at each spot (`kitchenFrame`, with the people's rows 10 to 14): they use the coffee machine, the fridge,
  the microwave or the dispenser from behind and then turn around drinking or eating; they sit facing you with their
  mug; they chat. While someone uses them, the fridge opens, the coffee machine steams and the microwave lights up; and
  two who end up side by side (`mate`) talk in turns, with a little bubble. There is also a **games corner**: the TV
  with the console and, facing it, a sofa seen from behind; the two who sit there play (backs to you, controller in
  hand) and while someone is there the TV shows an original platform game, drawn with code (`drawTvGame`); with nobody,
  it stays off. The breakfast bar is drawn in slices, so
  whoever sits behind it or walks in front looks right.
- **The game's windows** (an agent's card, the board, the diary, observability, the chat, the requests, the level
  end, each agent's console) are **light panels**, the same daytime as the scene (`HoloFrame` and `HoloDialog`, in
  `holo.tsx`): frosted white glass, dark text, the office's blue as the accent, a colour strip on top and a soft
  shadow. (They went through black glass with cyan, a translucent lilac and a midnight blue: over the daytime
  office, dark clashed and translucent washed the texts out.) The colours come from variables (`--holo-line`,
  `--holo-text`…); the content uses the panel's **light** colours even when the panel is in dark mode (the
  `oficina-dia` class, which in `globals.css` carries the same colours as `:root`). The **deck cards** are light too: white, with
  their kind's colour in the top strip, in a veil coming down from it and in the border, and the lettering in that
  colour darkened (`--tinta` in `Cards.tsx`). An agent's console is the same glass, more transparent.
  Same on the phone (`HOLO` in `mobile/app/src/office/holo.tsx`).
- **The filing cabinet** (against the left wall, next to the bookshelf; `cabinetOf` in `engine.ts`): an office filing
  cabinet with two columns of drawers, made in Blender closed and with one drawer open (`archivador` and
  `archivador-abierto` in `oficina_clara.py`). It is where folders come from and go back to: whoever **takes a task**
  goes by it first, opens a drawer (the `file` step, which lasts `FILE_MS`; `world.cabinet` says who is using it and
  until when), takes the folder out, goes to the board to touch its card and returns to their desk; whoever
  **finishes a task** takes the green folder to the board and then files it in the cabinet. **You also leaves the order's folders there** when the
  session starts (they used to go on a table: the table is no longer used for this), and the order's label and the
  final report stay on it; touching it opens the report. That is why, for the game, the cabinet is the `mesa`
  furniture (the name from when all that was left on a table): whatever looks for «the table» finds it; the long
  table in the meeting room is `mesa-sala`. While the drawer is open, whoever uses it is seen from behind reaching
  out (row 14).
- **Folders instead of cubes.** What is carried from one place to another (a task, a return, the order, your answer,
  the delivery package) is a **folder** in the colour of what it is, with its tab, a sheet peeking out and its label
  (`drawCube` and `heldCube` in `draw.ts`, which keep the name from when they were light cubes; in the engine they are
  still `carrying` and `CARRY_COLOR`). The order's folders are kept in the filing cabinet; the **code map** (the cube
  hologram that floated above) is no longer drawn in the office: it lives in the «La sesión» window, as a list of the
  files the team touches, with clashes (two agents changing the same file) first and in red (`CodeFiles` in
  `OfficePage.tsx`, with `codeMap` from the engine). In the building, whoever goes down for a front or
  crosses to deliver something also carries a folder (`carriedCube`), and the **fronts on the sidewalk** are standing
  folders, in the colour of their state (`drawFronts`).
  Wherever this document or the guide says «cube» for something someone carries, today it is a folder.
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
  - **Another office's visit** (`setVisit`, which is not a session event: the screen sets it, like `setChatting`):
    while there is an unanswered request from another office to this one (`project.board.requests`), their You —in a
    jacket of their office's colour, with their name— comes in through your door and sits down; You sets up the
    meeting with the agents concerned: the team lead and the roles the request names in its text (or those passed in
    `roles`). On coming in they say hello and, once seated, they **talk**: one bubble at a time (`tickVisit`: the visitor says
    what they came to ask, You replies —`boss.say`—, whoever came from the team weighs in, and so on). When it is answered, You walks to their seat and hands the answer over (`visitOut`): the
    visitor says thanks and leaves through the door with it, and everyone goes back to work. The demo brings a visit
    (the `office_visit` and `office_visit_done` events, which the game understands for the demo and replays).
  The drawing (`draw.ts`): the rug on the floor, the table in stretches (those at the back stay behind and those at
  the front, in front), a chair per seat (`silla-sala-*`; the front one, seen from behind, goes after whoever sits),
  those seated facing us with their cup (row 12) or with their back to us (row 2), You talking (row 13) and the
  visitor (`drawVisit`). The pieces come from `oficina_clara.py` (`mesa_sala`, `silla_sala`, `pizarra_sala`).
- **There is no sitting corner in the room any more**: the sofa, the coffee machine and the round table were removed.
  **You's free time is in the kitchen**, like the team's (`bossLounge`, `pickLounge` in `engine.ts`): You comes in,
  makes a coffee and then moves to any other spot (a sofa or a table, the console, the fridge, the vending machines),
  with the same animations as the agents (`kitchenFrame`). Whoever goes for a coffee while waiting also goes to the
  kitchen's coffee maker (`coffeeOf`). The order's folders and the report stay in the **filing cabinet** (see below). The workstations start at the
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
- **The verification rack** is still a rack, with its LEDs and its status bar (`drawRack`), now as white cabinets with
  a dark glass door. The **bookshelf** stays as decoration: a low unit against the left wall, under the screens.
- **The vacuum and the drone** have their bright version too (`aspiradora`, `aspiradora-2`, `-dormida`, `-feliz`,
  `dock-limpieza` and `dron` in `oficina_clara.py`): a dark robot vacuum with its blue ring and a little screen with
  eyes (its brushes spin while it moves or sweeps, it sleeps on its dock with its "z" and gets happy when done), and a
  blue four-rotor drone. They do the same as in the usual office; only the drawing changes (`drawCleaner`, `drawDock`,
  `drawDrone`).
- **The camera**: the bright office can always be zoomed and moved, not only with a large team (`cam.free` in
  `camera.ts`, which the screen turns on with the bright style). It starts showing the whole room, with the kitchen up
  to the front tip, and stays where the viewer takes it; it has the same minimap and the same buttons.
- **In the building** each wing is drawn in the chosen style (without the kitchen: there each one rests at their spot); **You** is one more person, in a jacket (in their
  office's colour if the project has several).

## The art

It is opensoma's own (generated with Qwen following [the art requests](office/ART-REQUESTS.md): style, sizes and the text to request each piece, the robots and You); it does not use bought kits or other games' art.
What changes with the session (cards, charts, lights, the rack, the zones' boards) is drawn with code on top. If a
piece is missing, `draw.ts` draws it with shapes, so with `atlas.ts` in `null` the Office still looks complete.

## Tests

```bash
cd panel && npm test
```

Runs `src/lib/office/test/*.test.mjs`, and also those in `src/i18n/test/` and `src/lib/test/`, with Node 22.6 or newer
(it loads the `.ts` without compiling).
