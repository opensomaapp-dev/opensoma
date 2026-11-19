# Logos de las herramientas de IA (app del celular)

Los logos de Claude Code, Codex, Cursor, OpenCode, Kiro, GitHub Copilot y Ollama que muestra la app del celular
(`ToolAvatar` en `mobile/app/src/components/ui.tsx`). Salen de los del panel, `panel/public/tools`, en su versión
para fondo oscuro; el origen de cada uno está en `panel/public/tools/README.md`.

```powershell
node assets/tools/generate.mjs
```

Escribe `mobile/app/assets/tools/<id>.png` (128 px, fondo transparente) y `mobile/app/src/constants/tool-icons.ts`
(generado, no editar). El id es el de la herramienta en opensoma (`engine/src/team/spec.mjs` → `TOOLS`). Una herramienta sin
logo acá se muestra con su color y un ícono genérico.

Para sumar una: dejá su logo en `panel/public/tools` (anotá el origen en su README), agregala en `TOOLS` dentro
de `generate.mjs` y volvé a correr el comando. Para que llegue al celular hace falta un APK nuevo.
