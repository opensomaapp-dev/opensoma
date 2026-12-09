---
name: scrum-revision
description: Revisar un backlog antes de aprobarlo — que cubra el pedido, que cada ítem se pueda hacer por separado y se entienda solo, que las dependencias y los acuerdos cierren, que cada criterio se pueda comprobar y que los sprints que salen tengan objetivo y trabajo en paralelo — y devolver lo que no cierra a quien le toca.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# Revisar el backlog

Esta skill vale cuando el pedido es **armar el backlog** (si es la retro de un sprint, la que vale es `scrum-retro`).

Leé el pedido, la fuente (skill `scrum-fuente`: la página principal y la lista de partes; el detalle de una parte
solo si un ítem te hace dudar) y los dos archivos de `specs/scrum/` **como quedaron**. Lo que cuenta es lo que dicen
los archivos, no lo que dicen las respuestas de tus compañeros.

Revisá **todo**, en este orden, y anotá cada hallazgo con su severidad (regla `scrum-core.md`):

1. **Formato.** `backlog.json` es JSON válido y respeta la regla: claves únicas y sin espacios, `depende_de` con
   claves que existen, sin círculos, cada ítem con título, detalle, entrega y oficio (el tipo de trabajo, en
   pocas palabras, escrito igual en todos los ítems que lo piden, sin nombrar un equipo).
2. **Cobertura.** Cada parte de la fuente tiene su ítem. Ningún ítem pide algo que la fuente no pide. Lo que ya
   existía no se pide de nuevo. Si la fuente trae sus partes, hay un ítem por cada una, con su nombre.
3. **Independencia.** Ningún ítem necesita a otro «a mitad de camino». Dos ítems no producen lo mismo.
4. **Listos para empezar.** Cada ítem tiene para quién y para qué, incluye / no incluye, entre 2 y 6 criterios que
   se contestan sí o no, datos de entrada, entrega con sus archivos y el enlace a su parte de la fuente. Se entiende
   sin abrir la fuente.
5. **Dependencias y acuerdos** (skill `scrum-dependencias`). Por cada ítem, qué usa y quién lo deja:
   - ¿falta alguna? (usa algo que entrega otro ítem y no lo dice);
   - ¿cada una tiene su acuerdo con archivo, con la misma ruta en los dos ítems?
   - ¿sobra alguna? (va como MEDIUM: sugerencia).
6. **Criterios comprobables.** Ningún criterio necesita algo de un ítem del mismo sprint o de uno posterior.
7. **Sprints.** Armalos vos desde las dependencias y mirá:
   - que haya **exactamente un objetivo por sprint**, y que diga algo que se pueda mostrar al cerrar;
   - que el sprint 1 tenga trabajo para más de una oficina;
   - que ningún sprint tenga un solo ítem mientras otros esperan sin necesidad;
   - que lo de más valor no quede para el final solo por una dependencia que se podía cortar.
8. **Tamaño.** Un ítem que no termina una oficina en una sesión de trabajo se parte.
9. **Coincidencia.** `backlog.md` dice lo mismo que `backlog.json`: mismos ítems, dependencias y objetivos.

## Resultado

- Sin CRITICAL ni HIGH → **aprobado** (`RESULTADO: ok`). Los MEDIUM y LOW van como «Sugerencias (no frenan)».
- Con alguno → **cambios pedidos** (`RESULTADO: changes_requested`) con `PARA: <rol>` y la lista **completa**:

  ```
  1. [HIGH] `clave-del-item` — qué está mal → qué tiene que quedar escrito
  2. [HIGH] `otra-clave` — …
  ```

  - `PARA: analista`: cómo está escrito un ítem (alcance, criterios, datos de entrada, entrega, el archivo de un
    acuerdo).
  - `PARA: product-owner`: qué se hace (un ítem que falta o sobra, una dependencia, partir o juntar, un objetivo, el
    oficio de un ítem, el formato). Si hay de los dos tipos, va al Product Owner: después vuelve a pasar por el analista.

## Reglas de la revisión

- **Todo junto.** Terminá la lista entera antes de devolver.
- **Nunca con una consulta** (`pregunta`) **ni a la persona**: quien responde una consulta no puede modificar
  archivos, y la persona no edita el backlog.
- **No devuelvas por el orden de valor ni por lo que se decidió hacer**: eso es del Product Owner.
- **Segunda vuelta**: mirá lo que devolviste y que el arreglo no haya roto otra cosa. No abras hallazgos nuevos sobre
  lo que ya habías dado por bueno, salvo un CRITICAL. Resuelto lo devuelto, es `ok`.
- Si después de dos vueltas un punto sigue igual porque el otro rol no está de acuerdo, no insistas con las mismas
  palabras: decí qué riesgo queda si se aprueba así, para que lo decida quien aprueba.
