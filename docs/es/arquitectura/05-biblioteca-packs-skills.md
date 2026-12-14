# 05 · Biblioteca, packs y skills

Los roles del equipo no arrancan de cero: heredan conocimiento de la **biblioteca** del proyecto. La biblioteca es de
opensoma, no de ninguna herramienta; cada herramienta recibe en su carpeta solo lo que usan sus roles
(ver [04](04-adaptadores-de-herramientas.md)).

## La biblioteca: `.opensoma/library/`

Cada pack guarda lo suyo en `packs/<pack>/` y la raíz queda para lo común (framework y lo hecho a mano). Cada equipo
usa sus packs (`packs:` en team.yaml). Ver [funcionalidades/packs-por-equipo.md](../funcionalidades/packs-por-equipo.md).

```
.opensoma/library/
  packs/<pack>/{agents,skills,rules,templates,teams,requirements}/   lo de cada pack instalado (no se mezcla con otros)
  agents/<agente>.md              agentes base (tech-lead, backend-engineer…): el prompt que hereda un rol con base:
  skills/<skill>/SKILL.md         una skill: cuándo usarla + checklist (+ archivos de apoyo en la misma carpeta)
  rules/<regla>.md                reglas (estilo, arquitectura, stack)
  templates/<id>.md               plantillas con placeholders {{NOMBRE}} (pom.xml, Dockerfile, ADR…)
  teams/<equipo>.yaml             equipos listos que trae un pack
  training-bindings.json          qué skills/reglas asigna cada pack a cada agente base (y para qué área)
```

- [`src/lib/library.mjs`](../../../engine/src/lib/library.mjs): `LIBRARY`, `libraryDir`, `libraryRel` y la migración de
  proyectos viejos (antes vivía en `.opencode/`; `migrateLegacyLibrary` la mueve sola).
- [`src/lib/templates.mjs`](../../../engine/src/lib/templates.mjs): formato de plantillas (frontmatter con `id`, `name`,
  `type`, `placeholders`, `skills` que la usan y `agents` que la reciben siempre).
- `projectContext(projectRoot, framework, { packs })` en [`src/team/build.mjs`](../../../engine/src/team/build.mjs) es la puerta
  de acceso que usan los adaptadores, **por equipo**: busca en los packs del equipo, después en lo común y (agentes
  base) en el framework. `baseBody`, `skillContent`, `skillFiles`, `ruleContent`, `binding` (solo las asignaciones de
  sus packs), `templates` (con su ruta), `skillId`, `packs`, `packAreas` (las especialidades de sus packs),
  `globalRules` (las reglas del framework activas en el proyecto: llegan a todos los roles), `libraryRel` y
  `opencodeInstructions`.
- [`src/lib/pack-library.mjs`](../../../engine/src/lib/pack-library.mjs): `installPackLibrary` (instala un pack en su carpeta y
  borra de la raíz las copias idénticas), `migratePackLibraries` (proyectos de antes: toma cada pack de su copia
  intacta que guarda el panel en `.opensoma/packs/<pack>/`), `installedPacks`, `dedupeCommon`. Nunca toca archivos del
  framework.
- **Skills que chocan:** si un nombre existe en más de un lugar (dos packs, o un pack y lo común), la del pack se
  instala como `<pack>--<skill>` (`PACK_SKILL_SEP`) y su `name:` se reescribe para que coincida con la carpeta.
- `pinTeamsToPacks`: al instalar un pack nuevo, los equipos sin `packs:` quedan con los que ya estaban.
- `withPacks` / `listPackTeams`: los equipos listos de un pack se instalan con `packs: [pack]`.

### Un pack no sabe nada del proyecto

Un pack enseña un oficio (cómo se analiza, se construye, se revisa). **No trae datos de ningún proyecto**: ni nombres
de componentes, ni carpetas, ni paquetes, ni el orden de un plan. Eso sale de la especificación de cada sesión, y lo
que falte se pregunta antes de ejecutar (ver «Protocolo de respuesta» en [el motor de sesiones](02-motor-de-sesiones.md)).
Los ejemplos de un pack tienen que ser genéricos y estar marcados como ejemplos. Un pack hecho a la medida de un
proyecto no sirve para el siguiente, y con varias PCs obliga a cargar lo mismo en cada una.

### Datos del proyecto que pide un pack (`requirements/*.json`)

Es para lo que **no puede** estar en una especificación y hace falta sí o sí antes de arrancar. Si el dato puede venir
en la especificación, no va acá: el formulario se pide en cada PC y a cada persona.

