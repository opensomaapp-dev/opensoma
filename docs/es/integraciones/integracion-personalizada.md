# Integración personalizada (a mano)

**Para qué:** conectar un servicio que **no está en la lista** de Integraciones, por ejemplo SonarQube, una
herramienta interna de la empresa o un servidor MCP que encontraste en internet. Si el servicio está en la lista,
usá esa: se conecta sola y no hace falta nada de esto.

Cada integración es un **servidor MCP**. Lo que cargás a mano es cómo se arranca ese servidor (o dónde está) y qué
datos necesita. Esos datos los da el propio servicio, casi siempre en una sección de su documentación que se llama
*MCP*, *MCP server* o *Model Context Protocol*.

---

## 1. Antes de empezar: qué tipo es

Fijate en la documentación del servicio cuál de estos casos es el suyo. Es lo que vas a elegir en **Tipo**.

| Tipo en opensoma | Cuándo | Qué te da el servicio | Ejemplo |
|---|---|---|---|
| **Local (comando)** | El servidor corre en tu PC | Un comando para arrancarlo (`npx …`, `docker run …`, `uvx …`) y, a veces, variables de entorno | SonarQube, Context7, Playwright |
| **Remoto con token** | El servidor está en internet y pide una clave | Una dirección (`https://…/mcp`) y un encabezado con la clave (`Authorization: Bearer …`) | GitHub con token |
| **Remoto con login (OAuth)** | El servidor está en internet y se entra con tu cuenta | Solo la dirección (`https://…/mcp`) | Notion, Linear, GRYDEX |
| **Remoto con el login de cada herramienta** | El servicio no acepta el login de opensoma y cada herramienta de IA inicia sesión por su cuenta | Solo la dirección | Figma |

Si dudás entre los dos remotos, probá primero **Remoto con login (OAuth)**: si el servicio lo acepta, no hace falta
ninguna clave.

**Lo que necesitás tener instalado** depende del comando: `npx` necesita Node.js, `docker` necesita Docker Desktop
abierto y `uvx` necesita uv (Python).

---

## 2. Crear la integración

1. opensoma → **Configuración → Integraciones**.
2. Bajá hasta **Agregar integración** → grupo **Desarrollo y documentación** → tarjeta **Otra integración (MCP)** →
   **Personalizada**. Aparece una tarjeta nueva arriba, con la configuración técnica abierta.
3. **Nombre**: una palabra corta en minúsculas, sin espacios (letras, números, `-` y `_`). Por ejemplo `sonarqube`.
   Es como la van a conocer los agentes y no conviene cambiarlo después.
4. **Tipo**: el del punto 1.
5. Completá lo que pide ese tipo (punto 3).
6. **Guardar**, arriba a la derecha. Hasta que no guardes, no se puede probar ni conectar.

---

## 3. Qué se carga en cada tipo

### Local (comando)

- **Comando**: el programa, solo (`npx`, `docker`, `uvx`, `node`…).
- **Argumentos**: todo lo que va después del programa, separado por espacios, tal cual lo da la documentación.
- **+ variable de entorno**: una fila por cada variable que pide el servidor. A la izquierda el nombre
  (`SONARQUBE_URL`) y a la derecha el valor.

Los argumentos se cortan en cada espacio y no hay comillas: un argumento no puede llevar espacios adentro. Si el
servicio lo necesita, pasalo como variable de entorno.

### Remoto con token

- **URL**: la dirección del servidor (`https://…/mcp`).
- **+ variable de encabezado**: el encabezado que pide el servicio. Casi siempre es `Authorization` con el valor
  `Bearer ${NOMBRE_DE_TU_CLAVE}`.

### Remoto con login (OAuth) o con el login de cada herramienta

- **URL**: la dirección del servidor. No lleva variables: el acceso se obtiene al conectar (punto 5).

---

## 4. Las claves nunca se escriben en la tarjeta

Un valor secreto (un token, una contraseña, una API key) **no se escribe** en el valor de la variable. En su lugar va
una referencia: `${NOMBRE}`, por ejemplo `${SONAR_TOKEN}`. Usá mayúsculas, números y `_`.

Al guardar, la tarjeta muestra **Credenciales** con una fila por cada `${NOMBRE}`. Pegá ahí el valor real y tocá
**Guardar** en esa fila. Queda cifrado en **Configuración → Claves**, solo en tu PC. opensoma lo completa recién al
lanzar cada agente: no queda en ningún archivo del proyecto ni en git. Si pegás una clave conocida directo en el
valor (`ghp_…`, `sk-…`), opensoma no deja guardar.

Lo que **no** es secreto (una dirección, un puerto, un nombre de proyecto) va escrito tal cual.

---

## 5. Elegir quién la usa, conectar y probar

