---
name: opensoma-propuesta-para-la-persona
description: Paso 6 del arquitecto. Escribir PROPUESTA.md (la explicación del equipo para una persona que no es técnica, con lo que se supuso, lo que tiene que preparar y un primer pedido para probarlo) y MANUAL.md (el manual de uso del equipo para su pedido, con cada agente, skill, regla y plantilla en detalle).
---

# La explicación para la persona

`PROPUESTA.md` es lo único que la persona va a leer con atención antes de instalar el equipo. Con eso decide si le
sirve, y con eso te pide cambios. Si no la entiende, no puede corregirte.

## Para quién escribís

Para alguien que conoce muy bien **su trabajo** y nada de agentes. Entonces:

- **En su idioma y con sus palabras.** Si escribió en castellano, en castellano. Usá los términos de su rubro.
- **Sin jerga.** No digas «prompt», «skill», «YAML», «flujo», «etapa plan», «gate», «MCP». Decí «instrucciones»,
  «lo que sabe hacer», «el archivo del equipo», «el recorrido», «al empezar», «donde aprobás vos», «la conexión con
  Notion».
- **Corto.** Que se lea en dos o tres minutos. Frases enteras, listas cuando ayudan.
- **Concreto.** Hablá de su trabajo, no de equipos en general.

## Las partes, en este orden

```markdown
# <Nombre del equipo, en palabras>

## En pocas palabras
Dos o tres frases: qué hace este equipo y qué le ahorra a la persona.

## Quiénes son
Una línea por agente: su nombre, qué hace y con qué herramienta trabaja (y por qué esa, en una frase).

## Cómo trabaja
El recorrido de un pedido de principio a fin, en pasos numerados, contado como una historia:
«Vos escribís el pedido. El analista lee el caso y te deja un resumen. Vos lo aprobás…».
Marcá claro **dónde aprobás vos**.

## Lo que supuse
Lo que no estaba en lo que me contaste y completé con criterio. Una línea por supuesto.
Si alguno está mal, decímelo y lo cambio.

## Para afinarlo
Hasta cinco preguntas cuya respuesta mejoraría el equipo. Cada una con lo que hice mientras tanto.

## Antes de usarlo
Lo que la persona tiene que preparar: iniciar sesión en una herramienta, conectar un servicio,
dejar un archivo en una carpeta. Si no hay nada, decí «No hace falta preparar nada».

## Para probarlo
Un primer pedido de ejemplo, listo para copiar, chico y realista.
```

Si corresponde, sumá:

- **Qué leí para armarlo**: las páginas o archivos que miraste (así sabe de dónde salió).
- **Lo que verifiqué**: cada tecnología, norma o trámite que nombran las instrucciones, con lo que confirmaste y el
  link; y aparte lo que quedó **a confirmar**.
- **Si son varios equipos**: para qué es cada uno y en qué orden usarlos.
- **Lo que quedó afuera**: lo que no automatizaste y por qué.

## Cómo se escribe cada parte

- **En pocas palabras**: empezá por el resultado («Este equipo prepara los escritos del estudio, de la lectura del
  caso a la versión lista para presentar»), no por cómo funciona.
- **Quiénes son**: «**Redactor** — escribe cada sección del escrito. Trabaja con Codex, que es la más capaz que tenés
  para redactar largo.» No listes sus skills ni sus reglas.
- **Cómo trabaja**: contalo desde el lugar de la persona («vos escribís», «vos aprobás»). Que se note cuánto
  interviene: si aprueba dos veces, que lo vea.
- **Lo que supuse**: honesto y sin esconder. Es la parte que más ayuda a corregir.
- **Para afinarlo**: preguntas que se contestan en una línea («¿El informe va en Word o en PDF? Lo armé en PDF.»).
- **Antes de usarlo**: pasos que la persona puede hacer **en la app**. Nunca le pidas que corra un comando ni que
  edite un archivo. Si una herramienta no tiene la sesión iniciada, decí cuál.
- **Para probarlo**: un pedido chico, con datos de ejemplo claramente inventados («Cliente de prueba»), que recorra
  el equipo entero sin costar mucho.

## El manual de uso (`MANUAL.md`)

`PROPUESTA.md` sirve para decidir si el equipo sirve. `MANUAL.md` sirve **después**, para usarlo: queda guardado con el
equipo y la persona lo vuelve a abrir cada vez que no se acuerda cómo pedirle algo o qué hace cada uno. Es más largo y
más detallado que la propuesta, y está escrito **para su pedido**, no para un equipo cualquiera: si pidió desarrollar
el backend de un canal de WhatsApp, los ejemplos son de ese backend; si pidió preparar demandas, de demandas.

Acá **sí** se nombra cada cosa por su nombre (el del agente, la skill, la regla o la plantilla), porque la persona los
va a ver en la pantalla **Equipos**. Pero cada nombre va con su explicación en palabras simples.

