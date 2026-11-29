# SonarQube (en tu PC)

**Qué hace:** analiza el código del proyecto y encuentra bugs, vulnerabilidades, *security hotspots*, código
duplicado, *code smells* y falta de cobertura de pruebas. Con la integración, un agente lee esos resultados, corrige
el código y vuelve a analizar hasta que el proyecto pasa el **Quality Gate** (el umbral de calidad que fija
SonarQube).

Este documento lleva todo de cero: levantar SonarQube en tu PC con Docker, crear el token, cargarlo en opensoma y
dejar la integración conectada y probada.

| | |
|---|---|
| Forma de conexión | Local (comando), con un token tuyo de SonarQube |
| Servidor | `mcp/sonarqube`, la imagen oficial de SonarSource en Docker Hub |
| Nombre en `team.yaml` | `sonarqube` |
| Clave | `SONAR_TOKEN`, en **Configuración → Claves** |
| SonarQube | `http://localhost:9100` (en tu PC, con Docker) |

Son cuatro pasos y tardan unos 15 minutos la primera vez:

1. Levantar SonarQube.
2. Entrar y crear el token.
3. Configurar la integración en opensoma.
4. Probar la conexión.

---

## 0. Lo que necesitás

| Programa | Para qué | Cómo comprobarlo |
|---|---|---|
| **Docker Desktop** (Windows y macOS) o **Docker Engine** con Compose (Linux) | Corre SonarQube, su base de datos y el servidor MCP | En una terminal: `docker version` y `docker compose version` responden sin error |
| 4 GB de memoria libres para Docker | SonarQube trae Elasticsearch adentro, que usa bastante | Docker Desktop → **Settings → Resources** |

Docker Desktop tiene que estar **abierto** cada vez que uses SonarQube: si lo cerrás, SonarQube se apaga.

### Solo en Linux y en Windows con WSL 2: `vm.max_map_count`

Elasticsearch no arranca si el sistema permite pocas áreas de memoria. Comprobalo una vez:

- **Windows (Docker Desktop con WSL 2):** en PowerShell, `wsl -d docker-desktop cat /proc/sys/vm/max_map_count`.
- **Linux:** `cat /proc/sys/vm/max_map_count`.

Si da menos de `524288`, subilo:

- **Windows**, para la sesión actual: `wsl -d docker-desktop sysctl -w vm.max_map_count=524288`. Para que quede
  siempre, creá o editá `%USERPROFILE%\.wslconfig` con estas dos líneas y reiniciá Docker Desktop:

  ```ini
  [wsl2]
  kernelCommandLine = "sysctl.vm.max_map_count=524288"
  ```

- **Linux:** `sudo sysctl -w vm.max_map_count=524288`. Para que quede siempre, agregá
  `vm.max_map_count=524288` en `/etc/sysctl.d/99-sonarqube.conf`.

En **macOS** no hace falta nada.

---

## 1. Levantar SonarQube

Un solo SonarQube sirve para todos tus proyectos, así que conviene ponerlo en una carpeta tuya y no adentro de un
proyecto. Por ejemplo `C:\Users\<vos>\sonarqube` en Windows o `~/sonarqube` en macOS y Linux.

1. Creá esa carpeta y adentro un archivo **`docker-compose.yml`** con esto:

   ```yaml
   # SonarQube en tu PC, en el puerto 9100 (el 9000 suele estar ocupado).
   services:
     sonarqube:
       # La edición Community de SonarQube: gratis, analiza TypeScript, JavaScript, Java, Python y más.
       image: sonarqube:community
       ports:
         - "9100:9000"
       environment:
         SONAR_JDBC_URL: jdbc:postgresql://sonar-db:5432/sonar
         SONAR_JDBC_USERNAME: sonar
         SONAR_JDBC_PASSWORD: sonar
       volumes:
         - sonar_data:/opt/sonarqube/data
         - sonar_extensions:/opt/sonarqube/extensions
         - sonar_logs:/opt/sonarqube/logs
       depends_on:
         sonar-db:
           condition: service_healthy
       restart: unless-stopped
     sonar-db:
       image: postgres:17-alpine
       environment:
         POSTGRES_USER: sonar
         POSTGRES_PASSWORD: sonar
         POSTGRES_DB: sonar
       volumes:
         - sonar_db:/var/lib/postgresql/data
       healthcheck:
         test: ["CMD-SHELL", "pg_isready -U sonar"]
         interval: 5s
         retries: 20
       restart: unless-stopped
   volumes:
     sonar_data:
     sonar_extensions:
     sonar_logs:
     sonar_db:
   ```

   La contraseña `sonar` es la de la base de datos interna. Solo se usa entre los dos contenedores y no sale de tu
   PC: no es la de tu usuario de SonarQube.

