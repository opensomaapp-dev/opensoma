# 15 · Install opensoma on Linux (Ubuntu)

> On Windows follow documents [1](01-prepare-windows.md) and [2](02-install-opensoma.md); the AI tools, in
> [3](03-agents.md). On Linux and macOS, opensoma (**Configuración → Herramientas de IA**, Settings → AI tools) suggests
> that system's installation command.

A guide to install opensoma on **Ubuntu 22.04 or 24.04** (desktop), with the AI tools in the cloud (no local
models), and check that everything works with a test project.

## What you need

| File | What it is |
|---------|--------|
| `opensoma_<version>_amd64.deb` | The installer for Ubuntu and Debian (recommended) |
| `opensoma-<version>-x86_64.AppImage` | The app in a single file, without installing (other distributions) |
| `proyecto-prueba/` | A small Python project (expense log) with its team (`team.yaml`) and a request (`REQUEST.md`) |

How they are built: [Linux installer](../desktop/linux-installer.md). macOS does not have its own installer yet.

## How to follow this guide

- Everything goes in a **Terminal** (Ctrl+Alt+T). Each command in its block: copy, paste, Enter.
- After installing something that adds commands, **close the terminal and open a new one**.
- **Keys and passwords:** never in files, in the chat or on the command line. API keys are loaded in opensoma
  (**Configuración → Claves**, Settings → Keys). On Linux they are stored encrypted in the desktop keyring (GNOME
  Keyring or KWallet) with `secret-tool`, from the `libsecret-tools` package (step 1.1). If it is not installed or you
  open opensoma without a desktop (over SSH), they stay in `~/.opensoma/secrets.json`, a file only your user can read
  (like ssh keys), and Claves warns you that on that PC they are not encrypted. Each tool's sign-ins are done in its
  window or in the browser.

**Status:** the Linux installer has not been tested end to end yet: the section "What to check to call Linux good"
(step 5) is the list for that first test.

---

## Step 1 — Requirements

### 1.1 System tools

```bash
sudo apt update
```

```bash
sudo apt install -y git python3 curl libsecret-tools
```

(`libsecret-tools` brings `secret-tool`, with which keys are stored encrypted in the desktop keyring; the `.deb`
already requires it, but with the `.AppImage` it has to be installed. On Fedora it is `libsecret`; on Arch,
`libsecret`.)

### 1.2 Node.js 22 with nvm (without sudo)

opensoma does not need it (it brings everything inside), but several AI tools are installed with `npm` (step 4).

```bash
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Close the terminal and open a new one:

```bash
nvm install 22
```

```bash
node --version
```

It has to say `v22…`.

### 1.3 Your name in git

The sessions' commits go out with this data:

```bash
git config --global user.name "Your Name"
```

```bash
git config --global user.email "you@mail.com"
```

---

## Step 2 — Install opensoma

**With the `.deb`** (Ubuntu, Debian), from the folder where you have it:

```bash
sudo apt install ./opensoma_<version>_amd64.deb
```

It also installs whatever is missing from the system and leaves **opensoma** in the applications menu. To
update, install the new `.deb` the same way; your projects and your configuration (`~/.opensoma`) are not touched. To
uninstall it: `sudo apt remove opensoma`.

**With the `.AppImage`** (other distributions):

```bash
chmod +x opensoma-<version>-x86_64.AppImage
```

```bash
./opensoma-<version>-x86_64.AppImage
```

It needs FUSE: on Ubuntu 22.04 `sudo apt install libfuse2`; on 24.04 `sudo apt install libfuse2t64`.

---

## Step 3 — Open opensoma

Look for **opensoma** in the applications. **Inicio** (Home) opens.

---

## Step 4 — The AI tools

opensoma makes the tools you have installed work as a team, with your session in each one. For the test project
**Claude Code and Codex** are enough; OpenCode is for OpenRouter.

### 4.1 Claude Code

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Close and open the terminal:

```bash
claude
```

Choose **Claude account with subscription**, follow the steps in the browser and type `/exit`. Check:

```bash
claude -p "Respondé solo: hola"
```

### 4.2 Codex

```bash
npm install -g @openai/codex
```

```bash
codex login
```

Choose **Sign in with ChatGPT**. Check:

```bash
codex exec --skip-git-repo-check "Respondé solo: hola"
```

### 4.3 OpenCode (for OpenRouter)

```bash
npm install -g opencode-ai
```

If you have credit on OpenRouter, load the key in opensoma: **Configuración → Claves** → name `OPENROUTER_API_KEY`. Then,
in **Editar equipo** (Edit team), a role with **OpenCode** and an `openrouter/…` model.

### 4.4 Others (optional)

| Tool | Install | Sign in |
|---|---|---|
| Cursor | `curl https://cursor.com/install -fsS \| bash` | `agent login` |
| GitHub Copilot | `npm install -g @github/copilot` | `copilot login` |
| Kiro | `curl -fsSL https://cli.kiro.dev/install \| bash` | `kiro-cli login` |
| Qoder | `npm install -g @qoder-ai/qodercli` | `qodercli login` |

After installing, close and open opensoma: in **Configuración → Herramientas de IA** they have to appear installed and
with a session.

