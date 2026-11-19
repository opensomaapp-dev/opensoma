# Sesiones en cadena (y una sesión a la vez)

## Una sesión a la vez por proyecto

Todas las sesiones de un proyecto trabajan en **la misma carpeta**, cada una en su rama (`feature/<sesión>`). Si dos
trabajaran al mismo tiempo, se cambiarían la rama entre ellas y mezclarían su trabajo. Por eso opensoma deja **una
sola sesión trabajando a la vez** en cada proyecto:

- Mientras una sesión **trabaja** o **espera tu aprobación**, no se puede empezar otra, ni retomar o aprobar otra.
  opensoma te dice cuál está ocupando el proyecto.
- Una sesión **detenida, bloqueada o terminada** no ocupa nada: podés empezar otra.
- Si mandás comentarios (Código, Revisor) a una sesión mientras otra trabaja, quedan como tareas en su tablero y se
  hacen cuando la retomes.

## Sesiones en cadena, con distintos equipos

Una sesión puede **arrancar desde lo que hizo otra**. Sirve para cualquier tipo de equipo:

- Software: el equipo de **backend** construye la API; después, una sesión del equipo de **front** hace las pantallas
  que la usan.
- Legal: un equipo **redacta** la demanda; después otro **la traduce** y prepara la presentación.
- Marketing: un equipo arma la **campaña**; después otro produce **las piezas** para cada red.

### Cómo se hace

Primero, cada equipo tiene que estar **instalado** en el proyecto. Los que traen tus packs se suman en **Equipos →
Equipos de tus packs → Instalar**: quedan como uno más, sin cambiar el equipo por
defecto.

En **Sesiones → Nueva sesión**:

1. **Equipo:** elegí el equipo que hace esta parte (por ejemplo, front).
2. **Parte de:** elegí la sesión anterior (por ejemplo, la del backend). Por defecto parte de **donde está el
   proyecto ahora**: si la última sesión terminó y no cambiaste de rama, eso ya es lo que hizo esa sesión, y lo dice.
3. Escribí la orden y empezá.

### Qué recibe el equipo nuevo

- **El trabajo de la sesión anterior**: arranca desde su rama, así que todo lo que hizo ya está en la carpeta.
- **El contexto**: los roles que planifican (analista, tech lead…) reciben "Lo que ya hizo la sesión anterior": su
  orden, el equipo, si terminó, y el resumen de su entrega. Así construyen sobre eso en vez de rehacerlo.
- La sesión nueva queda en su propia rama (`feature/<sesión nueva>`), que tiene lo de las dos.

En la sesión en vivo se ve **"Continúa lo que hizo «…»"**, con un enlace a la sesión anterior.

## Atender la revisión de un pull request

Si el revisor de un PR pidió cambios (o dejó hilos abiertos) y nadie volvió a trabajar en eso, lanzá una sesión con el
equipo que hizo ese trabajo y una orden que nombre los PRs, por ejemplo:

> Resolver los comentarios de revisión de los PR #2, #3 y #4

Al empezar, opensoma lee de GitHub lo pendiente de cada PR (la última revisión que pidió cambios y cada hilo sin
resolver) y se lo da al equipo: arma una tarea por punto, las hace, las revisa y las verifica. Al entregar, responde en
cada hilo qué se cambió y el revisor cierra los que comprueba arreglados. En la sesión en vivo se ve "revisión a
resolver: N punto(s) pendiente(s) en PR #…". Hace falta `gh` con sesión (`gh auth login`).

Conviene que **parta de** la sesión que tiene todo el trabajo junto (por ejemplo, la última del roadmap): así las
correcciones quedan sobre lo más nuevo y no sobre ramas viejas.

Lo que el revisor marca como menor (no bloquea) queda como tarea del tablero con la etiqueta **pendiente**, para otra
sesión.

> Conviene continuar una sesión **terminada**. Si continuás una detenida o bloqueada, el equipo nuevo arranca con ese
> trabajo a medias (y se lo dice).

## Partir de una sesión de otra PC

La cadena también puede cruzar de una PC a otra (por ejemplo, una oficina hace el backend y otra lo prueba). El punto
de encuentro es el **repositorio remoto** del proyecto: las dos PCs tienen que tener clonado el mismo.

1. **En la PC que hizo el trabajo**: abrí la sesión terminada → **Publicar para otras PCs**. opensoma sube la rama de
   la sesión al remoto, junto con su informe. Es un `push`: por eso es un botón que apretás vos.
2. **En la otra PC**: Sesiones → **Sesiones de otras PCs**. opensoma consulta el remoto y lista las publicadas, con
   qué PC la publicó, el equipo y sus tareas. Elegí **Traer y partir de esta**.
3. La sesión queda en la lista como **traída de** esa PC (terminada, con su informe) y elegida en **Parte de**. Lanzá
   la sesión nueva como siempre: el equipo arranca con ese trabajo ya hecho y recibe el resumen.

Para tener en cuenta:

- Se publican sesiones **terminadas** y que trabajaron en su propia rama (`feature/<id>`).
- Una sesión traída **no se retoma** en esta PC ni se vuelve a publicar: es el resultado de otra. Lo que hagas a partir
  de ella es una sesión nueva, con su rama.
- Si la otra PC siguió trabajando en esa rama y la subió, **Traer** de nuevo la adelanta. Si esta PC tiene cambios
  propios en esa rama, opensoma no la pisa y lo avisa.
- El relevo viaja en una referencia propia de git (`refs/opensoma/sesiones/<id>`): no aparece como rama ni en la
  historia del proyecto.
- Publicar y traer se hacen **en la PC**, no desde el celular.

Cómo está hecho: [`run/relay.mjs`](../../../engine/src/run/relay.mjs) y la
[propuesta de varias oficinas, etapa 2](../arquitectura/18-propuesta-varias-oficinas.md).
