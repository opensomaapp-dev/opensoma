# Gmail

**Qué hace:** Buscar y leer los mails de la cuenta conectada, y escribir borradores y respuestas.

Es el servidor oficial de Google (`https://gmailmcp.googleapis.com/mcp/v1`), en *Developer Preview*. Se conecta con
tu cuenta de Google usando **tu cliente OAuth**, que se crea una sola vez para todas las integraciones de Google.

**Para qué la usan los agentes, por ejemplo:**

- Leer los pedidos que llegan por mail y convertirlos en tareas.
- Preparar el borrador de una respuesta a un cliente para que vos lo revises y lo mandes.
- Buscar un mail viejo con un dato que falta (un presupuesto, una dirección).

| | |
|---|---|
| Forma de conexión | Login con tu cliente de Google |
| Nombre en `team.yaml` | `gmail` |
| Acceso guardado en | `.opensoma/oauth/gmail.json` del proyecto (fuera de git) |
| Claves que usa | `GOOGLE_OAUTH_CLIENT_ID` y `GOOGLE_OAUTH_CLIENT_SECRET` (en Claves, compartidas por todas las de Google) |

---

## 1. Antes (una sola vez)

Seguí [google-cliente-oauth.md](google-cliente-oauth.md). Para esta integración, en ese documento:

- **Paso 2:** habilitá **Gmail API** y **Gmail MCP API** (`gmailmcp.googleapis.com`).
- **Paso 3.5:** agregá estos permisos:

```
https://www.googleapis.com/auth/gmail.readonly
https://www.googleapis.com/auth/gmail.compose
```

Qué permite cada uno:

- `gmail.readonly`: leer los mails y sus adjuntos.
- `gmail.compose`: crear borradores y mandar mails.

## 2. Conectar

1. opensoma → **Configuración → Integraciones** → **Google** → **Gmail** → **Agregar**.
2. **¿Qué agentes la usan?**: tildá los roles que la necesitan → **Guardar** (arriba).
3. Si es la primera de Google, en **Cuenta** cargá el **ID de cliente** y el **Secreto del cliente** (ver el
   documento del cliente, paso 5). Si ya los cargaste para otra, aparecen con ✓.
4. **Conectar con Gmail** → se abre Google en tu navegador → elegí la cuenta → **Continuar** → tildá
   los permisos → **Continuar**. Con público *Externo*, Google avisa que no verificó la app: **Continuar** (es la tuya).
5. El navegador muestra *gmail quedó conectado*. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).

## 3. Probar

En la tarjeta, **Probar conexión** → *Conectada: N funciones disponibles*.


## 4. Cuidado

Con `gmail.compose` el agente **puede mandar mails** en tu nombre. Si preferís que solo deje borradores, pedíselo en la orden y activá la aprobación del rol.

## 5. Desconectar o quitar

- **Desconectar** en la tarjeta: borra el acceso guardado. Para revocarlo también del lado de Google:
  **myaccount.google.com → Seguridad → Apps de terceros con acceso a la cuenta → opensoma → Quitar acceso**.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| **redirect_uri_mismatch**, **access_denied**, puerto ocupado | Ver los problemas de [google-cliente-oauth.md](google-cliente-oauth.md). |
| Google rechaza el acceso a Gmail MCP API | Falta habilitar `gmailmcp.googleapis.com` en el proyecto de Google Cloud, o anotarte en el Developer Preview Program. |
| El agente dice que no tiene permiso para algo | Falta ese permiso en la pantalla de consentimiento (paso 3.5 del cliente). Agregalo, **Desconectar** y **Conectar** de nuevo. |
| Pide conectarse de nuevo cada hora | Google no entregó el acceso renovable: **Desconectar** y **Conectar** de nuevo (opensoma lo pide con `access_type=offline`). |
