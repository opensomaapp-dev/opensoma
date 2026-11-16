# 15 · Instalar opensoma en Linux (Ubuntu)

> En Windows seguí los documentos [1](01-preparar-windows.md) y [2](02-instalar-opensoma.md); las herramientas de IA,
> en [3](03-agentes.md). En Linux y macOS, opensoma (**Configuración → Herramientas de IA**) sugiere el comando de
> instalación de ese sistema.

Guía para instalar opensoma en **Ubuntu 22.04 o 24.04** (escritorio), con las herramientas de IA en la nube
(sin modelos locales), y comprobar que todo funciona con un proyecto de prueba.

## Qué necesitás

| Archivo | Qué es |
|---------|--------|
| `opensoma_<versión>_amd64.deb` | El instalador para Ubuntu y Debian (recomendado) |
| `opensoma-<versión>-x86_64.AppImage` | La app en un solo archivo, sin instalar (otras distribuciones) |
| `proyecto-prueba/` | Un proyecto chico en Python (registro de gastos) con su equipo (`team.yaml`) y un pedido (`REQUEST.md`) |

Cómo se arman: [Instalador de Linux](../escritorio/instalador-linux.md). macOS todavía no tiene instalador propio.

## Cómo seguir esta guía

- Todo va en una **Terminal** (Ctrl+Alt+T). Cada comando en su bloque: copiá, pegá, Enter.
- Después de instalar algo que agrega comandos, **cerrá la terminal y abrí una nueva**.
- **Claves y contraseñas:** nunca en archivos, en el chat ni en la línea de comandos. Las claves de API se
  cargan en opensoma (**Configuración → Claves**). En Linux se guardan cifradas en el llavero del escritorio
  (GNOME Keyring o KWallet) con `secret-tool`, del paquete `libsecret-tools` (paso 1.1). Si no está instalado o
  abrís opensoma sin escritorio (por SSH), quedan en `~/.opensoma/secrets.json`, un archivo que solo puede leer tu
  usuario (como las claves de ssh), y Claves te avisa que en esa PC están sin cifrar. Los inicios de sesión de cada
  herramienta se hacen en su ventana o en el navegador.

**Estado:** el instalador de Linux todavía no se probó de punta a punta: la sección «Qué mirar para dar Linux por
bueno» (paso 5) es la lista para esa primera prueba.

---

## Paso 1 — Requisitos

### 1.1 Herramientas del sistema

```bash
sudo apt update
```

```bash
sudo apt install -y git python3 curl libsecret-tools
```

(`libsecret-tools` trae `secret-tool`, con el que las claves se guardan cifradas en el llavero del escritorio; el
`.deb` ya lo pide, pero con el `.AppImage` hay que instalarlo. En Fedora es `libsecret`; en Arch, `libsecret`.)

### 1.2 Node.js 22 con nvm (sin sudo)

opensoma no lo necesita (trae todo adentro), pero varias herramientas de IA se instalan con `npm` (paso 4).

