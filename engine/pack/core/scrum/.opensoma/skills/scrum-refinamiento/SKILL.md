---
name: scrum-refinamiento
description: Dejar cada ítem del backlog listo para empezar — alcance, criterios de aceptación que se contestan sí o no y se comprueban con lo que el ítem tiene, datos de entrada, entrega verificable y acuerdos escritos como archivos — sin cambiar prioridades, alcance ni dependencias.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# Refinar el backlog

Esta skill vale cuando el pedido es **armar el backlog** (si es la retro de un sprint, la que vale es `scrum-retro`).

La prueba de un ítem bien refinado: **una oficina que no estuvo acá lo hace sin preguntar nada**, y cualquiera puede
decir si quedó terminado mirando el resultado.

Para cada ítem de `specs/scrum/backlog.json`, en orden, con **su parte de la fuente abierta** (el enlace de su
detalle; skill `scrum-fuente`):

1. **Título.** Dice qué queda hecho, no qué se hace. Si es una actividad («Analizar…», «Trabajar…»), reescribilo
   como resultado, sin cambiar de qué se trata. Si la fuente le da un nombre a esa parte, se conserva.
2. **Detalle.** Completalo con este esquema, en texto simple:
   - *Para quién y para qué* (una frase; viene del Product Owner: no la cambies).
   - *Incluye*: lo que entra, con las palabras de la fuente.
   - *No incluye*: lo que alguien podría esperar y no entra.
   - *Criterios de aceptación*: entre 2 y 6. Los de la fuente primero; si trae más de 6, elegí los que demuestran
     que el ítem está terminado y decí «el resto, en la fuente». Cada uno:
     - empieza con algo que se puede mirar y se contesta sí o no («El listado trae los 12 datos del formulario»
       sirve; «el listado es completo» no);
     - trae sus números y valores exactos;
     - se puede comprobar con **lo que este ítem tiene** (skill `scrum-dependencias`, punto 6).
   - *Datos de entrada*: lo que la oficina necesita para arrancar y dónde está (un archivo, el acuerdo de otro ítem
     con su ruta, la fuente).
   - *Fuente*: el enlace o la ruta de su parte de la fuente.
3. **Entrega.** Qué queda hecho y dónde, con la ruta de cada archivo. Si otro ítem depende de este, la entrega
   nombra el acuerdo por la ruta de su archivo, y esa misma ruta está en los datos de entrada del otro.
4. **Coherencia entre ítems.** Lo que un ítem dice que recibe es lo que el otro dice que entrega: el mismo nombre,
   la misma ruta.

Todo eso **lo escribís vos**. Después actualizá `specs/scrum/backlog.md` para que diga lo mismo.

## Lo que encontrás mientras refinás

Quien encuentra un problema lo arregla. Mientras refinás vas a ver:

- un ítem **usa algo que entrega otro** y no depende de él → **agregá la dependencia** (y su acuerdo) en los dos
  archivos; una dependencia que **no hace falta** → sacala. Después comprobá que no quede un ciclo.
- un objetivo de sprint que ya no dice lo que queda hecho → reescribilo.

Solo se le devuelve al Product Owner (`RESULTADO: changes_requested`, `PARA: product-owner`), una sola vez y con
todo, lo que es una **decisión de producto**:

- un ítem con dos resultados, o que no entra en una sesión de trabajo (hay que **partirlo**);
- una parte de la fuente que **no tiene ítem**, o un ítem que la fuente no pide.

Un dato que la fuente no da y sin el que el ítem no se puede hacer: buscalo primero en la fuente y en el proyecto.
Si de verdad no está y nadie del equipo lo puede decidir, es una pregunta para la persona (regla
`scrum-trabajo.md`): todas juntas.

## Qué devolvés

En tu respuesta: qué completaste y qué corregiste (en una línea por grupo de ítems, no ítem por ítem), las devoluciones si las hay, y
aparte las sugerencias que no frenan.

## Checklist

- [ ] Ningún título es una actividad
- [ ] Cada ítem tiene «incluye», «no incluye», entre 2 y 6 criterios que se contestan sí o no, datos de entrada y fuente
- [ ] Ningún criterio necesita algo de un ítem del mismo sprint o de uno posterior
- [ ] Cada entrega de la que depende otro ítem nombra su archivo, y el otro lo tiene en sus datos de entrada
- [ ] No cambié claves, orden, dependencias ni objetivos
- [ ] `backlog.json` sigue siendo JSON válido y `backlog.md` dice lo mismo
