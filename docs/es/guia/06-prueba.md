# 6. Prueba paso a paso

Vamos a poner al equipo backend a trabajar sobre un servicio real (`wa-users-service`, del repositorio
`wa-banking-channel`) con una orden chica, y medir cómo rinde cada agente, sobre todo los locales.

> El equipo trabaja siempre en una **rama nueva** (`feature/<id>`), en la misma carpeta del proyecto: la rama
> de la que partís (ej. `main`) no se toca hasta que vos decidas integrar. Si mientras tanto te cambiás de rama,
> al retomar o aprobar opensoma vuelve sola a la rama de la corrida.

## 6.1 Preparar el proyecto

```powershell
cd C:\Workspaces
```

```powershell
git clone https://github.com/malbarracin/wa-banking-channel
```

```powershell
cd C:\Workspaces\wa-banking-channel\services\wa-users-service
```

Abrí el servicio en opensoma: **Abrir carpeta…** → `C:\Workspaces\wa-banking-channel\services\wa-users-service`. Los
agentes escriben el código **en esta misma carpeta**. La primera vez opensoma ofrece prepararla: aceptá. Crea
`.opensoma/` (tablero, especificaciones y biblioteca), `project.yaml`, `AGENTS.md` y anota las exclusiones en
`.git/info/exclude` (local: nada de opensoma va al repositorio, y el `.gitignore` no se toca).

Importá el equipo backend: **Equipos → Importar equipo** → `java-v8.4.zip`. El equipo
`backend-java` (y sus variantes) queda instalado.

## 6.2 Completar la identidad del proyecto

Lo más simple es desde el panel: **Sesiones → Revisar que esté todo listo → Datos del proyecto → Completar** (o se abre
solo al lanzar una orden si falta algo). Cargás cada dato en un formulario y opensoma lo guarda en `project.yaml`.

Si preferís editar el archivo, abrí `project.yaml` (con el Bloc de notas o Cursor) y dejalo así:

```yaml
project:
  name: wa-users-service
  description: Servicio de usuarios del canal WhatsApp del banco

java:
  group_id: com.bank
  base_package: com.bank.users

requirements:
  source_name: Notion
  source_url: https://www.notion.so/...   # el link de tu especificación
```

Los agentes usan `group_id` y `base_package` para los paquetes Java: no los adivinan. El pack ya agrega la
sección `java:` con valores de ejemplo (`com.example`): reemplazalos. Si quedan los de ejemplo, opensoma no
arranca la corrida y te recuerda qué completar (así no se frena el tech lead a mitad de camino).

> `project.yaml` no va al repositorio (está excluido en `.git/info/exclude`): no hace falta commitearlo.

## 6.3 Conectar Notion (si la especificación está ahí)

En opensoma, **Configuración → Integraciones → Notion → Conectar**. Se abre el navegador: autorizá el acceso a las
páginas de la especificación. El permiso queda guardado en `.opensoma/` (fuera del repositorio).

> ¿Sin Notion? Podés pasar la especificación como archivo o escribirla en la orden (6.6).

## 6.4 Revisar el equipo

En opensoma, **Equipos**: tiene que listar los 10 agentes con su herramienta y modelo, por ejemplo:

```
analista       cursor · auto
arquitecto     cursor · auto
tech-lead      codex
dev-backend    claude-code ×2
tester         codex
reviewer       cursor · auto
devops         codex
documentador   opencode · openrouter/… (gratis)
pr-publisher   claude-code
pr-reviewer    copilot · auto
```

(Con la variante `backend-java-local`, devops y documentador aparecen con `opencode · ollama/… (local)`.)

En **Armar equipo** podés cambiar cualquier cosa; para esta prueba dejalo como viene.

## 6.5 Revisar que esté todo listo

Un chequeo de todo lo necesario, sin gastar nada: el proyecto (git, identidad, comando de prueba), cada
herramienta del equipo con su sesión, las conexiones (Notion) y, si el equipo usa modelos locales, Ollama. En opensoma:
**Sesiones → Nueva sesión → Revisar que esté todo listo**. Si algo falla, te dice qué falta y dónde se arregla.

### Solo con la variante local: prueba rápida del modelo (2 minutos)

Si usás `backend-java-local`, confirmá que OpenCode + Ollama responde en este proyecto (solo lee, no modifica nada):

