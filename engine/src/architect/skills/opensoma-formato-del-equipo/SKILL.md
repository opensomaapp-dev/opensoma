---
name: opensoma-formato-del-equipo
description: Paso 5 del arquitecto. El formato exacto del archivo del equipo (team.yaml) que opensoma acepta: sus campos, lo que opensoma comprueba y los errores que hacen que rechace la propuesta.
---

# El archivo del equipo

El equipo se escribe en `team.yaml`. opensoma lo valida, lo instala y arma con él los agentes de cada herramienta.
Si algo no cumple el formato, **rechaza la propuesta y te la devuelve**. Escribilo exacto.

## El archivo completo, comentado

```yaml
# Prepara los escritos del estudio: analiza el caso, redacta, revisa y arma la versión para presentar
version: 1
name: estudio-escritos
versioning: carpeta
roles:
  analista:
    tool: claude-code
    fallback: [codex, cursor]
    stage: plan
    description: Lee el caso y deja el resumen de hechos y pruebas
    access: write
    mcp: [notion]
    skills: [resumen-del-caso]
    rules: [confidencialidad.md]
    prompt: |
      # Analista del caso

      ## Tu trabajo
      …
  planificador:
    tool: claude-code
    fallback: [codex]
    stage: plan
    description: Define el enfoque y reparte el escrito en secciones
    access: write
    produces: [tasks]
    rules: [confidencialidad.md]
    prompt: |
      …
  redactor:
    tool: codex
    fallback: [claude-code]
    stage: task
    description: Redacta cada sección del escrito a partir del enfoque aprobado
    access: write
    replicas: 2
    skills: [estructura-del-escrito]
    rules: [confidencialidad.md, tono-del-estudio.md]
    prompt: |
      …
  revisor:
    tool: cursor
    fallback: [claude-code]
    stage: task
    description: Revisa cada sección contra el enfoque y las normas citadas
    access: read-only
    skills: [control-del-escrito]
    rules: [confidencialidad.md]
    prompt: |
      …
  compaginador:
    tool: claude-code
    fallback: [codex]
    stage: close
    description: Junta las secciones en el escrito final, con índice y anexos
    access: write
    skills: [estructura-del-escrito]
    rules: [confidencialidad.md]
    prompt: |
      …
flow:
  - analista -> planificador
  - planificador -> redactor
  - redactor -> revisor
  - revisor -> redactor: { when: changes_requested }
  - revisor -> compaginador
gates:
  - after: planificador
  - after: compaginador
mcp:
  notion:
    url: https://mcp.notion.com/mcp
    auth: oauth
limits:
  max_cost_usd: 20
```

## Campo por campo

### Arriba

| Campo | Qué es |
|---|---|
| **La primera línea** (`# …`) | Para qué sirve el equipo, en una frase. La persona la ve en la tarjeta del equipo. **Obligatoria.** |
| `version: 1` | Siempre así. |
| `name` | El nombre del equipo: minúsculas, números y guiones. Distinto de los equipos que el proyecto ya tiene (te los paso). |
| `versioning: carpeta` | **Solo si la carpeta del proyecto no es un repositorio git** (te lo digo en la tarea). Si es git, no pongas este campo. |
| `verify` | **Solo si hay un comando que comprueba el trabajo solo** (pruebas, una validación). Ej.: `verify: npm test`. Si no hay, no lo pongas: no inventes uno. |

### Cada agente (`roles`)

El nombre del agente es la clave: minúsculas, números y guiones, empieza con letra.

| Campo | Obligatorio | Qué es |
|---|---|---|
| `tool` | sí | Su herramienta de IA. Una de las que te paso como disponibles (`claude-code`, `codex`, `cursor`, `copilot`, `opencode`, `kiro`…). |
| `stage` | sí | Su etapa: `plan`, `task`, `close` o `publish`. |
| `description` | sí | Una línea, para la persona: qué resuelve. |
| `prompt` | sí | Sus instrucciones. Con `prompt: \|` y el texto indentado debajo. |
| `access` | sí | `write` si escribe o modifica archivos; `read-only` si solo lee y opina (quien revisa). |
| `fallback` | recomendado | Lista de herramientas de respaldo, de las disponibles, sin repetir la suya. |
| `skills` | si usa | Lista de skills, por su nombre. La primera es la principal. |
| `rules` | si usa | Lista de reglas, por el nombre del archivo, **con `.md`**. |
| `produces: [tasks]` | uno solo | **Va en el agente de Planificación que reparte las tareas, y en ningún otro.** |
| `replicas` | opcional | Cuántas copias trabajan a la vez (2 o 3), solo para agentes de `task` con muchas tareas independientes. |
| `mcp` | si usa | Lista de integraciones que usa, de las definidas abajo en `mcp:`. |
| `model` | no | Solo si la persona pidió un modelo en particular. |

