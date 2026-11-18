# The Office's flows

> **How each thing that happens in a session looks in the Office**, end to end. It started as a draft to decide (the
> **❓ Decide** boxes were left marked with what you chose) and today **everything in this document is done**, in the
> panel and on the phone. In each flow, «Today» and «Proposal» stayed as they were written when designing: what was
> proposed is what was built, with the differences in **section 6**. What was added to the game after the design (each
> robot's terminal, the ambient lights, the end of level, the code map, the usage panel, the light tubes, the cleaning
> robot, the teleporter, the coffee machine…) is in **section 7**. When something is added to the game, it is noted
> here.
>
> Marks: ✅ done · 🆕 new (when designing it) · 🔧 done, but changed when testing · 🎨 with own art from Qwen.
>
> The on-screen texts are quoted in Spanish, as they appear in the app, with an English gloss where it helps.

---

## 0. Rules that apply to all the flows

1. **The office shows what really happens, it does not invent.** Each animation comes from a real event of the session
   (`events.jsonl`) or from its state (`state.json`). If something is not known, the robot stays calm instead of acting.
   That way what you see in the office always matches the session's screen.
2. **Agnostic.** It talks about roles, tasks, reviews and deliveries, never about "code" or "tests" in the texts: the
   same game works for a software team, a law firm or a marketing agency. What the workstations' screens show (IDE,
   console, documents) depends on what the agent says it does.
3. **One robot = one role.** The tool and the model are "what it has inside": they change without the robot changing.
   If a role works on two tasks at once, a **copy** of the same robot appears (`dev·2`).
4. **It is understood at a glance.** One bubble per robot at a time (the most important wins); what happens very fast
   is summarized. Everything stays in the **Diary** and in each task's history.
5. **The same game on the PC and on the phone.** Everything in this document applies to both: the engine, the drawing
   and the art are the same (they are copied to the phone). Only how the windows open changes, because of the screen
   size (see section 7).
6. **Three ways of watching:** *Live* (what already happened appears at once, without animation, and the new is
   animated), *Replay* (the session from the beginning, with its pace compressed, ×1 or ×3) and *Demo* (an invented
   session that has to go through **all** the flows in this document, so it is useful to show opensoma).
7. **The office is always in the same state as the session** (FA) and **lets you do the same as the session's
   screen:** start a new one, resume it, approve or ask for changes, answer questions, unblock it (FR) and chat with an
   agent. It uses exactly the same as Sessions (the same validations and the same API): there are not two different ways
   of doing something, there are two doors to the same thing.

---

## 1. The office's map (what each place is)

| Place | What it is used for | Status |
|-------|-----------------|--------|
| Each role's **workstation** (light emitter + 2 holographic screens, without partitions: the room stays open) | Where it works. The screens show what it does; touching the robot opens its terminal (section 7) | ✅ |
| **Charging base** (one per robot, in front) | Where it rests without work, or waits for its plan to renew. When it finishes an errand (taking a cube, leaving the card) with nothing else to do, it goes straight to its base: if it sat down again it would look like it is working | ✅ |
| **Whiteboard** (right wall) | The tasks in 4 columns: Por hacer · En curso · Hechas · Trabadas (To do · In progress · Done · Stuck). The sparks of what is swept arrive at «Hechas» | ✅ |
| **Your door** (right wall) | Where You come in; where a robot waits for your approval and where the questions' bubbles stay | ✅ |
| **Rack** (back) | The verification (the command that tests everything integrated) and the integration | ✅ |
| **Drone** | Flies around; during the verification it stays over the rack; it brings branches and the verification's send-backs | ✅ |
| **Wall screens** (usage, tasks, quality) | The session's observability. The usage one is a **spaceship dashboard** (section 7) | ✅ |
| **Holographic table** | Where You leave **the order** when starting (F1), the **final report** when finishing (F18) and the **code map** floating (section 7) | ✅ |
| **Ceiling light tubes** | Where the capsules of some hand-offs and questions between workstations travel (section 7) | ✅ |
| **The cleaning robot's base** (against the right edge, between the sofa and the holographic table) | Where it sleeps; it comes out to sweep when a task is closed (section 7) | ✅ 🎨 |
| **Elevator** (formerly the teleporter; against the back wall, next to the racks) | Where the parallel copies arrive and where a robot that switches to a fallback tool goes through (section 7) | ✅ |
| **Coffee machine** (to the right of the sofa) | Where a robot that waits a long time (without quota or your answer) goes (section 7) | ✅ |
| **Sofa** | Decoration | — |
| **Window** | Where **the delivery goes out** (F17) | ✅ |

❓ **Decide — integration place** (when opensoma joins a task's work with the rest's):
- [YES] A. The robot takes the cube to the **rack** (integrating and verifying stay in the same place). *My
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

> **Ambient light ✅:** the whole office is tinted according to how the session is going (see section 7).

**What happens:** you enter the Office (what is shown according to how the session is: see **FA**), or you choose
another session in the selector to watch it.
**Today ✅:** the office appears built as the session is now (each one in its place, the whiteboard up to date), with
the loading screen while it reads the session, and the lights turn on from back to front.
**Proposal:**
1. 🆕 A short entrance (1 s): the floor lights turn on from back to front and the robots appear with a flash. Only on
   opening, never in the middle of the session.
2. If the session already finished: the team is celebrating (✅). If it was halted: low lights (✅) and the robot that
   halted it with its "!" (🆕, see F18).

### FA · On entering the Office: it puts itself in the session's state on its own 🆕

**The rule:** the Office **always shows the same state as the session**, no matter where it was started, resumed or
halted from (Sessions in the panel, New on the phone, or the Office itself). There is nothing to choose: on entering,
the Office checks how the project's session is and puts itself at that point.

