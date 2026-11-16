# opensoma/pack — framework only

El pack del **framework** de opensoma: lo único que viaja dentro de opensoma.

- `PACK.json`: su perfil (`framework`).
- `.opensoma/`: el contenido que opensoma copia a la biblioteca del proyecto (`.opensoma/library/`) al prepararlo. Es
  la misma carpeta que traen los packs de entrenamiento (los de antes la traen como `.opencode/`).
- `templates/`: `project.yaml.example`, `AGENTS.template.md`, `opencode.example.json` y
  `agent-bindings.example.json`, de ejemplo para el proyecto.

No incluye agentes, skills ni reglas de ningún rubro: llegan con los packs, que se instalan desde la app
(Proyecto → Packs).
