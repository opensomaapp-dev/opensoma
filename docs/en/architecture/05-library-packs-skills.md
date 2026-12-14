# 05 · Library, packs and skills

The team's roles do not start from scratch: they inherit knowledge from the project's **library**. The library belongs
to opensoma, not to any tool; each tool receives in its folder only what its roles use (see
[04](04-tool-adapters.md)).

## The library: `.opensoma/library/`

Each pack keeps its content in `packs/<pack>/` and the root is left for what is common (framework and what is made by
hand). Each team uses its packs (`packs:` in team.yaml). See [features/packs-per-team.md](../features/packs-per-team.md).

```
.opensoma/library/
  packs/<pack>/{agents,skills,rules,templates,teams,requirements}/   each installed pack's content (does not mix with others)
  agents/<agent>.md               base agents (tech-lead, backend-engineer…): the prompt a role with base: inherits
  skills/<skill>/SKILL.md         a skill: when to use it + checklist (+ support files in the same folder)
  rules/<rule>.md                 rules (style, architecture, stack)
  templates/<id>.md               templates with {{NAME}} placeholders (pom.xml, Dockerfile, ADR…)
  teams/<team>.yaml               ready-made teams a pack brings
  training-bindings.json          which skills/rules each pack assigns to each base agent (and for which area)
```

- [`src/lib/library.mjs`](../../../engine/src/lib/library.mjs): `LIBRARY`, `libraryDir`, `libraryRel` and the migration of
  old projects (it used to live in `.opencode/`; `migrateLegacyLibrary` moves it on its own).
- [`src/lib/templates.mjs`](../../../engine/src/lib/templates.mjs): template format (frontmatter with `id`, `name`, `type`,
  `placeholders`, `skills` that use it and `agents` that always receive it).
