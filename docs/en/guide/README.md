# opensoma — Installation and test guide

Step-by-step guide to install **opensoma** with all its agents on a Windows PC (on Linux, see
[document 15](15-install-on-linux.md)) and to try out the **backend team** (pack `java-v8.4`), which combines **paid**
and **free** agents, and optionally **local models** (Ollama) if your PC can run them.

Local models are **optional**: the default team does not use them and works on any PC. The local-model examples in
this guide are meant for this PC:

| Component | Model | Why it matters |
|---|---|---|
| Processor | AMD Ryzen 7 5700G (8 cores / 16 threads) | Compiles Java fast; runs the part of a local model that does not fit on the graphics card |
| Memory | 32 GB of RAM | Enough for opensoma, Maven, the panel and large local models split between card and RAM |
| Graphics card | NVIDIA RTX 5060 Ti, 8 GB | Runs local models (Ollama) fast |

> The commands work on any Windows 10 or 11. The only thing specific to this PC is the recommended local models
> (document 4); if you are not going to use local models, skip that document.

---

## What the package includes

```
Windows/
├── opensoma-Setup-<version>.exe   ← the installer (engine + panel + opensoma)
└── GUIA-INSTALACION.md                   ← short guide of the package
Linux/
├── opensoma_<version>_amd64.deb   ← Linux: see document 15
└── GUIA-INSTALACION.md
packs/
└── java-v8.4.zip                         ← agent pack of the backend team (and the front, QA, UX ones…)
```

## Reading order

Follow them in order. Each one ends with a **check**: do not move on to the next one if something fails.

| # | Document | What you do | Time |
|---|---|---|---|
| 1 | [Prepare Windows](01-prepare-windows.md) | NVIDIA driver, Node, Git, Java, Maven | 30 min |
| 2 | [Install opensoma](02-install-opensoma.md) | The opensoma installer (engine and panel) and the packs | 10 min |
| 3 | [Install the agents](03-agents.md) | Claude Code, Codex, Cursor, OpenCode, Kiro, Kilo Code, CodeBuddy, Qoder, GitHub Copilot, Antigravity CLI, Qwen Code, Mistral Vibe and MiMo Code: install and sign in | 30 min |
| 4 | [Ollama and local models (optional)](04-ollama-local-models.md) | Free and private models on the graphics card | 30 min (plus the download) |
| 5 | [The backend team (pack java-v8.4)](05-backend-team.md) | Which agent uses what, and why | 10 min of reading |
| 6 | [Step-by-step test](06-first-test.md) | A real project, the first run and what to measure | 1 to 3 hours |
| 7 | [Troubleshooting](07-troubleshooting.md) | If something does not work | — |
| 8 | [Deploy the phone bridge](08-mobile-bridge.md) | Your own bridge on Cloudflare (free) to use opensoma from your phone | 10 min |
| 9 | [Try the phone app](09-mobile-app.md) | Android emulator from VS Code, your phone with Expo Go, and the APK | 30 to 60 min |
| 10 | [Switch accounts in each tool](10-switch-account.md) | Sign in with another email in each tool (Claude Code, Codex, Cursor, Kiro, Copilot, OpenCode, Kilo Code, CodeBuddy, Qoder, Gemini CLI, Antigravity, Qwen Code, Mistral Vibe and MiMo Code) to use its quota | 5 min |
| 11 | [Full example: Meridian](11-meridian-example.md) | The 14 steps to build Meridian from scratch (UX, backend, web, mobile, Docker and QA): which team, which Notion specification, which Penpot design and which order in each one | A couple of days of sessions |
| 12 | [The opensoma screens](12-screens.md) | What is on the opensoma home screen and on each panel screen (Progress, Memory, Observability, Office, Floors, Settings…) | 10 min of reading |
| 13 | [Build teams with AI](13-build-teams-with-ai.md) | Let the architect read your source (Notion) and your project, propose one or more teams, rehearse them, and save them as a pack for another project | 20 min |
| 14 | [Saving tokens](14-token-saving.md) | What opensoma does so the agents spend less (map, memory, specification index) and how to measure it | 10 min of reading |
| 15 | [Install on Linux (Ubuntu)](15-install-on-linux.md) | The same as documents 1 to 3, on Ubuntu: requirements, the installer (`.deb` or `.AppImage`), the AI tools and a test project | 30 min |
| 16 | [Link your PCs (the floors)](16-link-pcs.md) | Prepare the published bridge (once) and sign in with your account on each PC to watch the others' sessions: Other floors and the Office's Floor selector. With a script for demos | 20 min |

**Agent integrations** (Notion, GitHub, Google, social networks, n8n…): one document for each in
[docs/en/integrations](../integrations/README.md).

## What you will need

**Accounts** (you use each one yourself; opensoma never asks you for passwords):

| Account | Plan | Cost | Used by |
|---|---|---|---|
| Claude (claude.ai) | Pro | USD 20/month | Claude Code: developers |
| ChatGPT (chatgpt.com) | Plus | USD 20/month | Codex: tech lead, tester and DevOps |
| Kiro (kiro.dev) | Free | Free (50 credits/month) | Only in the `backend-java-kiro` variant |
| Cursor | Your company's | No cost to you | Reviewer |
| Notion | The one with the specification | — | The analyst reads the specification |
| GitHub | Yours | Free | Clone the test project |
| Cloudflare (optional) | Free | Free | The bridge to use opensoma from your phone (document 8) |
| Expo (optional) | Free | Free | Build the phone app as an APK (document 9) |

OpenCode and Ollama need no account: they run on your PC.

**Disk space:** about 40 GB free (programs, local models and the project).

## Vocabulary

- **Agent:** a team role (analyst, dev, tester…) that works on its own in a tool (Claude Code, Codex…).
- **Tool:** the program that runs the agent: Claude Code, Codex, Cursor, OpenCode or Kiro.
- **Model:** the "brain" the tool uses. It can be **paid** (the one in your plan), or **local** (Ollama, on your card).
- **Pack:** a bundle of skills (how to do things) and rules (project rules), plus a ready-made team.
- **Run (session):** an order you give the team ("implement X"): they plan, code, test, review and deliver. The app
  calls it a **sesión**.
- **Fallback:** if a tool runs out of plan, the step continues in another one, without losing anything.
