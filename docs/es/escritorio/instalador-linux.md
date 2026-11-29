# Instalador de opensoma para Linux

Arma dos instaladores de opensoma para Linux de 64 bits (x64), con el motor y la interfaz (el panel) ya compilada
adentro. En la PC donde se instala **no hace falta Node ni este repositorio**. Las herramientas de IA se instalan
aparte ([guía 15](../guia/15-instalar-en-linux.md), paso 4).

| Archivo | Qué es | Para quién |
|---------|--------|------------|
| `opensoma_<versión>_amd64.deb` | Paquete de Ubuntu y Debian: se instala con `apt`, queda en el menú de aplicaciones y trae lo que necesita del sistema | Ubuntu 22.04 o 24.04, Debian 12 |
| `opensoma-<versión>-x86_64.AppImage` | Un solo archivo que se abre sin instalar | Cualquier distribución (Fedora, Arch…) |

Es la misma configuración que el [instalador de Windows](instalador-windows.md) (`desktop/package.json`, sección
`build`), con los destinos de Linux.

> **Estado:** el `.deb` ya se armó, se instaló en Ubuntu y abre proyectos. Si algo falla, anotalo en la sección 7
> (problemas frecuentes).

## 1. Se arma en Linux

El instalador se arma **en una PC con Linux**, no en Windows: la terminal integrada de opensoma (`node-pty`) es código
nativo y se compila para el sistema y para Electron durante el armado. Sirve:

- una PC (o máquina virtual) con **Ubuntu 22.04 o 24.04**: seguí desde la sección 2;
- o **tu PC con Windows**, con **WSL** (un Ubuntu que corre dentro de Windows): seguí la sección 1.1, que tiene todo
  el recorrido.

## 1.1 Desde tu PC con Windows (WSL), paso a paso

WSL es un Ubuntu que corre dentro de Windows. El instalador se arma ahí, sobre una **copia** del código dentro de Linux,
y al final se copian el `.deb` y el `.AppImage` a una carpeta de Windows.

> **Nunca armes sobre `/mnt/d/Workspaces/opensoma`** (la carpeta de Windows vista desde Linux): las dependencias
> (`node_modules`) son distintas en cada sistema, y se rompería el opensoma de Windows. Siempre sobre la copia de `~/`.

### Paso 1 — Instalar WSL con Ubuntu (una sola vez)

Abrí **PowerShell como administrador** (clic derecho en el menú Inicio → **Terminal (Administrador)**):

```powershell
wsl --install -d Ubuntu-24.04
```

Reiniciá la PC cuando lo pida. Después abrí **Ubuntu** desde el menú Inicio: la primera vez te pide un nombre de
usuario y una contraseña **de Linux** (no tienen que ser los de Windows; la contraseña la va a pedir `sudo`).

Si ya tenés WSL, comprobá que tu Ubuntu sea versión 2:

```powershell
wsl -l -v
```

Tiene que decir `2` en la columna `VERSION`.

### Paso 2 — Lo que necesita Ubuntu (una sola vez)

Todo lo que sigue va en la terminal de **Ubuntu**, no en PowerShell.

```bash
sudo apt update
```

```bash
sudo apt install -y git python3 build-essential curl rsync libsecret-tools
```

**Node.js 22** con nvm (sin sudo):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Cerrá la terminal de Ubuntu, abrí una nueva y:

```bash
nvm install 22
```

```bash
node --version
```

Tiene que decir `v22…`.

### Paso 3 — Copiar el código a Linux

Desde Ubuntu, el disco `D:` está en `/mnt/d`. Copiá el código a tu carpeta de Linux, sin las dependencias ni lo
compilado de Windows:

```bash
rsync -a --delete --exclude node_modules --exclude '.next*' --exclude /desktop/dist --exclude /desktop/build --exclude .wrangler --exclude .expo /mnt/d/Workspaces/opensoma/ ~/opensoma/
```

> Las carpetas del armado van con su ruta (`/desktop/build`, con la barra adelante). Antes decía `--exclude build`, y
> eso saca **cualquier** carpeta que se llame `build`: se llevaba la pantalla de armar y editar un equipo, y en Ubuntu
> esa pantalla daba «404». Si tu copia se hizo con el comando viejo, volvé a copiar con este. El armado ahora se
> frena si a la copia le falta un archivo que está en git.

La próxima vez que quieras armar una versión nueva, repetí este mismo comando: actualiza la copia con lo último de
`D:` (y borra de la copia lo que ya no está).

### Paso 4 — Las dependencias

Para el instalador alcanza con las del motor, el panel y opensoma:

```bash
cd ~/opensoma
```

```bash
npm --prefix engine install && npm --prefix panel install && npm --prefix desktop install
```

La primera vez tarda varios minutos. Repetilo después de cada paso 3 por si cambiaron.

### Paso 5 — Armar

```bash
cd ~/opensoma/desktop
```

```bash
npm run dist:linux
```

Qué hace `npm run dist:linux`: sección 5, punto 2.

### Paso 6 — Llevar los instaladores a Windows

```bash
mkdir -p /mnt/d/instaladores-linux
```

