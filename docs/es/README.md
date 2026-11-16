# Documentación de opensoma

opensoma son dos apps: **opensoma** (escritorio, Windows y Linux) y **la app del celular**. Los nombres de
las carpetas y los archivos están en inglés; la versión en inglés de estos documentos está en [docs/en](../en/README.md).

## Para usar opensoma

| Carpeta | Contenido |
|---------|-----------|
| [guide/](guia/README.md) | Instalación y primera prueba paso a paso: Windows ([Linux](guia/15-instalar-en-linux.md)), agentes, Ollama, equipo backend, problemas comunes, celular; y el uso diario: [las pantallas](guia/12-pantallas.md), [armar equipos con IA](guia/13-armar-equipos-con-ia.md), [ahorro de tokens](guia/14-ahorro-de-tokens.md), [vincular tus PCs](guia/16-vincular-pcs.md) |
| [integrations/](integraciones/README.md) | Conectar servicios externos para los agentes (Notion, GitHub, Jira, Linear, Sentry, Google, n8n, Zapier…) |
| [features/](funcionalidades/arquitecto-de-equipos.md) | Funciones puntuales explicadas: [Armar el equipo con IA](funcionalidades/arquitecto-de-equipos.md), [Despachador: a quién le toca cada pedido](funcionalidades/despachador.md), [Sesiones en cadena](funcionalidades/sesiones-en-cadena.md), [Packs por equipo](funcionalidades/packs-por-equipo.md) |

## Para desarrollar opensoma

| Carpeta | Contenido |
|---------|-----------|
| [architecture/](arquitectura/README.md) | **Arquitectura completa**: motor, equipos, adaptadores de herramientas (y cómo crear uno), panel, opensoma, celular, observabilidad, seguridad, datos, fallas y convenciones |
| [arquitectura/15-codigo-fuente.md](arquitectura/15-codigo-fuente.md) | **Estructura del código fuente**: qué hay en cada carpeta y archivo, y dónde tocar para cada cosa |
| [arquitectura/16-oficina.md](arquitectura/16-oficina.md) | **La Oficina**: el equipo como juego, por dentro |
| [desarrollo/compilar-y-levantar.md](desarrollo/compilar-y-levantar.md) | **Compilar y levantar** desde el código: el motor, el panel y opensoma; el puente del celular (local o publicado) y la app (Expo Go y APK) |
| [desarrollo/probar-claves-en-linux-y-mac.md](desarrollo/probar-claves-en-linux-y-mac.md) | **Probar el cifrado de las claves en Linux y macOS**: los pasos para comprobar en una máquina de verdad que las claves quedan cifradas con el llavero del sistema, qué mirar y qué anotar |
| [desktop/](escritorio/instalador-windows.md) | Armar los instaladores de opensoma: [Windows](escritorio/instalador-windows.md) y [Linux](escritorio/instalador-linux.md). Y lo que va con ellos: [levantar el puente y compilar la app del celular](escritorio/puente-y-app-del-celular.md) |
| [mobile/](celular/desarrollo-local.md) | App del celular y puente: [desarrollo local](celular/desarrollo-local.md), [desarrollo con el celular](celular/desarrollo-con-celular.md), [puente](celular/puente-opensoma.md), [notificaciones](celular/notificaciones.md) |
| [AGENTS.md](../../AGENTS.md) | Instrucciones para agentes de IA que trabajan en este repositorio |
