# Sentry

**Qué hace:** consultar los errores y el rendimiento de tu aplicación en producción, para que el agente corrija con
datos reales (el error exacto, el stack trace, cuántos usuarios afecta).

Es el servidor oficial de Sentry. Se conecta con **tu cuenta** (login).

**Para qué la usan los agentes, por ejemplo:**

- "Corregí el error más frecuente de esta semana": el agente busca el issue en Sentry, lee el stack trace y arregla
  el código.
- El revisor confirma que un error dejó de aparecer después del cambio.
- Analizar un endpoint lento con los datos de rendimiento.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Sentry |
| Servidor | `https://mcp.sentry.dev/mcp` (oficial de Sentry) |
| Nombre en `team.yaml` | `sentry` |
| Se tilda sola en | Los roles con base `feature-executor` o `code-reviewer` |
| Acceso guardado en | `.opensoma/oauth/sentry.json` del proyecto (fuera de git) |

---

## 1. Conectar

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Sentry** → **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. **Conectar con Sentry** → se abre Sentry en tu navegador → entrá → elegí la **organización** → **Aprobar**.
4. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).


## 2. Probar

**Probar conexión** → *Conectada: N funciones disponibles*. Orden para probar:

> *"Buscá en Sentry el error más frecuente del proyecto <nombre> de los últimos 7 días y explicame la causa."*

## 3. Cuidado

- Los errores pueden incluir **datos de usuarios** (emails, IDs, parámetros de pedidos). El agente los lee para
  trabajar; tenelo en cuenta según las políticas de datos de la empresa.
- El agente puede resolver o comentar issues de Sentry con tu usuario.

## 4. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. En Sentry: **User Settings → Authorized Applications**
  para revocarlo.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| No ve un proyecto | Elegiste otra organización al conectar, o no sos miembro de ese equipo en Sentry. |
| Sentry instalado en servidores propios (self-hosted) | Este servidor es para sentry.io. Para self-hosted hace falta el servidor MCP de Sentry local con un token (se agrega como **Personalizada**). |
| "El acceso venció" | **Desconectar** → **Conectar** de nuevo. |