```powershell
opencode run --model ollama/qwen3:8b "Leé pom.xml y decime en una línea qué versión de Spring Boot usa. No modifiques nada."
```

Mientras responde, en otra ventana `ollama ps` tiene que decir `100% GPU`. Anotá cuánto tardó.

## Antes de lanzar: git limpio

opensoma necesita la carpeta del servicio sin cambios sin commitear y parada en la rama de la que querés partir
(la rama de la corrida la crea sola):

```powershell
git checkout main
```

```powershell
git pull
```

```powershell
git status -- .
```

No hace falta commitear nada de opensoma: lo suyo queda excluido en `.git/info/exclude`, que no se sube. Los commits
de las sesiones salen con tu identidad de git y en una rama `feature/<id>`. Y lo que escriben los agentes (documentos,
PRs, páginas de Notion) tampoco nombra a opensoma ni al número de sesión: queda como trabajo de tu equipo. La
excepción es que el pedido sea justamente sobre opensoma.

Si `git status -- .` muestra otros cambios tuyos, commitealos o descartalos (`git restore .`). Si te olvidás,
opensoma no arranca y te dice qué archivos están cambiados.

## 6.6 Primera corrida

Una orden chica, para medir sin gastar mucho:

En opensoma, **Sesiones → Nueva sesión** (o en la **Oficina**):

- **Qué hay que construir:**
  `Agregar un endpoint GET /api/v1/users/search?email= que busque usuarios por email (coincidencia parcial, sin distinguir mayúsculas), con paginación y tests.`
- **Especificación:** el link de Notion (o dejalo vacío para esta orden). Si son archivos, elegí **Archivos** y
  tocá **Elegir archivos…**: se abre el explorador y podés elegir uno o varios de cualquier carpeta o disco (por
  ejemplo, el pedido y el material con el que se trabaja). Lo que está fuera del proyecto opensoma lo copia a
  `specs/fuentes/` para que el equipo lo pueda leer; el equipo los lee todos antes de planificar.
- **Poner a trabajar al equipo.**

Antes de arrancar, opensoma revisa todo: herramientas instaladas y con sesión, Ollama andando, los modelos
bajados y la identidad del proyecto. Si falta algo, te dice exactamente qué y cómo resolverlo, sin gastar nada.
También te avisa si a algún plan le queda poco (por ejemplo, Claude con más del 80% de su ventana de 5 horas).

**Cuánto queda de cada plan:** en el Inicio de opensoma, **Uso de los planes** (porcentaje usado de la ventana de 5
horas y de la semana de Claude y Codex, cuándo se renuevan y, al ritmo actual, a qué hora se terminarían; créditos de
Kiro en el mes y cuántos serían a fin de mes). Se completa con el primer paso de cada herramienta (es lo que cada una
informa al trabajar).

### Qué vas a ver

En la sesión (o en la Oficina), en vivo: qué agente trabaja, en qué herramienta (con su ícono), qué archivos toca, el
tablero de tareas y el costo.

1. **Analista (Cursor)** escribe los requisitos → **te pide aprobación**. En la sesión: **Ver cambios** para leer
   lo que escribió, y **Aprobar y seguir** (o **Pedir cambios** con tu comentario). También desde el celular.

2. **Arquitecto (Cursor)** y **tech lead (Codex)**: arquitectura y tareas en el tablero (2 a 5 tareas para esta orden).
3. **Por cada tarea:** dev (Claude Code) → tester (Codex) → reviewer (Cursor). Si el reviewer pide cambios,
   vuelve al dev. Después de cada tarea, `mvn -q -B test`.
4. **Cierre:** DevOps (Codex) y documentador (OpenCode). Con la variante local, los dos trabajan con modelos locales:
   tardan más por paso, pero no gastan nada. Si alguno encuentra algo mal en lo que hizo otro (por ejemplo, el
   documentador ve que una respuesta no es la que pide la especificación), se lo devuelve a quien lo hizo, que lo
   corrige, y después termina su parte: lo ves en la sesión como una devolución más.
5. **Entrega:** el pr-publisher (Claude Code) abre el pull request y el pr-reviewer (Copilot) lo revisa. Queda el
   informe `ENTREGA.md` (en la sesión, o en `.opensoma\runs\<id>\ENTREGA.md`), y la corrida queda **Terminada**.

### Detener o retomar

- **Detener ya** (corta todos los agentes): botón **Detener** en la sesión.
- **Retomar** donde quedó: botón **Retomar**.

