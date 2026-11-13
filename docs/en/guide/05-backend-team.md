# 5. The backend team (pack java-v8.4)

The `java-v8.4.zip` pack brings the **skills** and **rules** for Java / Spring Boot / Maven microservices and **three
ready-made teams** that split the work according to what each tool costs:

- **`backend-java`** (installed by default): **no local models** and no Kiro. It works on any PC with the tools
  installed: it needs neither Ollama nor a graphics card.
- **`backend-java-kiro`** (optional): analyst, architect and documenter with **Kiro** (its free credits).
- **`backend-java-local`** (optional): DevOps and documenter work with **local models** (Ollama). Only if you have a PC
  that runs them well (document 4).

The variants are added from **Equipos → Equipos de tus packs → Instalar** (Teams → Teams from your packs → Install)
and are chosen when you create the session (or left as the default team).

## 5.1 How the team works

```
                 PLANNING                               FOR EACH TASK                        CLOSING                    DELIVERY
 analista ──► arquitecto ──► tech-lead ──► dev-backend ×2 ──► tester ──► reviewer       devops ──► documentador     pr-publisher ──► pr-reviewer
 (Cursor)     (Cursor)       (Codex)       (Claude Code)      (Codex)    (Cursor)        (Codex)    (OpenCode)       (Claude Code)    (Copilot)
    │                                            ▲                           │
    └─ asks for your approval                     └──── if something must be fixed ──┘
```

1. **Planning:** the analyst reads the specification (Notion) and writes the requirements; the architect defines the
   structure; the tech lead splits the work into small tasks on the board.
2. **For each task:** a dev codes it (two of them work at the same time, each in their own copy), the tester writes and
   runs the tests, the reviewer reviews. If they find problems, it goes back to the dev with the numbered list.
   After each task is integrated, `mvn -q -B test` runs: if it fails, it goes back to the dev with the error.
3. **Closing:** DevOps writes the Dockerfile, compose and CI. The documenter leaves the `README.md`, Swagger with
   examples on every endpoint (and `delivery/openapi/openapi.json` and `.yaml`), the **Postman** collection with its
   environment, the **Bruno** collection and `delivery/` (API usage, architecture and QA manual).
4. **Delivery:** the pr-publisher publishes the branch and opens the **pull request** on GitHub; the pr-reviewer reviews
   it there and asks for changes if needed.
