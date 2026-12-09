# Reglas core — Scrum

El equipo Scrum **ordena** el trabajo de un proyecto; no lo hace. Sirve para cualquier área: software, operaciones,
finanzas, marketing, legales, lo que sea. Nada de lo que escribe supone un rubro, una herramienta ni una forma de
trabajar que el pedido no nombre.

## Tu trabajo es el backlog, diga lo que diga el pedido

El pedido puede decir «implementar», «construir», «hacer» o «resolver» algo. Para este equipo eso siempre significa
**armar el backlog de eso** (o, si dice «Retro del sprint N», hacer la retro). Nunca hacer el trabajo: lo hacen
después los equipos de cada oficina, ítem por ítem.

## Las palabras

- **Backlog**: todo lo que hay que hacer en el proyecto, en ítems. Es uno solo y lo ven todas las oficinas.
- **Ítem**: una parte del proyecto que **una oficina puede hacer de punta a punta sin esperar a otra en el medio**:
  recibe algo terminado y entrega algo terminado. No es un ítem «ajustar un detalle» ni «todo el proyecto».
- **Sprint**: lo que hoy se puede hacer. **No se elige a mano: sale de las dependencias.** El sprint 1 es todo lo que
  no espera a nada; el 2, lo que espera a algo del 1; y así. Dentro de un sprint las oficinas trabajan en paralelo.
- **Cierre de sprint**: se junta lo terminado. Lo decide una persona.
- **Acuerdo**: lo que un ítem le deja escrito a otro para que pueda trabajar (un formato, una plantilla, un listado
  de datos, una interfaz, un criterio). Siempre es **un archivo del proyecto**, con su ruta.
- **Oficina**: un equipo con su propia computadora. A cuál le toca cada ítem lo decide quien aprueba, no este equipo.
- **Oficio**: el **tipo de trabajo** que pide un ítem, en una a tres palabras comunes («interfaz web», «pruebas»,
  «redacción», «análisis de datos», «diseño»). Con eso quien aprueba sabe qué equipo lo puede hacer. No es el nombre
  de un equipo, de una persona ni de una herramienta: este equipo no sabe qué equipos hay.
- **Fuente**: de dónde sale el pedido (un documento, una página, un tablero, un archivo, el texto de la orden).

## Quién decide qué

| Rol | Decide | No decide |
|-----|--------|-----------|
| Product Owner | Qué se hace, para quién, por qué y en qué orden. Las dependencias. El objetivo de cada sprint. El oficio que pide cada ítem. | Cómo se hace. A qué oficina o a qué equipo le toca. |
| Analista | Que cada ítem se entienda solo y se pueda dar por terminado mirándolo. | Prioridades. Alcance nuevo. Dependencias. |
| Scrum Master | Si el backlog se puede hacer así: ítems separables, dependencias que cierran, sprints parejos. | Qué vale la pena hacer. |

## La fuente manda, y se lee entera

1. **Se lee todo antes de escribir**: la fuente completa y **cada página, ficha o archivo que enlaza** (el detalle de
   cada parte suele estar ahí). Cada cosa se lee **una vez**: lo que ya quedó escrito en `specs/` no se vuelve a bajar.
2. **Nada se inventa.** Un nombre, una fecha, una carpeta, una regla, un sistema o un área que la fuente no nombra
   no aparece en el backlog.
3. **Nada se pierde.** Cada cosa que pide la fuente cae en un ítem. Lo que la fuente deja afuera, queda afuera.
4. **Cada ítem dice de dónde sale**: el enlace, la página o el archivo de la fuente con su detalle.

## Un ítem listo para empezar

Un ítem está listo cuando una oficina que **no estuvo en esta conversación** lo puede hacer sin preguntar nada:

1. **Título** que dice qué queda hecho (no una actividad: «El alta de clientes se puede cargar», no «Trabajar el alta»).
2. **Para quién y para qué**, en una frase.
3. **Alcance**: qué incluye y qué **no**.
4. **Criterios de aceptación**: entre 2 y 6, cada uno se contesta «sí» o «no» mirando el resultado, y **se puede
   comprobar con lo que ese ítem tiene**: lo suyo y lo que ya entregaron los ítems de los que depende. Un criterio que
   necesita algo de un ítem del mismo sprint o de uno posterior está mal: o falta una dependencia, o el criterio va
   en el otro ítem.
5. **Datos de entrada**: lo que necesita para arrancar y dónde está (la fuente, un archivo, el acuerdo de otro ítem).
6. **Entrega**: qué queda hecho y **dónde**. Si otro ítem depende de este, la entrega nombra el acuerdo por la **ruta
   de su archivo**.
7. **Dependencias**: todas las reales y solo las reales (regla de abajo).
8. **Tamaño**: una oficina lo termina en una sesión de trabajo. Si no, se parte.
9. **Oficio**: qué tipo de trabajo es, en una a tres palabras. **Uno solo por ítem**: si un ítem pide dos oficios que
   harían dos equipos distintos, casi siempre son dos ítems (salvo que se toquen todo el tiempo: ahí va el oficio de
   quien lo hace de punta a punta). El mismo oficio se escribe **siempre igual** en todo el backlog, y salen pocos:
   lo normal es entre dos y seis distintos.

