# Reglas — la retro de un sprint

La retro sirve para una sola cosa: **cambiar algo concreto antes del sprint que sigue**. No es un informe.

## De dónde sale

Cuando una persona cierra un sprint, opensoma deja **los hechos** en `specs/scrum/retro/sprint-<n>.md`: cuánto se
trabajó, cuántas devoluciones hubo, qué rol con qué herramienta repitió pasos, qué herramienta se quedó sin cupo,
cuánto se esperó a una persona, qué pedidos entre oficinas quedaron sin responder, y qué pasó al juntar lo terminado
(choques, acuerdos que faltaron o cambiaron). Son números que dejaron las sesiones de todas las oficinas.

Ese archivo ya trae lo que opensoma propone solo (una acción por cada número que se pasó de la raya). El equipo
**suma lo que los números solos no dicen**: la causa y el cambio. La hacen los tres roles, cada uno con su mirada.

## Qué es una buena propuesta

1. **Sale de un hecho** del archivo, y lo nombra. Sin hecho, no hay propuesta.
2. **Dice la causa más probable**, no repite el síntoma.
3. **Es un cambio que alguien puede hacer mañana**, y dice quién: la persona (en la pantalla del equipo, del backlog
   o de integraciones) o el Product Owner (en el backlog).
4. **No repite** una acción que el archivo ya trae.
5. **Una cosa por propuesta.** Entre 1 y 8 propuestas: pocas y que se hagan.

Los tipos (`tipo`):

| Tipo | Cuándo | Ejemplo de cambio |
|------|--------|-------------------|
| `herramienta` | Un rol repite pasos o se queda sin cupo con una herramienta | Cambiar la herramienta de ese rol, o ponerle un respaldo |
| `skill` | A un rol le devuelven siempre lo mismo | Sumarle una skill de eso, o un pack del oficio |
| `backlog` | Ítems grandes, reabiertos o que no se terminaron | Partirlos, o escribir mejor sus criterios de aceptación |
| `acuerdo` | Un acuerdo faltó, cambió o chocó al juntar | Cerrarlo en un ítem propio antes de los que lo usan |
| `proceso` | Esperas a una persona, pedidos sin responder, sesiones sin publicar | Un acuerdo de trabajo entre las oficinas |

## El formato (`specs/scrum/retro.json`)

```json
{
  "sprint": 2,
  "propuestas": [
    {
      "tipo": "skill",
      "titulo": "Sumarle al revisor una skill de criterios de aceptación",
      "detalle": "P-4 y P-6 volvieron 3 veces cada uno y las devoluciones fueron por criterios que no estaban escritos. Lo hace la persona, en Equipo."
    }
  ]
}
```

- `sprint`: el número del sprint de la retro (el del archivo de hechos).
- `titulo`: el cambio, en imperativo, en una línea.
- `detalle`: el hecho que lo justifica (con los números de los ítems) y quién lo hace. Hasta 3 líneas.
- Es JSON válido: comillas dobles, sin comentarios ni comas de más.

## Lo que nunca se hace

- Aplicar un cambio: **nada se aplica solo**. Cada propuesta la acepta o la descarta una persona.
- Tocar el equipo, el backlog, las integraciones o el resultado del proyecto.
- Culpar a una oficina o a una persona: se habla del ítem, del rol y de la herramienta.
- Proponer algo que no sale de un hecho del archivo.

## Severidad (para el Scrum Master, al cerrar)

- **CRITICAL**: el JSON no respeta el formato, o el sprint no es el del archivo de hechos.
- **HIGH**: una propuesta sin hecho que la sostenga · una que no dice qué cambiar · una que repite lo que ya propuso
  opensoma · una que culpa a alguien.
- **MEDIUM**: no dice quién la hace · junta dos cambios en una.
- **LOW**: redacción.
