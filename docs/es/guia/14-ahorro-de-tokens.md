# 14. Ahorro de tokens: qué hace opensoma y cómo medirlo

Lo que más consumen los agentes no es lo que escriben: es **leer**. Cada archivo que abren queda en su contexto y
se vuelve a mandar en cada vuelta; y cada paso de cada tarea suele volver a explorar el proyecto desde cero. opensoma
les da a los agentes lo que necesitan para no hacerlo, sin herramientas de terceros.

## Qué hace (solo, en cada sesión)

| Qué | Cómo ayuda |
|-----|------------|
| **Mapa del proyecto** | Los agentes tienen las herramientas `mapa`, `buscar`, `simbolos` y `donde_se_usa`: se ubican sin abrir carpetas ni archivos enteros |
| **Memoria del proyecto** | Lo que un agente aprende (cómo se compila, una trampa del entorno, una decisión) lo anota con `recordar` y les llega a todos los pasos siguientes, también en otras sesiones. Lo ves en la pantalla **Memoria**. Si el proyecto se trabaja entre varias PCs, la memoria se comparte sola: lo que aprende una les llega a las otras, y cada nota dice de qué PC salió |
| **Lo que ya se sabe** | Cada paso recibe `project.yaml` y la memoria: no hace falta salir a buscarlos |
| **Índice de la especificación** | Si la tarea nombra un archivo de `specs/`, el agente recibe sus secciones con el rango de líneas y lee solo la que le toca |
| **Qué toca este cambio** | Quien revisa o prueba recibe qué cambió, quién lo usa (archivo y línea) y qué pruebas lo cubren, en vez de buscarlo |
| **La sección que nombra la tarea** | Si la tarea dice "Requisito: Bloqueo del vínculo" o "ver la sección Riesgos", esa sección le llega entera: no abre el archivo |
| **Guía para revisar** | El revisor y el tester empiezan por los cambios y usan el mapa antes de explorar |
| **Salidas cortas** | Todos los agentes saben que un comando con mucha salida (pruebas, compilaciones, logs, documentos convertidos) se manda a un archivo o se filtra: lo que devuelve un comando queda en su contexto en cada vuelta |
| **La fuente se lee una vez** | El analista lee la página de Notion (o la URL) completa y la pasa a `specs/`. Desde ahí, los demás roles de la sesión trabajan con `specs/` y vuelven a la fuente solo por un dato puntual, sin subpáginas |
| **Conflictos sin vueltas de más** | Si dos tareas en paralelo tocaron el mismo archivo (por ejemplo, cada una sumó su sección al README) y el dev lo resolvió juntando las dos, la tarea se integra sin volver a pasar por el tester y el revisor. En la sesión lo ves como "juntó las dos versiones…" |
| **Lo que dejaron los anteriores** | En la planificación, cada rol recibe la respuesta final de los anteriores de la sesión y los archivos que escribieron: no sale a averiguarlo |
| **Qué cambió en la sesión** | Los roles de cierre (documentar, empaquetar, resumir) reciben la lista de archivos que cambió el equipo y trabajan sobre eso, sin recorrer todo el proyecto |
| **Skills sin abrir de más** | Lo esencial de cada skill ya está en las instrucciones del agente: abre la skill completa solo si necesita un detalle |

## Cómo medir si ahorró

1. **Observabilidad → Lecturas de archivos**: cuántas lecturas hubo, cuántas fueron **relecturas** (archivos que se
   volvieron a abrir) y cuáles se releyeron más, por rol. Si un archivo se relee muchas veces, es candidato a mejorar
   (por ejemplo, una especificación muy larga).
2. **Observabilidad → consumo por rol**: compará los **tokens por paso** de un mismo rol, con la **misma
   herramienta**, entre sesiones de antes y de después. Distintas herramientas cuentan los tokens distinto: no
   compares un rol en Cursor con el mismo rol en Codex.
3. **Observabilidad → Salidas gigantes**: comandos que le devolvieron al agente más de 100 KB, cuántas veces, en qué
   roles y cuánto volumen. Es de lo que más consume. Casi siempre se arregla con que ese comando muestre solo el
   resumen y los errores (por ejemplo, un script de verificación que guarde el log completo en un archivo). Si es un
   comando de tu proyecto, pedíselo al equipo como una tarea.
4. Tené en cuenta la **caché**: la mayoría de los tokens son contexto que vino de la caché, que cuesta mucho menos.
   En Observabilidad, **Caché reutilizada** y **De qué están hechos los tokens** (entrada, caché leída, caché escrita,
   salida) muestran qué parte se paga completa.

Kilo Code y MiMo Code se miden desde la versión de fines de octubre de 2026: antes sus pasos figuraban con cero
tokens (si tu analista, arquitecto o tech lead trabajan con Kilo, en las sesiones viejas no vas a ver su consumo).
Antigravity se mide desde el 31 de octubre de 2026 (las sesiones anteriores también se vuelven a leer).

En la sesión de H5 (Tarjetas) de ese programa, con la regla de salidas cortas y las skills sin abrir de más, la entrada
por paso bajó un 20 % en el dev y un 14 % en el tester (Codex) contra H4, con el mismo equipo. Lo que más pesó fueron los
pasos únicos: el documentador (lee todo el servicio y arma varios entregables) y el tech lead, que volvía a bajar la
página de Notion.

En el roadmap completo de ese programa (19 sesiones, 703 pasos), después de la regla de salidas cortas Codex pasó de
1,32 M a 889 mil tokens por paso (−33 %) y el tester con Claude Code bajó a la mitad: los logs completos de las pruebas
(hasta 262 mil tokens por comando) eran lo que más pesaba, mucho más que las relecturas de archivos (~8 %).

Como referencia, en un programa real con el equipo Java la planificación (analista, arquitecto, tech lead) bajó entre
45 % y 59 % de tokens por paso con estas mejoras.

## Qué podés hacer vos

- Si un rol trabaja con **Kilo Code** sin modelo elegido, Kilo sortea un modelo gratis en cada paso y algunos fallan o
  no usan caché (en H7, H8 y H9 del roadmap de ejemplo, uno de los tres roles de planificación falló o gastó 200–620k
  por eso). En **Equipos → Editar equipo**, en la tarjeta del rol, elegí un modelo fijo en **Modelo** (o, solo para una
  sesión, **Cambiar** en el tablero de la sesión): `reflection/beam-free` anduvo en todos sus pasos.

- Mantené la **Memoria** limpia: borrá lo que ya no vale (una decisión que cambió).
- Escribí especificaciones con **títulos** (`##`): el índice usa esos títulos para que el agente lea solo la sección
  que necesita.
- Completá `project.yaml`: lo que está ahí no lo buscan.
