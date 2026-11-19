# 14. Token saving: what opensoma does and how to measure it

What the agents consume the most is not what they write: it is **reading**. Each file they open stays in their context
and is sent again on every turn; and each step of each task tends to explore the project again from scratch. opensoma
gives the agents what they need to avoid it, without third-party tools.

## What it does (on its own, in every session)

| What | How it helps |
|-----|------------|
| **Project map** | The agents have the tools `mapa` (map), `buscar` (search), `simbolos` (symbols) and `donde_se_usa` (where it is used): they find their way without opening whole folders or files |
| **Project memory** | What an agent learns (how it builds, an environment trap, a decision) it notes with `recordar` (remember) and it reaches all the following steps, also in other sessions. You see it on the **Memoria** (Memory) screen. If the project is worked across several PCs, the memory is shared by itself: what one learns reaches the others, and each note says which PC it came from |
| **What is already known** | Each step receives `project.yaml` and the memory: there is no need to go looking for them |
| **Specification index** | If the task names a file in `specs/`, the agent receives its sections with the line range and reads only the one it needs |
| **What this change touches** | Whoever reviews or tests receives what changed, who uses it (file and line) and which tests cover it, instead of looking for it |
| **The section the task names** | If the task says "Requirement: Link lock" or "see the Risks section", that section reaches it whole: it does not open the file |
| **Review guide** | The reviewer and the tester start with the changes and use the map before exploring |
| **Short outputs** | All the agents know that a command with a lot of output (tests, builds, logs, converted documents) is sent to a file or filtered: what a command returns stays in their context on every turn |
| **The source is read once** | The analyst reads the Notion page (or the URL) whole and moves it to `specs/`. From there, the session's other roles work with `specs/` and go back to the source only for a specific fact, without subpages |
| **Conflicts without extra rounds** | If two parallel tasks touched the same file (for example, each one added its section to the README) and the dev solved it by joining both, the task is integrated without going through the tester and the reviewer again. In the session you see it as "juntó las dos versiones…" (joined both versions…) |
| **What the earlier ones left** | In planning, each role receives the final answer of the session's earlier ones and the files they wrote: it does not go out to find out |
| **What changed in the session** | The closing roles (document, package, summarize) receive the list of files the team changed and work on that, without going through the whole project |
| **Skills without opening too much** | The essentials of each skill are already in the agent's instructions: it opens the full skill only if it needs a detail |

## How to measure whether it saved

1. **Observabilidad → Lecturas de archivos** (Observability → File reads): how many reads there were, how many were
   **re-reads** (files that were opened again) and which were re-read the most, per role. If a file is re-read many
   times, it is a candidate for improvement (for example, a very long specification).
2. **Observabilidad → usage per role**: compare the **tokens per step** of the same role, with the **same tool**,
   between sessions from before and after. Different tools count tokens differently: do not compare a role in Cursor
   with the same role in Codex.
3. **Observabilidad → Salidas gigantes** (Giant outputs): commands that returned more than 100 KB to the agent, how many
   times, in which roles and how much volume. It is among what consumes the most. It is almost always fixed by having
   that command show only the summary and the errors (for example, a verification script that saves the full log to a
   file). If it is a command of your project, ask the team for it as a task.
4. Keep the **cache** in mind: most tokens are context that came from the cache, which costs much less. In
   Observability, **Caché reutilizada** (Reused cache) and **De qué están hechos los tokens** (What the tokens are made
   of: input, cache read, cache written, output) show which part is paid in full.

Kilo Code and MiMo Code are measured since the version from late October 2026: before, their steps showed zero tokens
(if your analyst, architect or tech lead work with Kilo, in old sessions you will not see their usage). Antigravity is
measured since October 31, 2026 (earlier sessions are also read again).

In the H5 (Cards) session of that program, with the short-outputs rule and skills without opening too much, the input
per step dropped 20 % in the dev and 14 % in the tester (Codex) against H4, with the same team. What weighed the most
were the single steps: the documenter (it reads the whole service and builds several deliverables) and the tech lead,
which downloaded the Notion page again.

In that program's full roadmap (19 sessions, 703 steps), after the short-outputs rule Codex went from 1.32 M to 889
thousand tokens per step (−33 %) and the tester with Claude Code dropped to half: the full test logs (up to 262 thousand
tokens per command) were what weighed the most, much more than file re-reads (~8 %).

As a reference, in a real program with the Java team, planning (analyst, architect, tech lead) dropped between 45 % and
59 % of tokens per step with these improvements.

## What you can do

- If a role works with **Kilo Code** without a chosen model, Kilo picks a free model at random on each step and some
  fail or do not use cache (in H7, H8 and H9 of the example roadmap, one of the three planning roles failed or spent
  200–620k because of that). In **Equipos → Editar equipo** (Teams → Edit team), on the role's card, choose a fixed
  model in **Modelo** (Model), or, for one session only, **Cambiar** (Change) on the session's board:
  `reflection/beam-free` worked in all its steps.
- Keep the **Memory** clean: delete what is no longer valid (a decision that changed).
- Write specifications with **headings** (`##`): the index uses those headings so the agent reads only the section it
  needs.
- Fill in `project.yaml`: what is there they do not look for.
