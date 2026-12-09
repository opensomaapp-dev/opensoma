# 04 · Tool adapters

opensoma does not talk to models: **it drives command-line tools** (Claude Code, Codex, Cursor, OpenCode, Kiro, GitHub
Copilot). Each one has its own agent format, its way of receiving MCP servers, its flags to run without anyone
approving and its own output format. The **adapter** is the code that translates between opensoma's common model and
that tool.

## The two halves of an adapter

| Half | File | When it runs | What it does |
|-------|---------|--------------|----------|
| **Compilation** | [`src/team/adapters.mjs`](../../../engine/src/team/adapters.mjs) | When saving the team, when importing a pack and before each session | Writes the agents, skills and MCP in the tool's own folder |
| **Execution** | [`src/run/runners.mjs`](../../../engine/src/run/runners.mjs) | On each step of a session, chat or console | Finds the executable, builds the arguments, launches it and reads its output |

```
team.yaml ──compileTeam──▶ compile<Tool>(team, ctx, files, merges)  ──▶ .<tool>/agents/team-<role>.*
                                                                         .<tool>/skills/<skill>/SKILL.md
                                                                         the tool's MCP config

engine step ──runStep(step)──▶ EXECUTABLES[tool]()      → executable's path
                               BUILDERS[tool](step, msg) → { args, parse, activity, env? }
                               exec(exe, args)           → stdout, one JSON per line
                               activity(ev)              → live view
                               parse(stdout)             → { text, costUsd, isError, error, credits? }
```

## Today's tools

| Id | Executable | Team agents | Skills | The step's MCP | Output that is read | Session to resume |
|----|-----------|--------------------|--------|--------------|-------------------|---------------------|
| `claude-code` | `claude` | `.claude/agents/team-<role>.md` | `.claude/skills/` | `--mcp-config <step>/claude-mcp.json --strict-mcp-config` | `--output-format stream-json --verbose` | `--session-id` chosen in advance / `--resume` |
| `codex` | `codex` | `.codex/agents/` (no `--agent`: the step says where to read it) | `.agents/skills/` | `-c mcp_servers.<n>=…` (inline TOML) | `exec --json` | `exec resume <id>` |
| `cursor` | `cursor-agent` / `agent` | `.cursor/agents/` (+ `.cursor/mcp.json`) | `.cursor/skills/` | the step's plugin `--plugin-dir` with `mcp.json` | `-p --output-format stream-json` | `--resume` |
| `opencode` | `opencode` | `.opencode/agents/` + `opencode.json` | `.opencode/skills/` | `opencode.json` (merge) | `run --format json` | `--session` |
| `kiro` | `kiro-cli` | `.kiro/agents/team-<role>.json` (prompt, tools and MCP inside) | `.kiro/skills/` | inside the agent | `chat --no-interactive --output-format stream-json` | `--resume-id` |
| `copilot` | `copilot` | `.github/agents/team-<role>.agent.md` | `.github/skills/` | `--additional-mcp-config @<step>/copilot-mcp.json` | `-p --output-format json` | `--session-id` chosen in advance / `--resume` |
| `ollama` | (OpenCode) | OpenCode's | | | same as OpenCode, cost 0 | `--session` |

`ollama` is not a separate tool: it is OpenCode (or Codex / Claude Code) with `model: ollama/<model>`
(`LOCAL_MODEL_TOOLS`). For Claude Code, `ANTHROPIC_BASE_URL` is pointed at the Ollama server (experimental).

### How each role's permissions are respected

| Tool | `access: write` | `access: read-only` |
|-------------|-----------------|---------------------|
| Claude Code | `--dangerously-skip-permissions` (inside the worktree) | `--allowedTools Read,Glob,Grep,mcp__<board>` |
| Codex | `--sandbox workspace-write` + `network_access=true`, `approval_policy="never"`; **delivery roles** (`stage: publish`, the step brings `delivery: true`) and **roles that use containers** (Docker, Podman, Kubernetes: the step brings `hostAccess: true`, see `needsHostAccess` in `engine.mjs`): `--sandbox danger-full-access` (`codexSandboxArgs`) | `--sandbox read-only` |
| Cursor | `--force` | `--force --mode ask` |
| OpenCode | `--auto` | without `--auto` |
| Kiro | tools `read, write, shell` in the agent | tool `read` |
| Copilot | `--allow-all-tools` | `--allow-all-tools --deny-tool shell --deny-tool write` |

