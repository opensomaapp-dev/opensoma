# opensoma installer for Windows

It builds `desktop\dist\opensoma-Setup-<version>.exe`. That installer:

- installs opensoma **for the user**, without administrator permissions (it lets you choose the folder);
- creates the shortcuts on the desktop and in the Start menu;
- brings the engine and the interface (the panel) already built inside: on the PC where it is installed **neither Node
  nor this repository is needed**. The AI tools (Claude Code, Codex…) are installed separately
  ([guide 3](../guide/03-agents.md)).

Other systems: [Linux installer](linux-installer.md). How to build everything from the code to develop:
[Build and run](../development/build-and-run.md).

## 1. What you need

- 64-bit Windows 10 or 11, with **Node.js 22.6 or newer** and **git**.
- The repository with its dependencies installed: `npm run install:all` at the root
  ([Build and run](../development/build-and-run.md), section 3.1).
- About 2 GB free (the build copies the engine and the panel with their dependencies).

## 2. Change the version (if needed)

The version number comes from `desktop\package.json` (`"version": "0.1.0"`) and goes in the installer's name. If it is
a new version, bump it there before building.

## 3. Build the installer

A single step, in the `desktop` folder. You can do it **with opensoma open**: the panel is built in a separate folder
(`panel\.next-instalador`) and does not touch the `panel\.next` used by the app opened from the code.

```powershell
cd D:\Workspaces\opensoma\desktop
```

```powershell
npm run dist
```

It takes about 8 minutes. `npm run dist` does two things:

- `scripts/stage.cjs` **builds the panel** in Next's "standalone" mode and prepares `desktop\build\opensoma` with
  `engine\` (the engine: `bin`, `src`, `pack`, with its production dependencies) and `panel\` (the built interface, a
  `server.js` that starts it and **only the `node_modules` files it uses at run time**). That is about 6 thousand
  files; with the whole `node_modules` it was 51 thousand, which is why installing took so long (Windows copies small
  files slowly and the antivirus checks each one). At the end it **starts that panel and requests every screen**: if
  something it needs was left out, the build stops there with the error instead of failing on the PC of whoever
  installs it;
- `electron-builder --win` builds the installer (NSIS) with opensoma and that folder inside.

**Do not build two installers at once** (two terminals, or you and an agent): both write to `desktop\build` and
`desktop\dist` and the result ends up mixed.

The `panel\.next-instalador` folder is kept so the next build is faster. To delete it, use
`cmd /c "rd /s /q .next-instalador"` from `panel` (`rd`, not `Remove-Item`: it has shortcuts to packages in
`node_modules`).

## 4. What you get

| File | What it is |
|---------|--------|
| `desktop\dist\opensoma-Setup-<version>.exe` | The installer, to distribute (~150 MB) |
| `desktop\dist\win-unpacked\` | The app without installing: `opensoma.exe` opens directly. Useful to test before distributing |
| `desktop\build\opensoma\` | What travels inside (engine and panel). It is rebuilt on each `npm run dist` |

### If you had the version that was called "opensoma Studio" installed

The app and its installer are now called **opensoma** (formerly "opensoma Studio" and
`opensoma-Studio-Setup-<version>.exe`). When you install the new one on top:

- **It replaces the previous one**: it is the same app for Windows (same identifier), you do not end up with two. The
  shortcuts are now called "opensoma".
- **Your settings are kept.** The first time it opens, the app moves its data folder (recent projects, language, the
  phone link) from `%APPDATA%\opensoma Studio` to `%APPDATA%\opensoma`. If it cannot move it, it keeps using it
  where it is.
- Keys, sessions and projects are not touched: they live in `%USERPROFILE%\.opensoma` and in each project.

## 5. Test it

1. Open `desktop\dist\win-unpacked\opensoma.exe`: it has to open **Inicio** (Home).
2. Install the `.exe` on a PC (or a user) **without** Node or the repository, open a test project and check that the
   panel loads, that the terminals open and that a short session starts.
3. Windows shows **«Windows protected your PC»** (SmartScreen) because the installer is not signed: **More info → Run
   anyway**.

Installing a new version over the previous one updates it; the projects and the configuration (`~/.opensoma`) are not
touched.

## 6. Other commands

| Command (in `desktop`) | What it does |
|-----------------------|----------|
| `npm run stage` | Only prepares `build\opensoma` (engine and panel with their production dependencies), without building the installer |
| `npm run icon` | Regenerates the icons of the whole app (`resources\icon.png`, `resources\icon.ico`, the panel and the phone) from the brand: see `assets/brand/README.md` |

## 7. Common problems

| What happens | What to do |
|----------|-----------|
| `npm error Missing script: "dist"` | You ran it in `panel`: the build is in `desktop` (`cd D:\Workspaces\opensoma\desktop`, step 3) |
| `El panel armado no anda: …` (the built panel does not work) | The final check found a screen that fails or a package that does not load (it says which, with the last lines of the log). It is almost always a package the panel looks up by its path and Next cannot see: add it to `EXTRA` in `desktop\scripts\stage.cjs` |
| `npm ci falló en …` (npm ci failed in …) | The dependencies are missing or the `package-lock.json` does not match: `npm run install:all` at the root, and again |
| The build cannot delete `desktop\dist` | The `win-unpacked` app or the installer is open: close them |
| The installed `.exe` does not open the panel | Check the log: in opensoma, **Proyecto → Registro del panel** (Project → Panel log) |

## 8. Pending

- **Code signing:** without a certificate, Windows shows «Unknown publisher» when installing.
- **Size:** ~300 MB; most of it is Next.js. It can be shrunk with Next's `standalone` output.
- **Automatic updates:** not yet; each version is installed over the previous one.
- **macOS:** not built yet.
