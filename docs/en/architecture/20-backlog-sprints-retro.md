# 20. Backlog, sprints and retro

How the work of a project done across **several offices** (several PCs with opensoma) is organized: a **backlog**
they all see, **sprints** that come out of the dependencies by themselves, a **sprint close** that joins what was done
and unlocks what comes next, and an automatic **retro** after each close.

> **Status:** done in the engine, the panel and the phone (November 2026), with tests. **It still has to be tried
> with several real PCs** (see [What is left to try](#what-is-left-to-try)).
>
> **With a single PC none of this shows up**: the backlog, the sprints and the retro live in the shared board, which
> needs a remote repository (see [doc 18](18-multi-office-proposal.md)).

## Why

The shared board already split the work into "fronts" that were "integrated". It worked, but the words were nobody's:
anyone who has worked in a team knows **backlog**, **sprint**, **close** and **retro**. And there was a gap: an item
that depended on another could be taken as soon as that other one *finished*, before joining what was done. The next
office started on top of loose branches.

Now the words are Scrum's and the order is the real-life one: **you finish, you close the sprint (that is where
things are joined), you look at what went wrong, and only then does the next thing start.**

## The words, and what they are called in the code

The interface is written in Spanish first; the Spanish word is shown in brackets where it helps.

| The person sees | What it is | In the code |
|-----------------|------------|-------------|
| The project **backlog** | Everything there is to do, visible to every office | The shared board: `board/shared.mjs`, `refs/opensoma/tablero` |
| **Item** (ítem) | A part one office does end to end | A board task (`P-1`); in older comments, "frente" (front) |
| **Sprint** | What can be done today | `sprint` on each task, computed by `withProgram` |
| **Close the sprint** (Cerrar el sprint) | Join what is finished and unlock what comes next | `closeSprint` in `board/sprint.mjs` (integrates with `run/integrate.mjs`) |
| **Retro** | The sprint's facts and what to change | `board/retro.mjs`; stored in the closed sprint |
| **Agreement** (acuerdo) between items | The file one item leaves for another | The "contracts": `contractFiles` |

In the code the names did not change (`fronts`, `integrate`, `withProgram`): renaming them touched data that already
exists in people's projects. What changed is what the person reads.

## Sprints come out of the dependencies

Nobody builds a sprint by hand. Each item says **which ones it depends on**, and everything follows from that:

```mermaid
flowchart LR
  subgraph S1["Sprint 1 — current"]
    P1["P-1 Map the process"]
    P2["P-2 List the rules"]
  end
  subgraph S2["Sprint 2"]
    P3["P-3 Build the form"]
    P4["P-4 Write the notices"]
  end
  subgraph S3["Sprint 3"]
    P5["P-5 Train the help desk"]
  end
  P1 --> P3
  P2 --> P4
  P3 --> P5
  S1 -. "close the sprint:<br/>join, unlock, retro" .-> S2
  S2 -. "close the sprint" .-> S3
```

Solid arrows are dependencies; dotted ones, the closes. P-1 and P-2 wait for nothing: any office can take them today,
in parallel. P-3 cannot be taken until P-1 is finished **and** sprint 1 is closed.

- **Current sprint** (`current`): the one after the last closed one. It starts at 1.
- **An item belongs to the current sprint** if it waits for no unclosed item. Any office can take it.
- **An item belongs to a future sprint** if it waits for another: one more for each close it still needs, in a chain
  (`sprint = current + wave`, where the wave is the longest chain of unclosed dependencies).
- **A closed item** keeps the number of the sprint it was closed in.

`withProgram(tasks, current)` computes it when the board is read, without storing anything: if the dependencies
change, the sprints change. Each task comes out with:

| Field | What it says |
|-------|--------------|
| `sprint` | Which one it closed in, or which one it belongs to |
| `closed` | It already went into a close |
| `waitingFor` | Of those it depends on, the ones that **have not finished** |
| `waitingClose` | Of those it depends on, the ones that finished but **whose sprint is not closed yet** |

### The rule that changed: finished is not enough

An item cannot be taken (`claim`) until those it depends on are **finished and closed**:

- if one has not finished: "P-3 espera a P-2: tiene que terminar antes" (as before);
- if they finished but the sprint was not closed: "P-3 es del sprint que sigue: P-2 ya terminó, falta cerrar el
  sprint".

The session that **already held** an item can take it again (resume) without that second wait: work in progress is
not stopped.

### Goals

Each sprint can have a **goal**: one sentence saying what is done when it closes. The Product Owner proposes it with
the backlog and anyone can change it from Pisos (`setSprintGoal`). They are stored by sprint number (`goals`), and on
close the goal is copied into the closed sprint.

## Closing the sprint

A person decides it, from **Pisos → Sprint N → Cerrar el sprint**. `closeSprint` (`board/sprint.mjs`) does, in order:

1. **Looks at what goes in** (`sprintClosePlan`): the finished items that are not closed yet.
   - with their branch on this PC or published: they go in;
   - finished **without a session** (by hand): they go in, without a branch;
   - from another PC that **did not publish** its session: they are left out, for the next close.
2. **Integrates** the branches (`run/integrate.mjs`, unchanged): in a separate copy, in dependency order. **If two
   items clash, the sprint is not closed**: no half-done branch is left, and the clash goes back to the backlog as an
   item for the owning PC. It is resolved and the sprint is closed again.
3. **Closes on the board** (`closeSharedSprint`), in a single change:
   - the items that went in get `sprint = n`;
   - what belonged to this sprint and was not finished moves to the next one (`carried`);
   - what was only waiting for those items is unlocked (`opened`);
   - the **retro** is built from what is on the board and what the integration reported;
   - the `sprint_closed` event is left in the timeline.
4. **Leaves the facts** in `specs/scrum/retro/sprint-<n>.md`, in case the Scrum team is asked for the retro.

Like every board change, if another PC pushed something in between it is applied again on top of the new state; and
it only closes with a connection (branches have to be joined).

Closing the sprint **does not publish anything or touch the project folder**: what was integrated is left as a
finished session, as before.

### Who can close

Only a person, on the PC. The `/api/shared-board/sprint` route is **not** in the list of what the phone
(`allowed()`) or another PC (`allowedRemote()`) may ask for, and a test guards that.

## The retro

It comes out **by itself** on close, without AI and without asking the other PCs anything. It has two parts.

### The facts

`retroFacts` only looks at what the sessions already left on the board:

| Fact | Where it comes from |
|------|---------------------|
| Time worked, out of quota and waiting for a person, per item | each task's `times` |
| Returns (rounds asked by the reviewer or the tests) and reopenings | each session's `loops`, `times.reopened` |
| Repeated steps per role and tool | each session's `roles` (`effortOf`) |
| Which tool ran out of quota, and how many times | `times.stallTools` (new: noted when it stalls) |
| Tokens used, and how many went into repeating | `spent` |
| Requests between offices made in the sprint, and those still unanswered | `requests` |
| Clash, agreements missing or changed, unpublished sessions | what `integrate` returned |
| What was not finished | `carried` |

### The actions

`retroActions` produces **one action for each number that went over the line** (`LIMITS`). If nothing did, there are
no actions.

| Action (`kind`) | When | What it proposes |
|-----------------|------|------------------|
| `tool_rework` | A role with a tool repeated 40% or more of its steps (with 3 or more) | Another tool for that role, or a skill |
| `tool_quota` | A tool ran out of quota | A fallback, or spreading those roles |
| `item_rework` | An item came back 3 times or more, or was reopened | Split similar ones; acceptance criteria |
| `waiting_person` | An item waited 1 h or more for a person | Answer sooner, or give that data with the item |
| `over_budget` | An item reached its cap | Review the cap or the size |
| `carried` | Items were left unfinished | The sprint was too big |
| `requests_slow` | Requests with 4 h or more without an answer | Answer them before going on |
| `conflict` | The integration clashed | A missing dependency |
| `contract_missing` / `contract_changed` | An agreement was missing or changed | Settle it before the items that use it |
| `unpublished` | A finished session not published | Publish on finishing |

Each action carries its `kind` and its `params` (the screen builds the text in the person's language) and a `text` in
Spanish (what is saved in memory and what the Scrum team reads).

### Deciding

**Nothing is applied by itself.** In Pisos, each closed sprint shows its retro and each action has **Aceptar**
(Accept) and **Descartar** (Discard) (`decideRetro`). Accepting an action:

- marks it as accepted on the board (every office sees it, with who accepted it);
- notes it as a **decision in the project memory** (`memory/store.mjs`), which is shared between the PCs
  (`memory/shared.mjs`): the agents of every office get it in their next sessions.

Actually changing a role's tool, adding a skill or splitting an item is done by the person, on the screen it belongs
to.

### The Scrum team's proposals

The numbers say what happened; sometimes someone has to say **why**. For that:

1. In the closed sprint, **Dejarle los hechos al equipo** (Hand the facts to the team) writes
   `specs/scrum/retro/sprint-<n>.md` (`writeRetroBrief`; on close it is already written by itself).
2. A session with the **scrum** team (from the `scrum` pack) and the request "Retro del sprint N" reads it and
   leaves its proposals in `specs/scrum/retro.json`.
3. Pisos shows "El equipo Scrum propone N cambios" (`readRetroProposal`): **Sumar a la retro** (Add to the retro) or
   **Descartar**. Once added, they are actions like the others (`source: "equipo"`), to accept or discard one by one.

An agent writes the file: it is read tolerantly, what does not add up is reported as a problem, and a proposal already
added or discarded is not offered again (it is remembered by its content, like the backlog one).

## The backlog proposal

The **scrum** team (from the `scrum` pack) leaves the backlog in `specs/scrum/backlog.json`:

```json
{
  "resumen": "El alta de clientes, en tres sprints",
  "sprints": [{ "numero": 1, "objetivo": "Saber qué pide un alta" }, { "numero": 2, "objetivo": "El alta se puede cargar" }],
  "items": [
    { "clave": "relevar", "titulo": "El proceso de alta está relevado", "detalle": "…", "entrega": "… en specs/altas/proceso.md", "depende_de": [] },
    { "clave": "formulario", "titulo": "El alta se puede cargar", "detalle": "…", "entrega": "…", "depende_de": ["relevar"] }
  ]
}
```

`readPlan` (`board/plan.mjs`) reads it the same way it read the proposal of fronts, and also:

- computes which sprint each item falls in (`sprint`: 1, 2, 3…), to show the proposal grouped;
- brings the goals (`goals`), which enter the board with the items (`createSharedTasks`);
- keeps reading `specs/programa/frentes.json` (the `programa` pack's); if both are there, the backlog wins.

A person looks at it in Pisos and presses **Sumar al backlog** (Add to the backlog) or **Descartar**, as before.

## The `scrum` pack

It is the pack that **always** goes in a multi-office project. It brings no project data and no integrations: it
works for any area. It replaces the `programa` pack.

It brings **a single team**, `scrum`, with three roles working in a chain (**product-owner** → **analista** →
**scrum-master**, which returns it to the Product Owner if something does not add up). It does two things, depending
on the request:

| Request | Product Owner | Analyst | Scrum Master | What it leaves |
|---------|---------------|---------|--------------|----------------|
| Build the backlog | Understands the project and builds the backlog | Leaves each item ready to start | Checks it can be done | `specs/scrum/backlog.json` and `backlog.md` |
| "Retro del sprint N" | What it cost the goal; what changes in the backlog | The cause in the items and the agreements | The way of working; closes the proposal | `specs/scrum/retro.json` |

Who decides what, so they do not step on each other: the Product Owner decides **what** is done and in which order;
the analyst, that it is **understood**; the Scrum Master, that it **can be done**; the person approves and assigns
the offices; and **how** it is done belongs to each office's team, with its trade's pack.

## A board from before

- **What was already finished counts as closed** (it stays in "sprint 0"): otherwise, updating opensoma would stop
  everything that depended on it. It shows because the old board does not bring the `sprints` list.
- **The project's PCs have to run the same version.** An earlier opensoma, when writing the board, does not know
  about sprints and loses them; the new PC reads it again as a board from before (everything finished, closed).
  Nothing breaks, but the sprint history and its retros are lost.
- The `programa` pack's proposal of fronts is still read.

## Where each thing lives

| What | Where |
|------|-------|
| The closed sprints (with their retro) and the goals | On the shared board (`sprints`, `goals`), in the remote repository |
| Which sprint each item closed in | `sprint` on the task |
| The backlog proposal | `specs/scrum/backlog.json` (the project's) |
| Each retro's facts, to read | `specs/scrum/retro/sprint-<n>.md` (the project's) |
| The team's proposals for the retro | `specs/scrum/retro.json` (the project's) |
| Which proposals were already added or discarded | `.opensoma/programa/vistas.json` (this PC's) |
| The accepted actions | The project memory (shared) |

Limits: 100 closed sprints (the newest) and 40 actions per retro, because the board travels whole in each change.

## On the screens

- **Pisos → El backlog del proyecto** (`SharedBoard.tsx`): each item with its sprint; items of future sprints cannot
  be taken and say what they wait for ("Espera a P-4", or "Espera el cierre del sprint"). The team's proposal is
  shown grouped by sprint, with its goals.
- **Pisos → Sprint N** (`Sprint.tsx`): the goal (edited right there), what happens to each item if it is closed now,
  the **Cerrar el sprint** button, how the last integration went, and the **closed sprints** with their retro
  (`Retro.tsx`).
- **Project pulse**: an item waiting for the close shows as stuck, with "Espera el cierre del sprint".
- **Launching a session** from an item of a future sprint says why it cannot be done.
- **The phone** shows the current sprint, its goal and how much is finished and ready to close. It does not close
  sprints.

## What is left to try

- Closing a sprint with **two or more real PCs**, each with its session published.
- Two PCs closing the sprint **at once** (one has to find there is nothing left to close).
- A real clash when integrating, resolving it and closing again.
- A session of the `scrum` team to build the backlog and another for a retro, with real tools, end to end.
- A project under way (with a board from before) moving to this version.

## What was left out on purpose

- **Time-based sprints** (two weeks). With agents, what orders the work is not the calendar but what can be done.
- **Applying** the retro's actions by itself. A person always decides.
- **The retro in single-PC projects.** The data is there; today it lives on the shared board.
- **Renaming the code** (`fronts`, `integrate`): it changes nothing for the person and touches data that already
  exists.
