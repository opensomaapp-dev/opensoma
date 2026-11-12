# Reglas core — framework opensoma

Aplicable a cualquier stack. Sin convenciones de un lenguaje concreto.

## Política de cambios

- No reestructurar carpetas ni renombrar paquetes sin permiso explícito.
- Cambios mínimos para cumplir la tarea actual.
- Si el usuario pide un cambio puntual: tocar lo mínimo.

## Detección del proyecto

Antes de trabajar, leer del repo (no hardcodear):

- `project.yaml` — nombre, fuente de requisitos, identidad del servicio
- `AGENTS.md` — workflow del proyecto (si existe)
- Spec / TASK asignada — alcance y criterios de aceptación
- Stack pack instalado (si hay) — rules/skills en la biblioteca de opensoma (`.opensoma/library/`)

## Formato de salida (al cerrar trabajo)

### Resumen
- Qué se hizo (3–5 bullets)
- Estado: `OK` | `BLOCKED`

### Changes
- Paths creados o modificados

### Verificación
- Comandos ejecutados y resultado

## Workflow con gestor de tareas (si aplica)

Si el proyecto usa Backlog.md:

- Una sesión = una tarea = un PR (salvo que `AGENTS.md` diga otra cosa)
- **Tech Lead / Delivery Orchestrator:** solo MCP server `backlog` — nunca CLI ni editar `backlog/**` a mano
- Otros agentes de delivery: seguir `AGENTS.md` / training pack (MCP o CLI según config)
- Instrucciones: MCP `get_backlog_instructions` o resources `backlog://workflow/*`

## Ambigüedades

Usar tool `question` (ver `clarifying-questions.md`) ante huecos materiales.
