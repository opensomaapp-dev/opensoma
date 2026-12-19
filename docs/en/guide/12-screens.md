# 12. opensoma's screens

A tour of what you see in opensoma and in the panel, what each screen is for and what to look at on each one.

The panel's screens **update on their own when something changes** in the project (a session moves forward, a task
moves, usage changes): there is no need to reload or wait. What takes time to compute (checking the installed tools and
their accounts) is remembered, also between one opensoma start and the next, so Home appears instantly and is refreshed in
the background.

## opensoma's Home: all your projects

When you open opensoma you see a dashboard with **all the projects** at once:

- Top right: **Abrir carpeta…** (Open folder…: a project you already have), **Nuevo proyecto…** (New project…: you
  choose or create a folder and opensoma prepares it), **Vincular celular…** (Link phone…) and **Idioma** (Language).
- **Filters** at the top: period (7, 30 or 90 days, or all), projects and tools.
- **Indicators** (projects, sessions, tasks, tokens, time and errors), with **how much they changed** against the
  previous period of the same length (in green or red when going up is good or bad; with **Todo** (All) there is nothing
  to compare with).
- **Lo que necesita tu atención** (What needs your attention), from all the projects: sessions waiting for your
  **approval**, unanswered **questions** from the agents, **stopped** sessions in the last 2 days and **very high usage**
  warnings from the last day. Click one and opensoma opens that project straight on that session.
- **The little Office window**: if a project has a session working, its office shows up small at the bottom right,
  live, without opening the project (the same little window you see in the panel when you leave the Office). Click
  it (or the ⤢ button) and opensoma opens that project straight in that session's Office; **–** leaves it as a pill
  and **✕** closes it for that session. It takes a few seconds to show up the first time.
- **Otros pisos** (Other floors): if you have opensoma on several PCs (for example, an office with several floors), the
  other PCs of your **opensoma account**, if they are connected, and their **working sessions** with their progress.
  Click one and it opens in that PC's **Oficina** (Office), to watch it. To link them, sign in with the same email on
  each PC (a project → Configuración → **Mobile** → **Tu cuenta de opensoma**, Your opensoma account); while there is
  none, the card says how. From another PC **you only watch**: approving, answering or
  chatting is done on that PC or from the phone (from **Pisos**, Floors, you can approve, request changes, stop and
  resume).
- **Uso de los planes** (Plan usage): how much is left of each plan (Claude, Codex, Kiro…) and, at the current pace,
  **at what time it runs out** (it warns at the top if one runs out of usage before it renews). The quota is yours, not a
  project's: that is why it is here. opensoma measures it when a session step runs with that tool: if a window already
  renewed and no step used it since then, it says «se renovó y no hay datos nuevos» (it renewed and there is no new data,
  not 0 %), because if you use it outside opensoma it also consumes.
- **Cards per tool**: tokens, calls and credits of each one, with the **account** it is signed in with (the email).
  Click one to see its detail.
- **Charts**: usage per day (per project or per tool), split per tool and per project, each tool's performance, sessions
  by status, calls and errors, and an activity map.
- **Eficiencia por proyecto** (Efficiency per project): finished tasks, **tokens per task** (with how much it changed)
  and **% of rework** of each project, to see which one overspends. **Ver detalle** (See detail) opens its
  Observability.
- **Project cards**: open, remove from the list and, if there is a working session, **its live progress** (tasks done
  out of the total and which role is working now).

The phone app has the same home (see [9](09-mobile-app.md)).

## In a project's panel

