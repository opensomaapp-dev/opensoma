# GitLab y SonarQube en otra PC

Para cuando los servidores de prueba corren en una PC más potente (la «PC servidor») y opensoma se usa desde otra
(la «PC de trabajo»), por la red de tu casa u oficina.

La regla es una sola: **en todos lados va la IP de la PC servidor, nunca `localhost`.**

En los ejemplos la IP es `192.168.1.50`. Cambiala por la tuya.

**Va por http, sin cifrar.** Sirve para probar en tu red; no es para dejarlo así.

**Estado:** esto todavía no se probó con dos PCs. Si algo falla, anotá el mensaje tal cual.

---

## 1. En la PC servidor

Hace falta Docker Desktop abierto y unos 8 GB de memoria libres para los dos juntos.

### 1.1 Su IP

```powershell
ipconfig
```

Es la «Dirección IPv4» del adaptador que usás (Wi-Fi o Ethernet).

### 1.2 GitLab

Copiá a esa PC la carpeta [`gitlab-prueba`](gitlab-prueba/README.md) y, parado en ella:

```powershell
$env:GITLAB_HOST = "192.168.1.50"; docker compose up -d
```

Tarda de 5 a 10 minutos la primera vez. Está listo cuando `http://192.168.1.50:8929` muestra la pantalla de entrada
(mientras dice «502», esperá).

Después, como administrador (usuario `root`; la clave inicial está en el [README](gitlab-prueba/README.md)):

1. **Admin → Applications → Add new application**.
2. Nombre `opensoma`, Redirect URI `http://192.168.1.50:8929`.
3. **Sin** «Confidential». **Con** «Device authorization grant». Permisos `read_user` y `write_repository`.
4. Guardá y dejá a mano el **Application ID** (el Secret no se usa: no lo copies).
5. Creá un proyecto **privado y vacío** (sin README) para lo de opensoma.

### 1.3 SonarQube

Copiá a esa PC la carpeta [`sonarqube-prueba`](sonarqube-prueba/docker-compose.yml) y, parado en ella:

```powershell
docker compose up -d
```

Está listo cuando `http://192.168.1.50:9100/api/system/status` dice `"status":"UP"`.

Si no arranca, casi siempre es `vm.max_map_count`: está en el punto 0 de
[sonarqube.md](../../docs/es/integraciones/sonarqube.md).

Después:

1. Entrá a `http://192.168.1.50:9100` con `admin` / `admin` y cambiá la contraseña.
2. Avatar → **My Account → Security → Generate Tokens**: nombre `opensoma`, tipo **User Token**.
3. Copialo en el momento: no se vuelve a mostrar. Va solo en opensoma (punto 2.3), en ningún archivo ni chat.

### 1.4 El firewall

Si Windows pregunta si Docker puede recibir conexiones, aceptá para redes **privadas**. Los puertos son:

| Servidor | Puerto |
|----------|--------|
| GitLab | 8929 |
| SonarQube | 9100 |

---

## 2. En la PC de trabajo

### 2.1 Comprobar que llega

Abrí en el navegador `http://192.168.1.50:8929` y `http://192.168.1.50:9100`. Si alguno no abre, es el firewall de
la PC servidor (1.4) o las dos PCs no están en la misma red.

### 2.2 GitLab en opensoma

1. En el inicio, **Repositorio de opensoma…**.
2. Pegá la dirección del proyecto: `http://192.168.1.50:8929/<grupo>/<proyecto>.git`.
3. opensoma pide el identificador: pegá el **Application ID** y tocá **Guardar e iniciar sesión**.
4. En el navegador, escribí el código y aceptá.
5. **Probar y conectar**.
6. Abrí el proyecto de trabajo y mirá su backlog: usa el repositorio solo, sin configurar nada. En **Configuración →
   Repositorio de opensoma** se ve a cuál quedó conectado.

Si ya tenías conectado el GitLab con `localhost`, quitalo antes: para opensoma es otro servidor.

Para sumar una tercera PC: en la lista, **Invitar otra PC**, y en la otra pegá ese código donde va la dirección.

### 2.3 SonarQube en opensoma

Con el equipo `java-v0.3` (o cualquiera que traiga la integración `sonarqube`):

1. **Configuración → Claves**: cargá el token como `SONAR_TOKEN`.
2. **Configuración → Integraciones** → tarjeta **sonarqube**: en `SONARQUBE_URL` poné `http://192.168.1.50:9100` y
   guardá. (Viene con `http://host.docker.internal:9100`, que es para un SonarQube en la misma PC.)
3. **Probar conexión**: tiene que decir «Conectada».

### 2.4 Al lanzar la sesión

El rol de calidad analiza contra `http://localhost:9100` salvo que se le diga otra cosa. En el pedido de la sesión
sumá una línea como:

> SonarQube está en `http://192.168.1.50:9100`. No levantes uno local.

Sin eso levanta un SonarQube en la PC de trabajo.

---

## 3. Qué anotar

| Qué probé | Qué tiene que pasar | Resultado | Notas |
|-----------|---------------------|-----------|-------|
| Abrir GitLab y SonarQube desde la PC de trabajo | Las dos páginas abren | | |
| Iniciar sesión con GitLab usando la IP | Se abre el navegador en `192.168.1.50:8929` y queda «Sesión iniciada como …» | | |
| **Probar y conectar** un proyecto vacío | Los cinco pasos dan bien y el proyecto **sigue vacío** en GitLab | | |
| Conectar el proyecto y crear un ítem | Se sube sin pedir nada | | |
| **Probar conexión** de SonarQube | «Conectada: N funciones disponibles» | | |
| Una sesión con el equipo `java-v0.3` | El rol de calidad analiza en el SonarQube de la PC servidor y deja `docs/calidad/sonar-<ítem>.md` | | |

Lo de GitLab va también en el [plan 1](../01-donde-se-guarda-el-trabajo.md) (C1.11, C11 y, con dos PCs de trabajo,
C8 y C9).

---

## 4. Apagar

En la PC servidor, parado en cada carpeta:

```powershell
docker compose stop
```

No pierde nada. Para volver a prenderlos, `docker compose up -d` (en GitLab, otra vez con `$env:GITLAB_HOST`).
