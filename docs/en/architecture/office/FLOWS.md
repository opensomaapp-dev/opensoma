# The Office's flows

> **How each thing that happens in a session looks in the Office**, end to end. It started as a draft to decide (the
> **❓ Decide** boxes were left marked with what you chose) and today **everything in this document is done**, in the
> panel. The game was also on the phone and was later removed from the app: where a flow says "on the phone", it
> is from when it was there (today, from the phone, the session is followed on its screen and you talk to the other
> offices through Meet). In each flow, «Today» and «Proposal» stayed as they were designed, but told as they look in
> today's room (the daytime office, with people); the differences from the design are in **section 6**. What was added
> to the game after the design (each agent's terminal, the ambient lights, the end of level, the usage panel, the
> light tubes, the vacuum cleaner, the elevator, the kitchen, the meeting room…) is in **section 7**. When something is
> added to the game, it is noted here.
>
> Marks: ✅ done · 🆕 new (when designing it) · 🔧 done, but changed when testing · 🎨 with its own art (made in Blender).
>
> The on-screen texts are quoted in Spanish, as they appear in the app, with an English gloss where it helps.

---

## 0. Rules that apply to all the flows

1. **The office shows what really happens, it does not invent.** Each animation comes from a real event of the session
   (`events.jsonl`) or from its state (`state.json`). If something is not known, the agent stays calm instead of acting.
   That way what you see in the office always matches the session's screen.
2. **Agnostic.** It talks about roles, tasks, reviews and deliveries, never about "code" or "tests" in the texts: the
   same game works for a software team, a law firm or a marketing agency. What the workstations' monitors show
   depends on what the agent says it does.
3. **One agent = one role.** Each agent is a person dressed the way you chose. The tool and the model are "what it
   uses": they change without the agent changing. If a role works on two tasks at once, a **copy** of the same agent
   appears (`dev·2`).
4. **It is understood at a glance.** One bubble per agent at a time (the most important wins); what happens very fast
   is summarized. Everything stays in the **Diary** and in each task's history.
5. **The game is only on the PC.** It was designed the same for the PC and the phone (the engine, the drawing and
   the art were copied to the app); later the game was removed from the phone, and what this document says about the
   phone stayed as design history.
6. **Three ways of watching:** *Live* (what already happened appears at once, without animation, and the new is
   animated), *Replay* (the session from the beginning, with its pace compressed, ×1 or ×3) and *Demo* (an invented
   session that has to go through **all** the flows in this document, so it is useful to show opensoma).
7. **The office is always in the same state as the session** (FA) and **lets you do the same as the session's
   screen:** start a new one, resume it, approve or ask for changes, answer questions, unblock it (FR) and chat with an
   agent. It uses exactly the same as Sessions (the same validations and the same API): there are not two different ways
   of doing something, there are two doors to the same thing.

---

## 1. The office's map (what each place is)

What is carried from one place to another are colored **folders** (a task light blue, a send-back orange, a finished
task green, a branch violet, the order golden, your answer white) and, in the delivery, an archive box (`drawFolder`,
`CARRY_COLOR`).

| Place | What it is used for | Status |
|-------|-----------------|--------|
| Each role's **workstation** (a desk with three monitors and its chair, without partitions: the room stays open) | Where it works, seated. The monitors show what it does (lines that scroll if it works, still if not, red if it got stuck, off if it is not there; the middle one, the video call with another agent). Touching the workstation opens its terminal (section 7) | ✅ |
| **Kitchen** (at the front of the room: coffee maker, fridge, microwave, water dispenser, soda and snack machines, breakfast bar, tables, a couch with a TV to play) | Where the team rests without work; each one has its spot and every now and then moves to another. When it finishes an errand (taking a folder, leaving the card) with nothing else to do, it goes straight to the kitchen: if it sat down again it would look like it is working. You also spend your free time there | ✅ 🎨 |
| **Whiteboard** (right wall) | The tasks in 4 columns: Por hacer · En curso · Hechas · Trabadas (To do · In progress · Done · Stuck). The sparks of what is swept arrive at «Hechas» | ✅ |
| **Your door** (right wall: glass, sliding, with a card reader) | Where You come in (and the visit from another office); where an agent waits for your approval and where the questions' bubbles stay | ✅ |
| **Meeting room** (on a mezzanine at the back right, with stairs, a long table, chairs and a whiteboard) | Where the agent that asks you a question goes to sit and wait for You, and where the meeting with the visit from another office takes place (section 7) | ✅ 🎨 |
| **Rack** (back: white cabinets with a dark glass door and their LEDs) | The verification (the command that tests everything integrated) and the integration | ✅ |
| **Drone** (four propellers) | Flies around; during the verification it stays over the rack; it brings branches and the verification's send-backs | ✅ 🎨 |
| **Wall screens** (usage, tasks, quality) | The session's observability. The usage one is a **spaceship dashboard** (section 7) | ✅ |
| **Filing cabinet** (against the left wall; in the engine the piece is still called `mesa`, and what it holds, `world.table`) | Where You file the folders of **the order** when starting (F1); whoever takes a task takes its folder out of a drawer and whoever finishes it files it there; the **final report** floats above it at the end (F18) | ✅ 🎨 |
| **Ceiling light tubes** | Where the capsules of some hand-offs and questions between workstations travel (section 7) | ✅ |
| **The vacuum cleaner's base** (against the right edge, in front of the meeting room) | Where it sleeps; it comes out to sweep when a task is closed (section 7) | ✅ 🎨 |
| **Elevator** (an elevator door on the back wall, next to the rack) | Where the parallel copies arrive and where an agent that switches tools goes through (section 7) | ✅ |
| **Window** | Where **the delivery goes out** (F17) | ✅ |

❓ **Decide — integration place** (when opensoma joins a task's work with the rest's):
- [YES] A. The agent takes the folder to the **rack** (integrating and verifying stay in the same place). *My
  recommendation.*
- [ ] B. A new place: an **integration terminal** next to the rack 🎨.
- [ ] C. The integration is not shown: only the column change on the whiteboard.

---

## 2. What a session is like (to find your way)

```
[New session from Sessions, New (phone) or the Office's screen (FA)]
        ─▶ Start ─▶ Planning (analyst, architect, lead…) ─▶ The tasks are built on the whiteboard
        ─▶ For each task (several at once): who does ─▶ who tests ─▶ who reviews (and send-backs ↺)
                                              ─▶ integration ─▶ verification
        ─▶ Final verification ─▶ Closing (document, gather) ─▶ [your approval] ─▶ Delivery ─▶ Report and end
```

At any moment there can be: questions between roles, questions to you, tool or model changes, waits for lack of quota,
usage alerts, your chats with an agent, you taking control of a step, you stopping it or resuming it.

---

## 3. The flows, in the order they appear

### F0 · Open the office

> **Ambient light ✅:** the office gets a soft tint from the edges according to how the session is going (see section 7).

**What happens:** you enter the Office (what is shown according to how the session is: see **FA**), or you choose
another session in the selector to watch it.
**Today ✅:** the office appears built as the session is now (each one in its place, the whiteboard up to date), with
the loading screen while it reads the session, and the lights turn on from back to front.
**Proposal:**
1. 🆕 A short entrance (1 s): the floor lights turn on from back to front. Only on opening (and on resuming), never in
   the middle of the session.
2. If the session already finished: the team is celebrating (✅). If it was halted: the room paused, with a dark veil
   (✅), and the agent that halted it with its "!" (🆕, see F18).

