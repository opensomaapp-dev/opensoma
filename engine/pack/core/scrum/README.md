# Equipo scrum (v1.0) — viene con opensoma

El **equipo Scrum** del proyecto. Arma el **backlog** y, después de cada sprint, hace la **retro**. No hace el
trabajo: eso es de los equipos de cada oficina, con el equipo de su oficio.

Es parte de opensoma: está en cada proyecto sin importarlo, y se pone al día solo cuando opensoma trae una versión
nueva. Sirve para cualquier área (software, operaciones, finanzas, marketing, legales): no trae datos de ningún
proyecto ni supone un rubro.

## Los roles

| Rol | Al armar el backlog | En la retro de un sprint |
|-----|---------------------|--------------------------|
| product-owner | Lee la fuente completa, entiende el proyecto y arma el backlog: los ítems en orden de valor, sus dependencias, el oficio que pide cada uno y el objetivo de cada sprint | Dice si el objetivo se cumplió y qué cambia en el backlog |
| analista | Deja cada ítem listo para empezar: alcance, criterios de aceptación comprobables, datos de entrada y entrega verificable | Busca la causa en cómo estaban escritos los ítems y los acuerdos |
| scrum-master | Revisa que se pueda hacer: cobertura, ítems separables, dependencias que cierran, criterios comprobables y sprints parejos | Suma lo de la forma de trabajar (herramientas, skills, proceso) y cierra la propuesta |

## Se arregla solo

Lo que no cierra **se le devuelve a quien le toca**, no se le pregunta ni se le pide a la persona:

- el analista le devuelve al Product Owner lo que solo él decide (una dependencia, partir un ítem, un objetivo);
- el Scrum Master le devuelve al analista (cómo está escrito un ítem) o al Product Owner (qué se hace);
- quien recibe una devolución aplica todo en los archivos y el backlog vuelve a pasar por los que siguen.

A la persona le llegan solo dos cosas: las preguntas que nadie más puede contestar (para quién es, una prioridad
del negocio, una fecha), todas juntas y antes de proponer; y la propuesta cerrada, para aprobar en **Pisos**. Si un
rol le devolvió el trabajo a otro tres veces y todavía falta algo, quien lo hizo tiene una última vuelta para
corregirlo y el equipo sigue con lo pendiente anotado: eso no se le pregunta a la persona.

Además, opensoma comprueba el `backlog.json` apenas se escribe: si no se puede leer, tiene una dependencia que no
existe o un círculo, o le falta el objetivo de un sprint, se lo devuelve a quien lo escribió antes de seguir.

## Qué deja

- **Armar el backlog**: `specs/scrum/backlog.md` (para leer: resumen, decisiones, supuestos, una tabla por sprint,
  un diagrama y el detalle de cada ítem) y `specs/scrum/backlog.json` (la propuesta que se suma al backlog).
- **La retro**: lee `specs/scrum/retro/sprint-<n>.md` (lo deja opensoma al cerrar el sprint) y deja
  `specs/scrum/retro.json`.

## Las fuentes

El pedido puede estar en el texto de la orden, en archivos del proyecto o en otro sistema (Notion, Jira, Confluence,
Drive…). Las conexiones remotas del proyecto (Configuración → Integraciones) les llegan solas a los tres roles: no
hace falta tildarlos.

## Skills y reglas

| Skill | Para qué | Quién |
|-------|----------|-------|
| `scrum-fuente` | Leer la fuente completa y una vez, con cada página que enlaza | Los tres |
| `scrum-vision` | Entender el proyecto antes de partirlo; qué se pregunta y qué se supone | Product Owner |
| `scrum-backlog` | Cortar en ítems, ordenar por valor y escribir la propuesta | Product Owner |
| `scrum-dependencias` | Qué usa cada ítem y quién lo deja; acuerdos, sprints y criterios comprobables | Los tres |
| `scrum-refinamiento` | Dejar cada ítem listo para empezar | Analista |
| `scrum-revision` | Revisar el backlog y devolver lo que no cierra a quien le toca | Scrum Master |
| `scrum-retro` | La retro del sprint | Los tres |

Reglas: `scrum-core.md` (las palabras, el ítem listo, las dependencias, el formato, la severidad),
`scrum-trabajo.md` (cómo se arregla el equipo: devolver, preguntar, comprobar antes de entregar) y `scrum-retro.md`.

## Versiones

- **1.7** — Cada ítem dice qué **oficio** pide (el tipo de trabajo, en pocas palabras, sin nombrar un equipo): con
  eso quien aprueba ve en Pisos qué equipo lo puede hacer.
- **1.0** — Pasa a venir con opensoma. Lee la fuente completa (skill `scrum-fuente`), busca las dependencias reales
  (skill `scrum-dependencias`), cada criterio se comprueba con lo que el ítem tiene, y el equipo se arregla solo
  (regla `scrum-trabajo.md`): el analista y el Scrum Master devuelven a quien le toca.
- **0.2** — El Scrum Master pide los cambios con `changes_requested`, nunca con una consulta.
- **0.1** — Primera versión.
