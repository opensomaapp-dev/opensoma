# Probar el cifrado de las claves en Linux y macOS

opensoma guarda las claves que cargás (Configuración → Claves) y los accesos de las integraciones (Notion, Linear…)
**cifrados con el almacén de claves de cada sistema**. En Windows eso está probado. En **Linux** y **macOS** el código
está escrito y probado con un almacén simulado, pero **falta comprobarlo en una máquina de verdad**: esta guía es para
hacer esa comprobación y anotar el resultado.

| Sistema | Dónde vive la clave maestra | Programa que usa opensoma | Estado |
|---|---|---|---|
| Windows | Almacén de Windows (DPAPI) | PowerShell | Probado |
| Linux | Llavero del escritorio (GNOME Keyring, KWallet) | `secret-tool` | **Falta probar** |
| macOS | Llavero (Keychain) | `security` | **Falta probar** (no hubo una Mac a mano) |

Cómo funciona: opensoma genera una **clave maestra** al azar, la guarda en el llavero del sistema y cifra con ella el
archivo `~/.opensoma/secrets.json` (AES-256-GCM). El archivo copiado a otra máquina o a otra cuenta no sirve. El
detalle está en [11 · Seguridad y secretos](../arquitectura/11-seguridad-y-secretos.md).

> **No pegues claves de verdad en ningún lado mientras probás.** Usá un valor inventado, como `prueba-1234-abcd`. Y si
> algún comando te muestra la clave maestra, no la copies a un chat, un ticket ni un commit.

## Antes de empezar

1. Tené opensoma corriendo desde el código en esa máquina: seguí [Compilar y levantar](compilar-y-levantar.md) (o
   [Instalar en Linux](../guia/15-instalar-en-linux.md)). En resumen:

```bash
git clone https://github.com/<tu-usuario>/opensoma.git
```

```bash
cd opensoma && npm run install:all
```

```bash
npm run desktop
```

2. Tené una **sesión de escritorio abierta** (no por SSH ni en una terminal sin entorno gráfico): el llavero se
   desbloquea al iniciar sesión.
3. Si ya usabas opensoma en esa máquina, guardá una copia del archivo de claves por las dudas:

```bash
cp ~/.opensoma/secrets.json ~/secrets.antes.json
```

## Linux (Ubuntu)

### 1. Instalar el programa del llavero

```bash
sudo apt install -y libsecret-tools
```

En Fedora y en Arch el paquete se llama `libsecret`. El instalador `.deb` de opensoma ya lo pide; con el `.AppImage` o
corriendo desde el código hay que instalarlo a mano.

### 2. Comprobar que el llavero responde

```bash
printf 'hola' | secret-tool store --label="prueba opensoma" servicio prueba-opensoma
```

```bash
secret-tool lookup servicio prueba-opensoma
```

Tiene que imprimir `hola`. Si se queda esperando o da error, el llavero no está disponible en esa sesión: opensoma va
a guardar las claves sin cifrar y lo va a avisar (ver «Si algo sale distinto»). Borrá la prueba:

```bash
secret-tool clear servicio prueba-opensoma
```

### 3. Cargar una clave de prueba en opensoma

Abrí opensoma, un proyecto cualquiera, **Configuración → Claves**, y cargá una clave inventada (por ejemplo
`PRUEBA_LINUX` con el valor `prueba-1234-abcd`).

- [ ] La pantalla dice **«Se guardan cifradas con el llavero de tu sesión de Linux»**.
- [ ] La clave aparece en la lista mostrando solo los últimos 4 caracteres (`abcd`).

### 4. Mirar el archivo

```bash
cat ~/.opensoma/secrets.json
```

- [ ] Dice `"protection": "keystore"`.
- [ ] El valor de `PRUEBA_LINUX` empieza con `v1:` y **no** aparece `prueba-1234-abcd` en ningún lado.

```bash
grep -c "prueba-1234-abcd" ~/.opensoma/secrets.json
```

Tiene que dar `0`.

### 5. Comprobar que la clave maestra quedó en el llavero

Abrí la app **Contraseñas y claves** (Seahorse) y buscá una entrada llamada **opensoma**. No hace falta abrirla.

- [ ] Existe la entrada `opensoma`.

### 6. Cerrar, abrir y usar

Cerrá opensoma del todo, volvé a abrirlo y entrá otra vez a Claves.

