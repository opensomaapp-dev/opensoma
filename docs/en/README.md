# opensoma documentation

opensoma is two apps: **opensoma** (desktop, Windows and Linux) and **the phone app**. Folder and file names
are in English; the Spanish version of these documents is in [docs/es](../es/README.md).

> **The app's interface is in Spanish.** These documents quote menus and buttons exactly as they appear on screen
> (for example **Configuración → Claves**), with their meaning in English in parentheses where it helps (Settings →
> Keys).

## Using opensoma

| Folder | Contents |
|--------|----------|
| [guide/](guide/README.md) | Step-by-step installation and first test: Windows ([Linux](guide/15-install-on-linux.md)), agents, Ollama, backend team, common problems, phone; and daily use: [the screens](guide/12-screens.md), [building teams with AI](guide/13-build-teams-with-ai.md), [saving tokens](guide/14-token-saving.md), [linking your PCs](guide/16-link-pcs.md) |
| [integrations/](integrations/README.md) | Connecting external services for the agents (Notion, GitHub, Jira, Linear, Sentry, Google, n8n, Zapier…) |
| [features/](features/team-architect.md) | Specific features explained: [Build the team with AI](features/team-architect.md), [Dispatcher: who handles each request](features/dispatcher.md), [Chained sessions](features/chained-sessions.md), [Packs per team](features/packs-per-team.md) |

## Developing opensoma

| Folder | Contents |
|--------|----------|
| [architecture/](architecture/README.md) | **Full architecture**: engine, teams, tool adapters (and how to create one), panel, opensoma, phone, observability, security, data, failures and conventions |
| [architecture/15-source-code.md](architecture/15-source-code.md) | **Source code structure**: what is in each folder and file, and where to make each change |
| [architecture/16-office.md](architecture/16-office.md) | **The Office**: the team as a game, under the hood |
| [development/build-and-run.md](development/build-and-run.md) | **Build and run** from source: the engine, the panel and opensoma; the phone bridge (local or deployed) and the app (Expo Go and APK) |
| [development/testing-keys-on-linux-and-mac.md](development/testing-keys-on-linux-and-mac.md) | **Testing key encryption on Linux and macOS**: the steps to check on a real machine that keys end up encrypted with the system keyring, what to look at and what to write down |
| [desktop/](desktop/windows-installer.md) | Building the opensoma installers: [Windows](desktop/windows-installer.md) and [Linux](desktop/linux-installer.md). And what goes with them: [bringing up the bridge and building the phone app](desktop/bridge-and-phone-app.md) |
| [mobile/](mobile/local-development.md) | Phone app and bridge: [local development](mobile/local-development.md), [development with a phone](mobile/development-with-phone.md), [bridge](mobile/opensoma-bridge.md), [notifications](mobile/notifications.md) |
| [AGENTS.md](../../AGENTS.md) | Instructions for AI agents working on this repository |