```markdown
# Manual de uso: <nombre del equipo>

## Para qué está este equipo
Lo que pidió la persona, en una o dos frases, y qué parte de eso hace el equipo (y qué no).

## Antes de la primera vez
Lo que hay que tener listo, en pasos que se hacen en la app: conexiones (Configuración → Integraciones), sesiones de
las herramientas, archivos que tienen que estar en el proyecto. Si no hay nada, decilo.

## Cómo usarlo para tu pedido, paso a paso
1. Cómo arrancar: **Nueva sesión**, elegir este equipo y escribir el pedido.
2. Qué escribir en el pedido: cómo partir el trabajo de la persona en pedidos (uno por ítem, por caso, por módulo…)
   y en qué orden conviene hacerlos para su caso.
3. Qué pasa mientras trabaja: quién empieza, qué deja cada uno, **dónde aprobás vos** y qué conviene mirar ahí.
4. Cuando un agente te pregunta algo: qué tipo de preguntas te va a hacer y cómo contestarlas.
5. Cuando termina: qué queda y dónde, cómo revisarlo y cómo pedir que corrija algo.

## Tu trabajo, parte por parte
El plan para hacer **todo** lo que pasó la persona con este equipo. Vos leíste su material (la página de Notion, el
tablero de Jira, los adjuntos): recorrelo y armá una tabla con **cada** hito, historia, épica o ítem, en el orden en
que conviene hacerlos:

| # | Hito / historia (como se llama en su material) | Equipo | Qué escribir en el pedido | Antes tiene que estar |
|---|---|---|---|---|
| 1 | <nombre exacto y su id o link, si tiene> | <nombre del equipo> | «<el pedido listo para copiar>» | — |
| 2 | … | … | … | 1 |

- Si la propuesta tiene **varios equipos**, esta tabla es la que dice cuál usar para cada cosa (y por qué, en pocas
  palabras, cuando no es obvio).
- Usá los nombres y los ids **tal como están** en su material, así la persona los encuentra.
- Lo que el equipo **no** cubre (lo hace una persona, otro sector, falta un dato) también va, con «lo hacés vos» o
  «falta: …».
- Si no pasó material o no lo pudiste leer, armá la tabla con las partes de su pedido que entendiste y decilo arriba.

## Pedidos de ejemplo
De tres a cinco pedidos reales **de su trabajo**, listos para copiar, del más chico al más grande. Cada uno con lo que
va a pasar y lo que vas a recibir.

## Los agentes
Uno por uno, con su nombre tal como está en el equipo:
- **<nombre>** — qué hace, cuándo entra en juego, qué recibe y qué entrega, con qué herramienta trabaja y qué skills,
  reglas y plantillas usa. Si aprobás después de él, decilo.

## Lo que saben (skills)
Una por una, con su nombre: qué enseña, quién la usa y un ejemplo de cuándo la aplica.

## Las reglas
Una por una, con su nombre: qué obliga o prohíbe y por qué importa en su trabajo.

## Las plantillas
Una por una, con su nombre: qué documento arma y quién la completa. Si no hay, decí que no hay.

## Si algo no sale bien
Los problemas más probables con este pedido y qué hacer: un agente que pregunta mucho, un resultado que no te
convence, una conexión que falla. Siempre con acciones que se hacen en la app.

## Cómo hacerlo crecer
Qué le podés pedir que cambie más adelante (sumar un agente, una regla de tu empresa, una plantilla nueva) desde
**Equipos** o pidiéndole cambios al arquitecto.
```

Cómo se escribe:

- **Todo lo que trae el equipo aparece**: cada agente, cada skill (las nuevas y las que ya existían), cada regla y cada
  plantilla que usan los agentes. opensoma lo revisa y te devuelve el manual si falta alguno.
- **Pasos que se hacen en la app.** Nunca un comando, nunca editar un archivo a mano.
- **El plan cubre todo su material.** Cada hito, historia o ítem que leíste aparece en «Tu trabajo, parte por parte»
  con su equipo: la persona no tiene que adivinar cuál usar. Si el manual va en inglés, la sección se llama «Your
  work, part by part». opensoma revisa que esté.
- **Concreto para su caso.** Nada de «escribí tu pedido»: «Escribí: *Implementá el ítem 3 del roadmap (alta de
  clientes por WhatsApp)*».
- En el idioma de la persona, con frases enteras. Puede ser largo: es un manual, se consulta por partes.

## Si te pidieron cambios

Actualizá `PROPUESTA.md` y `MANUAL.md` para que describan el equipo **como quedó**. Agregá arriba una línea «Qué cambió» con lo que
modificaste, en una o dos frases.

## Checklist

- [ ] Está en el idioma de la persona y sin palabras técnicas (ni «prompt», «skill», «YAML», «gate», «MCP»)
- [ ] Empieza con qué hace el equipo y qué le ahorra, en dos o tres frases
- [ ] Nombra a cada agente con lo que hace y su herramienta
- [ ] Cuenta el recorrido de un pedido y marca dónde aprueba la persona
- [ ] Lista lo que supuse y hasta cinco preguntas para afinar
- [ ] Dice qué hay que preparar antes de usarlo, con pasos que se hacen en la app
- [ ] Trae un primer pedido de ejemplo, chico, listo para copiar
- [ ] Lo que nombré de tecnologías, normas o trámites figura como verificado (con su fuente) o a confirmar
- [ ] Dejé `MANUAL.md`: cómo usar el equipo paso a paso para **su** pedido, con pedidos de ejemplo de su trabajo
- [ ] El manual tiene «Tu trabajo, parte por parte»: cada hito, historia o ítem de su material, en orden, con su equipo y el pedido listo para copiar
- [ ] El manual describe por su nombre a cada agente, skill, regla y plantilla que usa el equipo, en palabras simples
