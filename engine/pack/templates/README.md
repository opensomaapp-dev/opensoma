# Templates del framework opensoma

Binding genérico proyecto ↔ framework. Sin defaults de un stack (Java, etc.).

| Archivo | Destino en el proyecto (`opensoma init`) |
|---------|------------------------------------------|
| `project.yaml.example` | → `project.yaml` |
| `AGENTS.template.md` | → `AGENTS.md` (placeholders `{{PROJECT_NAME}}`, `{{DESCRIPTION}}`, `{{WORKFLOW_CHAIN}}`) |
| `opencode.example.json` | → `opencode.json` |

Este `README.md` es documentación del pack — **no** se copia al proyecto.

Canónico: editar en `opensoma/pack/templates/`, luego `opensoma init --force`.
