# Playwright (navegador)

**Qué hace:** le da al agente **un navegador real** para abrir la aplicación, hacer clic, completar formularios,
sacar capturas y leer lo que se ve. Sirve para probar de punta a punta lo que se construyó y para revisar pantallas
como lo haría una persona, no solo leyendo el código.

Es el servidor oficial de Microsoft Playwright (MCP). Corre **en tu PC**: no hay cuenta, token ni clave.

> **No confundir:** las **pruebas automáticas** con Playwright (`tests/web/*.spec.mjs`, que escribe el automatizador de
> QA y corren solas en la verificación) son un paquete del proyecto (`@playwright/test`) y no necesitan esta
> integración. Esta integración es el navegador **que maneja el agente mientras trabaja**.

**Para qué la usan los agentes, por ejemplo:**

- El analista de QA recorre la app antes de escribir el plan de pruebas y suma lo que ve.
- El revisor de QA hace a mano un escenario y controla que la prueba verifique lo que importa.
- El revisor de front saca una captura de la pantalla y la compara con el diseño de Penpot.
- Reproducir un defecto antes de reportarlo, con la captura como evidencia.

| | |
|---|---|
| Forma de conexión | Local, sin cuenta |
| Servidor | `npx -y @playwright/mcp@latest --headless --isolated` (en tu PC, sin ventana) |
| Nombre en `team.yaml` | `playwright` |
| Se tilda sola en | Los roles con base `test-generator` |
| Probado con | Claude Code, Cursor y Codex (Windows) |
| Lo traen los packs | **qa v1.1** (analista y revisor) y **front v2.1** (revisor de `front-web`) |

---

## 1. Instalar lo que necesita (una sola vez)

### 1.1 Node.js

Ya lo tenés si instalaste opensoma. Para comprobarlo, en una PowerShell:

```powershell
node --version
```

Tiene que mostrar `v18` o más nuevo.

### 1.2 Google Chrome

Playwright usa el **Chrome instalado en la PC** (no el de tu perfil: abre uno aparte, limpio). Si ya usás Chrome, no
hay que hacer nada. Si no lo tenés, cualquiera de estas dos:

```powershell
winget install -e --id Google.Chrome
```

```powershell
npx playwright install chrome
```

### 1.3 Bajar el servidor (opcional, para que la primera vez no tarde)

La primera vez que un agente lo usa, `npx` baja el paquete (uno o dos minutos). Podés adelantarlo y, de paso,
comprobar que anda:

```powershell
npx -y @playwright/mcp@latest --help
```

Tiene que mostrar `Usage: Playwright MCP [options]`.

> **Codex:** desde su sandbox no puede bajar el paquete. opensoma lo instala solo, una vez, en
> `~/.opensoma/mcp-npx` y se lo pasa ya instalado. No tenés que hacer nada.

---

## 2. Dárselo a los agentes

Elegí **una** de estas tres formas.

### A. Con un pack que ya lo trae (lo más simple)

Los packs **qa v1.1** y **front v2.1** ya tienen Playwright en los roles que lo usan:

1. **Equipos → Importar equipo** → `qa-v1.1.zip` y/o `front-v2.1.zip`.
2. Quedan instalados solos: los ves en **Equipos → Equipos instalados** (`qa-integral` y/o `front-web`).

Listo: no hace falta conectarlo en Integraciones.

| Pack | Rol | Para qué |
|---|---|---|
| qa v1.1 | `analista-qa` | Recorre la app antes de escribir el plan |
| qa v1.1 | `revisor-qa` | Contrasta las pruebas con lo que se ve |
| front v2.1 | `revisor-front` (equipo `front-web`) | Compara la pantalla construida con Penpot |

### B. Desde Integraciones (para cualquier equipo)

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **Playwright (navegador)** →
   **Agregar**.
2. **¿Qué agentes la usan?**: tildá los roles que tienen que mirar la app (revisores, testers, QA) → **Guardar**
   (arriba).

### C. A mano en `team.yaml`

```yaml
mcp:
  playwright:
    command: npx
    args: ["-y", "@playwright/mcp@latest", "--headless", "--isolated"]

roles:
  revisor:
    # …
    mcp: [playwright]
```

Con una versión fija (por ejemplo `@playwright/mcp@0.0.83`, la que usan los packs) todos los que usen el equipo
tienen la misma; con `@latest`, opensoma la actualiza para Codex cada 7 días.

**Qué hace cada opción:**

| Opción | Para qué |
|---|---|
| `--headless` | Sin ventana: no te aparecen ventanas de Chrome mientras trabaja el equipo |
| `--isolated` | Perfil limpio en memoria: no usa tus sesiones, cookies ni contraseñas guardadas |
| `--allowed-origins "http://localhost:3000;http://localhost:8080"` | (Opcional) Solo deja abrir esas direcciones |

---

## 3. Probar

1. **Levantá la app** (por ejemplo, el stack de Docker de Meridian: la web en `http://localhost:3000`). El agente no
   la levanta solo.
2. opensoma → **Configuración → Integraciones** → **Playwright** → **Probar conexión** → *Conectada: N funciones
   disponibles*.
3. En un chat con un rol que lo tenga, pedí:

> *"Abrí http://localhost:3000 con el navegador, decime el título de la página y qué ves en pantalla."*

Tiene que contestar con lo que muestra la app (por ejemplo, la pantalla de login).

En una sesión, el registro del paso muestra las herramientas que usó: `browser_navigate`, `browser_snapshot`,
`browser_take_screenshot`, `browser_click`…

---

## 4. Cuidado

- El navegador puede abrir **cualquier sitio**. Pedí en la orden que use solo la app local o el entorno de prueba, o
  limitalo con `--allowed-origins`.
- No le des usuarios o contraseñas reales en la orden: usá los de prueba del proyecto.
- **Gasta más tokens** que leer código (cada pantalla que mira es contexto). Dáselo solo a los roles que revisan o
  prueban, no a todo el equipo.

## 5. Quitar

- Si lo agregaste desde Integraciones: el **tacho** de la tarjeta → **Guardar**.
- Si vino en un pack o en `team.yaml`: sacá `playwright` de la lista `mcp:` del rol.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| Tarda mucho o falla la primera vez | Está bajando el paquete; necesita internet. Adelantalo con el paso 1.3. |
| "Browser is not installed" o no encuentra Chrome | Instalá Google Chrome (paso 1.2). |
| No llega a `localhost` (`ERR_CONNECTION_REFUSED`) | La app no está corriendo. Levantala y volvé a probar. |
| `ERR_NAME_NOT_RESOLVED` con una página de internet | Sin salida a internet desde esa PC (o un proxy). Con la app local no pasa. |
| Se abre una ventana de Chrome | Falta `--headless` en `args`. |
| Con **Codex** el rol dice que no tiene el navegador | opensoma no pudo instalar el paquete (sin internet en ese momento). Borrá la carpeta `~/.opensoma/mcp-npx` y volvé a correr el paso: lo instala de nuevo. |
| El agente usa la sesión de otra cuenta en la app | Falta `--isolated` (estaría usando un perfil guardado). |
