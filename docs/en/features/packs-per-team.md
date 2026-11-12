# Packs per team (so they do not mix)

In the same project you can have several packs installed (the backend one and the front one; a legal one and a
marketing one) and several teams. Each team uses **its** packs: its roles receive base agents, skills, rules and
templates only from those packs, even if the others are installed.

## How it is chosen

- **Equipo → Armar equipo → "Packs de este equipo"** (Team → Build team → "This team's packs"): tick that team's packs
  and **Guardar** (Save).
- In `team.yaml` it looks like this: `packs: [java]`.
- Without choosing any, the team receives what **all** the installed packs bring (as before).

## What opensoma does on its own

- **A team that comes from a pack** (its "ready-made teams") stays tied to that pack.
- **When a new pack is installed**, the teams that did not state their packs keep the ones that were already there.
  That way your backend team does not start receiving the front pack's content without you deciding it. To add the new
  pack to a team, tick it in "Packs de este equipo".
- **Each pack keeps its files apart** (`.opensoma/library/packs/<pack>/`): two packs can bring different `tech-lead`
  agents, `code-review` skills or `stack.md` rules without overwriting each other.
- **If two packs have a skill with the same name**, in each tool's folders (`.claude/skills`, `.github/skills`…) it is
  installed with the pack's name in front: `java--code-review` and `front--code-review`. Each agent receives its own.
  If it does not clash with another, it keeps its name.
- **Old projects** (the packs were mixed in the library): they sort themselves out the next time the team is
  regenerated. Each pack moves to its folder and in the common library only what is yours stays: what you created by
  hand or changed.

## With chained sessions

Combined with [chained sessions](chained-sessions.md): the backend team's session works with the backend pack, and the
front team's session, which starts from what the backend did, works with the front pack.
