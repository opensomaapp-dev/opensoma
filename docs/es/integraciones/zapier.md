# Zapier (miles de apps)

**Qué hace:** le da al agente **acciones en miles de apps** a través de Zapier: Facebook, Instagram, LinkedIn, X,
YouTube, WhatsApp, Gmail, Google Sheets, Slack, Trello, HubSpot, Mercado Libre y muchas más. Vos elegís en Zapier
qué acciones puede usar.

Es la opción más amplia: sirve para apps que no tienen integración propia en opensoma. También conecta Gmail,
Drive, Calendar y Sheets **sin** crear el cliente de Google (ver [google-cliente-oauth.md](google-cliente-oauth.md)).

**Para qué la usan los agentes, por ejemplo:**

- Publicar en la página de Facebook o en LinkedIn de la empresa.
- Mandar un mensaje a un canal de Slack cuando termina una entrega.
- Agregar una fila a una planilla o un contacto al CRM.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Zapier |
| Servidor | `https://mcp.zapier.com/api/v1/connect` (oficial de Zapier) |
| Nombre en `team.yaml` | `zapier` |
| Acceso guardado en | `.opensoma/oauth/zapier.json` del proyecto (fuera de git) |

---

## 1. Antes: la cuenta de Zapier

1. Creá la cuenta en **https://zapier.com** (o entrá con la que tengas). El plan gratis tiene un límite de tareas
   por mes; cada acción que usa el agente cuenta. Mirá **zapier.com/pricing**.

## 2. Conectar en opensoma

1. opensoma → **Configuración → Integraciones** → **Redes sociales** → **Zapier** → **Agregar**.
2. **¿Qué agentes la usan?**: tildá los roles → **Guardar** (arriba).
3. **Conectar con Zapier (miles de apps)** → se abre Zapier en tu navegador → entrá → **Permitir**. Zapier arma
   solo el servidor para opensoma.
4. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).

## 3. Elegir las acciones (en Zapier)

El agente **solo puede usar las acciones que agregues** en Zapier:

1. Entrá a **https://mcp.zapier.com** y abrí el servidor que se creó al conectar.
2. **Add tool** (agregar herramienta) → elegí la app (ej. *LinkedIn*) y la acción (ej. *Create Share Update*).
3. Si es la primera vez con esa app, Zapier te pide conectar tu cuenta de la app (ej. iniciar sesión en LinkedIn).
4. En cada campo de la acción podés dejar que **lo complete el agente** o fijar un valor.
5. Repetí con cada acción que necesites.

## 4. Probar

**Probar conexión** en la tarjeta → *Conectada: N funciones disponibles* (una por acción que agregaste, más algunas
de Zapier). Si da 0 o muy pocas, faltó el paso 3.

## 5. Cuidado

- Las acciones son **reales**: publicar, mandar mensajes o cargar datos. Agregá solo las necesarias.
- Cada uso consume tareas de tu plan de Zapier.
- Activá **Pedir mi aprobación cuando este rol termine** en los roles que publican.

## 6. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. En mcp.zapier.com podés borrar el servidor y sus acciones.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 7. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| Conecta pero el agente no tiene acciones | Agregalas en **mcp.zapier.com** (paso 3). |
| Una acción falla con error de la app | La cuenta de esa app se desconectó en Zapier: reconectala en zapier.com → **Apps**. |
| "Task limit reached" | Se terminaron las tareas del mes de tu plan de Zapier. |
| Se desconecta | **Desconectar** → **Conectar** de nuevo. |
