# The Office for large teams: a big map with a camera, like a role-playing game

Analysis and proposal. **Done: step 1** (the camera: `camera.ts`, `minimap.ts`), **step 2** (the zones: `layoutRoom`
with `zoneKeyOf` in `engine.ts`, `drawZones` in `draw.ts`), **step 3** (edge notices: `edgeAlerts`; shortcuts:
`focusOn`, from the card and the whiteboard), **step 4** (the phone; later the game was removed from the app and stayed only on the PC) **and step 5**
(the zones' art request; the game uses the images when they exist). To see it: Demo → Equipo grande (Large team). How
to show a team of many agents (30, 50 or more) without the office shrinking until nothing can be seen.

## The problem

Today the room grows with the team (`layoutRoom` in `engine.ts`): a 2 × 2 workstation per agent, in rows. The camera
(`viewOf` in `draw.ts`) **fits the whole room** in the canvas. With 50 agents the room takes about 25 × 40 tiles and
the scale drops so much that the agents, the bubbles and the workstations' monitors can no longer be read.

## What was discarded: floors

The first idea was to stack 4 or 5 floors, with an elevator between them. It was discarded because:

- **The hand-offs between roles would cross floors.** An agent that takes the task to another (dev → tester → reviewer)
  would have to take the elevator and disappear from view: the flow, which is what the Office wants to show, is cut.
- **There is nothing to group by at the start.** Distributing the workstations by tasks does not work: when the
  session starts there is no whiteboard yet.

## The proposal: a single big map and a camera that moves

Like in a role-playing game: the world is **a single continuous plane**, bigger than the screen, and the camera is
close (with a zoom where everything is readable) and **moves over the map** following the action.

### 1. The map: zones by stage of the flow

The whiteboard is not needed to order the workstations: the order comes from the **team** (`team.yaml`), which is known
from the start:

- who plans, who closes and who delivers (`world.stages`: `plan`, `close`, `publish`);
- which roles each task goes through (for example dev → tester → reviewer): the order of the roles in the team.

With that, **zones** joined by aisles are built, and the roles that pass work to each other often stay **close**:

| Zone | What it has |
|------|-----------|
| **Entrance** (the center, the common place) | Your door, the filing cabinet, the big whiteboard, the rack and the elevator (the kitchen, where the team rests, runs along the front of the whole room) |
| **Planning** | The workstations of those who plan (analyst, architect, tech lead…) |
| **Work** | The workstations of those who do the tasks, in the order of the flow (who does, who tests, who reviews) |
| **Closing and delivery** | The workstations of those who close and deliver, near the window the delivery goes out through |

- Each zone with its **sign** on the floor or the wall and a **floor of another tone**, to find your way at a glance.
- To rest, the team goes to the kitchen. Each zone still keeps a spot per agent in its aisle (`chargers`, staggered),
  used if the room has no kitchen.
- A role's parallel copies, next to the original workstation.
- It is agnostic: the zones come from the team's stages, not from it being software (it works the same for legal or
  marketing).

**Distances.** If a hand-off is far (from one zone to another, or to the rack), it goes through the ceiling's **light
tubes**, which already exist (`sendTube`). If it is close, it walks, as today.

**Small teams, the same as today.** If the whole room fits on the screen with the readable zoom (approx. 12 agents or
fewer), nothing changes: it is seen whole and the camera does not move.

### 2. The camera

- **Fixed and readable zoom**: the one a small room has today. It never zooms out so much that the agents cannot be
  read.
- **Move by hand**: dragging the map (with the finger on the phone), with the mouse wheel or with the arrows. The zoom
  can be changed within a range (with the wheel + Ctrl, or pinching), with limits.
- **Follow the action** (the default mode): the camera travels smoothly to where something important happens. For
  example, someone who asks you or waits for your approval, a hand-off or a send-back, a task that finishes, the
  verification, something stuck. With priorities (what needs you, first) and a minimum time in each place, so it does
  not jump from one side to the other.
- **Follow an agent**: you touch an agent and the camera follows it while it walks, like a role-playing game's character
  (besides opening its terminal, as today).
- If you move the camera by hand, **it stops following on its own** until you touch «Seguir» (Follow; a button in the
  corner).

### 3. Finding your way on the map

- **Minimap** in a corner: the whole office in small, the zones, a dot per agent (of its color; **yellow** if it needs
  you, **red** if it got stuck) and the **frame** of what you are seeing. You touch the minimap and the camera goes
  there. It can shrink to a button.
- **Arrows on the screen's edge** for what is important that happens out of frame: «tester te consulta →» (tester is
  asking you). You touch the arrow and the camera goes.