```bash
cp ~/opensoma/desktop/dist/*.deb ~/opensoma/desktop/dist/*.AppImage /mnt/d/instaladores-linux/
```

Quedan en `D:\instaladores-linux`, listos para copiar a la PC con Ubuntu. Van **fuera** de
`D:\Workspaces\opensoma` a propósito: el armado del instalador de Windows vuelve a crear `desktop\dist`.

### Paso 7 — Una prueba rápida sin otra PC (opcional)

Windows 11 muestra las ventanas de las apps de WSL, así que podés abrir opensoma de Linux ahí mismo:

```bash
sudo apt install -y ~/opensoma/desktop/dist/opensoma_*_amd64.deb
```

```bash
opensoma
```

Sirve para ver que abre y carga el panel. **No reemplaza la prueba en un Ubuntu de verdad** (sección 6): WSL no
tiene el llavero del escritorio (las claves quedan sin cifrar) ni el menú de aplicaciones. Para desinstalarlo de WSL:
`sudo apt remove opensoma`.

## 2. Qué necesitás en esa PC

Si armás desde Windows, esto ya lo hiciste en la sección 1.1: seguí en la sección 6.

Las herramientas del sistema (compilar `node-pty`, git y las claves cifradas):

```bash
sudo apt update
```

```bash
sudo apt install -y git python3 build-essential curl libsecret-tools
```

**Node.js 22** con nvm (sin sudo):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Cerrá la terminal, abrí una nueva y:

```bash
nvm install 22
```

```bash
node --version
```

## 3. Bajar el código y sus dependencias

Cloná el repositorio (con tu forma habitual de acceso) en una carpeta de Linux, por ejemplo `~/opensoma`, y entrá:

```bash
cd ~/opensoma
```

Las dependencias de todas las partes (motor, panel, opensoma, puente y app):

```bash
npm run install:all
```

## 4. Cambiar la versión (si corresponde)

El número de versión sale de `desktop/package.json` (`"version"`) y va en el nombre de los instaladores. Si es una
versión nueva, subilo ahí antes de armar.

## 5. Armar los instaladores

Un solo paso (compila el panel solo, en `panel/.next-instalador`):

   ```bash
   cd ~/opensoma/desktop
   ```

   ```bash
   npm run dist:linux
   ```

   `npm run dist:linux` hace tres cosas:
   - `scripts/stage.cjs` compila el panel en modo «standalone» (solo los archivos de `node_modules` que usa al
     correr), arranca ese panel para probar que cada pantalla responde, y prepara `desktop/build/opensoma` (con `engine/` y `panel/` adentro, como en el repositorio): el
     motor y el panel compilado, cada uno solo con sus
     dependencias de producción (las de Linux, porque se instalan en esta PC);
   - recompila `node-pty` para Electron (`-c.npmRebuild=true`);
   - `electron-builder --linux` arma el `.deb` y el `.AppImage`.

Si querés armar solo uno: `npx electron-builder --linux deb -c.npmRebuild=true` o
`npx electron-builder --linux AppImage -c.npmRebuild=true` (después de `npm run stage`).

## 6. Qué queda y cómo probarlo

| Archivo | Qué es |
|---------|--------|
| `desktop/dist/opensoma_<versión>_amd64.deb` | El paquete de Ubuntu y Debian |
| `desktop/dist/opensoma-<versión>-x86_64.AppImage` | El que se abre sin instalar |
| `desktop/dist/linux-unpacked/` | La app sin empaquetar: `./opensoma` abre directo. Sirve para probar |

**Instalar el `.deb`** (instala también lo que le falte del sistema):

```bash
sudo apt install ./desktop/dist/opensoma_0.1.0_amd64.deb
```

Queda **opensoma** en el menú de aplicaciones. Para desinstalarlo: `sudo apt remove opensoma`.

**Abrir el `.AppImage`:**

```bash
chmod +x opensoma-0.1.0-x86_64.AppImage
```

```bash
./opensoma-0.1.0-x86_64.AppImage
```

Necesita FUSE: en Ubuntu 22.04 `sudo apt install libfuse2`; en 24.04 `sudo apt install libfuse2t64`.

**Qué comprobar** en una PC sin Node ni el repositorio:

1. Abre el **Inicio** de opensoma.
2. **Abrir carpeta…** con un proyecto de prueba: carga el panel.
3. Las terminales abren (por ejemplo, la consola de una herramienta).
4. **Configuración → Claves**: guarda una clave de prueba cifrada en el llavero del escritorio (si dice que quedó sin
   cifrar, falta `libsecret-tools`).
5. Una sesión corta arranca y termina.

**Para trabajar en varias PCs: la cuenta del repositorio en git.** El tablero del proyecto, la memoria compartida y
las sesiones que pasan de una PC a otra se guardan en el repositorio remoto del proyecto, y para eso git tiene que
poder **subir** con tu cuenta sin preguntar. En Windows lo resuelve el administrador de credenciales de Git; Ubuntu
no trae uno, y sin él opensoma avisa «esta PC puede leer el repositorio remoto pero git no tiene guardada una cuenta
con permiso para subir». Con GitHub, una sola vez en esa PC:

```bash
sudo apt install -y gh
```

```bash
gh auth login
```

(elegí GitHub.com, HTTPS y que inicie sesión en el navegador) y después, para que git use esa sesión:

```bash
gh auth setup-git
```

Con otro servidor (GitLab, Bitbucket, uno de la empresa), lo mismo con su herramienta o una clave SSH. Para probarlo,
`git push` desde la carpeta del proyecto tiene que andar sin pedir usuario.

## 7. Problemas frecuentes

| Qué pasa | Qué hacer |
|----------|-----------|
| Al compilar el panel: `Cannot find module '../../src/app/.../page.js'` en `validator.ts` (pantallas que ya no existen) | Tipos viejos de otra carpeta de compilados (un `panel/.next` de hace semanas que el `rsync` no borra). Ya no pasa: el armado revisa los tipos con `panel/tsconfig.instalador.json`, solo el código y su propia carpeta. Si tu copia es anterior, volvé a copiar (paso 3) |
| «No se pudo guardar en el tablero del proyecto … could not read Username … terminal prompts disabled» (o «git no tiene guardada una cuenta con permiso para subir») al tomar o crear una tarea | git no tiene tu cuenta del repositorio guardada en esa PC: sección 6, «Para trabajar en varias PCs» |
| Falla al compilar `node-pty` | Faltan las herramientas de compilación: `sudo apt install -y build-essential python3` y armá de nuevo |
| Se arma el `.AppImage` pero el `.deb` falla con `Please specify project homepage` | Falta `"homepage"` en `desktop/package.json` (versiones de antes del 10/11/2026). Ya está agregado: actualizá la copia (sección 1.1, paso 3) y armá de nuevo |
| `Falta compilar el panel en panel/.next…` | Paso 5.1 |
| `npm ci falló en …` | `npm run install:all` en la raíz, y de nuevo |
| El `.AppImage` no abre y habla de FUSE | Instalá `libfuse2` (22.04) o `libfuse2t64` (24.04) |
| Al abrir dice `error while loading shared libraries: libasound.so.2` (u otra `lib….so`) | Falta una librería del sistema que la app necesita. Pasa en un Ubuntu mínimo o en WSL con un instalador anterior a que el `.deb` la pidiera. Para esa: `sudo apt install -y libasound2t64` (24.04) o `libasound2` (22.04). Para todas de una vez: `sudo apt install -y libasound2t64 libgbm1 libdrm2 libxkbcommon0` |
| El `.AppImage` no abre y habla de *sandbox* (Ubuntu 24.04) | Ubuntu limita los sandbox de las apps que no vienen instaladas: usá el `.deb`, o abrilo con `--no-sandbox` para probar |
| Armaste desde WSL sobre `/mnt/d/…` (o `/mnt/c/…`) y el opensoma de Windows dejó de abrir terminales | Se recompiló `node-pty` para Linux en la carpeta de Windows: en Windows, `npm install` en `desktop` de nuevo, y armá desde la copia de `~/opensoma` (sección 1.1, paso 3) |
| `wsl --install` dice que falta la virtualización | Hay que activarla en la BIOS de la PC (suele llamarse *Intel VT-x* o *AMD-V / SVM*) y volver a correr el comando |
| En Ubuntu, **Armar equipo a mano** o **editar un equipo** da «404» | La copia a WSL se hizo con `--exclude build` (el comando de antes) y le faltaba esa pantalla. Volvé a copiar con el comando del paso de arriba y armá de nuevo |
| Instalé el `.deb` y es la versión anterior | El armado se cortó y copiaste un instalador viejo que había quedado en `desktop/dist`. Ahora el armado borra los anteriores al empezar: si no hay un `.deb` nuevo, mirá el error en la terminal. (Pasaba que la prueba del final dejaba el armado «Stopped», sin error; ya está corregido) |
| En WSL, `npm run dist:linux` tarda mucho o se queda sin memoria | WSL usa por defecto la mitad de la memoria de la PC: cerrá programas pesados de Windows mientras arma |

## 8. Pendiente

- **Firma y repositorio de paquetes:** hoy el `.deb` se reparte como archivo; no hay un repositorio `apt`.
- **ARM (arm64):** solo x64 por ahora.
- **Actualizaciones automáticas:** todavía no; se instala la versión nueva encima.

### Si tenías instalada la versión que se llamaba «opensoma Studio»

El paquete pasó de `opensoma-studio` a **`opensoma`**, y el programa se abre con `opensoma` (antes `opensoma-studio`).

- Al instalar el `.deb` nuevo, `apt` **saca el paquete anterior** solo (el nuevo lo reemplaza): no quedan los dos.
- La configuración se mueve sola de `~/.config/opensoma Studio` a `~/.config/opensoma` la primera vez que abre.
- **Puede hacer falta volver a vincular el celular**: en Linux esa vinculación se guarda cifrada con una clave del
  llavero que lleva el nombre de la app, y el nombre cambió. Las claves de Configuración → Claves no se ven afectadas.
