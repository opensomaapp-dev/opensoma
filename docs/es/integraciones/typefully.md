# Typefully (X, LinkedIn, Threads)

**Qué hace:** escribir, programar y publicar posts e hilos de texto en X, LinkedIn, Threads, Bluesky y Mastodon,
con las cuentas que tengas conectadas en Typefully.

Es la mejor opción para contenido de **texto** (hilos, posts largos de LinkedIn). Para redes de imagen o video
(Instagram, TikTok, YouTube) usá [Buffer](buffer.md).

**Para qué la usan los agentes, por ejemplo:**

- Convertir un artículo o el informe de una entrega en un hilo para X.
- Escribir el post de LinkedIn de un lanzamiento y dejarlo como borrador.
- Programar una serie de posts para la semana.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Typefully |
| Servidor | `https://mcp.typefully.com/mcp` (oficial de Typefully) |
| Nombre en `team.yaml` | `typefully` |
| Acceso guardado en | `.opensoma/oauth/typefully.json` del proyecto (fuera de git) |

---

## 1. Antes: la cuenta de Typefully

1. Creá la cuenta en **https://typefully.com** (o entrá con la que tengas).
2. Conectá **dentro de Typefully** las cuentas de X, LinkedIn, Threads, etc.
3. Typefully tiene plan gratis con límites; mirá sus precios si vas a programar mucho.

## 2. Conectar en opensoma

1. opensoma → **Configuración → Integraciones** → **Redes sociales** → **Typefully** → **Agregar**.
2. **¿Qué agentes la usan?**: tildá el rol que va a escribir → **Guardar** (arriba).
3. **Conectar con Typefully (X, LinkedIn, Threads)** → se abre Typefully en tu navegador → entrá → **Permitir**.
4. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).

## 3. Probar

**Probar conexión** → *Conectada: N funciones disponibles*. Primera orden para probar sin publicar:

> *"Escribí un borrador de hilo de 3 posts sobre <tema> en Typefully. Dejalo como borrador, no lo programes."*

Después lo ves en Typefully, en **Drafts**.

## 4. Cuidado

- Un post **programado** sale solo a la hora indicada. Pedí borradores si querés revisar antes.
- Activá **Pedir mi aprobación cuando este rol termine** en el rol que publica.

## 5. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado. Para revocarlo del lado de Typefully, revisá las apps
  conectadas en la configuración de tu cuenta.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| El agente no ve una cuenta (ej. LinkedIn) | Conectala **dentro de Typefully** y probá de nuevo. |
| No deja programar | Límite del plan de Typefully. |
| Se desconecta | **Desconectar** → **Conectar** de nuevo. |
