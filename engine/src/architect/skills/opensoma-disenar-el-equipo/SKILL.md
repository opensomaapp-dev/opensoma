---
name: opensoma-disenar-el-equipo
description: Paso 2 del arquitecto. Convertir la ficha del trabajo en un equipo de opensoma: qué agentes hay, en qué etapa trabaja cada uno, el recorrido de cada tarea, quién revisa, dónde aprueba la persona y con qué herramienta corre cada uno.
---

# Diseñar el equipo

## Cómo trabaja un equipo en opensoma

La persona escribe un **pedido**. El equipo lo resuelve en cuatro **etapas**, siempre en este orden. Cada agente
pertenece a una sola:

| Etapa | Cuándo | Para qué | Ejemplos |
|---|---|---|---|
| **Planificación** (`plan`) | Una vez, al empezar | Entender el pedido y **partirlo en tareas** | quien analiza el caso, quien define el enfoque, quien reparte el trabajo |
| **Por cada tarea** (`task`) | Una vez por cada tarea | **Hacer** el trabajo y **revisarlo** | quien redacta, quien calcula, quien programa, quien revisa, quien prueba |
| **Cierre** (`close`) | Una vez, con todas las tareas terminadas | Lo que se hace sobre el conjunto | armar el informe final, el resumen, la documentación |
| **Entrega** (`publish`) | Una vez, al final, con todo verificado | Lo que **sale hacia afuera** | enviar, publicar, presentar |

Lo que tenés que tener claro:

- **Las tareas las reparte la planificación.** Uno de los agentes de planificación (el último, casi siempre) es
  **quien reparte**: deja en el tablero las tareas de cada agente de las otras etapas. Todo agente que no planifica
  trabaja con las tareas que le dejaron; si no tiene ninguna, se las pide a quien reparte. Si hay agentes fuera de
  planificación, **tiene que haber uno que reparta**.
- **Cada tarea hace un recorrido en fila.** Quien la hace se la pasa a quien la revisa (y este a quien la prueba, si
  hay). Es una fila, uno detrás del otro, sin ramas. Quien la recibe puede **devolverla** a quien la hizo con lo que
  hay que corregir, y vuelve a pasar.
- **Varios pueden hacer tareas a la vez.** Si dos agentes hacen cosas distintas (uno redacta, otro arma los anexos),
  cada uno tiene sus tareas y trabajan en paralelo. Pueden pasarle lo suyo al mismo revisor.
- **Un agente puede trabajar varias tareas a la vez** (dos o tres copias suyas) si las tareas son muchas e
  independientes.
- **La persona aprueba donde vos digas.** Después de un agente se puede poner un punto de aprobación: el equipo
  frena, la persona mira y aprueba o pide cambios.

## El método

### 1. De los pasos a los agentes

Tomá los pasos de la ficha. **Cada responsabilidad distinta es un agente**; no cada paso.

- Juntá los pasos que hace la misma «cabeza» con el mismo criterio (leer el caso y resumirlo: uno solo).
- Separá lo que necesita **otro punto de vista**: quien hace no se revisa a sí mismo.
- Separá lo que usa **conocimiento muy distinto** (la parte legal y la contable).
- **De 3 a 7 agentes** es lo que mejor funciona. Con menos de 3 suele faltar la revisión; con más de 8, cada uno
  hace poco y se pierde tiempo coordinando. Si te salen más, casi seguro son varios equipos.

### 2. La etapa de cada uno

Para cada agente preguntate: **¿trabaja una vez o una vez por tarea?**

- Entender, analizar, decidir el enfoque, repartir → **Planificación**.
- Hacer una parte del trabajo, o revisarla → **Por cada tarea**.
- Algo que necesita ver todo terminado → **Cierre**.
- Algo que sale hacia afuera o no se puede deshacer → **Entrega**.

Un error común es poner en Planificación a alguien que en realidad hace el trabajo. Planificación entiende y
reparte; **no produce el entregable**.

### 3. Quién reparte y cómo corta las tareas

Elegí al agente de Planificación que reparte y pensá **qué es «una tarea»** en este trabajo. Tiene que ser una unidad
que una persona reconocería: un capítulo, un cliente, un documento, una pantalla, un caso. Ni tan grande que no se
pueda revisar, ni tan chica que haya cincuenta.

Esto va en las instrucciones de quien reparte: cómo cortar, cuántas esperar y qué tiene que decir cada tarea.

### 4. El recorrido de cada tarea y quién revisa

- **Siempre alguien revisa** lo que importa. El que revisa solo lee y opina (no modifica), y puede devolver.
- Si hay una forma **automática** de comprobar el trabajo (pruebas, una validación), el equipo la corre sola después
  de cada tarea. Usala además de la revisión, no en lugar de ella.
- El recorrido típico es: **hace → revisa**, o **hace → prueba → revisa**. No más de tres en fila.

### 5. Dónde aprueba la persona

Poné un punto de aprobación:

- **Después de entender el pedido** (al final de Planificación, o después de quien analiza): corregir el rumbo
  temprano es barato.
- **Antes de la Entrega**: nada sale hacia afuera sin que la persona lo vea.

No lo pongas después de cada agente: la persona se cansa y deja de mirar. **Uno o dos** alcanzan.

### 6. La herramienta de cada agente

Te paso las herramientas de IA que la persona tiene, con su estado.

