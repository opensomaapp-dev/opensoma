# Buffer (redes sociales)

**Qué hace:** programar y publicar posts en las redes que tengas conectadas en Buffer: Instagram, Facebook,
LinkedIn, X, TikTok, Threads, YouTube, Pinterest, Bluesky, Mastodon y otras.

opensoma no se conecta directo a cada red social: Instagram, Facebook, LinkedIn o X no ofrecen una conexión para
agentes. El agente publica **a través de Buffer**, que ya está conectado a tus redes.

**Para qué la usan los agentes, por ejemplo:**

- Un rol "community manager" escribe los posts de la semana y los deja programados.
- Anunciar en LinkedIn y X que salió una versión nueva del producto.
- Revisar qué hay programado antes de sumar más publicaciones.

| | |
|---|---|
| Forma de conexión | Login con tu cuenta de Buffer |
| Servidor | `https://mcp.buffer.com/mcp` (oficial de Buffer) |
| Nombre en `team.yaml` | `buffer` |
| Acceso guardado en | `.opensoma/oauth/buffer.json` del proyecto (fuera de git) |

---

## 1. Antes: la cuenta de Buffer

1. Creá la cuenta en **https://buffer.com** (o entrá con la que tengas).
2. En Buffer, **conectá tus redes sociales** (*Channels* → conectar Instagram, LinkedIn, etc.). Se hace ahí, no en
   opensoma: el agente solo ve las redes conectadas en Buffer.
3. Buffer tiene un plan gratis con límites (cantidad de redes y de posts programados). Mirá **buffer.com/pricing**
   para lo que necesitás.

## 2. Conectar en opensoma

1. opensoma → **Configuración → Integraciones** → **Redes sociales** → **Buffer** → **Agregar**.
2. **¿Qué agentes la usan?**: tildá el rol que va a publicar → **Guardar** (arriba).
3. **Conectar con Buffer (redes sociales)** → se abre Buffer en tu navegador → entrá → **Permitir**.
4. El navegador muestra que quedó conectado. Volvé a opensoma: la tarjeta aparece en verde (**Conectado**).

## 3. Probar

**Probar conexión** en la tarjeta → *Conectada: N funciones disponibles*.

Una buena primera orden para probar sin publicar nada:

> *"Listá las redes conectadas en Buffer y qué posts hay programados para esta semana. No publiques nada."*

## 4. Cuidado

- Lo que el agente programa **se publica de verdad** en tus redes a la hora indicada.
- Pedí en la orden que deje los posts **como borrador o idea** para revisarlos en Buffer antes, y activá **Pedir mi
  aprobación cuando este rol termine** en el rol.
- Revisá siempre textos e imágenes antes de que salgan: el agente puede equivocarse con datos o tono.

## 5. Desconectar o quitar

- **Desconectar** en la tarjeta borra el acceso guardado en opensoma. Para revocarlo del lado de Buffer, buscá en la
  configuración de tu cuenta de Buffer las apps conectadas.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| El agente no ve una red | Conectala **dentro de Buffer** (*Channels*) y probá de nuevo. |
| "Llegaste al límite" o no deja programar más | Es el límite del plan de Buffer: liberá posts programados o cambiá de plan. |
| Instagram no publica | Buffer necesita una cuenta de Instagram **profesional** (empresa o creador) vinculada a una página de Facebook. Revisalo en Buffer. |
| Se desconecta | **Desconectar** → **Conectar** de nuevo. |
