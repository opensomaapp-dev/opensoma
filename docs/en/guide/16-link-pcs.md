# 16. Link your PCs (the «floors»)

If you have opensoma on several PCs (for example, an office with several floors), each PC can **watch** the others'
sessions: on opensoma's **Inicio** (Home) they appear in **Otros pisos** (Other floors), and in the **Oficina** (Office)
you can switch to another PC's office with the **Piso** (Floor) selector. From another PC **you only watch**:
approving, answering or chatting is done on that PC or from the phone (from **Pisos**, Floors, you can approve, request
changes, stop and resume).

The PCs are joined by your **opensoma account**: you sign in with **the same email** on each one. Everything goes
through the opensoma bridge published on Cloudflare: **nothing local has to be started**.

Time: **20 minutes** the first time (part 1 is done only once); **2 minutes** per PC afterwards.

> The app's interface is in Spanish: menus and buttons are quoted as they appear on screen, with their meaning in
> English in parentheses.

---

## What you need

| What | What for |
|---|---|
| **The new version of opensoma on each PC** (the installer built from `D:\Workspaces\opensoma`, or `npm run desktop` from that folder) | Earlier versions do not have the floors |
| **opensoma open on the PCs you want to watch** | A PC with opensoma closed appears as «Sin conexión» (No connection) |
| A **Resend** account (free) | It sends the sign-in code by email (part 1) |
| Access to the bridge's **Cloudflare** account | To publish the bridge (part 1) |
| An email you can read | Your opensoma account's |

> **While there is no own domain**, Resend only sends emails **to the address you created the Resend account with**.
> For demos: create the Resend account with the email you are going to use on all the PCs.

---

## Part 1 — Prepare the bridge (only once)

The published bridge has to be on the version with floors and have the Resend key. If you already did it, skip to
part 2.

### 1.1 Create the Resend key

1. Go to **https://resend.com/signup** and create the account with **the email you are going to use in the demos**.
   Confirm the email.
2. In Resend: **API Keys → Create API Key**:
   - **Name:** `opensoma-puente`;
   - **Permission:** **Sending access**;
   - **Domain:** *All domains*.
3. Copy the key (it starts with `re_`). **It is shown only once**. Do not paste it in any file or in the chat.

### 1.2 Sign in to Cloudflare from the PC

In **PowerShell**:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npm install
```

```powershell
npx wrangler whoami
```

It has to show the bridge's Cloudflare account (the product's). If it says you are not signed in, or shows another
account:

```powershell
npx wrangler login
```

The browser opens: sign in with the bridge's account and click **Allow**. Repeat `npx wrangler whoami` to check.

### 1.3 Load the Resend key in the bridge

```powershell
npx wrangler secret put RESEND_API_KEY
```

The terminal asks for the value: **paste the key from 1.1** (right click to paste) and Enter. It stays encrypted in
Cloudflare.

**Check:**

```powershell
npx wrangler secret list
```

`RESEND_API_KEY` has to appear (only the name: the value is never shown).

### 1.4 Publish the bridge in the new version

```powershell
npm run deploy
```

When it finishes it shows the address: `https://opensoma-puente.opensoma-app.workers.dev`. It does not change, and the
phones that were already linked stay linked.

> **It has to be published again with this opensoma version.** The bridge holds the organizations (several people,
> each with their own account), the notices between PCs that the board changed, and the passing of encrypted
> requests. With the old bridge, what was there before keeps working, but those do not.

**Check:** open in the browser

```
https://opensoma-puente.opensoma-app.workers.dev/salud
```

It has to show `{"ok":true,"servicio":"opensoma-puente"}`.

---

## Part 2 — Sign in with your account on each PC

Repeat it on **each** PC, with **the same email**.

1. Open **opensoma** (the new version). **Without** the `OPENSOMA_PUENTE` variable: that way it uses the
   published bridge.
2. Open any project.
3. **Configuración → Mobile** (Settings → Mobile).
4. In **Tu cuenta de opensoma: tus PCs y el celular** (Your opensoma account: your PCs and the phone), wait until it
   says **Conectado** (Connected, in green).
5. Type your email → **Enviarme el código** (Send me the code).
6. An email «Tu código de opensoma» (Your opensoma code) arrives with 6 digits (the first time, check spam). Type it →
   **Entrar** (Sign in).

**Check:** it says *«Entraste como you@email.com»* (You signed in as …).

> The code expires after **10 minutes**, works **once** and you can ask for **5 per hour** per email. If you ask for
> another one, always use the last.

---