5. At the end opensoma leaves the **`ENTREGA.md`** report (in `.opensoma\runs\<id>\`) with a summary of what was done.

If an agent has a question, it asks another one (for example, the dev asks the architect) and continues with the
answer.

## 5.2 Who uses what, and why (`backend-java`)

| Agent | Tool | Model | Cost | Why there | If it runs out, continues in |
|---|---|---|---|---|---|
| **analista** | Cursor | auto | 🟢 No cost to you | Reads the specification and writes requirements: few steps | Claude Code → Codex → Copilot |
| **arquitecto** | Cursor | auto | 🟢 No cost to you | Same as the analyst | Claude Code → Codex → Copilot |
| **tech-lead** | Codex | Codex's | 🔵 Paid | Plans well and leaves the Claude plan free for coding | Claude Code → Cursor → Copilot |
| **dev-backend ×2** | Claude Code | Claude's | 🔵 Paid | It is the one that works the most and where code quality matters most | Codex → Cursor → Copilot |
| **tester** | Codex | Codex's | 🔵 Paid | Writes and runs tests; a plan different from the devs' spreads the usage | Claude Code → Cursor → Copilot |
| **reviewer** | Cursor | auto | 🟢 No cost to you | Only reads and gives an opinion (few tokens); reviews with a different model than the one that wrote | Codex → Claude Code → Copilot |
| **devops** | Codex | Codex's | 🔵 Paid | Writes the Dockerfile, compose and CI and tests the commands | Claude Code → Cursor → Copilot |
| **documentador** | OpenCode | a free OpenRouter model | 🟢 Free | README, Swagger with examples and `openapi.json`, Postman and Bruno collections: 1 or 2 steps per run | Cursor → Codex → Copilot |
| **pr-publisher** | Claude Code | Claude's | 🔵 Paid | Publishes the branch and opens the PR (on Windows, the Codex sandbox does not let git use your credentials for the push) | Cursor → Copilot → Codex |
| **pr-reviewer** | GitHub Copilot | auto | 🟢 Free | Reviews the PR on GitHub with another model | Cursor → Codex → Claude Code |

**Legend:** 🔵 Paid = uses your USD 20 plan · 🟢 Free = free plan or paid by someone else.

### `backend-java-local` variant (optional, with local models)

The same as the previous one, except DevOps and documenter:

| Agent | Tool | Model (example) | Cost | If the local model cannot finish |
|---|---|---|---|---|
| **devops** | OpenCode | `ollama/qwen2.5-coder:7b` | 🟣 Local | continues in Codex |
| **documentador** | OpenCode | `ollama/qwen3:8b` | 🟣 Local | continues in Codex |

🟣 Local = runs on your PC: free and private. The models are examples: choose the ones that fit your PC (document 4). A
local model does not run out, but it may not manage a part (it fails, or finishes without answering with the
`RESULTADO` line): then the step moves to Codex and you see it in the live activity. If you prefer it not to spend
anything, remove its fallback in the app: the step is retried with the local model.

**How much it spends:** a medium run (a service with 6 to 10 tasks) can use the whole 5-hour limit of Claude Pro on the
devs and a portion of Codex's (tech lead, tester and DevOps). Analyst, architect, reviewer, documenter and PR reviewer
go on free plans (Cursor auto, OpenRouter, Copilot). With the `backend-java-kiro` variant, analyst, architect and
documenter spend 2 to 5 Kiro credits per run. With the local variant, DevOps and documenter spend nothing. If Claude
reaches its limit, the devs continue in Codex and then in Cursor, without losing work.

## 5.3 Which skills and rules each agent gets

| Agent (base) | Skills | Rules |
|---|---|---|
| analista (`functional-analyst`) | functional-analyst-specs | core, clarifying-questions, java-project-identity, stack |
| arquitecto (`planner`) | backend-java-architect, java-microservices, java-spring-development, backend-java-scaffold, api-versioning, error-contract | core, architecture, stack, java-project-identity |
| tech-lead (`tech-lead`) | tech-lead-backlog, backend-java-architect, java-microservices | core, board-coverage, clarifying-questions, architecture, stack, quality-gates, java-project-identity |
| dev-backend (`feature-executor`) | backend-java-feature, java-spring-development, java-maven, maven-dependency-hygiene, java-best-practices, java-code-style, backend-java-scaffold, api-versioning, error-contract | core, architecture, stack, code-quality, quality-gates, java-project-identity |
| tester (`test-generator`) | backend-java-test, java-testing, maven-dependency-hygiene, java-best-practices, java-code-style, api-versioning, error-contract | core, quality-gates, code-quality, stack |
| reviewer (`code-reviewer`) | backend-java-review, java-code-review, java-security-owasp, maven-dependency-hygiene, java-best-practices, java-code-style, api-versioning, error-contract | core, architecture, code-quality, quality-gates, stack |
| devops (`devops-engineer`) | backend-java-devops, docker-support, java-docker, java-maven, maven-dependency-hygiene | core, devops, stack, quality-gates, java-project-identity |
| documentador (`documenter`) | backend-java-document, api-openapi-docs, api-collections, maven-dependency-hygiene, java-best-practices, java-code-style, api-versioning, error-contract | core, documentation, architecture, stack, java-project-identity |
| pr-publisher (`pr-publisher`) | github-pr-publish | core, pr-safety, pr-workflow, pr-base-branch, pr-output-format |
| pr-reviewer (`pr-code-reviewer`) | github-pr-review, java-security-owasp, java-best-practices, java-code-style, error-contract, api-versioning, maven-dependency-hygiene, docker-support | core, pr-review-scope, pr-review-workflow, pr-review-verdict, pr-review-output-format, architecture, stack |

The specifications are opensoma's native ones (`specs/`, with `spec_write` and `spec_read`) and the board is the
`opensoma` MCP.

## 5.4 Other combinations (to try)

Everything is changed from the app (**Equipos → Armar equipo**) without touching files. Some variants:

| Variant | What to change | When it is worth it |
|---|---|---|
| **With local models** | team `backend-java-local` | If you have a PC that runs them (document 4) |
| **More local quality** | in the local variant: documenter → a bigger model | If the documentation falls short and your PC can handle it |
| **Without Codex** | tech-lead and tester → Claude Code | If you do not have ChatGPT Plus yet (Claude runs out sooner) |
| **With Kiro** | team `backend-java-kiro` | If you have Kiro's free credits and want to free up Cursor |
| **Paid documenter** | documenter → Codex | If the free OpenRouter model is not enough or you have no credit there |

## 5.5 The team file

When the pack is installed, the team ends up in `team.yaml` (in the project folder). In the local variant, the local
models part looks like this:

```yaml
ollama:
  url: http://localhost:11434     # Ollama on this PC
  model: qwen3:8b

roles:
  devops:
    tool: opencode
    model: ollama/qwen2.5-coder:7b
    fallback: [codex]      # only if the local model cannot finish its part
  documentador:
    tool: opencode
    model: ollama/qwen3:8b
    fallback: [codex]
```

And an explicit fallback, for example the devs':

```yaml
  dev-backend:
    tool: claude-code
    fallback: [codex, cursor]
```

## 5.6 What ends up in each tool

opensoma generates for each tool **only the team's agents** that work in it (`team-<role>`):

| Tool | Agents of the backend team | Where |
|---|---|---|
| Cursor | analista, arquitecto, reviewer (and those that use it as fallback) | `.cursor/agents/` |
| Codex | tech-lead, tester, devops (and those that use it as fallback) | `.codex/agents/` |
| Claude Code | dev-backend, pr-publisher (and those that use it as fallback) | `.claude/agents/` |
| OpenCode | documentador (and in the local variant, devops) | `.opencode/agents/team-*.md` |
| GitHub Copilot | pr-reviewer (and those that use it as fallback) | `.github/agents/` |
| Kiro | only in `backend-java-kiro`: analista, arquitecto, documentador | `.kiro/agents/` |

Each folder appears **only if some agent of the team works with that tool** (or uses it as fallback and it is
installed on your PC). With the `backend-java` team there is no `.kiro/`: no role uses Kiro.

The **opensoma library** is in `.opensoma/library/`: the framework's agent templates, all the skills and rules (from
the framework and from the packs) and the teams the packs bring. Each agent is built from there, and each tool gets
**only its roles' skills**. It belongs to no tool and does not go into the repository.

> Projects from earlier versions had that library in `.opencode/`. opensoma moves it to `.opensoma/library/` on its
> own the next time you open the project in opensoma, import a pack or the team is compiled.
>
> The same with the `packs/` folder that was left at the project root (the copy of each pack the panel kept): it now
> goes in `.opensoma/packs/` and moves on its own the next time you open the project in opensoma (**Proyecto → Packs**)
> or import a pack. If you had something of your own in `packs/` that is not an opensoma pack, it stays where it is.

## 5.7 Templates

**Templates** are base files with `{{NAME}}` placeholders (a `pom.xml`, a Dockerfile, a class…) that the agents use so
they do not start from scratch: they read the template, replace each placeholder with the project data
(`project.yaml`, `pom.xml`) and adapt it. The `java-v8.4` pack brings:

| Template | Used by |
|---|---|
| `pom.xml`, `application.yml`, `Application.java` | the `backend-java-scaffold` skill (architect and dev, when creating the service) |
| `Dockerfile`, `Dockerfile.native`, `docker-compose.yml` | DevOps (the native one, only with `service.optimization: native`) |

In the app, the **Plantillas** (Templates) section: view, create, edit and delete. Each template is assigned to
**skills** (every role with that skill gets it) or to **base agents** (e.g. all DevOps); and to a specific role, from
**Equipos → Armar equipo** (the role's card → Plantillas adicionales, additional templates). When you save, the agents
are regenerated on their own. They live in `.opensoma/library/templates/` and travel when you export the team.

The scaffold parameters go in `project.yaml`:

```yaml
java:
  group_id: com.bank
  base_package: com.bank.users
  version: 21
  # spring_boot: 3.3.5      # optional: if absent, the latest stable Spring Boot 3.x
service:
  port: 8080
  database: postgresql      # postgresql | mysql | mongodb | h2
  optimization: none        # none | native
```

Continue with [6. Step-by-step test](06-first-test.md).
