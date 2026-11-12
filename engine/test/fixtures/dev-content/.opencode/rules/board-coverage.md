# Board coverage — Tech Lead (OBLIGATORIO)

Esta rule es **ley** para el agente **`tech-lead`**. Si no se cumple, el board está **INCOMPLETO** y el TL **no puede** dar por terminado el trabajo.

## Principio

El TL crea TASK **explícitas** para **cada** agente de entrega.  
**Prohibido** decir “queda cubierto por la orquestación” y no crear la TASK.

## Mínimo obligatorio (tras `opensoma add` con pack que trae estas rules)

Antes del summary final, MCP **`task_list`** debe mostrar **como mínimo**:

| # | Label obligatorio | `type` sugerido | Agente dueño (campo Agent en description) | Si falta → |
|---|-------------------|-----------------|-------------------------------------------|------------|
| 1 | (dominio / `api` / `bootstrap`) | `feature` o `chore` | `feature-executor` | Crear features desde OpenSpec |
| 2 | `plan` | `chore` | `planner` | **Crear ya** |
| 3 | `test` | `chore` o `test` | `test-generator` | **Crear ya** |
| 4 | `review` | `chore` | `code-reviewer` | **Crear ya** |
| 5 | `devops` | `chore` | `devops-engineer` | **Crear ya** (si existe `devops.md`) |
| 6 | `docs` | `chore` o `documentation` | `documenter` | **Crear ya** (si existe `documentation.md`) |

Si `devops.md` / `documentation.md` **no** están en `.opensoma/library/rules/`, las filas 5–6 se omiten y se declara en el summary `N/A — rule ausente`.

## Títulos canónicos (usar si el board aún no los tiene)

Crear con MCP `task_create` (ajustar dominio / deps):

1. **Plan técnico / arquitectura — \<Domain\>**  
   - labels: `plan`, `architecture`, \<domain\>  
   - Agent: `planner` · Route: `/plan` o orquestación paso planner  

2. **Suite de tests de calidad — \<Domain\>**  
   - labels: `test`, `quality`, \<domain\>  
   - Agent: `test-generator` · Route: `/test N`  

3. **Code review de entrega — \<Domain\>**  
   - labels: `review`, \<domain\>  
   - Agent: `code-reviewer` · Route: `/review N`  
   - deps: features relevantes del dominio  

4. **Docker Compose + CI + Helm (infra)** (o split según `devops.md`)  
   - labels: `devops`, `infra`  
   - Agent: `devops-engineer` · Route: `/devops N`  

5. **Documentación de producto (`delivery/` + README)**  
   - labels: `docs`, `delivery`  
   - Agent: `documenter` · Route: `/document N`  

Las TASK de **feature** (Requirements) siguen siendo 1≈1 Requirement → `feature-executor`.

## Gate de cierre (no negociable)

```
1. task_list
2. Verificar labels: plan, test, review, devops (si rule), docs (si rule), + features
3. Si falta alguna → task_create ahora (NO preguntar “¿las creo?”)
4. task_list de nuevo
5. Recién entonces Technical Board Summary con cobertura por agente
```

### Frases prohibidas

- “Las tasks de test/review van implícitas en el orquestador”
- “DevOps lo vemos después”
- “Docs cuando terminen las features” **sin** haber creado la TASK en To Do
- Summary sin filas plan/test/review/devops/docs

## Relación con el orquestador

- **Orquestá TASK-feature** → planner + executor + test + review + docs *dentro de esa feature* sigue válido.
- **Igual** deben existir TASK dedicadas `plan` / `test` / `review` / `devops` / `docs` en el board para poder lanzar `/plan`, `/test`, `/review`, `/devops`, `/document` y para que el liderazgo técnico quede trazable.

## Quién no recibe TASK del TL

| Rol | Motivo |
|-----|--------|
| `functional-analyst` | Produce OpenSpec, no Backlog |
| `tech-lead` | Crea el board, no se auto-asigna implementación |
| `delivery-orchestrator` | Coordina; no es dueño de deliverable |
