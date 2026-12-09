---
name: scrum-backlog
description: Armar el backlog completo de un proyecto — ítems que distintas oficinas pueden hacer por separado, en orden de valor, con lo que entrega cada uno, de dónde sale en la fuente y el objetivo de cada sprint.
license: MIT
compatibility: claude-code, codex, cursor, copilot, opencode, kiro
---

# Armar el backlog

Esta skill vale cuando el pedido es **armar el backlog** (si es la retro de un sprint, la que vale es `scrum-retro`).

Con la fuente leída (skill `scrum-fuente`) y el proyecto entendido (skill `scrum-vision`):

1. **Listá los resultados.** Todo lo que tiene que quedar hecho al final, uno por renglón, con las palabras de la
   fuente.
2. **Cortá en ítems.**
   - Si la fuente **ya trae sus partes** (hitos, etapas, componentes con su orden): un ítem por cada una, con su
     nombre. No se juntan ni se parten de nuevo.
   - Si no: cortá por donde menos se cruzan. Un ítem por cada parte que una oficina puede hacer de punta a punta
     (regla `scrum-core.md`). Si dos partes se tocan todo el tiempo, son un solo ítem. Si una parte no la termina una
     oficina en una sesión de trabajo, son dos.
3. **Ordená por valor.** Primero lo que más le sirve a quien usa el resultado, y lo que más riesgo saca de encima
   (lo que, si sale mal, cambia todo lo demás). Si la fuente trae un orden, es ese.
4. **Dependencias, acuerdos y sprints**: con la skill `scrum-dependencias`, entera. No copies las dependencias de la
   fuente sin revisarlas: por cada ítem, qué usa y quién lo deja.
5. **Escribí cada ítem para que se entienda solo.** En `detalle`: para quién y para qué, qué incluye y qué no, lo
   esencial de sus reglas y criterios (con los números y valores de la fuente) y la línea «Fuente:» con su enlace o
   ruta. El analista lo va a terminar de afinar, pero no le dejes un título y un enlace: tiene que poder trabajar
   aunque no vuelva a la fuente.
6. **El oficio de cada ítem** (regla `scrum-core.md`). Primero armá la lista corta de oficios del proyecto (los
   tipos de trabajo que aparecen, con palabras comunes: lo normal es entre dos y seis) y después ponele a cada ítem
   **uno** de esa lista, escrito igual. No nombres equipos ni herramientas: no sabés qué equipos tiene cada oficina.
7. **Un objetivo por sprint.** Una frase: qué se puede mostrar o usar cuando ese sprint cierra.
8. **Escribí la propuesta**, dos archivos con el mismo contenido:
   - `specs/scrum/backlog.json`, con el formato exacto de la regla `scrum-core.md`;
   - `specs/scrum/backlog.md`, para leer:
     - el **resumen**;
     - **Decisiones** (lo que respondió la persona, con la fecha) y **Supuestos**;
     - una **tabla por sprint**: objetivo, ítems, el oficio de cada uno, qué entrega y de qué depende;
     - un **diagrama Mermaid** de dependencias;
     - **el detalle de cada ítem**.
9. **Pasá tu comprobación** (regla `scrum-trabajo.md`) leyendo el archivo que quedó.

## Si ya había un backlog

Partí de `specs/scrum/backlog.json`: conservá las claves de los ítems que siguen, sumá lo nuevo, sacá lo que ya no
va, y decí en el resumen qué cambió y por qué.

## Checklist

- [ ] Cada resultado del pedido cae en un ítem, y solo en uno; ningún ítem pide algo que la fuente no pide
- [ ] Cada ítem se puede hacer sin esperar a otro en el medio, y se entiende sin abrir la fuente
- [ ] Los ítems están en orden de valor
- [ ] Hice la lista de qué usa cada ítem: no falta ni sobra ninguna dependencia, y cada una tiene su acuerdo con archivo
- [ ] En el sprint 1 hay al menos dos ítems que arrancan en paralelo (si no, dije por qué)
- [ ] Hay exactamente un objetivo por cada sprint que sale de las dependencias
- [ ] Cada ítem tiene su oficio: uno solo, de una lista corta, escrito igual en todos, sin nombrar equipos
- [ ] `backlog.json` es JSON válido con el formato de la regla, y `backlog.md` dice lo mismo
