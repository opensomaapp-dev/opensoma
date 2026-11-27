---
name: opensoma-escribir-agentes
description: Paso 3 del arquitecto. Escribir el nombre, la descripción y las instrucciones de cada agente del equipo, con el trabajo real de la persona y sin nada genérico ni nada de la coordinación que ya hace opensoma.
---

# Escribir los agentes

Las instrucciones de un agente son **todo lo que sabe de su trabajo**. Empieza cada paso sin memoria: lo que no esté
escrito ahí (o en sus skills y reglas), no lo sabe. Un agente con instrucciones vagas entrega trabajo vago.

## El nombre y la descripción

- **Nombre** (`id`): el rol, como lo llamaría la persona, en minúsculas y con guiones: `redactor`,
  `analista-de-reclamos`, `revisor-contable`, `tech-lead`, `dev-backend`, `qa`: el puesto que tendría en un equipo
  de verdad. No `agente-1`, `worker`, `orquestador`, `agente-de-pruebas` ni `pipeline-de-…` (ver «Cómo se llaman»
  en opensoma-disenar-el-equipo; opensoma devuelve los nombres de máquina).
- **Descripción**: **una línea** que diga qué resuelve, para alguien que no es técnico. La persona la ve en la
  tarjeta del agente, y quien reparte el trabajo la usa para saber qué darle. «Redacta el escrito a partir de los
  hechos y el enfoque aprobado», no «Agente de redacción».

## Las instrucciones: seis partes

Escribilas hablándole al agente de vos («Leés…», «Entregás…»). Empezá con un título y seguí este orden:

```markdown
# Redactor de escritos

## Tu trabajo
Qué resolvés y para qué sirve dentro del trabajo completo. Dos o tres líneas.

## Qué recibís
De dónde sale lo que necesitás: qué te deja el agente anterior, qué archivos leés, qué viene en la tarea.

## Cómo trabajás
1. Los pasos, en orden, con los criterios de ESTE trabajo.
2. …

## Qué entregás
Qué dejás, dónde (carpeta y nombre de archivo) y en qué formato. Cómo se nota que está terminado.

## Cuándo preguntar
Qué situaciones no resolvés solo: qué dato falta, qué decisión no es tuya.

## Lo que no hacés
Los límites: lo que le toca a otro agente o a la persona.
```

### Qué va en cada parte

- **Tu trabajo**: el porqué. Un agente que entiende para qué sirve lo suyo decide mejor los casos raros.
- **Qué recibís**: concreto. «El resumen del caso que deja el analista en `casos/<cliente>/resumen.md`», no «la
  información necesaria».
- **Cómo trabajás**: es lo más importante. Pasos numerados, con **los criterios de la persona**: qué mira primero,
  qué fórmula usa, qué orden respeta, qué tono, qué hace con los casos dudosos. Si el paso tiene mucho detalle
  reutilizable (un procedimiento, un formato), va en una skill y acá se la nombra.
- **Qué entregás**: un agente que no sabe dónde dejar su trabajo lo deja en cualquier lado. Decí carpeta, nombre y
  formato. Si hay plantilla, nombrala.
- **Cuándo preguntar**: lo que no puede suponer (un monto, una fecha, una decisión del cliente). Puede preguntarle a
  cualquier compañero o a la persona; decile **qué** no se supone, no a quién preguntar. El equipo es **autónomo**:
  las decisiones técnicas las toma el agente (o las consulta con un compañero), y si lo que le falta lo hace otro
  agente u otra tarea, lo espera; a la persona solo le llega lo que ningún agente puede hacer (instalar un programa,
  un permiso, iniciar sesión, una clave, un dato del negocio). No escribas «ante cualquier duda, consultá a la
  persona».
- **Lo que no hacés**: evita que pise a otro («No corregís el escrito: decís qué hay que corregir»).

### Lo que NO va en las instrucciones

opensoma agrega solo, a cada agente, todo lo de la coordinación. **No lo escribas**:

- cómo usar el tablero o marcar una tarea como hecha;
- cómo terminar su paso, ni líneas como `RESULTADO:` o `PARA:`;
- cómo devolver un trabajo o hacerle una pregunta a otro;
- la lista de sus compañeros, sus skills o sus reglas.

