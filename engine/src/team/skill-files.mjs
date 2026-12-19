/**
 * Los archivos de una skill, según el estándar de las skills de agentes: una carpeta con su `SKILL.md` (encabezado
 * con `name` y `description`, y las instrucciones) y, si hacen falta, más archivos al lado —`references/` (guías que
 * se leen cuando el tema toca), `assets/` (plantillas y datos) y `scripts/`—.
 *
 * opensoma copia a cada herramienta los que son **de texto**: los que cumplen `SKILL_TEXT_FILE`.
 *
 * Sin dependencias: lo importan el motor y el panel.
 */

/** Archivos de una skill que se copian a cada herramienta (texto: guías, plantillas, scripts). */
export const SKILL_TEXT_FILE = /\.(md|txt|ya?ml|json|xml|py|sh|ps1|js|mjs|ts|java|kt|properties|toml|ini|cfg|sql|gradle)$|^Dockerfile/i;

/** Tope de tamaño de cada archivo de una skill (caracteres). */
export const SKILL_FILE_MAX = 1_000_000;
