# SonarQube (on your PC)

**What it does:** it analyzes the project's code and finds bugs, vulnerabilities, *security hotspots*, duplicated
code, *code smells* and missing test coverage. With the integration, an agent reads those results, fixes the code and
analyzes again until the project passes the **Quality Gate** (the quality threshold set by SonarQube).

This document takes everything from scratch: start SonarQube on your PC with Docker, create the token, load it into
opensoma and leave the integration connected and tested.

| | |
|---|---|
| Connection type | Local (command), with your own SonarQube token |
| Server | `mcp/sonarqube`, SonarSource's official image on Docker Hub |
| Name in `team.yaml` | `sonarqube` |
| Key | `SONAR_TOKEN`, in **Configuración → Claves** (Settings → Keys) |
| SonarQube | `http://localhost:9100` (on your PC, with Docker) |

There are four steps, and they take about 15 minutes the first time:

1. Start SonarQube.
2. Sign in and create the token.
3. Set up the integration in opensoma.
4. Test the connection.

---

## 0. What you need

| Program | What for | How to check it |
|---|---|---|
| **Docker Desktop** (Windows and macOS) or **Docker Engine** with Compose (Linux) | Runs SonarQube, its database and the MCP server | In a terminal: `docker version` and `docker compose version` answer without errors |
| 4 GB of free memory for Docker | SonarQube ships Elasticsearch inside, which uses a fair amount | Docker Desktop → **Settings → Resources** |

Docker Desktop must be **open** every time you use SonarQube: if you close it, SonarQube shuts down.

### Only on Linux and on Windows with WSL 2: `vm.max_map_count`

Elasticsearch does not start if the system allows too few memory areas. Check it once:

- **Windows (Docker Desktop with WSL 2):** in PowerShell, `wsl -d docker-desktop cat /proc/sys/vm/max_map_count`.
- **Linux:** `cat /proc/sys/vm/max_map_count`.

If it is below `524288`, raise it:

- **Windows**, for the current session: `wsl -d docker-desktop sysctl -w vm.max_map_count=524288`. To make it
  permanent, create or edit `%USERPROFILE%\.wslconfig` with these two lines and restart Docker Desktop:

  ```ini
  [wsl2]
  kernelCommandLine = "sysctl.vm.max_map_count=524288"
  ```

- **Linux:** `sudo sysctl -w vm.max_map_count=524288`. To make it permanent, add `vm.max_map_count=524288` to
  `/etc/sysctl.d/99-sonarqube.conf`.

On **macOS** nothing is needed.

---

## 1. Start SonarQube

One SonarQube serves all your projects, so it is best to put it in a folder of your own and not inside a project. For
example `C:\Users\<you>\sonarqube` on Windows or `~/sonarqube` on macOS and Linux.

1. Create that folder and, inside it, a **`docker-compose.yml`** file with this:

   ```yaml
   # SonarQube on your PC, on port 9100 (9000 is often taken).
   services:
     sonarqube:
       # SonarQube's Community edition: free, analyzes TypeScript, JavaScript, Java, Python and more.
       image: sonarqube:community
       ports:
         - "9100:9000"
       environment:
         SONAR_JDBC_URL: jdbc:postgresql://sonar-db:5432/sonar
         SONAR_JDBC_USERNAME: sonar
         SONAR_JDBC_PASSWORD: sonar
       volumes:
         - sonar_data:/opt/sonarqube/data
         - sonar_extensions:/opt/sonarqube/extensions
         - sonar_logs:/opt/sonarqube/logs
       depends_on:
         sonar-db:
           condition: service_healthy
       restart: unless-stopped
     sonar-db:
       image: postgres:17-alpine
       environment:
         POSTGRES_USER: sonar
         POSTGRES_PASSWORD: sonar
         POSTGRES_DB: sonar
       volumes:
         - sonar_db:/var/lib/postgresql/data
       healthcheck:
         test: ["CMD-SHELL", "pg_isready -U sonar"]
         interval: 5s
         retries: 20
       restart: unless-stopped
   volumes:
     sonar_data:
     sonar_extensions:
     sonar_logs:
     sonar_db:
   ```

   The password `sonar` belongs to the internal database. It is only used between the two containers and never
   leaves your PC: it is not your SonarQube user's password.

2. In a terminal, inside that folder:

   ```bash
   docker compose up -d
   ```

   The first time it downloads the images (about 1 GB) and takes a few minutes to start.

3. Wait until it is ready. Open `http://localhost:9100/api/system/status` in the browser: it must say
   `"status":"UP"`. While it says `STARTING`, wait and reload.

With `restart: unless-stopped`, SonarQube starts again on its own every time you open Docker Desktop.

> If you use opensoma's **fullstack** or **plataforma** team, its quality role starts SonarQube on its own the first
> time, with this same file and the same port. You still have to do steps 2 and 3: you create the token.

---

## 2. Sign in and create the token

1. Open `http://localhost:9100`.
2. Sign in with user **`admin`** and password **`admin`**. SonarQube asks you to change it right away: set your own
   and keep it in your password manager.
3. Top right, your avatar → **My Account** → **Security** tab.
4. Under **Generate Tokens**:
   - **Name:** `opensoma`.
   - **Type:** **User Token**. It must be a user token: the MCP server needs it to read the projects, the issues and
     the Quality Gate. A *Global Analysis Token* or a *Project Analysis Token* only works for analyzing, and with them
     the integration does not connect.
   - **Expires in:** the period you prefer. When it expires, you make a new one and change it in opensoma (step 5).
5. **Generate**. The token appears (it starts with `squ_`). **Copy it now**: SonarQube does not show it again.

The token is not pasted into any file, chat or terminal: only into opensoma, as in the next step.

---

## 3. Set up the integration in opensoma

