---
name: scrum-vision
description: Entender un proyecto antes de partirlo — para quién es, qué problema resuelve, qué tiene que quedar hecho, qué ya existe y qué límites hay. Lo que falta y nadie puede decidir por la persona se pregunta antes de proponer, todo junto.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# Entender el proyecto

Esta skill vale cuando el pedido es **armar el backlog** (si es la retro de un sprint, la que vale es `scrum-retro`).

Con la fuente ya leída (skill `scrum-fuente`), y antes de escribir un solo ítem, contestá estas seis preguntas con lo
que dice la fuente y lo que hay en el proyecto.

1. **Para quién es.** Quién va a usar el resultado (una persona, un área, un cliente). Si hay más de uno, cuál manda.
2. **Qué problema resuelve.** Qué no se puede hacer hoy, o qué sale mal o caro.
3. **Qué queda hecho al final.** En resultados que se pueden mirar, no en actividades.
4. **Qué ya existe.** Mirá el proyecto (`mapa` del MCP `opensoma`, las carpetas, `specs/`). Lo que ya está hecho no
   es un ítem; lo que está a medias, sí, por lo que falta.
5. **Qué límites hay.** Fechas, lo que no se puede tocar, lo que tiene que aprobar una persona, normas del rubro,
   herramientas o formas de trabajo que la fuente fija.
6. **Qué queda afuera.** Lo que alguien podría esperar y este proyecto no hace.

## Lo que falta

| Falta… | Qué hacés |
|--------|-----------|
| La 1, la 2 o la 3, y no se deduce de la fuente | **Preguntás** antes de proponer. Sin eso no hay backlog. |
| Una decisión del negocio (una prioridad, una fecha, si algo entra o no, una regla que la fuente deja a medias o contradice) | **No frena.** Hacés lo que harías si no hay preferencia y lo anotás como **supuesto**, con la otra opción a la vista. |
| Un dato de la 4, la 5 o la 6 que no cambia los ítems | Lo anotás como **supuesto** en el resumen, a la vista de quien aprueba. |
| Algo que se resuelve leyendo mejor la fuente o mirando el proyecto | Lo buscás. No se pregunta. |

Si de verdad hay que preguntar (la primera fila), las preguntas van **todas juntas, una sola vez**, numeradas, cada una se contesta en una línea (regla
`scrum-trabajo.md`). Lo que te contesten queda en «Decisiones» de `backlog.md`.

No inventes nombres, fechas, carpetas, sistemas ni áreas que la fuente no nombra.

## Checklist

- [ ] Puedo decir en una frase para quién es y qué problema resuelve
- [ ] Tengo la lista de lo que queda hecho al final, en resultados
- [ ] Sé qué existe ya y no lo voy a pedir de nuevo
- [ ] Pregunté de una vez lo que solo la persona puede decidir
- [ ] Lo que supuse está escrito como supuesto
