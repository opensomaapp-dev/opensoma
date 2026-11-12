# 1. Prepare Windows

Everything is installed from **PowerShell**. Open it like this: Start menu → type `PowerShell` → **Windows
PowerShell**. When a step says **as administrator**: right click → **Run as administrator**.

> **After each installation, close PowerShell and open it again.** Otherwise Windows does not find the program you
> just installed (it is the most common error).

## 1.1 Allow scripts in PowerShell

Several installers are PowerShell scripts. Allow them only for your user (just once):

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

If it asks, answer `Y` (Yes; `S` on a Spanish Windows).

## 1.2 NVIDIA driver (for local models)

RTX 50 series cards need a recent driver (version 570 or later).

1. Install the **NVIDIA** app from https://www.nvidia.com/en-us/software/nvidia-app/ and update the driver
   (or download the driver by hand: nvidia.com → Drivers → GeForce RTX 5060 Ti → Windows).
2. Restart the PC.
3. Check:

```powershell
nvidia-smi
```

It has to show **NVIDIA GeForce RTX 5060 Ti**, about **8188 MiB** and the driver version.

> The Ryzen 7 5700G also has an integrated graphics card (AMD Radeon). Ollama uses the NVIDIA one automatically; you
> do not need to disable the integrated one.

## 1.3 Node.js (needed by Codex, OpenCode and other AI tools)

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

Close and reopen PowerShell, and check:

```powershell
node --version
```

It has to say `v24` or later (at least `v20`).

## 1.4 Git

```powershell
winget install --id Git.Git -e
```

Close and reopen PowerShell, and check:

```powershell
git --version
```

Set your name and email (the agents' commits are made with this data):

```powershell
git config --global user.name "Your Name"
```

```powershell
git config --global user.email "you@mail.com"
```

## 1.5 Java 21 (the test project is Java / Spring Boot)

```powershell
winget install --id EclipseAdoptium.Temurin.21.JDK -e
```

Close and reopen PowerShell, and check:

```powershell
java -version
```

It has to say `21`.

## 1.6 Maven 3.9

Maven is not in winget. It is installed by hand (5 minutes):

1. Go to https://maven.apache.org/download.cgi and download the **Binary zip archive** (`apache-maven-3.9.x-bin.zip`).
2. Unzip it into `C:\Tools\` (you get `C:\Tools\apache-maven-3.9.x\`).
3. Add its `bin` folder to the PATH:
   - Start menu → type **environment variables** → **Edit environment variables for your account**.
   - Choose **Path** → **Edit** → **New** → paste `C:\Tools\apache-maven-3.9.x\bin` (with your version) → **OK**.
4. Close and reopen PowerShell, and check:

```powershell
mvn -v
```

It has to say `Apache Maven 3.9` and `Java version: 21`.

> Even if the project includes `mvnw.cmd` (Maven Wrapper), it is better to have Maven: the team verifies with `mvn`.

## 1.7 Visual C++ Redistributable (Kiro needs it)

```powershell
winget install --id Microsoft.VCRedist.2015+.x64 -e
```

## 1.8 Docker Desktop (optional)

Only if you want the DevOps agent to test the `Dockerfile` and `docker-compose.yml` it writes:

```powershell
winget install --id Docker.DockerDesktop -e
```

It asks to restart. Without Docker, DevOps still writes the files; it does not run them.

---

## ✔ Step 1 check

```powershell
nvidia-smi; node --version; git --version; java -version; mvn -v
```

All five have to answer without errors. Continue with [2. Install opensoma](02-install-opensoma.md).