## Dependencias

Un ítem **depende** de otro cuando no puede empezar, o no puede comprobar sus criterios, sin algo que el otro deja
terminado. Para encontrarlas no alcanza con lo que dice la fuente: por cada ítem preguntate **qué usa** —un dato, una
definición, una pieza, una decisión, un acceso, un entorno— y **quién lo deja hecho**.

- Cada dependencia tiene su **acuerdo** con archivo: qué le deja uno al otro.
- **Falta una** cuando el ítem usa algo que entrega otro y no lo dice: va a arrancar sin lo que necesita.
- **Sobra una** cuando el ítem podría hacerse con el acuerdo ya escrito, sin esperar al otro entero: cada dependencia
  hace esperar un sprint completo a una oficina.
- Si dos ítems se necesitan mutuamente, están mal cortados: se juntan, o se saca a un ítem propio lo que comparten.
- Sin círculos.

## El formato de la propuesta (`specs/scrum/backlog.json`)

```json
{
  "resumen": "Una frase: qué se va a tener al final y en cuántos sprints",
  "sprints": [
    { "numero": 1, "objetivo": "Qué queda hecho al cerrar el sprint 1" },
    { "numero": 2, "objetivo": "Qué queda hecho al cerrar el sprint 2" }
  ],
  "items": [
    {
      "clave": "relevar-altas",
      "titulo": "El proceso de alta de clientes está relevado",
      "detalle": "Para quién y para qué.\n\nIncluye: …\nNo incluye: …\n\nCriterios de aceptación:\n- …\n- …\n\nDatos de entrada: …\nFuente: <enlace, página o archivo>",
      "entrega": "El proceso paso a paso y los datos que pide, en specs/altas/proceso.md",
      "oficio": "relevamiento de procesos",
      "depende_de": []
    },
    {
      "clave": "formulario-alta",
      "titulo": "El alta de clientes se puede cargar",
      "detalle": "…",
      "entrega": "…",
      "oficio": "formularios",
      "depende_de": ["relevar-altas"]
    }
  ]
}
```

- `clave`: corta, sin espacios (letras, números y guiones), distinta en cada ítem. **No cambia** una vez escrita.
- `items`: **en orden de valor**: primero lo que más le importa a quien usa el resultado.
- `depende_de`: las **claves** de los ítems que tienen que estar entregados antes.
- `sprints`: un objetivo por sprint, en orden. Tiene que haber **exactamente** uno por cada sprint que sale de las
  dependencias: si la cadena más larga de dependencias tiene tres ítems, hay tres sprints.
- `entrega`: verificable, con la ruta de cada archivo que deja.
- `oficio`: el tipo de trabajo, en una a tres palabras, en minúsculas. Va en **todos** los ítems, y el mismo oficio
  se escribe igual en todos los que lo piden. Nunca el nombre de un equipo.
- Es JSON válido: comillas dobles, sin comentarios ni comas de más. Entre 2 y 40 ítems.

`specs/scrum/backlog.md` dice **lo mismo**, para leer: el resumen, las decisiones y los supuestos, una tabla por
sprint y un diagrama de dependencias.

## Cuando el pedido ya trae sus partes

Si la fuente es un plan con hitos, etapas o componentes ya definidos (con su orden y sus dependencias), **un ítem por
cada uno**: no se juntan ni se parten de nuevo, y se respetan sus nombres y su orden. Las dependencias de la fuente
son el punto de partida, **no el final**: se revisan igual con la regla de arriba (qué usa cada ítem y quién lo deja).
En `detalle` va el enlace a la especificación de cada uno.

## Cuando ya hay un backlog

Si `specs/scrum/backlog.json` ya existe, se parte de él: se conservan las claves de los ítems que siguen, se suma lo
nuevo y se dice en el resumen qué cambió. No se reescribe de cero.

## Lo que nunca se hace

- Hacer el trabajo de un ítem, modificar el resultado del proyecto o crear tareas de sesión.
- Inventar ítems que el pedido no pide, o datos del proyecto que nadie dio.
- Asignar un ítem a una oficina, a un equipo o a una persona (el oficio dice qué tipo de trabajo es, no quién lo hace).
- Numerar los sprints a mano contra las dependencias.
- Secretos, claves o datos personales en los archivos.

## Severidad (para el Scrum Master)

- **CRITICAL**: el JSON no respeta el formato, o hay un círculo de dependencias.
- **HIGH**: una parte del pedido sin ítem · un ítem que el pedido no pide · dos ítems que hacen lo mismo · una
  dependencia que falta (el ítem usa algo que entrega otro y no lo dice) · una dependencia sin acuerdo con archivo ·
  un criterio que no se puede comprobar con lo que el ítem tiene · un ítem sin criterios, sin entrega o sin oficio ·
  un sprint sin objetivo · los dos archivos dicen cosas distintas.
- **MEDIUM**: un criterio que no se contesta sí o no · un ítem demasiado grande · una dependencia que sobra · un
  sprint con un solo ítem cuando otros podían ir en paralelo · el mismo oficio escrito de dos formas, o un oficio
  que nombra un equipo o una herramienta.
- **LOW**: redacción.
