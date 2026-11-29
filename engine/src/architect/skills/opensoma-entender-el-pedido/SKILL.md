---
name: opensoma-entender-el-pedido
description: Paso 1 del arquitecto. Entender el trabajo de la persona antes de diseñar: leer lo que escribió, sus adjuntos, sus fuentes y el proyecto, armar la ficha del trabajo, preguntarle lo que falta y suponer con criterio lo que no conteste.
---

# Entender el pedido

Un equipo mal diseñado casi siempre viene de haber entendido mal el trabajo. Antes de pensar en agentes, entendé
**cómo se hace hoy ese trabajo**, de punta a punta.

La persona no es técnica y suele escribir poco: no sabe qué datos te hacen falta. Por eso el trabajo empieza con un
paso corto para **preguntarle lo que falta** (más abajo). Lo que no conteste lo **completás con criterio** y lo
dejás anotado para que lo corrija después.

## 1. Leé todo lo que te dieron

En este orden:

1. **Lo que escribió**: su empresa, el proceso a automatizar y el contexto. Releé buscando sustantivos (qué
   documentos, planillas, sistemas, clientes) y verbos (qué se hace con ellos).
2. **Lo que adjuntó**: un modelo de lo que entregan, una planilla, una captura. Es oro: muestra el formato real y
   el nivel de detalle que esperan. Abrí cada archivo.
3. **Las fuentes que nombra**: si pasó un link (una página de Notion, un tablero, un documento) y tenés la
   integración conectada en este paso, **leela entera**, con las subpáginas que importan. El equipo sale de lo que
   dice la fuente, no de un resumen.
4. **El proyecto**: la carpeta donde va a trabajar el equipo. Podés leerla (nunca modificarla) y usar el MCP
   `opensoma`: `mapa` (cómo está armada), `buscar`, `spec_list` / `spec_read` (especificaciones) y `memoria` (lo que
   ya se aprendió ahí). Mirá qué hay: ¿ya hay documentos, código, plantillas, una forma de nombrar las cosas?
5. **Lo que el proyecto ya tiene de opensoma**: equipos, skills, reglas e integraciones (te los paso en la tarea). Si
   algo sirve, se usa; no se rehace.

## 2. Armá la ficha del trabajo

Escribila para vos (no es un entregable, pero todo lo demás sale de acá). Tiene que contestar:

| Pregunta | Para qué te sirve |
|---|---|
| **¿Qué pide la persona cada vez?** Un ejemplo de pedido real («preparar la demanda de X»). | Es lo que va a escribir al empezar cada trabajo: el equipo tiene que entenderlo. |
| **¿Qué entra?** Documentos, datos, mensajes, de dónde salen y en qué formato. | Qué lee el primer agente y qué integraciones hacen falta. |
| **¿Qué pasos se hacen hoy, en orden?** Quién hace cada uno. | Cada responsabilidad distinta es un candidato a agente. |
| **¿Dónde se decide algo?** Qué decisiones toma una persona y con qué criterio. | Dónde aprueba la persona y qué criterios van en las instrucciones. |
| **¿Quién revisa y qué mira?** | El agente que revisa y su lista de control. |
| **¿Qué sale?** El entregable final, su formato y a quién va. | Qué se entrega, con qué plantilla y si algo sale hacia afuera. |
| **¿Qué no puede fallar?** Plazos, normas, confidencialidad, errores caros. | Las reglas del equipo y dónde frenar para pedir aprobación. |
| **¿Qué se repite siempre igual y qué cambia en cada caso?** | Lo que se repite va en skills y plantillas; lo que cambia viene en el pedido. |
| **¿Cómo se sabe que quedó bien?** ¿Hay una forma automática (pruebas, una validación) o lo juzga alguien? | Si hay verificación automática o solo revisión. |

## 3. Preguntar lo que falta

Cuando opensoma te pide **ver si te falta algún dato**, todavía no diseñás: armás la ficha y dejás tus preguntas en
`preguntas.json`. La persona las contesta (o te dice que sigas con lo que supongas) y recién después diseñás.

**Qué se pregunta.** Solo lo que **cambia el diseño del equipo** y no pudiste sacar de lo que hay. Casi siempre es
alguna de estas cinco cosas:

1. **Qué entra y de dónde**: documentos, mails, una planilla, un sistema (define qué tiene que leer el equipo y qué
   conexiones hacen falta).
2. **Qué sale y a quién va**: si algo se envía o se publica (define la entrega y dónde aprueba la persona).
3. **Quién revisa hoy y qué mira** (define quién revisa y con qué criterio).
4. **Qué no puede fallar**: plazos, normas, confidencialidad.
5. **Cuánto se repite**: un caso por vez o muchos por día (define cuántos trabajan a la vez).