### FA · On entering the Office: it puts itself in the session's state on its own 🆕

**The rule:** the Office **always shows the same state as the session**, no matter where it was started, resumed or
halted from (Sessions in the panel, New on the phone, or the Office itself). There is nothing to choose: on entering,
the Office checks how the project's session is and puts itself at that point.

| How the project's session is | What you see on entering the Office |
|----------------------------------|--------------------------------|
| **Working** (starting, planning, with tasks in progress…) | The game **in the same state**: each agent doing what it is doing, the whiteboard with its tasks in their columns, whoever waits at your door or in the meeting room, the tool changes that already happened. What happened before is built at once (without animation) and from there it continues live |
| **Halted or waiting for you** (it waits for your approval, has questions for you, you stopped it, it got stuck, failed or was cut) | The game **in the same state**, paused if it is halted, and at the top the **«Cómo seguir»** (How to continue) bar with what unblocks it: resume, approve or ask for changes, answer… (see **FR**) |
| **No session running** (one was never started, or the last one already finished) | First, **the «Nueva sesión» (New session) screen** (the same as Sessions') that asks you for the data to start. When you launch it, **you enter the game with the staging** (F1) |

This applies the same if you start or resume the session from **Sessions**: when you then enter the Office, it is
already at the point the session is at. And if you have the Office open while you start or resume from elsewhere, the
Office switches to that session on its own.

**The «Nueva sesión» screen** (on its own, only if the project has no session; otherwise, when you ask for it with
＋ Nueva sesión. If it appeared when the last one finished, on finishing the one you are watching it would cover the
celebration and the end of level):
- It is a full-screen window, **before** the game; behind, blurred, you see the office with your team resting.
- It has **the same fields, notices and validations as Sessions**: team (if there is more than one) with its check and
  the project data, which session it starts from, what has to be built, the specification (Notion, link, text or
  files; on the phone, project files), the notice if that specification was already worked on, and the reasons why it
  cannot (the team is missing, keys are missing, the order is missing).
- So they never drift apart, Sessions' form becomes **a single component** both screens use (on the phone, the same
  with the New tab).
- At the bottom, two exits in case you do not want to start: **«Ver una sesión anterior»** (See an earlier session;
  opens the selector) and **«Ver la demo»** (See the demo).
- On touching **«Poner a trabajar al equipo»** (Put the team to work): it is launched the same as from Sessions; if
  project data is missing, the same data form opens and, on saving it, it is launched again; if it fails, the error
  appears right there.

**The staging** (when launching from the Office): the screen fades out, the office lights turn on from back to front,
the team goes to their workstations, and You come in through your door with the order (F1). From there, everything
continues live.

**Sessions and Office, back and forth:** the panel's session detail adds a **«Ver en la Oficina»** (See in the Office)
button (the phone had it, when the game was in the app); in the Office, «Ir a la sesión» (Go to the session) takes you to the detail (as
today).

❓ **Decide — if the last session finished well recently, on entering:**
- [yes] A. The «Nueva sesión» screen (as any time there is none running); the finished one is seen from «Ver una sesión
      anterior». *My recommendation: what you will most want to do is start another one.*
- [ ] B. First the finished session (the team celebrating and the report) with a «Nueva sesión» button.

### FR · Session halted or waiting for you: resume or answer from the Office 🆕

