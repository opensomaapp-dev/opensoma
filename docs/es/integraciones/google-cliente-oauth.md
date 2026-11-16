# Google: crear tu cliente OAuth (una sola vez)

Gmail, Drive, Calendar, Docs, Sheets y Slides usan los **servidores oficiales de Google Workspace**. Google no
deja que una app se registre sola: cada persona o empresa crea su propio **cliente OAuth** en Google Cloud y se lo
da a opensoma. Es gratis, lleva unos 15 minutos y se hace **una sola vez** para todas las integraciones de Google.

Después de esto, cada integración de Google se conecta con un login normal: ver [gmail.md](gmail.md),
[google-drive.md](google-drive.md), [google-calendar.md](google-calendar.md), [google-docs.md](google-docs.md),
[google-sheets.md](google-sheets.md) y [google-slides.md](google-slides.md).

> **Vista previa:** Google los publica como *Developer Preview*. Según su documentación hay que estar anotado en el
> **Google Workspace Developer Preview Program** (developers.google.com/workspace/preview). Si Google rechaza la
> conexión con un error de acceso, ese es el motivo. Mientras tanto, [Zapier](zapier.md) también conecta Gmail,
> Drive, Calendar y Sheets sin este paso.

**Qué necesitás:** una cuenta de Google (personal o de Google Workspace) y entrar a la consola de Google Cloud con
esa cuenta. No hace falta tarjeta.

---

## 1. Crear el proyecto

1. Entrá a **https://console.cloud.google.com** con la cuenta de Google que van a usar los agentes.
2. Arriba, en el selector de proyectos: **Proyecto nuevo** → nombre `opensoma` → **Crear**. Dejalo elegido.

## 2. Activar las APIs y los servicios MCP

En **APIs y servicios → Biblioteca**, buscá y tocá **Habilitar** en las de cada integración que vayas a usar:

| Integración | API | Servicio MCP |
|---|---|---|
| Gmail | Gmail API | Gmail MCP API (`gmailmcp.googleapis.com`) |
| Drive | Google Drive API | Drive MCP API (`drivemcp.googleapis.com`) |
| Calendar | Google Calendar API | Calendar MCP API (`calendarmcp.googleapis.com`) |
| Docs | Google Docs API | Docs MCP API (`docsmcp.googleapis.com`) |
| Sheets | Google Sheets API | Sheets MCP API (`sheetsmcp.googleapis.com`) |
| Slides | Google Slides API | Slides MCP API (`slidesmcp.googleapis.com`) |

Con el **gcloud CLI** instalado se hace todo de una vez. Cambiá `TU_PROYECTO` por el ID del proyecto:

```powershell
gcloud services enable gmail.googleapis.com drive.googleapis.com calendar-json.googleapis.com docs.googleapis.com sheets.googleapis.com slides.googleapis.com gmailmcp.googleapis.com drivemcp.googleapis.com calendarmcp.googleapis.com docsmcp.googleapis.com sheetsmcp.googleapis.com slidesmcp.googleapis.com --project=TU_PROYECTO
```

## 3. Pantalla de consentimiento

Menú → **Google Auth Platform** → **Branding** → **Comenzar**:

1. **Nombre de la app:** `opensoma`. **Correo de asistencia:** tu email.
2. **Público:** **Interno** si tu cuenta es de una empresa con Google Workspace. Si no aparece, elegí **Externo**.
3. **Información de contacto:** tu email → aceptá la política → **Crear**.
4. Si elegiste **Externo**: **Público** → **Usuarios de prueba** → **Agregar usuarios** → tu email (y el de quien
   más vaya a conectar) → **Guardar**.
5. **Acceso a los datos** → **Agregar o quitar permisos** → abajo, en **Agregar permisos manualmente**, pegá (uno
   por línea) los de las integraciones que vas a usar → **Agregar a la tabla** → **Actualizar** → **Guardar**.
   La lista de permisos de cada una está en su documento; todos juntos:

```
https://www.googleapis.com/auth/gmail.readonly
https://www.googleapis.com/auth/gmail.compose
https://www.googleapis.com/auth/drive.readonly
https://www.googleapis.com/auth/drive.file
https://www.googleapis.com/auth/calendar.calendarlist.readonly
https://www.googleapis.com/auth/calendar.events.freebusy
https://www.googleapis.com/auth/calendar.events
https://www.googleapis.com/auth/documents.readonly
https://www.googleapis.com/auth/documents
https://www.googleapis.com/auth/spreadsheets.readonly
https://www.googleapis.com/auth/spreadsheets
https://www.googleapis.com/auth/presentations.readonly
https://www.googleapis.com/auth/presentations
```

## 4. Crear el cliente

**Google Auth Platform** → **Clientes** → **Crear cliente**:

1. **Tipo de aplicación:** **Aplicación web**. **Nombre:** `opensoma`.
2. **URI de redireccionamiento autorizados** → **Agregar URI** → pegá **exactamente**:

   ```
   http://127.0.0.1:47821/callback
   ```

   Es la dirección de tu PC donde opensoma recibe la respuesta de Google. Solo escucha mientras dura un login.
3. Tildá **Usar este cliente para un agente con IA** (*Use this client for an AI-powered agent*). Drive y Calendar
   lo exigen.
4. **Crear**. Aparecen el **ID de cliente** y el **secreto del cliente**. Dejá esa ventana abierta.

## 5. Cargar el cliente en opensoma

1. opensoma → **Configuración → Integraciones** → **Google** → **Agregar** en cualquiera (por ejemplo Gmail) →
   **Guardar**.
2. En la tarjeta, sección **Cuenta**:
   - **ID de cliente** (`GOOGLE_OAUTH_CLIENT_ID`): pegá el ID → **Guardar**.
   - **Secreto del cliente** (`GOOGLE_OAUTH_CLIENT_SECRET`): pegá el secreto → **Guardar**.

Se guardan cifrados en **Claves** (con el almacén de tu sistema): no van a git, ni a `team.yaml`, ni a la
configuración de los agentes. Sirven para todas las integraciones de Google y todos tus proyectos: no se vuelven a
pedir.

Listo: seguí con **Conectar con …** en el documento de cada integración.

---

## Cómo funciona por dentro

- Al tocar **Conectar**, opensoma abre `accounts.google.com` con tu cliente, los permisos de esa integración y
  `access_type=offline` (para que Google entregue un acceso que se renueva solo).
- Mientras dura el login (hasta 15 minutos), opensoma escucha en `http://127.0.0.1:47821/callback`. Google vuelve
  ahí, opensoma canjea el código y deja de escuchar.
- El acceso queda en `.opensoma/oauth/<integración>.json` del proyecto (fuera de git). El **secreto** del cliente no
  se copia ahí: se lee de Claves cada vez que hay que renovar el acceso.

## Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| Google dice **redirect_uri_mismatch** | La URI del cliente no es exactamente `http://127.0.0.1:47821/callback` (sin barra al final, con `127.0.0.1` y no `localhost`). Corregila en Google Auth Platform → Clientes y esperá 5 minutos. |
| Google dice **access_denied** o "la app no está disponible" | Con público Externo, tu email tiene que estar en **Usuarios de prueba** (paso 3.4). |
| "Google no verificó esta app" | Es tu propia app en modo prueba: **Continuar**. |
| Google rechaza el acceso al servidor MCP | Falta habilitar el servicio MCP de esa integración (paso 2) o anotarte en el Developer Preview Program. |
| "El puerto 47821 de la PC está ocupado" | Quedó un login a medias: esperá 15 minutos o reiniciá opensoma. |
| "Para conectar Google primero cargá GOOGLE_OAUTH_CLIENT_ID…" | Falta el paso 5. |
| Se desconecta después de un tiempo | Desconectá y conectá de nuevo. Si pasa siempre, revisá que el secreto en Claves sea el del mismo cliente (si lo regeneraste en Google, cargá el nuevo). |
