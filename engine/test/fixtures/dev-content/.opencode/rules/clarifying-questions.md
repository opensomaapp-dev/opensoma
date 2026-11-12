# Preguntas de clarificación (analista y TL)

Cuando falte información **material** en la fuente o en el spec, **no inventes** ni rellenes con supuestos silenciosos.

Usá la herramienta nativa **`question`** de OpenCode (UI con opciones + “Type your own answer”). **No** pegues la pregunta solo como texto en el chat si podés usar `question`.

## Cuándo preguntar (STOP)

Preguntá **antes** de escribir `spec.md`, `_sources.md` o crear tasks si la decisión cambia:

- alcance, campos obligatorios, reglas de negocio
- identificadores, unicidad, estados permitidos
- errores / mensajes observables
- NFR que afectan AC (auditoría, privacidad, retención)
- descomposición técnica (1 task vs varias, capas, contrato API)
- identidad de stack (paquetes, groupId, etc.) **solo si** el stack pack está instalado y sus rules lo exigen

**No** preguntes por detalles menores: asumí algo razonable, documentalo en `## Assumptions` / descripción de task.

## Formato `question` (obligatorio)

- **1 pregunta por llamada** (o máx. 2 si están muy ligadas). Tras la respuesta, seguí o preguntá la siguiente.
- Cada pregunta:
  - `header`: etiqueta corta (≤ 30 caracteres)
  - `question`: enunciado completo
  - `options`: **3–4 opciones** concretas + siempre una de escape (`Definir después` / `Otra`)
  - Cada opción: `label` corto + `description` de 1 línea
- `multiple: false` salvo que tenga sentido elegir varias

### Ejemplo (analista — campos mínimos)

```json
{
  "questions": [
    {
      "header": "Campos mínimos",
      "question": "¿Cuáles son los campos mínimos obligatorios para el alta del recurso del dominio?",
      "options": [
        {
          "label": "Id + Nombre",
          "description": "Identificador de negocio + nombre (mínimo esencial)"
        },
        {
          "label": "Id + Nombre + Contacto",
          "description": "Anteriores + email y/o teléfono"
        },
        {
          "label": "Id + Contacto + Origen",
          "description": "Anteriores + canal de origen"
        },
        {
          "label": "Definir después",
          "description": "Dejar abierto en Open Questions"
        }
      ]
    }
  ]
}
```

### Ejemplo (TL — descomposición de tasks)

```json
{
  "questions": [
    {
      "header": "Slice técnico",
      "question": "El requirement no define si foundation y feature van juntos. ¿Cómo lo partimos?",
      "options": [
        {
          "label": "1 TASK todo",
          "description": "Todo el slice en una sola TASK"
        },
        {
          "label": "Foundation + feature",
          "description": "TASK foundation + TASK feature (recomendado si hay stack pack)"
        },
        {
          "label": "Más granular",
          "description": "Varias TASK por capa / concern"
        },
        {
          "label": "Otra",
          "description": "Indicaré cómo partirlo en respuesta libre"
        }
      ]
    }
  ]
}
```

## Después de la respuesta

1. **Analista:** volcar en el spec y en `_sources.md` (`Resolved via user decision: …`). Si eligió “Definir después”, dejá `## Open Questions`.
2. **TL:** reflejar en `-d`, `--ac` y `--dod`. No crear tickets con supuestos no confirmados.
3. Si quedan más ambigüedades, **otra** llamada a `question`.

## Prohibido

- Inventar reglas de negocio “típicas” sin fuente ni OK del usuario
- Inferir identidad de stack desde el nombre del repo (usar `project.yaml`, stack pack, o `question`)
- Preguntar en prosa larga sin opciones cuando hay 2–4 alternativas claras
- Avanzar a escribir spec/tasks con huecos que cambian AC o contrato
