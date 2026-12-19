# Registrar opensoma en GitLab (gitlab.com)

Es el trámite de la pregunta D del [plan 01](../01-donde-se-guarda-el-trabajo.md). Se hace **una sola vez**, con tu
cuenta de gitlab.com, y sirve para todos los que usen opensoma con gitlab.com. Sin esto, **Iniciar sesión con
GitLab** le pide un identificador a cada persona.

Si el GitLab es el de una empresa, en su propio servidor, es otro documento:
[registrar-gitlab-servidor-propio.md](registrar-gitlab-servidor-propio.md).

Lleva unos 5 minutos. Los nombres de los menús son los de la página en inglés y pueden cambiar un poco.

## Qué sale de acá

Un **Application ID**. **No es una clave**: se puede compartir y va adentro de opensoma.

Lo que **no** se usa y no se le pasa a nadie: el **Secret** que GitLab muestra al lado.

## 1. Abrir el formulario

Hay dos lugares. Elegí uno:

- **De tu cuenta** (lo más simple): tu foto → **Edit profile** → en el menú de la izquierda, **Applications** →
  **Add new application**.
- **De un grupo** (si opensoma tiene su grupo en GitLab, así no depende de una persona): el grupo → **Settings →
  Applications** → **Add new application**.

Las dos sirven para cualquier usuario de gitlab.com, no solo para vos o tu grupo.

## 2. Llenar el formulario

| Campo | Qué poner |
|-------|-----------|
| **Name** | `opensoma` |
| **Redirect URI** | Cualquier dirección `https://` tuya (la página de opensoma). Lo pide, pero no se usa |
| **Confidential** | **Destildado.** Viene tildado. Si queda así, GitLab pide una clave secreta que opensoma no tiene |
| **Device authorization grant** | **Tildado**, si la casilla aparece. Es lo que deja iniciar sesión con un código. En las aplicaciones nuevas viene apagada |
| **Scopes** | Solo `read_user` y `write_repository` |

Tocá **Save application**.

## 3. Copiar el Application ID

GitLab muestra la aplicación con dos datos:

- **Application ID**: una tira larga de letras y números. **Es este.**
- **Secret**: empieza con `gloas-`. **No es este.** No lo copies ni lo pegues en ningún lado. Si lo pegás en
  opensoma por error, opensoma lo dice, no lo guarda y no lo manda al servidor.

## 4. Probarlo en opensoma

Hace falta un proyecto **privado** en gitlab.com para usar de repositorio de opensoma. Si lo creás para la prueba,
que sea vacío, sin README.

1. En el inicio, **Repositorio de opensoma…** y pegá la dirección `https://gitlab.com/…/….git`.
2. Tocá **Iniciar sesión con…**. Pide el identificador: pegá el **Application ID** y tocá **Guardar e iniciar
   sesión**.
3. Se abre el navegador. Escribí el código que muestra opensoma y aceptá con tu cuenta.
4. Tocá **Probar y conectar**. Tienen que dar bien los cinco pasos.

Anotá el resultado en las pruebas de **C11** del plan.

## 5. Dejarlo adentro de opensoma

Pasame el **Application ID** y lo pongo en opensoma (`BUILT_IN` de `engine/src/repos/sign-in.mjs`). Desde la
versión siguiente nadie carga nada: se toca **Iniciar sesión con GitLab** y listo.

## Si algo no anda

- **opensoma dice qué casilla falta** («Device authorization grant»): abrí la aplicación en GitLab, **Edit**,
  tildala y guardá.
- **opensoma dice que la aplicación no tiene los permisos**: faltan `read_user` o `write_repository`. **Edit**,
  marcalos y guardá.
- **Pide una clave secreta o contesta que el cliente no es válido**: quedó tildado **Confidential**.
- **Inicia sesión pero no llega al repositorio**: la cuenta con la que entraste no es miembro del proyecto, o lo es
  con un rol que no puede escribir (hace falta **Developer** o más).

Nunca se anota una clave ni un token en este documento.
