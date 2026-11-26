---
name: opensoma-propuesta-para-la-persona
description: Paso 6 del arquitecto. Escribir PROPUESTA.md, la explicación del equipo para una persona que no es técnica, con lo que se supuso, lo que tiene que preparar y un primer pedido para probarlo.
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

## Si te pidieron cambios

Actualizá `PROPUESTA.md` para que describa el equipo **como quedó**. Agregá arriba una línea «Qué cambió» con lo que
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
