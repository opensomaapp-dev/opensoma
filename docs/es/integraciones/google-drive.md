# Google Drive

**Qué hace:** Buscar y leer archivos de Drive (Docs, Sheets, PDF, imágenes…) y subir archivos nuevos.

Es el servidor oficial de Google (`https://drivemcp.googleapis.com/mcp/v1`), en *Developer Preview*. Se conecta con
tu cuenta de Google usando **tu cliente OAuth**, que se crea una sola vez para todas las integraciones de Google.

**Para qué la usan los agentes, por ejemplo:**

- Leer la especificación, el contrato o el pliego que está en Drive.
- Subir el informe o la entrega final a una carpeta compartida.
- Buscar la última versión de un documento por su nombre.

| | |
|---|---|
| Forma de conexión | Login con tu cliente de Google |
| Nombre en `team.yaml` | `google-drive` |
| Acceso guardado en | `.opensoma/oauth/google-drive.json` del proyecto (fuera de git) |
| Claves que usa | `GOOGLE_OAUTH_CLIENT_ID` y `GOOGLE_OAUTH_CLIENT_SECRET` (en Claves, compartidas por todas las de Google) |

---

## 1. Antes (una sola vez)

Seguí [google-cliente-oauth.md](google-cliente-oauth.md). Para esta integración, en ese documento:

- **Paso 2:** habilitá **Google Drive API** y **Drive MCP API** (`drivemcp.googleapis.com`).
- **Paso 3.5:** agregá estos permisos:

```
https://www.googleapis.com/auth/drive.readonly
https://www.googleapis.com/auth/drive.file
```

Qué permite cada uno:

- `drive.readonly`: leer todos los archivos a los que tiene acceso la cuenta.
- `drive.file`: crear archivos y modificar **solo los que creó** opensoma.

## 2. Conectar

1. opensoma → **Configuración → Integraciones** → **Google** → **Google Drive** → **Agregar**.
2. **¿Qué agentes la usan?**: tildá los roles que la necesitan → **Guardar** (arriba).
3. Si es la primera de Google, en **Cuenta** cargá el **ID de cliente** y el **Secreto del cliente** (ver el
   documento del cliente, paso 5). Si ya los cargaste para otra, aparecen con ✓.
4. **Conectar con Google Drive** → se abre Google en tu navegador → elegí la cuenta → **Continuar** → tildá
   los permisos → **Continuar**. Con público *Externo*, Google avisa que no verificó la app: **Continuar** (es la tuya).
5. El navegador muestra *google-drive quedó conectado*. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).

## 3. Probar

En la tarjeta, **Probar conexión** → *Conectada: N funciones disponibles*.


## 4. Cuidado

`drive.readonly` deja leer **todo** el Drive de la cuenta. Si eso es mucho, usá una cuenta de Google aparte para los agentes y compartile solo las carpetas que necesitan.

## 5. Desconectar o quitar

- **Desconectar** en la tarjeta: borra el acceso guardado. Para revocarlo también del lado de Google:
  **myaccount.google.com → Seguridad → Apps de terceros con acceso a la cuenta → opensoma → Quitar acceso**.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| **redirect_uri_mismatch**, **access_denied**, puerto ocupado | Ver los problemas de [google-cliente-oauth.md](google-cliente-oauth.md). |
| Google rechaza el acceso a Drive MCP API | Falta habilitar `drivemcp.googleapis.com` en el proyecto de Google Cloud, o anotarte en el Developer Preview Program. |
| El agente dice que no tiene permiso para algo | Falta ese permiso en la pantalla de consentimiento (paso 3.5 del cliente). Agregalo, **Desconectar** y **Conectar** de nuevo. |
| Pide conectarse de nuevo cada hora | Google no entregó el acceso renovable: **Desconectar** y **Conectar** de nuevo (opensoma lo pide con `access_type=offline`). |