| How the project's session is | What you see on entering the Office |
|----------------------------------|--------------------------------|
| **Working** (starting, planning, with tasks in progress…) | The game **in the same state**: each robot doing what it is doing, the whiteboard with its tasks in their columns, whoever waits at your door, the tool changes that already happened. What happened before is built at once (without animation) and from there it continues live |
| **Halted or waiting for you** (it waits for your approval, has questions for you, you stopped it, it got stuck, failed or was cut) | The game **in the same state**, with low lights, and at the top the **«Cómo seguir»** (How to continue) bar with what unblocks it: resume, approve or ask for changes, answer… (see **FR**) |
| **No session running** (one was never started, or the last one already finished) | First, **the «Nueva sesión» (New session) screen** (the same as Sessions') that asks you for the data to start. When you launch it, **you enter the game with the staging** (F1) |

This applies the same if you start or resume the session from **Sessions**: when you then enter the Office, it is
already at the point the session is at. And if you have the Office open while you start or resume from elsewhere, the
Office switches to that session on its own.

**The «Nueva sesión» screen** (on its own, only if the project has no session; otherwise, when you ask for it with
＋ Nueva sesión. If it appeared when the last one finished, on finishing the one you are watching it would cover the
celebration and the end of level):
- It is a full-screen holographic screen, **before** the game; behind, off and blurred, you see the office with your
  team resting at their bases.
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
the robots wake up at their bases and go to their workstations, and You come in through your door with the order (F1).
From there, everything continues live.

**Sessions and Office, back and forth:** the panel's session detail adds a **«Ver en la Oficina»** (See in the Office)
button (the phone already has it); in the Office, «Ir a la sesión» (Go to the session) takes you to the detail (as
today).

❓ **Decide — if the last session finished well recently, on entering:**
- [yes] A. The «Nueva sesión» screen (as any time there is none running); the finished one is seen from «Ver una sesión
      anterior». *My recommendation: what you will most want to do is start another one.*
- [ ] B. First the finished session (the team celebrating and the report) with a «Nueva sesión» button.

### FR · Session halted or waiting for you: resume or answer from the Office 🆕

**What happens:** the session does not move forward because of something: it waits for your approval, an agent asked
you a question, you stopped it, a task got stuck, a tool failed, the step cap ran out or it was cut (opensoma closed, the
PC turned off).
**What you see:** the office in that same state (low lights if it is halted) and, at the top, the **«Cómo seguir»** bar
with the reason in simple words (the same as the session's) and the buttons to unblock it. Also, each reason is seen in
the scene, and touching the right thing opens the same:

| Why it is halted | In the scene | What you can do (button in «Cómo seguir» and touching in the scene) |
|----------------------|--------------|------------------------------------------------------------------|
| **It waits for your approval** | The robot that asked for it waits at your door with the package (F16) | **Approve** or **Ask for changes** (with your comments). Touching your door or the robot |
| **Questions for you** | The robot with its hand raised; the "?" bubbles at your door (F10) | **Answer** each question (the agent's question and your answer, with its options if it brings them). Touching the bubble or the robot |
| **You stopped it** | Everyone still where they were (they do not go to charge), screens paused; on resuming they continue from there | **Resume** |
| **A task got stuck** | The card in «Trabadas»; the robot with the "!" and its reason | **Resume** · **Give it a hint** (to that task or to all) · **Skip the task** · **Another tool for the role**. Touching the card or the robot |
| **A role could not continue (blocked)** | The robot with the "!" and red light at its workstation | **Give it a hint and resume** · **Another tool** |
| **The tool failed / no session / not installed** | The tool plate in red with a lock or an ✕ | **Another tool or model for the role** · **Resume** (and how to sign in, if that is it) |
| **Whoever builds the tasks created none** | The planner in front of the empty whiteboard | **Run again from that role with a hint** · **Another tool** |
| **The step cap ran out** | The usage screen's clock in red | How to raise the cap (goes to the team editor) · **Resume** |
| **It was cut** (opensoma closed, PC turned off) | Everyone still, low lights | **Resume** |
| **An integration does not answer** (Notion…) | The role that uses it with the "!" | How to reconnect it · **Resume** |

**How it looks when unblocking it:** as soon as you choose something, the window closes and the game looks blurred with
the loading screen («Aplicando tu decisión», Applying your decision) until **what the session is waiting for
changes** (it started, it moved to another approval; an event arriving is not enough: "resumed the session" is
recorded at once and the team starts seconds later. After 40 s it is removed anyway). Meanwhile nothing can be
pressed: the Retomar button stays disabled and the server rejects a second "resume" of the same session during those
seconds (`launchCli` in `runs-fs.ts`). The same on the session screen (`acted` and `Applying` in `RunLive.tsx`) and
in the phone's Office. Only what changes the course of the session blocks (approve, ask for changes, resume, stop, an
instruction that resumes): skipping a task does not, because resuming is still needed. Then:
- **Resume:** the lights come up again, each one continues where it was (F18, «You resumed it»).
- **Approve / Ask for changes:** F16's animations (You with a thumbs up or with the pencil).
- **Answer a question:** You take the answer to the robot and it lowers its hand (F10).
- **Hint:** You leave the note at its workstation (F20).
- **Another tool:** the workstation's plate turns to the new one with your color (F11).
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
1. You **open your door**, appear in the frame and walk in; inside, **you wave** («waving» animation). The door stays
   open while you are in the office.
2. You walk to the **holographic table** with a **golden cube = the order** and leave it there; the order's title
   appears floating over the table for a few seconds.
3. If it comes with a **specification**: the cube brings a document icon. If it **continues from another session**
   (`continuesFrom`): a second gray cube "what came from the earlier session". If it brings **PR reviews**
   (`pr_review_loaded`): a third orange cube "pending reviews".
4. You walk to your door, **go out crossing the frame and close it** (or stay, see ❓). You never appear or disappear in
   the middle of the room: you always come in and go out through your door. When they need you (approval, questions,
   chat) you also come in through it and wait inside; when it is solved, you go out and close it.

❓ **Decide — does You stay in the office the whole session?**
- [YES] A. No: You appear only when doing something (giving the order, approving, answering, chatting). *My
  recommendation: it makes it clearer who moves what.*
- [ ] B. Yes: You stay standing next to your door looking at the tablet, always.

### F2 · Planning (roles that work once per session)

**What happens:** the analyst, the architect, the tech lead… work one after another (in the team's order). Each one
receives what the earlier ones left. The last one builds the tasks.
**Today ✅:** each one works at its workstation when its turn comes; you do not see them pass anything.
**Proposal 🆕:**
1. The first of the planning goes to the table, **takes the order's cube** and takes it to its workstation. It works
   (screens according to what it does: documents if it reads, IDE if it writes).
2. When it finishes and the next planning role starts, the one that finished **takes it a light-blue folder = its plan**
   to the next one's workstation (it is inferred: one's step finished + the other's step starting, without a task).
3. If whoever builds the tasks says «nothing pending»: bubble "No hay nada que hacer" (There is nothing to do) and the
   session finishes well (F18). If opensoma asks it to check it (`run_status` with reason "nada pendiente…"): bubble
   "Me piden que lo revise" (They ask me to check it).

❓ **Decide — is planning done in a meeting?**
- [YES] A. Each one works at its computer (changed when testing: the table is only for You).
- [ ] B. All the planning ones go to the holographic table and work there, standing, around the cube.

### F3 · The tasks are built on the whiteboard (`task` with status `pending`)

**What happens:** whoever plans creates the tasks.
**Today ✅🔧:** the cards appear on their own in "Por hacer" (To do).
**Decided ✅:** whoever builds the tasks **goes back to its computer and works**; each task it creates **appears on its
own on the whiteboard**, in "Por hacer", with a glow (without walking to stick it, even if there are many).

### F4 · Dispatch of a request of yours (`dispatch_started`, `dispatch`)

**What happens:** when you ask for changes (from the Reviewer, the Code or the phone), opensoma decides which roles have
to take part in that task (its "route").
**Today ✅:** a line in the Diary.
**Proposal 🆕:** the **drone** flies to the card on the whiteboard, "scans" it (a beam of light) and the route appears
over the card as a row of mini-robots (`dev → tester → reviewer`) for a few seconds. If roles are added later when
checking (`added`), they appear with a "+".

### F5 · A robot takes a task (`task` → `running`, `task_phase: preparando`, `step_started`)

**What happens:** a task's work starts: opensoma prepares its working copy and starts the role's step.
**Today ✅🔧:** the robot goes to its workstation and says "Me pongo con TASK-3" (I'll get on TASK-3); the card slides to
"En curso" (In progress).
**Proposal:**
1. 🆕 The robot walks to the whiteboard, **touches the card** (the card slides to "En curso" at that moment) and leaves
   with a **task cube** (the cube carries the column's color and the task number on top).
2. It goes to its workstation. While opensoma prepares (`preparando`), the workstation's screens show a loading bar.
3. If the task brings a branch to integrate (`branch_integrated`): the drone brings it a **violet cube = the branch**;
   if it came with conflicts, the screens show the files in red.
4. If it is the same role's **second task at once**: the copy (`dev·2`) appears with a flash at its charging base and a
   workstation is added (✅ the room grows on its own). 🔧 Done differently: the copy **arrives through the teleporter**
   (section 7).

❓ **Decide — the parallel copies, when they finish:**
- [YES] A. They fade out and their workstation stays off (the room does not shrink, so nothing jumps around). *My
  recommendation.*
- [ ] B. They stay as one more robot until the session ends (as today).

### F6 · Work at the workstation (`activity`)

**What happens:** the agent keeps telling what it does (reads, edits, runs a command, searches).
**Today ✅:** screens according to what it does (IDE, console, documents, tests); bubbles with each activity.
**Proposal 🔧:**
1. Fewer bubbles: one every ~8 s at most, and only the ones that say something (not "reading file" ten times). The
   rest, on the screens.
2. 🆕 Over the workstation, a **small holographic plate with the tool's logo** (and the model when touching it). That
   way you see at a glance what each one works with and F11's changes have somewhere to show.

### F7 · Pass the task to the next stage (dev → tester → reviewer)

**What happens:** when a role finishes its part well, the task continues with the next one in the chain (the engine
does not send its own event for this: it is seen as "A's step finished in TASK-3" and "B's step started in TASK-3").
**Today:** the one finishing says "¡Listo!" (Done!); the next one appears working. The hand-off is not seen.
**Proposal 🆕:** the one that finished **takes the task cube to the next one's workstation**, gives it ("Te paso TASK-3",
I'm passing you TASK-3) and goes back. The one receiving says "Recibido" (Received) and starts. (The same animation
`handoff` has today, see F8.)

### F8 · Send-backs (`handoff`)

**What happens:** someone sends the work back to another role to fix it. It can come from: a reviewer or tester
(`changes_requested` or another condition), the **verification** (`tests_fallan`), the **integration** (`conflicto`),
the **final verification** or whoever does the **delivery** (the PR's reviewer asks for changes). It brings the round
number (`attempt`) and the reason (`text`). There is a cap of rounds per task (3).
**Today ✅🔧:** whoever sends it back walks with the cube to the other's workstation and gives it.
**Proposal:**
1. 🆕 A send-back's cube is **orange** (not the normal color) and over the receiver's workstation **"Vuelta 2 de 3"**
   (Round 2 of 3) appears.
2. The bubble of whoever sends it back summarizes the reason (the first line of `text`): "Faltan validaciones del DNI"
   (ID validations are missing).
3. If the send-back comes from the **verification**: the drone takes the cube from the rack. From the **integration**:
   the cube comes out of the integration place (see the map's ❓) with a clash icon.
4. The card on the whiteboard shows a **↺2** in the corner.
5. If the cap is reached and it escalates or arbitrates: see F9 (arbitration) and F11 (escalate).

### F9 · Questions between roles (`question`, `answer`, `question_to_return`) and arbitrations

> **What is pending is seen ✅ (F8, F9):** an unanswered question between roles and an unfixed send-back stay in
> `world.links` (`addLink`): an arc thread of light between the two workstations, with sparks and its icon («?» cyan,
> «↺» orange; the verification's comes out of the rack), and an icon that pulses over the robot («?» over whoever
> waits, «↺ N» over whoever fixes). The question is resolved with its `answer`; the send-back, when whoever fixes
> finishes its step with that task well; both, if the task is closed or gets stuck, or when the session ends
> (`resolveLinks`). Once resolved, the thread turns green for `LINK_DONE_MS` and goes away. On arrival, the receiving
> workstation makes a wave on the floor and its screens blink (`world.ripples`, `RIPPLE_MS`). When catching up
> (`instant`) there are no waves and what is resolved is not drawn. An arbitration and the questions to the person do
> not make a thread.

> **Video call ✅ (F8, F9):** while the question or the send-back is still pending, the two agents see each other: at
> each one's workstation, the middle screen shows the other one "on camera" (`deskCall` in `draw.ts`, `videoCall` in
> `desk.ts`), with the cyan (question) or orange (send-back) frame and the voice bars on the listener's. Once resolved
> it stays green for a moment and the usual panel comes back. Only between team agents: what comes from the
> verification, from opensoma or from the person does not open a call.

> **Light tubes ✅ (F7, F8, F9):** task hand-offs, send-backs and questions between roles sometimes travel as a capsule
> through a ceiling tube, from workstation to workstation, instead of walking: always if the sender is busy and,
> otherwise, alternating (one walking, the next through the tube). On arrival, the receiver says so («Recibí…», I got…,
> «Dejame ver…», Let me see…).

**What happens:** an agent needs a definition from another role: the engine asks it and comes back with the answer.
When a reviewer and whoever does the work do not agree, opensoma asks the lead (`from: "opensoma"`) and the lead
decides.
**Today ✅:** whoever asks **stays at its workstation** until it is answered: the question travels through the ceiling
tube, the two see each other on the video call of their screens and, while it waits, it does not go to charge
(`waitingAnswer`). If it was away from its workstation, it goes back to wait there. The other says "Respondo…" (I'm
answering…). With **parallel copies** (a role with several tasks at once), the question, its thread, the video call
and the "?" belong to the robot that holds that task (`actorOf`; each pending item stores which robot each end is:
`fromKey` and `toKey`), not to the first one of its role; the copy that waits does not fade away, and when it is
answered (or the task is sent back) **that same robot goes on with it at its workstation** (`sameWorker` in
`actorFor`), instead of the first free one taking it. A **return** follows whoever really fixes it: when the step
for that task starts, its thread and its "↺" move to the workstation of the robot that took it; and when a session
with history is opened (where the copies have already faded away) it stays under the copies that worked on it, not
under the first robot of each role. Otherwise the thread reached one workstation while the robot fixing it sat at
another.
**Proposal:**
1. Normal question: whoever asks goes to the other's workstation with a "?" bubble and the first line of the question.
   The one answering turns towards it; its bubble shows the beginning of the answer. They go back to their things.
   (Almost as today.)
2. 🆕 **Arbitration:** the lead and the two who do not agree go to the **holographic table** (meeting). Over the table:
   "¿Se entrega así o falta algo?" (Is it delivered like this or is something missing?). When the lead decides
   (`answer`), its bubble says the decision and each one goes back to its workstation.

❓ **Decide — questions between roles:**
- [YES] A. Whoever asks stays at its workstation until it is answered (the question goes through the tube); an
  arbitration is decided by the lead at its workstation (changed when testing: it used to walk to the other's
  workstation; the table is only for You).
- [ ] B. Both parties go to the holographic table (every question is a mini meeting).

### F10 · Questions for you (`person_question`, `person_answer`)

**What happens:** an agent needs something from you. That part waits for your answer; the rest continues.
**Today ✅:** the robot raises its hand, bubble "Tengo una consulta para vos" (I have a question for you), and You
appear at your door thinking.
**Proposal:**
1. The robot **walks to your door with its hand raised**, leaves a **bubble with "?"** stuck to the door (one per
   question: if there are 3, 3 are seen) and goes back to its workstation to wait with its hand raised (✅ animation).
2. You appear at the door with the **«thinking»** animation while there are questions (✅).
3. When you answer (from the session, the phone or wherever): You walk to the robot, hand it the answer (white cube)
   with the «typing on the tablet» animation, the robot lowers its hand and says "¡Gracias!" (Thanks!).

### F11 · Tool and model changes

**What happens:** the engine changes a step's tool (or model) when: it ran out of plan (`tool_limit`), failed
(`tool_failed`), has no session signed in (`tool_no_session`), hung (`tool_idle`), took too long (`tool_slow`), opened
console windows (`console_storm`), a local model could not (`local_escalated`), it was rescued with another that was
working (`tool_rescue`), it was escalated to a more capable one (`escalated`) or you changed it for the session
(`role_changed`). If **all** of the role's are out of quota, it waits for renewal (`waiting_limit`).
**Today ✅🔧:** bubble "Cambio de turno: codex → claude-code" (Shift change) and a line in the Diary. With
`waiting_limit`, the robot falls asleep.
**Proposal 🆕** (with F6's tool plate):

| Reason | Animation |
|--------|-----------|
| No plan / no credits | The workstation's screens turn off with a "0%", the plate turns gray, **spins and the new tool appears**. Bubble: "Sin cupo en Codex: sigo con Claude Code" (No quota on Codex: continuing with Claude Code) |
| Failed | The screens blink red, the plate spins to the new one |
| No session signed in | A lock over the plate, it spins to the new one. In the Diary: how to sign in |
| Hung / very slow | The screens freeze (hourglass), the robot nods off, the plate spins |
| Console windows | The screens fill with little windows, a lightning bolt cuts them, the plate spins |
| Rescue | The **drone** comes down with the new tool and "plugs" it into the workstation |
| Escalate to a more capable one | The plate spins with a **golden glow** ("upgrade"): "Lo resuelve Claude Code" (Claude Code solves it) |
| You changed it (from the session screen or from **the agent's card**: "Cambiar herramienta", `CambiarHerramienta` in `AgentCard.tsx`) | The plate spins with your color (the door's gold) and the robot goes to the **lift**, leaves in the beam and **comes back as another one**: another robot model and another color (`lookShift`; with the tool it started with, it is the old one again). If it cannot walk now (working, asleep), it changes in place |
| Waiting for quota on all of them | The robot goes to its **charging base** and stays "asleep" with a clock counting down to the renewal time (`until`) |
| ✅ Added later: continues with a fallback one | Besides spinning the plate, the robot **goes to the teleporter, fades out in a beam of light and comes back with the new one** (section 7) |

❓ **Decide — each robot's tool:**
- [YES] A. Plate over the workstation, **only while the tool changes or has a problem** (changed when testing: fixed it
  cluttered the room); the rest of the time, on the agent's card.
- [ ] B. A color or "core" on the robot's chest according to the tool 🎨 (needs a variant per tool).
- [ ] C. Do not show it in the scene: only on the agent's card (as today).

### F12 · Verification (`verify_started`, `verify`, `regenerated_saved`)

**What happens:** opensoma runs the command that tests the integrated project (per task and at the end of everything).
**Today ✅:** the rack lights up, the drone stays over it; green if it passed, red if it failed; the quality screen
counts.
**Proposal:**
1. 🆕 The task's owner robot **takes the cube to the rack** and waits next to it while it runs (the drone scans).
2. Passed: the rack turns green, the cube gets a **✓ tick** (and so does the whiteboard's card); the robot leaves the
   cube there and, if it has nothing else to do, goes straight to its charging base (it does not sit down again).
   Failed: red, and a send-back from the verification starts (F8).
   ✅ If the Office is opened (or catches up all at once) while the tests run, whoever has the task is already waiting
   at the rack: the tests can take minutes and, with nobody there, it looked as if the session had halted.
3. **Final verification** (without a task): the drone does a big lap around the whole office and stays at the rack; all
   the robots look at the rack until it finishes.
4. ✅ Touching the rack opens the holographic **verification**: the one running and the history with what each one
   returned (`world.verifs`).

### F13 · Integration (`task_phase: integrando`, `merge_combined`, `integration_autoresolved`, `integration_unblocked`)

**What happens:** the task's work is joined with the rest's. Sometimes opensoma solves on its own clashes of files that
regenerate, or saves files that were unsaved; if the clash is real, it goes back to the owner (F8).
**Today:** it is not seen.
**Proposal 🆕** (according to what you choose in the map's ❓): the cube goes to the integration place, a "fitting" of
pieces is seen; if opensoma solved it on its own, a green spark and "Resuelto solo" (Solved on its own); if whoever did
the task joined both versions (`merge_combined`), "Se juntaron las dos versiones: no hace falta volver a revisar" (Both
versions were joined: no need to review again).

### F14 · Task finished, stuck or skipped (`task` → `done` / `blocked`)

**What happens:** the task finishes (everything passed), gets stuck (nobody could, the round cap was reached, or a role
answered "bloqueado") or you skip it from "Cómo seguir".
**Today ✅:** the card slides to its column.
**Proposal:**
1. 🆕 **Done:** the last one that had it **takes the cube to the whiteboard and "puts" it in the card**, which slides
   to "Hechas" with a green glow.
2. 🆕 **Stuck:** the card moves to "Trabadas" in red; the robot that had it stays at its workstation with the "!" (✅)
   and its bubble says the reason (the first line).
3. 🆕 **Skipped:** the card moves to "Hechas" in gray with the word "salteada" (skipped).

> **Cleaning robot ✅ (F14, F15):** each task that reaches «Hechas» (also the closing ones) leaves some bits of paper on
> the floor, in front of the workstation where it was done (or in front of the whiteboard if it is not known). A
> cleaning robot, which sleeps at its base to the right of the holographic table, comes out, sweeps them one by one
> (each bit of paper goes like a spark to the whiteboard's «Hechas» column), jumps happily and goes back to sleep. What
> happened before opening the Office leaves no bits of paper.

### F15 · Closing (`close_task`, `close_task_done`)

**What happens:** the closing roles (documentation, final integration…) work on everything that changed in the session.
**Today:** they work at their workstation like any step.
**Proposal 🆕:** a **"Cierre"** (Closing) sign appears on the whiteboard. The closing role goes around the workstations
that worked "collecting" the cubes (each cube flies towards it as it passes) and goes back to its workstation to work
with all of them. When it finishes (`close_task_done`), its closing card moves to "Hechas".

### F16 · Your approval (`gate`, `gate_resolved`)

**What happens:** the session waits for you to approve (after a certain role, or before the delivery). If you ask for
changes, the work goes back with your comments.
**Today ✅:** the robot that asked for it goes to your door and waits; You appear; on approving it says "¡Aprobado!"
(Approved!), on asking for changes "Pidió cambios" (Asked for changes).
**Proposal 🔧:**
1. The robot waits at your door **with the package of what was done** (big cube) and a sign "Espera tu aprobación"
   (Waits for your approval).
2. You appear with the tablet (still ✅).
3. **You approve:** You do **«approving»** (thumbs up ✓), the robot celebrates for a second and continues (to the
   delivery or to its workstation).
4. **You ask for changes:** You do **«asking for changes»** (pencil), give it an orange cube with your comments and the
   robot goes back to its workstation with it.

✔ **Decided:** yes, you approve and answer from the Office (touching your door, the waiting robot or from the «Cómo
seguir» bar): see **FR**.

### F17 · Delivery (`deliverable`, `pr_opened`, `delivery_skipped`, the delivery's send-backs and arbitration)

**What happens:** the delivery role publishes the result (opens the PR, sends the brief, publishes the campaign). It may
not apply (`delivery_skipped`: delivery through git in a project without git). The PR's reviewer can ask for changes
(F8), escalate (F11) or the lead decides whether it is delivered as is (F9).
**Today ✅🔧:** bubble "¡Entregado!" (Delivered!) and the line in the Diary.
**Proposal 🆕:**
1. The delivery role goes to the whiteboard, **gathers the "Hechas" cards into a package** (the cards shrink and fly to
   the package) and walks with it.
2. It takes it to the **window** (or to your door, see ❓) and the package goes out with a trail; "Entregado: <link>"
   appears as a hologram for a few seconds (the link is the PR's or what it delivered).
3. **Does not apply:** the robot shrugs, bubble "La entrega no aplica: <reason>" (The delivery does not apply).
4. If later the PR's reviewer sends it back: the package **comes back through the window** (orange) to the fixer's
   workstation.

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
«Resultado» (Result; in the panel and on the phone, section 7). If it halts, low lights. When stopping it or when it
halts, the step that was running is cut (opensoma does not send its `step_finished` and redoes it on resuming): its
robot is left free, with «Paso cortado» (Step cut) in its terminal (`cutSteps`); before, it stayed «working» at its
workstation forever. The same with a free robot that was left seated marked as «resting» (infinite `idleSince`: it was
going to its base, but another movement or catching up with a session opened halfway left it at the workstation):
`tick` still sends it to its base; before, it stayed still at the workstation, as if it were working.
**Proposal:**
1. **Finished well:** 🆕 the **report** appears as a big hologram over the table (the summarized `ENTREGA.md`: tasks
   done, verification, delivery) which can be touched to read it; You come in and **celebrate** with the team
   («celebrating»).
2. **Halted / stuck:** low lights (✅); 🆕 the robot of the role where it halted with its "!" and a **red light** at its
   workstation; touching it, the card shows the reason and "Cómo seguir" (the same as the session).
3. **You stopped it:** 🆕 low lights and everyone still at their workstations with the screens paused.
4. **You resumed it:** 🆕 the lights come up again (as when opening, F0) and each one continues where it was.

### F19 · High usage (`consumption_alert`)

**Today ✅:** the usage screen turns red, the robot says "Esto consume mucho" (This consumes a lot) / "Uy, salida enorme"
(Oops, huge output). The usage screen is a spaceship dashboard: a bar per tool that rises live and its energy reserve;
without quota (`tool_limit`, `waiting_limit`), the reserve empties and blinks, and a soft alarm goes off on the screen.

Also ✅, a **soft alarm** (red light that spins) over the role's workstation for a few seconds. Related (section 7): the
**code map** over the table shows the files they touch and warns in red if two robots change the same one.

### F20 · Your hint (`guidance`) and chats

**What happens:** you give a role a hint to unblock the session, or you chat with an agent.
**Today ✅:** full chat, and part of the game: the robot goes to its workstation while it answers and **says what it
is doing** (`chatDoing`), You type on the tablet; when done it says how its answer starts and, with the chat minimized,
the answer shows up in a bubble over the robot with «Ver completo»; above the text box there are quick requests. From
the second message on the chat resumes the tool's conversation (it answers faster). The hint is only a line in the
Diary.
**Proposal 🆕 (hint):** You walk to the role's workstation and leave it a **note** (small golden cube); the robot
"reads" it (bubble with the first line).

### F21 · Take control of a step (`step_handoff`, `step_returned`)

**What happens:** you take a running step and work in the terminal; then you give it back.
**Today ✅🔧:** bubble "Tomaste el control" (You took control) / "Sigo yo" (I'll continue).
**Proposal 🆕:** You walk to the workstation, the robot **moves aside** and You stay in front of the screens («typing on
the tablet» animation). When giving it back, You leave and the robot goes back to its place: "Sigo yo".

### F22 · Requests between offices (`office_request`, `office_waiting`, `office_answer`)

**What happens:** an agent needs something another office does and the person asks for it (Pisos → Pedidos entre
oficinas); if it is not ready yet, the request waits for the front that delivers it and the answer arrives by itself
(`board/requests.mjs`).
**Today ✅:** on asking, You goes to the robot's workstation, takes the request (note cube) and says "Se lo pido a …";
the workstation shows "Pedido a …". If it is put on hold, the workstation says "Espera a P-3 (PC-B)". When it
arrives, it says "Llegó de …" and the hand-over is F10's (`person_answer`, which comes right after). Everything is in
the Diary.
**In the building ✅:** the person of the office that answered leaves its room with the cube, crosses the hall, goes
up or down its lift shaft on a platform of light, enters the other office (its wing flashes green on receiving it)
and goes back to its own (`deliveryPose`). It is shown once per request and only if it was answered recently.
**Asking from the game ✅:** the "Pedidos entre oficinas" button (or "Pedirle algo a esta oficina", watching another PC's).

---

## 4. Pace and priorities

- **Live:** if many events arrive together, the old ones are applied without animation (✅, cap 25). The long walks
  (taking to the rack, to the window) are shortened if the same robot's next event already arrived.
- **Replay:** it respects the real pace, compressed (✅). At ×3, the hand-offs (F7) and sticking cards (F3) go fast.
- **Bubbles — priority from highest to lowest:** question for you › failure / stuck › send-back › tool change › task
  hand-off › activity.
- **Nobody walks through anything:** the paths avoid workstations and furniture (✅).

---

## 5. What would need to be generated with Qwen 🎨

Most of it is solved with what there is (cubes and plates are drawn with code, with whatever color is needed). For it to
look better, optional:

| Piece | For which flow | Needed |
|-------|----------------|-----------|
| Delivery package (holographic box) | F16, F17 | Optional (otherwise, a big cube) |
| Holographic folder / note | F2, F20 | Optional |
| "Asleep" robot at the base | F11 (waiting for quota) | Already exists (row 8 of each robot) |
| Cleaning robot (4 animations) and its charging base | Section 7 (when a task is closed) | ✅ Done («Parte 4 ter» of [the art requests](ART-REQUESTS.md)) |
| Teleporter and coffee machine | Section 7 | Optional: they already work drawn with shapes («Parte 4 quater» of [the art requests](ART-REQUESTS.md)) |
| Integration terminal | F13, only if you choose option B | Only with B |
| Color core on the chest | F11, only if you choose option B | Only with B |

---

## 6. How I would build it (for your information)

1. **First the engine** (`engine.ts`, without drawing): each flow as a sequence of the robots' steps (go to, carry,
   give, wait, look), with tests per flow (`test/flows.test.mjs`: "this event arrives → the robot does this").
2. **Then the drawing** (`draw.ts`): colored cubes, tool plate, holographic signs, the report.
3. **The demo** (`demo.ts`) goes through all the flows, so everything can be seen without a project.
4. It is copied to the phone (`scripts/copy-office.mjs`) and tested on both.
5. In parts, in this order (each part can be seen and adjusted before the next):
   - **Part 1 ✅ done:** F5, F7, F8, F14 (a task's cycle: take, pass, send back, finish) + whiteboard. F5's
     integration part was left for later (F13, part 5). «Vuelta N» shows the round number, without "de 3" (of 3): the
     real cap depends on the team (`max_attempts_per_task`) and the office does not invent it.
   - **Parts 2 to 5 ✅ done** (FA, FR, F0 to F21), in the panel and on the phone.

**What ended up different from what is written above (so you know when testing):**
- F6 / F11: the plate shows the tool's **name** with its color (not a logo: the logos are not in the game's art); the
  model is on the card.
- F9: in an arbitration the lead and the roles that worked on that task go to the table (the event does not say who
  «the two who do not agree» are).
- F12: with the final verification the robots do not turn towards the rack (only the drone does the lap).
- F16: if the approval's key does not say which role it is from (the final one), the delivering role waits at your
  door.
- F18: You celebrate with the team for a few seconds and leave (you decided You appear only when doing something).
- F14 (added when testing): when a card reaches «Hechas» or «Trabadas», You come in, read it for a moment in front of the
  whiteboard (a bubble with glowing «skeleton» lines) and leave; if several arrive in a row, You read them in the same
  visit.
- When leaving the Office and coming back, it continues as you left it (each robot where it was): the session's world
  is saved.
- Live, the session's state is applied **after** animating its events (before, it was applied first and, in a real
  session, the whiteboard was already up to date when the event arrived: there was nothing to animate).
- F7, F8, F9: not all the hand-offs go walking: some travel through the ceiling's **light tubes** (section 7).

---

## 7. What was added to the game after the design

Everything comes from what already happens in the session (rule 1): none of this invents data. What is drawn in the
scene comes with the engine and works the same on the phone; what is a window has its version for each one.

### Touching the scene's things (holographic windows)

| What you touch | What opens | On the phone |
|-----------|-------------|---------------|
| **A robot** | Its **card** (status, tool and model, its cards, its tasks, its history) and, from it, the **chat** with the agent | The same |
| **An agent's workstation** (its panels, its "PC": `Hit` `desk`) | Its **holographic terminal** (its console): what it does live (each action of its tool, what it writes, when each step starts and ends), on transparent glass next to the workstation, with a beam of light coming out of the workstation (`deskScreen`): it stays there even if the robot walks away, and opens on the side where there is room. Up to three at once. From it: its card; if it needs you, «Responder» (Answer), «Aprobar» (Approve) or «Cómo seguir» | Only one, fixed on the side opposite the workstation (the screen is small); from it, the card |
| **The whiteboard** | The tasks as a hologram; touching one, its detail (the same as the session's) | The same |
| **A wall screen** | The observability: usage, tasks or quality, with charts and tables | The same |
| **The table** (with the report) | The final report | The same |
| **Your door / You** | «Cómo seguir» when they wait for you (approve, answer) | The same |
| **The rack** | The holographic verification: the one running (task, robot, command, how long ago), how many passed and failed, and the history with what each one returned | The same |

Also: the holographic **console** (top left, minimizable) with the activity, the questions between agents and the
send-backs; the **loading screen** like a game's while the session is read; and in the panel, the Office's **small
floating window** that appears on its own when a session is working.

### Ambient lights (F0, F16, F18 and always) ✅

The whole office is tinted according to how the session is going (`ambientOf`): **green** if it finished well, **red
pulsing** if it halted or got stuck, **gray** if you stopped it, **yellow pulsing** if it waits for you (approval or
questions), **violet** if someone ran out of quota, **cyan** while they work and **calm blue** if nothing is happening.
The glow comes from the edges and the ceiling (the middle stays clean to see the robots) and goes from one color to
another gradually.

### End-of-level screen (F18) ✅

When the session you are watching finishes well (live, when replaying it or in the demo), like passing a level:
**stars** (3 if everything went right the first time; 2 if everything was done, with some fixes; 1 if there were stuck
or skipped tasks or it cost a lot), the team jumping, and the numbers that rise from zero: tasks done (and skipped or
stuck), the time from the first to the last step, the usage (tokens and calls to the AI), the fixes, the verifications
and **who worked the most**. Buttons: read the final report, new session, go to the session or keep watching. If you
open a session that had already finished it does not appear on its own: the **Resultado** (Result) button stays at the
top. The same on the phone.

### Code map over the table (F6, F19) ✅

The holographic table projects upwards, with a cone of light, a big hologram like a tiny city: one building for each
of **the files the agents touched** in the session (the ones their actions name, `activity`). The ones of the same
folder stay together on a floor of the same tone (one district per folder) and each building has its own height,
always the same. The ones being touched at that moment **light up** and grow, with a beam of light and the file's
name: cyan if they are read, the robot's color if they are changed. The table stands apart from the sofa, with room
around it, so the map can be read (it used to measure a couple of pixels per file and got lost among the furniture). If **two robots change the same file** with little time between one and the other,
the block turns **red** pulsing with the file's name: you see the conflict coming before the integration. With the
session finished it no longer marks conflicts. It works for any team: a brief, a campaign piece or a code file are
blocks just the same.

### Usage panel as a spaceship dashboard (F11, F19) ✅

The wall's usage screen shows the total tokens at the top, a **bar per tool** that rises live and each one's plan
**energy reserve** (four cells). When a tool runs **out of quota** (`tool_limit`, `waiting_limit`), its reserve empties
and blinks red and a **soft alarm** goes off (the frame blinks and a beacon spins) for a few seconds; the reserve fills
up again when that tool works again. The usage-over-time chart stayed in the detail (touching the screen).

### Light tubes between workstations (F7, F8, F9) ✅

Task hand-offs, send-backs and questions between roles **sometimes travel as a bright capsule** through a ceiling
tube, from workstation to workstation, instead of walking: always if the sender is busy with something else and,
otherwise, alternating (the first walking, the next through the tube, so a replayed session looks the same). The
capsule is the cube's color (task, send-back) or cyan with «?» if it is a question; the tube glows only while it
travels. On arrival, the receiver says so («Recibí…», I got…, «Recibí la devolución de…», I got the send-back from…,
«Dejame ver…», Let me see…).

### Cleaning robot (F14, F15) ✅ 🎨

The bits of paper look like **data fragments** (small glowing plates): they fall spinning one by one, leave a ring
when they touch the floor and, when swept, spiral toward the cleaning robot before leaving as a spark.

Each task that reaches «Hechas» (also the closing ones) **leaves some bits of paper on the floor**, in front of the
workstation where it was done (or in front of the whiteboard if it is not known who did it). A **cleaning robot** —a
round white and amber vacuum cleaner, smaller than the team's, which sleeps with its «z» at its base to the right of
the holographic table— comes out, goes to the bits of paper and **sweeps them one by one**: each bit of paper goes like a
**spark** that flies in an arc to the whiteboard's «Hechas» column. When it finishes it jumps happily and goes back to
sleep; if another task is closed while it goes back, it comes out again. What happened before opening the Office leaves
no bits of paper (the floor starts clean). Art: «Parte 4 ter» of [the art requests](ART-REQUESTS.md); without art, it is drawn with
shapes.

### Teleporter (F5, F11) ✅

Today it is a **tube elevator**, against the back wall next to the racks: a platform with its ring of light, a column
with a guide, two posts and a cap with a beacon (made in Blender), and in front a glass tube with rising rings of
light. Whoever travels **goes up the tube and into the cap** (or comes down from it on arrival); meanwhile the rings
speed up, the platform beam lights up and the beacon flashes. The room is two tiles wider and what hangs on the back
wall starts after it (`LIFT_WALL`). Without that art the old teleporter remains: a round platform with rings of
light and two pillars. Two things go
through it, always with a beam of light and rising sparks:

- **The parallel copies** (`dev·2`, F5): they do not appear at their workstation. They arrive through the teleporter:
  they materialize inside the beam and only then walk to what they have to do (to the whiteboard to fetch their task,
  or to their workstation).
- **A fallback tool** (F11: no quota, failure, no session, hung, slow, consoles, a local model that could not, escalate
  to a more capable one, or a step that starts «with fallback»): besides spinning the plate, the robot goes to the
  teleporter, fades out in the beam and appears again with the new tool («Volví con Claude Code», I'm back with Claude
  Code) and returns to its place. If there is no tool to continue with, or the robot is busy walking or waiting for
  quota, only the plate spins. The rescue (`tool_rescue`) is still the drone bringing the tool. It is the same robot: a
  robot is a role (rule 3), the tool is what it has inside.

What already happened before opening the Office is not animated: the copies are already at their workstation.

### You have a coffee on the sofa 🆕 🎨

While the session works and there's nothing for you (approvals, questions, chats), **every now and then** You come in
through your door, stop by the coffee machine (grab a steaming mug) and **sit on the sofa** to watch the team work for a
while (between 30 and 45 seconds). The first time, not before 40 seconds into the session; after that, every two or three
minutes at most.

- **If an agent delivers a task while You're seated** (F14), You get up and go to the whiteboard **from the sofa** (not
  through the door again), read it with the coffee in hand and, if there's coffee time left, sit down again.
- **If you're needed** (F10, F16, F20), You stay: You wait seated until the coffee is over and then at your place by the
  door. While you're being waited on, You don't come in for coffee: You come in to wait.
- When the coffee is over You get up and leave through your door, mug included.

Art: rows 10 to 13 of You (seated, walking forward and backward, and standing, all with the mug: «You with your
coffee» in [the art requests](ART-REQUESTS.md)), and so that You sit properly, the sofa with You in a single drawing
(`sofa-vos-1.png`, `-2`…: while You are seated it is drawn instead of the empty sofa). The mug is in the drawing, never separate; without those rows You do
the same without a mug and, instead of sitting, stand in front of the sofa.

### Coffee machine (F10, F11) ✅

A holographic coffee machine in the rest corner, to the right of the sofa, with its steam. If a robot **waits a long
time** —without quota waiting for its plan to renew (F11), or with an unanswered question for you (F10)— after 15
seconds it says «Mientras espero tu respuesta, un café» (While I wait for your answer, a coffee; or «Mientras se renueva,
un café», While it renews, a coffee), goes to the machine, waits for it to come out and goes back to wait at its place
(its workstation or its charging base) with the steaming cup in hand for a while. It goes at most once per minute. With
the session stopped or halted, it does not: everyone stays still. In the demo the documenter does it, which runs out of
quota before its turn.

---

## Appendix · Each session event and its flow

| Event | Flow | Today |
|--------|-------|-----|
| *(not events: the session's state on entering, `POST /api/runs` to start)* | FA | ✅ it puts itself in the state on its own; «Nueva sesión» if there is none |
| *(session actions: `resume`, `stop`, `approve`, `reject`, `guide`, `skip`, `role`, `retry_start` and `POST /api/questions`)* | FR | ✅ «Cómo seguir», in the panel and on the phone (`retry_start`, only in the panel) |
| `run_started`, `pr_review_loaded` | F1 | ✅ You come in and leave the order (and its cubes) on the table |
| `step_started` (planning role) / `step_finished` | F2, F6 | ✅ it works at its workstation, passes its plan; the terminal shows each step; a parallel copy arrives through the teleporter |
| `task` (pending / running / done / blocked) | F3, F5, F14 | ✅ the whiteboard, take and carry the cube; when closed, bits of paper and the cleaning robot |
| `dispatch_started`, `dispatch` | F4 | ✅ the drone scans the card and shows the route |
| `task_phase` (preparando / integrando), `branch_integrated` | F5, F13 | ✅ loading bar at the workstation, the cube to the rack, the drone brings the branch |
| `activity` | F6 | ✅ the workstation's screens, the terminal, the code map |
| *(A's step ends + B's step starts on the same task)* | F7 | ✅ carries the cube walking or through the light tube |
| `handoff` | F8 | ✅ orange cube (walking or through the tube), «Vuelta N», ↺ on the card |
| `question`, `answer`, `question_to_return` | F9 | ✅ whoever asks waits at its workstation; the «?» capsule goes through the tube |
| `person_question`, `person_answer` | F10 | ✅ hand raised, bubble at your door, You take the answer; if it waits a long time, it goes for a coffee |
| `tool_limit`, `tool_failed`, `tool_no_session`, `tool_idle`, `tool_slow`, `console_storm`, `local_escalated`, `tool_rescue`, `escalated`, `role_changed`, `waiting_limit` | F11 | ✅ the plate spins and, with a fallback one, the robot goes through the teleporter; without quota, the usage panel's reserve empties, violet light and, if it waits a long time, it goes for a coffee |
| `verify_started`, `verify`, `regenerated_saved` | F12 | ✅ rack and drone, the big lap at the end |
| `merge_combined`, `integration_autoresolved`, `integration_unblocked` | F13 | ✅ bubble at the rack |
| `close_task`, `close_task_done` | F15 | ✅ «Cierre» sign; when finished, bits of paper and the cleaning robot |
| `gate`, `gate_resolved` | F16 | ✅ waits at your door, yellow light |
| `deliverable`, `pr_opened`, `delivery_skipped` | F17 | ✅ the package goes out through the window |
| `report`, `run_status` | F18 | ✅ report on the table, celebration, ambient light, end-of-level screen |
| `consumption_alert` | F19 | ✅ screen in red and alarm over the workstation |
| `guidance` | F20 | ✅ You leave the note at the workstation |
| `step_handoff`, `step_returned` | F21 | ✅ the robot moves aside and You take its place |
