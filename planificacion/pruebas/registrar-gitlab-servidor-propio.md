# Registrar opensoma en un GitLab propio (el servidor de la empresa)

Para la empresa que tiene su GitLab en un servidor suyo (`https://gitlab.miempresa.com`). Lo hace **quien
administra ese GitLab**, una sola vez. Después las personas solo tocan **Iniciar sesión con GitLab**.

Acá el registro que trae opensoma no sirve: ese vale solo para gitlab.com. Cada servidor propio tiene el suyo.

Para gitlab.com es otro documento: [registrar-gitlab.md](registrar-gitlab.md). Para practicar antes en una PC, sin
tocar el servidor de la empresa, está el [GitLab local de prueba](gitlab-prueba/README.md).

## Qué hace falta

- **GitLab 17.9 o posterior.** Antes de esa versión no se puede iniciar sesión con un código. Se ve en
  **Help → Help** o en **Admin area → Dashboard**.
- Un usuario **administrador** de ese GitLab.
- Que las PCs con opensoma lleguen al servidor por la red.

## Qué sale de acá

Un **Application ID**. **No es una clave**: se puede compartir entre las PCs de la empresa.

Lo que **no** se usa y no se le pasa a nadie: el **Secret** que GitLab muestra al lado.

## 1. Registrar la aplicación

1. Entrá al GitLab de la empresa como administrador.
2. **Admin area → Applications → Add new application**.

Hacerlo desde el **Admin area** la deja para todo el servidor. También se puede registrar desde un grupo
(**Settings → Applications**) si no hay un administrador a mano: sirve igual.

| Campo | Qué poner |
|-------|-----------|
| **Name** | `opensoma` |
| **Redirect URI** | La dirección del propio GitLab (`https://gitlab.miempresa.com`). Lo pide, pero no se usa |
| **Trusted** | Sin tildar. Así cada persona ve y acepta el permiso la primera vez |
| **Confidential** | **Destildado.** Viene tildado. Si queda así, GitLab pide una clave secreta que opensoma no tiene |
| **Device authorization grant** | **Tildado.** Es lo que deja iniciar sesión con un código. En las aplicaciones nuevas viene apagada |
| **Scopes** | Solo `read_user` y `write_repository` |

Tocá **Save application**.

## 2. Copiar el Application ID

- **Application ID**: una tira larga de letras y números. **Es este.**
- **Secret**: empieza con `gloas-`. **No es este.** Si alguien lo pega en opensoma por error, opensoma lo dice, no
  lo guarda y no lo manda al servidor.

## 3. Crear el repositorio de opensoma

Un proyecto **privado** y vacío, sin README, por ejemplo `opensoma-backlog`. Ahí van el backlog, los sprints, las
decisiones y la memoria; el trabajo sigue en sus repositorios de siempre.

Sumá como miembros a las personas que van a usar opensoma, con rol **Developer** o más.

## 4. La primera PC

1. En el inicio de opensoma, **Repositorio de opensoma…** y pegá la dirección del proyecto
   (`https://gitlab.miempresa.com/grupo/opensoma-backlog.git`).
2. Tocá **Iniciar sesión con…**. opensoma avisa que todavía no está registrado en ese servidor y pide el
   identificador: pegá el **Application ID** y tocá **Guardar e iniciar sesión**. Que el servidor es GitLab lo
   averigua opensoma solo.
3. Se abre el navegador en el GitLab de la empresa. Escribí el código que muestra opensoma y aceptá.
4. Tocá **Probar y conectar**. Tienen que dar bien los cinco pasos.

## 5. Las demás PCs

No hace falta cargar el identificador en cada una.

1. En la primera PC, en la lista de repositorios, tocá **Invitar otra PC**. Arma un código.
2. Pasalo por donde quieras (chat, mail): **no lleva claves ni sesiones**, solo la dirección, el nombre y el
   identificador.
3. En la otra PC: **Repositorio de opensoma…**, pegá la invitación en el lugar de la dirección, **Iniciar sesión
   con GitLab** con el usuario de esa persona, y **Probar y conectar**.

Cada persona entra con **su** usuario: lo que hace queda a su nombre en GitLab.

## Sacarle el acceso a alguien

- **A una persona:** quitala del proyecto en GitLab, o que revoque opensoma en **Edit profile → Applications →
  Authorized applications**. Su PC avisa y lo que hace queda guardado hasta que vuelva a entrar.
- **A todos:** borrá la aplicación en **Admin area → Applications**.

## Si algo no anda

- **opensoma dice qué casilla falta** («Device authorization grant»): editá la aplicación, tildala y guardá.
- **opensoma dice que la aplicación no puede iniciar sesión con un código**: revisá que **Confidential** esté
  destildado y que el GitLab sea 17.9 o posterior.
- **opensoma dice que la aplicación no tiene los permisos**: faltan `read_user` o `write_repository`.
- **Inicia sesión pero no llega al repositorio**: la persona no es miembro del proyecto o no tiene rol para
  escribir.
- **El navegador no abre la página del código**: esa PC no llega al servidor (red, VPN) o la dirección externa del
  GitLab está mal puesta. opensoma solo abre la página si es del mismo servidor que el repositorio.

Nunca se anota una clave ni un token en este documento.