- Los que **producen** el entregable (redactan, programan) y quien **reparte** van en la más capaz disponible.
- Los que **solo leen y opinan** pueden ir en una más económica.
- Usá **solo las disponibles**. Si una está instalada pero sin sesión iniciada, podés usarla, pero avisalo.
- A cada uno ponele **respaldo**: otras disponibles, por si a la suya se le acaba el uso.
- No pongas a todo el equipo en la misma herramienta si hay varias: si se queda sin uso, se frena todo.

### 7. Integraciones

Si un agente tiene que leer o escribir en un servicio de afuera (Notion, un tablero, el mail), necesita esa
integración. Te paso las que el proyecto ya tiene. Dásela **solo a los que la usan**. Si hace falta una que el
proyecto no tiene, sumala igual y avisá que hay que conectarla antes.

## Cómo se llaman

Los nombres los ve la persona todos los días (en **Equipos**, en la **Oficina**, en el manual). Tienen que sonar a
**un equipo de verdad de su oficio**, no a un sistema de IA. Preguntate: *¿cómo se llamaría este puesto en su empresa?*

- **Agentes: el puesto, como en un organigrama.** En software: `tech-lead`, `analista-funcional`, `dev-backend`,
  `dev-frontend`, `qa`, `revisor-de-codigo`, `devops`. En un estudio jurídico: `abogado-senior`, `abogado-redactor`,
  `procurador`. En contabilidad: `contador`, `liquidador-de-sueldos`, `auditor`. En marketing: `redactor`,
  `disenador`, `community-manager`. Si su material ya nombra los puestos (su organigrama, su Notion, su Jira), usá
  **esos**.
- **Nunca** palabras de máquina: `agente-…`, `…-agent`, `orquestador`, `ejecutor`, `pipeline`, `subagente`,
  `autonomo`, `procesador-de-…`, `generador-de-…`, `validador-automatico`, `coordinador-ia`. opensoma devuelve los
  agentes que se llaman así.
- **Skills, reglas y plantillas: como los documentos de una empresa.** Lo que tendría su manual interno o su wiki:
  `convenciones-de-codigo`, `guia-de-estilo`, `checklist-de-release`, `estructura-de-la-demanda`,
  `politica-de-confidencialidad`, `plantilla-de-informe-mensual`. Nunca `skill-de-…`, `prompt-…`,
  `instrucciones-del-agente`, `contexto-ia`.
- **El equipo: lo que hace**, como se llamaría esa área: `desarrollo-backend`, `escritos-laborales`, `cierre-contable`.
- Cortos (una a tres palabras) y en el idioma de la persona, salvo los puestos que en su oficio se dicen en inglés
  (`tech-lead`, `qa`, `devops`).

## Un equipo o varios

Si el trabajo tiene **áreas distintas que se hacen por separado**, proponé un equipo por área en vez de uno gigante,
cada uno con sus agentes y su forma de comprobar el trabajo. Las skills y reglas se comparten. En la explicación
decí para qué es cada uno y en qué orden conviene usarlos.

## Formas que suelen funcionar

Son puntos de partida, no moldes: adaptalos al trabajo real.

- **Producir un documento** (un escrito, un informe, una propuesta): analista → quien define el enfoque y reparte
  (aprobación) → redactor → revisor → quien arma la versión final (aprobación) → quien la envía.
- **Procesar muchos casos iguales** (facturas, reclamos, fichas): quien lee el lote y reparte un caso por tarea →
  quien procesa (varias copias a la vez) → quien controla → quien arma el resumen del lote.
- **Analizar datos y recomendar**: quien entiende la pregunta y define qué mirar → quien prepara los datos → quien
  analiza → quien revisa los números → quien escribe las conclusiones (aprobación).
- **Construir software**: analista → arquitecto → quien reparte (aprobación) → desarrolladores → quien prueba →
  revisor → quien documenta → quien publica (aprobación).

## Errores comunes

- Nadie reparte tareas, o reparte uno que no es de Planificación.
- Un agente «coordinador» que no produce nada: la coordinación ya la hace opensoma.
- Quien hace el trabajo también lo revisa.
- Dos agentes con la misma responsabilidad dicha con otras palabras.
- Un recorrido con ramas (uno le pasa la tarea a dos a la vez).
- Aprobaciones después de cada paso, o ninguna antes de enviar algo afuera.
- Agentes para cosas que la persona no pidió.

## Checklist

- [ ] Cada agente tiene una sola responsabilidad clara, y entre todos cubren el trabajo de punta a punta
- [ ] Son entre 3 y 7 (o hay un buen motivo, o lo dividí en varios equipos)
- [ ] Cada agente está en la etapa que le corresponde; nadie de Planificación produce el entregable
- [ ] Hay un agente de Planificación que reparte las tareas, y definí qué es «una tarea» en este trabajo
- [ ] El recorrido de cada tarea es una fila, y alguien que no la hizo la revisa y puede devolverla
- [ ] La persona aprueba después de entender el pedido y antes de que algo salga hacia afuera
- [ ] Cada agente se llama como un puesto de su oficio (nada de «agente», «orquestador», «pipeline»…), y el equipo como esa área
- [ ] Cada agente corre en una herramienta disponible, con respaldo, y no están todos en la misma
- [ ] Cada integración la tiene solo quien la usa