2. En una terminal, dentro de esa carpeta:

   ```bash
   docker compose up -d
   ```

   La primera vez baja las imágenes (más o menos 1 GB) y tarda unos minutos en arrancar.

3. Esperá a que esté listo. Abrí `http://localhost:9100/api/system/status` en el navegador: tiene que decir
   `"status":"UP"`. Mientras dice `STARTING`, esperá y recargá.

Con `restart: unless-stopped`, SonarQube vuelve a arrancar solo cada vez que abrís Docker Desktop.

> Si usás el equipo **fullstack** o **plataforma** de opensoma, su rol de calidad levanta SonarQube solo la primera
> vez, con este mismo archivo y el mismo puerto. Igual tenés que hacer los pasos 2 y 3: el token lo creás vos.

---

## 2. Entrar y crear el token

1. Abrí `http://localhost:9100`.
2. Entrá con usuario **`admin`** y contraseña **`admin`**. SonarQube te pide cambiarla en el momento: poné una
   tuya y guardala en tu gestor de contraseñas.
3. Arriba a la derecha, tu avatar → **My Account** → pestaña **Security**.
4. En **Generate Tokens**:
   - **Name:** `opensoma`.
   - **Type:** **User Token**. Tiene que ser de usuario: el servidor MCP lo necesita para leer los proyectos, los
     issues y el Quality Gate. Un *Global Analysis Token* o un *Project Analysis Token* solo sirven para analizar,
     y con ellos la integración no conecta.
   - **Expires in:** el plazo que prefieras. Cuando venza, hacés uno nuevo y lo cambiás en opensoma (punto 5).
5. **Generate**. Aparece el token (empieza con `squ_`). **Copialo ahora**: SonarQube no lo vuelve a mostrar.

El token no se pega en ningún archivo, chat ni terminal: solo en opensoma, como en el paso que sigue.

---

## 3. Configurar la integración en opensoma

### 3.1 Cargar el token

1. opensoma → **Configuración → Claves**.
2. Si tu equipo ya usa SonarQube (como el fullstack), `SONAR_TOKEN` aparece en **Las que pide tu equipo** con
   **falta** y un campo **Pegá el valor**: pegá el token y tocá **Guardar**.
3. Si no aparece, tocá **Agregar una clave** → nombre **`SONAR_TOKEN`** → pegá el token → **Guardar**.

Queda cifrado en tu usuario de la PC, no en el proyecto, y no va a git. Después solo se ven sus últimos 4
caracteres.

### 3.2 La integración

**Si tu equipo ya la trae** (fullstack o plataforma): ya está configurada. Andá a **Configuración → Integraciones**,
buscá la tarjeta **sonarqube** y seguí en el punto 4.

**Si no la tiene**, sumala a mano:

1. **Configuración → Integraciones** → bajá a **Agregar integración** → **Otra integración (MCP)** →
   **Personalizada**.
2. Completá la tarjeta nueva:

   | Campo | Valor |
   |---|---|
   | Nombre | `sonarqube` |
   | Tipo | Local (comando) |
   | Comando | `docker` |
   | Argumentos | `run -i --rm -e SONARQUBE_TOKEN -e SONARQUBE_URL mcp/sonarqube` |

3. **+ variable de entorno**, dos veces:

   | Variable | Valor |
   |---|---|
   | `SONARQUBE_TOKEN` | `${SONAR_TOKEN}` |
   | `SONARQUBE_URL` | `http://host.docker.internal:9100` |

   - En `SONARQUBE_TOKEN` va escrito `${SONAR_TOKEN}`, con el signo y las llaves, **no** el token: opensoma pone el
     valor de Claves al lanzar cada agente.
   - Va `host.docker.internal` y no `localhost` porque el servidor MCP corre adentro de un contenedor, y para él
     `localhost` es el propio contenedor. `host.docker.internal` es tu PC.

