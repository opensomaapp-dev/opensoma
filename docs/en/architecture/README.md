# opensoma's architecture

The project's technical documentation: how it is put together, what each piece does and how to extend it. To **use**
opensoma there is the [installation guide](../guide/README.md); this is for whoever **touches the code**.

| # | Document | What it is about |
|---|-----------|--------------|
| 01 | [Overview](01-overview.md) | The pieces (engine, panel, opensoma, phone, bridge), how they talk to each other and the repository map |
| 02 | [Session engine](02-session-engine.md) | The sessions: steps, roles, tasks, reviews, fallback between tools, taking control |
| 03 | [Teams and team.yaml](03-teams-and-team-yaml.md) | The team format, several teams per project, how it is compiled |
| 04 | [Tool adapters](04-tool-adapters.md) | **How each AI tool is integrated and how to add a new one** |
| 05 | [Library, packs and skills](05-library-packs-skills.md) | Base agents, skills, rules, templates and `.zip` packs |
| 06 | [Board, specifications and MCP](06-board-specs-mcp.md) | Tasks, specs, questions between roles, own and external MCP servers, n8n flows |
| 07 | [Panel](07-panel.md) | opensoma's interface (Next.js): routes, layers, how to add a screen |
| 08 | [opensoma (desktop)](08-desktop-app.md) | The Electron app: main process, new panel version, terminals, dictation |
| 09 | [Phone and bridge](09-mobile-and-bridge.md) | Expo app, bridge on Cloudflare and the connection with opensoma |
| 10 | [Observability](10-observability.md) | Tokens, cost, credits and model of each call: what each tool reports |
| 11 | [Security and secrets](11-security-and-secrets.md) | Keys, OAuth, execution without injection, processes on Windows |
| 12 | [Data on disk](12-data-on-disk.md) | What opensoma stores in the project (`.opensoma/`) and in the user (`~/.opensoma/`) |
| 13 | [Development, testing and conventions](13-development-testing-conventions.md) | How to run, test and build without breaking anything; code style |
| 14 | [Failures and recovery](14-failures-and-recovery.md) | Everything that can stop a session, what opensoma solves on its own (fallback, rescue) and how it is unblocked without losing anything |
| 15 | [Source code structure](15-source-code.md) | **What is in each folder and file** (engine, panel, opensoma, phone, bridge, tests) and where to touch for each thing |
| 16 | [The Office](16-office.md) | The team as a game: how it is integrated, where each thing is (game, screens, phone, art) and its tests. With [the flows](office/FLOWS.md), [the design for large teams](office/BIG-MAP.md) and [the art requests for Qwen](office/ART-REQUESTS.md) |
| 17 | [Proposal: the gatekeeper](17-gatekeeper-proposal.md) | **Not implemented.** Use the tools' hooks to control the agents from inside: support per tool, pros, cons and plan |
| 18 | [One project, several offices](18-multi-office-proposal.md) | **Implemented.** Several PCs with opensoma working on the same project: session relay, shared board, fronts and director, integration, organization and permissions, end-to-end encryption, costs; and what is still to be tested with real PCs |
| 19 | [Meet: calls between offices](19-meet-calls.md) | How the offices talk (PC to PC, and the phone to its PC): the direct line through the bridge, the messages and their closed list, voice messages, the You that answers alone, what is used, drawings and where the code is |
| 20 | [Backlog, sprints and retro](20-backlog-sprints-retro.md) | How work is organized across several offices: the project backlog, the sprints that come out of the dependencies, closing the sprint (joining what is finished and unlocking what comes next), the automatic retro with its actions, and the `scrum` pack (Product Owner, analyst, Scrum Master) |
| 21 | [Help between offices](21-help-between-offices.md) | When an office finished its own work, it helps the ones still working (*swarming*): an item's session lends it internal tasks, the free PC does them with its team (automatic or manual) and the owner merges and reviews them |
| 22 | [opensoma repositories](22-opensoma-repositories.md) | What opensoma shares (backlog, sprints, decisions, memory) in its own private git repository, apart from the work: connected on the home screen, tested before use, and each project picks which one it uses |

> The source code, its comments and the app's interface are in Spanish (rioplatense). These documents quote code
> identifiers, data names and on-screen labels exactly as they are, with an English gloss where it helps.

## Paths in these documents

A path without a top folder (for example `src/run/engine.mjs`) belongs to the **engine**, from `engine/`. The panel's,
opensoma's, the phone's and the bridge's start with their folder (`panel/…`, `desktop/…`, `mobile/app/…`,
`mobile/bridge/…`), except inside a section that says where they are counted from (like document 07, which goes from
`panel/`).

## Recommended reading

- **You just arrived:** 01 → 15 → 02 → 03.
- **You are looking for where something is:** 15.
- **You want to add an AI tool (Gemini CLI, Aider…):** 04 in full.
- **You are going to touch screens:** 07 and 13.
- **You are going to touch something with keys or processes:** 11 before anything else.
- **You are going to touch calls (Meet):** 19.

## Diagrams

The diagrams are in [`diagrams/`](diagrams/), made with [draw.io](https://www.drawio.com): each one has a `.drawio`
(the editable file) and its `.png` (what the documents show and what goes into a presentation). The Spanish ones, with
the same drawings and other names, are in `docs/es/arquitectura/diagramas/`.

| Diagram | What it shows | It is in |
|---------|---------------|----------|
| `overview` | The pieces of opensoma and how they talk | [01](01-overview.md) |
| `session` | A session end to end and what happens when something fails | [02](02-session-engine.md) |
| `several-pcs` | Backlog, sprints, offices, closing the sprint and the retro | [20](20-backlog-sprints-retro.md) |
| `scrum-team` | The scrum team building the backlog, with its returns | [20](20-backlog-sprints-retro.md) |
| `opensoma-in-one-picture` | What opensoma is: the request, the team and the result | The presentation |
| `build-a-team` | Building a team with the assistant and what a team has | The presentation |
| `autonomy` | How the agents decide among themselves and the rescue with another tool | The presentation |
| `phone` | The phone, the bridge and the PC | The presentation |
| `integrations` | The services the agents work with | The presentation |

To change one: open the `.drawio` with draw.io, edit it and export it again to PNG with the same name (File → Export
as → PNG, zoom 200%, border 20). The change is made in both languages.
