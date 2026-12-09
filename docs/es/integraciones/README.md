# Integraciones de los agentes

En opensoma → **Configuración → Integraciones** se conectan servicios externos para que los agentes los usen: leer
especificaciones de Notion, mirar errores en Sentry, publicar en redes sociales, mandar un mail, disparar un flujo
de n8n… Técnicamente cada una es un **servidor MCP** (Model Context Protocol), el estándar que entienden Claude Code,
Codex, Cursor, OpenCode, Kiro y GitHub Copilot.

Una integración se conecta **una sola vez en opensoma** y funciona igual en las seis herramientas, sea cual sea la del
rol (y también en su herramienta de respaldo). No hace falta conectarla de nuevo dentro de Cursor, Claude Code ni
ninguna otra: si un agente te pide que te autentiques ahí, mirá **Problemas comunes a todas** más abajo. Dos
excepciones: **Figma** inicia sesión desde cada herramienta (solo Claude Code, Cursor y Codex) y **Penpot** no funciona
con Codex ni Kiro. Las herramientas experimentales del catálogo reciben las integraciones solo si lo soportan: si no,
opensoma avisa al guardar el equipo.

Hay un documento por integración:

| Grupo | Integración | Cómo se conecta | Documento |
|---|---|---|---|
| Automatizaciones | n8n (flujos y webhooks) | Dirección del flujo + clave por flujo | [n8n.md](n8n.md) |
| Redes sociales | Buffer | Login | [buffer.md](buffer.md) |
| | Typefully | Login | [typefully.md](typefully.md) |
| | Zapier | Login | [zapier.md](zapier.md) |
| Google | (paso previo, una sola vez) | Cliente OAuth propio | [google-cliente-oauth.md](google-cliente-oauth.md) |
| | Gmail | Login con tu cliente | [gmail.md](gmail.md) |
| | Google Drive | Login con tu cliente | [google-drive.md](google-drive.md) |
| | Google Calendar | Login con tu cliente | [google-calendar.md](google-calendar.md) |
| | Google Docs | Login con tu cliente | [google-docs.md](google-docs.md) |
| | Google Sheets | Login con tu cliente | [google-sheets.md](google-sheets.md) |
| | Google Slides | Login con tu cliente | [google-slides.md](google-slides.md) |
| Desarrollo y documentación | Notion | Login | [notion.md](notion.md) |
| | Figma (diseño) | Login desde cada herramienta (Claude Code, Cursor o Codex) | [figma.md](figma.md) |
| | Penpot (diseño, gratis) | Clave (`PENPOT_MCP_KEY`) | [penpot.md](penpot.md) |
| | GRYDEX (diseño) | Login | [grydex.md](grydex.md) |
| | Notion (integración con token) | Token | [notion-integracion.md](notion-integracion.md) |
| | Linear | Login | [linear.md](linear.md) |
| | Jira y Confluence (Atlassian) | Login | [jira-confluence.md](jira-confluence.md) |
| | Sentry | Login | [sentry.md](sentry.md) |
| | GitHub | Token | [github.md](github.md) |
| | Playwright (navegador) | Nada (corre en tu PC; necesita Chrome) | [playwright.md](playwright.md) |
| | Context7 (documentación) | Nada (corre en tu PC) | [context7.md](context7.md) |
| | SonarQube (calidad del código, en tu PC) | Token (`SONAR_TOKEN`), con SonarQube en Docker | [sonarqube.md](sonarqube.md) |
| Cualquier otra | Una que no está en la lista (SonarQube, una herramienta interna…) | A mano: comando o dirección, y sus claves | [integracion-personalizada.md](integracion-personalizada.md) |

Para sumar el ícono de una integración nueva (o una integración nueva al catálogo):
[agregar-un-icono.md](agregar-un-icono.md).

---

## Cómo funciona, en general

### 1. Agregar y elegir quién la usa

1. opensoma → **Configuración → Integraciones** → **Agregar integración** → **Agregar** en la que quieras.
2. En su tarjeta, **¿Qué agentes la usan?**: tildá los roles. Algunas se tildan solas en los roles que suelen
   necesitarlas (por ejemplo Notion en el analista).
3. **Guardar** (arriba a la derecha). Recién ahí opensoma la configura en cada herramienta de los agentes.

> Dale cada integración **solo a los roles que la necesitan**. Las que escriben (mandar mails, publicar, disparar
> flujos) actúan de verdad en tu nombre. Si querés revisar antes, en **Equipos → Editar equipo → el rol** tildá
> **Pedir mi aprobación cuando este rol termine**.

### 2. Conectar: cinco formas

