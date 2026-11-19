# 10. Cambiar de cuenta en cada herramienta

Cada herramienta de IA trabaja con **la cuenta con la que iniciaste sesión en su programa de terminal (CLI)**. opensoma
no guarda esa sesión: usa la que deja cada herramienta en tu PC. Así que, si tenés varias cuentas (distintos mails),
podés **cerrar sesión con una y entrar con otra** para usar el cupo o los créditos de esa cuenta.

> **Importante:** los términos de uso de cada servicio dicen cómo se pueden usar sus cuentas. Usá cuentas que sean
> tuyas y respetá esos términos.

> **Con qué cuenta está cada una** se ve sin abrir la terminal: en la pantalla de inicio de opensoma (debajo del
> estado de cada herramienta), en el cuadro **Herramientas de IA** del Inicio del panel y en **Configuración →
> Herramientas de IA**. OpenCode y CodeBuddy no lo informan: ahí no aparece.

## Antes de cambiar

1. **Pausá la sesión de opensoma** que esté trabajando (la app → la sesión → **Detener**). Un agente que ya está
   corriendo sigue con la cuenta con la que arrancó; cambiar en el medio puede cortarle el paso.
2. Abrí una **PowerShell** (o la terminal de opensoma). Los comandos de login abren el navegador para entrar.
3. Cambiá la cuenta con los comandos de abajo.
4. **Avisale a opensoma** que esa herramienta ya tiene uso (ver [Después de cambiar](#después-de-cambiar)).
5. **Retomá** la sesión.

## Resumen

| Herramienta | Ver con qué cuenta estás | Cerrar sesión | Entrar con otra cuenta |
|---|---|---|---|
| Claude Code | `claude auth status` | `claude auth logout` | `claude auth login` |
| Codex | `codex login status` | `codex logout` | `codex login` |
| Cursor | `agent status` | `agent logout` | `agent login` |
| Kiro | `kiro-cli whoami` | `kiro-cli logout` | `kiro-cli login` |
| GitHub Copilot | `copilot` → `/user` | `copilot` → `/logout` | `copilot login` |
| OpenCode | `opencode auth list` | `opencode auth logout` | `opencode auth login` |
| Kilo Code | `kilo profile` | `kilo auth logout` | `kilo auth login` (elegí **Kilo**) |
| CodeBuddy | `codebuddy` → `/status` | `codebuddy` → `/logout` | `codebuddy` → `/login` |
| Qoder | `qodercli status` | — | `qodercli login` (entrás con la otra cuenta en el navegador) |
| Gemini CLI | Configuración → Claves | — | cambiá `GEMINI_API_KEY` en Configuración → Claves |
| Antigravity CLI | `agy` (lo muestra al abrir) | `agy` → `/logout` | `agy` → `/login` |
| Qwen Code | `qwen` → `/auth` | — | `qwen` → `/auth` (otra clave u otro proveedor) |
| Mistral Vibe | Configuración → Claves | — | `vibe --setup` o cambiá `MISTRAL_API_KEY` en Configuración → Claves |
| MiMo Code | `mimo providers list` | `mimo providers logout` | `mimo providers login` |

---

## Claude Code

```powershell
claude auth status
claude auth logout
claude auth login
```

- `claude auth login` abre el navegador para entrar con tu cuenta de **Claude** (Pro o Max). Con
  `--email tu@mail.com` el mail ya aparece cargado.
- Si en vez de la suscripción querés usar **créditos de la API** de una cuenta de la consola de Anthropic:
  `claude auth login --console` (se cobra por uso, no por plan).
- También podés entrar desde adentro del programa: `claude` y escribí `/login`.

## Codex (OpenAI)

```powershell
codex login status
codex logout
codex login
```

- `codex login` abre el navegador para entrar con tu cuenta de **ChatGPT** (Plus, Pro…).
- Si el navegador no vuelve solo a la terminal: `codex login --device-auth` (te muestra un código para cargar en la
  página).

## Cursor

```powershell
agent status
agent logout
agent login
```

- `agent` es el programa de terminal de Cursor (también se llama `cursor-agent`).
- `agent login` abre el navegador para entrar con tu cuenta de **Cursor**.

## Kiro

```powershell
kiro-cli whoami
kiro-cli logout
kiro-cli login
```

- `kiro-cli login` te deja elegir cómo entrar: **AWS Builder ID** (cuenta gratis) o, directo,
  `kiro-cli login --social google` / `kiro-cli login --social github`.
- Los créditos de Kiro son **por cuenta y por mes**: otra cuenta trae sus propios créditos.

## GitHub Copilot

```powershell
copilot login
```

- `copilot login` abre el navegador para autorizar con tu cuenta de **GitHub** (la que tiene Copilot).
- Para **ver, cambiar o cerrar** cuentas entrá al programa (`copilot`) y escribí:
  - `/user` — ver con qué cuenta estás y cambiar entre las que ya entraron.
  - `/logout` — cerrar la sesión.
  - `/exit` — salir.

## OpenCode

OpenCode no tiene una cuenta propia como las demás: usa **proveedores** de modelos.

```powershell
opencode auth list
opencode auth logout
opencode auth login
```

- `opencode auth login` te pregunta el proveedor (OpenCode Zen, OpenRouter, Anthropic…) y su clave o login.
- **OpenRouter en opensoma:** la clave que usan tus roles con modelos `openrouter/…` está en **opensoma →
  Configuración → Claves** (`OPENROUTER_API_KEY`). Para usar otra cuenta de OpenRouter, cambiá la clave **ahí**
  (no en la terminal). Los modelos gratis (`:free`) tienen un cupo **por día y por cuenta**.

## Kilo Code

```powershell
kilo profile
kilo auth logout
kilo auth login
```

- `kilo profile` muestra el nombre, el correo y el saldo de la cuenta (`kilo auth list` solo dice que hay una
  credencial, no de quién).
- En `kilo auth login` elegí el proveedor **Kilo** (no Anthropic ni OpenAI): se abre el navegador para entrar.
- Los modelos gratis tienen límites **por cuenta**: otra cuenta trae su propio cupo.

## CodeBuddy

CodeBuddy no tiene comandos sueltos para la cuenta: se maneja desde adentro de su consola.

```powershell
codebuddy
```

Y adentro:

- `/status` — ver el estado de la sesión.
- `/logout` — cerrar la sesión.
- `/login` — entrar con otra cuenta: elegí **Log in via International Site** (los créditos gratis son del sitio
  internacional).
- `/exit` — salir.

Los créditos (100 por mes en el plan gratis) son **por cuenta**.

## Qoder

```powershell
qodercli status
qodercli login
```

- `status` muestra el correo de la cuenta (tarda unos segundos).
- `login` abre el navegador: entrá con la otra cuenta.
- opensoma recuerda la cuenta de Qoder **10 minutos** (para no esperar cada vez): después de cambiarla, el correo
  nuevo aparece en Configuración → Herramientas de IA a más tardar en ese tiempo, y ahí se borra lo anotado de la
  cuenta anterior.

## Gemini CLI

Desde junio de 2026 Gemini CLI no anda con la cuenta personal de Google: opensoma lo usa con una **clave de API** de
Google AI Studio. Para usar otra cuenta, sacá la clave en esa cuenta y reemplazala en **opensoma → Configuración →
Claves** (`GEMINI_API_KEY`). No hace falta cerrar sesión en la terminal.

## Antigravity CLI

Abrí `agy` en la terminal: arriba muestra la cuenta con la que está. Para cambiarla escribí `/logout` y después `/login`:
se abre el navegador para entrar con la otra cuenta de Google.

## Qwen Code

Qwen Code no tiene una "cuenta" propia: usa la clave del proveedor que elegiste. Para cambiarla, abrí `qwen`,
escribí `/auth` y elegí otro proveedor o cargá la otra clave.

## Mistral Vibe

La clave de Mistral es por cuenta (cada una tiene su nivel gratis). Para cambiarla, corré `vibe --setup` y cargá la
nueva; si la tenés en **opensoma → Configuración → Claves** (`MISTRAL_API_KEY`), cambiala ahí: esa tiene prioridad
sobre la del llavero.

---

## Después de cambiar

opensoma recuerda qué herramientas se quedaron **sin uso** (y hasta qué hora), **sin sesión** y cuántos créditos
gastaron en el mes. Esos datos son **de la cuenta** con la que pasaron: cuando opensoma ve que la herramienta tiene
otra cuenta (al mostrar las herramientas o al arrancar una sesión), los borra solo y la cuenta nueva arranca limpia.
Para que lo vea enseguida, abrí **Configuración → Herramientas de IA** o la pantalla de inicio de opensoma: ahí aparece
el correo de la cuenta nueva. El inicio vuelve a revisar las herramientas solo cuando volvés a la ventana de opensoma (tarda unos 20 segundos);
si no cambió, tocá **Actualizar**, arriba de la lista de herramientas.

Si igual sigue figurando sin uso o sin sesión (por ejemplo, una herramienta que no dice con qué cuenta está):

| Lo que ves en opensoma | Qué hacer |
|---|---|
| Aviso amarillo **"<herramienta> sin uso hasta las HH:MM"** (en la sesión o en Armar equipo) | Tocá **Ya tengo uso** al lado de esa herramienta |
| La herramienta figura con **Falta iniciar sesión** (Configuración → Herramientas de IA) | Tocá **Ya inicié sesión** |
| La sesión quedó detenida o bloqueada | **Retomar**: al retomar, opensoma vuelve a probar las herramientas que habían perdido la sesión |

Para revisar todo de una vez: en opensoma, **Sesiones → Nueva sesión → Revisar que esté todo listo**. Te dice qué herramientas están instaladas, con sesión, y cuáles están sin uso.

> **El "uso de los planes"** (los porcentajes de Claude y Codex en el panel) se actualiza con lo que informa la
> herramienta **en su próximo paso**: hasta que la cuenta nueva trabaje una vez, puede seguir mostrando el número de la
> cuenta anterior.
