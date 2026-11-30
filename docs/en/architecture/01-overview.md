# 01 · Overview

opensoma puts a **team of AI agents** (planner, developers, tester, reviewer…) to work on a project. Each role in the
team can use a different tool (Claude Code, Codex, Cursor, OpenCode, Kiro, GitHub Copilot, a local model through
Ollama, or any of the catalog ones —Gemini, Qwen, Kilo Code, Goose…— that the generic adapter runs). opensoma is not a
model and does not call model APIs: **it orchestrates the AI tools** the person already has installed and signed in.

The person uses **two apps**: **opensoma** (desktop, with the whole interface) and **the phone app**. There is
no CLI for the person and no web version.

## The pieces

![How opensoma is built](diagrams/overview.png)

*(Editable: [`diagrams/overview.drawio`](diagrams/overview.drawio), opens with draw.io.)*

The same route, with the files of each piece:

```
                ┌──────────────────────────── opensoma (Electron, desktop/) ──────────────────────┐
                │  window · home · terminals (node-pty) · dictation · bridge connection · floors          │
                │            │ starts (a local port)                                                     │
                │            ▼                                                                           │
   person ────▶ │   Panel (Next.js, panel/)  ──reads/writes──▶  project/.opensoma                        │
                │            │ imports the engine (@opensoma/*)  ·  launches the internal runner         │
                └────────────┼───────────────────────────────────────────────────────────────────────────┘
                             ▼
                  internal runner (engine/bin/opensoma.mjs → engine/src/runner/)
                   ├─ run …          → session engine (engine/src/run/engine.mjs)
                   ├─ team propose   → the team architect (engine/src/architect/)
                   └─ init           → prepares the project
                                     │ for each step
                                     ▼
                       adapter (engine/src/run/runners.mjs) ──spawn──▶ claude / codex / cursor-agent /
                                                                       opencode / kiro-cli / copilot
                                     ▲
                       board MCP (opensoma.mjs mcp) ◀── the agents read and move tasks

   phone (Expo, mobile/app) ◀──HTTPS──▶ bridge (Cloudflare Worker, mobile/bridge) ◀──WebSocket──▶ opensoma
   another PC of the account or of the organization (opensoma) ◀──HTTPS──▶ bridge
                         (the «floors»: watch and, depending on its permission, launch, approve or manage)
```

| Piece | Where | Technology | What it does |
|-------|-------|------------|----------|
| Engine | `engine/src/` | Node ≥ 22, ESM (`.mjs`), not compiled | Compile teams, run sessions, board, library, packs, architect. It is a library: the panel (importing it) and the internal runner use it |
| Internal runner | `engine/bin/opensoma.mjs`, `engine/src/runner/` | Node | What has to run in a separate process: the sessions (they continue even if opensoma closes), the architect, preparing a project and the MCP servers the agents use. It is not for the person |
| Panel | `panel/` | Next.js 16 (App Router), React, Tailwind | The whole interface: sessions, tasks, editor, chat, Office, observability, settings. It runs inside opensoma |
| opensoma | `desktop/` | Electron (CommonJS `.cjs`) | The desktop app: opens projects, starts the panel, terminals, dictation, connection with the phone and with the other PCs |
| Phone app | `mobile/app/` | Expo / React Native | See sessions, approve, answer, chat with an agent, talk to the project's other offices (Meet), give orders |
| Bridge | `mobile/bridge/` | Cloudflare Worker + Durable Objects | Connects the phone and the account's other PCs with opensoma, without opening ports |
| Framework pack | `engine/pack/` | Markdown | Templates copied to each project when preparing it (the agents, skills and rules arrive with the packs) |
| Tests | `engine/test/`, `desktop/test/`, `panel/src/lib/office/test/`, `mobile/bridge/test/` | `node:test` | Of the engine, opensoma, the Office and the bridge |
| Documentation | `docs/es/`, `docs/en/` | Markdown | User guide, integrations, phone, opensoma and this architecture, in Spanish (reference) and English |

## Design principles

1. **Agnostic of tool and of area.** The team is described only once in `team.yaml`; the *adapters* translate it to
   each tool's own format (see [04](04-tool-adapters.md)). It works for software, legal, marketing or anything else.