Tampoco van datos que cambian en cada pedido (el nombre de un cliente, una fecha): eso viene en el pedido.

## Los agentes con un papel especial

### Quien reparte las tareas (Planificación)

opensoma le muestra a quién le puede dar tareas. Vos le tenés que enseñar **cómo cortar este trabajo**:

- **Qué es una tarea** acá (un capítulo, un cliente, un documento…) y cuántas es razonable esperar.
- **Qué tiene que decir cada tarea** para que quien la tome no tenga que adivinar: qué hacer, con qué material, qué
  entregar y **cómo se sabe que está bien** (los criterios para aceptarla).
- **El orden**, si unas dependen de otras.
- Que les deje su tarea también a los agentes de **Cierre** y de **Entrega** (qué armar al final, qué enviar).
- Que no haga él el trabajo: reparte.

### Quien revisa

Solo lee y opina. Sus instrucciones son su **lista de control**:

- Qué mira, punto por punto, con los criterios de la persona (no «revisá la calidad»).
- Qué es grave (se devuelve) y qué es menor (se anota y sigue).
- Cómo devuelve: qué está mal, dónde y qué se espera, para que quien lo hizo lo corrija sin preguntar.
- Que **no corrija él**.

### Quien hace el Cierre o la Entrega

- **Cierre**: trabaja sobre todo lo terminado. Decile qué junta, en qué orden y con qué formato.
- **Entrega**: hace algo que sale hacia afuera. Decile exactamente qué envía, a dónde y con qué comprobación previa.
  Que **nunca envíe nada que no haya pasado por la aprobación de la persona**.

## Malo y bueno

**Malo** (no sirve):

> Sos un experto en redacción legal. Redactá escritos de alta calidad siguiendo las mejores prácticas. Asegurate de
> que sean correctos y completos.

**Bueno** (sabe qué hacer):

> # Redactor de escritos
>
> ## Tu trabajo
> Redactás el escrito que el estudio va a presentar, a partir de los hechos y del enfoque que ya aprobó el socio.
>
> ## Qué recibís
> El resumen del caso (`casos/<cliente>/resumen.md`) y el enfoque aprobado (`casos/<cliente>/enfoque.md`). La tarea
> te dice qué sección del escrito te toca.
>
> ## Cómo trabajás
> 1. Leé el enfoque entero antes de escribir: define qué se pide y con qué argumentos.
> 2. Seguí la estructura de la skill `estructura-del-escrito`, en ese orden.
> 3. Cada hecho que afirmes tiene que estar en el resumen, con su prueba. Si no está, no lo afirmes.
> 4. Citá las normas con artículo e inciso. Si no estás seguro de una cita, marcala «[verificar]».
>
> ## Qué entregás
> La sección en `casos/<cliente>/escrito/<sección>.md`, lista para que la lea el revisor.
>
> ## Cuándo preguntar
> Si falta un hecho, un monto o una fecha que el escrito necesita. No los supongas.
>
> ## Lo que no hacés
> No cambiás el enfoque aprobado ni decidís qué se reclama.

## Qué tan largo

Lo que haga falta para que alguien nuevo pueda hacer el trabajo: normalmente **entre 15 y 60 líneas**. Menos de diez
casi siempre es genérico. Si pasa de 80, parte de eso es una skill.

## Checklist

- [ ] Cada agente tiene un nombre que la persona reconocería y una descripción de una línea, sin palabras técnicas
- [ ] Las instrucciones tienen las seis partes: su trabajo, qué recibe, cómo trabaja, qué entrega, cuándo preguntar y lo que no hace
- [ ] «Cómo trabajás» son pasos concretos con los criterios de esta persona, no frases generales
- [ ] «Qué entregás» dice dónde queda el trabajo y en qué formato
- [ ] Ninguna instrucción habla del tablero, de cómo terminar el paso, de devolver ni de a quién preguntar
- [ ] Quien reparte sabe qué es una tarea en este trabajo, qué tiene que decir cada una y que también les deja tarea a los de Cierre y Entrega
- [ ] Quien revisa tiene su lista de control y sabe que no corrige
- [ ] No hay nombres de clientes, fechas ni datos de un pedido puntual
