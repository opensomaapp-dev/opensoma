# Penpot

Diseño **gratis y de código abierto** (alternativa a Figma): el equipo de UX crea tokens, componentes y pantallas, y el
de front los lee para construirlos. Usa el servidor MCP oficial de Penpot, el que aloja Penpot
(`https://design.penpot.app/mcp/stream`).

| Quién | Para qué | Herramientas de Penpot que usa |
|---|---|---|
| UX / UI | Crear y editar páginas, tableros, componentes, tokens | `execute_code` (código con la API de plugins de Penpot), `penpot_api_info`, `import_image` |
| Front (web, mobile) y revisores | Leer cada tablero, sus estilos y sus imágenes | `high_level_overview`, `execute_code` (`generateMarkup` / `generateStyle`), `export_shape` |

> **Importante:** Penpot trabaja sobre el archivo que tenés **abierto en el navegador** con el MCP conectado. Mientras
> trabaja el equipo, dejá esa pestaña abierta (y en primer plano si el navegador duerme las pestañas de fondo). Solo
> una pestaña puede tener el MCP a la vez.

## 1. Conectar

1. En Penpot (design.penpot.app): **tu cuenta → Integraciones → MCP Server** → generá la clave. Se muestra **una sola
   vez**: copiala.
2. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Penpot** → **Agregar**.
3. **¿Qué agentes la usan?**: tildá los roles de diseño y de front (si vienen de los packs `ux` y `front`, ya vienen
   tildados). Tienen que usar **Claude Code, Cursor, OpenCode o Copilot**: Codex y Kiro no completan la clave (que va
   dentro de la dirección) y el equipo avisa al compilar.
4. En **Credenciales**, `PENPOT_MCP_KEY`: pegá la clave (queda cifrada en tu PC; no va a ningún archivo del proyecto) →
   **Guardar**.
5. En Penpot, abrí el archivo del proyecto → **Archivo → MCP Server → Conectar**.
6. **Probar conexión** → *Conectada: N funciones disponibles*.

## 2. Cómo viaja la clave

En `team.yaml` y en la configuración de cada herramienta va solo la referencia (`userToken=${PENPOT_MCP_KEY}`; en
Cursor `${env:PENPOT_MCP_KEY}`, en OpenCode `{env:PENPOT_MCP_KEY}`). El valor se pone en el entorno al lanzar cada
agente y la herramienta lo completa al conectarse.

## 3. Cómo se pasan los diseños de un equipo al otro

1. El equipo de UX diseña en el archivo abierto y deja en `ux/handoff.md` el **tablero** de cada pantalla (nombre
   exacto `<Pantalla> / <canal>`), tokens, estados y microcopy.
2. La sesión de front **parte de** la de UX ([sesiones en cadena](../funcionalidades/sesiones-en-cadena.md)): con el
   mismo archivo abierto y conectado, trae cada tablero por su nombre.

## 4. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| El agente dice que no hay archivo o plugin conectado | Abrí el archivo en Penpot → Archivo → MCP Server → Conectar, y dejá la pestaña abierta. |
| Chrome/Edge no deja conectar | Algunos navegadores Chromium bloquean el acceso a la red local: permitilo o usá Firefox. |
| "Falta cargar: PENPOT_MCP_KEY" | Pegá la clave en la tarjeta de Penpot (Integraciones). |
| Perdiste la clave | Generá otra en Penpot (la anterior deja de servir) y pegala de nuevo. |
| Un rol con Codex no ve Penpot | Codex no completa la clave en la dirección: cambiá la herramienta de ese rol. |

Si más adelante tenés licencia de Figma, agregá **Figma** en Integraciones y tildala en los mismos roles: las skills
de los packs `ux` y `front` sirven para las dos ([figma.md](figma.md)).