**What happens:** the session does not move forward because of something: it waits for your approval, an agent asked
you a question, you stopped it, a task got stuck, a tool failed, the step cap ran out or it was cut (opensoma closed, the
PC turned off).
**What you see:** the office in that same state (paused if it is halted) and, at the top, the **«Cómo seguir»** bar
with the reason in simple words (the same as the session's) and the buttons to unblock it. Also, each reason is seen in
the scene, and touching the right thing opens the same:

| Why it is halted | In the scene | What you can do (button in «Cómo seguir» and touching in the scene) |
|----------------------|--------------|------------------------------------------------------------------|
| **It waits for your approval** | The agent that asked for it waits at your door with the package (F16) | **Approve** or **Ask for changes** (with your comments). Touching your door or the agent |
| **Questions for you** | The agent waits for you seated in the meeting room, with its "?"; the "?" bubbles at your door (F10) | **Answer** each question (the agent's question and your answer, with its options if it brings them). Touching the bubble or the agent |
| **You stopped it** | Everyone still where they were (they do not go to the kitchen), the monitors paused; on resuming they continue from there | **Resume** |
| **A task got stuck** | The card in «Trabadas»; the agent with the "!" and its reason | **Resume** · **Give it a hint** (to that task or to all) · **Skip the task** · **Another tool for the role**. Touching the card or the agent |
| **A role could not continue (blocked)** | The agent with the "!" and its monitors in red | **Give it a hint and resume** · **Another tool** |
| **The tool failed / no session / not installed** | The tool plate with an ✕ or a lock | **Another tool or model for the role** · **Resume** (and how to sign in, if that is it) |
| **Whoever builds the tasks created none** | The planner at its workstation and the empty whiteboard | **Run again from that role with a hint** · **Another tool** |
| **The step cap ran out** | The usage screen's clock in red | How to raise the cap (goes to the team editor) · **Resume** |
| **It was cut** (opensoma closed, PC turned off) | Everyone still, the room paused | **Resume** |
| **An integration does not answer** (Notion…) | The role that uses it with the "!" | How to reconnect it · **Resume** |

**How it looks when unblocking it:** as soon as you choose something, the window closes and the game looks blurred with
the loading screen («Aplicando tu decisión», Applying your decision) until **what the session is waiting for
changes** (it started, it moved to another approval; an event arriving is not enough: "resumed the session" is
recorded at once and the team starts seconds later. After 40 s it is removed anyway). Meanwhile nothing can be
pressed: the Retomar button stays disabled and the server rejects a second "resume" of the same session during those
seconds (`launchCli` in `runs-fs.ts`). The same on the session screen (`acted` and `Applying` in `RunLive.tsx`). Only what changes the course of the session blocks (approve, ask for changes, resume, stop, an
instruction that resumes): skipping a task does not, because resuming is still needed. Then:
- **Resume:** the pause goes away and the lights turn on again, each one continues where it was (F18, «You resumed it»).
- **Approve / Ask for changes:** F16's animations.
- **Answer a question:** You take the answer to the agent in the meeting room and it goes back to its things (F10).
- **Hint:** You leave the note at its workstation (F20).
- **Another tool:** the workstation's plate turns to the new one with your color and the agent goes through the
  elevator (F11).
- **Skip a task:** the card moves to «Hechas» in gray, «salteada» (skipped) (F14).

**Rules:**
- They are **the same actions as the session's screen** («Cómo seguir», approve, questions), with the same API: the
  Office has no actions of its own. If something changes in the session, it changes in the Office.
- On the **phone**, the same ones it already allows today (resume, stop, approve, ask for changes, answer questions);
  hint, skip and another tool lead to doing it on the PC, unless you decide to add them to what the phone can do (see
  ❓).
- While the session works, the top bar also has **Detener** (Stop; with confirmation), the same as in the session.

❓ **Decide — on the phone, the «Cómo seguir» actions that today are only the PC's (hint, skip, another tool):**
- [YES] A. Add them to the phone too (with their test in the list of what is allowed). *My recommendation: if the
      office lets you unblock, let it be on both.*
- [ ] B. Leave them only on the PC; on the phone, the button says «Hacelo desde la PC» (Do it from the PC).

### F1 · The session starts (`run_started`)

**What happens:** you gave the team an order (sometimes with a specification, or continuing from another session, or
with PRs that have pending reviews).
**Today ✅:** only a line in the Diary.
**Proposal 🆕:**
1. You **open your door**, appear in the frame and walk in; inside, **you wave**. The door stays open while you are in
   the office.
2. You walk to the **filing cabinet** with a **golden folder = the order**, open a drawer and file it; the order's
   title appears in a sign over the cabinet for a few seconds.
3. If it comes with a **specification**, or **continues from another session** (`continuesFrom`), or brings **PR
   reviews** (`pr_review_loaded`), each one is one more folder filed with the order (inside: they are not seen).
4. You **stay in the office**: You come in through your door only once (open it, cross the frame and close it) and
   never leave. You used to go out every time you were not needed and come back in again and again. When they need
   you (approval, questions, chat) You wait in your place; when not, You hang out in the kitchen (see "Your free time").

❓ **Decide — does You stay in the office the whole session?**
- [YES] A. No: You appear only when doing something (giving the order, approving, answering, chatting). *My
  recommendation: it makes it clearer who moves what.*
- [ ] B. Yes: You stay standing next to your door looking at the tablet, always.

### F2 · Planning (roles that work once per session)

**What happens:** the analyst, the architect, the tech lead… work one after another (in the team's order). Each one
receives what the earlier ones left. The last one builds the tasks.
**Today ✅:** each one works at its workstation when its turn comes; you do not see them pass anything.
**Proposal 🆕:**
1. The first of the planning goes to its workstation and works (the monitors show it is writing).
2. When it finishes and the next planning role starts, the one that finished **takes it a light-blue folder = its plan**
   to the next one's workstation (it is inferred: one's step finished + the other's step starting, without a task).
3. If whoever builds the tasks says «nothing pending»: bubble "No hay nada que hacer" (There is nothing to do) and the
   session finishes well (F18). If opensoma asks it to check it (`run_status` with reason "nada pendiente…"): bubble
   "Me piden que lo revise" (They ask me to check it).

❓ **Decide — is planning done in a meeting?**
- [YES] A. Each one works at its computer (changed when testing: the filing cabinet is only for You and the tasks' folders).
- [ ] B. All the planning ones get together to work around the order.

### F3 · The tasks are built on the whiteboard (`task` with status `pending`)

**What happens:** whoever plans creates the tasks.
**Today ✅🔧:** the cards appear on their own in "Por hacer" (To do).
**Decided ✅:** whoever builds the tasks **goes back to its computer and works**; each task it creates **appears on its
own on the whiteboard**, in "Por hacer", with a glow (without walking to stick it, even if there are many).

### F4 · Dispatch of a request of yours (`dispatch_started`, `dispatch`)

**What happens:** when you ask for changes (from the Reviewer, the Code or the phone), opensoma decides which roles have
to take part in that task (its "route").
**Today ✅:** a line in the Diary.
**Proposal 🆕:** the **drone** flies from the rack to the whiteboard, "scans" the card (a beam of light downwards) and a
sign with the route (`dev → tester → reviewer`) appears over the whiteboard for a few seconds. If roles are added later
when checking (`added`), they appear with a "+".

### F5 · An agent takes a task (`task` → `running`, `task_phase: preparando`, `step_started`)

**What happens:** a task's work starts: opensoma prepares its working copy and starts the role's step.
**Today ✅🔧:** the agent goes to its workstation and says "Me pongo con TASK-3" (I'll get on TASK-3); the card slides to
"En curso" (In progress).
**Proposal:**
1. 🆕 The agent goes to the **filing cabinet**, opens a drawer and takes out the task's **light-blue folder**; with it
   it goes to the whiteboard, **touches the card** (the card slides to "En curso" at that moment) and goes back to its
   workstation.
2. While opensoma prepares (`preparando`), the agent is already at its workstation (the engine records it in `phase`,
   but the monitors do not show it separately).
3. If the task brings a branch to integrate (`branch_integrated`): the drone brings it a **violet folder = the branch**
   hanging below it and the agent says so ("Llegó…", It arrived…, or how many conflicts it brings).
4. If it is the same role's **second task at once**: the copy (`dev·2`) appears and a workstation is added (✅ the room
   grows on its own). 🔧 Done differently: the copy **arrives through the elevator** (section 7).

❓ **Decide — the parallel copies, when they finish:**
- [YES] A. They fade out and their workstation stays off (the room does not shrink, so nothing jumps around). *My
  recommendation.*
- [ ] B. They stay as one more agent until the session ends (as today).

### F6 · Work at the workstation (`activity`)

**What happens:** the agent keeps telling what it does (reads, edits, runs a command, searches).
**Today ✅:** seated at its workstation, with the monitors full of scrolling lines; bubbles with each activity.
**Proposal 🔧:**
1. Fewer bubbles: one every ~8 s at most, and only the ones that say something (not "reading file" ten times). The
   rest, on the monitors and in its terminal.
2. 🆕 Over the workstation, a **small plate with the tool** (and the model when touching it). That way you see what
   each one works with and F11's changes have somewhere to show.

### F7 · Pass the task to the next stage (dev → tester → reviewer)

**What happens:** when a role finishes its part well, the task continues with the next one in the chain (the engine
does not send its own event for this: it is seen as "A's step finished in TASK-3" and "B's step started in TASK-3").
**Today:** the one finishing says "¡Listo!" (Done!); the next one appears working. The hand-off is not seen.
**Proposal 🆕:** the one that finished **takes the task's folder to the next one's workstation**, gives it ("Te paso
TASK-3", I'm passing you TASK-3) and goes back. The one receiving says "Recibí TASK-3" (I got TASK-3) and starts. (The
same animation `handoff` has today, see F8.)

### F8 · Send-backs (`handoff`)

**What happens:** someone sends the work back to another role to fix it. It can come from: a reviewer or tester
(`changes_requested` or another condition), the **verification** (`tests_fallan`), the **integration** (`conflicto`),
the **final verification** or whoever does the **delivery** (the PR's reviewer asks for changes). It brings the round
number (`attempt`) and the reason (`text`). There is a cap of rounds per task (3).
**Today ✅🔧:** whoever sends it back walks with the folder to the other's workstation and gives it.
**Proposal:**
1. 🆕 A send-back's folder is **orange** (not the normal color) and over the receiver's workstation **"Vuelta 2 de 3"**
   (Round 2 of 3) appears.
2. The bubble of whoever sends it back summarizes the reason (the first line of `text`): "Faltan validaciones del DNI"
   (ID validations are missing).
3. If the send-back comes from the **verification** or the **integration** (which are not agents): the drone takes the
   folder from the rack to the fixer's workstation.
4. The card on the whiteboard shows a **↺2** in the corner.
5. If the cap is reached and it escalates or arbitrates: see F9 (arbitration) and F11 (escalate).

### F9 · Questions between roles (`question`, `answer`, `question_to_return`) and arbitrations

> **What is pending is seen ✅ (F8, F9):** an unanswered question between roles and an unfixed send-back stay in
> `world.links` (`addLink`): an arc thread of light between the two workstations, with sparks and its icon («?» cyan,
> «↺» orange; the verification's comes out of the rack), and an icon that pulses over the agent («?» over whoever
> waits, «↺ N» over whoever fixes). The question is resolved with its `answer`; the send-back, when whoever fixes
> finishes its step with that task well; both, if the task is closed or gets stuck, or when the session ends
> (`resolveLinks`). Once resolved, the thread turns green for `LINK_DONE_MS` and goes away. On arrival, the receiving
> workstation makes a wave on the floor and its monitors blink (`world.ripples`, `RIPPLE_MS`). When catching up
> (`instant`) there are no waves and what is resolved is not drawn. An arbitration and the questions to the person do
> not make a thread.

> **Video call ✅ (F8, F9):** while the question or the send-back is still pending, the two agents see each other: at
> each one's workstation, the middle monitor shows the other one "on camera" (`deskCall` and `drawMeet` in `draw.ts`),
> with the light-blue (question) or orange (send-back) frame, the voice bars of whoever talks and the camera light on.
> Once resolved it stays green for a moment and the usual monitor comes back. Only between team agents: what comes from
> the verification, from opensoma or from the person does not open a call.

> **Both at their desks ✅ (F8, F9):** while the question or the send-back is still pending, **neither of the two
> leaves their workstation** (`inPendingLink` in `engine.ts`): whoever asked and whoever has to answer, whoever sent
> it back and whoever fixes it. They do not go to rest, and a parallel copy does not fade away; if it had already
> faded, it comes back (and the send-back goes to whoever did the task, not to the first of the role). Once resolved,
> each carries on: to rest, or to fade if it was a copy without work. Before, only the one who asked stayed: the other
> workstation was left empty with the thread arriving, as if nobody was going to answer.

> **Light tubes ✅ (F7, F8, F9):** task hand-offs, send-backs and questions between roles sometimes travel as a capsule
> through a ceiling tube, from workstation to workstation, instead of walking: always if the sender is busy and,
> otherwise, alternating (one walking, the next through the tube). On arrival, the receiver says so («Recibí…», I got…,
> «Dejame ver…», Let me see…).

**What happens:** an agent needs a definition from another role: the engine asks it and comes back with the answer.
When a reviewer and whoever does the work do not agree, opensoma asks the lead (`from: "opensoma"`) and the lead
decides.
**Today ✅:** whoever asks **stays at its workstation** until it is answered: the question travels through the ceiling
tube, the two see each other on the video call of their monitors and, while it waits, it does not go to the kitchen
(`waitingAnswer`). If it was away from its workstation, it goes back to wait there. The other says "Dejame ver…" (Let
me see…). With **parallel copies** (a role with several tasks at once), the question, its thread, the video call
and the "?" belong to the agent that holds that task (`actorOf`; each pending item stores which agent each end is:
`fromKey` and `toKey`), not to the first one of its role; the copy that waits does not fade away, and when it is
answered (or the task is sent back) **that same agent goes on with it at its workstation** (`sameWorker` in
`actorFor`), instead of the first free one taking it. A **return** follows whoever really fixes it: when the step
for that task starts, its thread and its "↺" move to the workstation of the agent that took it; and when a session
with history is opened (where the copies have already faded away) it stays under the copies that worked on it, not
under the first agent of each role. Otherwise the thread reached one workstation while the agent fixing it sat at
another.
**Proposal:**
1. Normal question: whoever asks goes to the other's workstation with a "?" bubble and the first line of the question.
   The one answering turns towards it; its bubble shows the beginning of the answer. They go back to their things.
   (Almost as today.)
2. 🆕 **Arbitration:** the lead and the two who do not agree get together. Above: "¿Se entrega así o falta algo?" (Is
   it delivered like this or is something missing?). When the lead decides (`answer`), its bubble says the decision
   and each one goes back to its workstation.

❓ **Decide — questions between roles:**
- [YES] A. Whoever asks stays at its workstation until it is answered (the question goes through the tube); an
  arbitration is decided by the lead at its workstation (bubble «Decido: …», I decide: …; changed when testing: it used
  to walk to the other's workstation).
- [ ] B. Both parties get together (every question is a mini meeting).

### F10 · Questions for you (`person_question`, `person_answer`)

**What happens:** an agent needs something from you. That part waits for your answer; the rest continues.
**Today ✅:** the agent says "Tengo una consulta para vos" (I have a question for you), with its "?" above it, and You
come in through your door.
**Proposal:**
1. 🔧 The agent **goes up to the meeting room** (on the mezzanine, by the stairs) and **sits down to wait for you**; at
   your door a **bubble with "?"** stays per question (if there are 3, 3 are seen). If it cannot go or there is no free
   chair, it goes to your door, leaves the question and goes back to its workstation to wait.
2. You come in through your door and wait **in the room, standing by the whiteboard**, while there are questions (✅).
3. When you answer (from the session, the phone or wherever): they talk for a moment, You hand it the answer (**white
   folder**), the agent says "¡Gracias!" (Thanks!) and only then gets up and goes back to its things (if it still has
   another question, or is in the meeting with a visit, it stays).

### F11 · Tool and model changes

**What happens:** the engine changes a step's tool (or model) when: it ran out of plan (`tool_limit`), failed
(`tool_failed`), has no session signed in (`tool_no_session`), hung (`tool_idle`), took too long (`tool_slow`), opened
console windows (`console_storm`), a local model could not (`local_escalated`), it was rescued with another that was
working (`tool_rescue`), it was escalated to a more capable one (`escalated`) or you changed it for the session
(`role_changed`). If **all** of the role's are out of quota, it waits for renewal (`waiting_limit`).
**Today ✅🔧:** bubble "Cambio de turno: codex → claude-code" (Shift change) and a line in the Diary. With
`waiting_limit`, the agent falls asleep.
**Proposal 🆕** (with F6's tool plate; for each reason, the plate first shows its icon and halfway through **spins**
to the new tool):

| Reason | Animation |
|--------|-----------|
| No plan / no credits | The plate with a "0%" in gray, **spins and the new tool appears**. Bubble: "Sin cupo en Codex: sigo con Claude Code" (No quota on Codex: continuing with Claude Code) |
| Failed | The plate with an ✕ in red, spins to the new one |
| No session signed in | A lock over the plate, it spins to the new one. In the Diary: how to sign in |
| Hung / very slow | An hourglass on the plate, it spins to the new one |
| Console windows | A lightning bolt on the plate, it spins to the new one |
| Rescue | The **drone** comes down with the new tool (a small folder) and delivers it at its workstation |
| Escalate to a more capable one | The plate spins with a **golden glow** ("upgrade"): "Lo resuelve Claude Code" (Claude Code solves it) |
| You changed it (from the session screen or from **the agent's card**: "Cambiar herramienta", `CambiarHerramienta` in `AgentCard.tsx`) | The plate spins with your color (golden) and, if the tool changed, the agent goes to the **elevator**, leaves and **comes back** with the new one; its role changes color on the minimap and the card (`lookShift`; with the tool it started with, it is the old one again). If it cannot walk now (working, asleep), it changes in place |
| Waiting for quota on all of them | The agent goes to **its spot in the kitchen** and stays asleep («z z») with a clock showing the renewal time (`until`) |
| ✅ Added later: continues with a fallback one | Besides spinning the plate, the agent **goes to the elevator, gets in, goes down and comes back up with the new one** (section 7) |

❓ **Decide — each agent's tool:**
- [YES] A. Plate over the workstation, **only while the tool changes or has a problem** (changed when testing: fixed it
  cluttered the room); the rest of the time, on the agent's card.
- [ ] B. A color or a mark on the agent's clothes according to the tool 🎨 (needs a variant per tool).
- [ ] C. Do not show it in the scene: only on the agent's card (as today).

### F12 · Verification (`verify_started`, `verify`, `regenerated_saved`)

**What happens:** opensoma runs the command that tests the integrated project (per task and at the end of everything).
**Today ✅:** the rack's LEDs speed up and a light sweeps the cabinets, the drone stays circling over it; green if it
passed, red if it failed; the quality screen counts.
**Proposal:**
1. 🆕 The task's owner agent **takes the folder to the rack** and waits next to it while it runs (the drone flies
   above).
2. Passed: the rack turns green (a wave of LEDs) and the agent says "✓ Pasó" (Passed), leaves the folder there and, if
   it has nothing else to do, goes straight to the kitchen (it does not sit down again).
   Failed: red LEDs, "Falló" (Failed), it goes back to its workstation with the folder and a send-back from the
   verification starts (F8).
   ✅ If the Office is opened (or catches up all at once) while the tests run, whoever has the task is already waiting
   at the rack: the tests can take minutes and, with nobody there, it looked as if the session had halted.
3. **Final verification** (without a task): the drone does a big lap around the whole office and stays at the rack; all
   the agents look at the rack until it finishes.
4. ✅ Touching the rack opens the **verification** window: the one running and the history with what each one returned
   (`world.verifs`).

### F13 · Integration (`task_phase: integrando`, `merge_combined`, `integration_autoresolved`, `integration_unblocked`)

**What happens:** the task's work is joined with the rest's. Sometimes opensoma solves on its own clashes of files that
regenerate, or saves files that were unsaved; if the clash is real, it goes back to the owner (F8).
**Today:** it is not seen.
**Proposal 🆕** (according to what you choose in the map's ❓): the folder goes to the integration place; if opensoma
solved it on its own, "Resuelto solo" (Solved on its own); if whoever did the task joined both versions
(`merge_combined`), "Se juntaron las dos versiones: no hace falta volver a revisar" (Both versions were joined: no need
to review again).

### F14 · Task finished, stuck or skipped (`task` → `done` / `blocked`)

**What happens:** the task finishes (everything passed), gets stuck (nobody could, the round cap was reached, or a role
answered "bloqueado") or you skip it from "Cómo seguir".
**Today ✅:** the card slides to its column.
**Proposal:**
1. 🆕 **Done:** the last one that had it **takes the (green) folder to the whiteboard and touches the card**, which
   slides to "Hechas" with a green glow ("¡TASK-3 hecha!", TASK-3 done!); then it **files the folder in the filing
   cabinet** and goes back.
2. 🆕 **Stuck:** the card moves to "Trabadas" in red; the agent that had it stays at its workstation with the "!" (✅)
   and its bubble says the reason (the first line).
3. 🆕 **Skipped:** the card moves to "Hechas" in gray with the word "salteada" (skipped).

> **Vacuum cleaner ✅ (F14, F15):** each task that reaches «Hechas» (also the closing ones) leaves some bits of paper on
> the floor, in front of the workstation where it was done (or in front of the whiteboard if it is not known). A robot
> vacuum cleaner, which sleeps at its base against the right edge of the room, comes out, sweeps them one by one (each
> bit of paper goes like a spark to the whiteboard's «Hechas» column), jumps happily and goes back to sleep. What
> happened before opening the Office leaves no bits of paper.

### F15 · Closing (`close_task`, `close_task_done`)

**What happens:** the closing roles (documentation, final integration…) work on everything that changed in the session.
**Today:** they work at their workstation like any step.
**Proposal 🆕:** a **"Cierre"** (Closing) sign appears on the whiteboard. The closing role says "Junto lo de la sesión"
(I'm gathering the session's work), goes around the workstations that worked "collecting" their work and goes back to
its workstation to work with all of it. When it finishes (`close_task_done`), its closing card moves to "Hechas".

### F16 · Your approval (`gate`, `gate_resolved`)

**What happens:** the session waits for you to approve (after a certain role, or before the delivery). If you ask for
changes, the work goes back with your comments.
**Today ✅:** the agent that asked for it goes to your door and waits; You appear; on approving it says "¡Aprobado!"
(Approved!), on asking for changes "Pidió cambios" (Asked for changes).
**Proposal 🔧:**
1. The agent waits at your door **with the package of what was done** (the archive box) and over the door a sign
   "Espera tu aprobación" (Waits for your approval) (the door's card reader, in amber).
2. You come in and wait inside (still ✅).
3. **You approve:** You celebrate it with a gesture, the agent says "¡Aprobado!" for a second and continues (to the
   delivery or to its workstation).
4. **You ask for changes:** You explain what to change, moving your hands, and the agent goes back to its
   workstation with an **orange folder** with your comments ("Pediste cambios: voy con eso", You asked for changes: I'm on it).

✔ **Decided:** yes, you approve and answer from the Office (touching your door, the waiting agent or from the «Cómo
seguir» bar): see **FR**.

### F17 · Delivery (`deliverable`, `pr_opened`, `delivery_skipped`, the delivery's send-backs and arbitration)

**What happens:** the delivery role publishes the result (opens the PR, sends the brief, publishes the campaign). It may
not apply (`delivery_skipped`: delivery through git in a project without git). The PR's reviewer can ask for changes
(F8), escalate (F11) or the lead decides whether it is delivered as is (F9).
**Today ✅🔧:** bubble "¡Entregado!" (Delivered!) and the line in the Diary.
**Proposal 🆕:**
1. The delivery role says "Armo la entrega" (I'm putting the delivery together), goes to the whiteboard (the "Hechas"
   cards glow) and **leaves with the package** (an archive box).
2. It takes it to the **window** (or to your door, see ❓) and the package flies out with a trail; "Entregado: <link>"
   appears in a sign next to the window for a few seconds (the link is the PR's or what it delivered).
3. **Does not apply:** bubble "La entrega no aplica: <reason>" (The delivery does not apply).
4. If later the PR's reviewer sends it back: the package **comes back through the window** (as an orange folder) to
   the fixer's workstation.

❓ **Decide — where the delivery goes out:**
- [YES] A. Through the **window**, with a trail (you see it "goes out into the world"). *My recommendation.*
- [ ] B. It is given to **You** at your door.

### F18 · End of the session (`report`, `run_status`)

**What happens:** the session finishes well (`done`, also "nothing pending"), halts with an error (`failed`), gets stuck
(`blocked`), you stop it (`stopped`) or you resume it (`running` with reason "retomada", resumed).
**Today ✅:** on finishing well, everyone celebrates in front of the whiteboard with confetti and the **end-of-level
screen** appears (`LevelComplete.tsx`): stars (3 if everything went right the first time, 2 with fixes, 1 if there were
stuck or skipped tasks), the tasks, the time, the usage, the fixes, the verifications and who worked the most, with
buttons to the final report, a new session and the session. It only appears if you watched it finish; afterwards, with
«Resultado» (Result; in the panel and on the phone, section 7). If it halts, the room is paused. When stopping it or
when it halts, the step that was running is cut (opensoma does not send its `step_finished` and redoes it on resuming):
its agent is left free, with «Paso cortado» (Step cut) in its terminal (`cutSteps`); before, it stayed «working» at its
workstation forever. The same with a free agent that was left seated marked as «resting» (infinite `idleSince`: it was
going to the kitchen, but another movement or catching up with a session opened halfway left it at the workstation):
`tick` still sends it to the kitchen; before, it stayed still at the workstation, as if it were working.
**Proposal:**
1. **Finished well:** 🆕 the **report** appears as a sheet of light floating over the filing cabinet, with the sign
   «Informe final · tocá para leer» (Final report · touch to read) (the summarized `ENTREGA.md`: tasks done,
   verification, delivery); You come in and **celebrate** with the team in front of the whiteboard.
2. **Halted / stuck:** the room paused (✅); 🆕 the agent of the role where it halted with its "!" and its monitors in
   red; touching it, the card shows the reason and "Cómo seguir" (the same as the session).
3. **You stopped it:** 🆕 the room paused and everyone still where they are, with the monitors paused.
4. **You resumed it:** 🆕 the lights turn on again (as when opening, F0) and each one continues where it was.

### F19 · High usage (`consumption_alert`)

**Today ✅:** the usage screen turns red, the agent says "Esto consume mucho" (This consumes a lot) / "Uy, salida enorme"
(Oops, huge output). The usage screen is a spaceship dashboard: a bar per tool that rises live and its energy reserve;
without quota (`tool_limit`, `waiting_limit`), the reserve empties and blinks, and a soft alarm goes off on the screen.

Also ✅, a **soft alarm** (red light that spins) over the role's workstation for a few seconds. Related: the **code
map** (the files they touch and, in red, if two agents change the same one) is no longer drawn in the room: it is seen
in «La sesión» (The session).

### F20 · Your hint (`guidance`) and chats

**What happens:** you give a role a hint to unblock the session, or you chat with an agent.
**Today ✅:** full chat, and part of the game: the agent goes to its workstation while it answers and **says what it
is doing** (`chatDoing`), You type on the tablet; when done it says how its answer starts and, with the chat minimized,
the answer shows up in a bubble over the agent with «Ver completo»; above the text box there are quick requests. From
the second message on the chat resumes the tool's conversation (it answers faster). The hint is only a line in the
Diary.
**Proposal 🆕 (hint):** You walk to the role's workstation and leave it a **note** (a small golden folder); the agent
"reads" it (bubble «Nota: …», Note: …, with the first line).

### F21 · Take control of a step (`step_handoff`, `step_returned`)

**What happens:** you take a running step and work in the terminal; then you give it back.
**Today ✅🔧:** bubble "Tomaste el control" (You took control) / "Sigo yo" (I'll continue).
**Proposal 🆕:** You walk to the workstation and sit in its chair, the agent **moves aside** and You stay in front of
the monitors. When giving it back, You leave and the agent goes back to its place: "Sigo yo".

### F22 · Requests between offices (`office_request`, `office_waiting`, `office_answer`)

**What happens:** an agent needs something another office does and the person asks for it (Pisos → Pedidos entre
oficinas); if it is not ready yet, the request waits for the front that delivers it and the answer arrives by itself
(`board/requests.mjs`).
**Today ✅:** on asking, You goes to the agent's workstation, takes the request (a small note folder) and says "Se lo
pido a …" (I'll ask … for it); the workstation shows "Pedido a …". If it is put on hold, the workstation says "Espera a
P-3 (PC-B)". When it arrives, it says "Llegó de …" and the hand-over is F10's (`person_answer`, which comes right after).
Everything is in the Diary.
**In the building:** nobody is shown crossing from one office to another. It used to be shown (the person of the office that answered went to the other one and came back) and was removed: each PC started that walk when it **found out** about the answer —on fetching the board from the repository, each at its own time— and ran it on its own clock, so on one PC it was seen earlier, later or not at all; it showed something that was not happening the same way in the other office. What happened with the request is seen where it is true for everyone: in the video call, in the requests list and in the Diary.
**Asking from the game ✅:** the "Pedidos entre oficinas" button (or "Pedirle algo a esta oficina", watching another PC's).
**Making a call ✅:** the "Videollamada" (Meet) button in the game's bar opens the start screen (`StartCall.tsx`): your camera and who you call (nothing is typed). Pressing "Llamar" (Call) leaves "Llamando a …" (Calling) with the other office's camera and the red button to hang up, until the other office really answers; only then the chat opens and you can write. If they do not answer in 45 seconds, it hangs up and says so. In the demo you can call Frontend, Diseño or QA.
**Answering and hanging up ✅:** on pressing **Atender** (Answer), You drop what You were doing, go **sit in the meeting room** and the chat opens (`CallChat`). From there it is a call between people (`held`): both write messages, there is no filler talk and no time-out, and You **do not leave the room** (whatever You had to do —read a stuck card, leave a note— waits until they hang up: `boss.later`). The call ends **only** when someone presses **Cortar** (Hang up) in the chat, on either side (`closeCall`): it travels as an `ended` message, which also closes the request if it was only the call (`hungUp`); in the other office they say goodbye and it says "hung up". A request waited for by a session's question works as before: what the receiver sends is the answer.
**Where the call travels:** over the **direct line** between the two PCs (Meet: the live connection with the bridge, end-to-end encrypted; see [09 · Mobile and bridge](../09-mobile-and-bridge.md)), not through the project's board. Calling, answering, each message and hanging up arrive right away. The call lives above every screen (`MeetProvider`): it rings wherever you are, and if the Office is open it also shows in the game. In the chat you write or record a **voice message**. The call used to go through the board (files in the repository): it was slow to come in and messages arrived late. Only the requests a session's question is waiting for still go through the board.
**Incoming call ✅:** when another office's You writes to you, the notice (`IncomingCall.tsx`) shows up above the game with their camera, their name and what it is about, and it rings until the person **answers** (the call starts in the room and the chat opens) or **hangs up** (it hangs up; the other office is told you couldn't take it and to try later —a `busy` message in the request's chat, with which their game ends the call and says so—; the request stays waiting and is answered later from the chat). If nobody does anything in 25 seconds, it becomes a missed call. The demo shows it with its call from "Frontend", and the reverse case with a call to "QA" that is not answered.
**Another office comes to ask ✅:** its You (with clothes in its office's color and its sign) comes in through your
door and sits in the meeting room; You set up the meeting with whoever leads and the roles the request names, they
talk, and when it is answered You hand it the answer and the visit leaves through your door (section 7).

---

## 4. Pace and priorities

- **Live:** if many events arrive together, the old ones are applied without animation (✅, cap 25). The long walks
  (taking to the rack, to the window) are shortened if the same agent's next event already arrived.
- **Replay:** it respects the real pace, compressed (✅). At ×3, the hand-offs (F7) and sticking cards (F3) go fast.
- **Bubbles — priority from highest to lowest:** question for you › failure / stuck › send-back › tool change › task
  hand-off › activity.
- **Nobody walks through anything:** the paths avoid workstations and furniture (✅).

---

## 5. The art that is needed 🎨

The folders, the package, the plate, the elevator, the rack and the signs are drawn with code, with whatever color is
needed. The furniture and the people are art made in Blender (see [16 · The Office](../16-office.md)).

| Piece | For which flow | Needed |
|-------|----------------|-----------|
| Delivery package (archive box) | F16, F17 | ✅ Drawn with code |
| Folder / note | F2, F5, F7, F8, F20 | ✅ Drawn with code (`drawFolder`) |
| Asleep agent | F11 (waiting for quota) | ✅ A row of the people's animation |
| Vacuum cleaner (moving, asleep, happy) and its base | Section 7 (when a task is closed) | ✅ Done |
| Filing cabinet (closed and with a drawer open) | F1, F5, F14, F18 | ✅ Done |
| Kitchen and meeting room | Section 7 | ✅ Done |
| Integration terminal | F13, only if you choose option B | Only with B |
| A mark of the tool on the clothes | F11, only if you choose option B | Only with B |

---

## 6. How I would build it (for your information)

1. **First the engine** (`engine.ts`, without drawing): each flow as a sequence of the agents' steps (go to, carry,
   give, wait, look), with tests per flow (`test/flows.test.mjs`: "this event arrives → the agent does this").
2. **Then the drawing** (`draw.ts`): colored folders, tool plate, signs, the report.
3. **The demo** (`demo.ts`) goes through all the flows, so everything can be seen without a project.
4. It is tested in the panel (it used to be copied to the phone too; the game is no longer in the app).
5. In parts, in this order (each part can be seen and adjusted before the next):
   - **Part 1 ✅ done:** F5, F7, F8, F14 (a task's cycle: take, pass, send back, finish) + whiteboard. F5's
     integration part was left for later (F13, part 5). «Vuelta N» shows the round number, without "de 3" (of 3): the
     real cap depends on the team (`max_attempts_per_task`) and the office does not invent it.
   - **Parts 2 to 5 ✅ done** (FA, FR, F0 to F21).

**What ended up different from what is written above (so you know when testing):**
- F6 / F11: the plate shows the tool's **name** with its color (not a logo: the logos are not in the game's art); the
  model is on the card.
- F9: in an arbitration nobody walks: the lead decides at its workstation (bubble «Decido: …»).
- F12: with the final verification the agents do not turn towards the rack (only the drone does the lap).
- F16: if the approval's key does not say which role it is from (the final one), the delivering role waits at your
  door.
- F18: You celebrate with the team for a few seconds and go back to your own thing (You no longer leave the office).
- F14: when a card reaches «Trabadas» (Stuck), You go to the whiteboard, read it for a moment (a bubble with glowing
  «skeleton» lines) and come back; if several arrive in a row, You read them in the same trip. With a «Hecha» (Done)
  one You **no longer go** (You crossed the office once per delivered task): the card glows and the cleaner comes out.
- When leaving the Office and coming back, it continues as you left it (each agent where it was): the session's world
  is saved.
- Live, the session's state is applied **after** animating its events (before, it was applied first and, in a real
  session, the whiteboard was already up to date when the event arrived: there was nothing to animate).
- F7, F8, F9: not all the hand-offs go walking: some travel through the ceiling's **light tubes** (section 7).
- F10: the agent that asks you a question waits for you seated in the meeting room, not at its workstation.

---

## 7. What was added to the game after the design

Everything comes from what already happens in the session (rule 1): none of this invents data. What is drawn in the
scene comes with the engine. The "On the phone" column of the tables is from when the game was in the app: it does not
apply today.

### Touching the scene's things (windows)

| What you touch | What opens | On the phone |
|-----------|-------------|---------------|
| **An agent** | Its **card** (status, tool and model, its cards, its tasks, its history) and, from it, the **chat** with the agent | The same |
| **An agent's workstation** (its desk and its monitors: `Hit` `desk`) | Its **terminal** (its console): what it does live (each action of its tool, what it writes, when each step starts and ends), on glass next to the workstation, attached to it (`deskScreen`): it stays there even if the agent walks away, and opens on the side where there is room. Up to three at once. From it: its card; if it needs you, «Responder» (Answer), «Aprobar» (Approve) or «Cómo seguir» | Only one, fixed on the side opposite the workstation (the screen is small); from it, the card |
| **The whiteboard** | The tasks; touching one, its detail (the same as the session's) | The same |
| **A wall screen** | The observability: usage, tasks or quality, with charts and tables | The same |
| **The filing cabinet** (with the report) | The final report | The same |
| **Your door / You** | «Cómo seguir» when they wait for you (approve, answer) | The same |
| **The rack** | The verification: the one running (task, agent, command, how long ago), how many passed and failed, and the history with what each one returned | The same |

Also: the **console** (top left, minimizable) with the activity, the questions between agents and the send-backs; the
**loading screen** like a game's while the session is read; and in the panel, the Office's **small floating window**
that appears on its own when a session is working.

### Ambient lights (F0, F16, F18 and always) ✅

The office is tinted according to how the session is going (`ambientOf`): **green** if it finished well, **red
pulsing** if it halted or got stuck, **gray** if you stopped it, **yellow pulsing** if it waits for you (approval or
questions), **violet** if someone ran out of quota, **light blue** while they work and **calm blue** if nothing is
happening. Since the office is in daytime, it is just a soft tint that comes from the edges and the ceiling (the middle
stays clean to see the team) and goes from one color to another gradually. With the session halted, a dark veil also
pauses the room.

### End-of-level screen (F18) ✅

When the session you are watching finishes well (live, when replaying it or in the demo), like passing a level:
**stars** (3 if everything went right the first time; 2 if everything was done, with some fixes; 1 if there were stuck
or skipped tasks or it cost a lot), the team jumping, and the numbers that rise from zero: tasks done (and skipped or
stuck), the time from the first to the last step, the usage (tokens and calls to the AI), the fixes, the verifications
and **who worked the most**. Buttons: read the final report, new session, go to the session or keep watching. If you
open a session that had already finished it does not appear on its own: the **Resultado** (Result) button stays at the
top. The same on the phone.

### Code map (F6, F19) ✅

**The files the agents touched** in the session (the ones their actions name, `activity`), grouped by folder, with
the ones being touched lit up and in **red** if two agents change the same one with little time between one and the
other. It is no longer drawn in the room (over the table it got lost among the furniture): it is seen in «La sesión»
(The session). The engine still records which file each one touched (`touchFile`).

### Usage panel as a spaceship dashboard (F11, F19) ✅

The wall's usage screen shows the total tokens at the top, a **bar per tool** that rises live and each one's plan
**energy reserve** (four cells). When a tool runs **out of quota** (`tool_limit`, `waiting_limit`), its reserve empties
and blinks red and a **soft alarm** goes off (the frame blinks and a beacon spins) for a few seconds; the reserve fills
up again when that tool works again. The usage-over-time chart stayed in the detail (touching the screen).

### Light tubes between workstations (F7, F8, F9) ✅

Task hand-offs, send-backs and questions between roles **sometimes travel as a bright capsule** through a ceiling
tube, from workstation to workstation, instead of walking: always if the sender is busy with something else and,
otherwise, alternating (the first walking, the next through the tube, so a replayed session looks the same). The
capsule is the folder's color (task, send-back) or light blue with «?» if it is a question; the tube glows only while it
travels. On arrival, the receiver says so («Recibí…», I got…, «Recibí la devolución de…», I got the send-back from…,
«Dejame ver…», Let me see…).

### Vacuum cleaner (F14, F15) ✅ 🎨

The bits of paper look like colored **fragments**: they fall spinning one by one, leave a ring when they touch the
floor and, when swept, spiral toward the vacuum cleaner before leaving as a spark.

Each task that reaches «Hechas» (also the closing ones) **leaves some bits of paper on the floor**, in front of the
workstation where it was done (or in front of the whiteboard if it is not known who did it). A **robot vacuum
cleaner** —round, which sleeps with its «z» at its base against the right edge of the room, in front of the meeting
room— comes out, goes to the bits of paper and **sweeps them one by one**: each bit of paper goes like a **spark** that
flies in an arc to the whiteboard's «Hechas» column. When it finishes it jumps happily and goes back to sleep; if
another task is closed while it goes back, it comes out again. What happened before opening the Office leaves no bits
of paper (the floor starts clean).

### Elevator (F5, F11) ✅

An **elevator door** on the back wall, next to the rack (`drawLiftDoor`, `drawLiftCabin`): two steel leaves that slide
to the sides, its frame, an indicator on top and the button panel next to it. A trip (`liftTrip`, which lasts
`BEAM_MS`): the agent goes to the door, the door opens (the cabin's light falls on the floor), it gets in, the door
closes, the indicator shows with an arrow that the elevator goes down and comes back up, the door opens and it gets
out. Two things go through it:

- **The parallel copies** (`dev·2`, F5): they do not appear at their workstation. They arrive through the elevator:
  they appear in front of the open door and only then walk to what they have to do (to the filing cabinet to fetch
  their task, or to their workstation). When they finish, they fade out and their workstation stays off.
- **A fallback tool** (F11: no quota, failure, no session, hung, slow, consoles, a local model that could not, escalate
  to a more capable one, or a step that starts «with fallback»): besides spinning the plate, the agent goes to the
  elevator, makes the trip and comes out with the new tool («Volví con Claude Code», I'm back with Claude Code) and
  returns to its place. If there is no tool to continue with, or the agent is busy walking or waiting for quota, only
  the plate spins. The rescue (`tool_rescue`) is still the drone bringing the tool. It is the same agent: an agent is a
  role (rule 3), the tool is what it uses.

What already happened before opening the Office is not animated: the copies are already at their workstation.

### The kitchen: where the team (and You) rest 🆕 🎨

At the front of the room there is a **kitchen** (`setKitchen`, `kitchenAt`): coffee maker, fridge, microwave, water
dispenser, soda and snack machines, a breakfast bar with stools, tables with chairs, a couch and a corner with a TV
and a couch to play. Whoever is without work for a while goes there, to its spot, and does what is done in that spot
(`kitchenFrame`): with its back turned using the coffee maker or the fridge and then drinking or eating, seated at a
table, on the couch or playing in front of the TV (which turns on while someone plays); if it has someone next to it,
they chat. Every now and then it moves to another free spot.

**Your free time** (`bossLounge`): You are always inside. With nothing for you (approvals, questions, chats), You
hang out in the kitchen **from one spot to another**: make a coffee, sit on a sofa or at a table, play the console,
take something from the fridge or the machines. Each stay lasts 30 to 55 seconds and then You pick another free spot.
Without a kitchen, You stay in your place.

- **If an agent delivers a task**, You carry on: You no longer go to the whiteboard for every finished task.
- **If you're needed** (F10, F16, F20), You finish your stay and go to your place (by the door, or in the meeting room
  if there is a question), without going out and coming back in.

### Coffee while waiting (F10, F11) ✅

If an agent **waits a long time** —without quota waiting for its plan to renew (F11), or with an unanswered question for
you (F10)— after 15 seconds it says «Mientras espero tu respuesta, un café» (While I wait for your answer, a coffee; or
«Mientras se renueva, un café», While it renews, a coffee), goes to the kitchen's coffee maker, waits for it to come out
and goes back to wait at its place (the meeting room, its workstation or the kitchen) with the steaming cup in hand for
a while. It goes at most once per minute. With the session stopped or halted, it does not: everyone stays still. In the
demo the documenter does it, which runs out of quota before its turn.

### The meeting room (F10, F22) ✅ 🎨

On a **mezzanine** at the back right (you go up by a front staircase, with a glass railing): a long table with colored
chairs and a whiteboard (`meetingRoomOf`). What needs the person is solved there:

- **A question for you** (F10): the agent goes up and sits down to wait for you; You come in and stand by the
  whiteboard until you answer; You hand it the answer and only then it gets up and goes back to its things.
- **Another office comes to ask for something** (`world.visit`, `setVisit`, `drawVisit`): its You, with clothes in its
  office's color and its sign, comes in through your door («¡Hola! Vengo de …», Hi! I come from …), goes up and sits in
  the middle of the table; whoever leads the team and the roles the request names go to the meeting. They talk one
  bubble at a time (what it asks for, «Lo vemos con el equipo», We'll look at it with the team, «Lo reviso y te digo»,
  I'll check and tell you…). When it is answered, You take it the answer, the visit says thanks («¡Gracias! Se lo llevo
  a mi equipo», Thanks! I'll take it to my team) and leaves through your door, and each one goes back to its things.

---

## Appendix · Each session event and its flow

| Event | Flow | Today |
|--------|-------|-----|
| *(not events: the session's state on entering, `POST /api/runs` to start)* | FA | ✅ it puts itself in the state on its own; «Nueva sesión» if there is none |
| *(session actions: `resume`, `stop`, `approve`, `reject`, `guide`, `skip`, `role`, `retry_start` and `POST /api/questions`)* | FR | ✅ «Cómo seguir», in the panel and on the phone (`retry_start`, only in the panel) |
| `run_started`, `pr_review_loaded` | F1 | ✅ You come in and file the order (and its folders) in the filing cabinet |
| `step_started` (planning role) / `step_finished` | F2, F6 | ✅ it works at its workstation, passes its plan; the terminal shows each step; a parallel copy arrives through the elevator |
| `task` (pending / running / done / blocked) | F3, F5, F14 | ✅ the whiteboard; take the folder out of the filing cabinet, touch the card and file it when finishing; when closed, bits of paper and the vacuum cleaner |
| `dispatch_started`, `dispatch` | F4 | ✅ the drone scans the card and shows the route |
| `task_phase` (preparando / integrando), `branch_integrated` | F5, F13 | ✅ the folder to the rack, the drone brings the branch |
| `activity` | F6 | ✅ the workstation's monitors, the terminal, the code map (in «La sesión») |
| *(A's step ends + B's step starts on the same task)* | F7 | ✅ carries the folder walking or through the light tube |
| `handoff` | F8 | ✅ orange folder (walking or through the tube), «Vuelta N», ↺ on the card |
| `question`, `answer`, `question_to_return` | F9 | ✅ whoever asks waits at its workstation; the «?» capsule goes through the tube; video call on the monitors |
| `person_question`, `person_answer` | F10 | ✅ the agent waits for you seated in the meeting room, bubble at your door, You hand it the answer; while waiting it **does not leave the room** (it used to go down for a coffee and You were left talking alone) |
| `office_visit`, `office_visit_done` | F22 | ✅ another office's You comes in through your door and the meeting takes place in the room |
| `tool_limit`, `tool_failed`, `tool_no_session`, `tool_idle`, `tool_slow`, `console_storm`, `local_escalated`, `tool_rescue`, `escalated`, `role_changed`, `waiting_limit` | F11 | ✅ the plate spins and, with a fallback one, the agent goes through the elevator; without quota, the usage panel's reserve empties, violet light, it sleeps in the kitchen and, if it waits a long time, it goes for a coffee |
| `verify_started`, `verify`, `regenerated_saved` | F12 | ✅ rack and drone, the big lap at the end |
| `merge_combined`, `integration_autoresolved`, `integration_unblocked` | F13 | ✅ bubble at the rack |
| `close_task`, `close_task_done` | F15 | ✅ «Cierre» sign; when finished, bits of paper and the vacuum cleaner |
| `gate`, `gate_resolved` | F16 | ✅ waits at your door, yellow light |
| `deliverable`, `pr_opened`, `delivery_skipped` | F17 | ✅ the package goes out through the window |
| `report`, `run_status` | F18 | ✅ report over the filing cabinet, celebration, ambient light, end-of-level screen |
| `consumption_alert` | F19 | ✅ screen in red and alarm over the workstation |
| `guidance` | F20 | ✅ You leave the note at the workstation |
| `step_handoff`, `step_returned` | F21 | ✅ the agent moves aside and You take its place |
