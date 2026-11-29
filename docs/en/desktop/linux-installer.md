# opensoma installer for Linux

It builds two installers of opensoma for 64-bit Linux (x64), with the engine and the interface (the panel)
already built inside. On the PC where it is installed **neither Node nor this repository is needed**. The AI tools are
installed separately ([guide 15](../guide/15-install-on-linux.md), step 4).

| File | What it is | For whom |
|---------|--------|------------|
| `opensoma_<version>_amd64.deb` | Ubuntu and Debian package: installed with `apt`, it stays in the applications menu and brings what it needs from the system | Ubuntu 22.04 or 24.04, Debian 12 |
| `opensoma-<version>-x86_64.AppImage` | A single file that opens without installing | Any distribution (Fedora, Arch…) |

It is the same configuration as the [Windows installer](windows-installer.md) (`desktop/package.json`, `build`
section), with the Linux targets.

> **Status:** the `.deb` has been built, installed on Ubuntu and opens projects. If something fails, note it in
> section 7 (common problems).

## 1. It is built on Linux

The installer is built **on a PC with Linux**, not on Windows: opensoma's built-in terminal (`node-pty`) is native code
and is compiled for the system and for Electron during the build. Any of these works:

- a PC (or virtual machine) with **Ubuntu 22.04 or 24.04**: continue from section 2;
- or **your Windows PC**, with **WSL** (an Ubuntu that runs inside Windows): follow section 1.1, which has the whole
  route.

## 1.1 From your Windows PC (WSL), step by step

WSL is an Ubuntu that runs inside Windows. The installer is built there, on a **copy** of the code inside Linux, and at
the end the `.deb` and the `.AppImage` are copied to a Windows folder.

> **Never build over `/mnt/d/Workspaces/opensoma`** (the Windows folder seen from Linux): the dependencies
> (`node_modules`) are different on each system, and the Windows opensoma would break. Always on the `~/` copy.

### Step 1 — Install WSL with Ubuntu (only once)

Open **PowerShell as administrator** (right click on the Start menu → **Terminal (Admin)**):

```powershell
wsl --install -d Ubuntu-24.04
```

Restart the PC when it asks. Then open **Ubuntu** from the Start menu: the first time it asks for a **Linux** user name
and password (they do not have to be the Windows ones; `sudo` will ask for the password).

If you already have WSL, check that your Ubuntu is version 2:

```powershell
wsl -l -v
```

It has to say `2` in the `VERSION` column.

### Step 2 — What Ubuntu needs (only once)

Everything that follows goes in the **Ubuntu** terminal, not in PowerShell.

```bash
sudo apt update
```

```bash
sudo apt install -y git python3 build-essential curl rsync libsecret-tools
```

**Node.js 22** with nvm (without sudo):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Close the Ubuntu terminal, open a new one and:

```bash
nvm install 22
```

```bash
node --version
```

It has to say `v22…`.

### Step 3 — Copy the code to Linux

From Ubuntu, the `D:` drive is at `/mnt/d`. Copy the code to your Linux folder, without the dependencies or what was
built on Windows:

```bash
rsync -a --delete --exclude node_modules --exclude '.next*' --exclude /desktop/dist --exclude /desktop/build --exclude .wrangler --exclude .expo /mnt/d/Workspaces/opensoma/ ~/opensoma/
```

> The build folders go with their path (`/desktop/build`, with the leading slash). It used to say `--exclude build`,
> and that removes **any** folder named `build`: it took away the screen to build and edit a team, and on Ubuntu that
> screen gave "404". If your copy was made with the old command, copy again with this one. The build now stops if the
> copy is missing a file that is in git.

The next time you want to build a new version, repeat this same command: it updates the copy with the latest from `D:`
(and deletes from the copy what is no longer there).

### Step 4 — The dependencies

For the installer the engine's, the panel's and opensoma's are enough:

```bash
cd ~/opensoma
```

```bash
npm --prefix engine install && npm --prefix panel install && npm --prefix desktop install
```

The first time it takes several minutes. Repeat it after each step 3 in case they changed.

### Step 5 — Build

```bash
cd ~/opensoma/desktop
```

```bash
npm run dist:linux
```

What `npm run dist:linux` does: section 5, point 2.

### Step 6 — Take the installers to Windows

```bash
mkdir -p /mnt/d/Workspaces/instaladores-linux
```