## Part 3 — See the other PCs

With opensoma open on at least two PCs that already signed in with your account:

| Where | What you have to see |
|---|---|
| opensoma's **Inicio** → **Otros pisos** | The other PCs with their name and status (**En línea** (Online), **N trabajando** (N working) or **Sin conexión**), and below, the sessions that are working with their progress |
| A project → **Pisos** (Floors, in the menu) | **Este proyecto en todas tus PCs** (This project on all your PCs): how many have it, each one's sessions in progress, what awaits approval, the tasks and the 30-day consumption, added up and per PC |
| **Oficina** → **Piso** selector (top left) | «Piso: esta PC» (Floor: this PC) and one option per other PC. When you choose one, **Solo mirar** (Watch only) appears; if that PC has several projects, a second selector to choose which |
| **Configuración → Mobile → Celulares y PCs vinculados** (Linked phones and PCs; on the watched PC) | The PC that watches it, as **otra PC · de tu cuenta** (another PC · of your account; or whose it is, if it belongs to another person of the organization), and whether the link is **encrypted**. It can be unlinked right there |

Click a session in **Otros pisos**: it opens in that PC's Office (you need at least one project on this PC to open the
Office).

### The opensoma repository (optional)

The backlog, the sprints, the decisions and the memory that the PCs share can live in a **separate, private git
repository** instead of travelling with the work. It helps when you want nothing of opensoma in the project's
repository, or when the project's work is not in git (a folder of documents, for example).

1. On the opensoma **home screen** click **opensoma repository…**.
2. Paste the address of an empty, **private** git repository (GitHub, GitLab, Bitbucket, your own server) and, if
   you like, give it a name. If the PC already signs in to that server with git, nothing else is needed. Otherwise,
   under **Cuenta para entrar** (Account to sign in) enter your user and an **access token** created on the server,
   with permission to read and write in that repository: opensoma stores it encrypted on that PC and uses it only for
   that repository. If the repository is on **GitHub** or **GitLab**, instead of the token you can click **Sign in
   with…**: the browser opens, you type the code opensoma shows and accept with your account. The session renews
   itself. The first time on a company's own server, opensoma asks for the identifier the administrator registered
   it with there (it is not a secret, and it is a single one for every repository on that server; opensoma works
   out whether it is GitHub or GitLab). Saving it opens the browser to sign in. If the server is a GitLab, whoever
   registered the application must have ticked **Device authorization grant** on it: if it is missing, opensoma
   says so. Entering the identifier is done on **one PC only**: on the others, paste in
   place of the address the **invitation** you are given (on the PC that already connected it, the **Invite another
   PC** button). It fills everything in and carries no secret: each PC signs in with its own account.
3. Click **Test and connect** (if you signed in with the browser, it does it on its own as soon as you are in). opensoma checks that it can reach it, that it is private, that it can write and that
   two PCs cannot overwrite each other, and deletes what it used for the test. If it is public, it is not connected.
4. Open the project, go to **Settings** and, under **opensoma repository**, click **Connect this project**.
   opensoma already suggests everything: the repository (with only one it does not ask), the name (that of the work
   repository) and, on the other PCs, **that same project** the first one listed. Change something only if it is not
   what you want. **This step is not needed:** with the repository connected on the PC, every project uses it on its
   own (it connects the first time it shares something, and if it already shared its backlog through the code
   repository, it takes it along). This screen remains for changing or disconnecting it. And if the PC has no
   opensoma repository connected, the project shares through its work repository, as always.

Do it on **every** PC of the project. One that has not connected it yet sees the backlog as it was, with a notice
that it is now in the opensoma repository (also in its Settings); what you do there meanwhile stays saved on that PC
and is uploaded on its own when you connect it. If the project
already shared its backlog, connecting it moves the backlog to the new repository on its own.

If someone makes that repository public, opensoma stops uploading there and says so in Settings; what you do stays on
the PC and is uploaded on its own once it is private again.

### The same project on several PCs (Pisos)

