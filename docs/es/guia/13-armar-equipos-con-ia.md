# 13. Armar equipos con IA (y guardarlos como pack)

Si no sabés qué roles necesitás, o tu trabajo tiene varias áreas (por ejemplo una parte de IA, una de integración, QA
y seguridad), un agente **arquitecto** te propone los equipos completos: roles, herramientas, orden, aprobaciones y el
conocimiento (skills y reglas) de cada rol.

## 1. Pedir la propuesta

Panel → **Armar con IA** → contá:

- **Tu empresa**: qué hace y para quién.
- **El proceso a automatizar**, de punta a punta. **Pegá el link de la fuente** si lo tenés (una página o
  base de Notion, un tablero): el arquitecto la lee completa, con sus subpáginas.
- **Contexto y material** (opcional): más contexto o archivos de ejemplo.

**Si lo que hay que hacer ya está escrito**, empezá por el paso 1, **¿Dónde está lo que hay que hacer?**:

- **En un documento** (Word, PDF, planillas, capturas): lo adjuntás ahí mismo.
- **En Notion, Jira, Linear, Google Drive, Google Docs o GitHub**: elegís el servicio y pegás el link de la página,
  el tablero o la carpeta. Si todavía no está conectado, tocá **Conectar**: se abre el inicio de sesión del servicio
  aparte (no perdés lo que escribiste) y la pantalla se entera sola cuando terminás. Si pide una clave (GitHub), se
  carga una vez en Configuración → Integraciones.

El arquitecto lee esa fuente entera (con sus subpáginas), arma el equipo a partir de ella y le deja la conexión a los
agentes que trabajen con eso. **No hace falta tener un equipo antes**: la conexión queda en el proyecto. Para otro
servicio, conectalo en Configuración → Integraciones y aparece en la lista.

A la derecha, en **El arquitecto**, elegís con qué herramienta y modelo se diseña (por defecto, tu agente por
defecto). Después, **Diseñar el equipo**.

Ejemplo: *"Armá los equipos que faltan para este programa: https://app.notion.com/p/… Los servicios Java ya están;
faltan la parte de IA (Google ADK, PostgreSQL con pgvector y Redis), la integración, QA, seguridad y revisión."*

Antes de tocar nada, el arquitecto **mira tu proyecto**: el código, las especificaciones, los packs y equipos que ya
tenés y cómo verifica cada uno. Así diseña para lo que existe y no rehace lo que ya hace otro equipo.

### Si le falta un dato, te pregunta

No hace falta que sepas qué contar. Si con lo que escribiste no le alcanza, a los pocos minutos la propuesta pasa a
**Te hizo preguntas** y te muestra hasta cinco, cortas (cómo te llega el material, a quién va lo que sale, quién
revisa, qué no puede fallar, cuánto se repite). Cada una se contesta con un toque: tiene opciones, **Otra cosa…**
para escribir la tuya (o dictarla), y ya viene marcado lo que el arquitecto supondría.

- **Enviar y armar el equipo**: diseña con tus respuestas. Podés contestar solo algunas.
- **Seguí con lo que supongas**: diseña sin esperar; lo que supuso te lo deja anotado en la explicación, para
  corregirlo después con **Pedir cambios**.

Si lo que contaste ya alcanza, no pregunta nada y diseña directo. También se contestan desde el celular.

## 2. Qué hace mientras trabaja

Tarda unos minutos (sigue aunque cierres opensoma). Además de diseñar:

- **Verifica las tecnologías** que nombra (librerías, servicios) en su documentación actual, y te dice de dónde lo
  sacó.
- opensoma **revisa** la propuesta y le devuelve los problemas para que los corrija.
- opensoma la **ensaya**: la instala y la compila en una copia de tu proyecto (sin tocar el real) para comprobar que
  convive con tus packs y equipos sin mezclarse.

## 3. Revisarla

Arriba, el resumen en números: cuántos roles y cuántos agentes (contando los que trabajan a la vez), las skills y
reglas nuevas, cuántas veces te pide aprobar y con qué comando se verifica el trabajo. Abajo, en pestañas:

- **El equipo**: sus etapas numeradas en el orden del trabajo (planificación, por cada tarea, cierre, entrega), cada
  rol en una tarjeta (qué hace, si escribe o solo revisa, su herramienta y su respaldo, sus skills y reglas, a quién
  puede devolver el trabajo y sus **Instrucciones**), dónde te frena para aprobar y, plegado, **el recorrido
  completo**.
- **La propuesta** (**PROPUESTA.md**): qué leyó, qué tecnologías verificó, en qué orden usar los equipos y qué
  preparar antes.
- **Skills y reglas**: las nuevas, cada una con su descripción; tocándola, ves su contenido.
- **Lo que pediste**: tu pedido y los cambios que le pediste después.

A la derecha, siempre a mano: **Instalar**, los avisos **Antes de usarlo** (por ejemplo una herramienta sin sesión o
una integración que hay que conectar), **Pedir cambios** (escribí o dictá los cambios con tus palabras y el
arquitecto los aplica) y **Guardar como pack**.

## 4. Instalar

**Instalar** (o **Instalar los N equipos** si propuso varios) los suma como equipos más: los que ya tenías siguen
igual. En cada sesión elegís con qué equipo trabajar.

El equipo que armó la IA lo ves y lo editás en **Equipos** (también desde **Ver el equipo** en la propuesta
instalada): ahí abrís y cambiás las instrucciones de cada agente, sus skills, sus reglas y sus plantillas, o sumás
nuevas. Y lo exportás como archivo con **Exportar**, para llevarlo a otro proyecto.

Si instalaste un equipo antes de que se instalaran como pack, abrí su propuesta en **Armar con IA** (Propuestas
anteriores) y tocá **Pasar a pack**: el mismo equipo, con el mismo nombre, queda guardado también como archivo exportable.

## 5. Guardar como pack (para usarlo en otro proyecto)

**Guardar como pack** → nombre y versión. Queda en la carpeta `.opensoma/packs/` del proyecto,
con su `.zip` al lado. Ese `.zip` se importa en cualquier otro proyecto:

1. En el otro proyecto: **Equipos → Importar equipo**.
2. Queda instalado solo. Si ese proyecto no tenía equipo, queda por defecto; si ya tenía, lo ves en **Equipos
   instalados** y lo ponés con **Usar por defecto**.

El pack trae todo lo que necesita (también las skills de tu proyecto que el equipo reutiliza) y no se mezcla con
otros packs.

Más detalle técnico: [Arquitecto de equipos](../funcionalidades/arquitecto-de-equipos.md).