Un pack puede declarar datos que el proyecto tiene que tener en `project.yaml` antes de trabajar (ej. uno de backend,
la identidad de sus paquetes; uno legal, la jurisdicción): `{ title, why, note, fields: [{ path, label, help, example,
pattern, reject, startsWith }] }`. Se exigen **solo a los equipos que usan ese pack** (`projectIdentityProblem(root,
{ packs })`, en el ejecutor interno, el panel y el doctor). El panel los pide con un formulario (Revisar que esté todo listo →
Completar, o al lanzar una orden): `projectRequirementsState` y `saveProjectValues`, que escribe en `project.yaml` sin
tocar el resto ni los comentarios y solo acepta rutas que pide algún pack ([`src/lib/project-identity.mjs`](../../../engine/src/lib/project-identity.mjs)).
`label` y `help` son lo que ve la persona; sin ellos se muestra la ruta.

### Cómo le llega algo a un rol (`resolveRole`)

```
skills del rol (team.yaml)
  + skills/reglas/plantillas del agente base  (base: tech-lead)
  + lo que los packs asignan a ese agente     (training-bindings.json, si inherit ≠ false, filtrado por area:)
  + plantillas de esas skills
  + reglas del framework activas en el proyecto (globalRules)
= lo que se escribe en el agente del rol y en la carpeta de skills de su herramienta
```

`area:` (backend, frontend…) evita que un rol reciba skills de packs de otra especialidad.

**En la pantalla no hay agente base ni herencias.** Eso de arriba es lo que entiende el motor (y lo que traen los
equipos de los packs). Cuando un equipo se abre en **Equipos**, el panel le copia a cada rol las instrucciones de su
agente base y le marca lo que el pack le asigna, y al guardar lo escribe todo en el rol (`prompt`, `skills`, `rules`,
`templates`), sin `base:` y con `inherit: false`: cada agente usa exactamente lo que tiene marcado (ver
[03](03-equipos-y-team-yaml.md)). Por eso una skill nueva de un pack actualizado no le llega sola a un agente ya
guardado: se la marca la persona.

## El pack del framework: `engine/pack/`

Lo único que viaja dentro de opensoma: `PACK.json` (perfil `framework`), `.opensoma/` (lo común de la biblioteca) y
`templates/`. Al preparar el proyecto (`engine/src/runner/init.mjs`) se copian `project.yaml.example` → `project.yaml` y
`AGENTS.template.md` → `AGENTS.md`; `opencode.example.json` y `agent-bindings.example.json` son solo ejemplos (el
`opencode.json` del proyecto lo genera la compilación del equipo si algún rol usa OpenCode). Se puede reemplazar con la
variable `OPENSOMA_PACK` (útil para probar). Agentes, skills, reglas y equipos llegan con los packs de entrenamiento.

## Packs de entrenamiento

Un pack es un `.zip` o `.rar` con:

```
<pack>/
  PACK.json                    { name, profile, owner, area?, teams? … } (el orden de teams decide cuál se instala solo)
  agent-bindings.json          { area?, bindings: { <agente>: { skills[], rules?[] } } }: cada agente, al menos una skill
  agent-bindings.schema.json   esquema del anterior (opcional)
  README.md
  .opensoma/         el contenido del pack (los packs de antes lo traen como .opencode/: se aceptan igual)
    agents/          agentes base nuevos (no puede redefinir los del framework: AGENTS_IN_PACK_ERROR)
    skills/<skill>/SKILL.md  rules/  templates/  teams/  requirements/
  templates/         del pack (opencode.merge.json, ejemplos): no se copian al proyecto
```

**La carpeta del contenido es `.opensoma/`.** Antes era `.opencode/` (opensoma nació sobre OpenCode; no tenía nada
que ver con esa herramienta). Todo lo que lee un pack pasa por `packContentDir(packRoot)`
([`src/lib/pack.mjs`](../../../engine/src/lib/pack.mjs)): devuelve `.opensoma/` y, si el pack es de antes, `.opencode/`. Así los
packs que ya existen se importan tal cual, sin rehacerlos. Lo que opensoma escribe (exportar desde el panel, Guardar
como pack, la copia del panel al importar) va siempre con el formato nuevo (`PACK_CONTENT`; `upgradePackContent`
renombra la carpeta de una copia de antes). El framework (`engine/pack/`) también usa `.opensoma/`.

Al instalarlo, `agent-bindings.json` se registra en el `training-bindings.json` de la biblioteca
(`applyTrainingBindings`). Los equipos del pack usan `base:` y el `area:` del pack: un rol de otra área no recibe
esas asignaciones.

Instalar un pack (`.zip` o `.rar`) — `installPackArchive` ([`engine/src/lib/pack-install.mjs`](../../../engine/src/lib/pack-install.mjs)); el panel tiene su importador con el mismo contrato (`packs-fs.ts`):

1. Extrae a una carpeta temporal (`pack-zip.mjs`).
2. Al extraer, `pack-zip.mjs` comprueba que el archivo traiga un pack (`PACK.json` + `.opensoma/`, o `.opencode/` en
   los de antes); después se revisa que no redefina agentes del framework (`conflictingPackAgents`).
