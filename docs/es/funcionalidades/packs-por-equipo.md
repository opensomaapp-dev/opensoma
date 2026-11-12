# Packs por equipo (que no se mezclen)

En un mismo proyecto podés tener varios packs instalados (el de backend y el de front; uno legal y uno de marketing)
y varios equipos. Cada equipo usa **sus** packs: sus roles reciben agentes base, skills, reglas y plantillas solo de
esos packs, aunque los demás estén instalados.

## Cómo se elige

- **Equipo → Armar equipo → "Packs de este equipo":** tildá los packs de ese equipo y **Guardar**.
- En `team.yaml` queda así: `packs: [java]`.
- Sin elegir ninguno, el equipo recibe lo de **todos** los packs instalados (como antes).

## Lo que hace opensoma solo

- **Un equipo que viene de un pack** (sus "equipos listos") queda atado a ese pack.
- **Al instalar un pack nuevo**, los equipos que no decían sus packs quedan con los que ya estaban. Así tu equipo de
  backend no empieza a recibir lo del pack de front sin que lo decidas. Para sumarle el pack nuevo a un equipo,
  tildalo en "Packs de este equipo".
- **Cada pack guarda sus archivos aparte** (`.opensoma/library/packs/<pack>/`): dos packs pueden traer un agente
  `tech-lead`, una skill `code-review` o una regla `stack.md` distintos sin pisarse.
- **Si dos packs tienen una skill con el mismo nombre**, en las carpetas de cada herramienta (`.claude/skills`,
  `.github/skills`…) se instala con el nombre del pack adelante: `java--code-review` y `front--code-review`. Cada agente
  recibe la suya. Si no choca con otra, conserva su nombre.
- **Proyectos de antes** (los packs estaban mezclados en la biblioteca): se ordenan solos la próxima vez que se
  regenera el equipo. Cada pack pasa a su carpeta y en la biblioteca común queda solo lo tuyo: lo que creaste a mano
  o cambiaste.

## Con sesiones en cadena

Combinado con las [sesiones en cadena](sesiones-en-cadena.md): la sesión del equipo de backend trabaja con el pack de
backend, y la del equipo de front, que parte de lo que hizo el backend, trabaja con el pack de front.
