# Despachador: a quién le toca cada pedido

Cuando pedís un cambio sobre lo que hizo el equipo (comentarios en el editor **Código**, en el **Revisor** o desde el
**celular**), opensoma no se lo manda siempre al mismo rol ni hace pasar todo por el recorrido completo. La **IA por
defecto** (la que elegís en el inicio de opensoma) lee tu pedido y el equipo, y decide **la ruta**: qué roles intervienen
y en qué orden.

| Pedido | Ruta que elige (ejemplos reales con un equipo backend) |
|--------|------------------------------------------------------|
| "Agregá javadoc a este método" | `documentador` |
| "Validá que el email no esté repetido; si está, devolvé 409" | `dev-backend → tester → reviewer` |
| "Explicá en el README cómo levantarlo con docker compose" | `documentador` |

## Funciona con cualquier equipo

No hay reglas por tipo de trabajo ni por lenguaje. La IA decide **solo con lo que el equipo dice de sí mismo**: la
descripción de cada rol, su etapa, si puede modificar o solo revisa, y el flujo. Por eso sirve igual para un equipo de
software, uno legal ("traducí el escrito" → `traductor`) o uno de marketing.

> **Consejo:** si un pedido va a un rol que no esperabas, mejorá la **descripción** de los roles en el equipo. Ejemplo:
> con el documentador descrito como "README, API y guía de uso", un javadoc fue al dev. Al cambiarla a "README, API,
> guía de uso y documentación del código (javadoc, comentarios)", pasó al documentador.

## Lo que ves antes de enviar (Código)

Al tocar **Enviar al equipo** aparece "A quién le toca": por cada archivo, quién **hace** el cambio (el primero) y
quién lo **revisa**, con el motivo. Podés quitar o sumar roles. **Enviar sin esperar** manda ya y el equipo decide al
empezar. Desde el Revisor y el celular no hay que esperar: el motor decide al empezar la tarea.

## Lo que está garantizado

- **Solo roles del equipo**, y el primero tiene que poder modificar el trabajo.
- **La verificación del proyecto se corre siempre** (si el equipo la tiene). Lo que se saltea son roles, nunca la verificación.
- **El cierre y la entrega se repiten solos** después de cualquier cambio (no hace falta pedirlos).
- **Control al final:** si la ruta la eligió la IA, con el trabajo hecho le pregunta de nuevo si alcanzó. Si quien
  hizo el cambio fue más allá de lo pedido (por ejemplo, documentaba y cambió lógica), se suman los roles que faltan
  antes de integrar.
- **Si tu elección es otra, manda la tuya** (sin control).
- **Si la IA no responde o propone algo que no sirve**, la tarea sigue el recorrido completo de siempre.
- Dentro de la ruta, quien revisa puede **devolverle** el trabajo a quien lo hizo, como en el recorrido normal.

## Dónde se ve

- **Sesión en vivo:** el evento "TASK-N: documentador" con su motivo, y en el tablero del equipo una franja **Ahora**
  con lo que opensoma hace sin un agente (decidir a quién le toca, preparar la copia de trabajo, integrar, verificar).
- **Tablero:** la tarea lleva la etiqueta `ruta:documentador` (o `despachar` mientras espera la decisión).
- **Observabilidad:** las consultas del despachador se cuentan como **Despacho de pedidos** (y dentro de cada sesión,
  como el rol `despachador`).

Detalle técnico: [arquitectura · motor de sesiones](../arquitectura/02-motor-de-sesiones.md#despachador-pedidos-de-la-persona).
