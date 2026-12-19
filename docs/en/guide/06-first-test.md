# 6. Step-by-step test

We are going to put the backend team to work on a real service (`wa-users-service`, from the `wa-banking-channel`
repository) with a small order, and measure how each agent performs, especially the local ones.

> The team always works on a **new branch** (`feature/<id>`), in the same project folder: the branch you start from
> (e.g. `main`) is not touched until you decide to integrate. If you switch branches in the meantime, when you resume
> or approve, opensoma goes back to the run's branch on its own.

## 6.1 Prepare the project

```powershell
cd C:\Workspaces
```

```powershell
git clone https://github.com/malbarracin/wa-banking-channel
```

```powershell
cd C:\Workspaces\wa-banking-channel\services\wa-users-service
```

Open the service in opensoma: **Abrir carpeta…** (Open folder) →
`C:\Workspaces\wa-banking-channel\services\wa-users-service`. The agents write the code **in this same folder**. The
first time, opensoma offers to prepare it: accept. It creates `.opensoma/` (board, specifications and library),
`project.yaml`, `AGENTS.md` and writes the exclusions to `.git/info/exclude` (local: nothing of opensoma goes into the
repository, and `.gitignore` is not touched).

Import the backend team: **Equipos → Importar equipo** (Teams → Import team) →
`java-v8.4.zip`. The `backend-java` team (and its variants) ends up installed.

## 6.2 Fill in the project's identity

The simplest way is from the app: **Sesiones → Revisar que esté todo listo → Datos del proyecto → Completar**
(Sessions → Check that everything is ready → Project data → Fill in); it also opens on its own when you launch an order
and something is missing. You enter each value in a form and opensoma saves it in `project.yaml`.

If you prefer to edit the file, open `project.yaml` (with Notepad or Cursor) and leave it like this:

```yaml
project:
  name: wa-users-service
  description: Users service of the bank's WhatsApp channel

java:
  group_id: com.bank
  base_package: com.bank.users

requirements:
  source_name: Notion
  source_url: https://www.notion.so/...   # the link to your specification
```

The agents use `group_id` and `base_package` for the Java packages: they do not guess them. The pack already adds the
`java:` section with example values (`com.example`): replace them. If the example values stay, opensoma does not start
the run and reminds you what to fill in (so the tech lead does not get stuck halfway).

> `project.yaml` does not go into the repository (it is excluded in `.git/info/exclude`): there is no need to commit it.

## 6.3 Connect Notion (if the specification is there)

In opensoma, **Configuración → Integraciones → Notion → Conectar** (Settings → Integrations → Notion → Connect). The
browser opens: authorize access to the specification's pages. The permission is saved in `.opensoma/` (outside the
repository).

> No Notion? You can pass the specification as a file or write it in the order (6.6).

## 6.4 Review the team

In opensoma, **Equipos** (Teams): it has to list the 10 agents with their tool and model, for example:

```
analista       cursor · auto
arquitecto     cursor · auto
tech-lead      codex
dev-backend    claude-code ×2
tester         codex
reviewer       cursor · auto
devops         codex
documentador   opencode · openrouter/… (free)
pr-publisher   claude-code
pr-reviewer    copilot · auto
```

(With the `backend-java-local` variant, devops and documenter appear with `opencode · ollama/… (local)`.)

In **Armar equipo** (Build team) you can change anything; for this test leave it as it comes.

## 6.5 Check that everything is ready

A check of everything needed, without spending anything: the project (git, identity, test command), each tool of the
team with its session, the connections (Notion) and, if the team uses local models, Ollama. In opensoma:
**Sesiones → Nueva sesión → Revisar que esté todo listo** (Sessions → New session → Check that everything is ready). If
something fails, it tells you what is missing and where to fix it.

### Only with the local variant: quick model test (2 minutes)

If you use `backend-java-local`, confirm that OpenCode + Ollama answers in this project (it only reads, it does not
modify anything):

