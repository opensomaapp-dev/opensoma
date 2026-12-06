# 03 · Teams and `team.yaml`

A team is described in YAML, **only once and without depending on any tool**. opensoma validates it
([`src/team/spec.mjs`](../../../engine/src/team/spec.mjs)) and compiles it into each tool's native files
([`src/team/adapters.mjs`](../../../engine/src/team/adapters.mjs), see [04](04-tool-adapters.md)).

## Commented example

```yaml
version: 1
name: Backend Java
board: opensoma                # the native board (only valid value)
packs: [java]                  # which packs it takes its content from (without this: from all the installed ones)

roles:                         # a map: role id → configuration
  tech-lead:
    tool: claude-code          # claude-code | codex | cursor | opencode | kiro | copilot | a catalog one (gemini, qwen, kilocode…)
    model: opus                # optional; "auto" where the tool supports it; "ollama/<model>" = local
    base: tech-lead            # inherits the library's base agent (prompt + skills + rules)
    stage: plan                # plan | task | close | publish (if missing, it is deduced from the flow)
    enabled: false             # disabled: it stays in the team but does not work (the flow reconnects without it)
    produces: [tasks]
    access: read-only          # read-only | write
    prompt: |
      Partí la orden en tareas chicas…
  dev-backend:
    tool: codex
    fallback: [claude-code, opencode]   # if Codex runs out of usage or of session
    area: backend              # only skills from packs of that specialty reach it
    stage: task                # does the tasks whoever plans assigns to it (no flag needed)
    access: write
    replicas: 2                # up to 2 tasks in parallel with this role (from 1 to 8)
    # when_needed: true        # (on a reviewer) reviews only the tasks whoever plans marked for it, not all of them
    skills: [spring-boot]
    rules: [java-style]
    templates: [adr]
    mcp: [context7]
  reviewer:
    tool: cursor
    model: auto
    access: read-only

flow:
  - tech-lead -> dev-backend
  - dev-backend -> reviewer
  - { "reviewer -> dev-backend": { when: changes_requested } }

gates:
  - after: tech-lead           # wait for the person's approval after the tech lead
  - after: reviewer            # also valid between delivery roles (stage: publish)

limits:
  max_cost_usd: 5            # accepted for compatibility, but it no longer stops anything (max_steps and the project front's cap do)
  max_attempts_per_task: 3
  max_parallel: 3
  max_steps: 150
  max_tokens: 30000000       # the session's usage cap, in tokens; on reaching it the session stops (without it: no cap)
  review_other_tool: true    # whoever reviews a task uses a different tool than whoever did it, if it has another
  idle_minutes: 10
  step_minutes: 30           # a step's cap (otherwise: 30); past it, the same tool continues once and then another one
  ask_person: true

mcp:
  context7: { command: npx, args: ["-y", "@upstash/context7-mcp"] }
  notion:   { url: "https://mcp.notion.com/mcp", auth: oauth }
  github:   { command: npx, args: [...], env: { GITHUB_TOKEN: "${GITHUB_TOKEN}" } }

verify: { command: "mvn -q test", timeout_min: 15 }
failover: auto                 # auto: continue with another tool | off: wait
versioning: git                # git | carpeta
workspace: project             # project | worktrees
run_branch: true               # each session on its feature/<id> branch
ollama: { url: "http://localhost:11434", model: qwen3:8b }   # optional
```

Rules `normalizeTeam` validates (the errors come out together in a `TeamSpecError`):

- `version: 1`, `name` mandatory, `roles` is a map `id → configuration` with kebab-case ids (`persona` is reserved),
  `tool` within `TOOLS` (the six with their own adapter, `ollama` and the catalog ones that can run steps), `replicas`
  between 1 and 8.
- Everything a role `consumes` has to be `produces` by another role.
- `flow` accepts `"a -> b"` or `{ "a -> b": { when: <condition> } }`; the roles have to exist.
- `mcp:` names in lowercase; each server has `command` **or** `url`, not both.
- Secrets are written as `${VARIABLE}`: never the value (see [11](11-security-and-secrets.md)).
- `tool: ollama` is the old format: it is converted to OpenCode with `model: ollama/<model>`.
- An MCP server's `auth`: `oauth` (login from **Integraciones → Conectar**, Integrations → Connect) or `tool` (each tool
  signs in on its own, e.g. Figma); only for servers with `url`. It also accepts `headers`.
- Role: on screen there is no base agent and no inheritance: each agent has its instructions (`prompt`) and its skills, rules and templates. When opening a role with `base:` the panel copies that pack agent's instructions and what the pack assigns, and on save it writes everything into the role, without `base:` and with `inherit: false` (`draftFromEditor`, `fromPack` and `packAssigned` in `panel/src/lib/team-draft.ts`). The engine still understands `base:` and `inherit` (the packs' teams and older ones): `base:` adds that agent's instructions and, without `inherit: false`, what the pack assigns. If the role's instructions start with a heading (`# …`), they go as is into the generated agent. `description` is optional; without
  `access`, it is `write` if it produces `code` and `read-only` otherwise.
