# 13 · Desarrollo, pruebas y convenciones

## Correr cada parte

Paso a paso desde cero: [compilar y levantar](../desarrollo/compilar-y-levantar.md).

| Qué | Comando (desde la raíz) |
|-----|-------------------------|
| Las dependencias de todo | `npm run install:all` |
| Compilar el panel (con opensoma cerrado) | `npm run build:panel` |
| opensoma desde el código | `npm run desktop` |
| Todas las pruebas (motor, opensoma y Oficina) | `npm test` |
| Pruebas del motor | `cd engine && npm test` |
| Una prueba del motor | `cd engine && node --test test/observability.test.mjs` |
| El ejecutor interno, a mano (para depurar) | `cd <copia de un proyecto> && node <repo>/engine/bin/opensoma.mjs run "<orden>"` (es lo que lanza el panel) |
| Panel en desarrollo (solo para programarlo) | `cd panel && SKILLFORGE_PROJECT_ROOT=<copia de un proyecto> npx next dev` (lo de opensoma —terminales, celular, pisos— no aparece) |
| Lint del panel | `cd panel && npm run lint` |
| Tipos del panel | `cd panel && npx tsc --noEmit` |
| Pruebas de opensoma | `cd desktop && npm test` |
| Pruebas del panel (la Oficina, los diccionarios y las reglas sueltas de `src/lib/test/`: quién puede llamar a la API, Pisos) | `cd panel && npm test` |
| Instalador de Windows | `cd desktop && npm run dist` (compila el panel solo, en `panel/.next-instalador`: se puede con opensoma abierto; ver [`docs/es/escritorio/instalador-windows.md`](../escritorio/instalador-windows.md)) |
| Instalador de Linux (`.deb` y `.AppImage`) | En Linux: `cd desktop && npm run dist:linux` (ver [`docs/es/escritorio/instalador-linux.md`](../escritorio/instalador-linux.md)) |
| Celular | ver [`docs/es/celular/desarrollo-local.md`](../celular/desarrollo-local.md) |
| Tipos y lint de la app | `cd mobile/app && npx tsc --noEmit && npx expo lint` |
| Pruebas del puente | `cd mobile/bridge && npm test` (simulador de Cloudflare) |
| Publicar el puente | `cd mobile/bridge && npm run deploy` (es la cuenta de Cloudflare de opensoma: confirmalo antes) |

## ⚠ Compilar el panel sin romper opensoma

opensoma, abierto desde este repositorio, usa `panel/.next` **mientras está abierto**. Compilar ahí lo rompe.

```bash
cd panel
SKILLFORGE_DIST=.next-prueba npx next build            # compila en otra carpeta
SKILLFORGE_DIST=.next-prueba SKILLFORGE_SIN_TIPOS=1 npx next build   # si fallan tipos viejos de .next-nuevo
cmd /c "rd /s /q .next-prueba"                         # al terminar (en Windows; rm -rf vacía paquetes: ver abajo)
```

- Para revisar tipos usá `npx tsc --noEmit` y descartá los errores que vienen de `.next*/` (son de armados viejos).
- Nunca borres ni reemplaces `.next`, `.next-nuevo` ni `.next-viejo-*`: son de opensoma.
- Para borrar `.next-prueba` **en Windows** usá `cmd /c "rd /s /q .next-prueba"` y no `rm -rf`: el armado tiene accesos
  directos a paquetes de `node_modules` (sharp, mammoth, exceljs…) y `rm -rf` los sigue y los vacía. Si pasó, se
  arregla con `npm install` en `panel/` (y en `engine/`).
- Si levantaste un servidor de prueba con `.claude/launch.json`, borralo al terminar.

## Probar sin tocar proyectos reales

- Las pruebas usan carpetas temporales (`mkdtempSync(join(tmpdir(), "osm-…"))`) y las borran en `finally`.
- `OPENSOMA_HOME` (y `NODE_TEST_CONTEXT` dentro de `node --test`) evitan tocar `~/.opensoma` real.
- Para probar contra un proyecto de verdad: **copialo** a una carpeta temporal y trabajá sobre la copia.
- `createEngine(root, { runStep })`: reemplazá `runStep` por un falso para probar flujos completos sin herramientas
  (ver `engine/test/run-engine.test.mjs`, `run-team-flow.test.mjs`).
- Salidas reales de las herramientas (sin secretos) en `engine/test/fixtures/` o en línea en la prueba.

## Convenciones del código

