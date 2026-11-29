# Arquitecto de equipos

Arma un equipo de agentes completo (o varios, si el trabajo tiene áreas distintas) a partir de lo que cuenta la
persona: qué hace su empresa y qué proceso quiere automatizar. Pensado para quien no sabe cómo crear agentes, skills y
reglas.

## Cómo se usa

opensoma → **Equipo → Armar con IA** (o **Primeros pasos → Armar con IA**).

1. Contás la empresa, el proceso de punta a punta y, si querés, más contexto. Podés pegar el link de la fuente (una
   página de Notion, un tablero): el arquitecto la lee.
   **Los links del pedido**: si lo que hay que hacer está en Notion, Jira…, la persona pega el link en el pedido.
   `requestLinks` (`engine/src/architect/index.mjs`) los encuentra y reconoce el servicio por la dirección; el
   arquitecto los lee enteros con las conexiones del proyecto (`.opensoma/conexiones.yaml`,
   `engine/src/lib/connections.mjs`, que `projectIntegrations` suma a las de los equipos), **aunque no haya equipo**.
   Si un link es de un servicio sin acceso (no conectado o con la sesión vencida), antes de leer la propuesta queda en
   `preguntas` con `access` y la pantalla lo pide (`AccessPanel.tsx`): se conecta ahí y sigue sola, o «Seguí sin
   leerlo». Se pide una sola vez (`accessAsked`). Y si, aun conectado, el arquitecto no pudo abrir un link (una página
   privada, una web sin permiso), no pregunta nada: deja `sin_acceso` en `preguntas.json` (`unreadLinks`) y opensoma
   pide el acceso primero; preguntar sin haber leído la fuente no sirve.
2. **Antes de diseñar, pregunta lo que le falta.** El arquitecto lee lo que contaste (y los adjuntos, la fuente, el
   proyecto) y, solo si le falta algo que cambia el diseño, te deja **hasta cinco preguntas** cortas: cada una con
   opciones para tocar, «Otra cosa…» para escribir la tuya, y marcado lo que él supondría. La propuesta queda en
   **Te hizo preguntas** hasta que contestás (las que quieras) o tocás **Seguí con lo que supongas**. Si lo que
   contaste alcanza, no pregunta nada. Pregunta una sola vez por propuesta, y si ese paso falla, diseña igual
   (`readQuestions`, `answerProposalQuestions`; el arquitecto las deja en `preguntas.json` y quedan en el estado).
   Lo que contestaste manda sobre lo que había supuesto; lo que no, lo supone y te lo deja anotado en la explicación.
3. El arquitecto (un agente que corre en la herramienta que elijas para esa propuesta o, si no elegís, en tu agente
   por defecto; si esa no tiene sesión, en otra que sí) diseña el equipo. Tarda unos minutos y sigue aunque cierres
   opensoma.
4. opensoma revisa la propuesta y le devuelve al arquitecto lo que encuentra, para que lo corrija (hasta 3 veces).
   Revisa **lo roto** (formato, flujo, skills y reglas que usa y existen, que no pise lo que ya tiene el proyecto) y
   también **lo flojo**: instrucciones de una línea o que hablan de la coordinación (eso lo agrega opensoma), un
   agente sin descripción, un equipo sin la línea que dice para qué sirve, tareas repartidas por más de uno o por quien
   no planifica, skills sin encabezado o casi vacías, y skills o reglas que no usa ningún agente. Del diseño te
   **avisa** (sin impedir instalar): si nadie revisa el trabajo, si el equipo no te pide aprobación nunca, si son más
   de 8 agentes o si todos trabajan con la misma herramienta.
5. Revisás la propuesta: cada equipo por etapas, las instrucciones de cada rol, las skills y reglas nuevas y la
   explicación (PROPUESTA.md). Si algo no te sirve, **pedís cambios** con tus palabras. Y el **manual de uso**
   (MANUAL.md): cómo usar el equipo para tu pedido, paso a paso, y cada agente, skill, regla y plantilla en detalle.
   Trae **«Tu trabajo, parte por parte»**: cada hito, historia o ítem de lo que pasaste (Notion, Jira, adjuntos), en
   orden, con qué equipo correrlo y el pedido listo para copiar.
   opensoma lo revisa (`checkManual`): si falta, si es muy corto, si no tiene ese plan o si no nombra a alguno, se lo
   devuelve al arquitecto.
   **Los nombres suenan a un equipo de verdad**: los agentes se llaman como puestos de su oficio (`tech-lead`,
   `dev-backend`, `qa`, `abogado-redactor`) y las skills y reglas como documentos de una empresa
   (`convenciones-de-codigo`, `checklist-de-release`). Lo enseña la skill `opensoma-disenar-el-equipo` («Cómo se
   llaman»), y opensoma devuelve el agente cuyo nombre lleva una palabra de máquina (`agente`, `orquestador`,
   `pipeline`, `ejecutor`…; `checkNames`).
   Viaja con el pack (`export-pack.mjs`) y en **Equipos** se abre con **Manual** (`teamManual` en `team/build.mjs`).