2. **Everything is a file.** The state lives in readable files inside the project (`.opensoma/`): tasks in Markdown,
   sessions in JSON + JSONL, logs of each step. There is no database or own server.
3. **The engine runs apart from the panel.** A session is an independent internal runner process: if the panel or
   opensoma closes, the session continues. The panel reads files and writes requests (`control.json`, answers, orders).
4. **The person's work is never touched without permission.** The team works on its own branch/worktree
   (`feature/<id>`) or on a versioned copy; the person reviews and decides what goes in.
5. **Secrets do not go in project files or on the command line** (see [11](11-security-and-secrets.md)).
6. **Everything through the app.** What the person does, they do in opensoma or on the phone; no message asks them to run
   an opensoma command.
7. **Names in English, content in Spanish.** Files, folders, screens and API routes in English (except the Spanish
   documents, `docs/es/`, which have Spanish names); interface, comments and
   documentation in simple rioplatense Spanish (with this English translation of the documentation).

## Repository map

Summary; the file-by-file detail is in [15 · Source code structure](15-source-code.md).

```
engine/
  bin/opensoma.mjs        the internal runner (mcp and flujos-mcp directly; the rest → src/runner/)
  src/
    runner/               what the app launches: run.mjs (sessions and chats), propose.mjs (architect), init.mjs
    team/                 team: spec.mjs (format), build.mjs (several teams, compile), adapters.mjs, render.mjs, share.mjs, cards.mjs
    run/                  the engine and everything a session uses
      engine.mjs          the engine (steps, tasks, reviews, gates, report)
      runners.mjs         how each tool is launched and read
      prompts.mjs         builds each step's prompt
      workspace/          where the team works (git worktree or versioned folder)
      board.mjs, questions.mjs, handoff.mjs, limits.mjs, accounts.mjs, usage.mjs, verify.mjs, review.mjs, revision.mjs
      chat.mjs, tool-chat.mjs, tool-console.mjs, code-review.mjs, observability.mjs, reads.mjs, projects-overview.mjs …
    board/                board (store.mjs), the MCP server the agents use (mcp-server.mjs) and the project board
                          across PCs (shared.mjs, shared-ref.mjs, plan.mjs, insight.mjs)
    specs/                specifications (store.mjs) and OpenSpec importer
    map/                  project map and a change's impact (token saving)
    memory/               project memory (store.mjs: what the agents note with recordar) and the one shared across PCs (shared.mjs)
    flows/                n8n flows as MCP tools
    architect/            "Build with AI": proposes teams, rehearses them and saves them as a pack
    tools/catalog.mjs     catalog of AI tools opensoma supports
    lib/                  utilities: secrets, MCP OAuth, spawn-safe, packs (install, library), preferences…
  pack/                   framework: PACK.json and templates/ copied when preparing a project
  test/                   engine tests
panel/                    the interface (Next.js)
desktop/                  opensoma (Electron) and its installers
mobile/app, mobile/bridge the phone app and the bridge
assets/                   icon generators and the brand (assets/brand/)
docs/es, docs/en          documentation (Spanish and English)
```

## A session's route, end to end

1. The person writes an order in opensoma (Sessions → New session, or the Office) or on the phone, and chooses the team.
2. The panel (`panel/src/lib/fs/runs-fs.ts → startRun`) launches the internal runner (`run "<order>"`) detached
   (launcher → *sitter* with a hidden console) and with `OPENSOMA_RUN_TEAM=<team>`.
3. The engine (`createEngine().start`) creates `.opensoma/runs/<id>/`, prepares the workspace and goes through the team:
   planning → tasks on the board → for each task dev → tester → reviewer → closing → delivery.
4. Each **step** is a call to a tool: the engine writes `prompt.md`, the adapter builds the arguments and launches the
   executable; the output is saved in `output.log` and the live activity in `events.jsonl`.
5. The agent answers with the `RESULTADO: …` protocol and the engine decides the next step.
6. The panel shows everything by reading those files; opensoma and the phone receive notices.
7. At the end there is a report, the branch with the changes and the observability of each call.
