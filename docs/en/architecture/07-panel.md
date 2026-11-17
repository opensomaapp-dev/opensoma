# 07 · Panel (`panel/`)

The panel is opensoma's whole interface: a **Next.js 16 (App Router) + React 19 + Tailwind** app, which runs on
`localhost` inside opensoma (there is no web version: to program it, it can be started with `next dev`). It has no users
or database: it reads and writes the open project's files.

> ⚠ Next 16 has big changes compared to earlier versions. Before touching routes, *proxy* or configuration, read the
> guide the package brings: `panel/node_modules/next/dist/docs/` (see `panel/AGENTS.md`).

## Layers

```
browser
  components/<area>/*.tsx      screens and pieces ("use client"), data with @tanstack/react-query
        │ fetch
  lib/api/*.ts                 client: one function per endpoint (parseJson → ApiError with the server's message)
        │ HTTP /api/...
  app/api/<resource>/route.ts  routes: validate (zod), call lib/fs and return JSON (errorResponse)
        │
  lib/fs/*-fs.ts               server: reads/writes the project; reuses the engine with  @opensoma/* → engine/src/*
        │
  engine/src/ (opensoma's engine)     loadTeam, collectConsumption, requestChanges, …
```

- **The panel does not duplicate engine logic.** It imports the `.mjs` modules with the `@opensoma/*` alias (for
  example `import { collectConsumption } from "@opensoma/run/observability.mjs"`). `turbopack.root` points to the
  repo's root for that to work.
- `getProjectRoot()` (`lib/fs/packs-fs.ts`) = `SKILLFORGE_PROJECT_ROOT` (opensoma passes it) or the current directory.
- [`src/proxy.ts`](../../../panel/src/proxy.ts) protects `/api/*` with the rules in `lib/request-guard.ts`: local `Host`
  (it cuts DNS rebinding), `Origin` equal to the panel's **with its port** (another website, or another page served on
  the same PC, cannot ask it for anything), nothing with `Sec-Fetch-Site` `cross-site` or `same-site` and, when opensoma
  starts it, that start's credential in the `x-opensoma-token` header (`lib/panel-token.ts`: opensoma passes it in
  `OPENSOMA_PANEL_TOKEN`, it is read once and removed from the environment so the agents do not inherit it). The only
  exception is the OAuth login's return (`GET /api/tools/oauth/callback`), which only needs the local `Host`. With
  `next dev`, without opensoma, the credential is not required.

## Routes (`src/app/`)

```
app/
  layout.tsx, page.tsx              root → redirects to /home
  (app)/layout.tsx                  AppShell: Sidebar + PanelUpdateNotice + providers
  (app)/home                        home dashboard (KPIs, usage, recent sessions)
  (app)/sessions                    Sessions (list paged 10 at a time)
  (app)/sessions/[id]               a live session (RunLive); /revision: the delivery reviewer
  (app)/teams                       installed teams (default, remove, edit) and the packs' ones
  (app)/teams/architect             Build with AI (one or several teams, rehearsal, save as pack)
                                    (components/architect/ArchitectPage.tsx: the proposal with its summary in numbers,
                                    tabs Team / Proposal / Skills and rules / What you asked for, and the actions on the
                                    right: InstallPanel, ChangeRequest, SaveAsPack)
  (app)/teams/build                 edit a team (components/team/TeamEditor.tsx): the stages full width, one below the
                                    other; in «Por cada tarea», the ones that do and the ones that review; a family's
                                    roles (redactor-1…8, blocksOf/familyOf) in a group that folds from FOLD_FROM (4)
  (app)/tasks                       Progress: sessions and tasks in a compact list, with filters (/board redirects here)
  (app)/specs                       specifications
  (app)/memory                      Project memory: Brain, Architecture, Explore, Galaxy and Notes (see doc 06)
  (app)/code                        VS Code-like editor (Monaco + terminals + chat with an agent + comments)
  (app)/chat                        direct chat with a tool
  (app)/observability               AI usage: KPIs, charts, calls (paged 25 at a time on the server) and file reads
                                    (how much the agents reread)
  (app)/office                      the Office: a session's team as a pixel-art office (see «The Office» and doc 16)
  (app)/floors                      Floors: this project on all the account's PCs (components/floors/: the building,
                                    the shared board, costs, the pulse, organization, audit; see doc 18)
  (app)/tools                       old address: redirects to /integrations (Settings → Integrations)
  (app)/phone                       old address: redirects to /mobile (Settings → Mobile, connect the phone)
  (app)/(config)/…                  Settings with tabs: settings, keys, integrations, consoles, mobile, welcome
  (app)/(project)/…                 Project with tabs: packs, templates
  mini                              a single session's office, without menu or bar (?run=<id>): opensoma's home shows
                                    it in its little window (it goes outside (app))
  api/…                             one folder per resource (runs, team, teams, board, shared-board, audit, specs, code,
                                    observability, …)
```

The `(config)` and `(project)` groups do not change the URL: they share a `layout.tsx` with `SectionTabs`.

## Menu

[`components/layout/Sidebar.tsx`](../../../panel/src/components/layout/Sidebar.tsx): groups **Inicio · TRABAJO** (Home ·
WORK: Sessions, Progress, Specifications, Memory, Code, Chat, Observability, Office, Floors) **· EQUIPOS** (TEAMS:
Teams, Build with AI, Project) **· Configuración** (Settings). Each item has its `match(pathname)` function to mark itself active.

