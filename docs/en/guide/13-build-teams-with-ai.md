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

On the right, in **El arquitecto** (The architect), you choose which tool and model designs it (by default, your
default agent). Then, **Diseñar el equipo** (Design the team).

Example: *"Build the teams missing for this program: https://app.notion.com/p/… The Java services are already there;
the AI part (Google ADK, PostgreSQL with pgvector and Redis), the integration, QA, security and review are missing."*

Before touching anything, the architect **looks at your project**: the code, the specifications, the packs and teams
you already have and how each one verifies. That way it designs for what exists and does not redo what another team
already does.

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
- **Skills y reglas** (Skills and rules): the new ones, each with its description; clicking it, you see its content.
- **Lo que pediste** (What you asked for): your request and the changes you asked for afterwards.

On the right, always at hand: **Instalar** (Install), the **Antes de usarlo** (Before using it) warnings (for example a
tool without a session or an integration that has to be connected), **Pedir cambios** (Ask for changes: write or
dictate the changes in your own words and the architect applies them) and **Guardar como pack** (Save as pack).

## 4. Install

**Instalar** (or **Instalar los N equipos**, Install the N teams, if it proposed several) adds them as extra teams: the
ones you already had stay the same. In each session you choose which team to work with.

What the AI built also stays as a project **pack**, with the team's name: you see it in **Proyecto → Packs** (also from
**Ver el pack**, See the pack, in the installed proposal). There you open and change each agent's instructions, its
skills and its rules, or add new ones; what you save reaches the installed team. And you export it to `.zip` like any
pack.

If you installed a team before they were installed as a pack, open its proposal in **Armar con IA** (Propuestas
anteriores, Previous proposals) and click **Pasar a pack** (Turn into a pack): the same team, with the same name, stays
tied to its pack and appears in Packs.

## 5. Save as pack (to use it in another project)

**Guardar como pack** → name and version. It stays in the project's `.opensoma/packs/` folder (you see it in **Proyecto
→ Packs**) with its `.zip` next to it. That `.zip` is installed in any other project like any pack:

1. In the other project: **Proyecto → Packs → Importar pack** (Import pack).
2. If that project had no team, the pack's one becomes its own. If it already had one, add it in **Equipos** (Teams,
   ready-made teams from the packs).

The pack brings everything it needs (also your project's skills the team reuses) and does not mix with other packs.

More technical detail: [Team architect](../features/team-architect.md).