- [ ] La clave sigue en la lista.
- [ ] Una sesión o un chat que use una clave real la puede leer (si tenés alguna integración conectada, probala).

### 7. Lo que ya estaba guardado sin cifrar

Solo si antes de esta versión ya tenías claves en esa máquina: tu archivo decía `"protection": "file"`. Después de
abrir opensoma y lanzar cualquier cosa que use las claves:

- [ ] El archivo pasó a `"protection": "keystore"` y los valores viejos ya no están a la vista.
- [ ] Las claves siguen funcionando.

## macOS

### 1. Comprobar que el Llavero responde

`security` viene con el sistema; no hay nada que instalar.

```bash
security find-generic-password -s opensoma -a clave-maestra
```

Antes de usar opensoma tiene que decir que no encontró el elemento. Eso está bien.

### 2. Cargar una clave de prueba en opensoma

Abrí opensoma, **Configuración → Claves**, y cargá `PRUEBA_MAC` con el valor `prueba-1234-abcd`.

La primera vez macOS puede preguntar si dejás que el programa use el Llavero: elegí **Permitir siempre**. Anotá si
preguntó y cuántas veces.

- [ ] La pantalla dice **«Se guardan cifradas con el Llavero de macOS»**.
- [ ] La clave aparece mostrando solo los últimos 4 caracteres.

### 3. Mirar el archivo

```bash
cat ~/.opensoma/secrets.json
```

- [ ] Dice `"protection": "keystore"`.
- [ ] El valor empieza con `v1:` y no aparece el texto de prueba.

```bash
grep -c "prueba-1234-abcd" ~/.opensoma/secrets.json
```

Tiene que dar `0`.

### 4. Comprobar que la clave maestra quedó en el Llavero

```bash
security find-generic-password -s opensoma -a clave-maestra
```

Ahora tiene que mostrar los datos del elemento (sin `-w` no muestra el valor).

- [ ] El elemento existe.

### 5. Cerrar, abrir y usar

- [ ] Después de cerrar y abrir opensoma, la clave sigue en la lista.
- [ ] macOS no vuelve a preguntar cada vez (si pregunta en cada arranque, anotalo: hay que ajustarlo).
- [ ] Una sesión o un chat que use una clave real la puede leer.

## Si algo sale distinto

| Lo que ves | Qué significa | Qué hacer |
|---|---|---|
| La pantalla Claves dice **«Ahora no están cifradas»** (Linux) | opensoma no encontró el llavero: falta `secret-tool`, o la sesión no tiene uno (SSH, sin escritorio) | Instalá `libsecret-tools`, entrá con tu sesión de escritorio y volvé a abrir opensoma: se cifran solas |
| El archivo dice `"protection": "file"` | Lo mismo: se guardó sin cifrar, solo con permisos | Igual que arriba |
| «No se pudo abrir el almacén de claves del sistema» | El llavero está bloqueado y hay claves ya cifradas | Desbloquealo (en Ubuntu, con Contraseñas y claves; en macOS, con Acceso a Llaveros) y reintentá |
| El paso 2 de Linux se queda esperando | El llavero pide desbloquearse con una ventana que no aparece | Anotalo: es el caso que más interesa conocer |
| Una clave dejó de funcionar después de la migración | No debería pasar | Restaurá la copia (`cp ~/secrets.antes.json ~/.opensoma/secrets.json`) y avisá |

## Volver atrás y limpiar

Para borrar la clave de prueba, usá el botón de la pantalla Claves. Para sacar también la clave maestra del llavero
(**solo si no quedan claves cifradas con ella**: lo que esté cifrado se vuelve ilegible):

```bash
secret-tool clear service opensoma account clave-maestra
```

```bash
security delete-generic-password -s opensoma -a clave-maestra
```

El primero es de Linux; el segundo, de macOS.

## Qué anotar al terminar

- El sistema y su versión (por ejemplo, Ubuntu 24.04 con GNOME).
- Si opensoma corrió desde el código, desde el `.deb` o desde el `.AppImage`.
- Qué casilleros de esta guía quedaron tildados y cuáles no.
- Lo que dijo la pantalla Claves, textual.
- Si el sistema preguntó algo (una ventana para desbloquear el llavero, un permiso) y cuántas veces.

Con eso se actualiza la columna **Estado** de la tabla de arriba y la de
[11 · Seguridad y secretos](../arquitectura/11-seguridad-y-secretos.md).