### 3.1 Load the token

1. opensoma → **Configuración → Claves** (Settings → Keys).
2. If your team already uses SonarQube (like fullstack), `SONAR_TOKEN` appears under **Las que pide tu equipo** (The
   ones your team needs) with **falta** (missing) and a **Pegá el valor** (Paste the value) field: paste the token and
   press **Guardar** (Save).
3. If it does not appear, press **Agregar una clave** (Add a key) → name **`SONAR_TOKEN`** → paste the token →
   **Guardar**.

It is stored encrypted under your user on the PC, not in the project, and it does not go to git. Afterwards only its
last 4 characters are shown.

### 3.2 The integration

**If your team already has it** (fullstack or plataforma): it is already set up. Go to **Configuración →
Integraciones**, find the **sonarqube** card and continue at step 4.

**If it does not have it**, add it by hand:

1. **Configuración → Integraciones** → scroll down to **Agregar integración** (Add integration) → **Otra integración
   (MCP)** (Other integration) → **Personalizada** (Custom).
2. Fill in the new card:

   | Field | Value |
   |---|---|
   | Name | `sonarqube` |
   | Type | Local (command) |
   | Command | `docker` |
   | Arguments | `run -i --rm -e SONARQUBE_TOKEN -e SONARQUBE_URL mcp/sonarqube` |

3. **+ variable de entorno** (+ environment variable), twice:

   | Variable | Value |
   |---|---|
   | `SONARQUBE_TOKEN` | `${SONAR_TOKEN}` |
   | `SONARQUBE_URL` | `http://host.docker.internal:9100` |

   - In `SONARQUBE_TOKEN` you write `${SONAR_TOKEN}`, with the sign and the braces, **not** the token: opensoma puts in
     the value from Keys when it launches each agent.
   - It is `host.docker.internal`, not `localhost`, because the MCP server runs inside a container, and for it
     `localhost` is the container itself. `host.docker.internal` is your PC.

4. **¿Qué agentes la usan?** (Which agents use it?): tick the role in charge of quality (for example
   `calidad-sonar`) and, if you want, the code reviewer. There is no need to give it to everyone.
5. **Guardar** (Save), top right.

Agents are ticked in the **default team**. For another team, see [custom-integration.md](custom-integration.md),
step 5.

---

## 4. Test that it is connected

1. On the **sonarqube** card, **Probar conexión** (Test connection). The first time it downloads the `mcp/sonarqube`
   image and can take a minute.
2. It must say **Conectada: N funciones disponibles** (Connected: N functions available).

To try it with an agent, in a session of the team:

> *"Using SonarQube, tell me the state of the project's Quality Gate and the 5 most serious issues."*

If the project has never been analyzed, SonarQube does not have it: the quality role analyzes it the first time (with
the scanner, also in Docker) and from then on it sees it.

---

## 5. Day to day

| What | How |
|---|---|
| Turn SonarQube off | In the `docker-compose.yml` folder: `docker compose stop` |
| Turn it on | `docker compose start` (or open Docker Desktop: it starts on its own) |
| Check it is running | `http://localhost:9100/api/system/status` → `"status":"UP"` |
| Change the token (expired or regenerated) | Generate a new one (step 2) → **Configuración → Claves** → `SONAR_TOKEN` → **Cambiar** (Change) |
| Update SonarQube | `docker compose pull` and `docker compose up -d` (the data stays in the volumes) |
| Delete everything, analyses included | `docker compose down -v` |
| Use another port | Change `9100` in `docker-compose.yml` and in the integration's `SONARQUBE_URL` → **Guardar** |
| Use a company SonarQube or SonarCloud | Put its address in `SONARQUBE_URL` and use a token from that server. For SonarCloud, SonarSource's documentation also asks for `SONARQUBE_ORG` with your organization (another **+ environment variable**) |

---

## 6. Common problems

| Problem | What to do |
|---|---|
| `docker compose up` says port 9100 is taken | Another program uses it. Change `"9100:9000"` to another one (for example `"9101:9000"`) and use that number everywhere. |
| `api/system/status` does not answer, or SonarQube stops on its own while starting | Look at `docker compose logs sonarqube`. If it mentions `max_map_count`, do step 0. If it says *OutOfMemory*, give Docker more memory. |
| **Test connection**: `docker` is not found | Docker is not installed or not open. Open Docker Desktop, wait until it says *running*, then close and reopen opensoma. |
| **Test connection**: `docker: unknown command: docker ^run^` | It was an opensoma bug on Windows (it passed the arguments to Docker wrongly). Update opensoma. |
| **Test connection**: *connection refused* or *timeout* | SonarQube is not up (check `api/system/status`), or `SONARQUBE_URL` says `localhost` instead of `host.docker.internal`, or the port does not match. |
| **Test connection**: 401 or *unauthorized* | The token is wrong, expired or not a **User Token**. Make a new one (step 2) and change it in Keys. |
| `SONAR_TOKEN` says **falta** (missing) | It was not loaded, or it was loaded under another name. It must be called exactly `SONAR_TOKEN`. |
| The integration cannot be saved: "trae una clave escrita" (has a written key) | You pasted the token into `SONARQUBE_TOKEN`. `${SONAR_TOKEN}` goes there; the token goes in Keys. |
| **Guardar** (Save) does not turn on when changing the data | Update opensoma: earlier versions lost what you typed while a session was working. |
| The agent says the project does not exist in SonarQube | It has not been analyzed yet. Ask the quality role to analyze it first. |
| You forgot the `admin` password | The integration does not need it (it uses the token). If you still want to sign in, reset everything with `docker compose down -v` (it deletes the analyses) and you are back to `admin` / `admin`. |

More on adding integrations by hand: [custom-integration.md](custom-integration.md).
