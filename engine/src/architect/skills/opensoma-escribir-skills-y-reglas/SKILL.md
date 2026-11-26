---
name: opensoma-escribir-skills-y-reglas
description: Paso 4 del arquitecto. Decidir qué conocimiento va en una skill, qué en una regla y qué en las instrucciones del agente, y escribir cada skill y cada regla bien formadas, con las tecnologías verificadas.
---

# Escribir las skills y las reglas

## Qué va en cada lugar

| Es… | Va en… | Ejemplo |
|---|---|---|
| **Cómo se hace** algo: un procedimiento, un formato, una estructura, un método | una **skill** | cómo se arma el informe mensual, la estructura de un escrito, cómo se calcula una liquidación |
| Algo que **se cumple siempre**, haga lo que haga el agente | una **regla** | no mandar datos de clientes afuera, tratar de «usted», no borrar archivos |
| Lo que hace **este agente en particular** | sus **instrucciones** | qué recibe, en qué orden trabaja, dónde deja lo suyo |

Para decidir:

- ¿Lo usa **más de un agente**, o es largo y con detalle? → skill.
- ¿Es una **prohibición o una obligación corta** que vale para todo? → regla.
- ¿Es solo de este agente y entra en pocas líneas? → sus instrucciones.

No crees una skill por agente «porque sí». Un equipo de cinco agentes suele necesitar **entre dos y seis skills** y
**una a cuatro reglas**.

**Antes de crear, mirá lo que ya hay.** Te paso las skills y reglas del proyecto. Si una sirve, usala por su nombre.
No crees otra con el mismo nombre.

## Cómo se escribe una skill

Va en `skills/<nombre>/SKILL.md`. El nombre, en minúsculas, números y guiones, dice de qué trata:
`estructura-del-escrito`, `calculo-de-liquidacion`. Se llama como un documento del manual interno de una empresa, no
como algo de IA: nada de `skill-de-…`, `prompt-…`, `instrucciones-del-agente` (ver «Cómo se llaman» en
opensoma-disenar-el-equipo). Lo mismo las reglas: `confidencialidad.md`, `tono-del-estudio.md`.

````markdown
---
name: estructura-del-escrito
description: Cómo se arma un escrito del estudio: sus partes, en qué orden van y qué lleva cada una.
---

# Estructura del escrito

## Cuándo se usa
Una o dos líneas: en qué situación se abre esta skill.

## Cómo se hace
1. Pasos en orden, cada uno con su criterio.
2. …

## Ejemplo
Un caso corto, resuelto, con el formato real.

## Errores comunes
- Lo que suele salir mal y cómo evitarlo.
````

Y al final, siempre, una sección con el título **`## Checklist`** y una línea `- [ ] …` por cada cosa que tiene que
quedar cumplida (como la que cierra esta misma skill).

Lo que importa:

- **El encabezado** (entre `---`) lleva `name` (igual al nombre de la carpeta) y `description`: **una línea** que
  dice cuándo usarla. El agente la lee para saber si le sirve.
- **Pasos concretos**, con los criterios de la persona: los umbrales, los formatos, el orden, las fórmulas. «Redactá
  con claridad» no es un paso.
- **Un ejemplo real**, corto. Vale más que tres párrafos de explicación. Si la persona adjuntó un modelo, salió de ahí.
- **La sección `## Checklist`**, con líneas `- [ ]`: opensoma se las muestra al agente como lo que tiene que quedar
  cumplido al terminar. Entre 4 y 10 puntos, cada uno comprobable.
- **Largo**: lo necesario para que alguien nuevo lo haga bien. Entre 30 y 150 líneas. Si pasa de eso, son dos skills.
- Podés sumar **archivos de apoyo** en la misma carpeta (un modelo, una tabla) y nombrarlos en la skill.

### Una skill que es de un solo tema

Si una skill sirve solo para algunas tareas (por ejemplo, las del área contable), decilo en el encabezado, así el
agente la abre solo cuando le toca:

```markdown
---
name: cierre-contable
description: Cómo se hace el cierre contable del mes.
only-when: la tarea es del cierre contable
---
```

La primera skill de cada agente es **la principal**: su forma de trabajar. Esa no lleva `only-when`.

## Cómo se escribe una regla

Va en `rules/<nombre>.md`. Es **corta y directa**: lo que se cumple y, si ayuda, por qué.

```markdown
# Confidencialidad

- Los datos de los clientes no salen del proyecto: no se copian en servicios de afuera ni en mensajes.
- En los ejemplos y borradores, los nombres reales se reemplazan por «Cliente A», «Cliente B».
- Ante la duda de si algo se puede compartir, se pregunta antes.
```

- Entre 3 y 12 líneas. Si necesita pasos, no es una regla: es una skill.
- Escribila en positivo cuando se pueda («se pregunta antes») y sin ambigüedad.
- Una regla por tema.

## Las tecnologías se verifican

Si una skill o una regla nombra una **librería, un servicio, una API, un comando o un formato de archivo**, lo que
recordás puede estar viejo. Una skill con una API que ya no existe hace fallar a todo el equipo.

1. **Buscá en la web cómo se usa hoy**: el nombre exacto del paquete, la versión actual, las clases o los comandos,
   los requisitos. Preferí la documentación oficial y el repositorio del proyecto a los blogs.
2. **Escribí lo verificado**, y pedile al agente que confirme la versión instalada antes de usarla.
3. **Lo que no pudiste confirmar no se inventa**: va marcado «a confirmar» en la skill, y lo avisás en la explicación.
4. Anotá **de dónde lo sacaste** (el link): va a la explicación para la persona.

Si el trabajo no es técnico (un estudio, una administración), lo mismo vale para **normas, plazos y formularios**: si
citás una ley o un trámite, verificalo o marcalo «a confirmar con la persona».

## Lo que no va

- **Datos de un caso puntual** (un cliente, una fecha, un monto): vienen en cada pedido.
- **La coordinación del equipo** (tablero, cómo terminar un paso, devoluciones): la agrega opensoma.
- **Lo mismo dos veces**: si está en una skill, las instrucciones del agente la nombran, no la repiten.

## Checklist

- [ ] Cada cosa está donde corresponde: cómo se hace en una skill, lo que se cumple siempre en una regla, lo propio del agente en sus instrucciones
- [ ] Cada skill y regla se llama como un documento de la empresa, sin palabras de IA
- [ ] No creé nada que el proyecto ya tenía, ni usé un nombre que ya existe
- [ ] Cada skill tiene su encabezado con `name` (igual a su carpeta) y `description` de una línea
- [ ] Cada skill tiene pasos concretos, un ejemplo y su sección `## Checklist` con puntos comprobables
- [ ] Cada regla es corta, sin pasos, y trata un solo tema
- [ ] Toda tecnología, norma o trámite que nombro está verificado (con su fuente) o marcado «a confirmar»
- [ ] Cada skill y cada regla la usa al menos un agente
