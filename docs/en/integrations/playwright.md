# Playwright (browser)

**What it does:** gives the agent **a real browser** to open the application, click, fill in forms, take screenshots
and read what is shown. It is useful to test end to end what was built and to review screens as a person would, not
only by reading the code.

It is Microsoft Playwright's official server (MCP). It runs **on your PC**: there is no account, token or key.

> **Do not confuse:** the **automatic tests** with Playwright (`tests/web/*.spec.mjs`, which the QA automator writes and
> which run on their own in the verification) are a project package (`@playwright/test`) and do not need this
> integration. This integration is the browser **the agent drives while it works**.

**What the agents use it for, for example:**

- The QA analyst goes through the app before writing the test plan and adds what it sees.
- The QA reviewer does a scenario by hand and checks that the test verifies what matters.
- The front reviewer takes a screenshot of the screen and compares it with the Penpot design.
- Reproduce a defect before reporting it, with the screenshot as evidence.

| | |
|---|---|
| How it connects | Local, no account |
| Server | `npx -y @playwright/mcp@latest --headless --isolated` (on your PC, without a window) |
| Name in `team.yaml` | `playwright` |
| Ticked on its own in | The roles based on `test-generator` |
| Tested with | Claude Code, Cursor and Codex (Windows) |
| Packs that bring it | **qa v1.1** (analyst and reviewer) and **front v2.1** (`front-web`'s reviewer) |

---

## 1. Install what it needs (only once)

### 1.1 Node.js

You already have it if you installed opensoma. To check it, in a PowerShell:

```powershell
node --version
```

It has to show `v18` or newer.

### 1.2 Google Chrome

Playwright uses the **Chrome installed on the PC** (not your profile's: it opens a separate, clean one). If you already
use Chrome, there is nothing to do. If you do not have it, either of these two:

```powershell
winget install -e --id Google.Chrome
```

```powershell
npx playwright install chrome
```

### 1.3 Download the server (optional, so the first time is not slow)

The first time an agent uses it, `npx` downloads the package (one or two minutes). You can do it in advance and, while
at it, check that it works:

```powershell
npx -y @playwright/mcp@latest --help
```

It has to show `Usage: Playwright MCP [options]`.

> **Codex:** from its sandbox it cannot download the package. opensoma installs it on its own, once, in
> `~/.opensoma/mcp-npx` and passes it already installed. You do not have to do anything.

---

## 2. Give it to the agents

Choose **one** of these three ways.

### A. With a pack that already brings it (the simplest)

The **qa v1.1** and **front v2.1** packs already have Playwright in the roles that use it:

1. **Proyecto → Packs → Importar pack** (Project → Packs → Import pack) → `qa-v1.1.zip` and/or `front-v2.1.zip`.
2. **Equipos** (Teams) → in **Equipos de tus packs** (Teams from your packs), **Instalar** (Install) on `qa-integral`
   and/or `front-web`.

Done: there is no need to connect it in Integrations.

| Pack | Role | What for |
|---|---|---|
| qa v1.1 | `analista-qa` | Goes through the app before writing the plan |
| qa v1.1 | `revisor-qa` | Contrasts the tests with what is seen |
| front v2.1 | `revisor-front` (`front-web` team) | Compares the built screen with Penpot |

### B. From Integrations (for any team)

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Playwright (navegador)** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): tick the roles that have to look at the app (reviewers, testers,
   QA) → **Guardar** (Save; at the top).

### C. By hand in `team.yaml`

```yaml
mcp:
  playwright:
    command: npx
    args: ["-y", "@playwright/mcp@latest", "--headless", "--isolated"]

roles:
  revisor:
    # …
    mcp: [playwright]
```

With a fixed version (for example `@playwright/mcp@0.0.83`, the one the packs use) everyone who uses the team has the
same; with `@latest`, opensoma updates it for Codex every 7 days.

**What each option does:**

| Option | What for |
|---|---|
| `--headless` | Without a window: Chrome windows do not pop up while the team works |
| `--isolated` | Clean profile in memory: it does not use your sessions, cookies or saved passwords |
| `--allowed-origins "http://localhost:3000;http://localhost:8080"` | (Optional) Only lets it open those addresses |

---

## 3. Test

1. **Start the app** (for example, Meridian's Docker stack: the web at `http://localhost:3000`). The agent does not
   start it on its own.
2. opensoma → **Configuración → Integraciones** → **Playwright** → **Probar conexión** (Test connection) → *Conectada: N
   funciones disponibles*.
3. In a chat with a role that has it, ask:

> *"Abrí http://localhost:3000 con el navegador, decime el título de la página y qué ves en pantalla."* (Open
> http://localhost:3000 with the browser, tell me the page's title and what you see on screen.)

It has to answer with what the app shows (for example, the login screen).

In a session, the step's log shows the tools it used: `browser_navigate`, `browser_snapshot`,
`browser_take_screenshot`, `browser_click`…

---

## 4. Careful

- The browser can open **any site**. Ask in the order that it only uses the local app or the test environment, or limit
  it with `--allowed-origins`.
- Do not give it real users or passwords in the order: use the project's test ones.
- **It spends more tokens** than reading code (each screen it looks at is context). Give it only to the roles that
  review or test, not to the whole team.

## 5. Remove

- If you added it from Integrations: the card's **trash can** → **Guardar**.
- If it came in a pack or in `team.yaml`: take `playwright` out of the role's `mcp:` list.

## 6. Common problems

| Problem | What to do |
|---|---|
| It is very slow or fails the first time | It is downloading the package; it needs internet. Do it in advance with step 1.3. |
| "Browser is not installed" or it does not find Chrome | Install Google Chrome (step 1.2). |
| It does not reach `localhost` (`ERR_CONNECTION_REFUSED`) | The app is not running. Start it and test again. |
| `ERR_NAME_NOT_RESOLVED` with an internet page | No internet access from that PC (or a proxy). With the local app it does not happen. |
| A Chrome window opens | `--headless` is missing in `args`. |
| With **Codex** the role says it does not have the browser | opensoma could not install the package (no internet at that moment). Delete the `~/.opensoma/mcp-npx` folder and run the step again: it installs it again. |
| The agent uses another account's session in the app | `--isolated` is missing (it would be using a saved profile). |
