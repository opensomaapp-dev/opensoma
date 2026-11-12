# Íconos de las herramientas

Logos oficiales, tomados de cada fuente y sin modificar (solo se quitó el comentario del exportador):

| Archivo | Fuente |
|---|---|
| `claude.svg` | https://claude.com/favicon.svg |
| `cursor-light.svg`, `cursor-dark.svg` | Paquete de marca de Cursor (https://cursor.com/brand): `General Logos/Cube/SVG/CUBE_2D_LIGHT.svg` y `CUBE_2D_DARK.svg` |
| `codex.svg` | Marca de Codex (OpenAI), del set de íconos de LobeHub: https://unpkg.com/@lobehub/icons-static-svg/icons/codex-color.svg (OpenAI no publica un SVG suelto) |
| `kiro.svg` | https://kiro.dev/icon.svg |
| `ollama.png` | https://ollama.com/public/apple-touch-icon.png (en tema oscuro se invierte por CSS) |
| `copilot-light.svg`, `copilot-dark.svg` | Ícono de Copilot de GitHub Primer Octicons (MIT): https://unpkg.com/@primer/octicons@19.40.0/build/svg/copilot-24.svg — se le agregó solo el color de relleno (#1f2328 claro, #f0f6fc oscuro, los de GitHub) |
| `opencode-light.svg`, `opencode-dark.svg` | Repositorio de OpenCode (https://github.com/anomalyco/opencode): `packages/console/app/src/asset/brand/opencode-logo-{light,dark}-square.svg` |

Herramientas del catálogo (`src/tools/catalog.mjs`), con el id como nombre de archivo (también en
`desktop/ui/herramientas`):

| Archivo | Fuente |
|---|---|
| `gemini`, `antigravity`, `qwen`, `junie`, `mistral-vibe`, `codebuddy`, `amp`, `kimi`, `devin`, `deepseek` `.svg` | LobeHub (MIT) `@lobehub/icons-static-svg@1.98.0`, versión a color: `geminicli-color`, `antigravity-color`, `qwen-color`, `junie-color`, `mistral-color`, `codebuddy-color`, `amp-color`, `kimi-color`, `devin-color`, `deepseek-color` |
| `mimo`, `cline`, `goose`, `kilocode`, `grok`, `hermes`, `command-code`, `zcode` `.svg` | LobeHub (MIT) 1.98.0, de un solo color (`xiaomimimo`, `cline`, `goose`, `kilocode`, `grok`, `nousresearch`, `commandcode`, `zai`): se les puso el color de la marca del catálogo (un gris claro si es muy oscuro) |
| `rovodev.svg` | Simple Icons (CC0) 15.16.0 `atlassian`, con el color de Atlassian |
| `qoder.svg` | LobeHub (MIT) 1.98.0 `qoder-color` |

`kimi.svg` y `qoder.svg` traían una parte en `currentColor`, que dentro de un `<img>` queda negra y no se ve en el
tema oscuro: se cambió por `#A1A1AA`. Si sumás un logo, revisá eso mismo.

Las que no tienen logo (Droid, OpenClaude, Auggie, Crush, Continue, Pi, oh-my-pi, Codebuff, Freebuff, Autohand, Muse) se
dibujan con sus letras. Antes de sumar un logo, confirmá que sea de esa herramienta: en LobeHub "pi" es el chatbot de
Inflection (no el agente pi) y en Simple Icons "amp" es AMP de Google.

Se usan solo para identificar cada herramienta en el panel. Las marcas son de sus dueños (Anthropic, OpenAI/Codex, Anysphere/Cursor, OpenCode, Amazon/Kiro, GitHub/Copilot, Ollama).
`-light` es para el tema claro y `-dark` para el oscuro.