## The Office

It is part of the panel: the game in `src/lib/office/` (without React, it is copied to the phone), its screens in
`src/components/office/` and its hooks in `src/lib/hooks/` (`use-office.ts`, `office-preferences.ts`). What is in each
file and how it is integrated: [16 · The Office](16-office.md). Here, how it works inside.

**Office**: a session's team drawn as a futuristic office with robots, in isometric view. It has its own game engine
(`engine.ts`, without React), which turns the events of `events.jsonl` into robots: `step_started` → it works at its
workstation (`desk.ts`: without a desk or seat, because the robot brings its keyboard; the console on the floor (an arc-shaped rail with the projector, the Blender piece `puesto`), the emitter ring and three holographic panels in an arc that wrap around the robot: two animated according to what it does: IDE, console, documentation or test results, chosen by its
last activity; without partitions between workstations: the room stays open), `handoff` → it carries the data cube
along the aisles to the other's workstation, `person_question` → it raises its hand, `gate` → it waits at the person's
door (and the person appears next to it), `tool_limit` / `tool_failed` → shift change, `waiting_limit` → it runs out of
battery, `handoff`, `question` and `answer` → also, what is pending: `world.links` with `addLink` and `resolveLinks`,
drawn by `drawLinks` (arc thread and icon over the robot) and `drawRipples` (the receiving workstation's wave; its
screens blink in `desk.ts`), see [`office/FLOWS.md`](office/FLOWS.md) F9; `verify_*` → the rack (`drawRack`: two cabinets
drawn with code, one per tile of the furniture's width, with LEDs that follow `world.rack.state`) and the drone, and the
tests screen counts the ones that passed and failed, `consumption_alert` → the usage screen turns red,
`run_status: done` → they celebrate in front of the whiteboard. Without work for a while, each robot goes to charge at
its base. It reads the events defensively (a new or incomplete event is ignored) and **only reads** (`GET /api/runs`,
`GET /api/runs/<id>?since=N`, `GET /api/observability`), except the **chat with an agent** (`AgentChat.tsx`, opened from
the card): it uses the same API as the session screen's chat (`/api/runs/<id>/chat`) and its attachments
(`components/chat/attachments.tsx`), so the conversation stays in the session. There can be one chat per agent: the
page keeps the list; the unfolded one goes on the side and the others are pills at the bottom, all in the same
container (minimizing does not restart them) and all keep reading, also with the window in the background: if an
answer from the agent arrives with the chat minimized, the pill notifies until you open it.

**The session's flows** (design in [`office/FLOWS.md`](office/FLOWS.md), built in parts). Each animation comes from a
real event. A task's cycle (part 1): with `task` → `running` the robot goes to the whiteboard and the card stays in its
previous column (`world.held`) until it touches it (the `card` step of its plan); `holder` (in `TaskInfo`) says who has
the cube, and when another role starts on the same task (`step_started`) the one that had it takes it over (the engine
does not send its own event for that hand-off). `handoff` is always a send-back: orange cube (`carryKind: "back"`),
`returns` +1, the «Vuelta N» sign (`world.deskNote`) and, if whoever sends it back is not a role (the verification, the
integration), the drone brings it from the rack (`world.drone`); before, that created a «verification» robot. `task` →
`done` the last one takes it to the whiteboard (green); `blocked`, the card in red and the reason; finished with a
reason = skipped. The parallel copies (`role·2`) appear with a flash (`spawn`) and fade out when they finish (`fade` →
`away`, without deleting their workstation: they are reused). No animation cuts another one off for a robot
(`canWalk`): if it cannot walk, it is shown without walking. Applied at once (`instant`), nothing walks. Tests:
`test/flows.test.mjs`.

Parts 2 to 5 (all of [`office/FLOWS.md`](office/FLOWS.md)): **Vos** (You) is a character (`world.boss`) with its own plan
(`bossDo`: comes in, does its steps —`anim` with a row of its sheet, `pick`/`drop`, `table`, `sayTo`, `aside`— and leaves
with `hide`); the table belongs only to You: the robots work at their workstation (also the ones that plan; a question
between roles is going to the other's workstation and coming back) and `actor.meeting` only takes them to the rack,
which `homePoint` takes as their place; who plans, closes and delivers comes from `OfficeRunInput.stages` (from the
`teamSnapshot`); new cards appear on their own with a glow (`postCard`); the tool plate appears only during an
`actor.toolFx` effect; the drone can travel without a cube (scan), do the big lap (`world.lap`) or bring things from the
window (`flyTo`); the delivery flies with `world.flight`; the report stays in `world.table.report`. Tests:
`test/flows2.test.mjs`. **Live**, `source.ts` applies the session's state after the same batch's events (a `sync` item
at the end of the queue). If the first read brings no state (the just-launched session did not write `state.json` yet,
or it was read just while it was being written), it waits and reads again reporting `waiting` (the loading screen,
`Loading.tsx`, says «Arrancando la sesión», Starting the session); only if the session could not start
(`startFailed`) does it show the error. The whiteboard carries the team's tasks (`state.tasks`) and the closing ones
(`state.closeTaskInfo`), like the Sessions board. When leaving the screen, `source.ts` saves that session's world (in
memory and in `localStorage`, `opensoma.oficina.<id>`, every 3 s and on leaving; it expires after 6 h) with the last
animated event; on coming back it resumes it and reads only what is new (if the order read does not match, it is built
from zero). With the session stopped or halted, the robots without work do not go to their bases, and the step that was
running is considered cut (`cutSteps`: opensoma does not write its `step_finished` and redoes it on resuming, sometimes
with the same number and another role), so its robot does not stay working forever. On opening live, the history is
applied at once except what happened in the last minute (`RECENT_MS`), which is animated: with the session just launched
you see You coming in with the order. The console (`Console.tsx`) uses `ActivityFeed` (exported from `RunLive.tsx`,
with `bare`) and `ExchangesList` (from `ExchangesDialog.tsx`), and reads with `useRunStream`, like the session. The
screen (`OficinaPage`) decides what to show on entering (FA): the working session, the last one if it was halted or
waiting for you, or `NuevaSesion` (the form `components/runs/NewRunForm.tsx`, the same as Sessions', with the team
resting behind); `NextSteps.tsx` is FR's bar and window, with the same components as the session (`GatePanel`,
`ResumeButton` and `StopButton`, exported from `RunLive.tsx`; `PersonQuestions` and `RecoveryPanel`, from their own
files in `components/runs/`; when an action goes
well, `onActed` closes the window and the page puts `Cargando` (Loading) in its `glass` version, over the blurred game,
until `world.version` goes up with the event of what you chose or what the session waits for changes, or after 15 s;
on the phone, the same, with the scene blurred by `blur`), and `Informe` (Report) shows the `ENTREGA.md`
(`DeliveryReport`). The session's screen has «Ver en la Oficina» (See in the Office; `VerEnLaOficina`, in
`components/office/ViewInOffice.tsx`). While you write to it and the agent answers, the screen tells the engine
(`setChatting`): the robot goes to its workstation and works; when the chat ends, if it was the chat that put it to
work, it is free again (a session step that arrives meanwhile is taken by that same robot, without creating another).
The holographic windows (`holo.tsx`) are black glass with a cyan glow. The card shows each agent's tool and model: what
the event says or, otherwise, the last thing its tool reported (`agents` from `stats.ts`, from observability's calls).

**The room grows with the team.** The floor is a grid of tiles (`layoutRoom(n)`): a 2 × 2 workstation per robot in rows
with aisles, a charging base for each one in front (without zones, in a single row: the room widens so they all fit,
because in a second row the robots in front cover the ones behind; if with zones an aisle needs more than one row, they
go staggered), the whiteboard and the door on the right wall, the window and the ceiling's **light tubes** (`byTube` in
`engine.ts` decides whether a hand-off or a question goes through the tube: always if the sender cannot walk and,
otherwise, alternating with walking according to `world.tubeTurn`; `sendTube` adds the capsule to `world.tubes`, the
`tick` reports when it arrives and removes it after `TUBE_FADE_MS`; `drawTubes` draws the tube only while it travels),
the **cleaning robot** (`cardSettled` calls `litter` when a card reaches «Hechas»: it leaves bits of paper in
`world.scraps` in front of the workstation; `tickCleaner` takes it out of its base, `dockOf`, takes it to the nearest bit
of paper, sweeps one at a time and each one goes to `world.sparks`, a spark (it leaves the cleaner after `SUCK_MS`: meanwhile the fragment spirals toward it, `drawSucked`, above everything so the cleaner does not cover it; the bits of paper are drawn as data fragments with `drawShard` and fall spinning from `Scrap.born`, which is not set when rebuilding what already happened) that `drawSparks` flies to the «Hechas»
column; then it celebrates and goes back; `settle` leaves the floor clean. Its `limpieza` sheet is smaller than a
robot's: it brings its `celda` in the atlas, which `sprites.ts`'s `robot()` respects), the **elevator** (formerly the teleporter; next to the racks. The `ascensor` art goes behind the robot, `drawPortal`, and the glass, the rings, the beam and the cap in front, `drawLiftFront`; `liftRise` says how far whoever travels has risen and `LIFT` keeps the model's measures. `portalOf`:
the parallel copies arrive there with `arriveByPortal`, except when building what already happened; a switch to a
fallback tool does `beamSwap`: go, the `beam` step that fades it out and shows it again in `BEAM_MS`, and come back;
`drawPortal` and `drawPortalBeam`) and the **coffee machine** (`coffeeOf`; `coffeeBreak` in the `tick` sends for coffee
whoever waits without quota or with a question for you for more than `COFFEE_AFTER_MS`, at most once per minute and only
with the session running; it comes back with `Actor.cup`; `drawCoffee`, `drawCup`. The robot's new fields are
optional, like the world's), the **code map** over the table (`codeMap` in `engine.ts`: the files the tools' actions
name, `fileOfActivity`, with who touched them and when; it joins the same file's full and relative path and marks a
conflict if two robots change it with less than 90 s between one and the other; `drawCodeMap` draws it as a hologram the table projects: a
tiny city with one building per file and one district per folder; `tableStack` says how tall it is, for the report
sheet, the signs and the tap), each robot's **thruster** (`drawThruster` in `draw.ts`: shadow, a halo in the role color added to the floor with `lighter` that pulses with the state and the hover height, a ring with three spinning arcs, the trail of where it came from —kept in a `WeakMap` of the drawing, not in the world— and four golden marks on the tile of the selected one), the **achievements** (`achievements` in `stats.ts`: the cards each role earns, with their rarity —`Rarity`— and the number behind them; they come from the tasks, the usage and `world.deeds`, where `applyEvent` counts per role the returns it made, the questions it answered or asked, the switches to a backup tool, the deliveries and the cards it used, also when rebuilding what already happened. The function only gives ids: `Cards.tsx` supplies names and texts in the chosen language. In the demo, `demoCards` in `demo.ts` makes up the decks and `cardAct` makes every step use a card), the **used card** (`cardOfActivity` in `engine.ts` recognizes in an agent's activity a skill —it opens its `SKILL.md` or asks for it with «Skill x»— or an integration —`mcp__server__action`, or `server.action` / `server_action` if the role has it—; it stays in `Actor.cardFx` for `CARD_FX_MS` and `drawCardFx` draws it next to the head, with its name in `drawLabels`. `setCards` hands the world each role's deck, which the page reads from `/api/runs/<id>/cards`; without it only what is named unambiguously counts. opensoma's board does not count), the **window sky** (`drawSky` in `draw.ts`, over the glass of the art —`GLASS`—: color bands by the PC's time, `hourNow`, or `world.hour` in tests; stars, sun, moon, clouds and the city `buildCity`, with little windows that light up at dusk), the **charging base lights** (`drawChargerFx`: free, a ring that opens; occupied, an arc in the robot's color that fills up and flashes; it is decoration, the engine keeps no real charge), three observability screens (usage, tasks, quality) on the left (the usage one, `drawPowerPanel`, is a
spaceship dashboard: bars per tool that rise gradually and each one's reserve, empty while `world.limits` has it
without quota, from `tool_limit`/`waiting_limit` until it works again on a step): they draw what the page reads every
15 s from `GET /api/observability?sesiones=<id>` (the same as the Observability screen, read-only), summarized by
`stats.ts` (in the demo, numbers invented from the office); touching them opens `ObservabilityPanel.tsx`, holographic,
with charts and tables per agent, tool and task. The robots walk along the aisles with a path of few turns that avoids
workstations and furniture (`route`). `draw.ts` projects everything isometrically, sorts back to front, tilts what is on
the walls and frames the camera so what is in the room (walls, workstations, bases and furniture) fills the canvas at
full width, even if the front tip of the floor ends up outside; it also tints the scene with the session state's
**ambient light** (`ambientOf` in `engine.ts` chooses the color, from most to least urgent; `drawAmbient` draws it from
the edges and the ceiling with a fade between colors), knows what is at each point of the screen (`hitOffice`) and
where each robot's head is (`actorScreen`). When the session being watched turns `done`, `OficinaPage` opens the
**end-of-level screen** (`LevelComplete.tsx`; not one that was already finished when opened, but the «Resultado»
button remains), with what `levelResult` (`stats.ts`, without React) computes from the office and its observability.
Touching a robot opens its **holographic terminal** (`Terminal.tsx`): HTML over the canvas that follows the robot on
each frame (it moves its position with `requestAnimationFrame`, without redrawing React), with a beam of light (an SVG cone with a gradient that opens up to the edge of the terminal, with data packets travelling inside, moved in the same frame) from its
head; it shows the lines the engine keeps in `Actor.term` (actions, what it writes, start and end of each step; the
last `TERM_MAX`, also the ones from before opening the Office). Up to three can be open. Touching the rack opens the
**verification** (`Verification.tsx`, in a `HoloDialog`): it comes from `world.verifs`, which the engine builds with
`verify_started` (task, command, who took it, time) and completes with `verify` (passed or not, `durationMs` and the
end of `output`); the last `VERIFS_MAX` are remembered with up to `VERIF_OUTPUT_MAX` characters of output, because the
world is saved in the browser. Your door (with nothing to approve) also opens a `HoloDialog`. **Several offices:** with the project on
two or more PCs, the Office starts in **the building** (`BuildingScene.tsx`, `lib/office/building.ts`,
`lib/hooks/use-project-building.ts`): one office per PC and the board's fronts on the ground floor, to launch them
from there ([16 · The Office](16-office.md), "The building"). **Large teams**
([`office/BIG-MAP.md`](office/BIG-MAP.md), step 1): if the whole room does not fit on the screen with the readable zoom
(`LEGIBLE`, screen pixels per art pixel), the Office screen's canvas creates a camera (`camera.ts`) and notes it in the
world (`attachCam`, a `WeakMap`: it is not saved and the engine does not see it). `draw.ts`'s `viewFor` uses it in the
drawing, in `hitOffice` and in `actorScreen` (the terminals); without a camera (small team, the small window, the
phone) it is `viewOf`, which fits the whole room. On each frame, `stepCam` decides who is in charge and travels smoothly
towards what it looks at: «follow the action» (`interest`: your approval, a question, something stuck, You, a hand-off
or the rack, whoever just spoke; it stays `DWELL_MS` unless something more important appears), the touched robot or
nothing if you moved it by hand (drag, arrows; the wheel zooms in or out with limits). With a camera, the workstations
and robots out of frame are not drawn (`visibleRect`). Careful with `shadowBlur`: it is expensive for the graphics card
and applies to every primitive drawn while it is set; the workstation screens (`desk.ts`) use it only on the
background, and with the camera on (large team) they do not use it (with 50 agents, setting it on each little line
dropped the drawing to 7 frames per second, and even only on the background, with 24 workstations working, to 20). The
minimap (`minimap.ts`) is drawn in the same frame. From `ZONED_FROM` workstations, `layoutRoom` lays out the room **by
zones** (step 2): each workstation's zone comes from `zoneKeyOf` (the team's stages, `world.stages`: planning; closing
and delivery; and the ones that work, grouped by role without the final number), from back to front, each one a
rectangle with its workstations and an aisle behind with its members' charging bases (`room.chargers` goes per
workstation, not per robot). Small zones share a band (`packZones`, with `ZONE_GAP` free columns between them and
`BAND_GAP` tiles of free floor between one band and the next, so it does not look crowded) and the width is chosen so
the room is as square as possible (a long strip forces going through it end to end). `room.zones` keeps each zone (with
`yc`, where its aisle starts); `drawZones` draws its floor with code (tint and grid of its color with little lights at
the crossings; the aisle, darker, with its border), and each zone's board hangs on the **left wall**, at its
zone's height (`WallItem` of type `zoneboard`, with `zone` and the zone number in `index`; `layoutRoom` places them one
after the other without overlapping and `drawZoneWall` draws them with code, with the frame in the zone's color). At
first it was a totem standing or floating at the tip of the aisle, but in the isometric view it covered the
workstations behind; on the wall, which is at the back, it covers nothing. By zones, the three observability screens
move to the right wall, between the rack and the whiteboard (the room is at least 28 wide), and in the free stretches of
that wall `layoutRoom` puts the **progress per zone** (`progress`, on the longest stretch: `drawProgressWall`, a bar per
zone with what is done, in progress and stuck) and the **news ticker** (`ticker`, on the other stretch if it fits or
higher above the progress: `drawTickerWall`, the latest of `world.feed` running); both have a fixed height (`fixed` in
`WALL_ART`) and open the whiteboard. The tip of the aisle stays free (`zone.sign`: `basesPerRow` leaves that last spot
without a base) and the path ends there. The zone's board (`zoneBoards` in the engine, only for display: the zone of the
robot working on it counts it as in progress; if nobody, its owner's if it is stuck, or the cube's, or its role's, in
its column; the zones that already did their part, as done, except the ones that come after if the task went back;
`zoneTasks` gives each zone's list, and touching its board (`hitOffice`: `{ kind: "board", zone }`) opens
`TableroTareas` with only those tasks, with each one's real status like the full whiteboard) and the wall whiteboard
(`drawBoard`) stays as a summary with the totals; with a small team (without zones) nothing changes. The board's frame
pulses and blinks red if there is a stuck one; it has no sign with the name (without `shadowBlur`). The minimap paints
the zones. A hand-off to another zone, or to more than 10 tiles, always goes through the tube (`byTube`). **Edge
notices** (step 3): `edgeAlerts` gives, for whoever waits for your approval, asks you or got stuck and is out of frame,
the point on the edge in the direction of its robot; the canvas shows them as buttons (the list with React, the
position on each frame with refs) and touching them calls `focusOn`, which sets the camera to follow that robot.
`focusOn` is also used by the card's «Ver en la oficina» shortcuts and by a task's robots on the whiteboard (`locate` in
`OficinaPage`, which also opens its terminal). To see it without a project: Demo → **Equipo grande** (Large team;
`demo.ts`'s `demoBigRun`, the `demo` source with `big`): about 50 agents generated with code, where each task is a dev →
tester → reviewer chain and whoever tests or reviews does not overlap (without parallel copies). The scene's windows
(the console, the chat, the terminals and the holographic `HoloDialog` ones) are **moved and enlarged** with
`window.tsx`: they are dragged from the top strip (outside buttons and fields, `onGrip`), enlarged from the bottom-right
corner (`Esquina`) and go back to the usual with a double click at the top. What is chosen is saved per window in
`localStorage` (`opensoma.oficina.ventana.<id>`) and applied with `clamp`/`min` in CSS, so it fits even if the screen
shrinks. The terminal moves on every frame: moved (or enlarged) it stops following the robot and stays there (the beam
keeps pointing at it); its size is remembered for all, the place is not. The whiteboard's cards slide to their new
column when a task changes; touching it opens `TaskBoard.tsx`, a hologram (the style is `holo.tsx`, the same as each
agent's card, `AgentCard.tsx`, which opens from a robot's terminal; always dark: it carries the `dark` class) with the
tasks per column (with scrolling) and, when touching one, the same detail as the session's screen inside the hologram,
with «Volver al pizarrón» (`TaskDetailView` from `components/runs/TaskDetailDialog.tsx`, which only reads; the session's
dialog uses that same view). Each task shows the robots of whoever worked on it (`taskInfo.workers`, in order of
arrival) with `RobotAvatar.tsx`, which draws the same model and color as in the office (`draw.ts`'s `robotOf`). In «Lo
que hizo el equipo» of the detail, each step carries its agent's robot (or both, in send-backs and questions):
`TaskDetailView` accepts `renderAgent(role)` and the Office passes `RobotAvatar`; the session's screen does not pass it
and it looks as always (the panel does not depend on the module). In the demo there is no session to read: the detail
comes from what the engine keeps of each task (`taskInfo`: title, owner, verification and history). The floor goes with
code (dark glass with a fine neon grid), not with the tile art: the pixelated texture looked busy and dulled what was
on top.

| Piece | Where it hooks in |
|-------|-------------------|
| `/office` screen (the full-screen game: live, replay a session with its pace compressed, or a demo with an invented team; the detail and the diary in pop-up windows) | `src/app/(app)/office/page.tsx` |
| Menu item | `/office` in `Sidebar.tsx` |
| Bar title and the small window that appears on its own when a session works (it reads the list every 15 s only if it is on) | `TITLES` and `<OficinaFlotante />` (`components/office/OfficeFloating.tsx`) in `AppShell.tsx` |

**The art** is opensoma's own: an isometric futuristic office with robots, generated with Qwen according to
[the art requests](office/ART-REQUESTS.md). What Qwen returns goes to `art/raw/`; `art/clean.mjs` (with `sharp`) removes the magenta background,
shrinks it to the game's size (a floor tile measures 32 × 16) saved at double resolution (`ESCALA = 2`, which the atlas
passes to the game: that way on screen it is almost 1 to 1 and does not look so pixelated), keeps the edges hard and
builds a single image with everything in `art/atlas.ts` (a PNG `data:` with each piece's place). A robot that only has
its base image (`robot-N-base.png`, still without animations) comes in still and the game makes it float. Since Qwen
makes each animation row with another zoom and with things around (fire, arms, keyboard), each row is scaled so the
robot takes the same as in its base image (by the number of opaque pixels), in 48 × 56 cells so the wide poses fit; and
each frame is cleaned separately (Qwen sometimes separates them with a thin line that encloses the background). The
background color is the most repeated one along the whole edge of the image, not the corners': a trail or some sparks
may fall right on a corner. Each role takes a model in order; with more roles than models, `sprites.ts` repeats them
with **another color**: it rotates the hue of what has color (`shiftHue`; white, gray and black stay the same) and keeps
the recolored sheet so as not to redo it on every frame. A new model (`robot-7-base.png`…) comes in on its own, without
touching code. You (the person) also have an animated sheet: `vos-fila-1..9.png` build `vos-hoja` (with `vos.png` as the
reference size; `vos.png` is still the still piece for the avatars), which `loadArt` does not count as a robot model;
`bossRow` chooses the row (typing if you chat, thinking if there are questions, still if your approval is missing) and,
without the sheet, the still piece is drawn. `sprites.ts` loads it in its own chunk of code (it does not weigh on the
rest of the panel), finds what is drawn in each piece (so tiles and walls touch without gaps and what goes on top falls
right on the whiteboard and the screens) and chooses each robot's frame: 9 animations of 4 frames (floating, working,
going forward or back, with the cube, raising its hand, celebrating, without battery and charging, error); if one is
missing, it uses the most similar one. `draw.ts` uses each piece that exists and draws with shapes the one that is
missing, so with `atlas.ts` in `null` the Office still looks complete. What changes with the session (the board's cards,
charts, the monitor's code, lights) always goes with code on top.

The game has its tests in `src/lib/office/test/` (`npm test` in `panel`, Node 22.6 or newer: it loads the `.ts` without
compiling).

## Shared pieces worth reusing

| Piece | What for |
|-------|----------|
| `components/ui/pager.tsx` | Pager (page, total, size, "loading"). Two ways: on the server with `?pagina=N` and `placeholderData` so it does not flicker (Observability's calls), or in the browser with `usePaged(list, size, follow?)` for lists that already arrived whole: it goes back to page 1 only if the count changes (not when the numbers refresh) and `follow` takes to the page of a row chosen with the keyboard. Sessions cuts its list 10 at a time in the browser with the same `Pager`. Observability's tables use it (per session, team, role, model, reads, giant outputs), `DataTable` (Packs: 20 at a time) and a session's usage and tool-change dialogs. **Every table or list that can grow carries a pager**, never a fixed cut with `slice(0, N)` |
| `components/runs/RunLive.tsx` | A session's live activity: each engine event has its `case` (`tool_failed`, `tool_rescue`, `tool_limit`…). A new engine event is added to `types/run.ts` and here |
| `components/runs/ModelSwitchesDialog.tsx` | A session's tool or model changes, with their reason |
| `components/runs/SpecFilesField.tsx` | The new order's **Archivos** (Files) specification: one or several files (the request and the material), stored one per line in `spec.value`. **Elegir archivos…** (Choose files…) calls `POST /api/specs/pick`, which opens the system's file dialog (`native-pick-cli.cjs document`, separate process with `@bindrs/rfd`, multiple selection; only from localhost, because the dialog opens on the panel's PC). What is outside the project is copied to `specs/fuentes/` (if there is already a different one with that name, it adds `-2`, `-3`…): the team reads each file by its path inside the project. `startRun` (`runs-fs.ts`) validates that they all exist |
| `components/runs/RoleAvatar.tsx` | An agent's avatar: always the same robot (the trade is not deduced from the name: the teams are from any area). `agentColor(id)` gives the preferred color by the name's hash; `agentColors(ids)` distributes a team's without repeating (if the preferred is taken, the next free one, in alphabetical order). The color classes are written out fixed because Tailwind only generates the ones it sees |
| `components/observability/` | `ReadsCard` (reads and rereads), `BigOutputsCard` (giant outputs), usage charts and tables |

## Nothing slow in the panel's server

Next's server serves everything in a single thread. An engine function that runs programs with `spawnSync`, waits
(the build lock) or walks hundreds of files freezes it entirely: no screen loads and no button answers until it
finishes. Measured on this PC: seeing the tools and their accounts (`toolsOverview`) took 11–19 s, finding the installed
ones (`detectTools`) 1 s and building the team can wait up to a minute for another session.

- `lib/engine-worker.ts` → `engineCall(module, function, args)`: runs an engine function (`engine/src/…`, arguments and
  result in JSON) in a separate Node process (`ELECTRON_RUN_AS_NODE`), with a maximum time.
  `cachedEngineCall(key, ms, call)`: returns what is remembered instantly and renews it in the background after that
  time; two requests at once share the call. `forgetEngineCache(prefix)` forgets it. With `{ persist: true }` it is
  also saved on disk (`~/.opensoma/cache/panel/`): when the panel restarts, the first screen shows the latest instantly
  and renews it in the background. `onFresh` reports when a new value arrives.
- What already goes this way: tools and accounts (`lib/fs/tools-overview.ts`, 10 min and on disk; Welcome asks
  `?revisar=1`), the installed ones (5 min and on disk), the doctor and every team build (`lib/fs/team-build.ts`: save
  the team, templates, import, packs' teams, change a tool with the session running; when installing a pack, without
  waiting). AI usage and reads (`lib/fs/consumption.ts`) and Home go by topics (below).
- On the screen, each card asks for its data on its own (React Query) and shows `<Loading>`
  (`components/feedback/Loading.tsx`, spinning icon + what it does) meanwhile; the rest can be used.

## Live screens: cache by events (`lib/live/`)

Before, each screen asked for everything every few seconds (Home every 5 s, ~1–2 s of work each time) and what was slow
was remembered only in memory (checking the tools took up to 51 s every time the panel restarted). Now:

1. **Watcher** (`lib/live/watcher.ts`): one `fs.watch` per folder (recursive in `.opensoma`, the project's root,
   `specs/`, `.git` and `~/.opensoma`) translates each file that changes to a **topic** (`sesiones`, `consumo`,
   `tablero`, `equipo`, `chats`, `integraciones`, `planes`, `herramientas`, `git`, `specs`, `memoria`) and bumps its
   version (a topic's notices are grouped over 200 ms). Without `recursive` (Linux with Node 18), it checks the files'
   dates every 3 s. It always watches the long path (`realpathSync.native`): on Windows, watching a folder by its short
   name (`PC-LAP~1`) makes libuv cut the whole process.
2. **Memory by version** (`lib/live/memo.ts` → `porTemas(key, root, topics, compute, { maxAgeMs })`): remembers a
   computation with the version of the topics it reads; while they do not change, it returns it instantly. `maxAgeMs`
   is the cap for what changes without leaving a trace (a session whose process was cut, the day). Home uses it
   (`home-fs.ts`, and separately git's name and branch), the usage and the reads.
3. **Notices to the browser** (`app/api/events/route.ts`, Server-Sent Events): `{ tema, v }` for each change; when
   connecting it sends the versions (`hola`). `lib/live/live.tsx` → `VivoProvider` (in `components/providers.tsx`)
   opens a single connection and, for each topic, invalidates its React Query queries (`CONSULTAS` table), at most every
   1.5 s and always once at the end of the burst. When it reconnects it asks for what changed meanwhile.
4. **Polling is the fallback**: `useCada()` → `refetchInterval: cada(5000)`: without the notices connection, the usual
   interval; with it, 6 times more spaced out (minimum 1 minute).
5. **Prewarming** (`src/instrumentation.ts` → `lib/live/prewarm.ts`): when the server starts, in the background, it
   starts the watcher and computes the tools, the installed ones and the usage.

Checking the tools is **not** renewed by file changes (it writes `cuentas.json`: it would trigger itself); it is renewed
by time or with «Volver a revisar» (Check again), and when it finishes it notifies the `herramientas` topic. The
session's screen (`useRunStream`) and the Office read as before. When adding a screen: if its data comes from project
files, add its `queryKey` to the topic in `CONSULTAS` and use `cada(ms)`; if it is slow, `porTemas` or
`cachedEngineCall` with `persist`.

## Visual style

- Tailwind tokens defined in `app/globals.css`: `bg-panel`, `bg-surface`, `bg-surface-sunk`, `bg-popover`, `text-ink`,
  `text-ink-faint`, `bg-accent`… In dark mode the panels and popups are black (`--popover: var(--panel)`). **Use the
  tokens, never loose colors.**
- Base components in `components/ui/` (Base UI + own style): `button`, `dialog`, `select`, `popover`, `tabs`, `sonner`
  (notices)…
- Icons: `lucide-react`; tools with `ToolIcon` (`public/tools/`); roles with `RoleAvatar`.
- Agent colors: `--agent-1…12` and `--agent-N-tint` (light and dark) → `text-agent-N`, `bg-agent-N-tint`. They are the
  panel's only category palette: use it for anything that distinguishes roles.
- Charts: Recharts (observability).

## Languages (`src/i18n/`, `messages/`)

The panel is in Spanish (the reference) and English, with **next-intl** without per-language routes (the address
doesn't change). `src/i18n/request.ts` decides the language of each request: the one the person chose in
**Configuración → Apariencia → Idioma** (Settings → Appearance → Language) (`~/.opensoma/preferencias.json`, `idioma`:
`es`, `en` or `sistema`; read and saved by `readLanguage` / `setLanguage` in `engine/src/lib/preferences.mjs`, through
`api/preferences/language`) or, with `sistema` (system), the PC's (`serverLocale()`: the one opensoma passes in
`OPENSOMA_LOCALE` or, without opensoma, the process's). The root layout sets `<html lang>` and the
`NextIntlClientProvider`.

- **Almost every text**: `tr("Spanish text")` from `src/i18n/text.ts`. Spanish is the key; English comes from
  `messages/texts/en/*.json` (Spanish → English, one file per area, imported in `index.ts`) and whatever is missing
  shows in Spanish. Variables in braces (`tr("{n} tareas", { n })`) and ICU plurals
  (`{n, plural, one {# sesión} other {# sesiones}}`). It's a plain function, not a hook: it works in components,
  helpers, constants and the server (API error messages). `tx("…")` marks a text translated where it's shown
  (`tr(variable)`). Dates and numbers: `intlLocale()` and `dateLocale()` (date-fns) from the same file.
- **The menu, the bar titles and Settings** use next-intl with keys: `messages/es.json` and `messages/en.json`
  (`Sidebar`, `Titles`, `Settings`), with `useTranslations("Screen")` → `t("key")`.
- `tr()` never goes on what isn't text for the person: classes, comparisons (`=== "done"`), HTTP headers, commands,
  file names, `localStorage` keys, or the content written into pack files.
- The tests (`npm test`): `src/i18n/test/texts.test.mjs` collects every `tr("…")` / `tx("…")` and checks they're in the
  dictionary, with the same variables, with no extra texts or contradictions; `messages.test.mjs`, the same for the
  next-intl keys.
- **The language on each side**: in the browser, the `<html>` `lang` (the server sets it before any script, so module
  constants come out right too); on the server, `globalThis` (Next loads the module several times separately), set by
  `instrumentation.ts` at startup and by the layout on each request, with `serverLocale()`
  (`src/i18n/server-locale.ts`: the preference or, with `sistema`, the PC's language, which opensoma passes in
  `OPENSOMA_LOCALE`). The layout is `force-dynamic`: otherwise Next would build the pages at compile time, with that
  moment's language.
- When the language changes, Settings saves it and tells opensoma (`window.studio?.idiomaCambiado?.()`), which rebuilds
  its menu and **restarts the panel**: what the server built when loading each module comes out in the new language.
  Without opensoma (`next dev`), the page reloads.
- **The Office game** (`lib/office/`) cannot use `tr` because it is copied to the phone: its texts are marked with «L»
  (``L`Me pongo con ${task}` ``; `tl(text)` for one that arrives in a variable) and its English is in `EN` in
  `engine.ts`; `test/lang.test.mjs` checks that none is missing.
- Still in Spanish: the texts the engine builds (what needs your attention, tool catalog notes, session messages).

## Integration with opensoma

`lib/studio.ts` types `window.studio` (`desktop/preload.cjs` exposes it): terminals, phone, the floors and the
organization (the other PCs), dictation, new panel version and the language-change notice. The panel **always** has to work without opensoma (in the browser, `window.studio` does not exist): every use
goes with `?.` and an alternative.

## Add a screen (recipe)

1. **Engine** (if new logic is needed): a function in `engine/src/…/*.mjs` + a test in `engine/test/`.
2. **Server**: `panel/src/lib/fs/<thing>-fs.ts` that uses it with `@opensoma/...` and `getProjectRoot()`.
3. **Route**: `src/app/api/<thing>/route.ts` with `export const dynamic = "force-dynamic"`, zod validation and
   `errorResponse(err)` in the `catch`.
4. **Client**: `src/lib/api/<thing>.ts` with `parseJson`.
5. **Screen**: `src/components/<area>/<Thing>Page.tsx` (`"use client"`, `useQuery`) and `src/app/(app)/<route>/page.tsx`
   that only renders it.
6. **Menu**: an item in `Sidebar.tsx` with its `match`.
7. Test with a separate build (see [13](13-development-testing-conventions.md)), never over `.next`.

## Build variables

| Variable | Effect |
|----------|--------|
| `SKILLFORGE_DIST` | Builds in another folder (`distDir`). For tests: `.next-prueba` |
| `OPENSOMA_STANDALONE` | With `1`, `next build` leaves in `<distDir>/standalone` the panel with only the `node_modules` files it uses at run time and a `server.js`. Turned on by `desktop/scripts/stage.cjs` when building the installers |
| `SKILLFORGE_SIN_TIPOS=1` | Builds without checking types (opensoma uses it when updating; it takes half the time) |
| `SKILLFORGE_PROJECT_ROOT` | The project the panel shows |
| `SKILLFORGE_PACKS_ROOT` | Where the portable packs are (by default `<project>/.opensoma/packs`) |
