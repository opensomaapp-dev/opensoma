# 16. Link your PCs (the «floors»)

If you have opensoma on several PCs (for example, an office with several floors), each PC can **watch** the others'
sessions: on opensoma's **Inicio** (Home) they appear in **Otros pisos** (Other floors), and in the **Oficina** (Office)
you can switch to another PC's office with the **Piso** (Floor) selector. From another PC **you only watch**:
approving, answering or chatting is done on that PC or from the phone.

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
| A project → **Pisos** (Floors, in the menu) | **The same project on all your PCs**: how many have it, each one's sessions in progress, what awaits approval, the tasks and the 30-day consumption, added up and per PC |
| **Oficina** → **Piso** selector (top left) | «Piso: esta PC» (Floor: this PC) and one option per other PC. When you choose one, **Solo mirar** (Watch only) appears; if that PC has several projects, a second selector to choose which |
| **Configuración → Mobile → Celulares y PCs vinculados** (Linked phones and PCs; on the watched PC) | The PC that watches it, as **otra PC · solo mira** (another PC · watch only). It can be unlinked right there |

Click a session in **Otros pisos**: it opens in that PC's Office (you need at least one project on this PC to open the
Office).

### The same project on several PCs (Pisos)

If you cloned **the same repository** on more than one PC, opensoma recognises it as a single project (by its remote
repository's address; the folder may have a different name on each). Open the project and go to **Pisos** (Floors):

- At the top, the sum of every PC: how many have the project, sessions in progress, tasks and consumption.
- One block per PC, with its sessions, what is waiting for a person and what it consumed. Click a session of another
  PC to watch it in the Office.
- Below, the PCs of the account that do not have this project.

If the project has no remote repository (on GitHub, for example), only this PC shows up: opensoma has no way to
recognise it on another. And if a PC says it has an earlier opensoma version, update it.

**The building.** At the top of **Pisos** the project is shown as a building: each PC is a floor (this one is 1). Each
floor has its team's robots: the ones working float in front of their screen, the rest are resting. If a floor pulses
in amber, it is waiting for a person; if it is dark, that PC is not connected. On the side you see its session, how far
it got and which project task it has taken. Click a floor to enter its session. The ground floor is the project board.

**Split the work between the PCs.** In **Pisos**, the **El trabajo del proyecto** (The project's work) section is a
board every PC with this repository sees. Create the big tasks there (one per part of the project). Before starting
one, press **Tomar** (Take): it stays under that PC and the others see it "in progress", so nobody does the same. When
done, **Terminar** (Finish). If two PCs take it at the same time, the first wins and the other gets the notice.
Offline you see the last copy, but cannot change it. It refreshes on its own every 30 seconds.

**Order the work: what depends on what.** When creating a task (or with the pencil, to edit it) you can say **which
ones it depends on**, **which PC it belongs to** and **what it delivers**. A task that depends on another shows "Espera
a P-1" (Waiting for P-1) and cannot be taken until that one finishes; one assigned to another PC shows "Le toca a …"
and only that PC takes it. This way you lay out the project plan once and each PC sees what it can start now and what
is holding whom.

**Have a team propose the plan.** For a big request, install the **programa** pack and launch a session with that
team and your request. It builds nothing: it splits the request into fronts, with their dependencies and what each
delivers. When it finishes, **Pisos → El trabajo del proyecto** shows "El equipo propone N frentes" (The team proposes
N fronts): look at them and press **Sumar al tablero** (Add to the board; they all enter together and the other PCs
see them) or **Descartar** (Discard). Then assign each to a PC if you want, and each PC launches its session from its
own.

**Launch a session from a task.** On the task, press **Lanzar sesión** (Launch session): Sesiones opens with the task
already chosen. If you don't write an order, the order is the task. On launch, this PC takes the task, and when the
session finishes it is marked done on its own: the other PCs see it under "Terminadas" (Finished), with the session and
the branch where the work is. If there is no connection at that moment, the session says so and you finish it from
Pisos. This is done on the PC, not from the phone.

**Join everything.** When there are finished fronts, **Pisos** shows the **Integración** (Integration) section: the
list of fronts in the order they are joined and, for each, whether its branch is available. For another PC's work to
get in, that PC must **publish** its session. Press **Integrar** (Integrate): opensoma joins the branches into a new
branch, without touching the project folder, and leaves it as a finished session. From there launch a testing or
delivery session that starts from it to verify everything together. If two fronts conflict, nothing is left half-done:
the board gets a task for the PC that did that front, with the conflicting files; once it is resolved (with a session launched from
that task, starting from its own session), integrate again.

**Contracts between fronts.** If "what it delivers" names a project file (for example `specs/turnos/api.md`), that
file is the front's contract. The fronts that depend on it show "Must honor: …" and their session is told not to
change it. When integrating, opensoma reports whether a contract is missing, empty, or whether the front using it
worked without it, changed it or had another version.

**Integrating again without losing what was verified.** If you already integrated and a session fixed something while
verifying, in **Start from** pick that session (or the previous integration) instead of the main branch: the new
fronts are added on top.

**Continue on one PC what another did.** On the finished session, **Publicar para otras PCs** (Publish for other
PCs); on the other PC, Sessions → **Sesiones de otras PCs** → **Traer y partir de esta**. The details are in
[Chained sessions](../features/chained-sessions.md#start-from-a-session-of-another-pc).

Also, each session's activity now says **who** did each thing (launching it, approving, requesting changes, stopping
it) and from where: the phone or the PC.

> «Otros pisos» refreshes on its own every minute (every 20 seconds if a session is working). If you just signed in on
> another PC and it does not appear, wait a minute or open Home again.

---

## Script for a demo

1. Before: opensoma open and with the account signed in on all the PCs (part 2), and a project on each one.
2. On **PC 2**: launch a session (Sesiones → Nueva sesión, Sessions → New session) with a short order.
3. On **PC 1**: show **Inicio → Otros pisos**: PC 2 appears with «1 trabajando» and the session's progress.
4. Click the session: PC 2's **Office** opens with **Solo mirar**. You see the robots working, the whiteboard, the
   screens and, at the end, the end of level.
5. To show that it «only watches»: on PC 1 «Cómo seguir» (How to continue), the actions, the chat and «Nueva sesión»
   do not appear; if PC 2's session waits for an approval, it is approved on PC 2 or from the phone.

> To practice the demo without spending on the AI tools: in the Office, **Demo** shows an invented team (only on your
> own PC: the demo is not watched from another floor).

---

## Sign out or unlink

| What you want | Where |
|---|---|
| That a PC stops watching another | On the watched PC: **Configuración → Mobile → Celulares y PCs vinculados** → **Desvincular** (Unlink) on the «otra PC · solo mira» row |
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
| The PC appears but says **«Desde otra PC solo se puede mirar»** (From another PC you can only watch) when touching something | It is expected: from another floor you do not approve, answer or chat |
| When choosing another PC in **Piso**: «… no tiene sesiones en ese proyecto» (… has no sessions in that project) | Choose the project in the second selector (the one with sessions) |
| opensoma says **«Sin conexión · Se cortó la conexión con el puente»** (the connection with the bridge was cut) on all the PCs at once | The bridge ran out of the daily quota of Cloudflare's free plan (it happened with old versions of the bridge). Do part 1.4 to publish the new version; if it was already cut, it comes back on its own at 21:00 (Argentina time) |

How it works inside (accounts, viewer, closed list): [opensoma bridge, 3.7 bis](../mobile/opensoma-bridge.md). Your
own bridge on your Cloudflare account: [document 8](08-mobile-bridge.md).