Hay topes para no gastar de más: USD 30 por corrida (lo que informa Claude), 3 intentos por tarea y 150 pasos.

## 6.7 Revisar el resultado

```powershell
git log --oneline main..feature/<id>
```

```powershell
git diff main...feature/<id> --stat
```

```powershell
mvn -q -B test
```

(Si la rama principal se llama `master`, usá `master` en lugar de `main`.)

### Pull request

El pull request lo abre el equipo: en la etapa **Entrega**, el pr-publisher publica la rama `feature/<id>` y abre el
pull request contra la rama de la que partiste, y el pr-reviewer lo revisa. En la sesión terminada lo abrís con
**Ver pull request**.

Para que pueda publicarlo hace falta la CLI de GitHub con tu sesión (una vez):

```powershell
winget install --id GitHub.cli -e
```

```powershell
gh auth login
```

Si tu equipo no tiene un rol de entrega, el trabajo queda en la rama y la integrás a mano, como cualquier otra:

```powershell
git checkout main
```

```powershell
git merge feature/<id>
```

### Revisar la documentación

- `README.md` en la carpeta del servicio, con cómo correrlo, la API y los errores.
- Swagger: levantá el servicio (`mvnw spring-boot:run`) y abrí http://localhost:8080/swagger-ui.html: cada
  endpoint tiene que tener ejemplos de pedido y de cada respuesta (también errores).
- `delivery/openapi/openapi.json` y `.yaml`.
- Postman: importá `delivery/postman/*.postman_collection.json` y el `*.postman_environment.json`, y corré la
  colección con el Runner (con el servicio levantado).
- Bruno: Open Collection → `delivery/bruno/<artifactId>/` (o importá el JSON de Postman).

## 6.8 Qué medir (planilla)

Completá esta tabla: con eso decidimos qué agentes conviene dejar locales y con qué modelo.

| Agente | Herramienta / modelo | Pasos | Tiempo por paso | ¿Hizo bien su parte? | Notas |
|---|---|---|---|---|---|
| analista | Cursor auto | | | | |
| arquitecto | Cursor auto | | | | |
| tech-lead | Codex | | | | |
| dev-backend | Claude Code | | | | ¿llegó al límite? |
| tester | Codex | | | | |
| reviewer | Cursor auto | | | | ¿cuántas devoluciones? |
| devops | Codex (o el modelo local) | | | | ¿Dockerfile correcto? |
| documentador | OpenCode (o el modelo local) | | | | ¿README completo? ¿Swagger con ejemplos? ¿Postman/Bruno importan y corren? |
| pr-publisher | Claude Code | | | | ¿abrió el pull request? |
| pr-reviewer | GitHub Copilot | | | | ¿pidió cambios? |

Datos útiles:

- **Tiempo y resultado de cada paso:** en la sesión, cada paso.
- **Uso de la placa:** `ollama ps` y `nvidia-smi` mientras trabaja un agente local.
- **Créditos de Kiro** (solo con la variante `backend-java-kiro`): aparecen en el paso de cada agente de Kiro.
- **Registro completo:** `.opensoma\runs\<id>\` (el prompt y la salida de cada paso).

## 6.9 Segunda prueba (opcional: comparar con modelos locales)

Solo si tenés una PC que corra modelos locales (documento 4). Pasá al equipo `backend-java-local`
(en **Equipos → Equipos instalados**, **Usar por defecto** en su tarjeta) y repetí una orden parecida para comparar en la planilla.
Después podés probar otros modelos:

Cambiá solo el documentador y repetí una orden parecida:

1. Bajá el modelo: **Armar equipo → Calidad y límites → Modelos de Ollama** → `qwen3:14b`.
2. **Armar equipo** → documentador → **Modelo:** `qwen3:14b (local, gratis)` → **Guardar y generar agentes**.
3. Nueva orden chica y compará en la planilla: tiempo por paso contra calidad.

Lo mismo para el DevOps con `qwen3-coder:30b` (más lento, mejor código).

## 6.10 Qué mandarme después de probar

- La planilla de 6.8.
- `ENTREGA.md` de la corrida (`.opensoma\runs\<id>\ENTREGA.md`).
- Si algo falló: el mensaje de error y la carpeta del paso que falló (`.opensoma\runs\<id>\steps\<paso>\`).

Si algo no anda: [7. Problemas frecuentes](07-problemas.md).