If you cloned **the same repository** on more than one PC, opensoma recognises it as a single project (by its remote
repository's address; the folder may have a different name on each). Open the project and go to **Pisos** (Floors):

- At the top, the sum of every PC: how many have the project, sessions in progress, tasks and consumption.
- One block per PC, with its sessions, what is waiting for a person and what it consumed. Click a session of another
  PC to watch it in the Office.
- Below, the PCs of the account that do not have this project.

If the project has no remote repository (on GitHub, for example) and is not connected to an opensoma repository, only
this PC shows up: opensoma has no way to recognise it on another. And if a PC says it has an earlier opensoma version, update it.

**The building.** At the top of **Pisos** the project is shown as a building: each PC is a floor (this one is 1). Each
floor has its team's agents: the ones working float in front of their screen, the rest are resting. If a floor pulses
in amber, it is waiting for a person; if it is dark, that PC is not connected. On the side you see its session, how far
it got and which project task it has taken. Click a floor to enter its session. The ground floor is the project board.

**Split the work between the PCs.** In **Pisos**, the **El backlog del proyecto** (The project backlog) section is a
board every PC with this repository sees: three columns (Por hacer, En curso, Terminadas: to do, in progress, done)
with one card per task, showing just enough; **click a card to open the whole task** (the detail, what it delivers,
what it must respect), with the same actions. Create the big tasks there (one per part of the project). Before starting
one, press **Tomar** (Take): it stays under that PC and the others see it "in progress", so nobody does the same. When
done, **Terminar** (Finish). If two PCs take it at the same time, the first wins and the other gets the notice.
When a PC changes something, the others see it right away (it tells them through the bridge); otherwise, within 30
seconds.

**Offline.** You see the last copy and **you can keep going**: what you change is saved on that PC, the task shows
"Sin subir" (Not uploaded), and it uploads by itself when the connection is back. If meanwhile another PC did the
opposite (took the same task), your change does not go in and the board tells you. The only thing that needs a
connection is **launching a session** from a task.

**The backlog and the sprints.** The project board is its **backlog**: everything there is to do, in **items**. When
creating an item (or with the pencil, to edit it) you can say **which ones it depends on**, **which PC it belongs to**
and **what it delivers**. The **sprints** come out of the dependencies, by themselves: the **current sprint** is
everything that can be done today, and any office takes it; what depends on another item that has not finished
belongs to the next sprint. Each item shows its sprint. One that waits for another shows "Espera a P-1" (Waiting for
P-1) and cannot be taken; **as soon as that other one is delivered, it can be taken**, in the same sprint (it shows
"Parte de lo que entregó P-1", Starts from what P-1 delivered). There is no need to close the sprint to keep going.
One assigned to another PC shows "Le toca a …" and only that PC takes it.

**Have a team build the backlog.** For a big request, launch a session with the **scrum** team and your request.
The scrum team ships with opensoma: it is already under **Equipos** (Teams) in every project, there is nothing to
install, it keeps itself up to date and it reads the sources you have connected under Integrations (Notion, Jira,
Drive…). It sorts itself out: what does not add up is handed back among them, and you get the closed proposal (or
a question only you can answer). It does not do the work: the **Product Owner** understands the project and builds the
backlog (the items in order of value and each sprint's goal), the **analyst** leaves each item ready to start and the
**Scrum Master** checks it can be done. When it finishes, **Pisos → El backlog del proyecto** shows "El equipo propone
N ítems" (The team proposes N items), grouped by sprint: look at them and press **Sumar al backlog** (Add to the
backlog; they all enter together and the other PCs see them) or **Descartar** (Discard). Then assign each to a PC if
you want, and each PC launches its session from its own.

**The request is planned on one PC only.** If another PC plans the same thing, it leaves its own proposal with the
same stories worded differently, and adding it duplicates the backlog. That is why, when the backlog already has
unfinished items, opensoma warns before adding, marks the proposed ones that seem repeated (**ya está: P-1**, already
there) and offers **Descartar** (Discard) first; if they are new work after all, **Sumar igual** (Add anyway).

**Which team does each item.** Each item says which **craft** it needs ("Oficio: interfaz web", "Oficio:
pruebas"): the kind of work. The Scrum team writes it by itself; on an item you create, you set it in **Qué oficio
pide** (What craft it needs; optional). Open the item and you will see **which team can do it**: the ones on this
PC that are of that craft and the other PCs that have such a team. When you press **Lanzar sesión**, that team is
already selected (you can change it). If no team seems to be of that craft, it tells you and you choose, or you add
one in **Equipos**. Backlogs built before this version carry no craft: set it with the pencil, or choose the team by
hand.

**Launch a session from an item.** On the item, press **Lanzar sesión** (Launch session): Sesiones opens with the item
already chosen. If you don't write an order, the order is the item. The session starts on its own from what is
already done: from the last sprint's branch if you have not merged its pull request yet (if you did, from the main
branch), plus what the items it depends on delivered, even from another PC. There is no need to switch branches or
pull anything first. On launch, this PC takes the task.

**Deliver the item.** When the session finishes, opensoma **delivers** the item by itself: it pushes its branch to the
repository and marks it done. The other PCs see it under "Terminadas" (Finished), and what depended on it can be taken.
**It does not open a pull request per item**: a single pull request, with the whole sprint, comes out when the sprint
is closed. If there is no connection at that moment, the session shows **Entregar P-N** (Deliver P-N): press it when
the connection is back. This is done on the PC, not from the phone.

**Close the sprint.** **Pisos** has the **Sprint N** section, with its goal (change it with the pencil) and what
happens to each item if you close it now. You close it **whenever you want, from any PC**: press **Cerrar el sprint**
(Close the sprint). opensoma:

1. **joins** everything delivered into a new branch, without touching the project folder, and leaves it as a finished
   session (if a PC did not deliver its item, it is left for the next close);
2. pushes that branch as `sprint/N` and opens **a single pull request** with the whole sprint (it tells you which; it
   stays under **Sprints cerrados**). You merge it on GitHub, whenever you want. If you did not merge the previous
   sprint's one, this one already includes it: merging the last one is enough. To open it, it uses the GitHub tool
   (`gh`) with your session; if you don't have it, the branch is pushed anyway and you open it from GitHub;
3. moves to the next sprint what was **not finished**;
4. builds the **retro**.

**Which branch does the next sprint start from?** From the main branch if you already merged the sprint's pull
request; if not yet, from the sprint's branch (`sprint/N`). opensoma chooses it by itself.

If two items clash when joined, **the sprint is not closed** and nothing is left half-done: the backlog gets an item
for the PC that did that, with the conflicting files; once it is resolved (with a session launched from that item,
starting from its own session), close the sprint again. The notes on where each spec came from (`specs/fuentes/`) do
not count as a clash: they are joined automatically. Closing the sprint is done on the PC, not from the phone.

**The retro.** Each closed sprint has its own, and it comes out **by itself**: open it under **Sprints cerrados**
(Closed sprints). At the top, the facts (how much was worked, how many returns there were, how much was repeated, what
ran out of quota, how long a person was waited for). Below, **what to change before the next sprint**: one action for
each thing that went over the line, for example "the analista role with Codex repeated 4 of 8 steps: try another tool
for that role, or give it a skill". Each has **Aceptar** (Accept) and **Descartar** (Discard). Nothing is applied by
itself: accepting an action notes it in the project memory (the agents of every office see it); changing a role's
tool or giving it a skill is done by you, in **Equipo**.

If you want a team to look at the numbers and tell you the cause: in the closed sprint, **Dejarle los hechos al
equipo** (Hand the facts to the team), and launch a session with the **scrum** team and the request "Retro del
sprint N". When it finishes, **Pisos** shows "El equipo Scrum propone N cambios" (The Scrum team proposes N changes):
**Sumar a la retro** (Add to the retro) and decide each one.

**Agreements between items.** If "what it delivers" names a project file (for example `specs/turnos/api.md`), that
file is the item's agreement with those that depend on it. They show "Tiene que respetar: …" (Must honor) and their
session is told not to change it. When closing the sprint, opensoma reports whether an agreement is missing, empty,
or whether the item using it worked without it, changed it or had another version.

**Closing without losing what was verified.** If a session fixed something while verifying what was integrated in
the previous sprint, in **Partir de** (Start from) pick that session (or the previous integration) instead of the main
branch: the new work is added on top.

**Directing another PC's session.** In **Pisos**, each session of another PC has its buttons: **Aprobar** (Approve)
and **Pedir cambios** (Request changes) if it awaits approval, **Detener** (Stop) if it is working, **Retomar**
(Resume) if it stopped. The session records who did it and from which PC. Nothing else can be done remotely: not
chatting, changing the team or deleting.

**Working with more people (the organization).** If each person has their own opensoma account, in **Pisos →
Trabajar con más personas** (Work with more people) create the organization and add the others by email, each with a
permission:

| Permission | What they can do on the others' PCs |
|---|---|
| **Mirar** (View) | See their sessions |
| **Lanzar y detener** (Launch and stop) | Also resume, stop and unblock sessions, and launch orders on them |
| **Aprobar** (Approve) | Also approve, request changes and answer the team's questions |
| **Administrar** (Manage) | Also add and remove people, and change permissions |

When that person signs in with their email on their PC, they see the organization's PCs as floors. The PCs of your
own account can always do everything. If you remove someone, they stop seeing and directing (it takes up to a
minute).

**Whether the project will make it and where it is stuck.** In **Pisos → Marcha del proyecto** (Project progress)
you see how many items are done, at what pace they are being finished and, at that pace, when the last one
finishes. With the pencil you set the project's **target date**: every PC sees it and the section says whether it
will make it or how many days later it ends. Next to it, **Para mirar** (Worth a look) gathers the items to
review: out of quota, waiting for a person (an approval or a question on another PC), with the cap reached, more
than a day in progress, or ready for two days without anyone taking them. **Ver** (View) opens the health of each
item (how long it worked, how long it was paused, how many rounds the reviewer asked for) and the **timeline** of
what has been happening on all the PCs. Everything comes from the board: it shows even if the other PCs are off,
and on the phone too (**Pisos**).

**If two offices are about to step on each other.** The same section shows the **clashes between items**: items
that have not been merged yet and changed the same file, or where one changed something the other uses. You see it
before integrating, so those offices can agree. Each session reports what it touched when it finishes, stops or is
left waiting; a session that is working without stopping does not show yet. When the items are integrated without
clashing, the warning goes away.

**When one office needs something from another.** In **Pisos → Pedidos entre oficinas** (Requests between
offices) you write what you need (a fact, a file, a decision: anything), which office and, if a session on this PC is
held by an agent's question, you pick that question. The other office sees it in the same place and can **answer**
it (with the project files where it is, when it applies) or press **Todavía no está** (Not ready yet) and choose
which item will deliver it: the request waits and **is answered by itself when that item finishes**. When the
answer arrives, the agent's question is answered by itself and the session carries on; it is written to the project
memory, to the task and to the timeline. In the Office you see it: You takes the request, the workstation says who it
is waiting for and where the answer came from.

You can also ask **from the game**: in the Office, the **Pedidos entre oficinas** button; and if you entered another
PC's office, **Pedirle algo a esta oficina**.

**Video call with another office.** In the Office, the **Videollamada** button (**Meet** in English) opens the small
start screen: your camera and the list of the other offices. You pick who to call and press **Llamar** (Call); there
is no need to type anything. It stays on "Llamando…" (Calling) until they answer on the other side. On the other PC
the **incoming call** notice shows up above the game, with the caller's camera and name, and two buttons:

- **Atender** (Answer): their You goes to sit in the meeting room and both get the chat's little window (bottom left):
  on top the other's camera (with «EN VIVO» and yours small in a corner) and below what you write to each other. Only
  then can you write.
- **Cortar** (Hang up, the red one): they do not answer. The caller is told they could not take it and to try later.

**What you write in the call is answered by the other office's You**, even if a person answered over there: the You is
an agent with what is going on in that office (the board, its sessions, the project files), so if you ask how
something is going or where a file is, it answers. The person over there can still write to you: both answer in the
same chat. If that office has **contesta sola** (answers by itself) turned off (in Pisos → Pedidos entre oficinas),
only the person answers.

If nobody answers for a while, the call hangs up by itself and says they did not answer. Once answered, the call
**does not hang up by itself**: it lasts until either of the two presses **Cortar** in the chat's little window;
meanwhile, You do not leave the room. The little window shows up at the **bottom left**, next to the menu (in the Office
it sits over the kitchen, so it does not cover the meeting room where the call is seen). You arrange it as you like:
it **stretches** by dragging its top-right corner (the size is remembered), it is **maximized** to all the space next to
the menu with the arrows button (and the same button brings back the previous size) and it is **minimized** with the
dash: a pill stays in the same corner. When a
message arrives, the window's border **lights up** in green; if it is minimized, the pill pulses and counts the
messages you have not seen. **Voice messages** are played with their play button (the bar shows where it is and you
click it to jump); while recording one, a green bar shows what the microphone picks up: if it does not move, it is
not hearing you, and a silent message is not sent. With the **paperclip** you send the other office a **file** (an API
contract, a document: md, txt, json, yaml, yml, xml, csv, pdf, png, jpg, jpeg, proto, graphql, sql, wsdl, xsd, docx, xlsx, log; up to
4 MB). The one you get shows its name and the **Guardar** (Save) button: you choose where to save it (it is never
saved by itself). Files are always sent by a person: the You, when it answers alone, does not send files. In the chat, what you write goes on the right, in blue; what the other office
writes, on the left, with its initial and its colour. When the other side **is typing** a bubble with lines filling up
appears, and when they **record a voice message**, a microphone with its wave (it also says so at the top, under the
name).

The call arrives **right away** (it goes straight from one PC to the other, encrypted, without going through the
repository) and rings on whatever screen you are on, not only in the Office. In the chat, besides writing, you can send
a **voice message**: press the microphone, talk (up to a minute and a half) and press **Enviar** (Send), or the bin to
discard it. Both PCs need the project open in opensoma and the account signed in.

A request made from **Pedidos entre oficinas** that a session's question is waiting for works as always: whoever
receives it writes the answer, and that closes it.

With **Esta oficina contesta sola lo que
ya tiene** (This office answers by itself what it already has) turned on (the default), each PC's default AI looks at
what its team already did and answers, or puts on hold, the requests it receives without waiting for a person; if they
ask you **how it is going** or whether you make the date, it answers with the board (your items and the project's
pace), even if that PC has no AI configured; what it does not know is left for you, and the answer says nobody reviewed it. From the **phone** you do the same without
going back to the PC: you get a notification when an agent asks, when another office asks you for something and when
what you asked for arrives; on the agent's question you press **Pedírselo a otra oficina**; and in Pisos you see the
requests and can ask, answer, put on hold, withdraw and turn "answers by itself" on or off. For the notifications to
arrive, opensoma has to be open with that project on the PC.

**An office that finished helps the others.** If a PC finished its items and what comes next waits for the sprint to
close, it does not sit idle: in **Pisos → Ayuda entre oficinas** (Help between offices), with **Esta PC ayuda y presta
tareas** (This PC helps and lends tasks) turned on (on each PC; it starts off), the sessions working on an item lend it
tasks they have not started yet and the free PC does them by itself with its team (it notifies you on the PC and the
phone: "Esta oficina ayuda a …", This office is helping …). When it finishes, the owner office
merges what it did and its team reviews it like any task; what it spent adds to that item. You choose **which team
helps** on that PC: **Automático** (Automatic: it uses an installed team with the role needed or, if there is none, it
installs the other office's team from its pack) or **Manual** (you pick the team, and in **Equipos** (Teams) you
change its tools if you want). If it is missing something to help (the pack, for instance), it tells you right there.
Below you see the **lent tasks**: from which item, from which office to which, and how they are going. Turning help
on is the permission for that PC to push the help branches to the repository (never the main branch). If nobody takes
a lent task, the owner office does it anyway: it never waits for help nobody took. And if the PC that took it stops
giving signs of life (for instance, opensoma was closed there) and the owner has nothing else to do, after 20 minutes
it takes it back and does it itself; the list shows it as «sin señales» (no sign of life).

**The summary of everything, on one sheet.** In **Pisos → Cierre del proyecto** (Project wrap-up; while the project
is under way it is called **Project summary so far**) you see, adding up every session on every PC: how long it
took, how much time was worked and how much was paused, how many sessions ran, how many tokens were used and what
share went into repeated work; and the same by PC, by tool and by item. **Copy summary** gives it to you as text
to paste into a report. It counts the sessions launched from an item: a loose session stays in its PC's usage. A
item's time is counted for the PC that holds it or finished it.

**How much is used.** In **Pisos → Consumo del proyecto** (Project consumption) you see what all the project's
sessions used, adding up all PCs: per PC, per item and per tool. The ones that did not come from an item (like the
planning that builds the backlog) add to their PC and to the total, and go in the **Sin ítem** (No item) row. It is measured **in tokens**, because that
is what almost every tool reports; few report the cost in dollars, and it shows next to it, smaller, when some tool
gave it (with monthly paid plans it is an equivalent, not what you pay). A tool that does not report tokens (Kiro)
shows as "does not report tokens": its work is not in the count. With the pencil you set a **cap** on a PC; a
item's cap is set when editing it. Both are written in millions of tokens. With the cap reached no more sessions
are launched for that item (or from that PC), and the running one stops before its next step. Below,
**Eficiencia** (Efficiency) says how many tokens a finished item costs on average, how much went into **repeated
work** (steps where a role went back to a task it had already worked on: the reviewer sent it back, the tests failed
or the tool failed) and, per role, how much each tool uses per step and how many of its steps were repeats.

**If a PC runs out of quota.** When a session is left waiting for its tools' quota to renew, its task says so on
the board ("out of quota until 18:00") and **Pasar a otra PC…** (Move to another PC…) appears: the task is released
and assigned to the PC you choose. On that PC you launch a new session; if you published the previous one, it can
start from it. To choose well, each floor says which tools it has **out of quota** and until when, and in **Para
mirar** (Worth a look) the stopped item shows **Con cupo ahora** (With quota now): the PCs that are on and have
quota for that tool. In the **Pasar a otra PC…** list, the ones that have none either show as "también sin cupo"
(also out of quota). The quota of a PC that is off is not known.

**What each PC learns.** In a project worked across several PCs, the project memory is shared by itself: what one
PC's team notes (how it builds, a pitfall of the environment) reaches the others when their next session starts. In
**Memoria** (Memory), each note says which PC it came from. If you remove a note, it is removed on all of them.

**Who did what.** In **Pisos → Auditoría → Ver** (Audit → View) is the list: who launched, approved, requested
changes or stopped each session of this PC, who changed the project board (from all PCs) and who integrated.
**Bajar como planilla** (Download as spreadsheet) saves all of it.

**Continue on one PC what another did.** On the finished session, **Publicar para otras PCs** (Publish for other
PCs); on the other PC, Sessions → **Sesiones de otras PCs** → **Traer y partir de esta**. The details are in
[Chained sessions](../features/chained-sessions.md#start-from-a-session-of-another-pc).

Also, each session's activity says **who** did each thing (launching it, approving, requesting changes, stopping
it) and from where: the PC, the phone or another PC.

### The project's building (in the Office)

When the project is on two or more PCs, the **Oficina** (Office) screen starts by showing a building: each PC is an
office, with its team inside. Yours is lit; the others are darker. Those waiting for a person pulse amber and those
not connected stay dark.

- **Hover an office** to see whose it is, how many are working and which item it has.
- **Click an office** to go in: yours is your usual Office; another PC's can be watched.
- **The project's items are on the ground floor**, one folder each (if there are many they are stacked, with the ones that can start on top). The lit ones can start: click one and press
  **Lanzar sesión** (Launch session; if you have more than one team, choose which). You will see your PC's person come
  down in the elevator, pick up the folder and take it up to its floor; when it arrives, you enter your office on your
  own with the session already working. The dark ones wait for another item. With **Con más detalle…** (With more
  detail…) you write the order before launching.
- **Edificio** (Building, at the top) goes back to the building from any office.

### On the phone

In the app, **Más → Pisos** (More → Floors): the project as a building, with one floor for each PC linked to the
phone that has the same project. Each floor shows its team (lit up when working), its session and the project tasks
it took; the one that pulses is waiting for you. The ground floor is the project board: how many tasks there are,
what is in progress and what can be started. Tap a floor to switch to that PC. From the phone the board is viewed;
tasks are taken and launched from the PC.

If the project is on two or more PCs, the **Meet: hablar con las oficinas** button (Meet: talk to the offices) opens
**Meet**: there you call the You of each of your PCs to ask how it is going and you see what they asked you,
without being at the PC (it also opens from **Inicio** and from **Más**). The call goes over the same direct line the
PCs use between them: it arrives right away. The game's building is only in the PC's
Office.

### Encryption

What the phone (or another PC) asks a PC, and what it answers, is **end-to-end encrypted**: the bridge carries it
without being able to read it. There is nothing to do: it turns on by itself.

- When linking the phone **with the QR code**, the link shows "cifrado · comprobado" (encrypted · verified).
- When linking it **through the account** (or between PCs), it shows "cifrado · código 123 456" (encrypted · code).
  That code appears on both ends (in opensoma, in **Configuración → Mobile → Celulares y PCs vinculados**; on the
  phone, in the PC list): if it is the same, nobody swapped the keys on the way.
- A phone with the previous app shows "sin cifrar" (not encrypted) and keeps working; it becomes encrypted by itself
  when you update the app.
- The notifications that reach the phone (the title and a short text) are not encrypted.

> «Otros pisos» refreshes on its own every minute (every 20 seconds if a session is working). If you just signed in on
> another PC and it does not appear, wait a minute or open Home again.

---

## Script for a demo

1. Before: opensoma open and with the account signed in on all the PCs (part 2), and a project on each one.
2. On **PC 2**: launch a session (Sesiones → Nueva sesión, Sessions → New session) with a short order.
3. On **PC 1**: show **Inicio → Otros pisos**: PC 2 appears with «1 trabajando» and the session's progress.
4. Click the session: PC 2's **Office** opens with **Solo mirar**. You see the agents working, the whiteboard, the
   screens and, at the end, the end of level.
5. In another floor's Office you watch: «Cómo seguir» (How to continue), the actions, the chat and «Nueva sesión» do
   not appear. To approve PC 2's session from PC 1: **Pisos → Aprobar** on that session. It can also be approved on
   PC 2 or from the phone.
6. To show the split work: in **Pisos**, create two tasks, take one on each PC and watch the building and the board
   change on the other one without touching anything.

> To practice the demo without spending on the AI tools: in the Office, **Demo** shows an invented team (only on your
> own PC: the demo is not watched from another floor).

---

## Sign out or unlink

| What you want | Where |
|---|---|
| That a PC stops watching another | On the watched PC: **Configuración → Mobile → Celulares y PCs vinculados** → **Desvincular** (Unlink) on that PC's row |
| Remove a person from the organization | **Pisos → the organization** → the bin on their row (it needs the manage permission) |
| Leave an organization | **Pisos → the organization** → the bin on your row |
| Take a PC out of your account | On that PC: **Configuración → Mobile → Tu cuenta de opensoma → Cerrar sesión** (Sign out; it stops watching and being watched) |

---

## Common problems

| What happens | What to do |
|---|---|
| The **Tu cuenta de opensoma** section does not appear in Mobile | That PC has an old version of opensoma: install or open the new version |
| The account says **Desconectado** (Disconnected) or **Sin conexión** | Is there internet? Did you open opensoma with the `OPENSOMA_PUENTE` variable set? Close it and open it without it |
| **«El puente no tiene configurado el envío de emails (falta RESEND_API_KEY)»** (the bridge has no email sending configured) | Part 1.3 is missing |
| **«No se pudo mandar el email (403…)»** (The email could not be sent) | The email you typed is not the Resend account's (without an own domain, Resend only sends to that one). Use that email |
| The email does not arrive | Check spam. In resend.com → **Emails** you see whether it went out and why it failed |
| **«Pediste muchos códigos»** (You asked for too many codes) | Limit of 5 per hour per email: wait |
| **«El código venció»** (The code expired) / **«Código incorrecto»** (Wrong code) | Ask for a new one and use the last |
| The account signs in but **Otros pisos** says «Ninguna vinculada» (None linked) | The other PC did not sign in with the **same** email, or has opensoma closed. Wait a minute (it refreshes on its own) |
| The other PC appears **Sin conexión** | opensoma is closed on that PC, the PC went to sleep or has no internet |
| When approving or stopping a session on another PC: **«hace falta el permiso «aprobar»»** (the "aprobar" permission is needed; or «lanzar») | Your permission in the organization is not enough: ask whoever manages it to change it in **Pisos → the organization** |
| **«Desde otra PC solo se puede mirar»** (From another PC you can only watch) | That PC or the bridge has an earlier version: update opensoma on both PCs and publish the bridge (part 1.4). Unlink that PC on the other one and go into Pisos again |
| **«Este vínculo va cifrado: actualizá la app»** (This link is encrypted: update the app) on the phone | The PC already encrypts and the app is older: update it. If it persists, unlink the phone and link it again |
| **«La clave de este dispositivo cambió»** (This device's key changed) | The bridge reported another key for a device already linked. It is not answered: unlink it in opensoma and link it again |
| A board task stays **«Sin subir»** (Not uploaded) | That PC cannot reach the remote repository. It uploads by itself when the connection is back; if it does not, check that PC can `git push` to the repository |
| When taking or creating a task it says **git has no saved account allowed to push** ("could not read Username") | That PC reaches the repository but cannot push with your account. It happens on Linux and macOS, which do not ship Git for Windows' credential manager: sign in to git on that PC (on Ubuntu, with GitHub: [Linux installer](../desktop/linux-installer.md), section 6) |
| I cannot launch a session: **«ya se gastó el tope de…»** (the cap of … is already spent) | Raise or remove the cap: an item's, when editing it; a PC's, in **Consumo del proyecto** |
| In **Pisos** only **Esta PC** (This PC) appears | The other PC does not have the same repository cloned (it has to be the same remote address), does not have it among its recent projects, or has an earlier opensoma |
| When choosing another PC in **Piso**: «… no tiene sesiones en ese proyecto» (… has no sessions in that project) | Choose the project in the second selector (the one with sessions) |
| opensoma says **«Sin conexión · Se cortó la conexión con el puente»** (the connection with the bridge was cut) on all the PCs at once | The bridge ran out of the daily quota of Cloudflare's free plan (it happened with old versions of the bridge). Do part 1.4 to publish the new version; if it was already cut, it comes back on its own at 21:00 (Argentina time) |

How it works inside (accounts, viewer, closed list): [opensoma bridge, 3.7 bis](../mobile/opensoma-bridge.md). Your
own bridge on your Cloudflare account: [document 8](08-mobile-bridge.md).
