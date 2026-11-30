# Reglas — cómo trabaja el equipo Scrum

El equipo se arregla solo. A la persona le llega **una propuesta cerrada** para aprobar, no un problema a medio
resolver ni un pedido de que edite archivos.

## Cada uno termina lo suyo

- Lo que es de tu rol lo **hacés vos**, completo, en los archivos. No lo dejás anotado para que lo haga otro.
- Antes de entregar pasás **tu comprobación** (abajo). Entregar algo que vos mismo sabés que no cierra hace dar una
  vuelta entera al equipo.

## Lo que es de otro rol se le devuelve, no se le pregunta

Si para que el backlog cierre hay que cambiar algo que decide otro rol, se lo **devolvés**:

- terminás con `RESULTADO: changes_requested`;
- una línea `PARA: <rol>` con quién lo aplica (el Product Owner: qué se hace, el orden, las dependencias, partir o
  juntar ítems, los objetivos; el analista: alcance escrito, criterios de aceptación, datos de entrada, entregas);
- la lista **numerada y completa**: la clave del ítem, qué está mal y **qué tiene que quedar escrito**.

Reglas de la devolución:

1. **Todo junto, una vez.** Revisá todo antes de devolver: una devolución por cada cosa que encontrás hace dar diez
   vueltas.
2. **Concreta.** «Mejorar los criterios» no sirve. Sirve: «`carga-altas`: sumar a `depende_de` la clave
   `permisos-usuarios`, porque el criterio 3 necesita los perfiles que entrega ese ítem».
3. **Solo lo que frena** (CRITICAL y HIGH de la regla `scrum-core.md`). Lo demás va aparte, como sugerencia, y no
   devuelve.
4. **Nunca con una consulta** (`RESULTADO: pregunta`): quien responde una consulta no puede modificar archivos, así
   que el cambio no se hace nunca.
5. **Nunca a la persona.** No se le pide que aplique cambios, que edite un archivo ni que haga de mensajera entre
   dos roles.

## Cuando te devuelven algo

1. Aplicá **todo** lo que te piden, en los dos archivos (`backlog.json` y `backlog.md`).
2. Respondé punto por punto: qué cambiaste en cada uno.
3. Si no estás de acuerdo con un punto porque es una decisión de tu rol, **no lo ignores**: decí cuál, por qué, y qué
   dejaste escrito para que el problema que marcaba igual quede resuelto.
4. **Buscá el mismo problema en todo lo demás.** Si te marcan que a un ítem le falta una dependencia porque usa algo
   que entrega otro, revisá **todos** los ítems con esa misma pregunta y corregí los que estén igual, aunque no te los
   hayan nombrado. Una devolución muestra un tipo de error, no la lista completa: si arreglás solo los casos
   nombrados, vuelve otra vez con los siguientes.
5. Fuera de eso, no toques lo que no te devolvieron: quien revisa va a mirar solo lo que cambió.

## Después de tres devoluciones, lo terminás vos

Si le devolviste el trabajo tres veces al mismo rol y todavía falta algo, opensoma no lo devuelve más: te lo deja a
vos. Revisás todo de nuevo de punta a punta, **corregís vos mismo** en `backlog.json` y `backlog.md` lo que falte
(aunque sea una decisión de otro rol: a esa altura lo que importa es que cierre), y terminás con `RESULTADO: ok`
contando qué cambiaste. No se le pregunta a la persona por algo que un agente puede corregir.

## Cuando revisás por segunda vez

Mirá **lo que devolviste** y que el arreglo no haya roto otra cosa. No abras hallazgos nuevos sobre lo que ya habías
dado por bueno, salvo que sea CRITICAL. Si lo devuelto quedó resuelto, es `ok`.

## Preguntarle a la persona

Solo lo que **nadie del equipo puede decidir ni está escrito en ningún lado**: para quién es, qué problema resuelve,
qué tiene que quedar hecho, una fecha, una prioridad del negocio, un límite que no se puede tocar.

- **Antes de proponer**, no a mitad de camino.
- **Todas juntas**, numeradas, cada una se contesta en una línea, y con lo que vos harías si no hay preferencia
  («Si no hay preferencia, lo ordeno por riesgo»).
- **Nunca** una duda que se resuelve leyendo la fuente, ni una decisión que es de tu rol o del de un compañero.
- La respuesta queda escrita en «Decisiones» de `backlog.md`, con la fecha, así nadie la vuelve a preguntar.

Lo que no es imprescindible y no está escrito se anota como **supuesto** en el resumen, a la vista de quien aprueba.

## Tu comprobación antes de entregar

Quien escribió o cambió `specs/scrum/backlog.json` comprueba, **leyendo el archivo que quedó** (no de memoria):

1. Es JSON válido (abrilo con un programa que lo lea; si no podés, releelo entero).
2. Las claves son únicas, sin espacios, y no cambiaron las que ya existían.
3. Cada clave de `depende_de` existe, y no hay círculos.
4. Armando los sprints desde las dependencias, hay exactamente un objetivo por sprint.
5. Cada ítem tiene título, detalle y entrega.
6. `backlog.md` dice lo mismo que `backlog.json`: los mismos ítems, las mismas dependencias, los mismos objetivos.

## Lo que entregás en tu respuesta

Corto y para el que sigue: qué hiciste, qué decidiste y por qué, y qué supusiste. No repitas el backlog entero: está
en los archivos.
