# Notion (integración con token)

**Qué hace:** lo mismo que [Notion](notion.md) (leer y escribir páginas y bases de datos), pero con una
**integración interna** del workspace en vez de tu cuenta. El agente **solo ve las páginas que compartas** con esa
integración.

Usala cuando:

- No querés que el agente vea todo lo que vos ves.
- La empresa no permite conectar cuentas personales.
- Querés que funcione aunque cambie quién usa la PC.

| | |
|---|---|
| Forma de conexión | Token (secreto de la integración) |
| Servidor | Local en tu PC: `npx -y @notionhq/notion-mcp-server` (oficial de Notion) |
| Nombre en `team.yaml` | `notion-integracion` |
| Clave | `NOTION_TOKEN` (en Claves, cifrada) |
| Se tilda sola en | Los roles con base `functional-analyst` o `tech-lead` |

**Qué necesitás:** ser **administrador** del workspace de Notion (para crear la integración) y Node.js (ya lo tenés
si instalaste opensoma).

---

## 1. Crear la integración en Notion

1. Entrá a **https://www.notion.so/profile/integrations** → **Nueva integración**.
2. **Nombre:** `opensoma`. **Workspace:** el de la empresa. **Tipo:** **Interna**. → **Guardar**.
3. En **Capacidades**, dejá *Leer contenido*; sumá *Actualizar* e *Insertar contenido* si el agente tiene que escribir.
4. Copiá el **Secreto de integración interna** (empieza con `ntn_` o `secret_`).

## 2. Compartirle las páginas

La integración no ve nada hasta que le compartas páginas. En **cada página** (o en la página madre, y se heredan
las de adentro):

**…** (arriba a la derecha) → **Conexiones** → **Agregar conexión** → `opensoma`.

## 3. Conectar en opensoma

1. Esta integración **no está en la lista para sumar**: ahí está solo **Notion** (la de login), para que no se elija
   la del token por error. Se suma a mano, como una [integración personalizada](integracion-personalizada.md):
   opensoma → **Configuración → Integraciones** → **Otra integración (MCP)** → **Personalizada**, con nombre
   `notion-integracion`, tipo **Local (comando)**, comando `npx`, argumentos `-y @notionhq/notion-mcp-server` y la
   variable `NOTION_TOKEN` con el valor `${NOTION_TOKEN}`. Con ese nombre opensoma la reconoce (título, ícono, ayuda
   de la clave y prueba). Un proyecto que ya la tenía la sigue viendo igual.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. En **Credenciales**, `NOTION_TOKEN`: pegá el secreto → **Guardar**. Queda cifrado en Claves: no va a git ni a la
   configuración de los agentes.

## 4. Probar

**Probar conexión** → *Conectada: N funciones disponibles*. opensoma además verifica el token con la función
`API-get-self`: si el token no sirve, lo dice ahí.

La primera vez tarda un poco más: `npx` descarga el servidor de Notion.

## 5. Desconectar o quitar

- Para cortar el acceso: en Notion, **notion.so/profile/integrations** → `opensoma` → borrala o regenerá el secreto.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo. Borrá `NOTION_TOKEN` en **Claves** si no lo usás más.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| No encuentra una página | No está compartida con la integración (paso 2). |
| **Probar conexión** dice token inválido (401) | Copiaste mal el secreto o se regeneró: pegalo de nuevo en la tarjeta. |
| No puede escribir | Faltan las capacidades *Actualizar* / *Insertar contenido* en la integración (paso 1.3). |
| Tarda mucho la primera vez | `npx` está descargando el servidor; necesita internet. |
