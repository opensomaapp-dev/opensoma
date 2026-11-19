# Panel de opensoma

La interfaz de opensoma (Next.js). La levanta la app de escritorio en un puerto local; no se publica en ningún lado.

- **Compilar:** `npm run build` (nunca sobre `.next` con opensoma abierto: ver `AGENTS.md` de la raíz, regla 1).
- **Programar con recarga en vivo**, sobre una copia de un proyecto (nunca uno real):
  `$env:SKILLFORGE_PROJECT_ROOT="C:\ruta\a\la-copia"; npx next dev`. Lo que es de la app (terminales, el celular, los
  pisos, el dictado) no aparece.
- **Pruebas:** `npm test`. **Lint:** `npm run lint`. **Tipos:** `npx tsc --noEmit` (ignorá lo que venga de `.next*/`).

Más: [compilar y levantar](../docs/es/desarrollo/compilar-y-levantar.md) y
[la arquitectura del panel](../docs/es/arquitectura/07-panel.md).
