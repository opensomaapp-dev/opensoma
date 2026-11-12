# Proposal: the gatekeeper (the tools' hooks)

> **Status: proposal, not implemented.** Researched in November 2026 to pick it up later. There is no code; if it is
> implemented, this document moves to describing what was done.

## The idea

Today opensoma controls the agents **from outside**: it reads what each tool prints (`parse*`, `*Activity` in
`src/run/runners.mjs`), it asks them in the prompt to respect the rules, and the console guard
(`src/run/console-guard.mjs`) cuts the step **after** windows were opened.

Almost all AI tools have **hooks**: points where the tool itself runs a program of ours before and after each action.
The **gatekeeper** would be that program: a single one from opensoma (`node`, lightweight) that the tool consults at
four moments.

| Moment | What the gatekeeper does |
|---|---|
| Before an action (read, write, run a command) | Lets it through, stops it with a reason that goes back to the agent, or adds a warning to it |
| After an action | Notes what happened (same format for all the tools) |
| When the agent says «I finished» | Checks what the role requires; if something is missing, the agent continues |
| Something delicate | It can ask the person (panel or phone) |

It is an **optional extra layer**: the engine keeps working the same in the tools without hooks or where they fail.

## It has to be agnostic

The rules do not talk about code; they are written in the team in terms of any area:

- «this role only writes in these folders»;
- «this role does not run commands» (a legal or marketing writer);
- «before finishing, verify X» (tests in software, the report in legal, the deliverable in marketing).

Each tool names the same action differently (`Bash`, `execute_bash`, `run_command`, `exec`, `shell`): a **translator
per tool** is needed, like the adapters in `src/team/adapters.mjs`.

## Which tools support it (researched in November 2026)

| Family | Tools | How |
|---|---|---|
| **A. External script with JSON** (Claude Code's model; almost all stop with exit code 2) | Claude Code, Codex, Copilot, Gemini, Qwen Code, Droid, Qoder, CodeBuddy, Auggie, Devin, Grok, Kiro, Kimi, Junie, Antigravity, Goose, Mistral Vibe (`hooks.toml`), Crush (only «before») | The project's or the user's hooks file |
| A, with caveats | Cursor (in headless mode only some events work), Cline (**does not work on Windows**), OpenClaude (probable, undocumented) | — |
| **B. JS/TS plugin** | OpenCode, Kilo Code, MiMo, Ollama (through OpenCode), pi, oh-my-pi, Amp | `tool.execute.before` or `on("tool_call")` |
| **C. Python plugin** | Hermes | `register_hook("pre_tool_call")` |
| **Without useful hooks** | Continue (it has none; CLI in alpha), Rovo Dev (only notices, it neither stops nor receives data) | They stay with today's control |

Each one's documentation: [Claude Code](https://code.claude.com/docs/en/hooks),
[Codex](https://developers.openai.com/codex/hooks), [Kiro](https://kiro.dev/docs/cli/hooks/),
[Copilot](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-hooks-reference),
[Gemini](https://geminicli.com/docs/hooks/), [Qwen](https://qwenlm.github.io/qwen-code-docs/en/users/features/hooks/),
[Droid](https://docs.factory.ai/reference/hooks-reference), [Qoder](https://docs.qoder.com/en/cli/hooks),
[Auggie](https://docs.augmentcode.com/cli/hooks), [Devin](https://docs.devin.ai/cli/extensibility/hooks/lifecycle-hooks),
[Grok](https://docs.x.ai/build/features/hooks), [Kimi](https://www.kimi.com/code/docs/en/kimi-code-cli/customization/hooks.html),
[Junie](https://junie.jetbrains.com/docs/junie-cli-hooks.html), [Antigravity](https://antigravity.google/docs/hooks?tab=cli),
[Mistral Vibe](https://docs.mistral.ai/vibe/code/cli/hooks), [Crush](https://next-docs.charm.land/crush/configuration/hooks.html),
[Cline](https://docs.cline.bot/customization/hooks), [OpenCode](https://opencode.ai/docs/fr/plugins),
[Kilo](https://kilo.ai/docs/automate/extending/plugins),
[Hermes](https://hermes-agent.nousresearch.com/docs/developer-guide/observer-hooks).

## Benefits (on problems that already happened)

1. **Console windows that froze the PC**: the gatekeeper sees the command **before** (`start`, `docker run` without
   `-d`, Maven without batch mode) and stops it with the reason, instead of cutting the step afterwards.
2. **«I finished» without the delivery**: it does not let the role finish if what it has to deliver is missing.
3. **Token saving**: it warns when the agent rereads a big file it already read or that is in the map.
4. **Secrets**: that no agent reads `.env` or key files becomes always enforced (rule 2 of AGENTS.md).
5. **Parallel devs**: each one writes only in its task's files → fewer clashes when joining branches.
6. **Exact Office, console and observability**: the activity comes from the tool, the same in all, instead of guessing
   it from its output.

## Drawbacks

1. **Slower**: each action waits for the gatekeeper (~50–100 ms on Windows); a 300-action step adds 15–30 s.
2. **It can block an agent** with a badly thought-out rule (worse with «do not finish until…»: a loop). Solution: after
   3 rejections it lets it through and notifies the person.
3. **It is not the same in all of them**: some have no hooks; Kimi and Grok **let it through if the hook fails or is
   slow**; Gemini, Codex, Antigravity, Grok, Junie and Mistral **ignore or ask to approve** new project hooks (it has
   to be tested how they behave without an interface). That is why it **does not replace** today's control, it
   complements it. The panel would have to show which tool has a gatekeeper.
4. **Maintenance**: the formats change often (Codex changed them in April 2026; Kiro has two formats coexisting in its
   CLI 3). Every so often a translator has to be adjusted, like the adapters.
5. **Harder to understand what happened**: each of the gatekeeper's decisions has to be seen in the session's console.
6. **Something more to configure**: good default rules are needed.

## Care when implementing it

- **Nothing of opensoma in the repo** (rule 6): the project's hooks files are generated and excluded in
  `.git/info/exclude`, like the MCP ones; even better, pass them per step when launching (Claude accepts a configuration
  file on the command line; Codex `-c`, to be tested).
- Where they can only be set at user level (Junie), the gatekeeper **does nothing outside an opensoma session** (it
  knows through an environment variable the engine sets), so as not to interfere with the personal use of the tool.
- Processes: `spawn` with `windowsHide`, no PowerShell (it is slow to start).

## Suggested plan

1. **Only observe**: the gatekeeper notes and does not stop. Without risk; it shows what the agents do in real sessions.
2. **Three fixed rules** that work for any team: secrets, console windows, do not finish without the delivery.
3. **Rules per role** in the team, with default values.

Start with the most used tools (Claude Code, Codex, Kiro, Kilo Code) and extend by family: A (almost free with the
translator done) → B (a JS plugin) → the rest. Do not force it on Continue, Rovo Dev or Cline on Windows.

**It touches the session engine** (adapters and each tool's launch).
