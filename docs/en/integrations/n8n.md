# n8n (flows and webhooks)

Each n8n flow you connect is an **action** the agents can use: the agent fills in the data, opensoma calls the flow and
returns the answer to it. It works the same for Make, Zapier Webhooks or your company's API: any address that receives
an HTTP request.

> **Watch out:** the flow really runs. If it sends emails, loads data or publishes, the agent does it for real. Give the
> integration only to the roles that need it.

---

## 1. Prepare the flow in n8n

1. The flow starts with a **Webhook** node:
   - **HTTP Method:** POST (the usual). GET also works: the data goes in the address.
   - **Authentication:** **Header Auth** (recommended) or **Basic Auth**. In n8n's credential you put the header's name
     (e.g. `X-API-Key`) and a long value you make up: that value is the key you then load in opensoma.
   - **Respond:** **Using 'Respond to Webhook' Node** (or **When Last Node Finishes**). If it stays on *Immediately*,
     n8n answers before finishing and the agent does not receive the result.
2. At the end of the flow, a **Respond to Webhook** node with what you want to return (e.g.
   `{ "id": 1042, "estado": "creado" }`).
3. **Activate** the flow (top right, *Active*).
4. Copy the Webhook node's **Production URL**: it ends in `/webhook/…`.

> The **Test URL** (`/webhook-test/…`) only works while the flow is open in n8n with *Listen for test event*. It is
> useful to test from opensoma, but the agents have to use the production one. The panel warns you if you loaded the
> test one.

## 2. Connect it in opensoma

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Automatizaciones** (Automations) → **n8n
   (flujos y webhooks)** → **Agregar** (Add).
2. Tick the agents that can use it → **Guardar** (Save; at the top).
3. On the card, at the bottom: **Agregar flujo** (Add flow) and fill in:
   - **Nombre** (Name): e.g. *Alta de cliente* (New client). The identifier is built on its own; the agent sees the
     action as `flujo_alta_de_cliente`.
   - **Para qué sirve** (What it is for): tell it as you would to a new person, e.g. *"Creates the client in the CRM and
     returns its number. Use it when a new client has to be registered."* It is what the agent reads to decide when to
     use it.
   - **Conexión** (Connection): the method and the Production URL.
   - **Seguridad** (Security): the same type as in n8n. For *API key in a header*, the header's name (e.g. `X-API-Key`)
     and the value → **Guardar**. It is stored encrypted with your system's store: it does not go to git, to the flows
     file or to the agents' configuration.

## 3. What is sent to it (without writing JSON)

In **Lo que se le manda** (What is sent to it) you add one field for each piece of data:

| Column | What to put |
|---|---|
| Nombre (Name) | The exact name the flow expects (e.g. `email`). No spaces. |
| Tipo (Type) | Text, Number, Yes / no, Date, **List of…** (several values) or **Group of fields** (nested data). |
| Obligatorio (Required) | If the flow does not work without that data. The agent cannot call it if it is missing. |
| Qué es (What it is) | A sentence for the agent: *"The client's contact email"*. |
| Ejemplo (Example) | A sample value (it is used to test). |

On the right you see the JSON that will be sent.

**Shortcut — "Tengo un ejemplo" (I have an example):** if whoever built the flow gave you an example JSON, paste it and
the fields build themselves. Then fill in **Qué es** in each one.

## 4. What it returns

1. In **Probar el flujo** (Test the flow) example data built with your fields appears. Change it if you want and click
   **Probar con estos datos** (Test with this data). The flow is really called: use test data.
2. If it answers well, click **Usar esta respuesta como modelo** (Use this answer as a model): the fields of **Lo que
   devuelve** (What it returns) are built.
3. Fill in **Qué es** in each field of the answer. The agent reads it to understand what the flow answered.
4. **Guardar flujos** (Save flows).

You can connect as many flows as you want: each with its address, its key and its fields.

## 5. Check

- **Probar conexión** (Test connection; at the top of the card) has to say *Conectada: N funciones disponibles* (one
  per flow).
- In the next session, the agents with the integration ticked see the `flujo_…` actions.

The flows stay in the project's `.opensoma/flujos.json` (outside git). The keys, in Keys.

## 6. Common problems

| Problem | What to do |
|---|---|
| HTTP 404 with `/webhook-test/` | It is the test address: in n8n click *Listen for test event*, or use the Production URL with the flow active. |
| HTTP 404 with `/webhook/` | The flow is not **active**, or the method does not match (POST vs GET). |
| HTTP 401 / 403 | The key or the header's name do not match the Webhook node's credential. |
| It answers but empty or `{"message":"Workflow was started"}` | The Webhook is on *Respond: Immediately*. Change it to *Using 'Respond to Webhook' Node*. |
| "no respondió en 120 segundos" (it did not answer in 120 seconds) | The flow is slow: raise **Esperar la respuesta hasta** (Wait for the answer up to; maximum 600). |
| "Falta la clave del flujo" (The flow's key is missing) | Load the key in the flow's **Seguridad** section. |
| The agent does not see the actions | Did you tick the agent on the card and click **Guardar**? Did you save the flows? |