```bash
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

Cerrá la terminal y abrí una nueva:

```bash
nvm install 22
```

```bash
node --version
```

Tiene que decir `v22…`.

### 1.3 Tu nombre en git

Los commits de las sesiones salen con estos datos:

```bash
git config --global user.name "Tu Nombre"
```

```bash
git config --global user.email "tu@correo.com"
```

---

## Paso 2 — Instalar opensoma

**Con el `.deb`** (Ubuntu, Debian), desde la carpeta donde lo tenés:

```bash
sudo apt install ./opensoma_<versión>_amd64.deb
```

Instala también lo que le falte del sistema y deja **opensoma** en el menú de aplicaciones. Para actualizar,
instalá el `.deb` nuevo de la misma forma; tus proyectos y tu configuración (`~/.opensoma`) no se tocan. Para
desinstalarlo: `sudo apt remove opensoma`.

**Con el `.AppImage`** (otras distribuciones):

```bash
chmod +x opensoma-<versión>-x86_64.AppImage
```

```bash
./opensoma-<versión>-x86_64.AppImage
```

Necesita FUSE: en Ubuntu 22.04 `sudo apt install libfuse2`; en 24.04 `sudo apt install libfuse2t64`.

---

## Paso 3 — Abrir opensoma

Buscá **opensoma** en las aplicaciones. Se abre el **Inicio**.

---

## Paso 4 — Las herramientas de IA

opensoma hace trabajar en equipo a las herramientas que tengas instaladas, con tu sesión de cada una. Para
el proyecto de prueba alcanza con **Claude Code y Codex**; OpenCode es para OpenRouter.

### 4.1 Claude Code

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Cerrá y abrí la terminal:

```bash
claude
```

Elegí **Claude account with subscription**, seguí los pasos en el navegador y escribí `/exit`. Verificá:

```bash
claude -p "Respondé solo: hola"
```

### 4.2 Codex

```bash
npm install -g @openai/codex
```

```bash
codex login
```

Elegí **Sign in with ChatGPT**. Verificá:

```bash
codex exec --skip-git-repo-check "Respondé solo: hola"
```

### 4.3 OpenCode (para OpenRouter)

```bash
npm install -g opencode-ai
```

Si tenés crédito en OpenRouter, cargá la clave en opensoma: **Configuración → Claves** → nombre
`OPENROUTER_API_KEY`. Después, en **Editar equipo**, un rol con **OpenCode** y un modelo `openrouter/…`.

### 4.4 Otras (opcionales)

| Herramienta | Instalar | Iniciar sesión |
|---|---|---|
| Cursor | `curl https://cursor.com/install -fsS \| bash` | `agent login` |
| GitHub Copilot | `npm install -g @github/copilot` | `copilot login` |
| Kiro | `curl -fsSL https://cli.kiro.dev/install \| bash` | `kiro-cli login` |
| Qoder | `npm install -g @qoder-ai/qodercli` | `qodercli login` |

Después de instalar, cerrá y abrí opensoma: en **Configuración → Herramientas de IA** tienen que aparecer
instaladas y con sesión.

---

## Paso 5 — Proyecto de prueba (registro de gastos en Python)

Un proyecto chico para comprobar el recorrido completo en Linux: planificar, programar, verificar con las
pruebas, revisar, documentar y guardar todo en git.

- **Código:** `gastos/registro.py` (alta, listado y total por categoría) con sus pruebas en `tests/`.
- **Equipo** (`team.yaml`): tech-lead (Claude Code) → dev (Codex) → revisor (Claude Code, puede devolver) →
  documentador (OpenCode) al cierre. Cada rol con su respaldo. Frena una vez para que apruebes el plan.
- **Verificación:** `python3 -m unittest` (opensoma la corre después de cada tarea).
- **Pedido** (`REQUEST.md`): exportar e importar gastos en CSV y total por mes, con pruebas.

> Si no tenés OpenCode con un modelo, cambiá el documentador a Claude Code en **Editar equipo** (o en
> `team.yaml`, `tool: claude-code`).

### 5.1 Prepararlo

```bash
cp -r ~/Descargas/opensoma-linux/proyecto-prueba ~/gastos
```

```bash
cd ~/gastos && git init && git add -A && git commit -m "Inicio"
```

```bash
python3 -m unittest
```

Tiene que decir `OK` (3 pruebas).

### 5.2 Correrlo desde opensoma

1. **Abrir carpeta…** → `~/gastos`.
2. **Equipos**: tiene que aparecer **prueba-linux** con sus 4 roles.
3. **Sesiones → Nueva sesión**:
   - **Qué hay que construir:** `Exportar e importar gastos en CSV y total por mes.`
   - **Especificación → Archivos → Elegir archivos…** → `REQUEST.md`.
   - **Poner a trabajar al equipo.**
4. Aprobá el plan del tech-lead.
5. Al terminar: `python3 -m unittest` pasa con las pruebas nuevas, el README tiene el ejemplo y los cambios
   están en la rama `feature/<id>` con tus datos de git:

