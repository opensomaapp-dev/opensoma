# Agregar el ícono de una integración

Cada integración muestra su ícono en el panel (opensoma → **Configuración → Integraciones**, y en el editor del equipo)
y en la app del celular (**Más → Ver las integraciones de cada agente**). Esta guía explica cómo sumar el ícono de una
integración nueva, o cambiar uno.

Tiempo: **10 minutos**. No hace falta instalar nada: el generador usa lo que ya trae el panel.

---

## Cómo funciona

```
assets/integrations/
├── sources/          ← los logos originales (SVG o PNG), tal cual se bajaron
├── generate.mjs       ← la lista de íconos (ICONS) y el programa que los arma
└── README.md         ← de dónde salió cada logo
```

`generate.mjs` toma cada logo de `sources/` y arma un **mosaico**: un cuadrado con esquinas redondeadas, el color de
la marca de fondo y el logo en blanco encima. Así se ven parejos y se leen en tema claro y oscuro. Escribe:

| Archivo | Para qué |
|---|---|
| `panel/public/integrations/<id>.svg` | El ícono en el panel |
| `panel/src/components/team/integration-icons.ts` | La lista de integraciones con ícono (panel) |
| `mobile/app/assets/integrations/<id>.png` | El ícono en la app del celular (128 px) |
| `mobile/app/src/constants/integration-icons.ts` | El mapa id → imagen (app) |

Estos cuatro **no se editan a mano**: se regeneran con el comando del paso 4.

El **id** es el nombre de la integración en el catálogo (`name` en `engine/src/lib/mcp-probe.mjs` → `MCP_CATALOG`), que es
también el nombre en `team.yaml` (por ejemplo `notion`, `google-drive`, `n8n`). El ícono se muestra cuando el id del
ícono y el de la integración son iguales. Si no hay ícono, el panel y la app muestran uno genérico (un enchufe en el
panel, una pieza de rompecabezas en la app).

---

## Paso 1: conseguir el logo

En este orden de preferencia:

