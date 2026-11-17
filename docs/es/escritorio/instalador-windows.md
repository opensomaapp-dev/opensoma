# Instalador de opensoma para Windows

Arma `desktop\dist\opensoma-Setup-<versión>.exe`. Ese instalador:

- instala opensoma **para el usuario**, sin permisos de administrador (deja elegir la carpeta);
- crea los accesos directos en el escritorio y en el menú Inicio;
- trae adentro el motor y la interfaz (el panel) ya compilada: en la PC donde se instala **no hace falta Node ni este
  repositorio**. Las herramientas de IA (Claude Code, Codex…) se instalan aparte ([guía 3](../guia/03-agentes.md)).

Otros sistemas: [Instalador de Linux](instalador-linux.md). Cómo armar todo desde el código para desarrollar:
[Compilar y levantar](../desarrollo/compilar-y-levantar.md).

## 1. Qué necesitás

- Windows 10 u 11 de 64 bits, con **Node.js 22.6 o más nuevo** y **git**.
- El repositorio con sus dependencias instaladas: `npm run install:all` en la raíz
  ([Compilar y levantar](../desarrollo/compilar-y-levantar.md), sección 3.1).
- Unos 2 GB libres (el armado copia el motor y el panel con sus dependencias).

## 2. Cambiar la versión (si corresponde)

El número de versión sale de `desktop\package.json` (`"version": "0.1.0"`) y va en el nombre del instalador. Si es
una versión nueva, subilo ahí antes de armar.

## 3. Armar el instalador

Un solo paso, en la carpeta `desktop`. Se puede hacer **con opensoma abierto**: el panel se compila en una carpeta
aparte (`panel\.next-instalador`) y no toca el `panel\.next` que usa la app abierta desde el código.

```powershell
cd D:\Workspaces\opensoma\desktop
```

```powershell
npm run dist
```

Tarda unos 8 minutos. `npm run dist` hace dos cosas:

- `scripts/stage.cjs` **compila el panel** en modo «standalone» de Next y prepara `desktop\build\opensoma` con
  `engine\` (el motor: `bin`, `src`, `pack`, con sus dependencias de producción) y `panel\` (la interfaz compilada, un
  `server.js` que la arranca y **solo los archivos de `node_modules` que usa al correr**). Son unos 6 mil archivos;
  con el `node_modules` entero eran 51 mil, y por eso la instalación tardaba tanto (Windows copia despacio los
  archivos chicos y el antivirus revisa cada uno). Al final **arranca ese panel y le pide cada pantalla**: si quedó
  afuera algo que necesita, el armado se corta ahí con el error, y no falla en la PC de quien instala;
- `electron-builder --win` arma el instalador (NSIS) con opensoma y esa carpeta adentro.

**No armes dos instaladores a la vez** (dos terminales, o vos y un agente): los dos escriben en `desktop\build` y
`desktop\dist` y el resultado queda mezclado.

La carpeta `panel\.next-instalador` queda para que el próximo armado sea más rápido. Si la querés borrar, con
`cmd /c "rd /s /q .next-instalador"` desde `panel` (con `rd` y no con `Remove-Item`: tiene accesos directos a
paquetes de `node_modules`).

## 4. Qué queda

| Archivo | Qué es |
|---------|--------|
| `desktop\dist\opensoma-Setup-<versión>.exe` | El instalador, para repartir (~150 MB) |
| `desktop\dist\win-unpacked\` | La app sin instalar: `opensoma.exe` abre directo. Sirve para probar antes de repartir |
| `desktop\build\opensoma\` | Lo que viaja adentro (motor y panel). Se vuelve a armar en cada `npm run dist` |

### Si tenías instalada la versión que se llamaba «opensoma Studio»

La app y su instalador pasaron a llamarse **opensoma** (antes «opensoma Studio» y `opensoma-Studio-Setup-<versión>.exe`).
Al instalar la nueva encima:

- **Reemplaza a la anterior**: es la misma app para Windows (mismo identificador), no quedan dos instaladas. Los accesos
  directos pasan a llamarse «opensoma».
- **Tu configuración se conserva.** La primera vez que abre, la app mueve su carpeta de datos (los proyectos recientes,
  el idioma, la vinculación con el celular) de `%APPDATA%\opensoma Studio` a `%APPDATA%\opensoma`. Si no puede
  moverla, la sigue usando donde está.
- Las claves, las sesiones y los proyectos no se tocan: están en `%USERPROFILE%\.opensoma` y en cada proyecto.

## 5. Probarlo

1. Abrí `desktop\dist\win-unpacked\opensoma.exe`: tiene que abrir el **Inicio**.
2. Instalá el `.exe` en una PC (o un usuario) **sin** Node ni el repositorio, abrí un proyecto de prueba y comprobá que
   carga el panel, que las terminales abren y que una sesión corta arranca.
3. Windows muestra **«Windows protegió su PC»** (SmartScreen) porque el instalador no está firmado: **Más
   información → Ejecutar de todas formas**.

Instalar una versión nueva encima de la anterior la actualiza; los proyectos y la configuración (`~/.opensoma`) no se
tocan.

## 6. Otros comandos

| Comando (en `desktop`) | Qué hace |
|-----------------------|----------|
| `npm run stage` | Solo prepara `build\opensoma` (motor y panel con sus dependencias de producción), sin armar el instalador |
| `npm run icon` | Vuelve a generar los íconos de toda la app (`resources\icon.png`, `resources\icon.ico`, el panel y el celular) desde la marca: ver `assets/brand/README.md` |

## 7. Problemas frecuentes

| Qué pasa | Qué hacer |
|----------|-----------|
| `npm error Missing script: "dist"` | Lo corriste en `panel`: el armado es en `desktop` (`cd D:\Workspaces\opensoma\desktop`, paso 3) |
| `El panel armado no anda: …` | La prueba del final encontró una pantalla que falla o un paquete que no abre (lo dice ahí, con las últimas líneas del registro). Casi siempre es un paquete que el panel busca por su ruta y Next no ve: sumalo a `EXTRA` en `desktop\scripts\stage.cjs` |
| `npm ci falló en …` | Faltan las dependencias o el `package-lock.json` no coincide: `npm run install:all` en la raíz, y de nuevo |
| El armado no puede borrar `desktop\dist` | Está abierta la app de `win-unpacked` o el instalador: cerralos |
| El `.exe` instalado no abre el panel | Mirá el registro: en opensoma, **Proyecto → Registro del panel** |

## 8. Pendiente

- **Firma de código:** sin certificado, Windows muestra «Editor desconocido» al instalar.
- **Tamaño:** ~300 MB; la mayor parte es Next.js. Se puede achicar con la salida `standalone` de Next.
- **Actualizaciones automáticas:** todavía no; cada versión se instala encima de la anterior.
- **macOS:** no se arma todavía.