| Forma | Integraciones | Qué hacés |
|---|---|---|
| **Login** | Notion, GRYDEX, Linear, Jira/Confluence, Sentry, Buffer, Typefully, Zapier | **Conectar con …** → se abre el login del servicio en tu navegador → **Permitir** → volvés a opensoma y aparece **Conectado** solo. |
| **Login con tu cliente** | Gmail, Drive, Calendar, Docs, Sheets, Slides | Una sola vez creás tu cliente de Google ([google-cliente-oauth.md](google-cliente-oauth.md)), lo cargás, y después es como un login. |
| **Login en cada herramienta** | Figma | En **Cuenta** aparece una fila por herramienta (Claude Code, Cursor, Codex): **Conectar** en cada una → se abre su login en una consola y el navegador. |
| **Token** | GitHub, Notion (integración), Penpot | Creás un token en el servicio y lo pegás en la tarjeta → **Guardar**. |
| **Local** | Playwright, Context7, n8n | Corre en tu PC. No hay cuenta que conectar (n8n pide la dirección y clave de cada flujo). |

### 3. Probar

En la tarjeta, **Probar conexión** arranca la integración como lo haría un agente y muestra cuántas funciones
tiene (*Conectada: 12 funciones disponibles*). Si falla, muestra el motivo.

**Revisar que esté todo listo** (Sesiones → Nueva sesión) prueba de una vez todas las integraciones que usa el equipo.

### 4. Dónde queda cada cosa

| Qué | Dónde | ¿Va a git? |
|---|---|---|
| Qué integraciones tiene el equipo y qué roles las usan | `team.yaml` (sección `mcp:`) | No: opensoma lo deja fuera de git (es de tu PC). Para compartir el equipo usá **Equipos → Editar equipo → Exportar** |
| Acceso de las de login (se renueva solo) | `.opensoma/oauth/<nombre>.json` del proyecto | No |
| Tokens y claves (GitHub, Notion, Google, n8n) | **Claves**, cifradas con el almacén de tu sistema (tu usuario de Windows, el Llavero de macOS o el llavero de Linux), en `~/.opensoma/secrets.json` (en Windows, `%USERPROFILE%\.opensoma\secrets.json`) | No |
| Flujos de n8n | `.opensoma/flujos.json` del proyecto | No |
| Configuración que lee cada herramienta | Claude Code, Cursor, Codex y Copilot: se les pasa en cada paso (solo las integraciones de ese rol) · OpenCode: `opencode.json` · Kiro: dentro de cada agente (`.kiro/agents/`) · además `.mcp.json` y `.cursor/mcp.json` para cuando abrís la herramienta a mano | No |

Los valores de los tokens **nunca** se escriben en la configuración de los agentes: ahí va solo el nombre de la
variable (`${GITHUB_TOKEN}`) y opensoma la completa al lanzar cada agente.

### 5. Quitar una integración

- **Desconectar** (en las de login): borra el acceso guardado; la integración sigue en el equipo.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo y de la configuración de los agentes.
- El token o la clave quedan en **Claves**: borralos ahí si ya no los usás.

### Problemas comunes a todas

| Problema | Qué hacer |
|---|---|
| **Probar conexión** está gris | Hay cambios sin guardar: tocá **Guardar** primero. |
| "no está guardada en el equipo" | Agregaste la integración pero no guardaste. |
| La de login dice "venció" o "volvé a conectarla" | **Desconectar** → **Conectar** de nuevo. |
| Un agente no la usa | ¿Está tildado su rol? ¿Guardaste? Las integraciones se cargan al empezar la sesión: las sesiones que ya corrían no la ven. |
| "no instalado" al lado de un rol | Esa herramienta (Claude Code, Cursor…) no está instalada en la PC: el rol no va a poder trabajar. |
| El agente dice que la integración "requiere autenticación" (*needsAuth*) y te pide conectarla en Cursor | Nunca hace falta: el acceso lo pone opensoma. Pasaba cuando Cursor tenía instalado su propio plugin del mismo servicio (por ejemplo **Notion Workspace**): Cursor se quedaba con ese, que no tiene tu acceso. opensoma ya lo esquiva solo. Si te pasa, la sesión arrancó con una versión anterior: **Detener** y lanzarla de nuevo. |
| Claude Code dice "permiso no concedido" para una herramienta `mcp__…` | Pasaba en los roles de solo lectura (analista, revisor…). Corregido: la sesión tiene que arrancar de nuevo para tomarlo. |
| Funciona en un rol y no en otro | Cada rol recibe **solo** las integraciones tildadas para él. Tildalo en la tarjeta y **Guardar**. |
