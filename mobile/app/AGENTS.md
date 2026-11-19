This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Reglas de opensoma (esta app)

- **Todo pedido va por el puente:** `useSession().api(metodo, ruta, cuerpo)`. Nunca `fetch` directo a la PC. Lo que
  la app puede pedir lo decide opensoma con la lista cerrada `allowed()` de `desktop/lib/mobile.cjs`: una ruta nueva del
  panel se suma ahí, con su prueba en `desktop/test/mobile.test.cjs`.
- **Varias PCs:** `useSession()` da `link` (la PC que se mira), `links` (todas), `switchPc`, `forget(pc?)` y
  `setAdding`. Lo que se guarda por PC (como el proyecto elegido) va por id de PC, nunca suelto.
- **Refresco:** `usePoll` (solo con la pantalla a la vista; vuelve a leer al cambiar de PC o de proyecto).
- **Colores:** solo los de `C` / `G` de `src/constants/theme.ts` (no hay `accentSoft` ni `textMuted`: mirá el archivo).
- **Íconos de herramientas e integraciones:** `tool-icons.ts` y `tool-catalog.ts` se generan con
  `assets/tools/generate.mjs` de esta carpeta (`node assets/tools/generate.mjs`, desde `mobile/app`), e
  `integration-icons.ts` con `assets/integrations/generate.mjs` de la raíz del repositorio: no se editan a mano.
- **Oficina** (`src/office/`): `game/` se copia del panel con `node scripts/copy-office.mjs` (no se edita acá: el
  cambio va en `panel/src/lib/office/` y se vuelve a copiar): el juego, las personas y el arte de la sala (`people.ts`,
  `art/atlas-clara.ts`). Ahí va también el **edificio** del proyecto (`building.ts`,
  `building-draw.ts`, `art/building-atlas-clara.ts`), que dibuja `src/office/building.tsx` en la pantalla Pisos. La escena es un componente DOM (`'use dom'`):
  todo lo que cruza entre ella y la pantalla es JSON y las funciones son asíncronas. Sus ventanas usan los colores del
  juego (`HOLO` de `src/office/holo.tsx`), no los de `theme.ts`. Todo `Modal` que se pueda abrir desde la Oficina
  lleva `supportedOrientations` con las apaisadas (si no, iOS gira la pantalla).
- Textos en castellano rioplatense, como el panel. Arquitectura: `docs/es/arquitectura/09-celular-y-puente.md`.