1. **Simple Icons** (https://simpleicons.org): buscá la marca. Si está, es lo mejor: SVG de un solo color, ya
   preparado para usarse chico, con licencia CC0. Bajalo con la versión que usan los demás (ver el README de
   `assets/integrations`):

   ```powershell
   cd D:\Workspaces\opensoma\assets\integrations\sources
   curl.exe -L -o hubspot.svg https://unpkg.com/simple-icons@16.35.0/icons/hubspot.svg
   ```

   El nombre del archivo es el de Simple Icons, en minúsculas y sin espacios (`googledrive`, `hubspot`). El color de
   la marca está en la página del ícono en simpleicons.org (por ejemplo `#FF7A59`).

2. **El sitio oficial de la marca**: su página de prensa o *brand kit*, o el ícono del sitio (en el código de la
   página, las líneas `<link rel="icon" …>`, `<link rel="apple-touch-icon" …>` o `<link rel="mask-icon" …>`; esta
   última suele ser un SVG de un color, ideal).

3. Si solo hay un PNG: que sea cuadrado y de al menos 128 px. Uno más chico se ve borroso en el celular.

Guardalo en `assets/integrations/sources/`. Usá el formato que corresponda: `.svg` o `.png`.

> Los logos son marcas de sus dueños. Usalos solo para identificar la integración, sin deformarlos. Si la marca
> publica guías de uso (colores, márgenes), anotalas en el README.

## Paso 2: elegir cómo se arma

En `assets/integrations/generate.mjs`, cada ícono tiene un `kind`:

| `kind` | Cuándo | Qué hace |
|---|---|---|
| `simple` | El logo es de Simple Icons | Lo pinta de blanco sobre `bg` |
| `mono` | SVG de un solo color de otro lado (por ejemplo un `mask-icon`) | Lo pinta de blanco sobre `bg` |
| `color` | El logo es a color y tiene que quedar así (como Playwright) | Lo pone tal cual sobre `bg`, un poco más grande |
| `raster` | Un PNG que **ya es** un ícono de app cuadrado (como Context7) | Lo usa entero, con las esquinas redondeadas |

Y el **fondo** (`bg`):

- El color de la marca, por ejemplo `"#FF7A59"`.
- O un degradé de arriba hacia abajo, con dos colores: `["#30B1F6", "#1885F4"]`.
- Si la marca es negra (Notion, GitHub), igual va negro: el mosaico tiene un borde suave que lo separa del fondo.
- Si el color de la marca es muy claro (amarillo, celeste pálido), elegí un tono un poco más oscuro para que el
  logo blanco se lea. Así se hizo con Google Slides.

`raster` no lleva `bg`.

## Paso 3: agregarlo a la lista

En `generate.mjs`, dentro de `const ICONS = { … }`, sumá una línea con el **id de la integración**:

```js
const ICONS = {
  n8n: { kind: "simple", file: "n8n.svg", bg: "#EA4B71" },
  // …
  hubspot: { kind: "simple", file: "hubspot.svg", bg: "#FF7A59" },
};
```

Si el id tiene guiones, va entre comillas: `"google-drive": { … }`.

Si dos integraciones comparten logo (como `notion` y `notion-integracion`), se repite la línea con el mismo `file`.

## Paso 4: generar

Desde la carpeta de opensoma:

```powershell
cd D:\Workspaces\opensoma
node assets/integrations/generate.mjs
```

Tiene que decir algo como `20 íconos → …\panel\public\integrations y …\mobile\app\assets\integrations`.

## Paso 5: revisarlo

1. Abrí `panel/public/integrations/<id>.svg` en el navegador (arrastralo a una pestaña): tiene que verse el
   mosaico con el logo centrado.
2. Abrí `mobile/app/assets/integrations/<id>.png` con el visor de imágenes: lo mismo, nítido.
3. En el panel: reiniciá opensoma → **Configuración → Integraciones**. Si la integración está en el catálogo, aparece
   con su ícono en **Agregar integración**.

Si el logo queda muy chico o muy grande, es por el margen de su SVG original. Probá con otra fuente del logo.

## Paso 6: anotarlo y guardarlo

1. En `assets/integrations/README.md`, agregá una fila a la tabla **Fuentes**: la integración, el archivo, de
   dónde salió (la dirección exacta) y el color.
2. Guardá los cambios en git. Van juntos: la fuente, `generate.mjs`, el README y los cuatro archivos generados.

   ```powershell
   git add assets/integrations panel/public/integrations panel/src/components/team/integration-icons.ts mobile/app/assets/integrations mobile/app/src/constants/integration-icons.ts
   git commit -m "feat(integraciones): ícono de HubSpot"
   ```

3. **Para que llegue al celular** hace falta un APK nuevo (los íconos van dentro de la app):

   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   npx eas-cli@latest build --profile preview --platform android
   ```

---

## Si además la integración es nueva en el catálogo

El ícono solo se ve si la integración existe en el catálogo con **el mismo id**. Para sumarla al catálogo, en
`engine/src/lib/mcp-probe.mjs` → `MCP_CATALOG` se agrega una entrada como las demás:

```js
{
  name: "hubspot",                 // el id: el mismo que en ICONS
  title: "HubSpot",
  category: "social",              // grupo en el panel: "automatizacion", "social", "google" o nada (Desarrollo)
  description: "Contactos, empresas y negocios del CRM. Se conecta con tu cuenta.",
  server: { url: "https://…/mcp", auth: "oauth" },   // o command/args para uno local, o headers con ${TOKEN}
  login: true,
  secrets: [],
  suggestedRoles: [],
},
```

Y conviene escribir su guía en `docs/es/integraciones/<id>.md` (copiá la estructura de una parecida) y sumarla a la
tabla de `docs/es/integraciones/README.md`.

## Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| `Cannot find module 'sharp'` | El panel no tiene sus dependencias: `cd panel` y `npm install`, y volvé a correr el generador. |
| `ENOENT … sources/<archivo>` | El `file` de la lista no coincide con el nombre del archivo en `sources/` (mayúsculas, extensión). |
| El panel muestra el enchufe genérico | El id en `ICONS` no es igual al `name` de la integración (o no reiniciaste opensoma después de generar). |
| La app muestra la pieza genérica | Hace falta un APK nuevo, o el id no coincide. |
| El logo sale todo blanco (un cuadrado lleno) | El SVG tiene un fondo propio: usá la versión de un solo color del logo (Simple Icons o el `mask-icon`), o `kind: "color"`. |
| Se ve borroso en el celular | La fuente es un PNG chico: buscá un SVG o un PNG de al menos 128 px. |
