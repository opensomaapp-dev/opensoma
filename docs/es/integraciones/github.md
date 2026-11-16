# GitHub

**Qué hace:** trabajar con repositorios de GitHub: leer y crear issues, ver y comentar pull requests, leer código
de otros repositorios, ver el estado de GitHub Actions.

Es el servidor remoto oficial de GitHub. Se conecta con un **token personal** que creás en GitHub.

> El código del proyecto lo trabajan los agentes en tu PC, con git. Esta integración es para lo que está **en
> GitHub**: issues, pull requests, otros repos. También le sirve a un rol de entrega que abra el pull request de
> lo que hizo el equipo.

**Para qué la usan los agentes, por ejemplo:**

- Leer el issue #123 con lo que hay que hacer.
- El revisor deja comentarios en un pull request.
- El rol de DevOps revisa por qué falló una corrida de GitHub Actions.

| | |
|---|---|
| Forma de conexión | Token |
| Servidor | `https://api.githubcopilot.com/mcp/` (oficial de GitHub) |
| Nombre en `team.yaml` | `github` |
| Clave | `GITHUB_TOKEN` (en Claves, cifrada) |
| Se tilda sola en | Los roles con base `tech-lead`, `code-reviewer` o `devops-engineer` |

---

## 1. Crear el token en GitHub

Recomendado: **token fine-grained** (con permisos justos y solo para los repos que elijas).

1. GitHub → tu foto → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens**
   → **Generate new token**.
2. **Token name:** `opensoma`. **Expiration:** la que prefieras (90 días es un buen equilibrio; al vencer, generás
   otro y lo cargás de nuevo).
3. **Resource owner:** tu usuario o la organización de la empresa.
4. **Repository access:** **Only select repositories** → elegí los repos que va a usar el equipo.
5. **Permissions → Repository permissions**:

   | Permiso | Nivel | Para qué |
   |---|---|---|
   | Contents | Read-only (o Read and write si va a escribir archivos en GitHub) | Leer el código |
   | Issues | Read and write | Leer y comentar issues |
   | Pull requests | Read and write | Leer y comentar pull requests |
   | Actions | Read-only | Ver corridas de GitHub Actions |
   | Metadata | Read-only (obligatorio) | Datos básicos del repo |

6. **Generate token** y copialo (empieza con `github_pat_`). GitHub no lo vuelve a mostrar.

> Si el repo es de una organización, puede que un administrador tenga que **aprobar** el token
> (*Pending approval*). Hasta entonces no funciona.

## 2. Conectar en opensoma

1. opensoma → **Configuración → Integraciones** → **Desarrollo y documentación** → **GitHub** → **Agregar**.
2. **¿Qué agentes la usan?**: revisá los roles tildados → **Guardar** (arriba).
3. En **Credenciales**, `GITHUB_TOKEN`: pegá el token → **Guardar**. Queda cifrado en Claves: no va a git ni a la
   configuración de los agentes (ahí va `Bearer ${GITHUB_TOKEN}` y se completa al lanzar cada agente).

## 3. Probar

**Probar conexión** → *Conectada: N funciones disponibles*.

## 4. Cuidado

- Lo que el agente comenta o crea en GitHub aparece **a tu nombre**.
- Dale al token **solo** los repos y permisos necesarios.

## 5. Desconectar o quitar

- Para cortar el acceso: en GitHub, **Fine-grained tokens** → `opensoma` → **Delete**.
- El **tacho** de la tarjeta → **Guardar**: la saca del equipo. Borrá `GITHUB_TOKEN` en **Claves** si no lo usás más.

## 6. Problemas frecuentes

| Problema | Qué hacer |
|---|---|
| **401 Bad credentials** | Token mal copiado o vencido: generá otro y cargalo. |
| **403** o "Resource not accessible" | Al token le falta ese repo o ese permiso (paso 1.4 y 1.5), o la organización todavía no lo aprobó. |
| No ve un repo privado de la empresa | El *Resource owner* del token tiene que ser la organización, no tu usuario. |
