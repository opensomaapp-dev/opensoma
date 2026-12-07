# 7. Troubleshooting

## General

| What happens | What to do |
|---|---|
| "is not recognized as a command" right after installing something | Close PowerShell and open it again. If it persists, the program's folder is not in the PATH (see document 1, step 1.6). |
| An installation script does not run ("running scripts is disabled") | `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` |
| You cannot delete or move a project folder ("it is in use") after closing opensoma | A session was left working in the background, or waiting for an answer from you: they keep going even if you close the app. Open opensoma, go into the project and stop the session under **Sesiones** (Sessions); or, when closing opensoma, choose **Detenerlas y salir** (stop them and quit) in the notice. A stopped session can be resumed. |
| opensoma opens but the project does not load | Look at the log: **Proyecto → Registro del panel** (Project → Panel log). If it says something is missing, reinstall opensoma with the installer. |
| The role that publishes (pr-publisher) cannot open the pull request | Check that the repo has a remote (`git remote -v`), that you can `git push` with your user and that `gh auth login` is done (`winget install --id GitHub.cli -e` if you do not have the GitHub CLI). Then **Retomar** (Resume). |
| "the project has uncommitted changes" when starting a run | The team needs to start from a clean state: commit or discard your changes (`git status` tells you which). |

## Before starting (opensoma checks it on its own)

| Message | What to do |
|---|---|
| "These roles have no tool available" | Install the one it names (document 3) or change that role's tool in **Equipos → Armar equipo** (Teams → Build team). |
| "<tool> is not available on this PC → works with <other>" | It is a warning: that role uses its fallback. If you want the original one, install it or sign in to it. |
| "they use Ollama models, but Ollama does not answer" | Open Ollama (Start menu). If it is another PC, see the Ollama section below. |
| "Ollama does not have model X" | Download it in **Armar equipo → Calidad y límites → Modelos de Ollama** (or with `ollama pull X`). |
| "X does not use tools in Ollama" | That model cannot read or write files: choose another (`qwen3:8b`, `qwen2.5-coder:7b`). |
| `NOTION_TOKEN` is missing or "connect Notion" | **Configuración → Integraciones → Notion → Conectar** (or enter the key in **Configuración → Claves**, Settings → Keys). |

## During the run

