# 11 · Security and secrets

## Invariants (not negotiable)

1. **Secrets never go in project files, in git, on the command line or in the chat.** They are loaded from the app
   (Configuración → Claves, Settings → Keys) and stored encrypted in the user's folder.
2. **The generated configuration never carries a secret's value**, only the reference (`${NOTION_TOKEN}`); the value
   reaches the tool's process through an environment variable.
3. **Nothing runs through a shell with hand-built text.** Always `spawn(exe, [args])`.
4. **The panel only serves requests from its own interface** (`panel/src/proxy.ts` with the rules in
   `panel/src/lib/request-guard.ts`): local `Host` (stops DNS rebinding), `Origin` **equal to the panel's, port
   included**, and nothing with `Sec-Fetch-Site` `cross-site` or `same-site`. An origin being "localhost" is not
   enough: another page served on the same machine (the dev server of the project the agents are building) cannot
   start sessions or overwrite keys. What does not come from a browser (opensoma forwarding the phone's requests) goes
   through; the only cross-site entry is the OAuth login return. On top of that, the API requires **a per-start
   credential**: opensoma generates a random token each time it starts a panel (`startPanel` in
   `desktop/lib/server.cjs`), hands it over in `OPENSOMA_PANEL_TOKEN`, and the panel answers 403 to anything that
   does not carry it in `x-opensoma-token`. So another program on the PC that finds the port cannot use it. The
   window does not know the token: the main process adds it to every request going to one of its panels
   (`sendPanelTokens` in `main.cjs`, also for frames and for what it forwards from the phone), and never anywhere
   else. The panel reads it once and **removes it from its environment** (`panel-token.ts`), so the sessions it
   starts do not inherit it. Without opensoma (the panel under `next dev`) it is not required.
5. **opensoma's window does not trust what it shows** (`desktop/lib/links.cjs`): the panel is recognized by its
   **exact origin** (`sameOrigin`), not by how the address starts —`http://127.0.0.1:52110.other.com` starts the same
   and is another site: with the loose comparison it opened inside as if it were the panel and got what the panel
   can ask opensoma for, up to a terminal—; only `http`, `https` and `mailto` are opened outside (`opensOutside`: a
   `file:` or another program's protocol can run things); and the window only navigates to the panel and to its own
   screens (`isOwnScreen`).
6. **The phone can only do what opensoma allows** (closed list in `desktop/lib/mobile.cjs`).
7. **The team does not touch the person's work without permission** (branch / worktree / own versions;
   `assertCleanProject`).

## Secrets ([`src/lib/secrets.mjs`](../../../engine/src/lib/secrets.mjs))

| System | Where | How |
|---------|-------|------|
| Windows | `~/.opensoma/secrets.json` | Encrypted with **DPAPI** (CurrentUser): only your Windows user decrypts it. The values travel to PowerShell through **standard input**, never through arguments |
| macOS | `~/.opensoma/secrets.json` | Encrypted with **AES-256-GCM** and a random **master key** kept in the **Keychain**, through the system's `security` program. **Not tested on a Mac yet.** |
| Linux | `~/.opensoma/secrets.json` | The same, with the master key in the desktop's **Secret Service** (GNOME Keyring, KWallet), through `secret-tool` (`libsecret-tools` package). |
| No store (Linux without a desktop or without `secret-tool`) | `~/.opensoma/secrets.json` | File with `600` permissions (like ssh keys). The Keys screen says so and what to install; as soon as a store is available, what was saved unencrypted gets encrypted on its own (`upgraded`). |

- Names: `SECRET_NAME = /^[A-Z_][A-Z0-9_]*$/`.
- `setSecret`, `deleteSecret`, `listSecrets` (without values), `hasSecret`, `loadSecrets`, `applySecrets` (puts them in
  `process.env` before launching agents), `secretsNeededBy(team)` (which `${VAR}` the team uses).
- Compatibility: what is in the project's `.opensoma/.env` is still read (what is stored wins) and can be migrated.
- In the tests (`NODE_TEST_CONTEXT`) the user's real store is never touched (nor the Keychain of whoever runs them: the
  macOS and Linux one is tested with a fake, `useKeystoreForTests`).
