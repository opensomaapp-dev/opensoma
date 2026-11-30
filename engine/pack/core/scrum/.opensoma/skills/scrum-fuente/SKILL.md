---
name: scrum-fuente
description: Leer la fuente de un pedido completa y una sola vez — un documento, una página con sus subpáginas, un tablero, archivos o el texto de la orden — y dejar anotado de dónde sale cada ítem, sin inventar ni perder nada.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# Leer la fuente

La **fuente** es de dónde sale el pedido. Puede ser el texto de la orden, uno o varios archivos del proyecto, una
página o un documento en otro sistema (con sus subpáginas, fichas o tarjetas), o un tablero. El backlog vale lo que
vale la lectura de la fuente.

## Cómo se lee

1. **Empezá por lo que ya hay en el proyecto.** `spec_list` y `spec_read` (MCP `opensoma`) y la carpeta `specs/`. Si
   un compañero ya pasó la fuente a `specs/` en esta sesión, trabajá con eso: no la vuelvas a bajar.
2. **La página principal, entera.** El objetivo, las convenciones, las reglas que valen para todo, el orden y la
   lista de partes.
3. **Cada parte, en su lugar.** Si la fuente lista partes (hitos, etapas, fichas, tarjetas, capítulos) y cada una
   tiene su propia página o archivo, **abrí cada una**: el alcance, las reglas y los criterios de cada parte están
   ahí, no en la lista. Tenés permiso para abrir todo lo que la fuente enlaza; no hace falta pedirlo.
4. **De a pocas.** Pedí las partes de a una o en grupos chicos (tres o cuatro), no todas en un solo pedido: una
   respuesta muy grande llega **cortada** y perdés el final sin darte cuenta.
5. **Si una respuesta llega cortada o incompleta, volvé a pedir eso** en grupos más chicos o de a una, hasta
   tenerlo entero. Eso no es «no poder leer la fuente»: es tu trabajo, y lo resolvés vos sin preguntarle a nadie.
6. **Lo que ya leíste entero, no lo bajes de nuevo.** Anotá mientras leés (ver abajo) para no volver, y no bajes un
   árbol entero «por las dudas».
7. **Tablas y propiedades también.** En un tablero o una base de datos, las columnas (orden, depende de, prioridad,
   carpeta, estado) son parte del pedido.

## Qué se anota de cada parte

Mientras leés, por cada parte de la fuente:

- cómo se llama y dónde está (el enlace o la ruta: va al `detalle` del ítem como «Fuente»);
- qué tiene que quedar hecho, y qué dice que **no** hace;
- las reglas y los criterios que trae, con sus números y valores exactos;
- de qué dice que depende, y **qué usa** de otras partes aunque no lo diga;
- qué entrega y dónde.

Estas notas son las que hacen que el backlog se entienda solo. Un ítem que dice «el detalle está en la fuente» no
está listo: tiene que traer lo necesario para trabajarlo, y el enlace para quien quiera el original.

## Si la fuente no se puede leer

- **No tenés la integración o pide iniciar sesión**: preguntale a la persona (que la conecte en Integraciones) y
  esperá. No trabajes de memoria, con el título ni con un resumen que encontraste en otro lado.
- **Una respuesta cortada, muy larga o que tarda no es un motivo para frenar ni para preguntar**: se vuelve a
  pedir de a menos (punto 5). Nunca le pidas a la persona que te pase el contenido de la fuente, una copia ni un
  resumen: si la integración responde, la fuente se puede leer.
- **Falta una página o un enlace está roto**: seguí con el resto, y esa parte va como pregunta, diciendo cuál es.
- **Dos partes de la fuente se contradicen, o falta un detalle**: no frena el backlog y no se pregunta. Elegí lo
  más razonable (lo más específico, lo más nuevo o lo más seguro), escribilo como **Supuesto** en el ítem que
  afecta y en el resumen, con las dos versiones a la vista, y seguí. Quien aprueba lo ve y lo corrige si quiere.

## Fidelidad

- Se copia con las palabras de la fuente: nombres, rutas, números, límites.
- No se agregan partes que la fuente no pide ni se recortan las que pide.
- Lo que la fuente deja explícitamente afuera va al «No incluye» del ítem.
- Ningún secreto, clave ni dato personal pasa de la fuente al backlog.

## Checklist

- [ ] Leí la página principal y cada parte enlazada, entera (lo que llegó cortado lo volví a pedir de a menos)
- [ ] De cada parte anoté qué queda hecho, qué no hace, sus reglas y criterios, qué usa y qué entrega
- [ ] Cada ítem trae el enlace o la ruta de su parte de la fuente
- [ ] Lo que no pude leer está como pregunta, no inventado