```bash
git log --oneline --all | head
```

### Qué mirar para dar Linux por bueno

| Qué | Dónde |
|---|---|
| opensoma abre y muestra el proyecto | La app |
| Elegir archivos abre el diálogo de archivos de Ubuntu | Nueva sesión → Especificación |
| La terminal integrada de opensoma funciona | Configuración → Consolas |
| Los pasos corren y se ven en vivo | La sesión → actividad |
| La verificación (`python3 -m unittest`) se corre y su resultado aparece | La sesión |
| Los commits salen con tu nombre, en `feature/<id>` | `git log` |

Si algo de esto falla, anotá qué pantalla y el mensaje, y copiá el final del registro del panel de opensoma:

```bash
tail -50 ~/.config/opensoma/logs/panel.log
```

---

## Problemas frecuentes

| Qué pasa | Qué hacer |
|---|---|
| opensoma no abre desde el menú | Abrilo desde la terminal para ver el error: `opensoma` (con el `.deb`) o el `.AppImage`. |
| Error de "SUID sandbox" o "user namespaces" al abrir opensoma | Ubuntu 24.04 restringe el sandbox de las apps que no vienen instaladas: usá el `.deb`, o abrí el `.AppImage` con `--no-sandbox` para probar. |
| El `.AppImage` no abre y habla de FUSE | Instalá `libfuse2` (22.04) o `libfuse2t64` (24.04). |
| Al abrir dice `error while loading shared libraries: libasound.so.2` (u otra `lib….so`) | Falta una librería del sistema que la app necesita. Pasa en un Ubuntu mínimo o en WSL con un instalador anterior a que el `.deb` la pidiera. Para esa: `sudo apt install -y libasound2t64` (24.04) o `libasound2` (22.04). Para todas de una vez: `sudo apt install -y libasound2t64 libgbm1 libdrm2 libxkbcommon0` |
| Elegir archivos no abre el diálogo | Escribí la ruta del archivo en el campo y tocá **Sumar**. |
| Claves dice "Ahora no están cifradas: opensoma no encontró el llavero de tu sesión" | Falta `secret-tool`: `sudo apt install -y libsecret-tools` y volvé a abrir opensoma. Si ya está, abrí opensoma desde la sesión del escritorio (no por SSH) con el llavero desbloqueado. La próxima vez que guardes una clave, las que estaban en el archivo pasan al llavero. |
| Una herramienta aparece "sin sesión" | Repetí su login (paso 4) y volvé a abrir opensoma. |
| Una herramienta instalada figura "No instalada" (por ejemplo Codex) | Con una versión anterior de opensoma pasaba con todo lo instalado con `npm install -g` usando nvm: actualizá opensoma. Si sigue, abrí una terminal y fijate que el comando ande ahí (`codex --version`); si en la terminal tampoco anda, falta instalarla. Después, en el inicio, tocá **Actualizar** |
| Al abrir un proyecto vuelve al inicio | Pasaba con una versión anterior instalada con el `.deb` o el `.AppImage`: actualizá opensoma. Si sigue, el inicio muestra el motivo arriba («No se pudo abrir el proyecto: …») |
| Mobile queda en «Esperando la conexión con el puente…» y nunca conecta | Pasaba con una versión anterior cuando los datos guardados de la PC eran de otra instalación: actualizá opensoma (ahora se recupera sola; después hay que entrar de nuevo a la cuenta y vincular el celular). Si sigue, la pantalla muestra el motivo |
| Instalé la versión nueva y sigue fallando igual que antes | Puede haber quedado instalada una versión vieja (se llamaba "opensoma Studio"): sacá las dos con `sudo apt remove -y opensoma opensoma-studio`, instalá de nuevo el `.deb` nuevo (`opensoma_<versión>_amd64.deb`, sin "studio" en el nombre) y abrila con `/opt/opensoma/opensoma` para estar seguro de cuál corre |