**No uses** `base`, `inherit` ni `consult`: no existen para vos. A quién le pregunta cada agente no se configura.

### El recorrido (`flow`)

Cada línea es «quién le pasa a quién»:

- `a -> b` — cuando termina `a`, sigue `b`.
- `b -> a: { when: changes_requested }` — `b` puede **devolverle** el trabajo a `a` para que lo corrija.

Cómo armarlo:

1. **La cadena de Planificación**, en orden: `analista -> planificador`.
2. **De quien reparte a quienes hacen las tareas**: `planificador -> redactor` (una línea por cada agente que arranca
   tareas).
3. **El recorrido de cada tarea**, en fila: `redactor -> revisor`. Y la devolución: `revisor -> redactor: { when:
   changes_requested }`.
4. **Del último de la tarea al Cierre**, y del Cierre a la Entrega: `revisor -> compaginador`, `compaginador ->
   quien-envia`.

Dentro de una tarea **no hay ramas**: un agente no le pasa la tarea a dos a la vez.

### Las aprobaciones (`gates`)

`- after: <agente>`: cuando ese agente termina, el equipo frena hasta que la persona aprueba. Una línea por punto.

### Las integraciones (`mcp`)

Si un agente usa una integración, va **en dos lugares**: su definición arriba, en `mcp:` (copiada tal cual te la
paso; las claves van como referencia `${NOMBRE}`, **nunca el valor**), y su nombre en el `mcp:` del agente.

### Los límites (`limits`)

Opcional. `max_cost_usd`: cuánto puede gastar un trabajo como mucho, si las herramientas informan el costo. Poné un
tope razonable para el tamaño del trabajo (entre 5 y 50).

## Si son varios equipos

En vez de `team.yaml`, un archivo por equipo en `equipos/<nombre>.yaml`. Cada uno con su `name` distinto y su
primera línea de comentario. Las skills y reglas se comparten (van en `skills/` y `rules/`, una sola vez).

## Lo que opensoma comprueba (y rechaza si falla)

- El archivo es YAML válido y tiene `version`, `name` y `roles`.
- Cada agente tiene `tool`, `stage`, `description`, `access` y `prompt`; el `prompt` es su trabajo de verdad, no una
  frase.
- Las instrucciones no hablan de la coordinación (no aparece `RESULTADO:`).
- Si hay agentes fuera de Planificación, **uno de Planificación tiene `produces: [tasks]`**.
- Todo agente nombrado en `flow` y en `gates` existe en `roles`.
- Dentro de una tarea el recorrido es una fila.
- Cada skill y cada regla que usa un agente **existe**: la creaste en esta carpeta o ya está en el proyecto.
- Cada skill y cada regla que creaste **la usa algún agente**, y no pisa una que el proyecto ya tiene.
- Cada skill nueva tiene su encabezado con `name` y `description`, y contenido de verdad.
- Cada integración que usa un agente está definida en `mcp:`.
- Está `PROPUESTA.md`.

Después, opensoma **ensaya** la propuesta: la instala y la arma en una copia del proyecto. Si ahí falla algo, también
te lo devuelve.

## Errores comunes

- Una regla sin `.md` en la lista del agente (`rules: [confidencialidad]`).
- El `prompt` sin indentar debajo de `prompt: |`, o con una línea que arranca sin sangría.
- Dos puntos (`:`) en una `description` sin comillas: poné el texto entre comillas.
- Un agente en `flow` escrito distinto que en `roles` (`revisor` y `revisora`).
- `produces: [tasks]` en un agente de `task`, o en dos agentes.
- Una herramienta que no está en la lista de disponibles.
- `versioning: carpeta` en un repositorio git, o un `verify` inventado.

## Checklist

- [ ] La primera línea es un comentario que dice para qué sirve el equipo
- [ ] Cada agente tiene `tool`, `stage`, `description`, `access` y `prompt`, y respaldo en `fallback`
- [ ] Un solo agente tiene `produces: [tasks]`, y es de Planificación
- [ ] `flow` nombra solo agentes que existen, y dentro de una tarea es una fila con su devolución
- [ ] `gates` tiene uno o dos puntos de aprobación
- [ ] Cada skill y regla nombrada existe (acá o en el proyecto), y las reglas llevan `.md`
- [ ] Cada integración usada está definida en `mcp:`, con las claves como referencia
- [ ] No usé `base`, `inherit`, `consult`, ni un `versioning` o `verify` que no correspondan
