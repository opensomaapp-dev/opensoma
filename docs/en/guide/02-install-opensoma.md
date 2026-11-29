# 2. Install opensoma

opensoma is an app: **opensoma**. On Windows it is installed with its installer, which brings everything
inside. opensoma does not need Node (some AI tools do, document 1). On Linux, follow
[document 15](15-install-on-linux.md). The phone app is separate (document 9).

## 2.1 With the installer (recommended)

1. Double click **`opensoma-Setup-<version>.exe`**.
2. Windows will show **"Windows protected your PC"** (the installer is not signed yet): click **More info → Run
   anyway**.
3. Choose the folder (the suggested one is fine) and **Install**. It does not ask for administrator permissions.
4. Open **opensoma** from the desktop or the Start menu.

The first time it takes a little longer to open the panel.

> Avoid opening projects in folders inside OneDrive: it locks files while it syncs.

## 2.2 From source (to develop opensoma)

Only if you are going to work on opensoma itself: [build and run](../development/build-and-run.md).

## 2.3 Agent packs

Teams come in **packs** (a `.zip` with agents, skills, rules, templates and ready-made teams), for example
`java-v8.4.zip` for the backend team (document 5). In each project: opensoma → **Abrir carpeta…** (Open folder…) → the
folder (the first time it offers to prepare it) → **Equipos → Importar equipo** (Teams → Import team). The teams the file brings end up installed and compiled (you
see them in **Equipos instalados**, Installed teams); if the project had none, the first one becomes the default.

## 2.4 Updating later

- **opensoma:** install the new `.exe` on top. Your projects and your settings (`C:\Users\<you>\.opensoma`) are not
  touched.
- **A new pack** (e.g. `java-v8.5.zip`): import it again in the project (**Equipos → Importar equipo**). The team
  you already had is not replaced: the file's one stays in **Equipos instalados**; to work with it, click **Usar por
  defecto** (Use as default) on its card (or choose it when you create the session).

---

## ✔ Step 2 check

opensoma opens and, in **Configuración → Herramientas de IA** (Settings → AI tools), it lists what is missing to work.
Continue with [3. Install the agents](03-agents.md).
