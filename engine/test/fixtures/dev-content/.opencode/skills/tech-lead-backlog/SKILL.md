---
name: tech-lead-backlog
description: >
  Tech lead: OpenSpec → Backlog with EXPLICIT tasks for planner, feature-executor,
  test-generator, code-reviewer, devops-engineer, documenter. Enforces board-coverage.md.
  MCP only. Never code. Never backlog CLI.
license: MIT
compatibility: opencode
metadata:
  audience: tech-leads
  workflow: backlog-md-mcp
  pack: framework
---

# Tech lead → Backlog.md (MCP)

**Líder técnico.** Tablero para **todos** los agentes de entrega.  
Rule hermana: **`.opensoma/library/rules/board-coverage.md`** (cumplir al 100%).

## Arranque

1. `get_backlog_instructions` — overview + task-creation
2. Leer **`board-coverage.md`**
3. `project.yaml` + openspec + rules de stack (`devops.md`, `documentation.md`, …)
4. `training-bindings.json` solo como catálogo de `active.*` (no cargar skills)
5. `task_list` — ver qué falta

## Fase A — Features (feature-executor)

1 TASK ≈ 1 Requirement del OpenSpec. Labels de dominio / `api` / `bootstrap`.  
Campo **Agent: feature-executor**.

## Fase B — TASK explícitas por agente (OBLIGATORIO)

Si `task_list` **no** tiene una TASK con ese label → **`task_create` ahora** (no preguntes):

### B1 — planner (`plan`)

```text
title: Plan técnico / arquitectura — <Domain>
type: chore
labels: [plan, architecture, <domain>]
Agent: planner · Route: /plan N o paso planner al orquestar
```

### B2 — test-generator (`test`)

```text
title: Suite de tests de calidad — <Domain>
type: chore
labels: [test, quality, <domain>]
Agent: test-generator · Route: /test N
deps: features del dominio (o foundation)
```

### B3 — code-reviewer (`review`)

```text
title: Code review de entrega — <Domain>
type: chore
labels: [review, <domain>]
Agent: code-reviewer · Route: /review N
deps: features a revisar
```

### B4 — devops-engineer (`devops`) — si existe `.opensoma/library/rules/devops.md`

Según sección Tech Lead de `devops.md` (1–3 chores). Mínimo una:

```text
labels: [devops, infra]
Agent: devops-engineer · Route: /devops N
```

### B5 — documenter (`docs`) — si existe `.opensoma/library/rules/documentation.md`

```text
title: Documentación de producto (delivery/ + README) — <Domain>
type: chore
labels: [docs, delivery]
Agent: documenter · Route: /document N
```

## Fase C — Gate (sin esto = FALLO)

1. `task_list`
2. Assert labels presentes: `plan`, `test`, `review`, (+ `devops` si rule), (+ `docs` si rule), + features
3. Falta alguna → volver a Fase B
4. Summary solo después del assert

### Prohibido

| Frase / conducta | Por qué |
|------------------|---------|
| “Test/review van en el orquestador” | Deben existir TASK con esos labels |
| “DevOps después” | Creá la TASK en To Do ahora |
| Summary sin plan/test/review | Board incompleto |
| Cargar `backend-java-*` | Solo esta skill |
| `backlog` CLI | Solo MCP |

## Description template

```markdown
## Outcome
…

## Agent
- Primary: <planner | feature-executor | test-generator | code-reviewer | devops-engineer | documenter>
- Route: </plan N | Orquestá TASK-N | /test N | /review N | /devops N | /document N>

## OpenSpec
- Requirement: … (o N/A)

## Technical work
…

## Out of scope
…

## Verify
…
```

## MCP `task_create` (shape)

```json
{
  "title": "…",
  "type": "feature|chore",
  "status": "To Do",
  "labels": ["plan"],
  "dependencies": [],
  "references": ["openspec/specs/<domain>/spec.md"],
  "acceptanceCriteria": ["…"],
  "definitionOfDoneAdd": ["…"],
  "description": "…"
}
```

## Summary (solo tras gate)

```markdown
## Technical Board Summary
| Agente | TASK ids | Labels |
|--------|----------|--------|
| feature-executor | … | … |
| planner | … | plan |
| test-generator | … | test |
| code-reviewer | … | review |
| devops-engineer | … | devops |
| documenter | … | docs |
- Next: Orquestá … · /plan … · /test … · /review … · /devops … · /document …
```
