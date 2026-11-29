# 13. Build teams with AI (and save them as a pack)

If you do not know which roles you need, or your work has several areas (for example an AI part, an integration part,
QA and security), an **architect** agent proposes the complete teams to you: roles, tools, order, approvals and the
knowledge (skills and rules) of each role.

## 1. Ask for the proposal

Panel → **Armar con IA** (Build with AI) → tell it:

- **Tu empresa** (Your company): what it does and for whom.
- **El proceso a automatizar** (The process to automate), end to end. **Paste the source's link** if you have it (a
  Notion page or database, a board): the architect reads it whole, with its subpages.
- **Contexto y material** (Context and material, optional): more context or example files.

**If what needs to be done is already written down** in Notion, Jira, Linear, Google Drive, Google Docs or GitHub,
**paste the link** in the request (in the process or in the context) and that's it: the architect reads all of it, with
its subpages, and builds the team from it. If it's a document (Word, PDF, spreadsheets, screenshots), attach it in
**Contexto y material** (Context and material).

Access to those services is set up **only once** in **Configuración → Integraciones** (Settings → Integrations) and stays
for the whole project. If you pasted a link from a service that isn't connected yet (or whose session expired), the
architect **asks you for it** before reading: you click **Conectar** (Connect), sign in separately and it goes on by
itself. If you prefer, **Seguí sin leerlo** (Go on without reading it): it builds the team with what you told it, without
making up what it couldn't read. Same if it couldn't open the link (a private page): it asks you for access **before**
asking you any question.

On the right, in **El arquitecto** (The architect), you choose which tool and model designs it (by default, your
default agent). Then, **Diseñar el equipo** (Design the team).

Example: *"Build the teams missing for this program: https://app.notion.com/p/… The Java services are already there;
the AI part (Google ADK, PostgreSQL with pgvector and Redis), the integration, QA, security and review are missing."*

Before touching anything, the architect **looks at your project**: the code, the specifications, the packs and teams
you already have and how each one verifies. That way it designs for what exists and does not redo what another team
already does.

### If it is missing something, it asks you

You don't need to know what to tell it. If what you wrote is not enough, after a few minutes the proposal moves to
**Te hizo preguntas** (It asked you questions) and shows you up to five short ones (how the material reaches you, who
gets what comes out, who reviews, what must not fail, how often it repeats). Each one is answered with a click: it
has options, **Otra cosa…** (Something else…) to write your own (or dictate it), and what the architect would assume
is already marked.

- **Enviar y armar el equipo** (Send and build the team): it designs with your answers. You can answer only some.
- **Seguí con lo que supongas** (Go on with what you assume): it designs without waiting; what it assumed is left
  noted in the explanation, to correct later with **Pedir cambios** (Ask for changes).

If what you told is already enough, it asks nothing and designs right away. They can also be answered from the phone.

## 2. What it does while it works

It takes a few minutes (it continues even if you close opensoma). Besides designing:

- It **verifies the technologies** it names (libraries, services) in their current documentation, and tells you where
  it got that from.
- opensoma **reviews** the proposal and sends the problems back to it to fix.
- opensoma **rehearses** it: it installs and compiles it in a copy of your project (without touching the real one) to
  check that it lives alongside your packs and teams without mixing.

## 3. Review it

At the top, the summary in numbers: how many roles and how many agents (counting the ones that work at the same time),
the new skills and rules, how many times it asks you to approve and with which command the work is verified. Below, in
tabs:

- **El equipo** (The team): its stages numbered in the order of the work (planning, per task, closing, delivery), each
  role in a card (what it does, whether it writes or only reviews, its tool and its fallback, its skills and rules, to
  whom it can send the work back and its **Instrucciones**, Instructions), where it stops you to approve and, folded,
  **the complete route**.
- **La propuesta** (The proposal, **PROPUESTA.md**): what it read, which technologies it verified, in which order to use
  the teams and what to prepare before.
- **Manual de uso** (User manual, **MANUAL.md**): how to use the team, step by step, **for what you asked** (what to
  write in each session, in which order, where you approve, example requests from your work) and what each agent,
  skill, rule and template is, in detail. In **Tu trabajo, parte por parte** (Your work, part by part) you have each
  milestone, story or item of what you passed it (for example, your Notion page), in order, with which team to run it
  and what to write in the request. You can **Descargar** (Download) it, and it's saved with the team: after
  installing it you open it from **Equipos** (Teams), with the **Manual** button on its card.
- **Skills y reglas** (Skills and rules): the new ones, each with its description; clicking it, you see its content.
- **Lo que pediste** (What you asked for): your request and the changes you asked for afterwards.

On the right, always at hand: **Instalar** (Install), the **Antes de usarlo** (Before using it) warnings (for example a
tool without a session or an integration that has to be connected), **Pedir cambios** (Ask for changes: write or
dictate the changes in your own words and the architect applies them) and **Guardar como pack** (Save as pack).

## 4. Install

**Instalar** (or **Instalar los N equipos**, Install the N teams, if it proposed several) adds them as extra teams: the
ones you already had stay the same. In each session you choose which team to work with.

You see and edit the team the AI built in **Equipos** (Teams; also from **Ver el equipo**, See the team, in the
installed proposal): there you open and change each agent's instructions, its skills, its rules and its templates, or
add new ones. And you export it as a file with **Exportar** (Export), to take it to another project.

If you installed a team before they were installed as a pack, open its proposal in **Armar con IA** (Propuestas
anteriores, Previous proposals) and click **Pasar a pack** (Turn into a pack): the same team, with the same name, is
also saved as an exportable file.

## 5. Save as pack (to use it in another project)

**Guardar como pack** → name, version and, if you want, **Carpeta → Elegir…** (Folder → Choose…) to leave the `.zip`
where it suits you (next time it offers the same one). Without choosing, it stays in the project's `.opensoma/packs/`
folder. That `.zip` is imported in any other project:

1. In the other project: **Equipos → Importar equipo** (Teams → Import team).
2. It gets installed by itself. If that project had no team, it becomes the default; if it already had one, you see
   it in **Equipos instalados** (Installed teams) and set it with **Usar por defecto** (Use as default).

The pack brings everything it needs (also your project's skills the team reuses) and does not mix with other packs.

More technical detail: [Team architect](../features/team-architect.md).
