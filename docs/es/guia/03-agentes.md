# 3. Instalar los agentes

opensoma no trae modelos propios: hace trabajar en equipo a las herramientas de IA que tengas instaladas.
Cada una se instala y se **inicia sesión una vez** con tu cuenta. opensoma nunca ve tus contraseñas: usa la
sesión que deja cada herramienta en tu PC.

| Herramienta | Comando | Cuenta | Costo | En el equipo backend |
|---|---|---|---|---|
| [Claude Code](#31-claude-code) | `claude` | Claude Pro | USD 20/mes | dev-backend ×2 |
| [Codex](#32-codex) | `codex` | ChatGPT Plus | USD 20/mes | tech-lead, tester, devops |
| [Cursor](#33-cursor) | `agent` | La de la empresa | Sin costo para vos | analista, arquitecto, reviewer |
| [OpenCode](#34-opencode) | `opencode` | No necesita | Gratis | documentador (y devops en la variante local) |
| [Kiro](#35-kiro) | `kiro-cli` | Kiro Free | Gratis (50 créditos/mes) | Solo en la variante `backend-java-kiro` |
| [Kilo Code](#36-kilo-code) | `kilo` | Kilo (gratis) | Gratis con sus modelos free; el resto, por uso | Probada |
| [CodeBuddy](#37-codebuddy) | `codebuddy` | CodeBuddy internacional (gratis) | Gratis (100 créditos/mes + 250 de bienvenida) | Experimental |
| [Qoder](#38-qoder) | `qodercli` | Qoder (gratis) | Gratis (créditos del plan) | Probada |
| [GitHub Copilot](#39-github-copilot) | `copilot` | GitHub con Copilot (Free alcanza) | Gratis con el plan Free (pocos pedidos al mes) | Publicar y revisar el pull request; último respaldo |
| [Antigravity CLI](#310-antigravity-cli) | `agy` | Google (plan de empresa o clave de API) | Según el plan | Experimental |
| [Qwen Code](#311-qwen-code) | `qwen` | Clave de un proveedor (DashScope, OpenRouter…) | Por uso del proveedor | Experimental |
| [Mistral Vibe](#312-mistral-vibe) | `vibe` | Clave de API de Mistral | Por uso (Mistral tiene un nivel gratis) | Experimental |
| [MiMo Code](#313-mimo-code) | `mimo` | Xiaomi MiMo (o ChatGPT, u otro proveedor) | Por uso, con saldo en la plataforma de Xiaomi | Experimental |

Para pasar una herramienta a otra cuenta (por ejemplo, cuando se te acabaron los créditos de una), mirá
[10. Cambiar de cuenta](10-cambiar-de-cuenta.md).

> Si no instalás alguna, opensoma lo avisa antes de arrancar y ese agente trabaja con su respaldo
> (por ejemplo: sin Kiro, el analista usa Claude Code).

> **Recordá:** después de cada instalación, cerrá PowerShell y abrilo de nuevo.

---

## 3.1 Claude Code

**Instalar:**

```powershell
irm https://claude.ai/install.ps1 | iex
```

Si al final dice que agregues una carpeta al PATH (por ejemplo `C:\Users\<vos>\.local\bin`), agregala igual
que la de Maven (documento 1, paso 1.6).

**Iniciar sesión** (con tu cuenta de Claude Pro):

```powershell
claude
```

Elegí **Claude account with subscription** y seguí los pasos en el navegador. Cuando vuelva a la terminal,
escribí `/exit`.

**Verificar:**

```powershell
claude -p "Respondé solo: hola"
```

Tiene que responder `hola`.

---

## 3.2 Codex

Codex viene incluido en **ChatGPT Plus** (USD 20/mes). Se contrata en https://chatgpt.com → tu nombre →
**Mejorar plan** → **Plus**.

**Instalar:**

```powershell
npm install -g @openai/codex
```

**Iniciar sesión:**

```powershell
codex login
```

Se abre el navegador: elegí **Sign in with ChatGPT** con la cuenta del plan Plus.
No uses la opción de API key: esa se cobra por uso, aparte del plan.

**Verificar:**

```powershell
codex login status
```

Tiene que decir `Logged in using ChatGPT`.

```powershell
codex exec --skip-git-repo-check "Respondé solo: hola"
```

> En Windows, opensoma corre Codex con su sandbox en modo "unelevated" (lee y escribe solo en la carpeta del
> proyecto). No hace falta configurar nada.

---

## 3.3 Cursor

El analista, el arquitecto y el reviewer usan el **agente de Cursor por línea de comandos** (CLI), con la cuenta de la
empresa.
El editor de Cursor es opcional (sirve para mirar el código), pero la CLI es obligatoria.

**Instalar la CLI:**

```powershell
irm 'https://cursor.com/install?win32=true' | iex
```

**Editor (opcional):**

```powershell
winget install --id Anysphere.Cursor -e
```

**Iniciar sesión** (con la cuenta de la empresa):

```powershell
agent login
```

**Verificar:**

```powershell
agent status
```

```powershell
agent -p "Respondé solo: hola" --model auto
```

> Si `agent` no se encuentra, probá `cursor-agent`. opensoma busca los dos nombres solo.

---

## 3.4 OpenCode

OpenCode es el agente que en este equipo trabaja con **modelos locales** (Ollama). No necesita cuenta:
opensoma le configura Ollama solo, en el `opencode.json` del proyecto.

**Instalar:**

```powershell
npm install -g opencode-ai
```

**Verificar:**

```powershell
opencode --version
```

> Opcional: si algún día querés usar OpenCode con un proveedor en la nube, se configura con
> `opencode auth login`. Para este equipo no hace falta.

---

## 3.5 Kiro

Kiro se usa solo en la variante `backend-java-kiro`: ahí el analista, el arquitecto y el documentador usan la **CLI de
Kiro** con el plan gratis (50 créditos por mes; una corrida usa entre 2 y 5).

**Requisito:** el Visual C++ Redistributable (documento 1, paso 1.7). Sin él, `kiro-cli` no hace nada al
ejecutarlo.

**Instalar:**

```powershell
irm 'https://cli.kiro.dev/install.ps1' | iex
```

opensoma, en vez del comando, te muestra la página de descargas de Kiro (https://kiro.dev/downloads).

**Iniciar sesión:**

```powershell
kiro-cli login
```

Se abre el navegador: entrá con Google, GitHub o AWS Builder ID. Si no tenés cuenta, se crea ahí con el plan Free.

**Verificar:**

```powershell
kiro-cli whoami
```

```powershell
kiro-cli chat --no-interactive "Respondé solo: hola"
```

---

## 3.6 Kilo Code

Kilo Code es una variante de OpenCode con **modelos gratis** (con límites de uso) a través de la cuenta de Kilo.
Lo que pase de los modelos gratis se paga por uso. Está **probada en sesiones reales** y aparece entre las probadas al
elegir la herramienta de un rol. Recibe el tablero y las integraciones (Notion…) por MCP en el `kilo.json` del
proyecto, que arma opensoma.

**Instalar:**

```powershell
npm install -g @kilocode/cli
```

**Iniciar sesión:**

```powershell
kilo auth login
```

En la lista de proveedores elegí **Kilo** (no Anthropic ni OpenAI). Se abre el navegador para entrar con tu cuenta
de Kilo; si no tenés, se crea ahí.

**Verificar:**

```powershell
kilo auth list
```

Tiene que aparecer Kilo con tu cuenta. Para ver los modelos que tenés (los gratis incluidos):

```powershell
kilo models
```

```powershell
kilo run "Respondé solo: hola"
```

> Para usarlo vos directamente, `kilo` sin nada abre su consola (igual que OpenCode).

**Modelo:** si en el equipo dejás el modelo en automático, opensoma usa `kilo/kilo-auto/free`, que elige un modelo
gratis que acepte herramientas (leer y escribir archivos). Si elegís otro gratis de la lista, fijate que acepte
herramientas: si no, el paso falla con *"No endpoints found that support tool use"* y opensoma lo pasa a la
siguiente herramienta del rol.

---

## 3.7 CodeBuddy

CodeBuddy es el agente de Tencent, con un plan **gratis**: 100 créditos por mes y 250 de regalo la primera vez
que entrás (vencen a los 14 días). Trae varios modelos (DeepSeek, GLM, Kimi, GPT, Gemini…). En opensoma es
**experimental**: probalo primero en un rol de revisión. Recibe el tablero y las integraciones (Notion…) por MCP.

**Instalar:**

```powershell
npm install -g @tencent-ai/codebuddy-code
```

**Iniciar sesión:**

```powershell
codebuddy
```

Te pregunta cómo entrar. Bajá con la flecha hasta **Log in via International Site** y apretá Enter (el sitio
chino pide un teléfono de China y los créditos gratis de arriba son los del internacional). Se abre el navegador:
entrá con Google, GitHub o tu correo; si no tenés cuenta, se crea ahí. Cuando vuelva a la terminal, escribí
`/exit`.

**Verificar:**

```powershell
codebuddy -p "Respondé solo: hola"
```

Tiene que responder `hola`. Para ver cuánto usaste, abrí `codebuddy` y escribí `/stats`.

> CodeBuddy no tiene `logout` ni `whoami` como comandos sueltos: se hacen desde adentro de su consola con
> `/logout`, `/login` y `/status` (ver [10. Cambiar de cuenta](10-cambiar-de-cuenta.md#codebuddy)).

**Modelo:** si en el equipo lo dejás en automático, CodeBuddy usa su modelo por defecto. Si querés elegir uno,
la lista de modelos aparece en `codebuddy --help` (opción `--model`).

---

## 3.8 Qoder

Qoder CLI (`qodercli`) trae un plan **gratis con créditos**. Está **probada en sesiones reales** y aparece entre las
probadas al elegir la herramienta de un rol. Recibe el tablero de opensoma y las integraciones (Notion…) por MCP, y responde en
el mismo formato que Claude Code (se ve en vivo en la sesión).

**Instalar** (Node 20 o más nuevo):

```powershell
npm install -g @qoder-ai/qodercli
```

En Mac y Linux, Qoder recomienda su instalador: `curl -fsSL https://qoder.com/install | bash`.

**Iniciar sesión:**

```powershell
qodercli login
```

Se abre el navegador: entrá con tu cuenta de Qoder (o creala ahí).

**Verificar:**

```powershell
qodercli status
qodercli -p "Respondé solo: hola"
```

`status` muestra tu correo (tarda unos segundos; opensoma lo recuerda 10 minutos para no demorar la pantalla de
herramientas). La segunda línea tiene que responder `Hola`.

**Modelo:** dejalo en automático: Qoder elige el modelo según tus créditos. Con el modelo automático informa los
créditos que usó, pero no los tokens (Observabilidad muestra las llamadas sin tokens).

**Solo lectura:** Qoder no tiene un modo de "solo mirar". Si lo ponés en un rol de solo lectura (un revisor),
opensoma se lo pide en la orden de cada paso.

---

## 3.9 GitHub Copilot

Copilot CLI lo usan los equipos para la **entrega** (publicar la rama, abrir y revisar el pull request) y como
último respaldo de otros roles. Con el plan **Free** de GitHub alcanza para empezar (trae pocos pedidos por mes).

**Instalar:**

```powershell
npm install -g @github/copilot
```

**Iniciar sesión:**

```powershell
copilot login
```

Se abre el navegador para autorizar con tu cuenta de **GitHub** (la que tiene Copilot activado; en github.com →
Settings → Copilot activás el plan Free si todavía no lo tenés). opensoma te lo muestra como `copilot` y después
`/login`: sirve cualquiera de las dos.

**Verificar:**

```powershell
copilot --version
copilot -p "Respondé solo: hola"
```

Para ver o cambiar de cuenta: entrá con `copilot` y escribí `/user` (ver [10. Cambiar de cuenta](10-cambiar-de-cuenta.md#github-copilot)).

> Para que el equipo pueda **publicar el pull request** también hace falta la CLI de GitHub con tu sesión:
> `winget install --id GitHub.cli -e` y después `gh auth login`.

---

## 3.10 Antigravity CLI

La CLI de Antigravity (`agy`) es la herramienta de Google que reemplazó a Gemini CLI para las cuentas de Google.
Trae modelos Gemini y también de otras marcas (`agy models` los lista). En opensoma es **experimental**.

> **Ojo con los términos:** Google no permite usarla desde otras aplicaciones con planes **personales** (gratis o
> Google One). Usala en opensoma con un plan de empresa (Workspace) o con una clave de API.

**Instalar:**

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

Queda en `%LOCALAPPDATA%\agy\bin\agy.exe` (opensoma la encuentra ahí aunque no esté en el PATH).

**Iniciar sesión:** abrí `agy` una vez en la terminal y seguí los pasos (se abre el navegador para entrar con tu
cuenta de Google). Después salí con `/exit`.

**Verificar:**

```powershell
agy models
agy -p "Respondé solo: hola"
```

`models` tiene que listar modelos (si pide iniciar sesión, repetí el paso anterior) y la segunda línea responder
`Hola`.

**MCP (tablero e integraciones):** opensoma los deja en `.agents/mcp_config.json` del proyecto cuando compila el
equipo, y Antigravity los lee de ahí. `agy mcp list` **no** los muestra (solo lista los globales, de
`~/.gemini/config/mcp_config.json`): es normal.

**Solo lectura:** en un rol de solo lectura (un revisor) opensoma la corre en su modo **plan** y le permite, solo para
ese paso, las herramientas del MCP (sin eso no podría usar el tablero). No cambia tu configuración.

**Modelo:** en el rol podés poner uno de los que lista `agy models`; sin modelo usa el que tengas elegido en la
herramienta.

---

## 3.11 Qwen Code

Qwen Code (`qwen`) es de Alibaba. **El plan gratis con cuenta Qwen cerró en abril de 2026**: ahora se usa con la
clave de un proveedor (DashScope de Alibaba Cloud, OpenRouter u otro compatible con OpenAI). En opensoma es
**experimental**.

**Instalar:**

```powershell
npm install -g @qwen-code/qwen-code
```

**Elegir el proveedor (una vez):** abrí `qwen` en la terminal, escribí `/auth` y elegí el proveedor; la clave se
carga ahí, en la herramienta (no la pegues en opensoma ni en el chat). Después salí con `/quit`.

Si te saltás este paso, cada paso de la sesión falla con **"No auth type is selected"**.

**Verificar:**

```powershell
qwen --version
qwen "Respondé solo: hola"
```

**MCP (tablero e integraciones):** van en `.qwen/settings.json` del proyecto. `qwen mcp list` los muestra como
**"Pending approval"**: es normal, opensoma corre los pasos con aprobación automática y ahí sí se cargan.

**Solo lectura:** su modo plan no deja usar el tablero, así que en un rol de solo lectura opensoma se lo pide en la
orden de cada paso.

**Modelo:** el del proveedor que elegiste (por ejemplo `qwen3-coder-plus`), en el campo **modelo** del rol.

---

## 3.12 Mistral Vibe

Mistral Vibe (`vibe`) usa los modelos de Mistral (Devstral) con tu **clave de API de Mistral**, que se saca en
[console.mistral.ai](https://console.mistral.ai) (tiene un nivel gratis). En opensoma es **experimental**.

**Instalar** (necesita [uv](https://docs.astral.sh/uv/)):

```powershell
uv tool install mistral-vibe
```

Queda en `%USERPROFILE%\.local\bin\vibe.exe`.

**Cargar la clave (una vez):**

```powershell
vibe --setup
```

La guarda en el llavero del sistema (Administrador de credenciales en Windows). Otra opción es cargarla en
**opensoma → Configuración → Claves** como `MISTRAL_API_KEY`; así opensoma muestra "clave de API" como cuenta.

**Verificar:**

```powershell
vibe --prompt "Respondé solo: hola"
```

Puede avisar *"Reading API keys from the system keyring"*: es normal.

**MCP (tablero e integraciones):** Vibe no lee un archivo del proyecto: opensoma le pasa el tablero y las
integraciones del rol en cada paso (variable `VIBE_MCP_SERVERS`), con las claves solo en memoria.

**Solo lectura:** sin aprobación automática Vibe rechaza toda herramienta (también el tablero), así que en un rol de
solo lectura opensoma se lo pide en la orden de cada paso.

**Modelo:** no se elige desde opensoma: usa el de la configuración de Vibe (`~/.vibe/config.toml`).

---

## 3.13 MiMo Code

MiMo Code (`mimo`) es de Xiaomi y está hecho sobre OpenCode (se usa igual que Kilo Code). Trae los modelos MiMo
(`mimo-v2.6-pro`, `mimo-v2.6-flash`) y también se puede conectar a otros proveedores. En opensoma es
**experimental**.

**Instalar:**

```powershell
powershell -ep Bypass -c "irm https://mimo.xiaomi.com/install.ps1 | iex"
```

En Mac y Linux: `curl -fsSL https://mimo.xiaomi.com/install | bash`. Queda en `%USERPROFILE%\.mimocode\bin\mimo.exe`.

**Iniciar sesión:** abrí `mimo` una vez. La primera vez te deja elegir: cuenta de la **plataforma Xiaomi MiMo**
(se abre el navegador), tu cuenta de **ChatGPT**, o la clave de otro proveedor de la lista. Para ver qué quedó
cargado:

```powershell
mimo providers list
```

> **Saldo:** con la plataforma de Xiaomi se paga por uso. Si la cuenta no tiene saldo, cada pedido responde
> **"Insufficient account balance"**; opensoma lo toma como "sin créditos" y pasa el rol a su respaldo. Cargá saldo
> en la plataforma de Xiaomi MiMo o conectá otro proveedor.

**Verificar:**

```powershell
mimo models
mimo run "Respondé solo: hola"
```

`models` tiene que listar modelos (por ejemplo `xiaomi/mimo-v2.6-flash`) y la segunda línea responder `Hola`.

**MCP (tablero e integraciones):** opensoma los deja en `mimocode.json` del proyecto (formato de OpenCode). Dentro
del proyecto, `mimo mcp list` tiene que mostrar **✓ opensoma connected**. Las integraciones remotas con clave
(Notion…) le llegan en cada paso por la variable `MIMOCODE_CONFIG_CONTENT`, sin escribir la clave en disco.

**Solo lectura:** sin aprobación automática rechaza todos los permisos (también el del tablero), así que en un rol
de solo lectura opensoma se lo pide en la orden de cada paso.

**Modelo:** en el rol, uno de los que lista `mimo models` (el selector del panel los muestra). Para empezar barato,
`xiaomi/mimo-v2.6-flash`.

---

## Cambiar de cuenta

Para ver con qué cuenta está cada herramienta, cerrar sesión y entrar con otra, mirá
[10. Cambiar de cuenta en cada herramienta](10-cambiar-de-cuenta.md). La cuenta de cada una también se ve en opensoma
(pantalla de inicio, Inicio del panel y Configuración → Herramientas de IA).

---

## Otras herramientas

opensoma soporta más de 30 herramientas. La pantalla de inicio de opensoma las muestra todas: las que no tenés
instaladas aparecen apagadas y, si tocás una, te muestra cómo instalarla y cómo iniciar sesión. A medida que las
probemos, se suman a este documento.

---

## ✔ Verificación del paso 3

**1. Que cada una tenga sesión.** Abrí opensoma: la pantalla de inicio (y **Configuración → Herramientas de IA** en el
panel) muestra todas las herramientas instaladas con su estado (**lista** o **sin sesión**) y **la cuenta** (el
correo) con la que está cada una. Si alguna dice "sin sesión", repetí su paso de **Iniciar sesión**.

Cuando ya tengas un proyecto con su equipo (documentos 5 y 6), **Revisar que esté todo listo** (Sesiones → Nueva sesión) revisa las
herramientas que usa ese equipo y dice cómo arreglar lo que falte.

**2. Que respondan.** En el inicio de opensoma, tocá cada herramienta: muestra los modelos que tiene (opensoma se los
pregunta). Tiene que haber modelos en **claude-code**, **codex**, **opencode**, **cursor** y **kiro**. Kilo Code y MiMo Code
listan los suyos; CodeBuddy, Qoder, GitHub Copilot y las otras del catálogo (Antigravity, Qwen Code, Mistral Vibe) muestran
**auto**: los modelos de Antigravity se ven con `agy models`. Si alguna dice "no instalada",
revisá su sección. (El bloque **ollama** se completa en el documento siguiente.)

Seguí con [4. Ollama y modelos locales](04-ollama-modelos-locales.md).