1. En la tarjeta, **¿Qué agentes la usan?**: tildá solo los roles que la necesitan → **Guardar**.
2. Si es **Remoto con login (OAuth)**: **Conectar con …** → se abre el login del servicio en tu navegador →
   **Permitir** → volvés a opensoma y aparece **Conectado** solo. Si es **con el login de cada herramienta**: en
   **Cuenta** tocá **Conectar** en cada herramienta.
3. **Probar conexión**: arranca la integración como lo haría un agente y muestra *Conectada: N funciones
   disponibles*. Si falla, muestra el motivo (ver punto 8).

La integración la reciben las sesiones que empiecen **después** de guardar. Las que ya estaban corriendo, no.

Desde **Configuración → Integraciones** los agentes se tildan en el **equipo por defecto** (el que está marcado así
en **Equipos**). Para dársela a otro equipo, marcalo como por defecto, tildá sus agentes acá y volvé a dejar el que
tenías. En **Equipos → Integraciones → Nueva integración** solo aparecen las de la lista.

---

## 6. Cambiarla después

En su tarjeta, **Ver configuración técnica** → cambiá lo que haga falta → **Guardar**. Para cambiar una clave, pegá
el valor nuevo en **Credenciales** (o en **Configuración → Claves**).

Si la integración vino con un equipo (como `sonarqube` en el equipo fullstack), se edita igual, en esta misma
pantalla.

---

## 7. Ejemplos completos

Context7, GitHub y Linear ya están en la lista (para ellos usá esa): acá sirven de modelo de cada tipo, para copiar
la forma con otro servicio.

### SonarQube (local, en Docker)

Con SonarQube corriendo en tu PC en el puerto 9100 y un token que generaste en SonarQube (**My Account → Security →
Generate Token**):

| Campo | Valor |
|---|---|
| Nombre | `sonarqube` |
| Tipo | Local (comando) |
| Comando | `docker` |
| Argumentos | `run -i --rm -e SONARQUBE_TOKEN -e SONARQUBE_URL mcp/sonarqube` |
| Variable `SONARQUBE_TOKEN` | `${SONAR_TOKEN}` |
| Variable `SONARQUBE_URL` | `http://host.docker.internal:9100` |

Todo el paso a paso (levantar SonarQube, crear el token y conectarlo): [sonarqube.md](sonarqube.md). En **Credenciales** pegás el token en `SONAR_TOKEN`. Usá `host.docker.internal` y no `localhost`: el servidor MCP
corre adentro de un contenedor, y para él `localhost` es el propio contenedor. Si tu SonarQube está en otra máquina o
en SonarCloud, poné esa dirección.

### Un servidor de npm (local)

| Campo | Valor |
|---|---|
| Nombre | `context7` |
| Tipo | Local (comando) |
| Comando | `npx` |
| Argumentos | `-y @upstash/context7-mcp` |

Sin variables: no pide claves.

### Un servidor remoto con token

| Campo | Valor |
|---|---|
| Nombre | `github` |
| Tipo | Remoto con token |
| URL | `https://api.githubcopilot.com/mcp/` |
| Encabezado `Authorization` | `Bearer ${GITHUB_TOKEN}` |

### Un servidor remoto con login

| Campo | Valor |
|---|---|
| Nombre | `linear` |
| Tipo | Remoto con login (OAuth) |
| URL | `https://mcp.linear.app/mcp` |

Después de guardar: **Conectar con linear**.

---

## 8. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| **Guardar** no se habilita | Todavía no cambiaste nada. Si escribís y se borra solo, actualizá opensoma: las versiones anteriores perdían lo escrito cuando había una sesión trabajando. |
| **Probar conexión** está gris | Hay cambios sin guardar: **Guardar** primero. |
| "necesita un comando o una dirección" | Falta el **Comando** (si es local) o la **URL** (si es remoto). |
| "trae una clave escrita" | Pegaste el valor de una clave en una variable. Cambialo por `${NOMBRE}` y cargá el valor en **Credenciales**. |
| "Nombre de conexión inválido" | Solo minúsculas, números, `-` y `_`, y que empiece con una letra. |
| No conecta: `npx`, `docker` o `uvx` no se encuentra | Falta instalar ese programa (o abrir Docker Desktop). Cerrá y volvé a abrir opensoma después de instalarlo. |
| No conecta y el servicio está en tu PC | Si el comando es `docker`, la dirección del servicio tiene que ser `host.docker.internal`, no `localhost`. |
| Conecta pero da 401 o *unauthorized* | La clave está mal, venció o no tiene permisos. Cargá una nueva en **Credenciales**. |
| **Conectar con …** da error con un remoto con login | El servicio no acepta el login de opensoma: probá con **Remoto con el login de cada herramienta** o con **Remoto con token**. |
| Un agente no la usa | ¿Está tildado su rol? ¿Guardaste? ¿La sesión empezó después de guardar? |

Si el servicio te sirve seguido, se puede sumar a la lista de Integraciones para que se conecte sin cargar nada a
mano: [agregar-un-icono.md](agregar-un-icono.md) explica cómo se suma una integración al catálogo.