```bash
cp ~/opensoma/desktop/dist/*.deb ~/opensoma/desktop/dist/*.AppImage /mnt/d/Workspaces/instaladores-linux/
```

They end up in `D:\Workspaces\instaladores-linux`, ready to copy to the PC with Ubuntu. They go **outside**
`D:\Workspaces\opensoma` on purpose: building the Windows installer recreates `desktop\dist`.

### Step 7 — A quick test without another PC (optional)

Windows 11 shows the windows of WSL apps, so you can open Linux opensoma right there:

```bash
sudo apt install -y ~/opensoma/desktop/dist/opensoma_*_amd64.deb
```

```bash
opensoma
```

It is useful to see that it opens and loads the panel. **It does not replace the test on a real Ubuntu** (section 6):
WSL has neither the desktop keyring (the keys stay unencrypted) nor the applications menu. To uninstall it from WSL:
`sudo apt remove opensoma`.

## 2. What you need on that PC

If you build from Windows, you already did this in section 1.1: continue in section 6.

The system tools (to compile `node-pty`, git and the encrypted keys):

```bash
sudo apt update
```

```bash
sudo apt install -y git python3 build-essential curl libsecret-tools
```

**Node.js 22** with nvm (without sudo):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Close the terminal, open a new one and:

```bash
nvm install 22
```

```bash
node --version
```

## 3. Get the code and its dependencies

Clone the repository (with your usual access method) into a Linux folder, for example `~/opensoma`, and go in:

```bash
cd ~/opensoma
```

The dependencies of all the parts (engine, panel, opensoma, bridge and app):

```bash
npm run install:all
```

## 4. Change the version (if needed)

The version number comes from `desktop/package.json` (`"version"`) and goes in the installers' names. If it is a new
version, bump it there before building.

## 5. Build the installers

A single step (it builds the panel itself, in `panel/.next-instalador`):

   ```bash
   cd ~/opensoma/desktop
   ```

   ```bash
   npm run dist:linux
   ```

   `npm run dist:linux` does three things:
   - `scripts/stage.cjs` builds the panel in "standalone" mode (only the `node_modules` files it uses at run
     time), starts that panel to check every screen answers, and prepares `desktop/build/opensoma` (with `engine/` and `panel/` inside, as in the repository):
     the engine and the built panel, each one only with its production dependencies (the Linux ones, because they are
     installed on this PC);
   - it recompiles `node-pty` for Electron (`-c.npmRebuild=true`);
   - `electron-builder --linux` builds the `.deb` and the `.AppImage`.

If you want to build only one: `npx electron-builder --linux deb -c.npmRebuild=true` or
`npx electron-builder --linux AppImage -c.npmRebuild=true` (after `npm run stage`).

## 6. What you get and how to test it

| File | What it is |
|---------|--------|
| `desktop/dist/opensoma_<version>_amd64.deb` | The Ubuntu and Debian package |
| `desktop/dist/opensoma-<version>-x86_64.AppImage` | The one that opens without installing |
| `desktop/dist/linux-unpacked/` | The unpackaged app: `./opensoma` opens directly. Useful to test |

**Install the `.deb`** (it also installs whatever is missing from the system):

```bash
sudo apt install ./desktop/dist/opensoma_0.1.0_amd64.deb
```

**opensoma** stays in the applications menu. To uninstall it: `sudo apt remove opensoma`.

**Open the `.AppImage`:**

```bash
chmod +x opensoma-0.1.0-x86_64.AppImage
```

```bash
./opensoma-0.1.0-x86_64.AppImage
```

It needs FUSE: on Ubuntu 22.04 `sudo apt install libfuse2`; on 24.04 `sudo apt install libfuse2t64`.

**What to check** on a PC without Node or the repository:

1. opensoma's **Inicio** (Home) opens.
2. **Abrir carpeta…** (Open folder…) with a test project: the panel loads.
3. The terminals open (for example, a tool's console).
4. **Configuración → Claves** (Settings → Keys): it saves a test key encrypted in the desktop keyring (if it says it was
   left unencrypted, `libsecret-tools` is missing).
5. A short session starts and finishes.

**To work on several PCs: the repository account in git.** The project board, the shared memory and the sessions
that move from one PC to another are stored in the project's remote repository, and for that git has to be able to
**push** with your account without asking. On Windows Git's credential manager takes care of it; Ubuntu does not ship
one, and without it opensoma warns "this PC can read the remote repository but git has no saved account allowed to
push". With GitHub, once on that PC:

```bash
sudo apt install -y gh
```

```bash
gh auth login
```

(choose GitHub.com, HTTPS and sign in with the browser) and then, so git uses that session:

```bash
gh auth setup-git
```

With another server (GitLab, Bitbucket, a company one), the same with its tool or an SSH key. To check it, `git push`
from the project folder has to work without asking for a user.

## 7. Common problems

| What happens | What to do |
|----------|-----------|
| When building the panel: `Cannot find module '../../src/app/.../page.js'` in `validator.ts` (screens that no longer exist) | Old types from another build folder (a weeks-old `panel/.next` that `rsync` doesn't delete). It no longer happens: the build checks types with `panel/tsconfig.instalador.json`, only the code and its own folder. If your copy is older, copy again (step 3) |
| «No se pudo guardar en el tablero del proyecto … could not read Username … terminal prompts disabled» (or "git has no saved account allowed to push") when taking or creating a task | git does not have your repository account saved on that PC: section 6, "To work on several PCs" |
| Compiling `node-pty` fails | The build tools are missing: `sudo apt install -y build-essential python3` and build again |
| The `.AppImage` is built but the `.deb` fails with `Please specify project homepage` | `"homepage"` is missing in `desktop/package.json` (versions before 11/10/2026). It is already added: update the copy (section 1.1, step 3) and build again |
| `Falta compilar el panel en panel/.next…` (the panel has to be built) | Step 5.1 |
| `npm ci falló en …` (npm ci failed in …) | `npm run install:all` at the root, and again |
| The `.AppImage` does not open and talks about FUSE | Install `libfuse2` (22.04) or `libfuse2t64` (24.04) |
| On opening it says `error while loading shared libraries: libasound.so.2` (or another `lib….so`) | A system library the app needs is missing. It happens on a minimal Ubuntu or on WSL with an installer older than the `.deb` requiring it. For that one: `sudo apt install -y libasound2t64` (24.04) or `libasound2` (22.04). For all of them at once: `sudo apt install -y libasound2t64 libgbm1 libdrm2 libxkbcommon0` |
| The `.AppImage` does not open and talks about *sandbox* (Ubuntu 24.04) | Ubuntu limits the sandbox of apps that do not come installed: use the `.deb`, or open it with `--no-sandbox` to test |
| You built from WSL over `/mnt/d/…` (or `/mnt/c/…`) and the Windows opensoma stopped opening terminals | `node-pty` was recompiled for Linux in the Windows folder: on Windows, `npm install` in `desktop` again, and build from the `~/opensoma` copy (section 1.1, step 3) |
| `wsl --install` says virtualization is missing | It has to be turned on in the PC's BIOS (usually called *Intel VT-x* or *AMD-V / SVM*) and the command run again |
| On Ubuntu, **Armar equipo a mano** (Build team by hand) or **editing a team** gives "404" | The copy to WSL was made with `--exclude build` (the old command) and it was missing that screen. Copy again with the command from the step above and build again |
| I installed the `.deb` and it is the previous version | The build stopped and you copied an old installer that was left in `desktop/dist`. The build now deletes the previous ones when it starts: if there is no new `.deb`, look at the error in the terminal. (The final check used to leave the build "Stopped", with no error; that is fixed) |
| In WSL, `npm run dist:linux` takes very long or runs out of memory | WSL uses half of the PC's memory by default: close heavy Windows programs while it builds |

## 8. Pending

- **Signing and a package repository:** today the `.deb` is distributed as a file; there is no `apt` repository.
- **ARM (arm64):** only x64 for now.
- **Automatic updates:** not yet; the new version is installed over the old one.

### If you had the version that was called "opensoma Studio" installed

The package went from `opensoma-studio` to **`opensoma`**, and the program is started with `opensoma` (formerly
`opensoma-studio`).

- When you install the new `.deb`, `apt` **removes the previous package** on its own (the new one replaces it): you
  do not end up with both.
- The settings are moved on their own from `~/.config/opensoma Studio` to `~/.config/opensoma` the first time it opens.
- **You may have to link the phone again**: on Linux that link is stored encrypted with a keyring key named after the
  app, and the name changed. The keys in Configuración → Claves are not affected.
