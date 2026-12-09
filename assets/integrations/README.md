# Íconos de las integraciones

Un ícono por cada integración del catálogo (`engine/src/lib/mcp-probe.mjs` → `MCP_CATALOG`), para el panel de opensoma y para
la app del celular. Cada uno es un **mosaico** de esquinas redondeadas con el logo en blanco sobre el color de la
marca: se ve igual en tema claro y oscuro, y los logos negros (Notion, GitHub) no desaparecen sobre los paneles negros.

## Regenerarlos

```powershell
node assets/integrations/generate.mjs
```

Escribe:

| Archivo | Para |
|---|---|
| `panel/public/integrations/<id>.svg` | El panel (opensoma): `IntegrationIcon` en `panel/src/components/team/IntegrationIcon.tsx` |
| `mobile/app/assets/integrations/<id>.png` (128 px) | La app del celular |
| `mobile/app/src/constants/integration-icons.ts` | El mapa id → imagen de la app (generado, no editar) |
| `panel/src/components/team/integration-icons.ts` | Las integraciones con ícono en el panel (generado, no editar) |

Para sumar el ícono de una integración nueva, paso a paso: [docs/es/integraciones/agregar-un-icono.md](../../docs/es/integraciones/agregar-un-icono.md).
Sin ícono, el panel y la app muestran uno genérico.

## Fuentes

| Integración (id) | Archivo en `sources/` | Origen | Color del mosaico |
|---|---|---|---|
| n8n (`n8n`) | `n8n.svg` | Simple Icons 16.35.0 | #EA4B71 |
| Buffer (`buffer`) | `buffer.svg` | Simple Icons 16.35.0 | #231F20 |
| Typefully (`typefully`) | `typefully-mono.svg` (y `typefully.png`, el ícono de app de referencia) | https://typefully.com/icon/safari-pinned-tab.svg y /icon/apple-icon.png | degradé #30B1F6 → #1885F4 (el de su ícono) |
| Zapier (`zapier`) | `zapier.svg` | Simple Icons 16.35.0 | #FF4F00 |
| Gmail (`gmail`) | `gmail.svg` | Simple Icons 16.35.0 | #EA4335 |
| Google Drive (`google-drive`) | `googledrive.svg` | Simple Icons 16.35.0 | #4285F4 |
| Google Calendar (`google-calendar`) | `googlecalendar.svg` | Simple Icons 16.35.0 | #4285F4 |
| Google Docs (`google-docs`) | `googledocs.svg` | Simple Icons 16.35.0 | #4285F4 |
| Google Sheets (`google-sheets`) | `googlesheets.svg` | Simple Icons 16.35.0 | #34A853 |
| Google Slides (`google-slides`) | `googleslides.svg` | Simple Icons 16.35.0 | #F4A400 |
| Notion (`notion`, `notion-integracion`) | `notion.svg` | Simple Icons 16.35.0 | #000000 |
| Linear (`linear`) | `linear.svg` | Simple Icons 16.35.0 | #5E6AD2 |
| Jira y Confluence (`atlassian`) | `atlassian.svg` | Simple Icons 16.35.0 | #0052CC |
| Sentry (`sentry`) | `sentry.svg` | Simple Icons 16.35.0 | #362D59 |
| GitHub (`github`) | `github.svg` | Simple Icons 16.35.0 | #181717 |
| Playwright (`playwright`) | `playwright.svg` (a color, sin cambios) | https://playwright.dev/img/playwright-logo.svg | #1F2328 |
| Figma (`figma`) | `figma.svg` (a color: las cinco formas del logo con sus colores oficiales) | dibujado a partir del logo oficial (figma.com/using-the-figma-brand) | #1E1E1E |
| Penpot (`penpot`) | `penpot.svg` | sin anotar | #000000 |
| GRYDEX (`grydex`) | `grydex.svg` | El logo de GRYDEX (su panel), sin el fondo | #0A6F93 (su color de acento) |
| Context7 (`context7`) | `context7.png` (ya es el mosaico) | https://context7.com/favicon.ico (es un PNG de 74 px) | — |

Simple Icons: https://simpleicons.org (archivos de `https://unpkg.com/simple-icons@16.35.0/icons/<nombre>.svg`; los
colores son los de su `data/simple-icons.json`, salvo Slides, un poco más oscuro para que el logo blanco se lea). Los
SVG de Simple Icons son CC0; las marcas igual son de sus dueños.

Se usan solo para identificar cada integración en opensoma. Las marcas son de sus dueños (n8n, Buffer, Typefully,
Zapier, Google, Notion, Linear, Atlassian, Sentry, GitHub, Microsoft/Playwright, Figma, Penpot,
Upstash/Context7). Antes de publicar opensoma comercialmente, revisá las guías de marca de cada una (algunas piden,
por ejemplo, no cambiar colores: GitHub en github.com/logos, Atlassian en atlassian.design/foundations/logos, Zapier
en su kit de marca).
