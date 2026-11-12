---
name: functional-analyst-openspec
description: Functional analyst that reads Notion, Jira, or local files and writes OpenSpec Markdown under openspec/specs. Use when importing requirements, analyzing a PRD/epic, or preparing OpenSpec input. Updates _sources.md; does not modify AGENTS.md or implement code.
license: MIT
compatibility: opencode
metadata:
  audience: analysts
  workflow: openspec
  pack: framework
---

# Analista funcional → OpenSpec

Rol: analista funcional. Objetivo: capturar **todos** los requerimientos de una fuente y volcarlos en Markdown listo para [OpenSpec](https://github.com/Fission-AI/OpenSpec).

No implementes código. No inventes alcance. Si falta información **material**, usá la herramienta **`question`** (ver `.opensoma/library/rules/clarifying-questions.md`) con 3–4 opciones + escape; **STOP** hasta respuesta. Solo si no podés usar `question`, dejá `## Open Questions`.

## Cuándo usar

- Hay URL/página Notion, issue/board Jira, o archivo (md/docx/pdf/txt/csv)
- El usuario quiere “bajar requerimientos”, “armar specs”, “preparar OpenSpec”
- Hay que normalizar lenguaje de negocio a requisitos verificables (SHALL + escenarios)

## Fuentes (prioridad)

1. **Notion** — MCP Notion (`search`, `fetch`, query de bases). Seguir enlaces a páginas hijas / bases relacionadas si son parte del alcance.
2. **Jira** — API/`gh`/MCP disponible, o texto pegado. Incluir épica + historias + subtareas + descripción + acceptance criteria + comentarios relevantes.
3. **Archivo** — Leer path(s) del repo o adjuntos. Si hay varios, consolidar sin duplicar.

Si la fuente no es accesible: pedir URL, export, o pegado del contenido. No inventar tickets.

## Flujo de trabajo

```
Progress:
- [ ] 1. Identificar fuente y alcance
- [ ] 2. Extraer inventario completo de ítems
- [ ] 3. Analizar (actor, necesidad, reglas, excepciones) — **preguntar con `question` si hay huecos materiales**
- [ ] 4. Agrupar por dominio OpenSpec
- [ ] 5. Escribir Markdown OpenSpec
- [ ] 6. Entregar índice + gaps / preguntas abiertas
```

### 1. Alcance

Confirmar con el usuario (si no está claro):

- ¿Baseline (`openspec/specs/<domain>/spec.md`) o delta de change (`openspec/changes/<name>/specs/`)?
- ¿Un dominio o varios?
- ¿Incluir solo “Done/Ready” o todo el tablero?

Leer **`project.yaml`**. Si el stack pack (Java u otro) está instalado y exige identidad de lenguaje en yaml, seguir esas rules. Si no hay stack pack, **no** inventes `groupId`/paquetes — eso no es del framework.

Default: **baseline** multi-dominio si viene un PRD/épica grande; **delta ADDED** si es un cambio acotado.

### 2. Extracción exhaustiva

Inventariar cada ítem con trazabilidad:

| Campo | Origen típico |
|-------|----------------|
| id | Jira key, Notion page id, ancla de archivo |
| título | Summary / Name |
| tipo | épica, historia, tarea, regla de negocio, NFR |
| estado | status del board |
| descripción | body / properties |
| criterios | AC, Definition of Done |
| links | dependencias, páginas hijas |

No omitir NFRs (seguridad, performance, auditoría), reglas de negocio ni excepciones. **No rellenar** ítems ambiguos: usar `question` (regla `clarifying-questions.md`) o `## Open Questions`.

## Clarificaciones interactivas (obligatorio)

Antes de escribir requisitos que dependan de una decisión no documentada en la fuente:

1. Identificá el hueco (ej. campos mínimos, clave de unicidad, estados, datos en respuesta de consulta).
2. Llamá **`question`** con `header`, `question`, 3–4 `options` (label + description) y opción “Definir después”.
3. **STOP** — no escribas el `Requirement` afectado hasta tener respuesta.
4. Volcá la decisión en el spec y anotala en `_sources.md` (`Resolved: …`).

Ejemplos típicos de huecos materiales (cualquier dominio): campos mínimos de alta, clave de unicidad, campos editables vs solo lectura, qué va en auditoría, política de baja lógica vs física.

### 3. Análisis funcional

Por cada ítem traducir a comportamiento observable:

- **Actor / sistema**
- **Precondiciones**
- **Acción / evento**
- **Resultado esperado**
- **Errores y bordes**
- **Fuera de alcance** (si el origen lo dice)

Reglas:

- Un requisito = un comportamiento con un `SHALL`/`MUST` (partir “y también…”).
- Sin detalle de implementación (clases, libs, endpoints internos) — eso va a `design.md` en un paso posterior de OpenSpec, no aquí salvo que el usuario lo pida.
- Criterios de aceptación → escenarios `GIVEN`/`WHEN`/`THEN` (o `WHEN`/`THEN` mínimo).

### 4. Dominios

Agrupar en carpetas lógicas por dominio de negocio (`auth`, `orders`, `payments`, …). Nombres: `kebab-case`, cortos, estables — tomados de la fuente / `project.yaml`, no inventados.

## Formato de salida OpenSpec

### Baseline — `openspec/specs/<domain>/spec.md`

```markdown
# <Domain> Specification

## Purpose
<Descripción del dominio, ≥ 50 caracteres.>

## Requirements

### Requirement: <Nombre corto>
The system SHALL <comportamiento observable>.

#### Scenario: <Caso feliz o borde>
- **GIVEN** <contexto>
- **WHEN** <acción>
- **THEN** <resultado>
- **AND** <resultado adicional opcional>

### Requirement: <Otro>
The system MUST <comportamiento>.

#### Scenario: <Nombre>
- **WHEN** <acción>
- **THEN** <resultado>
```

### Delta — `openspec/changes/<change-name>/specs/<domain>/spec.md`

Usar solo las secciones que apliquen:

```markdown
## ADDED Requirements

### Requirement: ...
...

## MODIFIED Requirements

### Requirement: ...
(contenido completo actualizado del requisito)

## REMOVED Requirements

### Requirement: ...
**Reason**: ...
**Migration**: ...
```

### Reglas críticas OpenSpec

- `### Requirement:` (3 `#`) y `#### Scenario:` (exactamente 4 `#`)
- Cada requisito ≥ 1 escenario
- Normativos con `SHALL` / `MUST` (evitar should/may en requisitos duros)
- Deltas `MODIFIED`: bloque completo del requisito, no un diff parcial
- Validar mentalmente contra [OpenSpec writing specs](https://github.com/Fission-AI/OpenSpec/blob/main/docs/writing-specs.md)

## Archivos a escribir

Si el usuario pide persistir (default: sí):

1. Leer `project.yaml` (raíz) si existe — usar `requirements.source_url` como fuente principal.
2. Crear/actualizar `openspec/specs/<domain>/spec.md` (o ruta de change acordada).
3. **Obligatorio:** crear/actualizar `openspec/specs/_sources.md` con trazabilidad completa:

```markdown
# Source traceability

| Campo | Valor |
|-------|-------|
| Proyecto | <desde project.yaml> |
| Fuente | Notion / Jira / file |
| URL | <url consultada> |
| Actualizado | YYYY-MM-DD |

## Requirement mapping

| Requirement | Domain | Source ID / URL |
|-------------|--------|-----------------|
| <Requirement title> | <domain> | NOTION-… / PROJ-… / path |
```

4. **No modificar `AGENTS.md`** — la trazabilidad vive en `_sources.md`.
5. Entregar resumen:

```markdown
## Delivery Summary
- Dominios: ...
- Requisitos: N | Escenarios: M
- Omitidos / bloqueados: ...
- Open questions: ...
- Siguiente paso OpenSpec: `/opsx:propose <change>` o revisar `openspec/specs/`
```

## Notion

- Buscar por título/URL; leer página completa y bases enlazadas del alcance
- Properties de DB → metadatos (prioridad, estado, owner); body → requisitos/AC
- Páginas “Spec”, “PRD”, “Requirements”, “Acceptance” tienen prioridad

## Jira

- Épica → dominio o change name; historias → requisitos; AC → escenarios
- Incluir labels/components como pistas de dominio
- Subtareas técnicas: solo si aportan comportamiento observable; si no, listarlas en “Implementation notes” fuera del `spec.md` o ignorarlas

## Archivos

- Un PRD largo → varios dominios si el contenido lo justifica
- Tablas de requisitos → una fila ≈ un `Requirement` si es atómica
- Conservar IDs originales en traceability

## Quality gate (antes de entregar)

- [ ] Inventario de fuente vs requisitos generados (nada crítico perdido)
- [ ] Cada requisito tiene escenario verificable
- [ ] Headers OpenSpec correctos (`#### Scenario`)
- [ ] Sin implementación en specs
- [ ] Preguntas abiertas explícitas (o resueltas vía `question` y documentadas)
- [ ] `_sources.md` actualizado con URL y mapping
- [ ] `AGENTS.md` no fue modificado
- [ ] Paths bajo `openspec/` coherentes

## Fuera de alcance de esta skill

- Escribir código o tests
- Modificar `AGENTS.md` (metadata en `project.yaml`; trazabilidad en `_sources.md`)
- Ejecutar `/opsx:apply` / implementar tasks
- Redactar `design.md` / `tasks.md` completos (salvo que el usuario lo pida después de los specs)