- The master key never goes on the command line: `secret-tool` reads it from standard input and `security` is used
  in its interactive mode (`-i`). If the store is locked no new one is generated (it would overwrite the good one
  and what is saved would become unreadable): it says the store has to be unlocked. `secretsProtection()` tells
  which one is in use.

## MCP servers' OAuth ([`src/lib/mcp-oauth.mjs`](../../../engine/src/lib/mcp-oauth.mjs))

Standard MCP flow: discover the authorization server → dynamic client registration → login in the browser with PKCE
(S256) → access + refresh token. For Google (it does not let clients register on their own) the person's own OAuth
client is used (`OWN_CLIENTS`; id and secret in Keys).

- Tokens in `<project>/.opensoma/oauth/<name>.json` (outside git); they are renewed on their own before each step.
- **They are encrypted with the system store, like the keys** (`sealItems` / `unsealItems` in `secrets.mjs`): the
  access token, the refresh token, the client secret and the login verifier live in `sealed` (on Windows, your
  user's DPAPI; on macOS and Linux, AES-256-GCM with the master key from the Keychain or the Secret Service, like the
  keys; without a store, the file with `600` permissions). What is not secret (which server it
  is for, until when it is valid, whether it can be renewed) stays readable: knowing whether it is connected decrypts
  nothing. They used to be plain text, within reach of anyone opening the project folder, a copy or a zip. An older
  file is still read and gets encrypted the first time it is used (`readPrivate` reports `plain`).
- **What it does not cover:** the encryption belongs to your system user, so a program running as you can decrypt
  it, and the agent receives the current access token in its environment because it needs it to use the integration.
- **Each agent gets only its own integrations' keys** (`lib/secret-scope.mjs`): the integrations' keys and logins
  reach the agent through its environment, and the engine used to load all of them on every step, so one role's agent
  also saw the ones for the other roles' integrations. Now, when a step or the chat with a role is started, the ones
  for integrations that role does not have are removed from its environment (`secretsOutOfScope` → `dropEnv` →
  `withoutSecrets`); the engine's own environment is left alone, the next role needs them. Only for the tools that
  load MCP servers per agent or per step (`PER_AGENT_MCP`: Claude Code, Codex, Kiro): OpenCode and Cursor start the
  whole team's servers and would fail to connect without a foreign one's key. The tools' own keys and the model
  providers' keys are not touched. The direct chat with a tool (no role) still gets all of them.
- The agents receive `Authorization: Bearer ${OPENSOMA_OAUTH_<NAME>}` (`withOAuthHeader`, `oauthEnvVar`): the variable
  is filled in when each agent is launched.
- Services that only accept clients from their list (Figma): `auth: tool`. opensoma does not pass itself off as another
  client (that would be skipping the service's rule): each tool signs in with its own login and stores the access
  itself ([`src/lib/mcp-tool-login.mjs`](../../../engine/src/lib/mcp-tool-login.mjs)).

## The git account of an opensoma repository ([`src/repos/credentials.mjs`](../../../engine/src/repos/credentials.mjs))

The user and the access token the person enters to sign in to an opensoma repository do not go with the other keys
(those reach the AI tools in every session): they are stored in `~/.opensoma/repositorios-claves.json`, the secret
encrypted with the system keystore. They reach git only through its process environment, for that address and
nothing else, without touching the PC's git configuration; from the screen to the engine they travel through the
separate process's input, never the command line. The detail is in [22](22-opensoma-repositories.md).

The same holds for a **session started with the browser** on GitHub or GitLab (`src/repos/sign-in.mjs`): the token
and what renews it are stored encrypted in that file, expire in hours and renew themselves. opensoma has no
application secret and no server in between: the application identifier is public, and the code it waits for the
confirmation with is also stored encrypted while it lasts. Only a page on the same server as the repository is opened
in the browser. If someone pastes the application's secret where the identifier goes (GitLab's starts with
`gloas-`), opensoma says so and neither saves it nor sends it anywhere. And connecting a repository leaves nothing
in it: whatever the connection test writes, it deletes.

## Execution without injection ([`src/lib/spawn-safe.mjs`](../../../engine/src/lib/spawn-safe.mjs))

