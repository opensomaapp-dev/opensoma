# Linear

**Qué hace:** leer y gestionar issues, proyectos y ciclos de Linear.

Es el servidor oficial de Linear. Se conecta con **tu cuenta** (login): el agente ve los equipos y proyectos a los
que vos tenés acceso.

**Para qué la usan los agentes, por ejemplo:**

- Leer el issue con lo que hay que construir y sus comentarios.
- Comentar en el issue qué se hizo y dejarlo listo para revisión.
- Crear issues para lo que quedó pendiente.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Linear |
| Servidor | `https://mcp.linear.app/mcp` (oficial de Linear) |
| Nombre en `team.yaml` | `linear` |
| Se tilda sola en | Los roles con base `functional-analyst` o `tech-lead` |
| Acceso guardado en | `.opensoma/oauth/linear.json` del proyecto (fuera de git) |

---

## 1. Conectar

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Linear** → **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. **Conectar con Linear** → se abre Linear en tu navegador → entrá → elegí el workspace → **Autorizar**.
4. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).


## 2. Probar

**Probar conexión** → *Conectada: N funciones disponibles*. Orden para probar:

> *"Leé el issue ENG-123 de Linear y armá las tareas para implementarlo."*

## 3. Cuidado

- El agente puede crear, editar y comentar issues con **tu usuario**: los cambios aparecen a tu nombre.
- Indicá en la orden qué puede tocar (por ejemplo, "solo comentá, no cambies estados").

## 4. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. En Linear: **Settings → Account → Security & access** (o
  *Authorized applications*) para revocarlo.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| No encuentra un issue | ¿Es de un equipo de Linear al que tenés acceso? ¿Del workspace que elegiste al conectar? |
| "El acceso venció" | **Desconectar** → **Conectar** de nuevo. |
