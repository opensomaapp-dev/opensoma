# Figma

Para que los agentes **diseñen en Figma** (equipo de UX/UI) y **lean esos diseños para construirlos** (equipo de
front web o mobile). Usa el servidor MCP oficial de Figma (`https://mcp.figma.com/mcp`), que se conecta con tu cuenta.

| Quién | Para qué | Herramientas de Figma que usa |
|---|---|---|
| UX / UI | Crear el archivo, el Design System (variables, componentes) y las pantallas | `create_new_file`, `use_figma` (crea y edita contenido), `html_to_figma`, `upload_assets`, `generate_diagram` (flujos en FigJam) |
| Front (web, mobile) | Leer cada pantalla, sus tokens y sus assets para construirla | `get_design_context`, `get_metadata`, `get_variable_defs`, `get_screenshot`, `download_assets`, `search_design_system` |

> **Plan de Figma:** escribir en el canvas es gratis mientras esté en beta, pero para escribir **fuera de tus
> Drafts** (en un proyecto de un equipo) Figma pide un asiento **Full**. Con un asiento gratuito el equipo de UX puede
> trabajar en un archivo de tus Drafts.

## 1. Conectar

Figma solo deja conectarse a los programas de su lista (Claude Code, Cursor, Codex, VS Code…): a opensoma le responde
*"No se pudo registrar opensoma en el servidor (HTTP 403)"*. Por eso **cada herramienta inicia sesión por su cuenta**,
una sola vez:

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Figma** → **Agregar**.
2. **¿Qué agentes la usan?**: tildá los roles de diseño y de front (si vienen de los packs `ux` y `front`, ya vienen
   tildados) → **Guardar**. Esos roles tienen que usar **Claude Code, Cursor o Codex** (Figma no acepta las demás).
3. En **Cuenta** aparece una fila por herramienta: **Conectar** → se abre una consola con el login de esa herramienta
   y el navegador con Figma → entrá → **Allow access**. Repetilo en cada herramienta de la lista.
4. **Probar conexión**: muestra qué herramientas ya quedaron conectadas.

Sin opensoma (panel en el navegador), **Conectar** abre una terminal del sistema con el mismo comando. A mano, en la
carpeta del proyecto:

```bash
claude mcp add --scope local --transport http figma https://mcp.figma.com/mcp
```

```bash
claude mcp login figma
```

```bash
cursor-agent mcp enable figma
```

```bash
cursor-agent mcp login figma
```

```bash
codex mcp login figma -c 'mcp_servers.figma={ url = "https://mcp.figma.com/mcp" }'
```

## 2. Dónde queda el acceso

En cada herramienta, en tu PC (no en el proyecto ni en git): Claude Code en su configuración local de esa carpeta,
Cursor por carpeta de proyecto, Codex en sus credenciales. Para cambiar de cuenta, volvé a **Conectar**.

## 3. Cómo se pasan los diseños de un equipo al otro

1. El equipo de UX crea (o usa) un archivo de Figma y deja el **link de cada pantalla** (con su `node-id`) en
   `ux/handoff.md` del proyecto, junto con los tokens y los estados de cada pantalla.
2. Esa sesión termina y el equipo de front arranca una sesión que **parte de ella** ([sesiones en
   cadena](../funcionalidades/sesiones-en-cadena.md)): lee `ux/handoff.md` y, con el MCP de Figma, trae el diseño de
   cada frame.

## 4. Cuidado

- El agente tiene **tus mismos permisos** en Figma: puede editar los archivos que vos podés editar. Dale la integración
  solo a los roles que la necesitan (el de front solo necesita leer).
- Figma guarda el historial de versiones de cada archivo (**File → Show version history**) por si hay que volver atrás.

## 5. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| "No se pudo registrar opensoma en el servidor (HTTP 403)" | Es la conexión vieja (login de opensoma). Volvé a abrir Integraciones: Figma ahora se conecta desde cada herramienta. |
| Un rol usa Kiro, OpenCode o Copilot | Figma no los acepta: cambiá la herramienta de ese rol a Claude Code, Cursor o Codex. |
| "requiere autenticación" en Cursor aunque esté conectada | Volvé a **Conectar** en Cursor desde Integraciones (Cursor guarda el acceso por carpeta de proyecto). |
| No puede crear ni editar en un proyecto del equipo | Hace falta un asiento **Full** en ese equipo de Figma; si no, que trabaje en un archivo de tus Drafts. |
| "El acceso venció" | **Conectar** de nuevo en esa herramienta. |
| Muchas llamadas seguidas fallan | Figma limita la cantidad de pedidos por minuto: la sesión sigue sola al rato. |
