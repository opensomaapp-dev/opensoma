---
name: scrum-retro
description: Hacer la retro de un sprint cerrado entre los tres roles, a partir de sus hechos — encontrar la causa de lo que se repitió, se frenó o chocó, y proponer pocos cambios concretos (backlog, acuerdos, herramientas, skills, forma de trabajo) para el sprint que sigue.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# La retro del sprint

Esta skill vale cuando el pedido es la retro de un sprint («Retro del sprint N»). La hace **todo el equipo**, cada
rol con su mirada, sobre el mismo archivo: `specs/scrum/retro.json` (formato en la regla `scrum-retro.md`).

## Lo que hacen todos

1. **Leé los hechos**: `specs/scrum/retro/sprint-<n>.md`, entero (el pedido dice de qué sprint; si no lo dice, el de
   número más alto). Mirá también el backlog (`specs/scrum/backlog.md`, si está) para saber de qué era cada ítem.
2. **Si el archivo de hechos no está, no inventes**: respondé que falta y que se genera desde Pisos → el sprint
   cerrado → «Dejarle los hechos al equipo».
3. **Buscá patrones**, no casos sueltos, y **la causa**, no el síntoma.
4. **No repitas lo que opensoma ya propone**: el archivo termina con «Lo que ya propone opensoma». Lo tuyo es la
   causa y un cambio más preciso, o lo que esos números solos no muestran.
5. **Pocas y que se hagan**: entre todos, de 1 a 8 propuestas. Si tu mirada no suma ninguna, no sumes ninguna.

## Qué mira cada rol

| Si ves… | Preguntate… | Tipo | Lo mira |
|---------|-------------|------|---------|
| Ítems que no se terminaron | ¿El sprint era grande, o se frenó por otra cosa de esta lista? | `backlog` | Product Owner |
| Un ítem reabierto | ¿Se dio por terminado sin poder mirarlo? ¿El objetivo del sprint se cumplió igual? | `backlog` | Product Owner |
| Un choque al juntar lo terminado | ¿Dos ítems tocaban lo mismo? ¿Faltaba una dependencia? | `backlog` | Product Owner |
| Varios ítems con muchas devoluciones | ¿Tenían criterios de aceptación? ¿Eran grandes? | `backlog` | Analista |
| Mucha espera a una persona | ¿Qué dato faltaba? ¿Se podía dar con el ítem? | `backlog` | Analista |
| Un acuerdo que faltó o cambió | ¿Se cerró antes de que arranquen los que lo usan? | `acuerdo` | Analista |
| Pedidos entre oficinas sin responder | ¿Era algo que tenía que ser un acuerdo escrito? | `acuerdo` | Analista |
| Un rol con una herramienta que repite muchos pasos | ¿Le devuelven siempre lo mismo? ¿Con otra herramienta repite menos? | `herramienta` o `skill` | Scrum Master |
| Una herramienta sin cupo varias veces | ¿La usan muchos roles a la vez? ¿Tienen respaldo? | `herramienta` | Scrum Master |
| Una sesión sin publicar, esperas entre oficinas | ¿Falta un acuerdo de trabajo? | `proceso` | Scrum Master |

## Tu parte

- **Product Owner (empieza).** Creá `specs/scrum/retro.json` con el `sprint` y tus propuestas: lo que se arregla en
  el backlog (partir ítems, sumar una dependencia, achicar el sprint). Decí también, en tu respuesta, si el objetivo
  del sprint se cumplió.
- **Analista (sigue).** Sumá las tuyas al mismo archivo, sin tocar las del Product Owner: lo que sale de cómo estaban
  escritos los ítems y los acuerdos.
- **Scrum Master (cierra).** Sumá las de la forma de trabajar y dejá el archivo listo:
  - sacá las repetidas (entre sí, o con lo que ya propone opensoma);
  - que cada una nombre su hecho, con los números de los ítems;
  - que cada una diga quién la hace: la persona (en la pantalla del equipo, del backlog o de las integraciones) o el
    Product Owner (en el backlog);
  - que ninguna hable de una oficina o de una persona: del ítem, del rol o de la herramienta;
  - que el JSON sea válido y su `sprint` sea el del archivo de hechos.

  Si una propuesta de otro rol no sale de ningún hecho, no la borres: devolvela (`changes_requested`).

Si el sprint salió bien y nadie tiene nada que proponer, no se escribe el archivo: se dice en la respuesta.

## Checklist (el Scrum Master, al cerrar)

- [ ] Cada propuesta nombra un hecho del archivo
- [ ] Cada propuesta dice un cambio que alguien puede hacer mañana, y quién
- [ ] Ninguna repite lo que ya propone opensoma
- [ ] Ninguna culpa a una oficina o a una persona
- [ ] Entre 1 y 8 propuestas; `retro.json` válido y con el `sprint` correcto
