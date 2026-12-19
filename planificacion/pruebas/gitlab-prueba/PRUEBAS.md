# Las tres pruebas con el GitLab local

Con el GitLab de esta carpeta ya levantado ([cómo levantarlo](README.md)). Son tres pruebas, en este orden:

1. **Iniciar sesión con el navegador** (C11.1 a C11.6).
2. **Que la sesión siga, se corte y se cierre** (C11.7 a C11.9).
3. **Entrar con usuario y clave de acceso** (C10).

**Dónde va el veredicto:** en el [plan 1](../../01-donde-se-guarda-el-trabajo.md), en la tabla de **C11** y de
**C10**: columna **Resultado** (anduvo / no anduvo) y **Notas**. Al terminar cada cambio, su línea
`> RESULTADO DE C…:`. Y una fila en «Registro de tandas de prueba». Acá no se anota nada.

**Si algo falla:** copiá en **Notas** el mensaje que muestra opensoma, tal cual. Nunca una clave ni un token.

---

## Antes de empezar (una sola vez)

1. Entrá a `http://localhost:8929` como `root`.
2. **Registrá opensoma**: **Admin area → Applications → Add new application**.
   - Nombre: `opensoma`.
   - Redirect URI: `http://localhost:8929`.
   - **Desmarcá «Confidential»**.
   - **Tildá «Device authorization grant»** (viene apagada en las aplicaciones nuevas).
   - Marcá `read_user` y `write_repository`.
   - Guardá y dejá a mano el **Application ID**.
3. **Creá dos proyectos privados y vacíos** (sin README): `opensoma-prueba` y `opensoma-clave`.
4. Abrí opensoma desde el código, con el instalado cerrado:

   ```powershell
   npm run desktop
   ```

Direcciones que vas a usar:

```
http://localhost:8929/root/opensoma-prueba.git
http://localhost:8929/root/opensoma-clave.git
```

---

## Prueba 1 — Iniciar sesión con el navegador

En el inicio de opensoma, **Repositorio de opensoma…**.

| Paso | Qué hacer | Qué tiene que pasar | Va en |
|------|-----------|---------------------|-------|
| 1 | Pegá la dirección de `opensoma-prueba` y tocá **Iniciar sesión con…** | Pide solo el identificador (si es GitHub o GitLab lo averigua opensoma) | C11.1 |
| 2 | Pegá el Application ID y tocá **Guardar e iniciar sesión** | Se abre el navegador en la página de GitLab y opensoma muestra un código | C11.2 y C11.6 |
| 3 | En el navegador, **cancelá** (o denegá) en vez de aceptar | opensoma dice «No se inició sesión» | C11.4 |
| 4 | Tocá de nuevo **Iniciar sesión con GitLab** y, mientras espera, **Cancelar** en opensoma | Deja de esperar y vuelve el botón, sin sesión | C11.5 |
| 5 | Otra vez **Iniciar sesión con GitLab**: escribí el código en el navegador y **aceptá** | «Sesión iniciada como root», y enseguida prueba y conecta solo: los cinco pasos dan bien | C11.3 y C11.6 |
| 6 | Mirá la lista de arriba (no hace falta tocar **Probar y conectar**) | El repositorio aparece en la lista con «Entra como root (sesión iniciada en opensoma)» | C11.3 |

| 7 | En la lista, tocá **Invitar otra PC** | Dice «Invitación copiada» y muestra el código | C11.11 |
| 8 | **Quitá** el repositorio. Cerrá opensoma, borrá el archivo `repositorios-apps.json` de la carpeta `.opensoma` de tu usuario y abrilo de nuevo (así queda como una PC nueva). Pegá la invitación en el lugar de la dirección | Se completan la dirección y el nombre, y aparece **Iniciar sesión con GitLab** sin pedir el identificador | C11.12 |

C11.2 y C11.3 dicen «GitHub» en el plan: con GitLab se anotan en **C11.6**. Dejá C11.2, C11.3 y C11.10 sin
resultado y poné en Notas «falta registrar la GitHub App».

