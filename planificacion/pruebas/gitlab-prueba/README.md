# GitLab local para probar el inicio de sesión

Sirve para probar **Iniciar sesión con GitLab** (C11 del [plan 01](../../01-donde-se-guarda-el-trabajo.md)) como si
fuera el servidor de una empresa. Es solo para una PC de desarrollo: va por `http` y sin copias de respaldo.

## Qué hace falta

- **Docker Desktop** instalado y abierto, con al menos 6 GB de memoria.
- Unos 3 GB de disco para la imagen.

## 1. Levantarlo

Parado en esta carpeta (`planificacion/pruebas/gitlab-prueba`):

```powershell
docker compose up -d
```

La primera vez tarda entre 5 y 10 minutos. Está listo cuando `http://localhost:8929` muestra la pantalla para
entrar. Mientras arranca muestra «502: Waiting for GitLab to boot» y se recarga sola: es normal. No te guíes por el
estado `healthy` de Docker, que aparece antes de que esté listo.

## 2. Entrar como administrador

Abrí `http://localhost:8929`. El usuario es `root` y la clave inicial sale con:

```powershell
docker compose exec gitlab cat /etc/gitlab/initial_root_password
```

Esa clave no se comparte ni se pega en ningún chat. GitLab borra ese archivo a las 24 horas: cambiá la clave al entrar.

## 3. Registrar opensoma

1. **Admin area → Applications → Add new application**.
2. Nombre: `opensoma`.
3. Redirect URI: `http://localhost:8929` (lo pide, pero no se usa).
4. **Desmarcá «Confidential»** y **tildá «Device authorization grant»** (en las aplicaciones nuevas viene apagada, y sin eso GitLab no deja iniciar sesión con un código).
5. Marcá `read_user` y `write_repository`.
6. Guardá y copiá el **Application ID**. No es una clave: se puede compartir.

## 4. Crear el repositorio

Creá un proyecto **privado** y vacío, sin README, por ejemplo `opensoma-prueba`. Su dirección queda:

```
http://localhost:8929/root/opensoma-prueba.git
```

## 5. Probar en opensoma

1. En el inicio tocá **Repositorio de opensoma…** y pegá esa dirección.
2. Tocá **Iniciar sesión con…**. Te pide el identificador: pegá el Application ID (que es GitLab lo averigua opensoma).
3. Tocá **Iniciar sesión con GitLab**. Se abre el navegador: escribí el código que muestra opensoma y aceptá.
4. Tocá **Probar y conectar**. Tienen que dar bien los cinco pasos.

El paso a paso de las pruebas, con qué anotar en el plan, está en [PRUEBAS.md](PRUEBAS.md).

## Con dos PCs

El GitLab corre en una PC (la «PC 1») y la otra entra por la red de tu casa u oficina. Las dos tienen que usar **la
misma dirección**, con la IP de la PC 1 (no `localhost`): GitLab arma con ella la página donde se confirma el inicio
de sesión, y opensoma no abre una página que no sea del mismo servidor que el repositorio.

1. **En la PC 1**, averiguá su IP en la red (algo como `192.168.1.50`):

   ```powershell
   ipconfig
   ```

2. Levantá el GitLab con esa IP (cambiá el número por el tuyo). Tarda unos minutos en reconfigurarse; no pierde datos:

   ```powershell
   $env:GITLAB_HOST = "192.168.1.50"; docker compose up -d
   ```

3. Windows puede preguntar si dejás que Docker reciba conexiones de la red: aceptá para redes **privadas**. Si desde
   la PC 2 no abre `http://192.168.1.50:8929` en el navegador, es el firewall de la PC 1.
4. **En la PC 1**, en opensoma: quitá el repositorio que estaba con `localhost` y conectalo de nuevo con
   `http://192.168.1.50:8929/…`. Es otro servidor para opensoma: pide el Application ID otra vez (el mismo de antes).
5. En la lista, tocá **Invitar otra PC** y pasale el código a la PC 2 (por chat, mail, lo que quieras: no lleva claves).
6. **En la PC 2**, en opensoma: **Repositorio de opensoma…**, pegá la invitación en el lugar de la dirección, **Iniciar
   sesión con GitLab** (con un usuario de ese GitLab que sea miembro del proyecto) y **Probar y conectar**.
7. En cada PC, abrí el mismo proyecto de trabajo y mirá su backlog. No hay que conectar nada: el proyecto usa el
   repositorio solo. En **Configuración → Repositorio de opensoma** de la PC 2 tiene que figurar el mismo proyecto
   que anotó la PC 1.

Va por http, sin cifrar: sirve para una prueba en tu red, no para dejarlo así.

## Apagarlo y borrarlo

Apagarlo sin perder nada:

```powershell
docker compose stop
```

Volver a prenderlo:

```powershell
docker compose start
```

Borrarlo con todos sus datos:

```powershell
docker compose down -v
```

## Si algo no anda

- **La página da error 502**: todavía está arrancando. Se recarga sola; si pasan 15 minutos, mirá el registro con
  `docker compose logs --tail 50 gitlab`.
- **Anda muy lento**: el archivo le baja el consumo a propósito. Dale más memoria a Docker Desktop.
- **El puerto 8929 está ocupado**: cambialo en `docker-compose.yml` en los dos lugares (`ports` y `external_url`) y
  usá ese número en todas las direcciones de arriba.
- **opensoma dice que la aplicación no puede iniciar sesión con un código**: revisá que «Confidential» esté
  desmarcado y que la imagen sea GitLab 17.9 o posterior.
