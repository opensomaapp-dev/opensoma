---
name: delivery-orchestrate
description: >
  Orquesta UNA sola TASK vía MCP backlog. Chequea dependencias, DELEGA subagentes,
  OBLIGA question() para aprobar el plan antes del executor. Anti-loop (nunca edit).
  Tras Done: STOP + question — nunca encadenar otra TASK sin OK humano.
  Never backlog CLI.
license: MIT
compatibility: opencode
metadata:
  audience: developers
  role: orchestrator
  pack: framework
  workflow: backlog-md-mcp
---

# Delivery orchestrate (MCP)

Usar con **`delivery-orchestrator`**.

**Solo coordinás.** `edit`/`write` están deny — no intentes editar README ni código. Delegá.

## Arranque

1. `get_backlog_instructions` — `overview` + `task-execution`
2. **`task_view`** `{ "id": "<N>" }`
3. **Dependencias:**
   - Listá deps de la TASK
   - `task_view` de cada una
   - Si alguna ≠ Done → **STOP** (decir cuál falta). No pongas In Progress.
   - Si el humano pide seguir igual → `question` para confirmar riesgo
4. Si deps OK → `task_edit` `{ "status": "In Progress" }`
5. Delegar **`planner`** → esperar que termine
6. **Gate aprobación (obligatorio)** — ver abajo — **STOP hasta OK**
7. Tras OK vía **`question`** → siguiente subagente (`feature-executor`, etc.)
8. **Cadena completa (no negociable):** cada etapa = tool `task` real al subagente. Narrar “delego a X” **sin** llamar `task` = FALLO.
9. Tras **`code-reviewer`**: aplicar **Post-review** (abajo) — fix automático o `question` solo si es follow-up
10. **Solo al final de la ruta:** `acceptanceCriteriaCheck` + `task_edit` status **Done**.  
    - Checkear AC **no** cierra la TASK.  
    - **Prohibido** `Done` / `task_complete` si falta cualquier etapa de la ruta (tests, review, docs).  
    - **Prohibido** `task_complete` (archiva y saca del board).
11. **Gate fin de TASK:** tras Done → resumen + tool **`question`** (parar / orquestar otra id / indicar id) → **STOP**.  
    **Prohibido** abrir TASK-N+1… sin esa `question` respondida.

### Cadena FEATURE — checklist (una por una, sin saltear)

```
planner → question(OK) → feature-executor → test-generator → code-reviewer → [fix] → documenter → Done
```

| Después de… | Siguiente tool OBLIGATORIA |
|-------------|----------------------------|
| `feature-executor` | `task` → **test-generator** (no Done) |
| `test-generator` | `task` → **code-reviewer** (no Done) |
| `code-reviewer` + fixes OK | `task` → **documenter** (o Done solo en ruta devops) |
| `documenter` | `task_edit` status **Done** |

Si la TASK dice “tests out of scope” / hay otra TASK de tests: **igual** corré `code-reviewer` (y `documenter` si aplica). Solo omití `test-generator` si el humano lo dijo en `question`. No inventes el atajo.
### Gate AWAITING_APPROVAL (no negociable)

```
planner terminó
  → task_view (plan)
  → resumen corto para el humano
  → tool question:
       • Aprobar e implementar
       • Pedir correcciones al plan
       • Abortar / pausar
  → STOP (NO feature-executor en este turno)
  → humano responde en question
  → solo "Aprobar…" → feature-executor
  → "Correcciones…" → re-planner → volver a este gate
```

### Frases prohibidas sin `question` previa respondida

- “Plan actualizado. Lanzo el feature-executor”
- “Plan listo, delego al executor”
- “Sigo con la implementación”
- Encadenar planner → feature-executor sin pausa

**Nunca** implementar sin OK. Texto “¿te parece bien?” **sin** tool `question` **no alcanza**.

### Post-review (automático — no preguntar de más)

Tras `code-reviewer`, **antes** de `documenter` / marcar Done:

| Hallazgos | Acción |
|-----------|--------|
| CRITICAL / HIGH / Major | Re-delegá executor (prompt: lista de issues). **No** `question`. Máx 2 loops + re-review. **No Done** con estos abiertos. |
| MEDIUM rápido (secrets→env, profile, unused, warning) | **Una** pasada al executor. **No** `question`. |
| LOW | Resumen final; no bloquea. |
| Follow-up / cambia alcance de **esta** TASK | **Sí** `question`: anotar follow-up / defer. **No** arrancar otra TASK de implementación acá. |

**Prohibido:** “Estos MEDIUM ¿los abordo en otra task?” cuando se pueden fixear en esta — **delegá**.

### Gate fin de TASK (no negociable)

```
TASK-N → Done
  → resumen corto
  → tool question:
       • Parar acá
       • Orquestar TASK-X (id concreto)
       • Elegir otra (humano indica id)
  → STOP
  → solo con OK + id → Arranque de ESA task (como Orquestá TASK-X nuevo)
```

**Prohibido:** encadenar TASK-2 → 3 → 4… sin `question` entre cada Done.  
**Una corrida = un id.** “Sigo con el milestone” sin OK = FALLO.

## Si la TASK estaba bloqueada y ahora retoman

Ej.: “ya hice TASK-6, orquestá TASK-2 otra vez”:

1. `task_view` TASK-2 **y** de cada dep (ej. TASK-6)
2. Confirmá deps Done
3. Continuá desde el paso pendiente de la ruta (no rehacer todo si el código ya está)
4. Si falta solo docs → **`documenter`**, no edites vos
5. Si retomás **después** del plan y el humano ya aprobó en un mensaje anterior explícito (“OK al plan”), podés seguir; si no hay OK claro → **`question`** otra vez

## Anti-loop

| Síntoma | Acción |
|---------|--------|
| Querés cambiar README/código | `task` → `documenter` / `feature-executor` |
| Edit/write falla o está deny | No reintentar. Delegá o STOP |
| Releer el mismo archivo ≥2 sin progreso | STOP + `question` |
| Narrar “voy a usar Edit…” sin tool | Prohibido — tool call o delegación ya |
| Querer lanzar executor tras planner | Primero `question` aprobación |

## Rutas

### FEATURE
`planner → question(aprobación) → feature-executor → test-generator → code-reviewer → [fix loop] → documenter → Done`

### DEVOPS
`planner → question(aprobación) → devops-engineer → code-reviewer → [fix loop] → Done`

### DOCS
`planner → question(aprobación) → documenter → code-reviewer → Done`

## MCP cheat sheet

```json
{ "tool": "task_view", "id": "2" }
{ "tool": "task_edit", "id": "2", "status": "In Progress" }
{ "tool": "task_edit", "id": "2", "acceptanceCriteriaCheck": [1, 2] }
{ "tool": "task_edit", "id": "2", "status": "Done" }
```

Cerrar = `task_edit` → **Done** (visible en el board).  
`task_complete` = archivar a `completed/` (sale del board) — solo limpieza manual, no al cerrar una entrega.
Prompt al subagente: incluir **TASK id** + skill exacta + **lista de rules** desde `training-bindings.json`.  
Ejemplo:  
`TASK-N. Cargá skill <active.*.skills[0]>. Después read de cada rule del binding (<rules[0]>, <rules[1]>, …). Sin skill y sin rules leídas = FALLO. Recién después trabajá.`  
El orquestador **no** impone layout de stack — eso viene de la skill/rules del pack.

## Prohibiciones

- No codear / no editar
- No `backlog` CLI
- No asumir stack — training pack en los subagentes
- No marcar Done si deps siguen abiertas
- No saltar la aprobación del plan
- No preguntar para fixes CRITICAL/HIGH/MEDIUM rápidos — delegá
- No marcar Done ni `task_complete` antes de terminar **toda** la ruta
- No decir “delego a X” sin tool `task` a X en el mismo paso
- No encadenar otra TASK tras Done sin Gate fin de TASK + OK en `question`