| What happens | What to do |
|---|---|
| "<tool> out of usage until HH:MM → continues <other>" | Normal: a plan ran out and the step continued with the fallback. Nothing is lost. |
| "<role>: … → continues with <tool> (the same model), which has been working well in this session" | **Rescue**: none of the role's tools could do it (failed, out of usage, no session, hung) and opensoma continued with one that already worked well in the session. The session does not stop. If you prefer another one for that role, use **Cambiar** (Change). |
| "<tool> could not handle this step" with "Model not found" or "model does not exist" | The model chosen for that role no longer exists (it happens with OpenRouter's free models, which get retired). The step continued with another tool; for the next sessions, **Cambiar** → choose another model. |
| "<tool> hung: N min without any activity, it was cut" | The tool gave no signs: opensoma cut it and the step continued with the fallback (or is retried). The time is changed in **Equipos → Editar equipo → Calidad y límites** (Teams → Edit team → Quality and limits), in **Minutos sin actividad** (Minutes without activity). |
| "<tool> took more than N min without finishing: it was cut" | It went past the per-step cap. For the rest of the session that role tries another tool first. The cap is in **Equipos → Editar equipo → Calidad y límites**, in **Minutos máximos por paso** (Maximum minutes per step). |
| "<tool> started opening console windows … it was cut" | It kept opening windows (usually a command the tool does not know how to run on Windows). It was cut so the PC does not freeze and the step continued with another one. If it happens again with the same role, change its tool. |
| "Huge output" in the activity | A command returned more than 100 KB to the agent (for example, a verification with all its logs). All of that is paid on every turn. Ask the role (or put it in its skill) to make the command show only the summary and the errors. It warns once per command in each session |
| "<task>: consumption far above normal" or "Session with very high consumption" | It already used 3 times what a task (or a session) of that team usually spends. It does not stop anything. It is almost always a fix or a verification that repeats: see **Observabilidad → Rendimiento → Tareas más caras** (Observability → Performance → Most expensive tasks) and the task's activity |
| "<role> kept requesting changes N times: continues with <tool> (more capable)" | A task kept going back and forth between the dev and the reviewer: opensoma moved it to a more capable tool to cut the back and forth. |
| "<tool> lost its session → continues in <other>" | That tool's sign-in expired. Sign in again (next section) and **Retomar** (Resume): from there it uses it again. |
| "review to resolve: N pending point(s) in PR #…" | The session starts from a PR with review comments: the team addresses them and, on delivery, the resolved threads are closed. |
| The tech lead ends with "nothing pending" and the session closes without tasks | Everything the specification asks for was already done. It only counts if what was done is from an earlier session (not the same one) and, with Notion, if it really read it. If something is missing, say it in the order or in the specification. |
| A Codex role says it could not use Docker ("permission denied" to the daemon or `dockerDesktopLinuxEngine`) | The Codex sandbox does not let it reach Docker. opensoma repeats that step without the sandbox, on its own; nothing to do. Teams whose verification uses Docker already run that way from the start. |
| "Unexpected server error … ref" from OpenCode or Kilo | It is an internal error of that tool; opensoma looks for the real cause in its log and shows that instead. If it still appears, update OpenCode/Kilo. |
| A tool's plan ran out and you have another account with quota | Sign in with that account and click **Ya tengo uso** (I have usage again): see [Switch accounts](10-switch-account.md). |
| "waiting for it to renew" | All the tools of that role ran out: the run continues on its own at the indicated time. You can stop it and resume it later. |
| An agent cannot go on (something has to be installed, a permission, signing in to a tool, a piece of data) | The session **does not stop**: you get a **question** (in the session → Consultas, in the Office and on the phone) with what is needed. Do it and answer what you did ("done, I installed it"): the agent goes on with your answer. |
| The run got **blocked** | It only happens if you stopped it, the spending cap was reached or the team is built to run with nobody. Look at the reason in the session (**Cómo seguir**, How to continue). Fix what it says (or change the agent/model) and **Retomar**. |
| It looks hung (nothing changes for a long time) | A big local step can take 10 minutes. If it goes past 20, **Detener** (Stop) and **Retomar**. The session warns you if the orchestrator was cut. |
| You imported a team but you don't see it below | It stays in **Equipos → Equipos instalados** (Installed teams), but below you see the default one: click **Usar por defecto** (Use as default) on its card. If it shows up in **Equipos para sumar** (Teams to add: you imported it with an earlier version, or had deleted it), click **Sumar** (Add). |
| "The session did not start" with "team build has conflicts" | It no longer happens: if an agent file does not match what opensoma generates (for example, an earlier version left it while the app was updating), a copy is saved in `.opensoma/respaldo/<date>/` and it is generated again. Click **Reintentar** (Retry). If you had edited it by hand, your version is in that folder. |
| A task got blocked with "conflicts when integrating" and the files are `openapi.json` or others the build generates | It happened because the verification (`mvnw verify`) regenerated repository files and they were left unsaved. Now opensoma saves them on its own and, if something unsaved stops the integration, it solves it without sending the task back to the dev. If it still gets blocked, the reason says which files: commit or discard them (`git commit` / `git restore`) and **Retomar**. |
| The tasks are "in progress" but the roles say "done" | opensoma is doing something without an agent (preparing the task's copy, integrating, verifying or deciding who handles a request). It shows in the team's **Ahora** (Now) strip, with how long it has taken. |
| A request of yours (a comment in Code or the Reviewer) went to a role you did not expect | By default the AI decides according to each role's **description**. Improve the description in the team (see [Dispatcher](../features/dispatcher.md)) or, in Code, change the route before sending. |
| It spends more than expected or enters a loop | **Detener** (cuts all agents instantly). There are caps: 3 attempts per task, 150 steps and, if you set it, a maximum of tokens per session (**Equipos → Editar equipo → Límites**): on reaching it, the session stops and you resume it by raising it. |
| The agents keep returning the work to each other | In **Equipos → Editar equipo → Límites**, tick **Quien revisa usa otra herramienta que quien lo hizo**: whoever tests or reviews works with a different tool than the agent that did the task (if another one is installed and has usage left), and sees what the first one missed. It helps most when a tool cannot run the tests or open the browser on that PC. |
| A task stays paused waiting for another, or is returned for something a later task does | opensoma does not let a task wait for one that depends on it, and tells whoever tests or reviews that what later tasks do is no reason to return it. If it still happens often, the tasks are badly split: in **Teams**, in the planner's instructions, ask that each task can be finished on its own. |
| A session spends a lot on reviews | If the team has a project verification, opensoma runs it as soon as an agent hands in its task: if it fails, it goes back to that agent without going through whoever tests or reviews. After a return, whoever had already approved the task does not review it again if the fix is small: whoever returned it looks at it. Also, in **Equipos**, open an agent that reviews (for example, security) and tick **Revisa solo las tareas que lo necesitan**: whoever plans decides on each task whether that agent has to look at it, instead of it going through all of them. |

## By tool

| Tool | What happens | What to do |
|---|---|---|
| Claude Code | It asks you to sign in or "OAuth session expired" | `claude`, inside it `/login`, choose the account with a subscription and `/exit`. Then resume the run: that step had continued on the fallback. |
| Codex | "Not logged in" | `codex login` → Sign in with ChatGPT. |
| Codex | The role that opens the PR (pr-publisher) gets blocked: "Permission denied" on `.git/FETCH_HEAD` or "Win32 error 5" | The Codex sandbox did not let git write or use the network. Fixed: delivery roles run without the sandbox. **Retomar** the session. |
| Codex | "hit your usage limit" | The plan ran out: the step continues on the fallback. It renews on its own. |
| Cursor | "not logged in" or `agent` not found | `agent login`. If `agent` does not exist, reinstall the CLI (document 3.3). |
| Cursor | An integration (Notion…) "requires authentication" | See [Integrations → Common problems](../integrations/README.md#problems-common-to-all): it should no longer happen; launch the session again. |
| Cursor | When you test it from **Git Bash**, its tools are "blocked by a hook" | Cursor global hooks installed by other applications (for example Orca) fail if Cursor runs them with bash. It does not happen from opensoma or PowerShell. |
| Kiro | `kiro-cli` does nothing when you run it | The Visual C++ Redistributable is missing: `winget install --id Microsoft.VCRedist.2015+.x64 -e`. |
| Kiro | No credits | The free plan brings 50 per month: analyst and architect move to Claude Code on their own. |
| Kiro (or another) | You signed in with a new account but it is still "no session" or without credits | Open **Configuración → Herramientas de IA** (Settings → AI tools) or opensoma's home screen: when it sees the new account, opensoma clears what belonged to the previous one. See [Switch accounts](10-switch-account.md#after-switching). |
| Kilo Code | The analyst does not find the Notion specification and searches files on the disk | It happened because Kilo did not get access to Notion. Fixed: update opensoma and resume. |
| OpenCode | "This API key has expired" | OpenCode's key expired (its own models). Renew it in OpenCode Console, or choose a model from another provider for that role (for example from OpenRouter, with its key in **Claves**). |
| OpenCode | It does not find the model `ollama/...` | **Equipos → Armar equipo → Guardar y generar agentes** (Save and generate agents) regenerates `opencode.json` with the local models. |

## Ollama

| What happens | What to do |
|---|---|
| A local agent "finished" but did nothing (it wrote `{"name": "read"...}` as text or overwrote its task file) | The instructions did not fit (small context). With this version opensoma builds light instructions for it and, if it still does not finish, it moves the step to its fallback. Also check that **CONTEXT** in `ollama ps` is 16384. |
| `ollama ps` says CONTEXT `40960` (or another value that is not 16384) | Ollama did not take the settings: check **Settings → Context length** in the app, save the variables (document 4.2) and close Ollama completely before opening it. |
| `ollama ps` with a SIZE of 11 GB for `qwen3:8b` | It is the 40960 context: with 16384 it takes about 6.6 GB. |
| Split across CPU/GPU with `qwen3:8b` and CONTEXT 16384 | Something else is using the card: close LM Studio (and others that load models), OBS, Orca Slicer, Steam. Check `setx OLLAMA_NUM_PARALLEL 1`. What frees the most: connecting the monitor to the motherboard (the Ryzen 5700G has integrated video). |
| A `.opencode/` folder appears with agents that are not the team's (functional-analyst, planner…) | It is the library of an earlier version. When you open the project in opensoma (or with **Equipos → Armar equipo → Guardar y generar agentes**) it moves to `.opensoma/library/` and leaves in `.opencode/` only what the team uses. See document 5.6. |
| A `packs/` folder keeps appearing at the project root | They are pack copies from an earlier version. They move on their own to `.opensoma/packs/` when you open **Equipos** in opensoma or with **Equipos → Armar equipo → Guardar y generar agentes**. If one remains, it is because there was already a new copy of that pack (it is not overwritten): check it and delete the one in `packs/`. What is not an opensoma pack is not touched. |
| In the activity, a local step stays at "Retrying" every 5 minutes | OpenCode cut off if the model did not start answering within 5 minutes. This version gives it 30: **Equipos → Armar equipo → Guardar y generar agentes** updates `opencode.json`. |
| `ollama ps` says CPU instead of GPU | An old or badly installed NVIDIA driver: update it, restart and check with `nvidia-smi`. |
| It says `CPU/GPU` split with `qwen3:8b` | The context does not fit: lower it to `setx OLLAMA_CONTEXT_LENGTH 12288` and restart Ollama. |
| The local agent does not use tools or answers nonsense | Small context: check that `OLLAMA_CONTEXT_LENGTH` is 16384 and that you **restarted Ollama** after the `setx`. |
| The first local step takes a while | Normal: it loads the model on the card (10 to 30 seconds). With `OLLAMA_KEEP_ALIVE=30m` the next ones start instantly. |
| Windows files with strange characters at the start (BOM) that break the build | opensoma already tells Codex not to use `Set-Content`. If it appears, let me know with the file. |
| It does not answer from another PC | 1) Did you `setx OLLAMA_HOST 0.0.0.0:11434` and restart Ollama? 2) Is the network Private? 3) Did you create the firewall rule? 4) Is the IP still the same? |

## Where to look for more detail

- The app → the run → each step (what it did, what it answered, how long it took).
- `.opensoma\runs\<id>\steps\<step>\output.log` — the tool's full output in that step.
- `.opensoma\runs\<id>\events.jsonl` — everything that happened, in order.
