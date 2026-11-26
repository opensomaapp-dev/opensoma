# Team architect

It builds a complete team of agents (or several, if the work has different areas) from what the person tells: what
their company does and which process they want to automate. Meant for whoever does not know how to create agents,
skills and rules.

## How it is used

opensoma → **Equipo → Armar con IA** (Team → Build with AI; or **Primeros pasos → Armar con IA**, First steps → Build with
AI).

1. You tell about the company, the process end to end and, if you want, more context. You can paste the source's link
   (a Notion page, a board): the architect reads it.
   **The links in the request**: if what needs to be done is in Notion, Jira…, the person pastes the link in the
   request. `requestLinks` (`engine/src/architect/index.mjs`) finds them and recognizes the service by the address; the
   architect reads them all with the project's connections (`.opensoma/conexiones.yaml`,
   `engine/src/lib/connections.mjs`, which `projectIntegrations` adds to the teams' ones), **even without a team**. If a
   link belongs to a service without access (not connected or with an expired session), before reading the proposal
   stays in `preguntas` with `access` and the screen asks for it (`AccessPanel.tsx`): you connect it there and it goes
   on by itself, or «Seguí sin leerlo» (Go on without reading it). It's asked only once (`accessAsked`). And if, even
   connected, the architect couldn't open a link (a private page, a website without permission), it doesn't ask
   anything: it leaves `sin_acceso` in `preguntas.json` (`unreadLinks`) and opensoma asks for access first; asking
   without having read the source is pointless.
2. **Before designing, it asks for what is missing.** The architect reads what you told it (and the attachments, the
   source, the project) and, only if something that changes the design is missing, leaves you **up to five** short
   **questions**: each with options to click, «Otra cosa…» (Something else…) to write your own, and what it would
   assume already marked. The proposal stays in **Te hizo preguntas** (It asked you questions) until you answer (the
   ones you want) or click **Seguí con lo que supongas** (Go on with what you assume). If what you told is enough, it
   asks nothing. It asks only once per proposal, and if that step fails, it designs anyway (`readQuestions`,
   `answerProposalQuestions`; the architect leaves them in `preguntas.json` and they stay in the state). What you
   answered overrides what it had assumed; what you did not, it assumes and leaves noted in the explanation.
3. The architect (an agent that runs in the tool you choose for that proposal or, if you do not choose, in your default
   agent; if that one has no session, in another that does) designs the team. It takes a few minutes and continues
   even if you close opensoma.
4. opensoma reviews the proposal and sends what it finds back to the architect to fix (up to 3 times). It reviews
   **what is broken** (format, flow, skills and rules it uses and that exist, that it does not overwrite what the
   project already has) and also **what is weak**: one-line instructions or ones that talk about coordination (opensoma
   adds that), an agent without a description, a team without the line that says what it is for, tasks handed out by
   more than one agent or by one that does not plan, skills without a header or almost empty, and skills or rules no
   agent uses. About the design it **warns** you (without blocking the install): if nobody reviews the work, if the
   team never asks for your approval, if there are more than 8 agents or if they all work with the same tool.
5. You review the proposal: each team by stages, each role's instructions, the new skills and rules and the explanation
   (PROPUESTA.md). If something does not work for you, you **ask for changes** in your own words. And the **user
   manual** (MANUAL.md): how to use the team for your request, step by step, and each agent, skill, rule and template
   in detail. It includes **«Tu trabajo, parte por parte»** (Your work, part by part): each milestone, story or item
   of what you passed (Notion, Jira, attachments), in order, with which team to run it and the request ready to copy.
   opensoma checks it (`checkManual`): if it's missing, too short, lacks that plan or doesn't name one of them, it
   goes back to the architect.
   **Names sound like a real team**: agents are named like job titles of the trade (`tech-lead`, `dev-backend`, `qa`,
   `abogado-redactor`) and skills and rules like a company's documents (`convenciones-de-codigo`,
   `checklist-de-release`). The `opensoma-disenar-el-equipo` skill teaches it («Cómo se llaman», how they're named),
   and opensoma sends back an agent whose name carries a machine word (`agente`, `orquestador`, `pipeline`,
   `ejecutor`…; `checkNames`). It travels with the pack (`export-pack.mjs`) and in **Equipos** (Teams) it opens with **Manual**
   (`teamManual` in `team/build.mjs`).
5. **Instalar** (Install): it installs it **as a project pack** (`applyProposalAsPack`): it saves it in
   `.opensoma/packs/<name>/` (with its `.zip`), imports it the same as an uploaded pack (the pack's library, bindings,
   the editable copy of **Equipos**) and adds each team as one more team, tied to that pack
   (`packs: [name]`), without replacing the ones you already have. That way you see and edit its agents, skills and
   rules in Packs (the changes reach the installed team) and export it like any pack. The name comes from the first
   team; if there is already a pack with that name, it gets `-2`, `-3`…
   A proposal installed the earlier way (without a pack) is turned into a pack with **Pasar a pack** (Turn into a
   pack): the same team is replaced by the pack's with its name, and the identical copies in the common library are
   cleaned when it is installed.

## What it knows about the project (`engine/src/architect/context.mjs`)

Before, it saw nothing of the project and built teams blind. Now it receives:

- **Integrations** (`projectIntegrations`): the ones the project's teams already use (`mcp:` of `team.yaml` and
  `.opensoma/equipos/*.yaml`). The sign-in ones (Notion) connect with the project's current access and go to the
  architect's step: that way it **reads the source** (the page the person pasted and its subpages). The teams it
  proposes can use them (`mcp:` of the team and of the role, e.g. the analyst that reads the specification); if it uses
  one the project does not have connected, the validation warns about it.
