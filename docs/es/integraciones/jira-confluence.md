# Jira y Confluence (Atlassian)

**Qué hace:** leer y gestionar tickets de **Jira** y páginas de **Confluence**.

Es el servidor remoto oficial de Atlassian. Se conecta con **tu cuenta de Atlassian** (login): el agente ve los
proyectos y espacios a los que vos tenés acceso. Funciona con **Atlassian Cloud** (sitios `tuempresa.atlassian.net`).

**Para qué la usan los agentes, por ejemplo:**

- Leer el ticket de Jira con la historia de usuario y sus criterios de aceptación.
- Leer la especificación o la arquitectura en Confluence.
- Comentar en el ticket qué se hizo, o documentar la entrega en una página de Confluence.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Atlassian |
| Servidor | `https://mcp.atlassian.com/v1/mcp` (oficial de Atlassian) |
| Nombre en `team.yaml` | `atlassian` |
| Se tilda sola en | Los roles con base `functional-analyst` o `tech-lead` |
| Acceso guardado en | `.opensoma/oauth/atlassian.json` del proyecto (fuera de git) |

---

## 1. Conectar

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Jira y Confluence** → **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. **Conectar con Jira y Confluence** → se abre Atlassian en tu navegador → entrá → elegí el **sitio**
   (`tuempresa.atlassian.net`) → **Aceptar**.
4. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).


## 2. Probar

**Probar conexión** → *Conectada: N funciones disponibles*. Orden para probar:

> *"Leé el ticket PROJ-42 de Jira y la página de Confluence que menciona, y resumime qué hay que hacer."*

## 3. Cuidado

- El agente actúa con **tu usuario**: comentarios, cambios de estado y páginas nuevas aparecen a tu nombre.
- Respeta tus permisos: no ve ni edita nada que vos no puedas.

## 4. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. En Atlassian: **id.atlassian.com → Seguridad / Apps
  conectadas** para revocarlo.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| El login dice que tu organización no lo permite | El administrador de Atlassian de la empresa tiene que habilitar el acceso del servidor MCP de Atlassian (Rovo) para el sitio. |
| No encuentra un proyecto o espacio | Elegiste otro sitio al conectar, o no tenés permiso. |
| Jira / Confluence **Data Center** (instalado en servidores propios) | Este servidor es solo para Atlassian Cloud. Para Data Center hace falta otro servidor MCP (se agrega como **Personalizada**). |
| "El acceso venció" | **Desconectar** → **Conectar** de nuevo. |