- When saving from the app, the way back of a role that reviews another (`{ "a -> b": { when: changes_requested } }`) is also kept between planning and closing roles (in `draftToYaml`), like the one from the Scrum Master to the Product Owner in the scrum team. It used to be lost, and the reviewer could only ask (a consultation changes nothing): it ended up asking the person to apply the changes.
- `verify` and `ollama` also accept a plain text (`verify: "mvn -q test"`, `ollama: "http://localhost:11434"`).

## Several teams in a project ([`src/team/build.mjs`](../../../engine/src/team/build.mjs))

| Where | What |
|-------|-----|
| `team.yaml` (project root) | The **default** team |
| `.opensoma/equipos/<name>.yaml` | The other installed teams |

Functions:

- `listTeams(projectRoot)` → all of them: the default first and then the others by name.
- `loadTeam(projectRoot, name?)` → loads and normalizes. In the **non-default** teams each role receives
  `agentKey: team-<team>-<role>`, so their agents do not overwrite the default's (`team-<role>`).
  `render.mjs → agentName(role) = role.agentKey ?? "team-" + role.id`.
- `installTeam(projectRoot, yamlText, { asDefault })` → saves a new one without replacing anyone (if the name already
  exists, it adds `-2`, `-3`…; if the project had no team, it becomes the default). "Build with AI"
  (`engine/src/architect/`) and the packs' ready-made teams (`installPackTeam`) use it. Importing a shared team
  (`share.mjs → importTeam`) is different: it replaces the default and leaves the previous one in
  `.opensoma/team.backup-<date>.yaml`.
- `setDefaultTeam`, `removeTeam` → the panel does not let you change the default while a session works (409).
- `loadRunTeam(projectRoot, state)` → a session's team with the tool or model changes made only for it
  (`runRoleOverrides` reads them from `.opensoma/runs/<id>/roles.json`; `applyRoleOverrides` applies them without
  touching `team.yaml`). When it is resumed, `buildTeam` receives them in `runOverrides` to compile the new tool's agent.
- `buildTeam(projectRoot)` compiles **all** the teams and writes `.opensoma/team.lock.json` with what was generated.

## Compile the team (`buildTeam`)

The app does it when saving the team (Build team → Save and generate agents), when importing or editing a pack, when
installing, choosing or removing a team, when saving a template, when installing a Build with AI proposal, when resuming
a session and before each session (the internal runner, `preflight`).

```
team.yaml ─▶ normalizeTeam ─▶ compileTeam(team, ctx) ─▶ { files, merges, warnings } ─▶ disk
```

- `ctx` (from `projectContext`) gives access to the library: `baseBody(agent)`, `skillContent(skill)`,
  `skillFiles(skill)`, `libraryRel()`, rules, templates and the packs' *training bindings*.
- `resolveRole(role, ctx)` gathers the role's content + what is inherited from `base` + what the packs assign to that
  agent (if `inherit` is not `false`) and warns about what is missing.
- `renderRoleInstructions(team, role, …)` builds the role's instructions Markdown: its place in the team, whom it talks
  to, the `RESULTADO` protocol, skills with their checklist, rules and templates.
- `files`: files to write whole (they carry the `GENERATED_MARK`).
- **What does not match stops nothing.** If a file to generate already exists and is not in `team.lock.json` (another
  version of opensoma wrote it, or something foreign) or was edited after generating it, `buildTeam` saves a copy in
  `.opensoma/respaldo/<date>/<path>` and generates it again (`result.backedUp`, `result.backupDir`). The same with a
  generated file that no longer applies and was edited (copy and delete) and with a broken shared JSON (copy and build
  again). That way the app and the sessions are never stopped by "team build tiene conflictos" (team build has
  conflicts). With `backupConflicts: false` it shows the conflict and touches nothing (with `force`, it overwrites
  without a copy).
- **One build at a time.** The panel, opensoma and the session can build the team at the same time (for example, when
  opensoma updates the panel just while a session starts). Without order, the one that finishes last writes the record
  without what the other noted and the next session sees agents "que no generó opensoma" (that opensoma did not
  generate). `acquireBuildLock` uses `.opensoma/build.lock` (with the PID): the others wait; a lock from a process that
  no longer exists, from the same process or older than 3 minutes is taken; if it is not released in 60 s, it
  continues anyway. The record is written to a temporary file and renamed, so a cut does not leave it broken.
- `merges`: changes to files that also belong to the person (`opencode.json`, `.mcp.json`, `.cursor/mcp.json` and the
  MCP file of each catalog tool, e.g. `.gemini/settings.json`): a function is applied on the existing JSON instead of
  replacing it.
- `SOMA_GITIGNORE` / `ensureGitignore`: what belongs to opensoma and to the agents and does not go to the repository.
  It is noted in `.git/info/exclude` (local, never pushed), not in the `.gitignore`; if the `.gitignore` had the block
  from earlier versions, it is removed.

## Create, validate and share

All from the app: Build team (creates and edits `team.yaml`; validates when saving), Build with AI, the packs' teams
and Export / Import team (`share.mjs`).