- POSIX: direct `spawn`, without a shell.
- Windows: npm's bins are `.cmd` and Node only launches them through `cmd.exe`. `spawn-safe` builds the line escaping
  each argument (same criterion as cross-spawn, double escape for `.cmd`), so a value with `&`, `|`, `%` or quotes
  arrives literally. It has its own tests (`test/spawn-safe.test.mjs`).
- A command written without an extension (`docker`, `npx`) is looked up the way `cmd.exe` would, in PATH with PATHEXT
  (`resolveWinCommand`): if it is an `.exe` it is launched directly, and if it is a `.cmd` or `.bat`, through `cmd.exe`
  with double escaping. Before, everything that did not say `.exe` went through `cmd.exe` with double escaping, and an
  `.exe` got the `^` characters (`docker: unknown command: docker ^run^`): the SonarQube integration, which runs with
  `docker`, did not connect.
- The prompt goes in a file; the tool is only passed a short order (`cmd.exe`'s 8191-character limit).

## The agents' permissions

- `access: read-only` is translated to each tool's most restrictive option (see the table in [04](04-tool-adapters.md)).
- Each step receives **only** the board + its role's MCP servers (`--strict-mcp-config` in Claude, the step's plugin in
  Cursor, `--additional-mcp-config` in Copilot…).
- Caps: the session's step cap (`limits.max_steps`) and, in a session launched from a front of the project's board,
  the usage cap a person set on the front or on the PC (in tokens; in dollars the older ones). `limits.max_cost_usd`
  is still accepted in the `team.yaml` but no longer stops anything.

## Processes on Windows

| Problem | Solution |
|----------|----------|
| Console windows that pop up | `windowsHide: true` in every `spawn` (gives `CREATE_NO_WINDOW` when stdio is not inherited) |
| Closing opensoma kills the session (libuv kills non-detached children with a *job object*) | Launcher → **sitter**: the launcher leaves the sitter `detached` and ends; the session stays outside the panel's tree |
| A `detached` session has no console, and each `node`/`git` the tools launch would open its own | The **sitter** launches the session with a **hidden console** all its children inherit (`panel/src/lib/fs/runs-fs.ts`: `ORPHAN_LAUNCHER`, `SITTER`) |
| Launching Node from opensoma opens another Electron instance | `ELECTRON_RUN_AS_NODE=1` |
| Stopping a session | `taskkill /F /T /PID` (whole tree) |

## Phone bridge

Only hashes of secrets and tokens are stored; single-use codes that expire in 10 minutes with few attempts; the PC
connects outward (without open ports). See [09](09-mobile-and-bridge.md).

- **Each linked PC is a separate link:** the phone keeps one token per PC (encrypted in SecureStore). Unlinking a PC
  deletes only that token; linking the same PC again replaces the old token and deletes it in the bridge.
- **Another PC has its own closed list, shorter than the phone's** (`allowedRemote` in `desktop/lib/mobile.cjs`): it
  links as a viewer (its own token, encrypted in `movil.json`), reads the same as the phone and, depending on the
  **permission** of whoever asks (mirar, lanzar, aprobar, administrar: watch, launch, approve, manage), can approve,
  ask for changes, answer questions, resume, stop, give a hint, skip a task and launch an order. The PC that receives
  the request decides; the bridge only says who asks. Another PC of the same account can do everything on that list; a
  member who is no longer in the organization, nothing. A PC does not link with itself, or with a PC that is not of
  its account or its organization.
- **End-to-end encryption** (`desktop/lib/e2e.cjs`, `mobile/app/src/lib/e2e.ts`): what the phone or another PC asks
  for and what it is answered goes encrypted between the two ends; the bridge passes it without reading it and only
  hands out public keys. Each device's key is pinned on the PC the first time; if the bridge later reports another
  one, it is not answered. A device with a key cannot ask unencrypted, each request carries its time and is not
  accepted twice. The notices (push) and the names of the PC and of the project are not encrypted.
- **Which opensoma screen can ask for what (IPC):** Mobile's belongs to the project's panel (`fromPanel`). opensoma's home
  (`ui/home.html`, `fromHome`) can only see the bridge's status, ask for the QR code, list the other PCs and read
  something from one (`studio:pisos`, `studio:piso-pedido`), choose the language and ask for the Office's little
  window (`studio:oficina-mini`): it does not unlink, change the bridge or the account, operate another PC's sessions
  or touch the organization.
