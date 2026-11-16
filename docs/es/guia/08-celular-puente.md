# 8. Publicar tu propio puente del celular (Cloudflare)

> **¿Hace falta?** Normalmente **no**. opensoma ya trae el puente de opensoma: en opensoma → **Configuración → Mobile**
> entrás con tu email y un código, y en la app del celular entrás con el mismo email. Esta guía es para quien prefiere
> **su propio puente**, por ejemplo una empresa que no quiere que nada pase por servidores de terceros.

El **puente** es lo que conecta la app del celular con opensoma en tu PC. Se publica **una sola vez**, en
tu propia cuenta de Cloudflare, en el plan **gratis**.

```
celular ──internet──▶ tu puente (Cloudflare) ◀──conexión saliente── opensoma (tu PC)
```

- **Tu PC no abre ningún puerto.** opensoma se conecta hacia afuera al puente, como un navegador.
- **El puente es tuyo.** Corre en tu cuenta. No guarda tus archivos ni tus corridas: solo pasa los pedidos del
  celular a opensoma y manda los avisos.
- **opensoma decide qué se puede hacer desde el celular.** Por ejemplo, el celular puede ver corridas, aprobar,
  responder consultas o dar órdenes. No puede ver las claves, abrir terminales ni tocar archivos.
- **Los secretos no viajan en claro.** El puente guarda solo un resumen (hash) del secreto de la PC y del token de
  cada celular, nunca el valor.

Tiempo: **10 minutos**.

---

## 8.1 Qué necesitás

| Qué | Para qué |
|---|---|
| Una cuenta de **Cloudflare** (gratis) | Ahí corre el puente |
| **Node.js** | Ya lo tenés si instalaste opensoma (documento 1) |
| La carpeta de **opensoma** | El puente está en `opensoma\mobile\bridge` |
| **opensoma** abierto con un proyecto | Para conectarlo al puente al final |

No hace falta tarjeta de crédito: el plan gratis alcanza de sobra para una persona o un equipo chico.

## 8.2 Crear la cuenta de Cloudflare

1. Entrá a **https://dash.cloudflare.com/sign-up** y creá la cuenta con tu email.
2. Confirmá el email (te llega un link).
3. No hace falta agregar un dominio ni configurar nada más.

## 8.3 Instalar lo que usa el puente

Abrí **PowerShell** y andá a la carpeta del puente. Si opensoma está en otro lado, cambiá la ruta:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npm install
```

Instala **wrangler**, la herramienta de Cloudflare para publicar. Queda solo dentro de esta carpeta.

## 8.4 Iniciar sesión en Cloudflare

```powershell
npx wrangler login
```

1. Se abre el navegador con la página de Cloudflare.
2. Si no tenías la sesión abierta, entrá con tu cuenta.
3. Tocá **Allow** (Permitir) para que wrangler pueda publicar en tu cuenta.
4. Volvé a PowerShell: dice `Successfully logged in`.

> Tu contraseña la escribís solo en la página de Cloudflare: ni wrangler ni opensoma la ven.

**Verificación:**

```powershell
npx wrangler whoami
```

Tiene que mostrar tu email y el nombre de tu cuenta.

## 8.5 Publicar el puente

```powershell
npm run deploy
```

La primera vez, si tu cuenta no tiene un subdominio `workers.dev`, wrangler te pide elegir uno, por ejemplo
`marcelo` o el nombre de tu empresa. Es parte de la dirección del puente y se elige una sola vez.

Al terminar muestra algo así:

```
Deployed opensoma-puente triggers
  https://opensoma-puente.marcelo.workers.dev