Why Codex's delivery goes without a sandbox: with the project in a subfolder of the repository, the sandbox does not
let it write `.git` (`FETCH_HEAD: Permission denied`), and on Windows it does not let git open its channels either
(`couldn't create signal pipe, Win32 error 5`): without that there is no fetch, commit or push. It is the same
permission level the write roles already have in Claude Code and Cursor, and only for the delivery roles (the step
receives `delivery: true`). The same happens with containers: the sandbox does not let it reach the Docker daemon, so a
write role that needs them (`hostAccess`) also runs without a sandbox.

There is always the **board** (MCP server `opensoma mcp`) plus the `mcp:` servers assigned to the role, and nothing
else.

**Integrations with login (OAuth) in each tool** — verified with real Notion (read-only search, `access: read-only`
role), along the same path as a session (`buildTeam` + `runStep`):

| Tool | How it receives the access | Result |
|-------------|-----------------------|-----------|
| Claude Code | The step's `--mcp-config`, header `Bearer ${OPENSOMA_OAUTH_<N>}`; in read-only `--allowedTools` includes `mcp__<name>` (`claudeReadOnlyTools`) | ✅ |
| Codex | `-c mcp_servers.<n>={ url, bearer_token_env_var }` | ✅ |
| Cursor | the step's plugin (`--plugin-dir`), `${env:…}`; a different address if a Cursor plugin uses the same one | ✅ |
| OpenCode (and Ollama) | `opencode.json` with `{env:…}` | ✅ |
| Kiro | inside the agent `.kiro/agents/team-<role>.json` | ✅ |
| GitHub Copilot | the step's `--additional-mcp-config` | ✅ |

To repeat the test, the token goes **only** in the process's environment (as in the engine) and is never printed.
Watch out: if Cursor is launched from Git Bash, Cursor's global hooks that other applications install can run with
bash and block its tools; from opensoma (or PowerShell) it does not happen.

**Cursor and its plugins:** Cursor merges remote MCP servers **by address**. If the person has a Cursor plugin for the
same service installed (for example "Notion Workspace", with `https://mcp.notion.com/mcp` and without opensoma's
access), Cursor discards opensoma's and the agent sees the service "unauthenticated". That is why `cursorServer` checks
`~/.cursor/plugins/**/mcp.json` (`cursorPluginUrls`) and, if the address matches, adds `?cliente=opensoma` to it
(`distinctFromCursorPlugins`; the server ignores it). The prompt tells the agent to use `plugin-opensoma-<name>`.

## Contracts

### Compilation

```js
// src/team/adapters.mjs
function compileMyTool(team, ctx, files, merges) {
  const skillsNeeded = new Set();
  for (const role of rolesFor(team, "my-tool")) {               // roles that use it (also as fallback)
    const { skills, rules, templates } = resolveRole(role, ctx); // its own + inherited + packs
    skills.forEach((s) => skillsNeeded.add(s));
    const body = renderRoleInstructions(team, role, {
      baseBody: baseOf(ctx, role),
      skillRef: (s) => `\`${s}\` (skill del proyecto: \`.my-tool/skills/${s}/SKILL.md\`)`,
      skills, skillChecklist: (s) => ctx.skillContent(s), templates, rules,
      libraryRel: ctx.libraryRel?.() ?? LIBRARY,
    });
    files.push({
      path: `.my-tool/agents/${agentName(role)}.md`,              // agentName respects agentKey (several teams)
      content: frontmatter({ name: agentName(role), description: roleDescription(team, role) },
                           `<!-- ${GENERATED_MARK} -->\n\n${body}`),
    });
  }
  for (const s of skillsNeeded) files.push({ path: `.my-tool/skills/${s}/SKILL.md`, content: ctx.skillContent(s) });
  // Files that also belong to the person: merge, not replace
  // merges.push({ path: "my-config.json", apply: (doc) => ({ ...doc, ... }) });
}
```

- `files`: `{ path, content }` relative to the project. They carry `GENERATED_MARK` and are noted in `team.lock.json`,
  so `buildTeam` knows they are its own. If a file already existed and opensoma did not generate it, or someone edited
  it afterwards, it saves a copy in `.opensoma/respaldo/` and generates it again (with `backupConflicts: false` it
  leaves it as a conflict; with `force` it overwrites without a copy). It deletes the ones that no longer apply.
- `merges`: `{ path, apply(doc) → doc | undefined }` over existing JSON.
- Secrets: never the value. The `${VAR}` references are translated to the tool's format (`envRef`: Claude `${VAR}`,
  OpenCode `{env:VAR}`, Cursor `${env:VAR}`). `auth: oauth` is resolved with `withOAuthHeader`.
- As fallback: `rolesFor` includes the roles whose chain (`toolChain`) contains the tool, with the automatic model (the
  chosen model belongs to the main tool).

### Execution

```js
// src/run/runners.mjs
const EXECUTABLES = {
  "my-tool": () => findExecutable("my-cli", [/* known installation paths */]),
};

