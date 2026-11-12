# opensoma/pack — framework only

El pack del **framework** de opensoma: lo único que viaja dentro de opensoma.

- `PACK.json`: su perfil (`framework`).
- `.opensoma/`: el contenido que `opensoma init` copia a la biblioteca del proyecto (`.opensoma/library/`). Es la
  misma carpeta que traen los packs de entrenamiento (los de antes la traen como `.opencode/`).
- `templates/`: `project.yaml`, `AGENTS.md` y `opencode.json` de ejemplo para el proyecto.

No incluye agentes, skills ni reglas de ningún rubro: llegan con los packs (`opensoma add <pack.zip>`).