```

**Copiá esa dirección**: es la de tu puente.

**Verificación:** abrí en el navegador la dirección con `/salud` al final:

```
https://opensoma-puente.marcelo.workers.dev/salud
```

Tiene que mostrar:

```json
{"ok":true,"servicio":"opensoma-puente"}
```

## 8.6 Conectar opensoma al puente

1. Abrí **opensoma** con tu proyecto.
2. En el menú de la izquierda: **Configuración → Mobile**.
3. Abrí **Otras formas → Usar mi propio puente**, pegá la dirección (sin `/salud`) y tocá **Guardar**.
4. En unos segundos el estado pasa a **Conectado** (en verde).

Listo. Para vincular el celular: el código QR aparece arriba, en la misma pantalla **Mobile** (documento 9). Si además querés entrar con
email y código en tu puente, cargale una clave de Resend (`npx wrangler secret put RESEND_API_KEY`; ver
[el puente en detalle](../celular/puente-opensoma.md)).

Para volver al puente de opensoma: borrá la dirección y tocá **Guardar**.

> opensoma guarda la dirección del puente y el secreto de tu PC cifrados en tu usuario de Windows. Si cambiás de
> proyecto en opensoma, la conexión sigue: el celular ve el proyecto que tengas abierto.

## 8.6 bis Ver las sesiones de tus otras PCs (los pisos)

> El paso a paso completo, con el puente publicado, está en el [documento 16](16-vincular-pcs.md).

Si tenés opensoma en varias PCs, cada una puede **mirar** las sesiones de las demás:

1. En cada PC, opensoma → un proyecto → Configuración → **Mobile** → **Tu cuenta de opensoma** → entrá con **el mismo
   email** (te llega un código de 6 dígitos).
2. En el **Inicio** de opensoma aparece **Otros pisos**, con las otras PCs y sus sesiones trabajando; en la **Oficina**,
   el selector **Piso**.

Desde **Otros pisos** y la **Oficina** de otra PC se mira. Desde **Pisos** además podés aprobar, pedir cambios, detener
o retomar una sesión de otra PC (no chatear ni cambiar el equipo). En la pantalla **Mobile** de cada PC, las que la
miran aparecen como **otra PC · de tu cuenta**, y se pueden desvincular.

## 8.7 Actualizar el puente

Cuando una versión nueva de opensoma traiga cambios en el puente, se vuelve a publicar con el mismo comando. La
dirección no cambia y los celulares vinculados siguen vinculados:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npm install
npm run deploy
```

## 8.8 Borrar el puente

Si lo querés dar de baja: opensoma → **Configuración → Mobile**, borrá la dirección y tocá **Guardar**. Después corré:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
npx wrangler delete
```

Los celulares vinculados dejan de funcionar.

## 8.9 Cuánto cuesta

**Nada** en el uso normal. El plan gratis de Cloudflare Workers incluye unos 100.000 pedidos por día. La app del
celular consulta cada pocos segundos solo mientras la tenés abierta en pantalla. Con el celular bloqueado o la app
cerrada no consulta nada: solo llegan los avisos.

Si alguna vez se pasara del límite del día, el puente deja de responder hasta el día siguiente. No se cobra nada
si no pusiste una tarjeta.

## 8.10 Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| `npx wrangler login` no abre el navegador | Copiá el link que muestra PowerShell y abrilo a mano. |
| `npm run deploy` dice que no tenés sesión (`not authenticated`) | Repetí `npx wrangler login`. |
| `npm run deploy` dice que falta el subdominio de workers.dev | Entrá a dash.cloudflare.com → **Workers & Pages**, elegí un subdominio y repetí `npm run deploy`. |
| `npm run deploy` habla de **Durable Objects** o de un plan | Actualizá wrangler (`npm install` en la carpeta del puente) y repetí. El puente usa Durable Objects con SQLite, que están en el plan gratis. |
| `/salud` no muestra `{"ok":true…}` | Esperá un minuto (recién publicado puede tardar) y probá de nuevo. Revisá que la dirección esté bien copiada. |
| opensoma no pasa a **Conectado** | 1) ¿La dirección empieza con `https://` y no tiene `/salud`? 2) ¿Tenés internet? 3) Un proxy o firewall de la empresa puede bloquear las conexiones WebSocket: probá desde otra red. |
| opensoma dice **Sin conexión** con un error de secreto inválido | Ese puente ya lo usó otra instalación de opensoma con el mismo id de PC. Pasa si copiaste la carpeta de datos de opensoma de otra PC. Publicá un puente nuevo con otro nombre (cambiá `name` en `wrangler.toml`) o avisame. |
| opensoma dice **Sin conexión · Se cortó la conexión con el puente** y el celular no carga (en todas las PCs a la vez) | El puente se quedó sin el cupo diario del plan gratis de Cloudflare. Pasaba con versiones viejas del puente, que dejaban despierta la conexión de cada opensoma todo el día. Volvé a publicarlo (`npm run deploy` en la carpeta del puente) para tener la versión nueva, que no gasta cupo mientras no hay mensajes. Si ya se cortó, vuelve solo a las 21:00 (hora de Argentina). Detalle en [puente-opensoma.md](../celular/puente-opensoma.md), Problemas frecuentes. |
| El celular dice "La PC no está conectada" | opensoma está cerrado, o la PC se suspendió o perdió internet. Abrí opensoma: se reconecta solo. |
