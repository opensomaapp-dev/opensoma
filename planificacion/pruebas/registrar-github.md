# Registrar opensoma en GitHub (github.com)

Es el trámite de la pregunta D del [plan 01](../01-donde-se-guarda-el-trabajo.md). Se hace **una sola vez**, con tu
cuenta de GitHub, y sirve para todos los que usen opensoma con github.com. Sin esto, **Iniciar sesión con GitHub** le
pide un identificador a cada persona.

Lleva unos 10 minutos. Los nombres de los menús son los de la página en inglés; GitHub los cambia cada tanto, así
que alguno puede estar un poco distinto.

## Qué sale de acá

Un **Client ID** (empieza con `Iv`). **No es una clave**: se puede compartir y va adentro de opensoma.

Lo que **no** hace falta y no se le pasa a nadie: el *client secret* y la *private key*. No los generes.

## 1. Crear la aplicación

1. Entrá a github.com con tu cuenta.
2. Arriba a la derecha, tu foto → **Settings**.
3. En el menú de la izquierda, abajo de todo: **Developer settings**.
4. **GitHub Apps** → **New GitHub App**.

Tiene que ser una **GitHub App**. Al lado hay otra opción, «OAuth Apps»: esa no sirve, porque pide acceso a todos
los repositorios de la persona.

Si opensoma va a ser de una organización tuya y no de tu cuenta personal, hacelo desde la organización:
**Settings** de la organización → **Developer settings** → **GitHub Apps**.

## 2. Llenar el formulario

| Campo | Qué poner |
|-------|-----------|
| **GitHub App name** | `opensoma`. El nombre es único en todo GitHub: si está tomado, probá `opensoma-app` |
| **Homepage URL** | La página de opensoma. Es obligatorio; si todavía no hay página, la dirección del repositorio |
| **Callback URL** | Vacío. No se usa |
| **Expire user authorization tokens** | **Tildado** (viene así). Hace que los accesos venzan y se renueven solos |
| **Request user authorization (OAuth) during installation** | Sin tildar |
| **Enable Device Flow** | **Tildado.** Es lo que deja iniciar sesión con un código en el navegador. Viene apagado |
| **Webhook → Active** | **Destildado.** opensoma no recibe avisos de GitHub; si queda tildado te pide una dirección |

En **Permissions → Repository permissions**:

| Permiso | Valor |
|---------|-------|
| **Contents** | **Read and write** |
| **Metadata** | **Read-only** (se pone solo al elegir el anterior) |

Todo lo demás queda en «No access». No toques los permisos de organización ni de cuenta.

En **Where can this GitHub App be installed?** elegí **Any account**, así cada empresa la puede instalar en su
organización. Si elegís «Only on this account» anda solo con tus repositorios.

Tocá **Create GitHub App**.

## 3. Copiar el Client ID

Al crearla GitHub muestra la página de la aplicación. Arriba hay dos números:

- **App ID**: un número corto. **No es este.**
- **Client ID**: empieza con `Iv`. **Es este.**

Copialo. No toques **Generate a new client secret** ni **Generate a private key**.

## 4. Instalarla en el repositorio

Una GitHub App solo entra a los repositorios donde está **instalada**. Si no se instala, iniciar sesión anda pero
la prueba de conexión falla.

1. En la página de la aplicación, a la izquierda: **Install App**.
2. Elegí la cuenta o la organización donde está el repositorio de opensoma.
3. Elegí **Only select repositories** y marcá **solo** el repositorio de opensoma (el privado, el del backlog).
4. **Install**.

Cada empresa que use opensoma hace este paso en su organización: lo hace quien la administra, una vez.

## 5. Probarlo en opensoma

1. En el inicio, **Repositorio de opensoma…** y pegá la dirección `https://github.com/…/….git`.
2. Tocá **Iniciar sesión con…**. Pide el identificador: pegá el **Client ID** y tocá **Guardar e iniciar sesión**.
3. Se abre el navegador. Escribí el código que muestra opensoma y aceptá con tu cuenta.
4. Tocá **Probar y conectar**. Tienen que dar bien los cinco pasos.

Es la prueba **C11.2** del plan: anotá ahí el resultado.

## 6. Dejarlo adentro de opensoma

Pasame el **Client ID** y lo pongo en opensoma (`BUILT_IN` de `engine/src/repos/sign-in.mjs`). Desde la versión
siguiente nadie carga nada: se toca **Iniciar sesión con GitHub** y listo.

## Si algo no anda

- **opensoma dice que la aplicación no puede iniciar sesión con un código**: falta tildar **Enable Device Flow**.
  Está en la página de la aplicación, en **General**; guardá con **Save changes**.
- **Inicia sesión pero la prueba de conexión no llega al repositorio**: la aplicación no está instalada en ese
  repositorio (paso 4), o la cuenta con la que entraste no puede escribir en él.
- **No deja instalarla en otra organización**: quedó en «Only on this account». En la página de la aplicación,
  **Advanced → Make public**.
- **Pegaste el App ID en lugar del Client ID**: opensoma avisa que el identificador no sirve. Usá el que empieza
  con `Iv`.

Nunca se anota una clave ni un token en este documento.
