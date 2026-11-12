# Training bindings — cómo el agente elige skills/rules

Los agentes **core** son agnósticos. El stack (Java, Python, …) se configura en:

```text
.opensoma/library/training-bindings.json
```

Ese archivo lo escribe `opensoma add <archivo.zip|archivo.rar>` a partir de `agent-bindings.json` del pack. El usuario puede editarlo a mano.

## Resolución (obligatoria para agentes de entrega)

Sin skill **y** sin rules leídas = **FALLO**. No alcanza con cargar solo la skill.

1. Leer `.opensoma/library/training-bindings.json` (tool `read`)
2. Buscar `active.<tu-agente>` (ej. `feature-executor`)
3. **Tool `skill`** con `active.<agente>.skills[0]`
4. **Por cada** entrada en `active.<agente>.rules[]`: tool `read` sobre `.opensoma/library/rules/<nombre>`  
   (ej. `.opensoma/library/rules/architecture.md`, `.opensoma/library/rules/stack.md`)
5. Recién después trabajar (plan / código / tests / review / …)
6. Si no hay binding, skill faltante o rule faltante → **STOP** y pedir `opensoma add <pack>` o arreglar el JSON

**Prohibido** narrar “sigo las rules” sin haber hecho `read` de cada archivo del binding.  
**Prohibido** saltar el paso 4 aunque las rules también figuren en `opencode.json` instructions — el subagente debe cargarlas explícitamente.

Orden típico de tools al arrancar:

```text
read  .opensoma/library/training-bindings.json
skill <skills[0]>
read  .opensoma/library/rules/<rules[0]>
read  .opensoma/library/rules/<rules[1]>
… (todas las del binding)
```

## Agentes con skill de framework

| Agente | Skill fija | `training-bindings.json` |
|--------|------------|--------------------------|
| `functional-analyst` | `functional-analyst-openspec` | **No** (no carga skills de pack) |
| `tech-lead` | `tech-lead-backlog` | **Catálogo OK** — puede leer `active.*` para saber qué agentes existen y armar el board. **No** cargue skills de esos agentes. |
| `delivery-orchestrator` | `delivery-orchestrate` | **No** (delega; los subagentes sí leen bindings) |

El Tech Lead es el **dueño del tablero**: crea TASK para feature / test / devops / docs según rules + agentes presentes en `active`.

## Forma de `training-bindings.json`

```json
{
  "version": 1,
  "activePack": "java",
  "active": {
    "feature-executor": {
      "pack": "java",
      "skills": ["backend-java-feature"],
      "rules": ["architecture.md", "stack.md"]
    }
  },
  "packs": {
    "java": { "path": "...", "installedAt": "..." }
  }
}
```

Varios packs: el último `add` gana por agente (merge). El usuario puede reordenar `skills[]` o cambiar el binding a mano.
