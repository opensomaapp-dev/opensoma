# 3. Install the agents

opensoma brings no models of its own: it makes the AI tools you have installed work as a team. Each one is installed
and you **sign in once** with your account. opensoma never sees your passwords: it uses the session each tool leaves
on your PC.

| Tool | Command | Account | Cost | In the backend team |
|---|---|---|---|---|
| [Claude Code](#31-claude-code) | `claude` | Claude Pro | USD 20/month | dev-backend ×2 |
| [Codex](#32-codex) | `codex` | ChatGPT Plus | USD 20/month | tech-lead, tester, devops |
| [Cursor](#33-cursor) | `agent` | Your company's | No cost to you | analyst, architect, reviewer |
| [OpenCode](#34-opencode) | `opencode` | Not needed | Free | documenter (and devops in the local variant) |
| [Kiro](#35-kiro) | `kiro-cli` | Kiro Free | Free (50 credits/month) | Only in the `backend-java-kiro` variant |
| [Kilo Code](#36-kilo-code) | `kilo` | Kilo (free) | Free with its free models; the rest, pay per use | Tested |
| [CodeBuddy](#37-codebuddy) | `codebuddy` | CodeBuddy international (free) | Free (100 credits/month + 250 welcome credits) | Experimental |
| [Qoder](#38-qoder) | `qodercli` | Qoder (free) | Free (plan credits) | Tested |
| [GitHub Copilot](#39-github-copilot) | `copilot` | GitHub with Copilot (Free is enough) | Free with the Free plan (few requests per month) | Publishing and reviewing the pull request; last fallback |
| [Antigravity CLI](#310-antigravity-cli) | `agy` | Google (business plan or API key) | Depends on the plan | Experimental |
| [Qwen Code](#311-qwen-code) | `qwen` | A provider's key (DashScope, OpenRouter…) | Pay per use of the provider | Experimental |
| [Mistral Vibe](#312-mistral-vibe) | `vibe` | Mistral API key | Pay per use (Mistral has a free tier) | Experimental |
| [MiMo Code](#313-mimo-code) | `mimo` | Xiaomi MiMo (or ChatGPT, or another provider) | Pay per use, with balance on the Xiaomi platform | Experimental |

To move a tool to another account (for example, when you ran out of credits on one), see
[10. Switch accounts](10-switch-account.md).

> If you do not install one of them, opensoma warns you before starting and that agent works with its fallback
> (for example: without Kiro, the analyst uses Claude Code).

> **Remember:** after each installation, close PowerShell and open it again.

---

## 3.1 Claude Code

**Install:**

```powershell
irm https://claude.ai/install.ps1 | iex
```

If at the end it tells you to add a folder to the PATH (for example `C:\Users\<you>\.local\bin`), add it the same way
as Maven's (document 1, step 1.6).

**Sign in** (with your Claude Pro account):

```powershell
claude
```

Choose **Claude account with subscription** and follow the steps in the browser. When you are back in the terminal,
type `/exit`.

**Check:**

```powershell
claude -p "Answer only: hello"
```

It has to answer `hello`.

---

## 3.2 Codex

Codex is included in **ChatGPT Plus** (USD 20/month). You subscribe at https://chatgpt.com → your name →
**Upgrade plan** → **Plus**.

**Install:**

```powershell
npm install -g @openai/codex
```

**Sign in:**

```powershell
codex login
```

The browser opens: choose **Sign in with ChatGPT** with the Plus account.
Do not use the API key option: that one is charged per use, separately from the plan.

**Check:**

```powershell
codex login status
```

It has to say `Logged in using ChatGPT`.

```powershell
codex exec --skip-git-repo-check "Answer only: hello"
```

> On Windows, opensoma runs Codex with its sandbox in "unelevated" mode (it only reads and writes in the project
> folder). There is nothing to configure.

---

## 3.3 Cursor

The analyst, the architect and the reviewer use **Cursor's command-line agent** (CLI), with the company account.
The Cursor editor is optional (it is useful to look at the code), but the CLI is required.

**Install the CLI:**

```powershell
irm 'https://cursor.com/install?win32=true' | iex
```

**Editor (optional):**

```powershell
winget install --id Anysphere.Cursor -e
```

**Sign in** (with the company account):

```powershell
agent login
```

**Check:**

```powershell
agent status
```

```powershell
agent -p "Answer only: hello" --model auto
```

> If `agent` is not found, try `cursor-agent`. opensoma looks for both names on its own.

---

## 3.4 OpenCode

OpenCode is the agent that, in this team, works with **local models** (Ollama). It needs no account: opensoma sets up
Ollama for it on its own, in the project's `opencode.json`.

**Install:**

```powershell
npm install -g opencode-ai
```

**Check:**

```powershell
opencode --version
```

> Optional: if some day you want to use OpenCode with a cloud provider, it is set up with `opencode auth login`. This
> team does not need it.

---

## 3.5 Kiro

Kiro is used only in the `backend-java-kiro` variant: there the analyst, the architect and the documenter use the
**Kiro CLI** with the free plan (50 credits per month; a run uses between 2 and 5).

**Requirement:** the Visual C++ Redistributable (document 1, step 1.7). Without it, `kiro-cli` does nothing when you
run it.

**Install:**

```powershell
irm 'https://cli.kiro.dev/install.ps1' | iex
```

Instead of the command, opensoma shows you Kiro's downloads page (https://kiro.dev/downloads).

**Sign in:**

```powershell
kiro-cli login
```

The browser opens: sign in with Google, GitHub or AWS Builder ID. If you have no account, it is created there with
the Free plan.

**Check:**

```powershell
kiro-cli whoami
```

```powershell
kiro-cli chat --no-interactive "Answer only: hello"
```

---

## 3.6 Kilo Code

Kilo Code is a variant of OpenCode with **free models** (with usage limits) through the Kilo account. What goes beyond
the free models is paid per use. It is **tested in real sessions** and appears among the tested ones when you choose a
role's tool. It receives the board and the integrations (Notion…) through MCP in the project's `kilo.json`, which
opensoma writes.

**Install:**

```powershell
npm install -g @kilocode/cli
```

**Sign in:**

```powershell
kilo auth login
```

In the list of providers choose **Kilo** (not Anthropic or OpenAI). The browser opens to sign in with your Kilo
account; if you do not have one, it is created there.

**Check:**

```powershell
kilo auth list
```

Kilo has to appear with your account. To see the models you have (free ones included):

```powershell
kilo models
```

```powershell
kilo run "Answer only: hello"
```

> To use it yourself directly, `kilo` with nothing else opens its console (same as OpenCode).

**Model:** if you leave the model on automatic in the team, opensoma uses `kilo/kilo-auto/free`, which picks a free model
that accepts tools (reading and writing files). If you choose another free one from the list, make sure it accepts
tools: otherwise the step fails with *"No endpoints found that support tool use"* and opensoma passes it to the role's
next tool.

---

## 3.7 CodeBuddy

CodeBuddy is Tencent's agent, with a **free** plan: 100 credits per month and 250 as a gift the first time you sign in
(they expire after 14 days). It brings several models (DeepSeek, GLM, Kimi, GPT, Gemini…). In opensoma it is
**experimental**: try it first in a review role. It receives the board and the integrations (Notion…) through MCP.

**Install:**

```powershell
npm install -g @tencent-ai/codebuddy-code
```

**Sign in:**

```powershell
codebuddy
```

It asks how to sign in. Go down with the arrow to **Log in via International Site** and press Enter (the Chinese site
asks for a Chinese phone number, and the free credits above are the international ones). The browser opens: sign in
with Google, GitHub or your email; if you have no account, it is created there. When you are back in the terminal,
type `/exit`.

**Check:**

```powershell
codebuddy -p "Answer only: hello"
```

It has to answer `hello`. To see how much you used, open `codebuddy` and type `/stats`.

> CodeBuddy has no `logout` or `whoami` as separate commands: they are done from inside its console with `/logout`,
> `/login` and `/status` (see [10. Switch accounts](10-switch-account.md#codebuddy)).

**Model:** if you leave it on automatic in the team, CodeBuddy uses its default model. If you want to choose one, the
list of models is in `codebuddy --help` (the `--model` option).

---

## 3.8 Qoder

Qoder CLI (`qodercli`) comes with a **free plan with credits**. It is **tested in real sessions** and appears among
the tested ones when you choose a role's tool. It receives the opensoma board and the integrations (Notion…) through
MCP, and answers in the same format as Claude Code (you see it live in the session).

**Install** (Node 20 or later):

```powershell
npm install -g @qoder-ai/qodercli
```

On Mac and Linux, Qoder recommends its installer: `curl -fsSL https://qoder.com/install | bash`.

**Sign in:**

```powershell
qodercli login
```

The browser opens: sign in with your Qoder account (or create it there).

**Check:**

```powershell
qodercli status
qodercli -p "Answer only: hello"
```

`status` shows your email (it takes a few seconds; opensoma remembers it for 10 minutes so the tools screen is not
slowed down). The second line has to answer `Hello`.

**Model:** leave it on automatic: Qoder picks the model according to your credits. With the automatic model it reports
the credits it used, but not the tokens (Observability shows the calls without tokens).

**Read only:** Qoder has no "look only" mode. If you put it in a read-only role (a reviewer), opensoma asks it to stay
read-only in the order of each step.

---

## 3.9 GitHub Copilot

Teams use Copilot CLI for **delivery** (publishing the branch, opening and reviewing the pull request) and as the last
fallback for other roles. GitHub's **Free** plan is enough to start (it brings few requests per month).

**Install:**

```powershell
npm install -g @github/copilot
```

**Sign in:**

```powershell
copilot login
```

The browser opens to authorize with your **GitHub** account (the one with Copilot enabled; in github.com → Settings →
Copilot you enable the Free plan if you do not have it yet). opensoma shows it to you as `copilot` and then `/login`:
either one works.

**Check:**

```powershell
copilot --version
copilot -p "Answer only: hello"
```

To see or switch accounts: open `copilot` and type `/user` (see [10. Switch accounts](10-switch-account.md#github-copilot)).

> For the team to be able to **publish the pull request** you also need the GitHub CLI with your session:
> `winget install --id GitHub.cli -e` and then `gh auth login`.

---

## 3.10 Antigravity CLI

The Antigravity CLI (`agy`) is Google's tool that replaced Gemini CLI for Google accounts. It brings Gemini models and
also other brands' (`agy models` lists them). In opensoma it is **experimental**.

> **Mind the terms:** Google does not allow using it from other applications with **personal** plans (free or
> Google One). Use it in opensoma with a business plan (Workspace) or with an API key.

**Install:**

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

It ends up in `%LOCALAPPDATA%\agy\bin\agy.exe` (opensoma finds it there even if it is not in the PATH).

**Sign in:** open `agy` once in the terminal and follow the steps (the browser opens to sign in with your Google
account). Then exit with `/exit`.

**Check:**

```powershell
agy models
agy -p "Answer only: hello"
```

`models` has to list models (if it asks you to sign in, repeat the previous step) and the second line has to answer
`Hello`.

**MCP (board and integrations):** opensoma leaves them in the project's `.agents/mcp_config.json` when it compiles the
team, and Antigravity reads them from there. `agy mcp list` does **not** show them (it only lists the global ones, from
`~/.gemini/config/mcp_config.json`): that is normal.

**Read only:** in a read-only role (a reviewer) opensoma runs it in its **plan** mode and allows it, only for that
step, the MCP tools (otherwise it could not use the board). It does not change your settings.

**Model:** in the role you can set one of those listed by `agy models`; without a model it uses the one you chose in
the tool.

---

## 3.11 Qwen Code

Qwen Code (`qwen`) is from Alibaba. **The free plan with a Qwen account closed in April 2026**: it is now used with a
provider's key (Alibaba Cloud DashScope, OpenRouter or another OpenAI-compatible one). In opensoma it is
**experimental**.

**Install:**

```powershell
npm install -g @qwen-code/qwen-code
```

**Choose the provider (once):** open `qwen` in the terminal, type `/auth` and choose the provider; the key is entered
there, in the tool (do not paste it into opensoma or into the chat). Then exit with `/quit`.

If you skip this step, every step of the session fails with **"No auth type is selected"**.

**Check:**

```powershell
qwen --version
qwen "Answer only: hello"
```

**MCP (board and integrations):** they go in the project's `.qwen/settings.json`. `qwen mcp list` shows them as
**"Pending approval"**: that is normal, opensoma runs the steps with automatic approval and there they do load.

**Read only:** its plan mode does not allow using the board, so in a read-only role opensoma asks it in the order of
each step.

**Model:** the one from the provider you chose (for example `qwen3-coder-plus`), in the role's **model** field.

---

## 3.12 Mistral Vibe

Mistral Vibe (`vibe`) uses Mistral's models (Devstral) with your **Mistral API key**, which you get at
[console.mistral.ai](https://console.mistral.ai) (it has a free tier). In opensoma it is **experimental**.

**Install** (it needs [uv](https://docs.astral.sh/uv/)):

```powershell
uv tool install mistral-vibe
```

It ends up in `%USERPROFILE%\.local\bin\vibe.exe`.

**Enter the key (once):**

```powershell
vibe --setup
```

It stores it in the system keychain (Credential Manager on Windows). Another option is to enter it in **opensoma →
Configuración → Claves** (Settings → Keys) as `MISTRAL_API_KEY`; that way opensoma shows "API key" as the account.

**Check:**

```powershell
vibe --prompt "Answer only: hello"
```

It may warn *"Reading API keys from the system keyring"*: that is normal.

**MCP (board and integrations):** Vibe does not read a project file: opensoma passes it the role's board and
integrations in each step (variable `VIBE_MCP_SERVERS`), with the keys only in memory.

**Read only:** without automatic approval Vibe rejects every tool (the board too), so in a read-only role opensoma asks
it in the order of each step.

**Model:** it is not chosen from opensoma: it uses the one in Vibe's settings (`~/.vibe/config.toml`).

---

## 3.13 MiMo Code

MiMo Code (`mimo`) is from Xiaomi and is built on OpenCode (it is used like Kilo Code). It brings the MiMo models
(`mimo-v2.6-pro`, `mimo-v2.6-flash`) and can also connect to other providers. In opensoma it is **experimental**.

**Install:**

```powershell
powershell -ep Bypass -c "irm https://mimo.xiaomi.com/install.ps1 | iex"
```

On Mac and Linux: `curl -fsSL https://mimo.xiaomi.com/install | bash`. It ends up in
`%USERPROFILE%\.mimocode\bin\mimo.exe`.

**Sign in:** open `mimo` once. The first time it lets you choose: an account on the **Xiaomi MiMo platform** (the
browser opens), your **ChatGPT** account, or the key of another provider in the list. To see what was set up:

```powershell
mimo providers list
```

> **Balance:** with the Xiaomi platform you pay per use. If the account has no balance, every request answers
> **"Insufficient account balance"**; opensoma takes it as "no credits" and moves the role to its fallback. Add balance
> on the Xiaomi MiMo platform or connect another provider.

**Check:**

```powershell
mimo models
mimo run "Answer only: hello"
```

`models` has to list models (for example `xiaomi/mimo-v2.6-flash`) and the second line has to answer `Hello`.

**MCP (board and integrations):** opensoma leaves them in the project's `mimocode.json` (OpenCode format). Inside the
project, `mimo mcp list` has to show **✓ opensoma connected**. Remote integrations with a key (Notion…) reach it in
each step through the `MIMOCODE_CONFIG_CONTENT` variable, without writing the key to disk.

**Read only:** without automatic approval it rejects every permission (the board's too), so in a read-only role
opensoma asks it in the order of each step.

**Model:** in the role, one of those listed by `mimo models` (the panel's picker shows them). To start cheap,
`xiaomi/mimo-v2.6-flash`.

---

## Switch accounts

To see which account each tool is using, sign out and sign in with another one, see
[10. Switch accounts in each tool](10-switch-account.md). Each tool's account is also shown in opensoma (the home
screen, the panel's Home and **Configuración → Herramientas de IA**, Settings → AI tools).

---

## Other tools

opensoma supports more than 30 tools. opensoma's home screen shows them all: the ones you have not installed appear
dimmed and, if you click one, it shows you how to install it and how to sign in. As we test them, they are added to
this document.

---

## ✔ Step 3 check

**1. That each one has a session.** Open opensoma: the home screen (and **Configuración → Herramientas de IA**, Settings →
AI tools, in the panel) shows all the installed tools with their status (**lista**, ready, or **sin sesión**, no session) and **the account** (the
email) each one is using. If one says "sin sesión", repeat its **Sign in** step.

Once you have a project with its team (documents 5 and 6), **Revisar que esté todo listo** (Check that everything is
ready, in **Sesiones → Nueva sesión**) checks the tools that team uses and tells you how to fix what is missing.

**2. That they answer.** On opensoma's home screen, click each tool: it shows the models it has (opensoma asks it).
There have to be models in **claude-code**, **codex**, **opencode**, **cursor** and **kiro**. Kilo Code and MiMo Code list
theirs; CodeBuddy, Qoder, GitHub Copilot and the others in the catalog (Antigravity, Qwen Code, Mistral Vibe) show
**auto**: Antigravity's models are seen with `agy models`. If one says "no instalada" (not installed), check its
section. (The **ollama** block is completed in the next document.)

Continue with [4. Ollama and local models](04-ollama-local-models.md).
