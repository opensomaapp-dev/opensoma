# Notion

**Qué hace:** buscar, leer y escribir páginas y bases de datos de Notion: especificaciones, requisitos,
documentación, actas.

Es el servidor oficial de Notion. Se conecta con **tu cuenta** (login): el agente ve lo mismo que vos en el
workspace que elijas. Si preferís darle acceso solo a algunas páginas, usá
[Notion (integración con token)](notion-integracion.md).

**Para qué la usan los agentes, por ejemplo:**

- El analista lee la especificación de Notion antes de armar las tareas (en **Sesiones → Nueva sesión**, elegí
  *Especificación: Notion* y pegá el link de la página).
- Escribir la documentación de lo que se entregó en una página nueva.
- Buscar en la wiki de la empresa cómo se hace algo.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Notion |
| Servidor | `https://mcp.notion.com/mcp` (oficial de Notion) |
| Nombre en `team.yaml` | `notion` |
| Se tilda sola en | Los roles con base `functional-analyst` o `tech-lead` |
| Acceso guardado en | `.opensoma/oauth/notion.json` del proyecto (fuera de git) |

---

## 1. Conectar

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Notion** → **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. **Conectar con Notion** → se abre Notion en tu navegador → entrá → elegí el **workspace** → **Permitir**.
4. El navegador muestra *Notion quedó conectada*. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).


## 2. Probar

**Probar conexión** → *Conectada: N funciones disponibles*.

Orden para probar:

> *"Buscá en Notion la página <nombre> y resumime qué pide."*

## 3. Cuidado

- El agente tiene **tus mismos permisos** en el workspace: puede leer todo lo que vos ves y editar lo que vos podés
  editar. Si eso es mucho, usá la [integración con token](notion-integracion.md), que solo ve las páginas que le
  compartas.
- Notion guarda el historial de cada página (… → **Historial de la página**) por si hay que volver atrás.

## 4. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. Para revocarlo en Notion: **Configuración → Conexiones**
  (*My connections*) → quitá la conexión.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| No encuentra una página | ¿Está en el workspace que elegiste al conectar? ¿Tenés acceso vos? Si es de otro workspace, desconectá y conectá eligiendo ese. |
| "El acceso venció" | **Desconectar** → **Conectar** de nuevo. |
| El agente dice "requiere autenticación" / *needsAuth* aunque la tarjeta dice **Conectado** | Con el plugin **Notion Workspace** instalado en Cursor, Cursor usaba ese (sin tu acceso) en vez del de opensoma. Ya está resuelto: opensoma le pasa a Cursor una dirección distinta. Si la sesión arrancó antes de actualizar, **Detener** y lanzarla de nuevo. No hace falta desinstalar el plugin. |
| Claude Code dice "permiso no concedido para `mcp__notion__…`" | Le pasaba a los roles de solo lectura (el analista). Corregido: lanzá la sesión de nuevo. |
| La empresa bloquea conexiones externas | El admin de Notion puede restringir integraciones: pedile que habilite la de Notion MCP, o usá la [integración con token](notion-integracion.md). |