---

## Prueba 2 — Que la sesión siga, se corte y se cierre

Hace falta un proyecto de opensoma que use ese repositorio: abrí un proyecto de prueba (no uno real) y creá un ítem
en su backlog. Se conecta solo; en **Configuración → Repositorio de opensoma** tiene que figurar `opensoma-prueba`.

| Paso | Qué hacer | Qué tiene que pasar | Va en |
|------|-----------|---------------------|-------|
| 1 | Creá un ítem en el backlog | Se sube sin pedir nada | — |
| 2 | Dejá opensoma abierto **más de 2 horas** y creá otro ítem | Se sube sin pedir nada: la sesión se renovó sola | C11.7 |
| 3 | En GitLab: tu avatar → **Edit profile → Applications → Authorized applications → Revoke** en opensoma. En opensoma, creá un ítem | El backlog avisa que hay que iniciar sesión de nuevo; el ítem queda guardado en la PC | C11.8 |
| 4 | En el inicio, **Repositorio de opensoma…**, pegá la dirección e iniciá sesión de nuevo. Volvé al backlog | El ítem que había quedado en la PC se sube | C11.8 |
| 5 | En el inicio, pegá la dirección y tocá **Cerrar sesión** | La lista dice «Entra con la cuenta de git de esta PC» | C11.9 |

El paso 2 es el único que tarda. Podés seguir con la prueba 3 mientras esperás y volver después, pero hacelo
**antes** del paso 3: una vez revocada ya no hay qué renovar.

---

## Prueba 3 — Entrar con usuario y clave de acceso

Con el otro proyecto, `opensoma-clave`. En GitLab creá dos claves en **el proyecto → Settings → Access tokens**:

- **De escritura:** rol **Maintainer**, permisos `read_repository` y `write_repository`.
- **De solo lectura:** rol **Maintainer**, solo `read_repository`.

GitLab muestra cada clave una sola vez: copiala directo al campo de opensoma. Como usuario sirve cualquier nombre,
por ejemplo `opensoma`.

| Paso | Qué hacer | Qué tiene que pasar | Va en |
|------|-----------|---------------------|-------|
| 1 | Pegá la dirección de `opensoma-clave`, poné solo el usuario (sin clave) y **Probar y conectar** | Aviso amarillo: faltan los dos datos | C10.4 |
| 2 | Usuario y una clave **inventada** | Falla el primer paso: no aceptó ese usuario y esa clave | C10.2 |
| 3 | Usuario y la clave de **solo lectura** | Falla en «escribe»: esa cuenta no tiene permiso | C10.3 |
| 4 | Usuario y la clave de **escritura** | Los cinco pasos dan bien; en la lista dice «Entra como opensoma (cuenta cargada en opensoma)» | C10.1 |
| 5 | Conectá un proyecto de prueba a ese repositorio, creá un ítem, cerrá opensoma, abrilo y creá otro | Los dos se suben sin que git pida nada | C10.6 |
| 6 | Abrí el **Administrador de credenciales** de Windows y el archivo `repositorios-claves.json` de la carpeta `.opensoma` de tu usuario | En Windows no aparece esa cuenta; en el archivo la clave no se lee | C10.7 |
| 7 | En la lista, **Quitar** el repositorio | Se va, y con él su cuenta | C10.8 |

C10.5 (una dirección `git@…`) no necesita servidor: pegá `git@localhost:root/opensoma-clave.git` con usuario y
clave, y tiene que decir que usuario y clave valen solo para https.

---

## Al terminar

1. Completá las tablas de C10 y C11 en el plan, y sus líneas `> RESULTADO DE C10:` y `> RESULTADO DE C11:`.
2. Sumá una fila en «Registro de tandas de prueba»: fecha, «C10 y C11», «GitLab local en Docker, Windows 11».
3. Avisame y leo los veredictos del documento.