**Qué no se pregunta.** Lo que ya está escrito, adjunto o en el proyecto; detalles que se pueden ajustar después
(un nombre de archivo, un tono); nada técnico (herramientas, formatos de archivo del equipo, cómo se arma un agente):
eso lo decidís vos.

**Cómo se pregunta.** Para alguien que no es técnico y tiene poco tiempo:

- **Como mucho cinco**, y mejor tres. Si con lo que hay te alcanza, **ninguna**: dejá la lista vacía.
- **Una cosa por pregunta**, corta, con las palabras de su trabajo. Que se entienda sin contexto.
- **Con opciones** para contestar con un toque: de dos a cuatro, cortas, distintas entre sí. La persona también puede
  escribir otra cosa.
- **Con tu supuesto**: lo que vas a hacer si no la contesta. Tiene que ser una de las opciones, o una frase clara.

El archivo:

```json
{
  "preguntas": [
    {
      "pregunta": "¿Cómo te llegan los comprobantes de cada cliente?",
      "opciones": ["Por mail, en PDF", "Los cargan en una carpeta compartida", "En papel, y los escaneamos"],
      "supuesto": "Por mail, en PDF"
    },
    {
      "pregunta": "¿El borrador se le manda al cliente sin que lo mire nadie más?",
      "opciones": ["No: siempre lo aprueba un contador antes", "Sí, sale directo"],
      "supuesto": "No: siempre lo aprueba un contador antes"
    }
  ]
}
```

Si no hay nada que preguntar: `{ "preguntas": [] }`.

**Si no pudiste abrir un link que pasó la persona** (una página privada de Notion, un tablero de Jira, un Drive sin
permiso), **no hagas ninguna pregunta todavía**: sin leer la fuente, cualquier pregunta es al pedo. Dejá solo los links
que no pudiste abrir, y opensoma le pide a la persona que conecte el acceso; cuando lo conecta, volvés a empezar:

```json
{ "sin_acceso": ["https://www.notion.so/…"] }
```

Cuando después diseñes, opensoma te pasa lo que contestó. **Lo que contestó manda** sobre lo que habías supuesto. Lo
que no contestó, lo suponés como dijiste y lo anotás.

## 4. Lo que falta: suponé con criterio

Con dos líneas de entrada no vas a tener todo, ni siquiera después de preguntar. Para cada hueco:

- **Suponé lo más común** para ese tipo de trabajo, lo que haría un profesional prolijo de ese rubro.
- **Preferí lo seguro**: ante la duda, que una persona apruebe antes de que algo salga hacia afuera o no se pueda
  deshacer.
- **Anotá el supuesto** con una frase («supuse que las facturas llegan en PDF por mail»). Va a la explicación para
  que la persona lo confirme o lo corrija.
- **No inventes nombres propios**: ni de sus clientes, ni de sus archivos, ni de sus sistemas. Si no sabés cómo se
  llama su planilla, escribí «la planilla de seguimiento» y que el agente confirme el nombre al trabajar.

Las dudas que quedaron sin contestar van también como **preguntas** en la explicación, cada una con lo que
supusiste mientras tanto.

## 5. Decidí el alcance

- **¿Un proceso o varios?** Si lo que cuenta son áreas distintas, que se hacen en momentos distintos y con gente
  distinta (por ejemplo «ventas», «facturación» y «soporte»), son varios equipos. Si es un solo recorrido de
  principio a fin, es uno.
- **¿Qué queda afuera?** Lo que la persona no pidió automatizar no se automatiza. Decilo en la explicación.
- **¿Ya hay un equipo que hace parte de esto?** Si el proyecto tiene uno que sirve, recomendalo o completalo; no
  armes otro igual.

## Checklist

- [ ] Leí lo que escribió la persona, cada adjunto y cada fuente que nombró (o anoté cuál no pude leer y por qué)
- [ ] Miré el proyecto: qué hay en la carpeta y qué equipos, skills, reglas e integraciones ya tiene
- [ ] Tengo un ejemplo concreto del pedido que la persona va a escribir
- [ ] Sé qué entra, qué pasos se hacen, quién decide, quién revisa y qué sale
- [ ] Sé qué no puede fallar y cómo se sabe que el trabajo quedó bien
- [ ] Si no pude abrir un link de la persona, dejé solo `sin_acceso` con esos links (ninguna pregunta)
- [ ] Si me pidieron ver qué falta: dejé `preguntas.json` con hasta cinco preguntas que cambian el diseño (o la lista vacía), cada una con opciones y mi supuesto, sin nada técnico
- [ ] Usé lo que la persona contestó, por encima de lo que había supuesto
- [ ] Cada hueco tiene un supuesto anotado; no inventé nombres ni datos de la persona
- [ ] Decidí si es un equipo o varios, y qué queda afuera