3. Ata a los packs de antes los equipos que no decían los suyos (`pinTeamsToPacks`), instala agentes, skills,
   reglas, plantillas y equipos en `packs/<pack>/` (`installPackLibrary`), lo demás del pack a la raíz, y aplica
   `training-bindings` (`pack-merge.mjs`).
4. Si el pack trae `templates/opencode.merge.json` y el proyecto tiene `opencode.json`, lo une
   (`applyOpencodeMergePatch`), y anota el pack en `.opensoma/library/.opensoma-pack`.
5. Si el proyecto no tiene equipo y el pack trae uno, lo instala (`installPackTeamIfMissing`).
6. Recompila el equipo (`rebuildTeamIfPresent`): los agentes generados llevan las skills adentro.
7. Suma a `project.yaml` las secciones que el pack pide completar (`addPackProjectSections`) y avisa lo que falta
   (`projectIdentityProblem`).

El panel guarda una copia de cada pack importado en **`.opensoma/packs/<nombre>/`** del proyecto
(`panelPacksDir`; `SKILLFORGE_PACKS_ROOT` lo cambia), con lo demás de opensoma, para poder exportarlo a `.zip`
(`zipPackDirectory`, siempre con `.opensoma/` adentro). Código en `panel/src/lib/fs/packs-fs.ts` y `app/api/packs/`.

**Para la persona no hay «packs»:** no tienen pantalla propia. Se importa un **equipo** (**Equipos → Importar
equipo**: por dentro es `importPack`, y los equipos que trae se instalan solos) y lo que sabe —skills, reglas y
plantillas— se ve y se edita en los bloques de **Equipos** (`TeamKnowledge`, `/api/team/library`). Al cambiar ahí una
skill o una regla que vino de un pack, `saveLibraryItem` también actualiza esta copia, así lo que se exporta está al
día. Las nuevas se crean en lo común de la biblioteca (`.opensoma/library/skills|rules`).

**Una skill sigue el estándar de las skills de agentes:** una carpeta con su `SKILL.md` (encabezado con `name` y
`description`, y las instrucciones) y, si hacen falta, más archivos al lado: `references/` (guías que el agente abre
cuando el tema toca), `assets/` (plantillas y datos) y `scripts/`. El motor copia la carpeta entera a cada herramienta
(`skillFiles` en `engine/src/team/build.mjs`; qué cuenta como archivo de texto está en
`engine/src/team/skill-files.mjs`). En **Equipos**, la ventana de una skill muestra y edita esos archivos
(**Archivos de la skill**: agregar uno, subirlos desde la PC, cambiarles el nombre o el contenido, quitarlos) y los
guarda junto con el `SKILL.md`: `saveLibraryItem` deja la carpeta con los archivos que llegan (`syncSkillExtras`) y
hace lo mismo en la copia del pack. **Importar skill** trae una carpeta elegida por la persona —una skill, o una
carpeta con varias— con todo lo que cuelga de cada `SKILL.md` (`importSkills`, `POST /api/team/library`;
`skillsInFolder` en `panel/src/lib/skill-files.ts` reconoce las skills y saltea las copias que dejan las herramientas
en carpetas ocultas). Si alguna ya existe, pregunta antes de reemplazarla. Los nombres de archivo se revisan en el
servidor (`skillFileProblem`): nada sale de la carpeta de la skill.

> **Proyectos de antes:** esa copia iba en `packs/` en la raíz del proyecto. `migratePanelPacks` la muda sola a
> `.opensoma/packs/` (y le pone el contenido en `.opensoma/`): la llaman la preparación del proyecto, la instalación de
> un pack, la compilación del equipo y el panel la primera vez que lista los packs. Solo toca carpetas que son packs de opensoma (`PACK.json` y su
> contenido): una carpeta `packs/` propia del proyecto queda como está. Si ya hay una copia nueva, la vieja no se toca
> (no se pisa nada), y `packs/` se borra solo si quedó vacía. Mientras quede alguna copia sin mudar, `packs/` sigue
> excluida de git (`legacyPanelPacks` en `ensureGitignore`).

**Packs que nacen en el proyecto:** el arquitecto (Armar con IA) instala su propuesta **como un pack del proyecto**
(`applyProposalAsPack`): la guarda en `.opensoma/packs/<nombre>/` con su `.zip` y la importa igual que un pack subido. Una
propuesta instalada antes de eso se convierte con **Pasar a pack**. Ver
[funcionalidades/arquitecto-de-equipos.md](../funcionalidades/arquitecto-de-equipos.md).

## Medición de skills

`src/run/skill-read.mjs → skillsReadIn(stdout)` detecta qué `SKILL.md` abrió de verdad el agente en cada paso
(queda en `skillsRead` del resultado) y `skill-usage.mjs` lo acumula: sirve para ver si una skill se usa o sobra.