---

## Step 5 — Test project (expense log in Python)

A small project to check the complete route on Linux: plan, program, verify with the tests, review, document and save
everything in git.

- **Code:** `gastos/registro.py` (add, list and total per category) with its tests in `tests/`.
- **Team** (`team.yaml`): tech-lead (Claude Code) → dev (Codex) → revisor (reviewer, Claude Code, can send back) →
  documentador (documenter, OpenCode) at closing. Each role with its fallback. It stops once for you to approve the
  plan.
- **Verification:** `python3 -m unittest` (opensoma runs it after each task).
- **Request** (`REQUEST.md`): export and import expenses in CSV and total per month, with tests.

> If you do not have OpenCode with a model, change the documenter to Claude Code in **Editar equipo** (or in
> `team.yaml`, `tool: claude-code`).

### 5.1 Prepare it

```bash
cp -r ~/Downloads/opensoma-linux/proyecto-prueba ~/gastos
```

```bash
cd ~/gastos && git init && git add -A && git commit -m "Inicio"
```

```bash
python3 -m unittest
```

It has to say `OK` (3 tests).

### 5.2 Run it from opensoma

1. **Abrir carpeta…** (Open folder…) → `~/gastos`.
2. **Equipos** (Teams): **prueba-linux** has to appear with its 4 roles.
3. **Sesiones → Nueva sesión** (Sessions → New session):
   - **Qué hay que construir** (What has to be built): `Exportar e importar gastos en CSV y total por mes.`
   - **Especificación → Archivos → Elegir archivos…** (Specification → Files → Choose files…) → `REQUEST.md`.
   - **Poner a trabajar al equipo** (Put the team to work).
4. Approve the tech-lead's plan.
5. When it finishes: `python3 -m unittest` passes with the new tests, the README has the example and the changes are on
   the `feature/<id>` branch with your git data:

```bash
git log --oneline --all | head
```

### What to check to call Linux good

| What | Where |
|---|---|
| opensoma opens and shows the project | The app |
| Choose files opens Ubuntu's file dialog | New session → Specification |
| opensoma's built-in terminal works | Configuración → Consolas (Settings → Consoles) |
| The steps run and are seen live | The session → activity |
| The verification (`python3 -m unittest`) runs and its result appears | The session |
| The commits go out with your name, on `feature/<id>` | `git log` |

If any of this fails, note which screen and the message, and copy the end of opensoma's panel log:

```bash
tail -50 ~/.config/opensoma/logs/panel.log
```

---

## Common problems

| What happens | What to do |
|---|---|
| opensoma does not open from the menu | Open it from the terminal to see the error: `opensoma` (with the `.deb`) or the `.AppImage`. |
| "SUID sandbox" or "user namespaces" error when opening opensoma | Ubuntu 24.04 restricts the sandbox of apps that do not come installed: use the `.deb`, or open the `.AppImage` with `--no-sandbox` to test. |
| The `.AppImage` does not open and talks about FUSE | Install `libfuse2` (22.04) or `libfuse2t64` (24.04). |
| On opening it says `error while loading shared libraries: libasound.so.2` (or another `lib….so`) | A system library the app needs is missing. It happens on a minimal Ubuntu or on WSL with an installer older than the `.deb` requiring it. For that one: `sudo apt install -y libasound2t64` (24.04) or `libasound2` (22.04). For all of them at once: `sudo apt install -y libasound2t64 libgbm1 libdrm2 libxkbcommon0` |
| Choose files does not open the dialog | Type the file's path in the field and click **Sumar** (Add). |
| Claves says "Ahora no están cifradas: opensoma no encontró el llavero de tu sesión" (They are not encrypted now: opensoma did not find your session's keyring) | `secret-tool` is missing: `sudo apt install -y libsecret-tools` and open opensoma again. If it is already there, open opensoma from the desktop session (not over SSH) with the keyring unlocked. The next time you save a key, the ones that were in the file move to the keyring. |
| A tool shows "sin sesión" (no session) | Repeat its login (step 4) and open opensoma again. |
| An installed tool shows "No instalada" (not installed), for example Codex | With an earlier opensoma version this happened with everything installed with `npm install -g` using nvm: update opensoma. If it persists, open a terminal and check the command works there (`codex --version`); if it does not work there either, it is not installed. Then, on the home screen, click **Actualizar** (Refresh) |
| Opening a project goes back to the home screen | It happened with an earlier version installed with the `.deb` or the `.AppImage`: update opensoma. If it persists, the home screen shows the reason at the top ("No se pudo abrir el proyecto: …") |
| Mobile stays on "Esperando la conexión con el puente…" (Waiting for the connection with the bridge…) and never connects | It happened with an earlier version when the PC's saved data came from another install: update opensoma (it now recovers on its own; afterwards you have to sign in to the account and link the phone again). If it persists, the screen shows the reason |
| I installed the new version and it still fails the same way | An old version may still be installed (it was called "opensoma Studio"): remove both with `sudo apt remove -y opensoma opensoma-studio`, install the new `.deb` again (`opensoma_<version>_amd64.deb`, without "studio" in the name) and open it with `/opt/opensoma/opensoma` to be sure which one runs |
