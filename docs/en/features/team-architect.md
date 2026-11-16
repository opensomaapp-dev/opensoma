# Team architect

It builds a complete team of agents (or several, if the work has different areas) from what the person tells: what
their company does and which process they want to automate. Meant for whoever does not know how to create agents,
skills and rules.

## How it is used

opensoma → **Equipo → Armar con IA** (Team → Build with AI; or **Primeros pasos → Armar con IA**, First steps → Build with
AI).

1. You tell about the company, the process end to end and, if you want, more context. You can paste the source's link
   (a Notion page, a board): the architect reads it.
2. The architect (an agent that runs in the tool you choose for that proposal or, if you do not choose, in your default
   agent; if that one has no session, in another that does) designs the team. It takes a few minutes and continues
   even if you close opensoma.
3. opensoma reviews the proposal (format, flow, skills and rules it uses, that it does not overwrite what the project
   already has) and sends the problems back to the architect to fix (up to 2 times).
4. You review the proposal: each team by stages, each role's instructions, the new skills and rules and the explanation
   (PROPUESTA.md). If something does not work for you, you **ask for changes** in your own words.
5. **Instalar** (Install): it installs it **as a project pack** (`applyProposalAsPack`): it saves it in
   `.opensoma/packs/<name>/` (with its `.zip`), imports it the same as an uploaded pack (the pack's library, bindings,
   the editable copy of **Proyecto → Packs**) and adds each team as one more team, tied to that pack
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
architect leaves `teams/<name>.yaml` (one per team) instead of `team.yaml`, with shared skills and rules.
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

## Save as pack (`engine/src/architect/export-pack.mjs`)

**Guardar como pack** (Save as pack; in the proposal, before or after installing it) builds a pack with the format of
the packs that are imported: each role becomes a pack agent (`<pack>-<role>`) with its instructions; its skills and
rules reach it through `agent-bindings.json`; the roles carry the pack's specialty (`area`) so they do not mix with
others; and it also brings the project's skills and rules the proposal reuses. It stays in `.opensoma/packs/<name>/`
(what Proyecto → Packs edits) with `<name>-v<version>.zip` next to it, ready to import in another project.

## Where each thing stays

- `.opensoma/propuestas/<id>/`: the proposal (team.yaml or teams/, skills/, rules/, PROPUESTA.md), its status
  (`estado.json`), the architect's activity (`actividad.jsonl`) and the steps (`.pasos/`).
- The architect's knowledge: `engine/src/architect/instructions.md`. It is content, not logic: the engine still knows
  nothing about anyone's business. To improve the proposals, that file is improved.
- Internal runner: `team propose <id>` runs the architect on a proposal (the panel creates it and launches it).

## Next stages

- Interview: have the architect ask questions before proposing.
- Continuous improvement: after each run, propose adjustments according to how the team did.
