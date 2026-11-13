# Dispatcher: whose turn each request is

When you ask for a change on what the team did (comments in the **Código** (Code) editor, in the **Revisor** (Reviewer)
or from the **phone**), opensoma does not always send it to the same role nor makes everything go through the full
route. The **default AI** (the one you choose on opensoma's home) reads your request and the team, and decides **the
route**: which roles take part and in what order.

| Request | Route it chooses (real examples with a backend team) |
|--------|------------------------------------------------------|
| "Agregá javadoc a este método" (Add javadoc to this method) | `documentador` |
| "Validá que el email no esté repetido; si está, devolvé 409" (Validate the email is not repeated; if it is, return 409) | `dev-backend → tester → reviewer` |
| "Explicá en el README cómo levantarlo con docker compose" (Explain in the README how to start it with docker compose) | `documentador` |

## It works with any team

There are no rules per kind of work or per language. The AI decides **only with what the team says about itself**:
each role's description, its stage, whether it can modify or only reviews, and the flow. That is why it works the same
for a software team, a legal one ("translate the brief" → `traductor`) or a marketing one.

> **Tip:** if a request goes to a role you did not expect, improve the roles' **description** in the team. Example:
> with the documenter described as "README, API and user guide", a javadoc went to the dev. When it was changed to
> "README, API, user guide and code documentation (javadoc, comments)", it went to the documenter.

## What you see before sending (Code)

When you click **Enviar al equipo** (Send to the team), "A quién le toca" (Whose turn it is) appears: for each file, who
**makes** the change (the first one) and who **reviews** it, with the reason. You can remove or add roles. **Enviar sin
esperar** (Send without waiting) sends it now and the team decides when it starts. From the Reviewer and the phone there
is no need to wait: the engine decides when the task starts.

## What is guaranteed

- **Only the team's roles**, and the first one has to be able to modify the work.
- **The project's verification always runs** (if the team has one). What is skipped are roles, never the verification.
- **Closing and delivery repeat on their own** after any change (there is no need to ask for them).
- **Final check:** if the AI chose the route, with the work done it asks it again whether that was enough. If whoever
  made the change went beyond what was asked (for example, it was documenting and changed logic), the missing roles are
  added before integrating.
- **If your choice is different, yours wins** (without the check).
- **If the AI does not answer or proposes something useless**, the task follows the usual full route.
- Within the route, whoever reviews can **send the work back** to whoever did it, as in the normal route.

## Where it is seen

- **Live session:** the event "TASK-N: documentador" with its reason, and on the team's board an **Ahora** (Now) strip
  with what opensoma does without an agent (decide whose turn it is, prepare the working copy, integrate, verify).
- **Board:** the task carries the label `ruta:documentador` (or `despachar` while it waits for the decision).
- **Observability:** the dispatcher's queries are counted as **Despacho de pedidos** (Request dispatch; and inside each
  session, as the role `despachador`).

Technical detail: [architecture · session engine](../architecture/02-session-engine.md#dispatcher-the-persons-requests).