- **Idioma:** los **nombres** de archivos, carpetas, pantallas y rutas de la API, en **inglés** (salvo los documentos
  de `docs/es/`, con nombres en castellano); la interfaz, los
  mensajes, los comentarios y la documentación en **castellano rioplatense** y simple ("tenés", "elegí"; "sesión"
  para la persona, *run/corrida* en el código). Funciones y variables en inglés salvo las que ya están en castellano.
  Los datos que ya existen en los proyectos (carpetas dentro de `.opensoma/`, ids de integraciones, la marca de los
  archivos generados) no se renombran.
- **Textos de la interfaz, en dos idiomas:** se escriben en castellano (la referencia) y se traducen al inglés en el
  mismo cambio. En el panel, `tr("texto")` y su línea en `messages/texts/en/` (ver [07](07-panel.md)); en el inicio de opensoma (que está hecho con lo del panel), lo mismo, en `messages/texts/en/home.json`; en el menú y los avisos de opensoma, `tr("texto")` y su línea en `desktop/ui/locales/en.json` (ver
  [08](08-app-de-escritorio.md)). Las pruebas avisan si falta una. El idioma en que trabajan los agentes es aparte.
- **Motor:** Node ≥ 22, ESM `.mjs`, sin compilar ni TypeScript; tipos con JSDoc (`@typedef`, `@param`). Es una
  librería de la app: lo que la persona hace no tiene comandos (el ejecutor interno es solo para la app).
  Pocas dependencias (`yaml`, `jszip`, `node-unrar-js`).
- **opensoma:** CommonJS `.cjs` (Electron). El código del motor se importa con `import()` dinámico.
- **Panel:** TypeScript estricto; componentes en `components/<área>/`, servidor en `lib/fs/`, cliente en `lib/api/`.
- **Comentarios:** explican el *porqué* (una decisión, una trampa de una herramienta, un caso de Windows), no el qué.
  Mantené la densidad del archivo que estás tocando.
- **Errores para la persona:** mensajes claros y accionables, que digan dónde se resuelve en la app ("Conectala en
  Configuración → Integraciones"); nunca "corré `opensoma …`". Los comandos de otras herramientas sí (`kiro-cli login`).
  El stack solo con `OPENSOMA_DEBUG=1`.
- **Multiplataforma:** todo lo que dependa del sistema (dictado, abrir carpetas, secretos, procesos) tiene que andar
  —o avisar— en Windows, macOS y Linux.
- **Procesos:** `windowsHide: true` siempre; `spawn-safe` para `.cmd`; `ELECTRON_RUN_AS_NODE=1` si el ejecutable puede
  ser Electron; nada lento en el proceso principal de opensoma.
- **Archivos compartidos entre procesos:** escribir el archivo entero de una vez; quien pregunta y quien responde
  escriben archivos distintos (consultas, control/handoff).

## Editar archivos con barras invertidas

Las expresiones regulares y rutas de Windows (`\\`, `\d`) se rompen fácil con heredocs de bash. Para cambios
mecánicos con esos caracteres usá un script de Python (reemplazo exacto con `assert s.count(a) == 1`) o la
herramienta de edición, y en pruebas `String.raw`.

## Commits

- Mensajes en castellano, con prefijo convencional: `feat(área): …`, `fix: …`, `docs: …`.
- Antes de commitear: `npm test` desde la raíz (motor, opensoma y Oficina), y lint y tipos del panel si se tocó.
- No se hace push ni se publica sin que lo decida la persona dueña del repo.

## Documentación

| Carpeta | Para quién |
|---------|-----------|
| `docs/es/guia/` | Quien instala y usa opensoma (paso a paso) |
| `docs/es/integraciones/` | Conectar herramientas externas (MCP) |
| `docs/es/desarrollo/`, `docs/es/celular/`, `docs/es/escritorio/` | Compilar y levantar todo desde el código, desarrollo de la app del celular y los instaladores |
| `docs/es/funcionalidades/` | Explicación de funciones puntuales (ej. Armar con IA) |
| `docs/es/arquitectura/` | Quien toca el código (esto) |
| `AGENTS.md` (raíz) | Agentes de IA que trabajan en este repositorio |

La documentación está en dos idiomas: `docs/es/` (castellano, la de referencia, con carpetas y archivos en castellano) y
`docs/en/` (inglés, con nombres en inglés). Qué archivo corresponde a cuál está en
[`docs/equivalencias.md`](../../equivalencias.md): un documento nuevo se suma ahí. Al cambiar algo de la arquitectura (una herramienta nueva, un archivo de datos nuevo, una regla de
procesos), actualizá el documento que corresponde **en los dos idiomas** y `AGENTS.md` si cambia una regla.
