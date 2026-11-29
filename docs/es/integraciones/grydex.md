# GRYDEX

**Qué hace:** diseñar en GRYDEX y programar desde sus diseños.

GRYDEX es una herramienta de diseño (como Figma) con su propio servidor MCP. Se conecta con **tu cuenta** (login,
sin copiar tokens): el agente trabaja con tu usuario y ve tus proyectos.

**Para qué la usan los agentes, por ejemplo:**

- **UX**: crear el proyecto, una página por pantalla, el estilo (colores con claro y oscuro, fuentes), el
  encabezado, el pie y el panel lateral; importar tokens de Penpot o Figma.
- **Revisión de diseño**: leer cada página y sacar capturas en computadora, tablet y celular.
- **Front**: leer el diseño (`get_design`), sus variables para Tailwind (`get_variable_defs`) y un código React +
  Tailwind de partida (`get_code`), y comparar la pantalla programada con la captura.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de GRYDEX |
| Servidor | `https://margarita-cusp-resident.ngrok-free.dev/mcp` (GRYDEX publicado con ngrok) |
| Nombre en `team.yaml` | `grydex` |
| Se tilda sola en | Los roles de diseño UX y de front (como Figma y Penpot) |
| Acceso guardado en | `.opensoma/oauth/grydex.json` del proyecto (fuera de git) |

---

## 1. Conectar

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **GRYDEX** → **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. **Conectar con GRYDEX** → se abre GRYDEX en tu navegador → entrá con tu cuenta → **Permitir**.
4. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).

GRYDEX tiene que estar corriendo y publicado en esa dirección mientras trabaja el equipo.

## 2. Probar

**Probar conexión** → *Conectada: N funciones disponibles* (prueba con `list_projects`, sin tocar ningún diseño).
Orden para probar:

> *"Listá mis proyectos de GRYDEX y decime qué páginas tiene el primero."*

## 3. Cuidado

- El agente crea y cambia diseños con **tu usuario**. Indicá en la orden qué proyecto puede tocar.
- Los roles que solo revisan o programan tienen que leer, no diseñar: decilo en sus instrucciones.

## 4. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. En GRYDEX: **Configuración → MCP → Accesos** para
  revocarlo.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| Al conectar no se abre GRYDEX, o falla enseguida | GRYDEX anuncia en su login una dirección local (`http://localhost:3333`) en vez de la pública. Hay que configurar GRYDEX para que su OAuth (`/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server` y el encabezado `WWW-Authenticate`) use `https://margarita-cusp-resident.ngrok-free.dev`. |
| No responde | ¿Está corriendo GRYDEX y su túnel de ngrok? Abrí la dirección en el navegador. |
| "El acceso venció" | **Desconectar** → **Conectar** de nuevo. |
