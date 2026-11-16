# Add an integration's icon

Each integration shows its icon in the panel (opensoma → **Configuración → Integraciones**, Settings → Integrations, and
in the team editor) and in the phone app (**Más → Ver las integraciones de cada agente**, More → See each agent's
integrations). This guide explains how to add the icon of a new integration, or change one.

Time: **10 minutes**. There is no need to install anything: the generator uses what the panel already brings.

---

## How it works

```
assets/integrations/
├── sources/          ← the original logos (SVG or PNG), as they were downloaded
├── generate.mjs      ← the list of icons (ICONS) and the program that builds them
└── README.md         ← where each logo came from
```

`generate.mjs` takes each logo from `sources/` and builds a **tile**: a square with rounded corners, the brand's color
as background and the logo in white on top. That way they look even and read well in light and dark themes. It writes:

| File | What for |
|---|---|
| `panel/public/integrations/<id>.svg` | The icon in the panel |
| `panel/src/components/team/integration-icons.ts` | The list of integrations with an icon (panel) |
| `mobile/app/assets/integrations/<id>.png` | The icon in the phone app (128 px) |
| `mobile/app/src/constants/integration-icons.ts` | The id → image map (app) |

These four are **not edited by hand**: they are regenerated with the command in step 4.

The **id** is the integration's name in the catalog (`name` in `engine/src/lib/mcp-probe.mjs` → `MCP_CATALOG`), which is
also the name in `team.yaml` (for example `notion`, `google-drive`, `n8n`). The icon is shown when the icon's id and the
integration's are equal. If there is no icon, the panel and the app show a generic one (a plug in the panel, a puzzle
piece in the app).

---

## Step 1: get the logo

In this order of preference:

1. **Simple Icons** (https://simpleicons.org): look for the brand. If it is there, it is the best: single-color SVG,
   already prepared to be used small, with a CC0 license. Download it with the version the others use (see the README
   of `assets/integrations`):

   ```powershell
   cd D:\Workspaces\opensoma\assets\integrations\sources
   curl.exe -L -o hubspot.svg https://unpkg.com/simple-icons@16.35.0/icons/hubspot.svg
   ```

   The file's name is Simple Icons', lowercase and without spaces (`googledrive`, `hubspot`). The brand's color is on
   the icon's page in simpleicons.org (for example `#FF7A59`).

2. **The brand's official site**: its press page or *brand kit*, or the site's icon (in the page's code, the lines
   `<link rel="icon" …>`, `<link rel="apple-touch-icon" …>` or `<link rel="mask-icon" …>`; this last one is usually a
   single-color SVG, ideal).

3. If there is only a PNG: it should be square and at least 128 px. A smaller one looks blurry on the phone.

Save it in `assets/integrations/sources/`. Use the format that applies: `.svg` or `.png`.

> Logos are their owners' trademarks. Use them only to identify the integration, without distorting them. If the brand
> publishes usage guidelines (colors, margins), note them in the README.

## Step 2: choose how it is built

In `assets/integrations/generate.mjs`, each icon has a `kind`:

| `kind` | When | What it does |
|---|---|---|
| `simple` | The logo is from Simple Icons | Paints it white over `bg` |
| `mono` | Single-color SVG from elsewhere (for example a `mask-icon`) | Paints it white over `bg` |
| `color` | The logo is in color and has to stay that way (like Playwright) | Puts it as is over `bg`, a bit bigger |
| `raster` | A PNG that **already is** a square app icon (like Context7) | Uses it whole, with rounded corners |

And the **background** (`bg`):

- The brand's color, for example `"#FF7A59"`.
- Or a top-to-bottom gradient, with two colors: `["#30B1F6", "#1885F4"]`.
- If the brand is black (Notion, GitHub), it still goes black: the tile has a soft border that separates it from the
  background.
- If the brand's color is very light (yellow, pale light blue), choose a slightly darker tone so the white logo reads
  well. That is how Google Slides was done.

`raster` does not take `bg`.

## Step 3: add it to the list

In `generate.mjs`, inside `const ICONS = { … }`, add a line with the **integration's id**:

```js
const ICONS = {
  n8n: { kind: "simple", file: "n8n.svg", bg: "#EA4B71" },
  // …
  hubspot: { kind: "simple", file: "hubspot.svg", bg: "#FF7A59" },
};
```

If the id has hyphens, it goes in quotes: `"google-drive": { … }`.

If two integrations share a logo (like `notion` and `notion-integracion`), the line is repeated with the same `file`.

## Step 4: generate

From the opensoma folder:

```powershell
cd D:\Workspaces\opensoma
node assets/integrations/generate.mjs
```

It has to say something like `20 íconos → …\panel\public\integrations y …\mobile\app\assets\integrations` (20 icons →
…).

## Step 5: check it

1. Open `panel/public/integrations/<id>.svg` in the browser (drag it to a tab): the tile with the centered logo has to
   show.
2. Open `mobile/app/assets/integrations/<id>.png` with the image viewer: the same, sharp.
3. In the panel: restart opensoma → **Configuración → Integraciones**. If the integration is in the catalog, it appears
   with its icon in **Agregar integración** (Add integration).

If the logo ends up too small or too big, it is because of its original SVG's margin. Try another source for the logo.

## Step 6: note it down and save it

1. In `assets/integrations/README.md`, add a row to the **Fuentes** (Sources) table: the integration, the file, where
   it came from (the exact address) and the color.
2. Save the changes in git. They go together: the source, `generate.mjs`, the README and the four generated files.

   ```powershell
   git add assets/integrations panel/public/integrations panel/src/components/team/integration-icons.ts mobile/app/assets/integrations mobile/app/src/constants/integration-icons.ts
   git commit -m "feat(integraciones): ícono de HubSpot"
   ```

3. **For it to reach the phone** a new APK is needed (the icons go inside the app):

   ```powershell
   cd D:\Workspaces\opensoma\mobile\app
   npx eas-cli@latest build --profile preview --platform android
   ```

---

## If the integration is also new in the catalog

The icon is only shown if the integration exists in the catalog with **the same id**. To add it to the catalog, in
`engine/src/lib/mcp-probe.mjs` → `MCP_CATALOG` an entry is added like the others:

```js
{
  name: "hubspot",                 // the id: the same as in ICONS
  title: "HubSpot",
  category: "social",              // group in the panel: "automatizacion", "social", "google" or nothing (Development)
  description: "Contactos, empresas y negocios del CRM. Se conecta con tu cuenta.",
  server: { url: "https://…/mcp", auth: "oauth" },   // or command/args for a local one, or headers with ${TOKEN}
  login: true,
  secrets: [],
  suggestedRoles: [],
},
```

And it is good to write its guide in `docs/es/integraciones/<id>.md` and `docs/en/integrations/<id>.md` (copy the
structure of a similar one) and add it to the table in each language's `integrations/README.md`.

## Common problems

| Problem | What to do |
|---|---|
| `Cannot find module 'sharp'` | The panel does not have its dependencies: `cd panel` and `npm install`, and run the generator again. |
| `ENOENT … sources/<file>` | The list's `file` does not match the file's name in `sources/` (uppercase, extension). |
| The panel shows the generic plug | The id in `ICONS` is not equal to the integration's `name` (or you did not restart opensoma after generating). |
| The app shows the generic piece | A new APK is needed, or the id does not match. |
| The logo comes out all white (a filled square) | The SVG has its own background: use the logo's single-color version (Simple Icons or the `mask-icon`), or `kind: "color"`. |
| It looks blurry on the phone | The source is a small PNG: look for an SVG or a PNG of at least 128 px. |