- **Context** (`projectContextLines`): `project.yaml`, the code map, the specifications, the installed packs with their
  specialty, each team with its packs and how it verifies, and the packs' ready-made teams that were not installed yet
  (if one fits, it recommends it instead of redoing it).
- **Reading the project**: it can read its files without modifying them (`readDirs` → `--add-dir` in Claude Code and
  Copilot) and use the `opensoma` MCP on it (`mapa`, `buscar`, `simbolos`, `spec_list`, `spec_read`, `memoria`).

## Several teams in one proposal

If the work has areas that are done in different sessions (e.g. a program with AI, integration, QA and security), the
architect leaves `equipos/<name>.yaml` (one per team) instead of `team.yaml`, with shared skills and rules.
`proposalTeamFiles` finds them; `validateProposal` checks each one (problems with the file in front) and that they do
not repeat names; `applyProposalAsPack` (and `applyProposal`, the install without a pack the rehearsal uses) installs
them all (with "as default", the first one) and keeps the first comment line of each one (the one that says what it is
for).

## Verified technologies

If a skill names a library, service or API, the architect has to verify on the web how it is used today (package,
classes, version, requirements) before writing it, ask the agent to confirm it in the installed version, and leave in
PROPUESTA.md what it verified and where from. What it could not verify goes as "confirmar" (to confirm). Its step runs
with web search enabled (`webSearch` → `--search` in Codex; Claude Code has it by default).

## Rehearsal before showing it (`engine/src/architect/rehearse.mjs`)

When the proposal passes validation, opensoma **installs and compiles it in a copy** of the project (library, packs,
teams and `project.yaml`; without the code), as "Instalar" would, and checks:

- that it compiles with the packs and teams already there (the build's new warnings are shown);
- that each new team receives **its** skills: if one is named like another in the project or in a pack, the team would
  receive the other one without warning (the validation also compares with the packs' skills);
- that it does not change what is generated for the teams that already existed.

What it finds goes back to the architect like any other problem. The real project is not touched (about 5 s with a
project with the java pack).

## Time and retries

An architect step is cut if it goes **20 minutes without any activity** (hung: it moves on to the next tool) or, as a
cap, at **2 hours** (a large program, with several teams and a long source, takes more than half an hour of real
work). If it's cut by time with the proposal already written, **it's not lost**: opensoma reviews what it left and, if
something is missing, sends it back. And **Reintentar** (Retry) on a proposal that already has its teams doesn't start
from scratch: if it's complete, it's only reviewed and rehearsed (without calling the AI again); if it has problems,
it starts by fixing them. A second tap on Reintentar while it already started isn't an error.

## Save as pack (`engine/src/architect/export-pack.mjs`)

**Guardar como pack** (Save as pack; in the proposal, before or after installing it) builds a pack with the format of
the packs that are imported: each role becomes a pack agent (`<pack>-<role>`) with its instructions; its skills and
rules reach it through `agent-bindings.json`; the roles carry the pack's specialty (`area`) so they do not mix with
others; and it also brings the project's skills and rules the proposal reuses. It stays in `.opensoma/packs/<name>/`
(what Equipos edits) with `<name>-v<version>.zip` next to it, ready to import in another project. Inside opensoma you
can **choose the folder** for the `.zip` (`zipDir`, with the system dialog; it's remembered for next time); the pack
still stays in the project.

## Where each thing stays

- `.opensoma/propuestas/<id>/`: the proposal (team.yaml or equipos/, skills/, rules/, PROPUESTA.md, MANUAL.md), its status
  (`estado.json`), the architect's activity (`actividad.jsonl`) and the steps (`.pasos/`).
- The architect's knowledge is content, not logic (the engine still knows nothing about anyone's business), and it is
  in two parts:
  - **Its system prompt**, `engine/src/architect/instructions.md`: who it is, whom it works for (someone who does not
    know how to build agents), what it has to know about opensoma, **its six-step method** and the rules that are never
    broken.
  - **Its six skills**, in `engine/src/architect/skills/<name>/SKILL.md` (`ARCHITECT_SKILLS`), one per step of the
    method; opensoma gives them to it like to any agent (each tool loads them its own way):
    `opensoma-entender-el-pedido` (read what there is and build the job sheet; what is missing is assumed and noted),
    `opensoma-disenar-el-equipo` (from the steps to the agents, the stages, who hands out the work, each task's route,
    who reviews, where the person approves, the tools), `opensoma-escribir-agentes` (each one's instructions, in six
    parts, and what does not go there because opensoma adds it), `opensoma-escribir-skills-y-reglas` (what goes where,
    how each is written, verifying technologies), `opensoma-formato-del-equipo` (the team file field by field and what
    opensoma checks) and `opensoma-propuesta-para-la-persona` (the explanation, without jargon). Each one closes with
    its checklist.
  To improve the proposals, those files are improved; if what opensoma accepts changes, `opensoma-formato-del-equipo`
  is updated in the same change.
- Internal runner: `team propose <id>` runs the architect on a proposal (the panel creates it and launches it).

## Next stages

- Interview: have the architect ask questions before proposing.
- Continuous improvement: after each run, propose adjustments according to how the team did.