```powershell
opencode run --model ollama/qwen3:8b "Read pom.xml and tell me in one line which Spring Boot version it uses. Do not modify anything."
```

While it answers, in another window `ollama ps` has to say `100% GPU`. Note how long it took.

## Before launching: clean git

opensoma needs the service folder without uncommitted changes and on the branch you want to start from (it creates the
run's branch on its own):

```powershell
git checkout main
```

```powershell
git pull
```

```powershell
git status -- .
```

There is no need to commit anything of opensoma: its files are excluded in `.git/info/exclude`, which is not pushed. The
sessions' commits are made with your git identity and on a `feature/<id>` branch. And what the agents write
(documents, PRs, Notion pages) does not mention opensoma or the session number either: it stays as your team's work.
The exception is when the request is precisely about opensoma.

If `git status -- .` shows other changes of yours, commit or discard them (`git restore .`). If you forget, opensoma
does not start and tells you which files are changed.

## 6.6 First run

A small order, to measure without spending much:

In opensoma, **Sesiones → Nueva sesión** (Sessions → New session), or in the **Oficina** (Office):

- **Qué hay que construir** (What has to be built):
  `Agregar un endpoint GET /api/v1/users/search?email= que busque usuarios por email (coincidencia parcial, sin distinguir mayúsculas), con paginación y tests.`
  (the order can be written in any language; this one asks for a search-by-email endpoint, case-insensitive partial
  match, with pagination and tests).
- **Especificación** (Specification): the Notion link (or leave it empty for this order). If they are files, choose
  **Archivos** (Files) and click **Elegir archivos…** (Choose files): the file explorer opens and you can choose one or
  several from any folder or drive (for example, the request and the material to work with). What is outside the
  project, opensoma copies to `specs/fuentes/` so the team can read it; the team reads them all before planning.
- **Poner a trabajar al equipo** (Put the team to work).

Before starting, opensoma checks everything: tools installed and signed in, Ollama running, the models downloaded and
the project's identity. If something is missing, it tells you exactly what and how to solve it, without spending
anything. It also warns you if some plan is running low (for example, Claude at more than 80% of its 5-hour window).

**How much is left in each plan:** on opensoma's home screen, **Uso de los planes** (Plan usage): the percentage used of
Claude's and Codex's 5-hour window and week, when they renew and, at the current pace, at what time they would run out;
Kiro's credits this month and how many it would be at the end of the month. It is filled in with the first step of
each tool (it is what each one reports when it works).

### What you will see

In the session (or in the Office), live: which agent is working, in which tool (with its icon), which files it touches,
the task board and the cost.

1. **Analyst (Cursor)** writes the requirements → **asks for your approval**. In the session: **Ver cambios** (See
   changes) to read what it wrote, and **Aprobar y seguir** (Approve and continue), or **Pedir cambios** (Request
   changes) with your comment. Also from the phone.

2. **Architect (Cursor)** and **tech lead (Codex)**: architecture and tasks on the board (2 to 5 tasks for this order).
3. **For each task:** dev (Claude Code) → tester (Codex) → reviewer (Cursor). If the reviewer requests changes, it goes
   back to the dev. After each task, `mvn -q -B test`.
4. **Closing:** DevOps (Codex) and documenter (OpenCode). With the local variant, both work with local models: they
   take longer per step, but cost nothing. If one of them finds something wrong in what another did (for example, the
   documenter sees that a response is not the one the specification asks for), it hands it back to whoever did it,
   who fixes it, and then finishes its own part: you see it in the session as one more handback.
5. **Delivery:** the pr-publisher (Claude Code) opens the pull request and the pr-reviewer (Copilot) reviews it. The
   `ENTREGA.md` report is left (in the session, or in `.opensoma\runs\<id>\ENTREGA.md`), and the run is **Terminada**
   (Finished).

### Stop or resume

- **Stop now** (cuts all agents): the **Detener** button in the session.
- **Resume** where it left off: the **Retomar** button.

There are caps so it does not spend too much: USD 30 per run (what Claude reports), 3 attempts per task and 150 steps.

## 6.7 Review the result

```powershell
git log --oneline main..feature/<id>
```

```powershell
git diff main...feature/<id> --stat
```

```powershell
mvn -q -B test
```

(If the main branch is called `master`, use `master` instead of `main`.)

### Pull request

The team opens the pull request: in the **Entrega** (Delivery) stage, the pr-publisher publishes the `feature/<id>`
branch and opens the pull request against the branch you started from, and the pr-reviewer reviews it. In the finished
session you open it with **Ver pull request** (See pull request).

For it to be able to publish you need the GitHub CLI with your session (once):

```powershell
winget install --id GitHub.cli -e
```

```powershell
gh auth login
```

If your team has no delivery role, the work stays on the branch and you integrate it by hand, like any other:

```powershell
git checkout main
```

```powershell
git merge feature/<id>
```

### Review the documentation

- `README.md` in the service folder, with how to run it, the API and the errors.
- Swagger: start the service (`mvnw spring-boot:run`) and open http://localhost:8080/swagger-ui.html: each endpoint has
  to have request examples and examples of each response (errors too).
- `delivery/openapi/openapi.json` and `.yaml`.
- Postman: import `delivery/postman/*.postman_collection.json` and the `*.postman_environment.json`, and run the
  collection with the Runner (with the service running).
- Bruno: Open Collection → `delivery/bruno/<artifactId>/` (or import the Postman JSON).

## 6.8 What to measure (spreadsheet)

Fill in this table: with it we decide which agents are worth keeping local and with which model.

| Agent | Tool / model | Steps | Time per step | Did it do its part well? | Notes |
|---|---|---|---|---|---|
| analista | Cursor auto | | | | |
| arquitecto | Cursor auto | | | | |
| tech-lead | Codex | | | | |
| dev-backend | Claude Code | | | | did it reach the limit? |
| tester | Codex | | | | |
| reviewer | Cursor auto | | | | how many send-backs? |
| devops | Codex (or the local model) | | | | correct Dockerfile? |
| documentador | OpenCode (or the local model) | | | | complete README? Swagger with examples? Do Postman/Bruno import and run? |
| pr-publisher | Claude Code | | | | did it open the pull request? |
| pr-reviewer | GitHub Copilot | | | | did it request changes? |

Useful data:

- **Time and result of each step:** in the session, each step.
- **Card usage:** `ollama ps` and `nvidia-smi` while a local agent works.
- **Kiro credits** (only with the `backend-java-kiro` variant): they appear in the step of each Kiro agent.
- **Full log:** `.opensoma\runs\<id>\` (the prompt and the output of each step).

## 6.9 Second test (optional: compare with local models)

Only if you have a PC that runs local models (document 4). Switch to the `backend-java-local` team (in **Equipos →
Equipos instalados**, **Usar por defecto** on its card) and repeat a similar order to compare in the
spreadsheet. Then you can try other models:

Change only the documenter and repeat a similar order:

1. Download the model: **Armar equipo → Calidad y límites → Modelos de Ollama** → `qwen3:14b`.
2. **Armar equipo** → documenter → **Modelo:** `qwen3:14b (local, gratis)` → **Guardar y generar agentes** (Save and
   generate agents).
3. A new small order, and compare in the spreadsheet: time per step against quality.

The same for DevOps with `qwen3-coder:30b` (slower, better code).

## 6.10 What to send me after testing

- The spreadsheet from 6.8.
- The run's `ENTREGA.md` (`.opensoma\runs\<id>\ENTREGA.md`).
- If something failed: the error message and the folder of the step that failed (`.opensoma\runs\<id>\steps\<step>\`).

If something does not work: [7. Troubleshooting](07-troubleshooting.md).