- **Shortcuts**: from the whiteboard, the card or the console, touching an agent or a task takes the camera to that
  agent (and opens its terminal).

## What changes inside

| Part | Today | With the big map |
|-------|-----|--------------------|
| `engine.ts` · `layoutRoom` | Rows of workstations, fixed furniture in the corners | Zones by stage (it receives the roles with their stage, not only how many there are), aisles with a spot per agent; the common things at the entrance |
| `engine.ts` · paths (`route`) | Grid of half tiles of the whole room | The same; the grid is bigger (50 agents ≈ 120 × 120 cells, still little) |
| `engine.ts` · hand-offs | Walking or through the tube, alternating | Also, through the tube whenever the other workstation is in another zone or far |
| `draw.ts` · `viewOf` | Fits the whole room | A **camera** (center and zoom) that lives outside the world (drawing state, like `cards`); `viewOf` uses it if the map does not fit |
| `draw.ts` · drawing | Draws everything | Draws only what is seen (plus a margin): 50 agents do not weigh |
| `draw.ts` · what is at each point (`hit`) | With the fixed view | With the camera (the same calculation, another view) |
| `actorScreen` (terminals that follow the agent) | With `viewOf` | With the camera; if the agent leaves the frame, the terminal stays on the edge or hides |
| `OfficeCanvas.tsx` | Touches and mouse movement | Also: drag to move, wheel or pinch for the zoom, tell a drag from a touch |
| New: minimap | — | A small separate canvas (or drawn in a corner) with the room to scale |
| New: «follow the action» | — | Chooses the point of interest with what the world already has (`gate`, `questions`, `trouble`, hand-offs, the rack) |
| Phone | The same engine copied | The same with swiping and pinching (it was done; later the game was removed from the app) |

The engine barely changes: the simulation of all the agents already always runs. What is new is mostly **how the room
is laid out** and **how it is watched**.

## In what order to do it

1. ✅ **The camera over today's room.** Fixed readable zoom, move by dragging, «Follow the action», follow the touched
   agent and the minimap. With this alone 50 agents can already be watched (in the room that grows as today), and
   nothing changes for small teams.
2. ✅ **The zones by stage of the flow**, with aisles, signs, a spot per agent in its zone's aisle, and the far hand-offs through the tubes.
3. ✅ **The edge arrows** and the jumps from the whiteboard and the card. The jump from the console is missing: its row
   is a whole button of the component shared with Sessions (`ActivityFeed`), and it does not allow another button
   inside.
4. ✅ **The phone**: swipe and pinch (threshold `LEGIBLE_MOVIL`), minimap, edge notices and «Ver en la oficina» (See in
   the office) on the card. Later the game was removed from the phone: today it is only on the PC.
5. ✅ **The zones' art**, with code: each zone's floor is a grid of its color with little lights at the crossings, the
   front aisle of each zone is darker, with the border in its color, and each zone has its board hanging on the left wall, at the zone's height (without
   a sign with the name, with the frame in its color). Before it was a totem at the tip of the aisle, standing and then
   floating, but in the isometric view it covered the workstations behind; on the wall it covers nothing. The three
   observability screens move to the right wall and, in that wall's free space, go the progress per zone (a bar per
   zone) and a news ticker with the latest of the diary.
6. ✅ **One board per zone**: the wall board shows its zone's tasks in the four columns (`zoneBoards`) and the wall
   whiteboard stays as a summary with the totals. Only visual: the agents still go to the wall whiteboard to take the
   tasks. Touching it opens that zone's board (on the PC and on the phone). With a small team nothing changes. First
   textures were asked of Qwen, but when shrinking them to the game's size the detail was lost.

## How it is tested

- The Office engine's `test/`: with 50 roles, `layoutRoom` builds the zones without anything overlapping, each role
  stays in its stage's zone, and there is a path between any workstation and the entrance.
- Hand-offs between zones: they go through the tube; within the zone, walking.
- The camera: «follow the action» chooses first what needs you; when moved by hand it stops following.
- In the browser, with the demo (an invented team of 50 agents) and with a real session.

## Open questions

- How many agents at least to move from «everything on screen» to the camera? (proposal: when the zoom to see it whole
  drops below the readable one).
- ✅ The work zone is ordered **by role**: each group of roles (without the final number: `dev-backend-1` and
  `dev-backend-2` go together) is a zone, in the order they appear in the team. By chain (a dev with its tester and its
  reviewer next to it) was discarded: the same tester serves several devs.
- Does the minimap always go or only when the map does not fit on the screen?