- `projectContext(projectRoot, framework, { packs })` in [`src/team/build.mjs`](../../../engine/src/team/build.mjs) is the
  access door the adapters use, **per team**: it looks in the team's packs, then in the common part and (base agents)
  in the framework. `baseBody`, `skillContent`, `skillFiles`, `ruleContent`, `binding` (only its packs' assignments),
  `templates` (with their path), `skillId`, `packs`, `packAreas` (its packs' specialties), `globalRules` (the
  framework's rules active in the project: they reach every role), `libraryRel` and `opencodeInstructions`.
- [`src/lib/pack-library.mjs`](../../../engine/src/lib/pack-library.mjs): `installPackLibrary` (installs a pack in its folder
  and deletes the identical copies from the root), `migratePackLibraries` (old projects: takes each pack from its
  intact copy the panel keeps in `.opensoma/packs/<pack>/`), `installedPacks`, `dedupeCommon`. It never touches the
  framework's files.
- **Clashing skills:** if a name exists in more than one place (two packs, or a pack and the common part), the pack's
  one is installed as `<pack>--<skill>` (`PACK_SKILL_SEP`) and its `name:` is rewritten to match the folder.
- `pinTeamsToPacks`: when a new pack is installed, the teams without `packs:` keep the ones that were already there.
- `withPacks` / `listPackTeams`: a pack's ready-made teams are installed with `packs: [pack]`.

### A pack knows nothing about the project

A pack teaches a craft (how to analyse, build, review). **It carries no data of any project**: no component names,
folders, packages or the order of a plan. That comes from each session's specification, and what is missing is asked
before executing (see "Agent response protocol" in [the session engine](02-session-engine.md)). A pack's examples
have to be generic and marked as examples. A pack tailored to one project is useless for the next one, and with
several PCs it forces everyone to load the same thing on each.

### Project data a pack asks for (`requirements/*.json`)

It is for what **cannot** be in a specification and is needed no matter what before starting. If the data can come in
the specification, it does not go here: the form is asked on every PC and of every person.

A pack can declare data the project has to have in `project.yaml` before working (e.g. a backend one, its packages'
identity; a legal one, the jurisdiction): `{ title, why, note, fields: [{ path, label, help, example, pattern, reject,
startsWith }] }`. They are required **only of the teams that use that pack** (`projectIdentityProblem(root, { packs })`,
in the internal runner, the panel and the doctor). The panel asks for them with a form (Revisar que esté todo listo →
Completar, Check that everything is ready → Complete, or when launching an order): `projectRequirementsState` and
`saveProjectValues`, which writes in `project.yaml` without touching the rest or the comments and only accepts paths
some pack asks for ([`src/lib/project-identity.mjs`](../../../engine/src/lib/project-identity.mjs)). `label` and `help` are
what the person sees; without them the path is shown.

### How something reaches a role (`resolveRole`)

```
the role's skills (team.yaml)
  + the base agent's skills/rules/templates  (base: tech-lead)
  + what the packs assign to that agent      (training-bindings.json, if inherit ≠ false, filtered by area:)
  + those skills' templates
  + the framework's rules active in the project (globalRules)
= what is written in the role's agent and in its tool's skills folder
```

`area:` (backend, frontend…) keeps a role from receiving skills from packs of another specialty.

**On screen there is no base agent and no inheritance.** The above is what the engine understands (and what the
packs' teams bring). When a team is opened in **Equipos** (Teams), the panel copies its base agent's instructions
into each role and checks what the pack assigns, and on save it writes everything into the role (`prompt`, `skills`,
`rules`, `templates`), without `base:` and with `inherit: false`: each agent uses exactly what is checked (see
[03](03-teams-and-team-yaml.md)). That is why a new skill from an updated pack does not reach an already saved agent
by itself: the person checks it.

## The framework pack: `engine/pack/`

The only thing that travels inside opensoma: `PACK.json` (`framework` profile), `.opensoma/` (the library's common
part) and `templates/`. When preparing the project (`engine/src/runner/init.mjs`), `project.yaml.example` →
`project.yaml` and `AGENTS.template.md` → `AGENTS.md` are copied; `opencode.example.json` and
`agent-bindings.example.json` are only examples (the project's `opencode.json` is generated by the team compilation if
some role uses OpenCode). It can be replaced with the `OPENSOMA_PACK` variable (useful for testing). Agents, skills,
rules and teams arrive with the training packs.

## Training packs

A pack is a `.zip` or `.rar` with:

```
<pack>/
  PACK.json                    { name, profile, owner, area?, teams? … } (the order of teams decides which is installed on its own)
  agent-bindings.json          { area?, bindings: { <agent>: { skills[], rules?[] } } }: each agent, at least one skill
  agent-bindings.schema.json   schema of the previous one (optional)
  README.md
  .opensoma/         the pack's content (old packs bring it as .opencode/: they are accepted anyway)
    agents/          new base agents (it cannot redefine the framework's: AGENTS_IN_PACK_ERROR)
    skills/<skill>/SKILL.md  rules/  templates/  teams/  requirements/
  templates/         the pack's own (opencode.merge.json, examples): they are not copied to the project
```

**The content folder is `.opensoma/`.** It used to be `.opencode/` (opensoma was born on top of OpenCode; it had nothing
to do with that tool). Everything that reads a pack goes through `packContentDir(packRoot)`
([`src/lib/pack.mjs`](../../../engine/src/lib/pack.mjs)): it returns `.opensoma/` and, if the pack is an old one,
`.opencode/`. That way the packs that already exist are imported as they are, without redoing them. What opensoma
writes (export from the panel, Save as pack, the panel's copy when importing) always goes in the new format
(`PACK_CONTENT`; `upgradePackContent` renames an old copy's folder). The framework (`engine/pack/`) also uses
`.opensoma/`.

When it is installed, `agent-bindings.json` is registered in the library's `training-bindings.json`
(`applyTrainingBindings`). The pack's teams use `base:` and the pack's `area:`: a role from another area does not
receive those assignments.

Install a pack (`.zip` or `.rar`) — `installPackArchive`
([`engine/src/lib/pack-install.mjs`](../../../engine/src/lib/pack-install.mjs)); the panel has its importer with the same
contract (`packs-fs.ts`):

1. Extracts to a temporary folder (`pack-zip.mjs`).
2. When extracting, `pack-zip.mjs` checks that the file brings a pack (`PACK.json` + `.opensoma/`, or `.opencode/` in
   the old ones); then it checks that it does not redefine the framework's agents (`conflictingPackAgents`).
3. Ties to the earlier packs the teams that did not state theirs (`pinTeamsToPacks`), installs agents, skills, rules,
   templates and teams in `packs/<pack>/` (`installPackLibrary`), the rest of the pack at the root, and applies
   `training-bindings` (`pack-merge.mjs`).
4. If the pack brings `templates/opencode.merge.json` and the project has `opencode.json`, it merges it
   (`applyOpencodeMergePatch`), and notes the pack in `.opensoma/library/.opensoma-pack`.
5. If the project has no team and the pack brings one, it installs it (`installPackTeamIfMissing`).
6. Recompiles the team (`rebuildTeamIfPresent`): the generated agents carry the skills inside.
7. Adds to `project.yaml` the sections the pack asks to complete (`addPackProjectSections`) and warns about what is
   missing (`projectIdentityProblem`).

The panel keeps a copy of each imported pack in the project's
**`.opensoma/packs/<name>/`** (`panelPacksDir`; `SKILLFORGE_PACKS_ROOT` changes it), with the rest of opensoma's data,
so it can be exported to `.zip` (`zipPackDirectory`, always with `.opensoma/` inside). Code in
`panel/src/lib/fs/packs-fs.ts` and `app/api/packs/`.

**For the person there are no «packs»:** they have no screen of their own. A **team** is imported (**Equipos →
Importar equipo**, Teams → Import team: internally it is `importPack`, and the teams it brings get installed by
themselves) and what it knows —skills, rules and templates— is seen and edited in the blocks of **Equipos**
(`TeamKnowledge`, `/api/team/library`). When a skill or a rule that came from a pack is changed there,
`saveLibraryItem` also updates this copy, so what gets exported is up to date. New ones are created in the common
part of the library (`.opensoma/library/skills|rules`).

**A skill follows the agent skills standard:** a folder with its `SKILL.md` (a header with `name` and `description`,
and the instructions) and, when needed, more files next to it: `references/` (guides the agent opens when the topic
comes up), `assets/` (templates and data) and `scripts/`. The engine copies the whole folder to each tool
(`skillFiles` in `engine/src/team/build.mjs`; what counts as a text file is in `engine/src/team/skill-files.mjs`).
In **Equipos**, a skill's window shows and edits those files (**Archivos de la skill**, Skill files: add one, upload
them from the PC, change their name or content, remove them) and saves them together with the `SKILL.md`:
`saveLibraryItem` leaves the folder with the files that arrive (`syncSkillExtras`) and does the same in the pack's
copy. **Importar skill** (Import skill) brings a folder the person picks —one skill, or a folder with several— with
everything under each `SKILL.md` (`importSkills`, `POST /api/team/library`; `skillsInFolder` in
`panel/src/lib/skill-files.ts` recognizes the skills and skips the copies tools leave in hidden folders). If one
already exists, it asks before replacing it. File names are checked on the server (`skillFileProblem`): nothing
leaves the skill's folder.

> **Old projects:** that copy went in `packs/` at the project's root. `migratePanelPacks` moves it on its own to
> `.opensoma/packs/` (and puts the content in `.opensoma/`): the project preparation, a pack's installation, the team's
> compilation and the panel the first time it lists the packs call it. It only touches folders that are opensoma packs
> (`PACK.json` and its content): a `packs/` folder of the project's own stays as it is. If there is already a new copy,
> the old one is not touched (nothing is overwritten), and `packs/` is deleted only if it was left empty. While some
> copy is left unmoved, `packs/` stays excluded from git (`legacyPanelPacks` in `ensureGitignore`).

**Packs born in the project:** the architect (Build with AI) installs its proposal **as a project pack**
(`applyProposalAsPack`): it saves it in `.opensoma/packs/<name>/` with its `.zip` and imports it the same as an uploaded
pack. A proposal installed before that is converted with **Pasar a pack** (Turn into a pack). See
[features/team-architect.md](../features/team-architect.md).

## Measuring skills

`src/run/skill-read.mjs → skillsReadIn(stdout)` detects which `SKILL.md` the agent really opened on each step (it
stays in the result's `skillsRead`) and `skill-usage.mjs` accumulates it: it is useful to see whether a skill is used or
is unnecessary.