| Screen | What for |
|----------|----------|
| **Inicio** (Home) | The project's summary: usage, recent sessions |
| **Sesiones** (Sessions) | Give an order (the specification can be a Notion link, pasted text or one or several files: with **Elegir archivos…** (Choose files…) you look for them in your folders and drives, and what is outside the project is copied to `specs/fuentes/`), watch each session live (team, tasks, activity), approve, ask for changes, resume. If the project has several teams, **Equipo** (Team) chooses which one works; **Parte de** (Starts from) chooses which earlier session it starts from (by default, where the project is now: that way teams are chained, see [chained sessions](../features/chained-sessions.md)). **Revisar que esté todo listo** (Check that everything is ready) checks the project, that team's tools and the connections before launching. If another finished session already worked on the specification, it tells you which one. The list goes 10 per page. From a session you open the **Revisor de la entrega** (Delivery reviewer: the changes, with comments that go back to the team as tasks) and, in a step in progress, **Tomar el control** (Take control) to enter the agent's terminal and hand it back afterwards |
| **Avance** (Progress) | All the sessions and their tasks in a compact list, with filters by status: what is done, what is missing, what got blocked |
| **Especificaciones** (Specifications) | What the team has to build (`specs/`), written by the analyst |
| **Memoria** (Memory) | The brain opensoma gives the agents, in five views. In all the drawings: the mouse wheel zooms in and out (or the **+** and **−** buttons in the corner), dragging the background moves you, dragging a node or a block moves it, **Encuadrar** (Fit) puts everything back as it was and **Pantalla completa** (Full screen) shows only that chart on the whole monitor (Esc to exit). The charts take the window's whole width and height. **Cerebro** (Brain): the project as neurons; each area glows according to how much the agents read it, connects to the ones read in the same step and shows how many notes it has; clicking it opens it inside, with its indexed files and what the team noted about it. **Arquitectura** (Architecture): the areas as blocks on a plane (in 3D or seen from above), with the height according to how much content they have; choose one to see whom it uses and who uses it, and open its files. **Explorar** (Explore): the file tree; the chosen file with what it defines (click a definition to go to its line), how many use it, how far a change reaches and how many tests are on the way, and on the side its small galaxy. **Galaxia** (Galaxy): a function, class or table in the center, who uses it and what it uses, from 1 to 3 layers; click another to center on it or open its file. **Notas** (Notes): what they learned and noted for the rest (how it builds, environment traps, decisions); you can search and delete what is no longer valid. The relations come from the text (who names what), so they also work for documents: they are a guide, not a compiler's analysis |
| **Código** (Code) | The project's editor with terminals and comments for the team |
| **Oficina** (Office) | Your team of agents working as people in a daytime office, in isometric view. See [The Office](#the-office) below |
| **Pisos** (Floors) | This project on all your PCs: what each one is doing, the **backlog** they share (**El backlog del proyecto**, The project backlog), the current **sprint** with its close and the retros, the **Marcha del proyecto** (Project progress), the **Consumo del proyecto** (Project usage), the organization and the **Auditoría** (Audit). From here you also approve, request changes, stop or resume a session of another PC. See [16](16-link-pcs.md) |
| **Observabilidad** (Observability) | AI usage: tokens and credits (no money), per day, tool, session, team, role and model (each table with its pager); **Rendimiento** (Performance): what a finished task costs (tokens, time and steps), in which stage usage goes, how much is **rework**, the most expensive tasks and the errors, the time per step and the fallbacks of each tool and each role; **¿Funcionan los ahorros?** (Do the savings work?): per week (per day while all the sessions are from the same week), tokens per finished task, rework, re-reads and giant outputs; each number at the top says how much it changed against the previous period of the same length (in green or red when going up is good or bad); **Uso de los planes** (Plan usage), with at what time each plan runs out at the current pace; the list of calls (25 per page), **Lecturas de archivos** (File reads: how much the agents re-read) and **Salidas gigantes** (Giant outputs: commands that returned too much text to them); see [14](14-token-saving.md) |
| **Equipos** (Teams) | Everything about the team on one screen (there are no separate «packs» or «templates»: a team is its agents and what they know). At the top, **Equipos instalados** (Installed teams): a card per team, with its **version** next to the name (that of the team you imported or of the one that ships with opensoma; one built by hand has none); the one marked **por defecto** (default) is the one you see and edit below (and the one sessions use unless you pick another), and **Usar por defecto** (Use as default) puts another in its place. The ones the architect built come with their **Manual**: how to use it for your request and what each agent, skill, rule and template does. **Nuevo equipo** (New team) guides you in three steps: what it is called and what it is for; whether it starts from scratch (two sample agents), as a copy of another team or with AI; and the summary. **Importar equipo** (Import team) brings one you were given (`.zip` or `.rar`) and leaves it installed. The **scrum** team ships with opensoma: it is already in every project, keeps itself up to date and does not need importing; you can change each agent's tool, model and fallback, but its instructions and flow are opensoma's (if you change them, they come back). Below, the default team: its **agents**, a card per agent (the person that represents it in the Office, its stage, what it does, and its tool and model, which you change right there with two dropdowns, without opening anything: it saves when you choose); **Editar** (Edit) opens a window to change everything — its **appearance** and the agent itself: stage, name, what it does, tool, model, its **instructions** (a single field, the agent's own: there is no «base agent» and no inheritance) and its skills, rules and templates —; **Eliminar** (Delete) removes it; **Nuevo agente** (New agent) adds one (blank or starting from another). And what the team knows, in three blocks: **Skills**, **Reglas** (Rules) and **Plantillas** (Templates); each card says what it is for and which agents use it (or «sin usar», unused), and opens in a window where you change its content and check who uses it; each block has its button to create a new one. Besides its content, a skill can have **Archivos de la skill** (Skill files): the guides the agent opens when the topic comes up (`references/`), templates and data (`assets/`) and programs (`scripts/`), as in the skills standard; in its window you add them, upload them from the PC, change them or remove them, and opensoma copies them with the skill to each tool. **Importar skill** (Import skill) brings a skill you already have in a folder (the one with the `SKILL.md`, or a folder with several skills inside), with all its files; if there is already one with that name, it asks before replacing it. Below, the **Integraciones** (Integrations) block: the outside services the team uses (Notion, Jira, GitHub…), each showing whether it is **lista** (ready), **falta conectar** (needs connecting) or **falta la clave** (key missing), and which agents use it; it opens in a window to check who uses it or remove it from the team, and **Nueva integración** (New integration) adds one by picking it from the list and checking its agents. Connecting it (signing in or entering its key) is done once, in Configuración → Integraciones (the **Conectar** button in its window takes you there). Whom each agent asks is not configured: it can ask anyone on the team and chooses itself. **Exportar** (Export) downloads the team as a file, and **Editar equipo** (Edit team) opens the order of the work, the integrations, the approvals and the limits |
| **Equipos → editar (Armar equipo)** (Teams → edit, Build team) | The team's stages one below the other, numbered in the order of the work (Planificación, Por cada tarea, Cierre, Entrega: Planning, Per task, Closing, Delivery), with the agents in compact cards: who it is, in which tool and with which model it runs (changed right there), its fallback and how many skills and rules it has. Every agent outside Planning does the tasks whoever plans assigns to it (if it has none, it asks for them); in **Por cada tarea**, **Cuando termina una tarea, se la pasa a…** (When it finishes a task, it passes it to…) builds the line (who reviews or tests it afterwards), and the ones that **do the tasks** are separated from the ones that **receive them afterwards**. Agents of the same family (redactor-1 … redactor-8) go together in a group with its summary (how many and in which tools); from 4 on it starts folded: each one is seen as a small chip you click to edit it, and **Ver uno por uno** (See one by one) unfolds the cards. On the right, integrations, packs, and quality and limits |
| **Armar con IA** (Build with AI) | Have an agent propose one or several teams to you (see [13](13-build-teams-with-ai.md)) |
| **Configuración → Herramientas de IA** (Settings → AI tools) | The installed AI tools, whether they are signed in and which account they use; from there you install them and sign in. Each one's models are seen on opensoma's home screen, clicking the tool |
| **Configuración** (Settings) | **Herramientas de IA** (AI tools: installed, session and account), **Consolas** (Consoles), **Integraciones** (Integrations: Notion, Jira, GitHub, Drive…: the **project's connections**, set up here even if you don't have a team yet; **Armar con IA**, Build with AI, uses them to read where the work comes from, and in **Equipos → Integraciones** you choose which agents use them), **Claves** (Keys, encrypted), **Mobile** (the phone and your opensoma account), **Repositorio** (Repository: which opensoma repository this project went to; it connects on its own, nothing to choose); in **Apariencia** (Appearance), the theme, the density and the **language** |

Each card loads on its own and shows a spinning icon meanwhile (for example, **Herramientas de IA** (AI tools) may take a
few seconds the first time: it asks each tool which account it uses). While it loads you can keep using the rest of the
screen and change screens. Afterwards it remembers the result for a minute; to see it instantly,
**Configuración → Herramientas de IA → Volver a revisar** (Settings → AI tools → Check again).

## Change the language

opensoma is in Spanish and English. Choose **Español**, **English** or **El de la PC** (The PC's: the default, it
follows the system language) from any of these places:

- **opensoma's home**: top right, **Idioma** (Language), next to «Vincular celular…» (Link phone…).
- **The window menu**: **Ver → Idioma** (View → Language); it works on the home and inside a project.
- **Inside a project**: **Configuración → Apariencia → Idioma** (Settings → Appearance → Language).

Once English is on, those same places show in English. What you are looking at and the window menu change right
away. Desktop and phone notices also come in that language.

The whole panel and opensoma switch to the chosen language; for now the phone app and some texts the engine builds (for example, each tool's notes) are still in Spanish. The language the agents of a team work in is a
different thing and doesn't change with this.

## The Office

> With the app in English, the Office speaks English too: the agents' bubbles, the diary, the board and the wall
> screens. What belongs to your session (the request, the tasks, what the agents write) stays in the language it was
> written in; the demo is a sample session in Spanish.

Your team of agents working as people in a daytime office, in isometric view. The office takes the whole screen,
with the controls in a bar at the top.

### Each role's workstation

- Each role at its **workstation**: a desk with three monitors and its chair. The monitors show what it is doing
  (lines scrolling while it types, dimmer if it waits, a red alarm if it got stuck, off if it is not there).
- When an agent **asks another one something or returns work to it**, they look like they are on a video call: the
  other agent shows up large on each workstation's middle monitor, with the border in the colour of what it is (a
  question or a return) and the voice bars of whoever is speaking. It lasts while it is pending; once resolved it
  turns green for a moment and the usual content comes back.
- A **small plate with the tool** appears over the workstation only when it changes or has a problem, and it spins with
  a different effect if it ran out of quota, failed, had no session, hung, opened consoles, was rescued by another tool,
  was escalated to a more capable one or you changed it (if all of them run out of quota, the agent falls asleep at its
  workstation with a clock until the renewal).
- Each agent's words appear in a **dialogue bubble**, like in a comic: white and rounded, with the tail
  pointing at the agent and a little circle with the color of what is going on (light blue, green with ✓ if it went well,
  yellow with ! if it is a warning, red with ✕ if it failed). The text is typed letter by letter, with three dots while it
  types. What Vos says appears in the same bubble.
- Each agent is a **person** with their own clothes, hairstyle and colours (you can change them with **Vestir al
  equipo**, Dress the team, below). Its name is on its card.

### Each task's cycle

- Whoever starts a task takes the task's **tablet** out of the filing cabinet, goes to the **whiteboard**, touches its
  card (only then it moves to «En curso», In progress) and goes back to its workstation with the tablet. When another role follows (from whoever does it to whoever tests
  or reviews it), it takes the tablet to it.
- A **send-back** is an **orange** tablet with the reason in the bubble and the sign «Vuelta N» (Round N) over the
  workstation of whoever fixes it (if the verification sends it back, it reaches the workstation directly).
- When it finishes, the last one that had it takes the **green** tablet to the whiteboard and the card moves to «Hechas»
  (Done). A stuck task stays red with the reason, and a skipped one gray. The cards show ↺ with how many times they were
  sent back and ✓ if the verification passed.
- **Vos** (You) is always in the office: it comes in once and stays. With nothing for you, it hangs out in the kitchen
  (a coffee, a sofa, the console). When a card reaches «Trabadas» (Stuck) it goes to the whiteboard and reads it for a
  moment (a bubble with lines that load, as if reading); with a «Hecha» (Done) one it no longer goes.
- If a role works on two tasks at once, a copy of it appears, arriving through the **elevator** (the elevator door
  in the back wall, next to the rack: it opens while the copy arrives) and fading out when done (its workstation goes
  dark). An agent that carries on with a fallback tool, or whose tool you changed, walks to the elevator: the door
  opens, it goes in, the door closes, the indicator above shows the elevator going down and coming back up, the door
  opens again and it comes out with the new tool.
- While a **question between agents** is unanswered or a **send-back** is not fixed, a **thread of light** stays in an
  arc between the two workstations, with sparks traveling towards whoever has to answer or fix (cyan with «?» if it is a
  question, orange with «↺» if it is a send-back; if the verification sent it back, it comes out of the rack).
- An icon pulses over the agent: «?» over whoever asked and waits, «↺» with the round number over whoever fixes.
- When it is solved, the thread turns green and fades out. At the moment it arrives, a wave of light comes out of the
  floor of the receiving workstation.
- In a **question between roles**, whoever asks stays at its workstation until it is answered: the question travels
  through the ceiling tube and the two see each other on the video call of their monitors.
- Hand-offs and questions between agents also travel through the ceiling's **light tubes**: a bright capsule leaves the
  sender's workstation, crosses in an arc above and lands on the receiver's (cyan with «?» if it is a question, the
  tablet's color if it is a task or a send-back). It goes through the tube when the sender is busy with something else
  and, otherwise, once walking and the next one through the tube.

### You and your door

- The **raised hand** when someone has a question for you; whoever **waits for your approval seated in the meeting room** (and you
  appear next to it, animated: with the tablet if your approval is missing, thinking if there are questions, typing
  while you chat with an agent).
- **Vos** (You) comes in through your door (a sliding glass door) to leave the order's tablets in the **filing
  cabinet** (with the specification and what came from the previous session), to take your answers, to leave your
  hints, to take control of a step and to celebrate at the end. Each agent works at its desk, also the ones that plan,
  and while the tasks are created they **appear on their own on the whiteboard**.
- Whoever asks you goes to your door and leaves the «?» bubble; whoever waits for your approval goes up to the meeting
  room with the tablet of the work done, Vos stands by the screen and the «Espera tu aprobación» sign stays above until
  you approve or ask for changes. Your door, with nothing to approve, shows its detail.
- If an agent waits a long time (no quota or your answer) it goes to the **kitchen's coffee maker** and comes back with
  the cup.
- Every now and then, while the team works and nobody needs you, **You go to the kitchen**: You make a coffee and then
  stay somewhere (a sofa, a table, the fridge, the vending machines), like the agents who are resting.

### The walls, the rack and the rest of the room

- The **shift change** when a tool runs out of quota.
- The **whiteboard** with one card per task that moves from column to column.
- Three **observability** screens on the wall:
  - **consumo** (usage), like a spaceship's dashboard: the session's tokens and one bar per team tool that rises live
    with what it consumed, with its **energy reserve** next to it (full while it has quota, empty and blinking red when
    it ran out). When one runs out of quota, or there is a high-usage warning, the border blinks red and a soft alarm
    spins for a few seconds (the tools do not say how much quota is left, only when it ran out);
  - **tareas** (tasks): the progress and what each one consumed;
  - **calidad** (quality): tests that passed and failed, steps with errors and rework.
- The **rack** (two white server cabinets with a dark glass door and blinking LEDs: green at rest, amber and cyan with a
  light sweeping them while the verification runs, all green if it passed and red if it failed). The **verification
  and the integration** are done in the rack.
- The **kitchen**, at the front, where agents without work rest (see «The office and its team», below).
- Through the **window** you see the city at your PC's time: sunrise, day (with sun and clouds), sunset and night
  (with moon and stars); the buildings' little windows light up as the sun goes down.
- The **closing** goes through the workstations collecting the work; the **delivery** goes out through the window (and
  if it comes back with changes, it comes in through there).
- A request of yours shows its route over the whiteboard.
- The **final report** stays floating over the filing cabinet (click the cabinet, the floating sheet or its «Informe final · tocá para leer» label to read it).
- The **code map** (which files each agent touched in the session and whether two changed the same one, in red and first) is in the **La sesión** (The session) window: you see the conflict coming before the work is joined.

### Ambient light

The **ambient light** tells you at a glance how the session is going: **cyan** while they work, **yellow** and pulsing
if it waits for you (an approval or questions), **violet** if someone ran out of quota, **red** and pulsing if it
stopped, **gray** if you stopped it and **green** when it finished well. When it changes, it goes from one color to
another gradually.

### End of level

When the session you are watching finishes well, the **end-of-level screen** appears, like in a game, with **stars**
(three if everything went right the first time, two if there were fixes, one if there were stuck or skipped tasks), the
team celebrating, the tasks done, the time, the usage, the fixes, the verifications and **who worked the most**. From
there you read the **final report**, start a **new session** or go to the session. If you close it, you open it again
with **Resultado** (Result), at the top.

### Large teams: camera, minimap and zones

The room grows if the team is large. If it is so large it would not be readable whole on screen, the Office zooms in to
a readable size and moves like in a role-playing game:

- **Drag** to move (or use the keyboard arrows); the **wheel** (or **＋** and **－** at the top right) zooms in and out.
- At the top right is the **minimap** with the whole office, a dot per agent (yellow if it needs you, red if it got
  stuck) and the frame of what you are seeing: click it to go there.
- On its own, the camera **follows the action** (what needs you first: an approval, a question, something stuck; then
  the hand-offs and whoever is talking). If you click an agent, it follows it while it walks; if you move it by hand, it
  stays where you left it until you click **Seguir la acción** (Follow the action).
- If someone needs you outside what you are seeing (waits for your approval, asks you or got stuck), a notice appears
  on the screen's edge, on the side where it is, for example «tester-3 te consulta →» (tester-3 is asking you): click it
  and the camera goes to it.
- Each agent's card holds **its deck**, like in a role-playing game. Every card is something real from your team: the
  **class** (its role), the **weapon** (the tool and model it works with), the **backup** ones (which it switches to if
  its own runs out of quota), the **powers** (its skills) and the **items** (the integrations it can use). Tap a card
  to flip it and read what it is for. They only show: the team is changed in **Teams**. In another PC's
  session only the weapon is shown. The **phone app** has the same deck (it scrolls sideways) and the same achievements.
- Each agent earns **achievement cards** for what it really does in the session: **First try** (its tasks never came
  back), **Hawk eye** (it sent work back for fixes), **Tireless** (the one who worked the most), **Second life** (it
  carried on with a backup tool), **Good teammate** (it answered questions), **Timely question**, **Card master** (it
  used three or more different cards), **Saver** (the one who spent the least per step) and **Delivery**. Each has its
  **rarity** —common, rare, epic or legendary— according to the number behind it. They come first in the agent's deck
  and, when the session ends, they are **revealed one by one** on the end-of-level screen. If the session ends with
  three stars, the whole team earns the legendary **Perfect level**.
- The **demo** also has decks (made up) and achievements, and its agents use a card on every step: it lets you see all
  of this without a real session.
- When an agent **uses a power or an item** (it opens a skill or calls an integration), that card pops up for a moment
  over its agent, with its name.
- To go to an agent from the windows: on its card, **Ver en la oficina** (See in the office); on the whiteboard, click
  a task's agent. The camera goes to it, follows it and its terminal opens.

With a large team, also, the office is laid out **by zones**, from back to front: **Planificación** (Planning), one zone
per group of roles that works (for example **Dev backend**, **Tester**, **Revisor**) and **Cierre y entrega** (Closing
and delivery):

- Each zone has the checkered floor of its color, an aisle behind its workstations and, on the left wall, at
  the zone's height, **the zone's board**: a screen framed in its color (on the wall it covers neither workstations nor
  agents). On it, a little square per task that zone has, in the same four columns as the whiteboard (the ones already
  passed to another zone count as done; if one is stuck, the frame blinks red). **Clicking the zone's board** opens that
  zone's board, with its tasks in the four columns, and clicking a task you see its detail, as on the whiteboard.
- The three observability screens move to the right wall, next to the whiteboard. In what is left free on that wall
  appear the **progress per zone** (a bar per zone with its color that fills with what is done, fainter what is in
  progress and red what is stuck) and the **news ticker** (a strip of lights through which the latest of the office
  diary passes). Clicking either of them opens the whiteboard.
- The wall whiteboard becomes the summary of the whole session: how many tasks there are in each column. Small zones go
  side by side.
- What they pass between zones travels through the ceiling's light tubes.

### What you open and how it stays

- If you leave the Office and come back (or reload the page), you find it **as you left it**: each agent where it was,
  with what it carried, and what happened while you were not looking is animated when you come back. With the session
  stopped or halted, everyone stays still where they are, and when it resumes they continue from there.
- **When you enter, the Office puts itself in the session's state**, whether you started or resumed it from Sessions,
  from the phone or from the Office: if one is working, you see it at that point (each agent on its own thing, the
  whiteboard up to date); if it got stopped or is waiting for you, you see it like that, with low lights and the
  **«Cómo seguir»** (How to continue) bar at the top; if the last one finished, you see it finished (with **Resultado**
  at the top); and if the project has no session yet, the **«Nueva sesión»** (New session) screen appears first (also
  with **＋ Nueva sesión**, in the selector), with the same form as Sessions, and when you launch it you enter the game.
- **«Cómo seguir»** has the same as the session: **approve or ask for changes**, **answer the questions**, **resume**,
  **stop** and unblock it (a hint to the role, skip a task, another tool). It also opens by clicking your door, You, or
  from the card of the agent that asks you or got stuck. As soon as you approve, ask for changes, resume or unblock it,
  it closes and the game looks blurry with a loading screen until the office catches up; that way the window does not
  stay open as if nothing happened.
- While it opens (or while a just-launched session starts) a loading screen with the agents appears, and the office
  enters on its own when the team starts (if the session started less than a minute ago, you see it from the
  beginning: You coming in with the order).
- At the top left, a transparent **console** shows the same as the session: the live **activity** (each
  step of each agent and what it does), the **questions** between agents (question and answer) and the **send-backs**;
  with **–** it minimizes to a pill (on the phone it starts minimized).
- If you have opensoma on several PCs with the same account, the **Piso** (Floor) selector (at the top, on the left)
  switches to another PC's office: you choose the PC and, if it has several projects, which one to watch (otherwise, the
  one it has open). While you watch another floor, **Solo mirar** (Watch only) appears: you see its sessions live, the
  whiteboard, the screens and the end of level, but you do not approve, answer or chat (that, on that PC or from the
  phone).
- At the top you choose the session (or **＋ Nueva sesión**) and what to watch: **En vivo** (Live: how it is now and
  what is happening), **Repetir** (Replay: the session from the beginning, with its pace compressed, ×1 or ×3) or
  **Demo** (an invented team, to show opensoma without a project; with **Equipo grande**, Large team, about 50 agents,
  to see how the camera moves through the office and the minimap; with **Varias oficinas**, Several offices, a
  building with two offices per floor (each one shows its team) and its lifts: hover an office to see whose it is,
  click it to go in and **Volver al edificio**, Back to the building, to leave; the wheel zooms and dragging moves it).
- **The filing cabinet** (against the left wall): when an agent takes a task, it goes by, opens a drawer and takes
  its tablet out before going to the board; when it finishes, it files it there. You also leaves the order's tablets
  there at the start, and the final report stays there (touch the cabinet to read it).
- **Folders**: what the agents and You carry from one place to another (a task, a return, the order, your answer) is
  a tablet in the colour of what it is. The code map (which files each agent touches and whether two clash) is in the
  **La sesión** window.
- **The meeting room** (on the mezzanine at the back right, reached by the staircase): when an agent asks you something, it goes to sit there
  and You comes in and stands by the screen until you answer; and when another office of the project asks you for
  something, their You comes in through your door, sits down, and yours sets up the meeting with your team lead until
  you answer.
- **The office and its team**: the Office is a daytime office, with desks and **people** (and the building of several offices too: daytime, and each office with its kitchen). At the top is
  **Vestir al equipo** (Dress the team): you choose each agent's gender, top and bottom, hairstyle
  and the colours of skin, hair, clothes and shoes, and you watch them walk while you try things. It is saved in the
  project (you see it the same in every session and on the phone); you can also dress **Vos** (You), first in the list; **Al azar** (Random) makes any one and **Como
  estaba** (As it was) goes back to the one it had. The team rests in the **kitchen**, at the front
  of the room: whoever has no work makes a coffee, takes something from the fridge and eats it, heats something in the
  microwave, buys a soft drink or a snack from the vending machines, sits at the breakfast bar, at a table or on the sofa, and chats with whoever is next to them; whoever is alone picks
  up the phone now and then (talks or texts). In the **reading corner**, in the front corner (two bookshelves in an L and, on a
  rug, two armchairs with a small table and a lamp), whenever someone is resting, one of them takes a book from a bookshelf, carries it to an armchair and sits down to read it. Every so often they move to another spot. There is also a games corner: when two sit in front of the TV, it turns on with a
  platform game. The office starts fully in view and you can zoom with the wheel, move it by
  dragging and use the minimap and the **+** and **−** buttons at the top right.
- **With the project on two or more PCs**, the Office starts in that building with the real offices, one per PC, and
  the project's items on the pavement to launch them from there. Each office has **its colour**: its You wears a
  jacket of that colour and a sign with its team ("Backend Java"), in the building and inside its office, so you know
  whose is the one crossing to deliver a request; the same colour marks its floor in Pisos and looks the same on the
  phone. It is explained in
  [16 · Link your PCs](16-link-pcs.md).

### Windows

- Click **an agent** and its **card** opens (see below). Click **its workstation** (its desk, its monitors) and its
  **terminal** (its console) unfolds next to it: what it is doing
  live, line by line (each file it reads or edits, each command, what it writes, and when each step starts and ends,
  with the time), joined to its workstation by a cone of light (the workstation projects it: data dots travel inside, faster while it works). It stays by the workstation even if the agent walks away, and opens on the side
  where there is room; you can have up to three open (one per agent) and it closes with **✕** or by clicking the
  workstation again.
- All the Office's windows (the terminal, the console, the chat, the whiteboard, the card, the wall screens, the
  verification, «Cómo seguir», the report and the end of level) are **moved** by dragging them from the top (the little
  line in the middle, or any place at the top that is not a button) and **enlarged or shrunk** from the bottom-right
  corner; they stay like that the next time, and with a **double click at the top** they go back to their usual place
  and size. A terminal you move stays where you put it (the beam of light keeps pointing
  at its workstation); with a double click it goes back to its place. If you scroll up to read something earlier, it stops scrolling down on
  its own until you go back to the end.
- Clicking the agent (or from the terminal, with the card's button) opens its **card**: its big portrait, what it is doing,
  with which tool and model, the task it is on, how many it worked on, whether it has questions for you, the last thing
  it did, its tasks (click one and it opens on the whiteboard) and its history.
- Click a wall screen and its detail opens, with tabs **Consumo** (Usage: per agent and per tool),
  **Tareas** (Tasks: click one and it opens on the whiteboard) and **Calidad** (Quality: errors, rework and commands
  with giant outputs): it is the Observability screen's data for that session (in the demo, invented).
- Click the **rack** and the **verification** opens: the one running (of which task, which agent took
  it, with which command and how long ago), how many passed and failed in the session, and the paged history; open one
  from the history to see the end of what it returned (the last one that failed appears open).
- The **whiteboard** opens the **task whiteboard**: each task in its column (Por hacer, En curso,
  Hechas, Trabadas: To do, In progress, Done, Stuck), with scrolling to see them all, and the portraits of the agents
  that work or worked on it (the one working now, pulsing); in the detail, each step of «Lo que hizo el equipo» (What
  the team did) carries its agent's portrait. Click one to see its full detail in the same window, the same as on the session's
  screen (description, criteria, plan, notes, what the team did); with **Volver al pizarrón** (Back to the whiteboard)
  you return to the columns. At the top, **La sesión** (The session) shows the summary and **Diario** (Diary) the
  **office diary**, paged; **Ir a la sesión** (Go to the session) takes you to answer or approve.
- With **Abrir sola al iniciar una sesión** (Open on its own when a session starts) on, when a session starts a small
  window appears in the corner with the live office, on any screen: you can enlarge, minimize or close it for that
  session. If you are already in the Office (looking at another session or at the building), it switches on its own to
  the one that started: also one that arrived without you launching it, like help for another office.

### Chatting with an agent

Each agent's card has a **Chat** button: it opens next to the scene a chat with that agent to give it hints
or ask it something, with attached files (the clip, paste a screenshot with Ctrl+V or drag); it is the same chat as the
session's screen (the conversation is saved there).

- **The chat is part of the game:** while the agent answers, the bubble shows what it is doing (which file it reads,
  what it looks up) and how many seconds it has taken, and its agent says it from its desk. If you minimize the chat to
  keep watching the office, the answer shows up in a bubble over the agent, with the start of the text and **See it
  all** to open the whole thing. Above the text box there are **quick requests** ("What are you up to?", "Sum up the
  latest", "Explain the change", "Any problems?"): one tap and it is sent.
- **The chat follows the tool's conversation:** the first message starts the agent from scratch; the next ones resume
  that same conversation, so it does not read everything again and answers faster. If the tool no longer has it
  stored, it starts over on its own (it says so in the chat) and takes as long as the first one.
- **If the agent is working** on a step of the session, you cannot send it the message: the chat shows an animated
  yellow notice ("is busy", with the task it is on) and its agent tells you so from its workstation. You can leave the
  message written; when it finishes, the chat says "is free now" and you send it. (If both worked at once, its tool
  would run twice over the same files.)
- You can have a chat with each agent: the one you open stays unfolded and the others **minimize** as pills at the
  bottom (also with the **–** button); hovering over a pill shows an **✕** to close that chat (the conversation stays
  saved in the session).
- When you write to it, the agent goes to its workstation and works while it answers you; when it finishes, it is free
  again.
- If an agent answers you while its chat is minimized, its pill turns yellow, pulses and says «respondió» (answered);
  click it to see the answer.

Outside the chat, the Office only watches: it does not change anything in the session. In the demo you cannot chat.

## While a session works

In the session's live activity, besides what each agent does, opensoma's warnings appear when something does not go as
expected: a tool without usage, a model that does not exist, a hung tool. In almost every case **the session continues
on its own** with another tool (fallback or **rescue**) and nothing is lost. What each warning means:
[Troubleshooting → During the run](07-troubleshooting.md#during-the-run).

Each agent has an **avatar**: the same agent for everyone, with its own color. Within a team it does not repeat (up to
12 agents) and an agent keeps its color in the session and in **Armar equipo** (Build team). It does not depend on what
the role does: the teams are from any area.

Each role's **Cambiar** (Change) button changes its tool or model for the rest of the session (not the one working at
that moment).
