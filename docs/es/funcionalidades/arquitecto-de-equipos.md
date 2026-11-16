# Arquitecto de equipos

Arma un equipo de agentes completo (o varios, si el trabajo tiene áreas distintas) a partir de lo que cuenta la
persona: qué hace su empresa y qué proceso quiere automatizar. Pensado para quien no sabe cómo crear agentes, skills y
reglas.

## Cómo se usa

opensoma → **Equipo → Armar con IA** (o **Primeros pasos → Armar con IA**).

1. Contás la empresa, el proceso de punta a punta y, si querés, más contexto. Podés pegar el link de la fuente (una
   página de Notion, un tablero): el arquitecto la lee.
2. El arquitecto (un agente que corre en la herramienta que elijas para esa propuesta o, si no elegís, en tu agente
   por defecto; si esa no tiene sesión, en otra que sí) diseña el equipo. Tarda unos minutos y sigue aunque cierres
   opensoma.
3. opensoma revisa la propuesta (formato, flujo, skills y reglas que usa, que no pise lo que ya tiene el proyecto)
   y le devuelve los problemas al arquitecto para que los corrija (hasta 2 veces).
4. Revisás la propuesta: cada equipo por etapas, las instrucciones de cada rol, las skills y reglas nuevas y la
   explicación (PROPUESTA.md). Si algo no te sirve, **pedís cambios** con tus palabras.
5. **Instalar**: la instala **como un pack del proyecto** (`applyProposalAsPack`): la guarda en `.opensoma/packs/<nombre>/`
   (con su `.zip`), la importa igual que un pack subido (biblioteca del pack, bindings, la copia editable de
   **Proyecto → Packs**) y suma cada equipo como un equipo más, atado a ese pack (`packs: [nombre]`), sin reemplazar a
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
el arquitecto deja `teams/<nombre>.yaml` (uno por equipo) en lugar de `team.yaml`, con skills y reglas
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

## Guardar como pack (`engine/src/architect/export-pack.mjs`)

**Guardar como pack** (en la propuesta, antes o después de instalarla) arma un pack con el formato de los packs que
se importan: cada rol pasa a ser un agente del pack (`<pack>-<rol>`) con sus instrucciones; sus skills y reglas le
llegan por `agent-bindings.json`; los roles llevan la especialidad del pack (`area`) para no mezclarse con otros; y
trae también las skills y reglas del proyecto que la propuesta reutiliza. Queda en `.opensoma/packs/<nombre>/` (lo que edita
Proyecto → Packs) con `<nombre>-v<versión>.zip` al lado, listo para importar en otro proyecto.

## Dónde queda cada cosa

- `.opensoma/propuestas/<id>/`: la propuesta (team.yaml o teams/, skills/, rules/, PROPUESTA.md), su estado
  (`estado.json`), la actividad del arquitecto (`actividad.jsonl`) y los pasos (`.pasos/`).
- El conocimiento del arquitecto: `engine/src/architect/instructions.md`. Es contenido, no lógica: el motor sigue sin
  saber nada del negocio de nadie. Para mejorar las propuestas, se mejora ese archivo.
- Ejecutor interno: `team propose <id>` corre el arquitecto sobre una propuesta (el panel la crea y lo lanza).

## Próximas etapas

- Entrevista: que el arquitecto haga preguntas antes de proponer.
- Mejora continua: después de cada corrida, proponer ajustes según cómo le fue al equipo.