4. **¿Qué agentes la usan?**: tildá el rol que se ocupa de la calidad (por ejemplo `calidad-sonar`) y, si querés,
   el revisor de código. No hace falta dársela a todos.
5. **Guardar**, arriba a la derecha.

Los agentes se tildan en el **equipo por defecto**. Para otro equipo, mirá
[integracion-personalizada.md](integracion-personalizada.md), punto 5.

---

## 4. Probar que quedó conectada

1. En la tarjeta **sonarqube**, **Probar conexión**. La primera vez baja la imagen `mcp/sonarqube` y puede tardar un
   minuto.
2. Tiene que decir **Conectada: N funciones disponibles**.

Para probarlo con un agente, en una sesión del equipo:

> *"Con SonarQube, decime en qué estado está el Quality Gate del proyecto y cuáles son los 5 issues más graves."*

Si el proyecto todavía no se analizó nunca, SonarQube no lo tiene: el rol de calidad lo analiza la primera vez (con
el scanner, también en Docker) y desde ahí lo ve.

---

## 5. Del día a día

| Qué | Cómo |
|---|---|
| Apagar SonarQube | En la carpeta del `docker-compose.yml`: `docker compose stop` |
| Prenderlo | `docker compose start` (o abrí Docker Desktop: arranca solo) |
| Ver si está andando | `http://localhost:9100/api/system/status` → `"status":"UP"` |
| Cambiar el token (venció o lo regeneraste) | Generá uno nuevo (punto 2) → **Configuración → Claves** → `SONAR_TOKEN` → **Cambiar** |
| Actualizar SonarQube | `docker compose pull` y `docker compose up -d` (los datos quedan en los volúmenes) |
| Borrar todo, también los análisis | `docker compose down -v` |
| Usar otro puerto | Cambiá `9100` en el `docker-compose.yml` y en `SONARQUBE_URL` de la integración → **Guardar** |
| Usar un SonarQube de la empresa o SonarCloud | En `SONARQUBE_URL` poné su dirección y usá un token de ese servidor. Para SonarCloud la documentación de SonarSource indica además `SONARQUBE_ORG` con tu organización (otra **+ variable de entorno**) |

---

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| `docker compose up` da error de que el puerto 9100 está ocupado | Otro programa lo usa. Cambiá `"9100:9000"` por otro (por ejemplo `"9101:9000"`) y usá ese número en todos lados. |
| `api/system/status` no responde o SonarQube se apaga solo al arrancar | Mirá `docker compose logs sonarqube`. Si nombra `max_map_count`, hacé lo del punto 0. Si dice *OutOfMemory*, dale más memoria a Docker. |
| **Probar conexión**: `docker` no se encuentra | Docker no está instalado o no está abierto. Abrí Docker Desktop, esperá que diga *running* y cerrá y volvé a abrir opensoma. |
| **Probar conexión**: `docker: unknown command: docker ^run^` | Era un error de opensoma en Windows (le pasaba mal los argumentos a Docker). Actualizá opensoma. |
| **Probar conexión**: *connection refused* o *timeout* | SonarQube no está arriba (mirá `api/system/status`), o `SONARQUBE_URL` dice `localhost` en vez de `host.docker.internal`, o el puerto no coincide. |
| **Probar conexión**: 401 o *unauthorized* | El token está mal, venció o no es **User Token**. Hacé uno nuevo (punto 2) y cambialo en Claves. |
| `SONAR_TOKEN` dice **falta** | No se cargó, o se cargó con otro nombre. Tiene que llamarse exactamente `SONAR_TOKEN`. |
| No deja guardar la integración: "trae una clave escrita" | Pegaste el token en `SONARQUBE_TOKEN`. Ahí va `${SONAR_TOKEN}`; el token, en Claves. |
| **Guardar** no se habilita al cambiar los datos | Actualizá opensoma: las versiones anteriores perdían lo que escribías cuando había una sesión trabajando. |
| El agente dice que el proyecto no existe en SonarQube | Todavía no se analizó. Pedile al rol de calidad que lo analice primero. |
| Olvidaste la contraseña de `admin` | Con la integración no la necesitás (usa el token). Si igual querés entrar, reiniciá todo con `docker compose down -v` (borra los análisis) y volvés a `admin` / `admin`. |

Más sobre cómo se cargan las integraciones a mano: [integracion-personalizada.md](integracion-personalizada.md).
