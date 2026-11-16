# Context7 (documentation)

**What it does:** gives the agent the **up-to-date documentation** of libraries and frameworks (Spring, React, Next.js,
JUnit, Django…), with code examples for the version the project uses. It keeps the agent from inventing functions that
do not exist or using old APIs.

It is Upstash's server (Context7). It runs **on your PC** and queries the documentation over the internet. There is no
account to connect.

**What the agents use it for, for example:**

- The developer checks how the new version of a library is used before writing code.
- The tester looks up how a test is written with the project's JUnit version.
- The planner checks what a framework offers before proposing a solution.

| | |
|---|---|
| How it connects | Local, no account |
| Server | `npx -y @upstash/context7-mcp` (on your PC) |
| Name in `team.yaml` | `context7` |
| Ticked on its own in | The roles based on `feature-executor`, `test-generator` or `planner` |

**What you need:** Node.js (you already have it if you installed opensoma) and internet.

---

## 1. Connect

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **Context7 (documentación)** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).

Nothing else is needed.

## 2. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*. The first time it takes a while: `npx`
downloads it.

For the agent to use it, it is enough to ask for it in the order or in the role's rules:

> *"Antes de usar una librería, consultá su documentación con Context7."* (Before using a library, check its
> documentation with Context7.)

## 3. Careful

- The queries (the library's name and what the agent is looking for) go out to the internet, to the Context7 service.
  The project's code is **not** sent.
- Without an account, Context7 has a query limit. If a large team uses it a lot, Context7 offers a free API key with
  more room (context7.com): it is added in **Ver configuración técnica** (See technical configuration) on the card, as
  the variable `CONTEXT7_API_KEY` with the value `${CONTEXT7_API_KEY}`, and the value in **Claves** (Keys).

## 4. Remove

The card's **trash can** → **Guardar**.

## 5. Common problems

| Problem | What to do |
|---|---|
| It is slow or fails the first time | It is downloading; it needs internet. |
| It does not find a library | Try with the package's exact name (e.g. `spring-boot`, `next.js`). The company's internal libraries are not there. |
| "Rate limit" | The limit without an account was reached: wait or load an API key (section 3). |
