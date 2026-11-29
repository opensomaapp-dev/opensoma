# Custom integration (by hand)

**What for:** to connect a service that is **not in the list** under Integrations, for example SonarQube, an internal
company tool or an MCP server you found online. If the service is in the list, use that one: it connects on its own
and none of this is needed.

Each integration is an **MCP server**. What you enter by hand is how that server is started (or where it is) and what
data it needs. The service itself gives you that data, usually in a section of its documentation called *MCP*, *MCP
server* or *Model Context Protocol*.

---

## 1. Before you start: which type it is

Check in the service's documentation which of these cases is its own. That is what you will pick in **Tipo** (Type).

| Type in opensoma | When | What the service gives you | Example |
|---|---|---|---|
| **Local (comando)** (Local, command) | The server runs on your PC | A command to start it (`npx …`, `docker run …`, `uvx …`) and sometimes environment variables | SonarQube, Context7, Playwright |
| **Remoto con token** (Remote with token) | The server is on the internet and asks for a key | An address (`https://…/mcp`) and a header with the key (`Authorization: Bearer …`) | GitHub with a token |
| **Remoto con login (OAuth)** (Remote with login) | The server is on the internet and you sign in with your account | Just the address (`https://…/mcp`) | Notion, Linear, GRYDEX |
| **Remoto con el login de cada herramienta** (Remote with each tool's login) | The service does not accept opensoma's login and each AI tool signs in on its own | Just the address | Figma |

If you are unsure between the two remote ones, try **Remote with login (OAuth)** first: if the service accepts it, no
key is needed.

**What you need installed** depends on the command: `npx` needs Node.js, `docker` needs Docker Desktop open and `uvx`
needs uv (Python).

---

## 2. Create the integration

1. opensoma → **Configuración → Integraciones** (Settings → Integrations).
2. Scroll down to **Agregar integración** (Add integration) → group **Desarrollo y documentación** (Development and
   documentation) → card **Otra integración (MCP)** (Other integration) → **Personalizada** (Custom). A new card
   appears at the top, with the technical settings open.
3. **Nombre** (Name): a short lowercase word with no spaces (letters, numbers, `-` and `_`). For example `sonarqube`.
   It is how the agents will know it, and it is best not to change it later.
4. **Tipo** (Type): the one from step 1.
5. Fill in what that type asks for (step 3).
6. **Guardar** (Save), top right. Until you save, you cannot test or connect it.

---

## 3. What each type needs

### Local (command)

- **Comando** (Command): the program alone (`npx`, `docker`, `uvx`, `node`…).
- **Argumentos** (Arguments): everything after the program, separated by spaces, exactly as the documentation gives it.
- **+ variable de entorno** (+ environment variable): one row per variable the server asks for. The name on the left
  (`SONARQUBE_URL`) and the value on the right.

Arguments are split at every space and there are no quotes: an argument cannot contain spaces. If the service needs
that, pass it as an environment variable.

### Remote with token

- **URL**: the server's address (`https://…/mcp`).
- **+ variable de encabezado** (+ header variable): the header the service asks for. It is almost always
  `Authorization` with the value `Bearer ${YOUR_KEY_NAME}`.

### Remote with login (OAuth) or with each tool's login

- **URL**: the server's address. No variables: access is obtained when connecting (step 5).

---

## 4. Keys are never written on the card

A secret value (a token, a password, an API key) is **not written** as the variable's value. A reference goes there
instead: `${NAME}`, for example `${SONAR_TOKEN}`. Use uppercase letters, numbers and `_`.

After saving, the card shows **Credenciales** (Credentials) with one row per `${NAME}`. Paste the real value there and
press **Guardar** (Save) on that row. It is stored encrypted in **Configuración → Claves** (Settings → Keys), only on
your PC. opensoma fills it in only when launching each agent: it is not in any project file or in git. If you paste a
known key straight into the value (`ghp_…`, `sk-…`), opensoma does not let you save.

What is **not** secret (an address, a port, a project name) is written as is.

---

## 5. Choose who uses it, connect and test

1. On the card, **¿Qué agentes la usan?** (Which agents use it?): tick only the roles that need it → **Guardar**.
2. If it is **Remote with login (OAuth)**: **Conectar con …** (Connect with …) → the service's login opens in your
   browser → **Allow** → you go back to opensoma and **Conectado** (Connected) appears on its own. If it is **with each
   tool's login**: under **Cuenta** (Account), press **Conectar** in each tool.
3. **Probar conexión** (Test connection): starts the integration the way an agent would and shows *Connected: N
   functions available*. If it fails, it shows why (see step 8).

Sessions that start **after** saving get the integration. Those already running do not.

From **Configuración → Integraciones** the agents are ticked in the **default team** (the one marked that way in
**Equipos** (Teams)). To give it to another team, mark it as default, tick its agents here and set back the one you
had. **Equipos → Integraciones → Nueva integración** (Teams → Integrations → New integration) only shows the ones in
the list.

---

## 6. Changing it later

On its card, **Ver configuración técnica** (Show technical settings) → change what you need → **Guardar**. To change a
key, paste the new value in **Credenciales** (or in **Configuración → Claves**).

If the integration came with a team (like `sonarqube` in the fullstack team), it is edited the same way, on this same
screen.

---

## 7. Complete examples

Context7, GitHub and Linear are already in the list (use that one for them): here they serve as a model of each type,
to copy the shape with another service.

### SonarQube (local, in Docker)

With SonarQube running on your PC on port 9100 and a token you generated in SonarQube (**My Account → Security →
Generate Token**):

| Field | Value |
|---|---|
| Name | `sonarqube` |
| Type | Local (command) |
| Command | `docker` |
| Arguments | `run -i --rm -e SONARQUBE_TOKEN -e SONARQUBE_URL mcp/sonarqube` |
| Variable `SONARQUBE_TOKEN` | `${SONAR_TOKEN}` |
| Variable `SONARQUBE_URL` | `http://host.docker.internal:9100` |

The whole walkthrough (start SonarQube, create the token and connect it): [sonarqube.md](sonarqube.md). In **Credenciales** you paste the token in `SONAR_TOKEN`. Use `host.docker.internal`, not `localhost`: the MCP server
runs inside a container, and for it `localhost` is the container itself. If your SonarQube is on another machine or
on SonarCloud, put that address.

### A server from npm (local)

| Field | Value |
|---|---|
| Name | `context7` |
| Type | Local (command) |
| Command | `npx` |
| Arguments | `-y @upstash/context7-mcp` |

No variables: it asks for no keys.

### A remote server with a token

| Field | Value |
|---|---|
| Name | `github` |
| Type | Remote with token |
| URL | `https://api.githubcopilot.com/mcp/` |
| Header `Authorization` | `Bearer ${GITHUB_TOKEN}` |

### A remote server with login

| Field | Value |
|---|---|
| Name | `linear` |
| Type | Remote with login (OAuth) |
| URL | `https://mcp.linear.app/mcp` |

After saving: **Conectar con linear** (Connect with linear).

---

## 8. Common problems

| Problem | What to do |
|---|---|
| **Guardar** (Save) does not turn on | You have not changed anything yet. If what you type erases itself, update opensoma: earlier versions lost what you typed while a session was working. |
| **Probar conexión** (Test connection) is grey | There are unsaved changes: **Guardar** first. |
| "necesita un comando o una dirección" (needs a command or an address) | The **Comando** (if local) or the **URL** (if remote) is missing. |
| "trae una clave escrita" (has a written key) | You pasted a key's value in a variable. Change it to `${NAME}` and load the value in **Credenciales**. |
| "Nombre de conexión inválido" (invalid connection name) | Only lowercase letters, numbers, `-` and `_`, starting with a letter. |
| Does not connect: `npx`, `docker` or `uvx` is not found | That program is not installed (or Docker Desktop is not open). Close and reopen opensoma after installing it. |
| Does not connect and the service is on your PC | If the command is `docker`, the service's address must be `host.docker.internal`, not `localhost`. |
| Connects but gives 401 or *unauthorized* | The key is wrong, expired or lacks permissions. Load a new one in **Credenciales**. |
| **Conectar con …** fails on a remote with login | The service does not accept opensoma's login: try **Remote with each tool's login** or **Remote with token**. |
| An agent does not use it | Is its role ticked? Did you save? Did the session start after saving? |

If you use the service often, it can be added to the Integrations list so it connects without entering anything by
hand: [add-an-icon.md](add-an-icon.md) explains how an integration is added to the catalog.