const BUILDERS = {
  "my-tool": (step, message) => {
    const args = ["run", "--json", ...agentArgs(step)];               // --agent team-<role> if it is a role step
    if (step.access === "write") args.push("--yes");                  // without anyone approving
    if (step.model && step.model !== "auto") args.push("--model", step.model);
    if (step.resumeSession) args.push("--resume", step.resumeSession); // take control / give back
    args.push(message);                                               // short order: "Leé el archivo <prompt.md>…"
    return { args, parse: parseMyTool, activity: myToolActivity };
    // optional: env: { VARIABLE: "value" } only for this process
  },
};

/** full stdout → final answer. */
export function parseMyTool(stdout) {
  // { text, costUsd: number|null, isError: boolean, error?: string, credits?: number|null }
}

/** One JSON event from the output → live activity. */
export function myToolActivity(ev) {
  // [{ kind: "tool", text: "Edit src/App.java" }, { kind: "text", text: "Listo, ahora…" }]
}
```

What `step` receives is documented in `runners.mjs`'s `Step` typedef (tool, agent, roleId, prompt, promptFile, cwd,
boardRoot, model, access, delivery, budgetUsd, timeoutMs, idleMs, logFile, onActivity, images, readDirs, webSearch, mcp,
stepDir, onHandoff).

`runStep` **always** returns the same contract, whichever the tool:

```js
{ ok, text, costUsd, credits, sessionId, resumed, skillsRead, durationMs, exitCode, idle, timedOut, consoleStorm, error }
```

`sessionId`: the tool's session (to resume it); `resumed`: the step resumed an earlier session; `timedOut`: it was cut
by the time cap; `consoleStorm`: the console guard cut it.

Important rules:

- **The prompt goes in a file** (`prompt.md`) and the agent is given a short order that references it: on Windows the
  command line through `cmd.exe` is cut at 8191 characters.
- **One JSON line per event.** The live view, the session id (`sessionFrom`) and hang detection (`idleMs`) depend on
  the tool writing while it works. If it only has output at the end, the watchdog will cut it as "hung".
- **The final event.** If the tool signals with an event that it has delivered its answer (`result` in Claude Code
  and Cursor, `turn.completed` in Codex), add it to `FINAL_EVENT` in `runners.mjs`: after that event the step counts
  even if the program does not exit (opensoma waits 30 s and closes it), and it is not cut as hung.
- **No interaction.** No flag can leave the tool waiting for an approval: there is nobody to give it.
- **Never through a shell.** `exec` uses `spawn` with `windowsHide`; npm's `.cmd` files are launched with
  `spawn-safe.mjs`, which escapes each argument. Do not build commands by concatenating text.
- If the tool has no `--agent`, the step starts with `roleHint(step, ".my-tool/agents")` ("your role instructions are
  in…").

## Catalog and generic adapter

[`src/tools/catalog.mjs`](../../../engine/src/tools/catalog.mjs) lists **all** the agents opensoma supports (38: the
ones in the table above and Gemini CLI, Antigravity, Droid, Qwen Code, CodeBuddy, Qoder, OpenClaude, Amp, Auggie, Junie,
Cline, Goose, Crush, Kilo Code, Continue, Kimi, Mistral Vibe, Grok, Pi, oh-my-pi, Hermes, Devin, Rovo Dev, Codebuff,
Freebuff, Command Code, Autohand, MiMo, ZCode, DeepSeek, Muse). Each entry has name, company, color and letters (the
icon when there is no logo), executable, how it is installed (`installUnix` for macOS and Linux when the `install`
command is PowerShell's: when the catalog loads, outside Windows `install` already brings that one), documentation, how
to sign in and a note if there is something important (terms of use, plans). The engine, the panel
(`panel/src/lib/tools.ts`) and opensoma read it.

| `status` | What it means | Where it is used |
|----------|---------------|--------------|
| `verificado` (verified) | Tested in real sessions: the ones with their own adapter (table above) and, with the generic one, Kilo Code and Qoder | Everywhere |
| `experimental` | Described in the catalog according to its documentation, **not tested yet** in opensoma | A team's roles, chat, default agent, console |
| `consola` (console) | Without a documented mode to work without intervention | Only Consoles (interactive) |

The experimental ones are run by the **generic adapter**, which is built from each one's `headless` / `mcp`
description:

- Compilation (`compileGeneric` in `adapters.mjs`): each role's instructions in `.agents/opensoma/team-<role>.md`,
  skills in `.agents/skills/` and, if the tool reads MCP from a project file (`mcp.file`, e.g.
  `.gemini/settings.json`), the board and the integrations there. If it does not receive MCP, it warns in the roles
  that need it.
- Execution (`genericBuilder` in `runners.mjs`): `{prompt}` in its arguments with the role notice, the write or
  read-only flags (if it has no read-only mode, it is asked in the order), model, session to resume and the per-step MCP
  when it accepts it in Claude Code's format (`mcp.arg`). If the tool does not fill in the `{env:…}` references in a
  remote MCP's headers (Kilo 7.8: Notion was left without access and the agent did not see its tools), `mcp.contentEnv`
  names the configuration variable it reads (`KILO_CONFIG_CONTENT`; MiMo Code, another OpenCode variant,
  `MIMOCODE_CONFIG_CONTENT` with the project's `mimocode.json`): the role's remote ones go there with the key already
  filled in (`remoteMcpContent`), in the process's memory and never in a file. If it accepts neither a per-step file
  nor reads a project JSON, `mcp.env` + `format: "vibe"` builds the list of servers (board + the role's, keys filled
  in) in that process variable (`vibeMcpServers`, Mistral Vibe with `VIBE_MCP_SERVERS`). To test whether a tool sees an
  MCP: its `mcp list` in a temporary folder, or ask the agent which tools it has (more reliable: `agy mcp list` only
  shows the global ones and `qwen mcp list` marks the project's as "Pending approval", and both load them anyway when
  running the step).
- **Read-only with MCP:** many tools, in their "plan" mode, also reject MCP tools (with nobody to approve in
  non-interactive mode), and the role is left without a board. If the tool accepts a configuration only for that run,
  plan mode goes with the MCP's permission and nothing else (Antigravity: `--settings` with
  `permissions.allow: ["mcp(*)"]`). Otherwise, `readOnly: null`: automatic approval and the request in the order (Qwen
  Code —also its project MCP servers stay pending approval outside yolo—, Mistral Vibe, Qoder, Kilo).
- Reading (`parseGeneric`, `genericActivity`): looks for the answer in the most common fields (`result`, `response`,
  `text`…), joins the assistant's messages if needed (also if the output is an array with the whole conversation, like
  Mistral Vibe), or takes the output as is (`output: "text"`).
- The session (login) is handled by each tool: opensoma only knows whether it is installed.
- Account (optional, `account` in the catalog): which account it uses, to show it in opensoma. It comes from a loaded key
  (`secret`), from a command's output (`args` + `pattern`, e.g. `kilo profile`) or from a JSON without credentials
  (`file` + `key`). The ones with their own adapter return it in their session check (`*Login()` → `account`). The only
  exception to "do not touch credentials": Codex does not say the account, and the email and the plan are taken from
  the public part of the id_token in `~/.codex/auth.json` (`codexAccount`; the tokens are not used, stored or shown). If
  a tool does not say it (OpenCode, CodeBuddy), it is not shown. If the command is slow (Qoder: ~20 s in
  `qodercli status`), `timeoutMs` lengthens the wait and `cacheMinutes` remembers it for that long in
  `~/.opensoma/cuentas-lentas.json`, so as not to delay the tools screen every time.

**Adding a tool** = one entry in the catalog. That is enough for it to appear on opensoma's home screen, in Consoles and,
if it has `headless`, as a role's tool. Test it in a test folder: each step's log saves the exact command to adjust the
flags. When an experimental one is used seriously and needs something of its own (session check, usage reading,
fallback on an exhausted plan), it moves to its own adapter with the checklist below and its `status` to `verificado`.

## How to move a tool to its own adapter (checklist)

Example: `gemini` (Gemini CLI, experimental today). The concrete flags come from the tool's help (`gemini --help`):
**test them by hand in a test folder** before writing them. Take it out of `GENERIC_TOOL_IDS` by adding it to
`NATIVE_TOOL_IDS` in the catalog.

### 1. Engine (mandatory)

| # | File | What to add |
|---|---------|-------------|
| 1 | `src/team/spec.mjs` | The id in `TOOLS`; where it goes in `FAILOVER_ORDER`; if it accepts Ollama, in `LOCAL_MODEL_TOOLS` |
| 2 | `src/team/adapters.mjs` | `compileGemini(team, ctx, files, merges)` and its call in `compileTeam` (`if (tools.has("gemini")) …`) |
| 3 | `src/run/runners.mjs` | `EXECUTABLES.gemini`, `BUILDERS.gemini`, `parseGemini`, `geminiActivity`; `geminiLogin()` (does it have a session?) and add it in `usableTools()` |
| 4 | `src/run/git.mjs` → `TOOL_CONFIG_PATHS`, `src/run/engine.mjs` → `syncToolConfig` (`prepareWorktree` calls it; it has its own list of folders to copy) | The configuration folder (`.gemini`): it is copied to the worktrees and does not count as a "team change". `TOOL_CONFIG_PATHS` is the only list: from it comes what stays out of the commits, of the Changes tab (`revision.mjs`) and of the versions without git (`workspace/versions.mjs`) |
| 5 | `src/team/build.mjs` → `SOMA_GITIGNORE` | What is generated (`.gemini/agents/`, `.gemini/skills/`). The catalog's MCP files are added on their own. The test `engine/test/gitignore.test.mjs` (guard) compiles a team with all the tools and fails if any generated file does not end up in the `.gitignore` or gets into a commit. What was already committed is removed by `untrackSomaFiles` when each session starts |
| 6 | `src/run/doctor.mjs` | `NAMES`, `INSTALL_WINDOWS` and `INSTALL` (how it is installed; `INSTALL` overrides the command for macOS and Linux when the Windows one is a PowerShell one), `LOGIN` (`check` + `fix`), `COMMANDS`, `DOCS`; and in `src/runner/run.mjs` the preflight's installation text (`hints`) |
| 7 | `src/run/limits.mjs` | `LOGIN_HINT`; check that `LIMIT_TEXT` / `AUTH_TEXT` recognize its "out of usage" and "no session" messages (so the fallback works) |
| 8 | `src/lib/tool-models.mjs` | How to list its models (`listModels`) |
| 9 | `src/run/observability.mjs` | `TOOL_CAPABILITIES.gemini`, the branch in `extractConsumption` and `toolFromLog` (see [10](10-observability.md)) |
| 10 | `src/run/handoff.mjs` | `HANDOFF_TOOLS` and the case in `interactiveCommand` (interactive command that resumes the session) |
| 11 | `src/run/tool-chat.mjs` (`VERIFIED_CHAT_TOOLS`; `CHAT_TOOLS` and `TOOL_NAMES` come from it and from the catalog), `src/run/tool-console.mjs` (`LOGIN_TOOLS` and the case in `consoleCommand`), `src/lib/preferences.mjs` (`DEFAULT_AGENT_TOOLS`) | Direct chat, console and "default agent" |
| 12 | `src/run/usage.mjs` | Only if it reports how much of the plan is left |

### 2. Panel ([`panel/`](../../../panel))

| File | What |
|---------|-----|
| `src/types/run.ts` (`Tool`), `src/types/team.ts` (`ToolId`) | The id in the types (they accept any catalog id) |
| `src/lib/tools.ts` | Names, colors and letters from the catalog (no need to touch it) |
| `src/components/runs/run-parts.tsx` (`TOOL_CLASS`), `src/components/runs/ToolIcon.tsx` (`LOGOS`) | Label color and logo (without a logo: its letters) |
| `public/tools/gemini.svg` (and `-light/-dark` if it changes by theme) | Icon (see `public/tools/README.md`) |
| `src/components/team/TeamEditor.tsx` (`TOOLS`, `TOOL_NAMES`, installation, `FAILOVER_ORDER`), `ModelPicker.tsx`, `ToolsPage.tsx` | Team editor and tools page |
| `src/lib/fs/team-fs.ts` (`TOOL_IDS`), `src/lib/team-draft.ts` | Detection and team drafts |
| `src/app/api/agent-chats/route.ts`, `api/tools/models`, `api/tools/limits` | API validation |
| `src/components/observability/ObservabilityPage.tsx` | Name in observability |

### 3. opensoma and phone

| File | What |
|---------|-----|
| `desktop/main.cjs` → `TOOL_LOGOS`, `desktop/ui/tools/gemini.svg` | Logo on the home screen (name, company and status come from the catalog) |
| `desktop/lib/agents.mjs` | If the status/models need something special |
| `mobile/app/assets/tools/generate.mjs` (generates `gemini.png`, `tool-icons.ts` and `tool-catalog.ts` from `desktop/ui/tools` and the catalog); `theme.ts` only if you want your own design | Phone app |

### 4. Tests

Copy the style of `engine/test/kiro.test.mjs`, `test/codex.test.mjs` or `test/copilot.test.mjs`:

- `compileTeam` generates the expected files (agent, skills, MCP) for a write role and a read-only one.
- `BUILDERS` builds the right flags according to `access`, `model`, `resumeSession` (helpers are exported to test them).
- `parse*` and `*Activity` with **real outputs** (without secrets) written in the test itself, as in `kiro.test.mjs`.
- `extractConsumption("gemini", …)` in `test/observability.test.mjs`.

### 5. Real test

On a **copy** of the project (never the working one), open in opensoma: save the team with a role on the new tool,
**Revisar que esté todo listo** (Check that everything is ready) and a short session. Check `steps/NNN/output.log`:
the exact command and all the output are there.

### 6. If the tool has a sandbox (like Codex)

Some tools lock the agent in a "box" (sandbox) that only lets it write in the folder where it works. Codex does;
Claude Code and Cursor, in the roles that write, do not. If the new one has a sandbox, check this:

| What can fail | Why | What opensoma does with Codex |
|------------------|---------|-----------------------------|
| **Publishing** (fetch, commit, push, opening the PR) | The project is usually a **subfolder** of the repository (a monorepo: `servicios/usuarios`), and `.git` stays higher up, **outside** the box: `cannot open '.git/FETCH_HEAD': Permission denied`, `index.lock: Permission denied` | The **delivery** roles (`stage: publish`) run **without a sandbox**: the step brings `delivery: true` (the engine sets it) and `codexSandboxArgs` chooses `danger-full-access` |
| git on **Windows** | Even if `.git` is added to the box (`--add-dir`), Windows' sandbox does not let git open its internal channels: `couldn't create signal pipe, Win32 error 5` → no fetch or push | The same: the delivery goes without a sandbox. Adding `.git` is enough for a commit, not to publish |
| The **network** (Maven, npm, APIs) | Many sandboxes cut it by default | The write roles carry `sandbox_workspace_write.network_access=true` |
| Windows short paths (`C:\Users\PC-LAP~1\…`) | Windows' sandbox does not accept them | The real path is passed (`longPath`) |
| **npx** MCP servers (`npx -y @playwright/mcp…`) | Codex starts them inside its sandbox and npx cannot download the package: the role is left **without those tools, without an error** (tested on Windows with `npx`, `cmd /c npx` and `node npx-cli.js`) | `preinstalledNpx` (`src/lib/mcp-npx.mjs`): opensoma installs the package once in `~/.opensoma/mcp-npx` and passes it `node <bin>`. Fixed version: it is not reinstalled; without a version, every 7 days. Claude Code and Cursor work with `npx` |