5. **Instalar**: la instala **como un pack del proyecto** (`applyProposalAsPack`): la guarda en `.opensoma/packs/<nombre>/`
   (con su `.zip`), la importa igual que un pack subido (biblioteca del pack, bindings, la copia editable de
   **Equipos**) y suma cada equipo como un equipo más, atado a ese pack (`packs: [nombre]`), sin reemplazar a
   los que ya tenés. Así ves y editás sus agentes, skills y reglas en Packs (los cambios llegan al equipo instalado) y
   lo exportás como cualquier pack. El nombre sale del primer equipo; si ya hay un pack con ese nombre, lleva `-2`,
   `-3`…
   Una propuesta instalada de la forma anterior (sin pack) se pasa a pack con **Pasar a pack**: el mismo equipo se
   reemplaza por el del pack con su nombre, y las copias idénticas de la biblioteca común se limpian al instalarlo.

## Qué sabe del proyecto (`engine/src/architect/context.mjs`)

Antes no veía nada del proyecto y armaba equipos a ciegas. Ahora recibe:

- **Integraciones** (`projectIntegrations`): las que ya usan los equipos del proyecto (`mcp:` de `team.yaml` y
  `.opensoma/equipos/*.yaml`). Las de inicio de sesión (Notion) se conectan con el acceso vigente del proyecto y van
  al paso del arquitecto: así **lee la fuente** (la página que pegó la persona y sus subpáginas). Los equipos que
  propone pueden usarlas (`mcp:` del equipo y del rol, ej. el analista que lee la especificación); si usa una que el
  proyecto no tiene conectada, la validación lo avisa.
- **Contexto** (`projectContextLines`): `project.yaml`, el mapa del código, las especificaciones, los packs
  instalados con su especialidad, cada equipo con sus packs y cómo verifica, y los equipos listos de los packs que
  todavía no se instalaron (si alguno sirve, lo recomienda en vez de rehacerlo).
- **Lectura del proyecto**: puede leer sus archivos sin modificarlos (`readDirs` → `--add-dir` en Claude Code y
  Copilot) y usar el MCP `opensoma` sobre él (`mapa`, `buscar`, `simbolos`, `spec_list`, `spec_read`, `memoria`).

## Varios equipos en una propuesta

Si el trabajo tiene áreas que se hacen en sesiones distintas (ej. un programa con IA, integración, QA y seguridad),
el arquitecto deja `equipos/<nombre>.yaml` (uno por equipo) en lugar de `team.yaml`, con skills y reglas
compartidas. `proposalTeamFiles` los encuentra; `validateProposal` revisa cada uno (problemas con el archivo
adelante) y que no repitan nombre; `applyProposalAsPack` (y `applyProposal`, la instalación sin pack que usa el
ensayo) los instala todos (con "como predeterminado", el primero) y
conserva la primera línea de comentario de cada uno (la que dice para qué es).

## Tecnologías verificadas

Si una skill nombra una librería, servicio o API, el arquitecto tiene que verificar en la web cómo se usa hoy
(paquete, clases, versión, requisitos) antes de escribirla, pedirle al agente que la confirme en la versión
instalada, y dejar en PROPUESTA.md qué verificó y de dónde. Lo que no pudo verificar va como "confirmar". Su paso
corre con la búsqueda web habilitada (`webSearch` → `--search` en Codex; Claude Code la tiene por defecto).

## Ensayo antes de mostrarla (`engine/src/architect/rehearse.mjs`)

Cuando la propuesta pasa la validación, opensoma la **instala y compila en una copia** del proyecto (biblioteca,
packs, equipos y `project.yaml`; sin el código), como lo haría "Instalar", y revisa:

- que compile con los packs y equipos que ya hay (los avisos nuevos del build se muestran);
- que cada equipo nuevo reciba **sus** skills: si una se llama como otra del proyecto o de un pack, el equipo
  recibiría la otra sin aviso (la validación también compara con las skills de los packs);
- que no cambie lo que se genera para los equipos que ya existían.

Lo que encuentra vuelve al arquitecto como cualquier otro problema. El proyecto real no se toca (unos 5 s con un
proyecto con el pack java).

## Tiempo y reintentos

Un paso del arquitecto se corta si pasa **20 minutos sin ninguna actividad** (colgado: sigue con la próxima
herramienta) o, como tope, a las **2 horas** (un programa grande, con varios equipos y una fuente larga, lleva más de
media hora de trabajo real). Si se corta por tiempo con la propuesta ya escrita, **no se pierde**: opensoma revisa lo
que dejó y, si falta algo, se lo devuelve. Y **Reintentar** sobre una propuesta que ya tiene sus equipos no arranca
de cero: si está completa, solo se revisa y se ensaya (sin volver a llamar a la IA); si tiene problemas, arranca
corrigiéndolos. Un segundo toque de Reintentar mientras ya arrancó no es un error.

## Guardar como pack (`engine/src/architect/export-pack.mjs`)

**Guardar como pack** (en la propuesta, antes o después de instalarla) arma un pack con el formato de los packs que
se importan: cada rol pasa a ser un agente del pack (`<pack>-<rol>`) con sus instrucciones; sus skills y reglas le
llegan por `agent-bindings.json`; los roles llevan la especialidad del pack (`area`) para no mezclarse con otros; y
trae también las skills y reglas del proyecto que la propuesta reutiliza. Queda en `.opensoma/packs/<nombre>/` (lo que edita
Equipos) con `<nombre>-v<versión>.zip` al lado, listo para importar en otro proyecto. Dentro de opensoma se puede
**elegir la carpeta** del `.zip` (`zipDir`, con el diálogo del sistema; se recuerda para la próxima); el pack igual
queda en el proyecto.

## Dónde queda cada cosa

- `.opensoma/propuestas/<id>/`: la propuesta (team.yaml o equipos/, skills/, rules/, PROPUESTA.md, MANUAL.md), su estado
  (`estado.json`), la actividad del arquitecto (`actividad.jsonl`) y los pasos (`.pasos/`).
- El conocimiento del arquitecto es contenido, no lógica (el motor sigue sin saber nada del negocio de nadie), y está
  en dos partes:
  - **Su prompt de sistema**, `engine/src/architect/instructions.md`: quién es, para quién trabaja (alguien que no sabe
    armar agentes), lo que tiene que saber de opensoma, **su método en seis pasos** y las reglas que no se rompen.
  - **Sus seis skills**, en `engine/src/architect/skills/<nombre>/SKILL.md` (`ARCHITECT_SKILLS`), una por paso del
    método; opensoma se las da como a cualquier agente (cada herramienta las carga a su manera):
    `opensoma-entender-el-pedido` (leer lo que hay y armar la ficha del trabajo; lo que falta se supone y se anota),
    `opensoma-disenar-el-equipo` (de los pasos a los agentes, las etapas, quién reparte, el recorrido de cada tarea,
    quién revisa, dónde aprueba la persona, las herramientas), `opensoma-escribir-agentes` (las instrucciones de
    cada uno, en seis partes, y lo que no va porque lo agrega opensoma), `opensoma-escribir-skills-y-reglas` (qué va
    en cada lugar, cómo se escribe cada una, verificar las tecnologías), `opensoma-formato-del-equipo` (el archivo
    del equipo campo por campo y lo que opensoma comprueba) y `opensoma-propuesta-para-la-persona` (la explicación,
    sin jerga). Cada una cierra con su checklist.
  Para mejorar las propuestas se mejoran esos archivos; si cambia lo que opensoma acepta, se actualiza
  `opensoma-formato-del-equipo` en el mismo cambio.
- Ejecutor interno: `team propose <id>` corre el arquitecto sobre una propuesta (el panel la crea y lo lanza).

## Próximas etapas

- Entrevista: que el arquitecto haga preguntas antes de proponer.
- Mejora continua: después de cada corrida, proponer ajustes según cómo le fue al equipo.