Rules for the new tool:

1. **Use `step.delivery`** in its `BUILDERS`: the delivery roles need full git and network. Give them the same
   permission the write roles of Claude Code and Cursor already have; **the rest of the roles stay in their box**.
2. **A read-only delivery does not gain permissions** (`access: read-only` overrides `delivery`).
3. Write an exported function that builds the sandbox flags (like `codexSandboxArgs`) and test it in `engine/test/`.

**How to really test it** (what reproduced Codex's problem):

- Build a test repository with the project in a **subfolder** (`repo/services/svc`) and a local remote
  (`git init --bare`) to be able to push without touching GitHub.
- Put it **outside Windows' temporary folder** (for example in `C:\Workspaces\osm-prueba-…`) and delete it when done:
  Codex's sandbox lets it write in `%TEMP%`, so there everything "works" and the test is misleading.
- Run the tool from **PowerShell** (not Git Bash: some global hooks fail with bash) and ask it for `git fetch origin`, a
  `git commit --allow-empty` and `git push origin main`. Check in the remote whether the commit arrived.
- Test it with a normal write role's flags (it has to stay in its box) and with the delivery ones (it has to be able to
  publish).

## Shortcuts: find everything that has to be touched

All the tool lists use the same ids. Look for an existing one and repeat the pattern:

```bash
git grep -n "kiro" -- engine/src panel/src desktop mobile/app/src
```
