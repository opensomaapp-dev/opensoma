# 16. Vincular tus PCs (los «pisos»)

Si tenés opensoma en varias PCs (por ejemplo, una oficina con varios pisos), cada PC puede **mirar** las sesiones de
las otras: en el **Inicio** de opensoma aparecen en **Otros pisos**, y en la **Oficina** podés pasar a la oficina de otra
PC con el selector **Piso**. Desde otra PC **solo se mira**: aprobar, responder o chatear se hace en esa PC o desde el
celular (desde **Pisos** sí se puede aprobar, pedir cambios, detener y retomar).

Las PCs se unen por tu **cuenta de opensoma**: entrás con **el mismo email** en cada una. Todo pasa por el puente de
opensoma publicado en Cloudflare: **no hace falta levantar nada local**.

Tiempo: **20 minutos** la primera vez (la parte 1 se hace una sola vez); **2 minutos** por cada PC después.

---

## Qué necesitás

| Qué | Para qué |
|---|---|
| **opensoma en la versión nueva en cada PC** (el instalador armado desde `D:\Workspaces\opensoma`, o `npm run desktop` desde esa carpeta) | Las versiones anteriores no tienen los pisos |
| **opensoma abierto en las PCs que querés mirar** | Una PC con opensoma cerrado aparece como «Sin conexión» |
| Una cuenta de **Resend** (gratis) | Manda el código de entrada por email (parte 1) |
| Acceso a la cuenta de **Cloudflare** del puente | Para publicar el puente (parte 1) |
| Un email que puedas leer | El de tu cuenta de opensoma |

> **Mientras no haya dominio propio**, Resend solo manda emails **a la dirección con la que creaste la cuenta de
> Resend**. Para las demos: creá la cuenta de Resend con el email que vas a usar en todas las PCs.

---

## Parte 1 — Preparar el puente (una sola vez)

El puente publicado tiene que estar en la versión con pisos y tener la clave de Resend. Si ya lo hiciste, saltá a la
parte 2.

### 1.1 Crear la clave de Resend

1. Entrá a **https://resend.com/signup** y creá la cuenta con **el email que vas a usar en las demos**. Confirmá el
   email.
2. En Resend: **API Keys → Create API Key**:
   - **Name:** `opensoma-puente`;
   - **Permission:** **Sending access**;
   - **Domain:** *All domains*.
3. Copiá la clave (empieza con `re_`). **Se muestra una sola vez**. No la pegues en ningún archivo ni en el chat.

### 1.2 Entrar a Cloudflare desde la PC

En **PowerShell**:

```powershell
cd D:\Workspaces\opensoma\mobile\bridge
```

```powershell
npm install
```

```powershell
npx wrangler whoami
```

Tiene que mostrar la cuenta de Cloudflare del puente (la del producto). Si dice que no estás conectado, o muestra
otra cuenta:

```powershell
npx wrangler login
```

Se abre el navegador: entrá con la cuenta del puente y tocá **Allow**. Repetí `npx wrangler whoami` para comprobar.

### 1.3 Cargar la clave de Resend en el puente

```powershell
npx wrangler secret put RESEND_API_KEY
```

La terminal pregunta el valor: **pegá la clave de 1.1** (clic derecho para pegar) y Enter. Queda cifrada en Cloudflare.

**Verificación:**

```powershell
npx wrangler secret list
```

Tiene que aparecer `RESEND_API_KEY` (solo el nombre: el valor nunca se muestra).

### 1.4 Publicar el puente en la versión nueva

```powershell
npm run deploy
```

Al terminar muestra la dirección: `https://opensoma-puente.opensoma-app.workers.dev`. No cambia, y los celulares que ya
estaban vinculados siguen vinculados.

> **Hay que publicarlo de nuevo con esta versión de opensoma.** En el puente están las organizaciones (varias
> personas, cada una con su cuenta), los avisos entre PCs de que cambió el tablero y el paso de pedidos cifrados. Con
> el puente viejo, lo de antes sigue andando, pero eso no.

**Verificación:** abrí en el navegador

```
https://opensoma-puente.opensoma-app.workers.dev/salud
```

Tiene que mostrar `{"ok":true,"servicio":"opensoma-puente"}`.

---

## Parte 2 — Entrar con tu cuenta en cada PC

Repetilo en **cada** PC, con **el mismo email**.

1. Abrí **opensoma** (la versión nueva). **Sin** la variable `OPENSOMA_PUENTE`: así usa el puente publicado.
2. Abrí cualquier proyecto.
3. **Configuración → Mobile**.
4. En **Tu cuenta de opensoma: tus PCs y el celular**, esperá que diga **Conectado** (en verde).
5. Escribí tu email → **Enviarme el código**.
6. Te llega un email «Tu código de opensoma» con 6 dígitos (la primera vez, mirá en spam). Escribilo → **Entrar**.

**Verificación:** dice *«Entraste como tu@email.com»*.

> El código vence a los **10 minutos**, sirve **una vez** y se pueden pedir **5 por hora** por email. Si pedís otro,
> usá siempre el último.

---

## Parte 3 — Ver las otras PCs

Con opensoma abierto en al menos dos PCs que ya entraron con tu cuenta:

| Dónde | Qué tenés que ver |
|---|---|
| **Inicio** de opensoma → **Otros pisos** | Las otras PCs con su nombre y su estado (**En línea**, **N trabajando** o **Sin conexión**), y debajo, las sesiones que están trabajando con su avance |
| Un proyecto → **Pisos** (en el menú) | **Este proyecto en todas tus PCs**: cuántas lo tienen, las sesiones en curso de cada una, lo que espera aprobación, las tareas y el consumo de 30 días, sumado y por PC |
| **Oficina** → selector **Piso** (arriba, a la izquierda) | «Piso: esta PC» y una opción por cada otra PC. Al elegir una aparece **Solo mirar**; si esa PC tiene varios proyectos, un segundo selector para elegir cuál |
| **Configuración → Mobile → Celulares y PCs vinculados** (en la PC mirada) | La PC que la mira, como **otra PC · de tu cuenta** (o de quién es, si es de otra persona de la organización), y si el vínculo va **cifrado**. Ahí mismo se puede desvincular |

Tocá una sesión en **Otros pisos**: se abre en la Oficina de esa PC (necesitás tener al menos un proyecto en esta PC
para abrir la Oficina).

### El repositorio de opensoma (opcional)

El backlog, los sprints, las decisiones y la memoria que comparten las PCs pueden ir en un **repositorio de git
aparte**, privado, en vez de ir junto con el trabajo. Sirve cuando no querés nada de opensoma en el repositorio del
proyecto, o cuando el trabajo del proyecto no está en git (una carpeta de documentos, por ejemplo).

1. En el **inicio** de opensoma tocá **Repositorio de opensoma…**.
2. Pegá la dirección de un repositorio de git **privado** y vacío (de GitHub, GitLab, Bitbucket, tu propio servidor)
   y, si querés, ponele un nombre. Si la PC ya entra a ese servidor con git, no hace falta nada más. Si no, en
   **Cuenta para entrar** poné tu usuario y una **clave de acceso** (token) creada en el servidor, con permiso para
   leer y escribir en ese repositorio: opensoma la guarda cifrada en esa PC y la usa solo para ese repositorio.
   Si el repositorio está en **GitHub** o en **GitLab**, en vez de la clave podés tocar **Iniciar sesión con…**: se
   abre el navegador, escribís el código que te muestra opensoma y aceptás con tu cuenta. La sesión se renueva sola.
   La primera vez en un servidor propio de la empresa, opensoma pide el identificador con el que el administrador lo
   registró ahí (no es una clave, y es uno solo para todos los repositorios de ese servidor; si es GitHub o GitLab
   lo averigua opensoma). Al guardarlo se abre el navegador para iniciar sesión. Si el servidor es un GitLab, quien
   registró la aplicación tiene que haberle tildado **Device authorization grant**: si falta, opensoma lo dice.
   Cargar el identificador se hace en **una sola PC**: en las demás, pegá en el lugar de la dirección la
   **invitación** que te pasen (en la PC que ya lo conectó, botón **Invitar otra PC**). Completa todo sola y no lleva
   ninguna clave: cada PC entra con su propia cuenta.
3. Tocá **Probar y conectar** (si iniciaste sesión con el navegador, lo hace solo apenas entrás). opensoma comprueba que llega, que es privado, que puede escribir y que dos PCs no se
   pueden pisar, y borra lo que usó para probar. Si es público, no lo conecta.
4. Abrí el proyecto, entrá a **Configuración** y, en **Repositorio de opensoma**, tocá **Conectar este proyecto**.
   opensoma ya propone todo: el repositorio (si hay uno solo no lo pregunta), el nombre (el del repositorio del
   trabajo) y, en las demás PCs, **ese mismo proyecto** que anotó la primera. Solo cambiás algo si no es lo que querés.
   **Este paso no hace falta:** con el repositorio conectado en la PC, cada proyecto lo usa solo (se conecta la
   primera vez que comparte algo, y si ya compartía su backlog por el repositorio del código, se lo lleva). Esta
   pantalla queda para cambiarlo o desconectarlo. Y si la PC no tiene ningún repositorio de opensoma conectado, el
   proyecto comparte por su repositorio de trabajo, como siempre.

Hacelo en **todas** las PCs del proyecto. Una que todavía no lo conectó ve el backlog como estaba, con un aviso de
que ahora está en el repositorio de opensoma (también en su Configuración); lo que hagas ahí mientras tanto queda
guardado en esa PC y se sube solo cuando la conectes. Si el proyecto ya
compartía su backlog, al conectarlo se lleva solo al repositorio nuevo.

Si alguien vuelve público ese repositorio, opensoma deja de subir ahí y lo avisa en Configuración; lo que hagas queda
en la PC y se sube solo cuando vuelve a ser privado.

### El mismo proyecto en varias PCs (Pisos)

Si clonaste **el mismo repositorio** en más de una PC, opensoma lo reconoce como un solo proyecto (por la dirección de
su repositorio remoto; la carpeta puede llamarse distinto en cada una). Abrí el proyecto y entrá a **Pisos**:

- Arriba, la suma de todas las PCs: cuántas tienen el proyecto, sesiones en curso, tareas y consumo.
- Un bloque por PC, con sus sesiones, lo que espera a una persona y lo que consumió. Tocá una sesión de otra PC para
  mirarla en la Oficina. Al pie de cada bloque, su versión de opensoma (en ámbar si no es la de esta PC) y sus
  herramientas listas.
- Abajo, las PCs de la cuenta que no tienen este proyecto.

Si el proyecto no tiene un repositorio remoto (por ejemplo, en GitHub) ni está conectado a un repositorio de opensoma,
solo aparece esta PC: opensoma no tiene cómo reconocerlo en otra. Y si una PC dice que tiene una versión anterior de opensoma, actualizala.

**El edificio.** Arriba de **Pisos** el proyecto se ve como un edificio: cada PC es un piso (esta es el 1). En cada
piso están los agentes de su equipo: los que trabajan flotan frente a su pantalla, los demás descansan. Si un piso late
en ámbar, está esperando a una persona; si está apagado, esa PC no está conectada. Al costado ves su sesión, cuánto
avanzó y qué tarea del proyecto tiene tomada. Tocá un piso para entrar a su sesión. La planta baja es el tablero del
proyecto.

**Repartir el trabajo entre las PCs.** En **Pisos**, la sección **El backlog del proyecto** es un tablero que ven todas
las PCs con este repositorio: tres columnas (Por hacer, En curso, Terminadas) con una tarjeta por tarea, que muestra
lo justo; **tocá una tarjeta para abrir la tarea entera** (el detalle, qué entrega, qué tiene que respetar), con las
mismas acciones. Creá ahí las tareas grandes (una por parte del proyecto). Antes de empezar una, apretá
**Tomar**: queda a nombre de esa PC y las demás la ven «en curso», así nadie hace lo mismo. Al terminar, **Terminar**.
Si dos PCs la toman al mismo tiempo, gana la primera y la otra recibe el aviso. Cuando una PC cambia algo, las otras
lo ven enseguida (les avisa por el puente); si no, a los 30 segundos.

**Sin conexión.** Se ve la última copia y **podés seguir**: lo que cambies queda guardado en esa PC, la tarea muestra
«Sin subir», y sube solo cuando vuelve la conexión. Si mientras tanto otra PC hizo lo contrario (tomó la misma
tarea), tu cambio no entra y el tablero te lo avisa. Lo único que pide conexión es **lanzar una sesión** desde una
tarea.

**El backlog y los sprints.** El tablero del proyecto es su **backlog**: todo lo que hay que hacer, en **ítems**. Al
crear un ítem (o con el lápiz, para editarlo) podés decir **de cuáles depende**, **a qué PC le toca** y **qué
entrega**. De las dependencias salen los **sprints**, solos: el **sprint en curso** es todo lo que hoy se puede hacer,
y lo toma cualquier oficina; lo que depende de otro ítem que no terminó es del sprint que sigue. Cada ítem muestra su
sprint. Uno que espera a otro muestra «Espera a P-1» y no se puede tomar; **apenas ese otro se entrega, ya se puede
tomar**, en el mismo sprint (muestra «Parte de lo que entregó P-1»). No hace falta cerrar el sprint para seguir. Uno
asignado a otra PC muestra «Le toca a …» y solo esa PC lo toma.

**Que un equipo te arme el backlog.** Para un pedido grande, lanzá una sesión con el equipo **scrum** y tu pedido.
El equipo scrum viene con opensoma: ya está en **Equipos** en cada proyecto, no hay que instalar nada, se pone al
día solo y lee las fuentes que tengas conectadas en Integraciones (Notion, Jira, Drive…). Se arregla solo: lo que
no cierra se lo devuelven entre ellos, y a vos te llega la propuesta cerrada (o una pregunta que solo vos podés
contestar). No hace el trabajo: el **Product Owner** entiende el proyecto y arma el backlog (los
ítems en orden de valor y el objetivo de cada sprint), el **analista** deja cada ítem listo para empezar y el **Scrum
Master** revisa que se pueda hacer. Cuando termina, en **Pisos → El backlog del proyecto** aparece «El equipo propone
N ítems», agrupados por sprint: miralos y apretá **Sumar al backlog** (entran todos juntos y los ven las otras PCs) o
**Descartar**. Después asignás cada uno a una PC si querés, y cada PC lanza su sesión desde el suyo.

**El pedido se planifica en una sola PC.** Si otra PC planifica lo mismo, deja su propia propuesta con las mismas
historias redactadas distinto, y sumarla duplica el backlog. Por eso, cuando el backlog ya tiene ítems sin terminar,
opensoma avisa antes de sumar, marca los propuestos que parecen repetidos (**ya está: P-1**) y ofrece primero
**Descartar**; si igual son trabajo nuevo, **Sumar igual**.

**Con qué equipo se hace cada ítem.** Cada ítem dice qué **oficio** pide («Oficio: interfaz web», «Oficio:
pruebas»): el tipo de trabajo. El equipo Scrum lo escribe solo; en un ítem que creás vos lo ponés en **Qué oficio
pide** (es opcional). Abrí el ítem y vas a ver **qué equipo lo puede hacer**: los de esta PC que son de ese oficio
y las otras PCs que tienen un equipo así. Al apretar **Lanzar sesión**, ese equipo ya viene elegido (lo podés
cambiar). Si ningún equipo parece de ese oficio, te lo dice y elegís vos, o sumás uno en **Equipos**. Los backlogs
armados antes de esta versión no traen el oficio: se lo ponés con el lápiz, o elegís el equipo a mano.

**Lanzar una sesión desde un ítem.** En el ítem, apretá **Lanzar sesión**: se abre Sesiones con el ítem ya elegido.
Si no escribís una orden, la orden es el ítem. La sesión arranca sola de lo que ya está hecho: de la rama del último
sprint si todavía no mergeaste su pull request (si ya lo mergeaste, de la rama principal), más lo que entregaron los
ítems de los que depende, aunque sean de otra PC. No hay que cambiar de rama ni traer nada antes. Al lanzar, la tarea
queda tomada por esta PC.

**Entregar el ítem.** Cuando la sesión termina, opensoma **entrega** el ítem solo: sube su rama al repositorio y lo da
por hecho. Las otras PCs lo ven en «Terminadas», y lo que dependía de él ya se puede tomar. **No abre un pull request
por ítem**: el pull request sale uno solo, con todo el sprint, al cerrarlo. Si en ese momento no hay conexión, en la
sesión aparece **Entregar P-N**: apretalo cuando vuelva. Esto se hace en la PC, no desde el celular.

**Cerrar el sprint.** En **Pisos** está la sección **Sprint N**, con su objetivo (lo cambiás con el lápiz) y qué
pasa con cada ítem si lo cerrás ahora. Lo cerrás **cuando quieras, desde cualquier PC**: apretá **Cerrar el
sprint**. opensoma:

1. **junta** en una rama nueva todo lo entregado, sin tocar la carpeta del proyecto, y la deja como una sesión
   terminada (si una PC no entregó su ítem, queda para el próximo cierre);
2. sube esa rama como `sprint/N` y abre **un solo pull request** con todo el sprint (te avisa cuál; queda en
   **Sprints cerrados**). Lo mergeás vos en GitHub, cuando quieras. Si no mergeaste el del sprint anterior, este ya lo
   incluye: alcanza con mergear el último. Para abrirlo usa la herramienta de GitHub (`gh`) con tu sesión; si no la
   tenés, la rama igual sube y lo abrís desde GitHub;
3. pasa al sprint que sigue lo que **no se terminó**;
4. arma la **retro**.

**¿De qué rama parte el sprint que sigue?** De la rama principal si ya mergeaste el pull request del sprint; si
todavía no, de la rama del sprint (`sprint/N`). Lo elige opensoma solo.

Si dos ítems chocan al juntarse, **el sprint no se cierra** y no queda nada a medias: en el backlog aparece un ítem
para la PC que hizo eso, con los archivos en conflicto; cuando lo resuelva (con una sesión lanzada desde ese ítem, que
parta de la suya), cerrá el sprint de nuevo. Las anotaciones de dónde salió cada especificación (`specs/fuentes/`) no
cuentan como choque: se juntan solas. Cerrar el sprint se hace en la PC, no desde el celular.

**La retro.** Cada sprint cerrado tiene la suya, y sale **sola**: abrilo en **Sprints cerrados**. Arriba, los hechos
(cuánto se trabajó, cuántas devoluciones hubo, cuánto se repitió, qué se quedó sin cupo, cuánto se esperó a una
persona). Abajo, **qué cambiar antes del sprint que sigue**: una acción por cada cosa que se pasó de la raya, por
ejemplo «el rol analista con Codex repitió 4 de 8 pasos: probá otra herramienta para ese rol, o sumale una skill».
Cada una tiene **Aceptar** y **Descartar**. Nada se aplica solo: aceptar una acción la deja anotada en la memoria del
proyecto (la ven los agentes de todas las oficinas); cambiar la herramienta de un rol o sumarle una skill lo hacés
vos, en **Equipo**.

Si querés que un equipo mire los números y te diga la causa: en el sprint cerrado, **Dejarle los hechos al equipo**,
y lanzá una sesión con el equipo **scrum** y el pedido «Retro del sprint N». Cuando termina, en **Pisos**
aparece «El equipo Scrum propone N cambios»: **Sumar a la retro** y decidí cada uno.

**Los acuerdos entre ítems.** Si en «qué entrega» nombrás un archivo del proyecto (por ejemplo
`specs/turnos/api.md`), ese archivo es el acuerdo del ítem con los que dependen de él. Esos muestran «Tiene que
respetar: …» y su sesión recibe la indicación de no cambiarlo. Al cerrar el sprint, opensoma avisa si un acuerdo
falta, está vacío, o si el ítem que lo usa trabajó sin tenerlo, lo cambió o tuvo otra versión.

**Cerrar sin perder lo verificado.** Si una sesión arregló algo al verificar lo integrado en el sprint anterior, en
**Partir de** elegí esa sesión (o la integración anterior) en vez de la rama principal: lo nuevo se suma encima.

**Dirigir la sesión de otra PC.** En **Pisos**, cada sesión de otra PC tiene sus botones: **Aprobar** y **Pedir
cambios** si espera una aprobación, **Detener** si está trabajando, **Retomar** si se frenó. En la sesión queda
quién lo hizo y desde qué PC. Nada más se puede hacer a distancia: ni chatear, ni cambiar el equipo, ni borrar.

**Trabajar con más personas (la organización).** Si cada persona tiene su cuenta de opensoma, en **Pisos →
Trabajar con más personas** creá la organización y sumá a las demás por su email, cada una con su permiso:

| Permiso | Qué puede hacer sobre las PCs de los demás |
|---|---|
| **Mirar** | Ver sus sesiones |
| **Lanzar y detener** | Además retomar, detener y destrabar sesiones, y lanzarles órdenes |
| **Aprobar** | Además aprobar, pedir cambios y responder consultas del equipo |
| **Administrar** | Además sumar y quitar personas, y cambiar permisos |

Cuando esa persona entra con su email en su PC, ve las PCs de la organización como pisos. Las PCs de tu propia
cuenta siempre pueden todo. Si quitás a alguien, deja de ver y de dirigir (tarda hasta un minuto).

**Si el proyecto llega y dónde está trabado.** En **Pisos → Marcha del proyecto** ves cuántos ítems van, a qué
ritmo se vienen terminando y, a ese ritmo, cuándo termina el último. Con el lápiz ponés la **fecha objetivo** del
proyecto: la ven todas las PCs y la sección dice si llega o cuántos días después termina. Al lado, **Para mirar**
junta los ítems que conviene revisar: sin cupo, esperando a una persona (una aprobación o una consulta en otra
PC), con el tope alcanzado, con más de un día en curso, o listos hace dos días sin que nadie los tome. Con **Ver**
se abre la salud de cada ítem (cuánto trabajó, cuánto estuvo frenado, cuántas vueltas le pidió el revisor) y la
**línea de tiempo** con lo que fue pasando en todas las PCs. Todo sale del tablero: se ve aunque las otras PCs
estén apagadas, y también en el celular (**Pisos**).

**Si dos oficinas se van a pisar.** En la misma sección aparecen los **choques entre ítems**: ítems que todavía
no se juntaron y cambiaron el mismo archivo, o donde uno cambió algo que el otro usa. Lo ves antes de cerrar el sprint, para
que esas oficinas se pongan de acuerdo. Cada sesión informa lo que tocó cuando termina, se detiene o queda
esperando; una sesión que está trabajando sin frenar todavía no aparece. Cuando los ítems se juntan sin chocar,
el aviso se va.

**Cuando una oficina necesita algo de otra.** En **Pisos → Pedidos entre oficinas** escribís qué necesitás (un
dato, un archivo, una decisión: lo que sea), a qué oficina y, si una sesión de esta PC está frenada por una consulta
de un agente, elegís esa consulta. La otra oficina lo ve en el mismo lugar y puede **responderlo** (con los archivos
del proyecto donde está, si corresponde) o tocar **Todavía no está** y elegir qué ítem lo va a entregar: el pedido
queda en espera y **se responde solo cuando ese ítem termina**. Cuando llega la respuesta, la consulta del agente
se contesta sola y la sesión sigue; queda anotado en la memoria del proyecto, en la tarea y en la línea de tiempo.
En la Oficina lo ves: Vos se lleva el pedido, el puesto dice a quién espera y de dónde llegó.

También se pide **desde el juego**: en la Oficina, el botón **Pedidos entre oficinas**; y si entraste a mirar la
oficina de otra PC, **Pedirle algo a esta oficina**.

**Videollamada con otra oficina.** En la Oficina, el botón **Videollamada** abre la pantallita de inicio: tu cámara y
la lista de las otras oficinas. Elegís a quién llamás y apretás **Llamar**; no hace falta escribir nada. Queda
«Llamando…» hasta que del otro lado atienden. En la otra PC aparece, arriba del juego, el aviso de **llamada
entrante** con la cámara y el nombre de quien llama, y dos botones:

- **Atender**: su Vos va a sentarse a la sala de reuniones y a los dos se les abre la ventanita de la charla (abajo a
  la izquierda): arriba la cámara del otro (con «EN VIVO» y la tuya chiquita en una esquina) y abajo lo que se
  escriben. Recién ahí se pueden escribir.
- **Cortar** (el rojo): no atiende. A quien llamó le avisa que no pudieron atender y que intente más tarde.

**Lo que escribís en la llamada lo contesta el Vos de la otra oficina**, aunque allá haya atendido una persona: el Vos
es un agente con lo que pasa en esa oficina (el tablero, sus sesiones, los archivos del proyecto), así que si pedís
cómo viene algo o dónde está un archivo, te responde él. La persona de allá puede escribirte igual: en la misma
charla contestan los dos. Si esa oficina tiene apagado **contesta sola** (en Pisos → Pedidos entre oficinas), contesta
solo la persona.

Si nadie atiende en un rato, la llamada se corta sola y avisa que no atendieron. Una vez atendida, la llamada **no
se corta sola**: dura hasta que alguno de los dos aprieta **Cortar** en la ventanita de la charla; mientras tanto, Vos
no deja la sala. La ventanita aparece **abajo a la izquierda**, al lado del menú (en la Oficina queda sobre la cocina,
así no tapa la sala de reuniones donde se ve la llamada). La acomodás como quieras: se **estira** arrastrando su
esquina de arriba a la derecha (el tamaño queda recordado), se **maximiza** a todo el lugar que hay al lado del menú
con el botón de las flechas (y con el mismo vuelve al tamaño de antes) y se **minimiza** con la rayita: queda una
pastilla en el mismo rincón. Cuando llega un mensaje, el
borde de la ventanita **se ilumina** en verde; si está minimizada, la pastilla late y cuenta los mensajes que no
viste. Los **mensajes de voz** se escuchan con su botón de reproducir (la barra muestra por dónde va y se toca para
saltar); al grabar uno, una barra verde muestra lo que capta el micrófono: si no se mueve, no te está escuchando, y
un mensaje mudo no se manda. Con el **clip** le mandás un **archivo** a la otra oficina (un contrato de una API, un
documento: md, txt, json, yaml, yml, xml, csv, pdf, png, jpg, jpeg, proto, graphql, sql, wsdl, xsd, docx, xlsx, log; hasta 4 MB). El que
te mandan aparece con su nombre y el botón **Guardar**: elegís dónde guardarlo (nunca se guarda solo). Los archivos
los manda siempre una persona: el Vos, cuando contesta solo, no manda archivos. En la charla, lo que escribís vos va a la derecha, en azul; lo de la otra oficina, a la izquierda, con su
inicial y su color. Cuando del otro lado **están escribiendo** aparece un globo con renglones que se van llenando, y
cuando **graban un mensaje de voz**, un micrófono con su onda (también lo dice arriba, bajo el nombre).

La llamada llega **en el momento** (va directo de una PC a la otra, cifrada, sin pasar por el repositorio) y suena
estés en la pantalla que estés, no solo en la Oficina. En la charla, además de escribir, podés mandar un **mensaje de
voz**: tocás el micrófono, hablás (hasta un minuto y medio) y tocás **Enviar**, o el tacho para descartarlo. Las dos PCs
tienen que tener el proyecto abierto en opensoma y la cuenta conectada.

Un pedido hecho desde **Pedidos entre oficinas** que espera la consulta de un agente sigue como siempre: quien lo
recibe escribe la respuesta, y eso lo cierra.

Con **Esta oficina contesta sola lo que ya
tiene** prendido (viene así), la IA por defecto de cada PC mira lo que su equipo ya hizo y responde o deja en espera
los pedidos que le llegan, sin esperar a una persona; si te preguntan **cómo vienen** o si llegan con el tiempo, lo
contesta con el tablero (tus ítems y la marcha del proyecto), aunque esa PC no tenga una IA configurada; lo que no
sabe queda para vos, y la respuesta avisa que no la
revisó nadie. Desde el **celular** hacés lo mismo sin volver a la PC: te llega el aviso cuando un agente pregunta, cuando otra
oficina te pide algo y cuando llega lo que pediste; en la consulta del agente tocás **Pedírselo a otra oficina**; y en
Pisos ves los pedidos y podés pedir, responder, dejar en espera, retirar y prender o apagar «contesta sola». Para que
los avisos lleguen, opensoma tiene que estar abierto con ese proyecto en la PC.

**Una oficina que terminó ayuda a las demás.** Si una PC terminó sus ítems y lo que sigue espera el cierre del
sprint, no se queda quieta: en **Pisos → Ayuda entre oficinas**, con **Esta PC ayuda y presta tareas** prendido (en
cada PC; viene apagado), las sesiones que trabajan un ítem le prestan tareas que todavía no empezaron y la PC libre las
hace sola con su equipo (te avisa en la PC y en el celular: «Esta oficina ayuda a …»). Cuando termina, la oficina dueña junta lo que hizo y su equipo lo revisa como cualquier
tarea; lo que gastó suma a ese ítem. Elegís **con qué equipo ayuda** esa PC: **Automático** (usa uno instalado que
tenga el rol que hace falta o, si no hay, instala el de la otra oficina desde su pack) o **Manual** (elegís vos el
equipo, y en **Equipos** le cambiás las herramientas si querés). Si le falta algo para ayudar (por ejemplo, el pack),
te lo dice ahí mismo. Abajo ves las **tareas prestadas**: de qué ítem, de qué oficina a cuál y en qué están. Prender
la ayuda es el permiso para que esa PC suba al repositorio las ramas de la ayuda (nunca la rama principal). Si nadie
toma una tarea prestada, la oficina dueña la hace igual: nunca espera a una ayuda que nadie tomó. Y si la PC que la
tomó deja de dar señales (por ejemplo, se cerró opensoma ahí) y la dueña ya no tiene otra cosa que hacer, a los 20
minutos la recupera y la hace ella; en la lista se ve «sin señales».

**El resumen de todo, en una hoja.** En **Pisos → Cierre del proyecto** (mientras el proyecto está a medias se
llama **Resumen del proyecto hasta ahora**) ves, sumando todas las sesiones de todas las PCs: cuánto duró, cuánto
tiempo se trabajó y cuánto estuvo frenado, cuántas sesiones corrieron, cuántos tokens se usaron y qué parte se fue
en repetir trabajo; y lo mismo por PC, por herramienta y por ítem. Con **Copiar resumen** te lo llevás como texto
para pegarlo en un informe. Cuenta las sesiones lanzadas desde un ítem: una sesión suelta queda en el consumo de
su PC. El tiempo de un ítem se le cuenta a la PC que lo tiene o lo terminó.

**Cuánto se usa.** En **Pisos → Consumo del proyecto** ves lo que usaron todas las sesiones del proyecto, sumando
todas las PCs: por PC, por ítem y por herramienta. Las que no salieron de un ítem (como la planificación que arma el
backlog) suman a su PC y al total, y van en la fila **Sin ítem**. Se mide **en tokens**, porque es lo que informan casi
todas las herramientas; el costo en dólares lo informan pocas, y aparece al lado, más chico, cuando alguna lo dio
(con planes pagos por mes es un equivalente, no lo que pagás). Una herramienta que no informa tokens (Kiro) figura
como «no informa tokens»: su trabajo no entra en la cuenta. Con el lápiz le ponés un **tope** a una PC; el tope de
un ítem se pone al editarlo. Los dos se escriben en millones de tokens. Con el tope alcanzado no se lanzan más
sesiones para ese ítem (o desde esa PC), y la que está corriendo se frena antes de su paso siguiente. Abajo,
**Eficiencia** dice cuántos tokens cuesta en promedio un ítem terminado, cuánto se fue en **repetir trabajo**
(pasos en los que un rol volvió sobre una tarea que ya había trabajado: la devolvió el revisor, fallaron los tests o
falló la herramienta) y, por rol, cuánto usa cada herramienta por paso y cuántos de sus pasos fueron repetir.

**Si una PC se queda sin cupo.** Cuando una sesión queda esperando que se renueve el cupo de sus herramientas, su
tarea lo dice en el tablero («sin cupo hasta las 18:00») y aparece **Pasar a otra PC…**: la tarea se suelta y queda
asignada a la PC que elijas. En esa PC lanzás una sesión nueva; si publicaste la anterior, puede partir de ella.
Para elegir bien, cada piso dice qué herramientas tiene **sin cupo** y hasta cuándo, y en **Para mirar** el ítem
frenado muestra **Con cupo ahora**: las PCs prendidas que tienen cupo de esa herramienta. En la lista de **Pasar a
otra PC…**, las que tampoco tienen figuran como «también sin cupo». De una PC apagada no se sabe su cupo.

**Lo que aprende cada PC.** En un proyecto que se trabaja entre varias PCs, la memoria del proyecto se comparte sola:
lo que anota el equipo de una PC (cómo se compila, una trampa del entorno) les llega a las otras al empezar su
próxima sesión. En **Memoria**, cada nota dice de qué PC salió. Si sacás una nota, se saca en todas.

**Quién hizo qué.** En **Pisos → Auditoría → Ver** está el listado: quién lanzó, aprobó, pidió cambios o detuvo cada
sesión de esta PC, quién cambió el tablero del proyecto (de todas las PCs) y quién integró. **Bajar como planilla**
lo guarda entero.

**Seguir en una PC lo que hizo otra.** En la sesión terminada, **Publicar para otras PCs**; en la otra PC, Sesiones →
**Sesiones de otras PCs** → **Traer y partir de esta**. El detalle está en
[Sesiones en cadena](../funcionalidades/sesiones-en-cadena.md#partir-de-una-sesión-de-otra-pc).

Además, la actividad de cada sesión dice **quién** hizo cada cosa (lanzarla, aprobar, pedir cambios, detenerla) y
desde dónde: la PC, el celular u otra PC.

### El edificio del proyecto (en la Oficina)

Cuando el proyecto está en dos o más PCs, la pantalla **Oficina** arranca mostrando un edificio: cada PC es una
oficina, con su equipo adentro. La tuya está iluminada; las demás, más oscuras. Las que esperan a una persona laten
en ámbar y las que no están conectadas quedan a oscuras.

- **Pasá el puntero por una oficina** para ver de quién es, cuántos trabajan y qué ítem tiene.
- **Tocá una oficina** para entrar: la tuya es tu Oficina de siempre; la de otra PC se puede mirar.
- **En la planta baja están los ítems del proyecto**, una carpeta por cada uno (si son muchos se apilan, con los que se pueden empezar arriba). Los encendidos se pueden empezar: tocá
  uno y apretá **Lanzar sesión** (si tenés más de un equipo, elegí con cuál). Vas a ver a la persona de tu PC bajar
  por el ascensor, levantar la carpeta y subirlo a su piso; cuando llega, entrás sola a tu oficina con la sesión ya
  trabajando. Los apagados esperan a otro ítem. Con **Con más detalle…** escribís la orden antes de lanzar.
- **Edificio** (arriba) vuelve al edificio desde cualquier oficina.

### En el celular

En la app, **Más → Pisos**: el proyecto como un edificio, con un piso por cada PC que tenés vinculada al celular y que
tiene el mismo proyecto. Cada piso muestra su equipo (encendido el que trabaja), su sesión y las tareas del proyecto
que tomó; el que late te está esperando. La planta baja es el tablero del proyecto: cuántas tareas hay, lo que está
en curso y lo que se puede empezar. Tocá un piso para pasar a esa PC. El tablero desde el celular se mira; las tareas
se toman y se lanzan desde la PC.

Si el proyecto está en dos o más PCs, el botón **Meet: hablar con las oficinas** abre **Meet**: ahí llamás al Vos de
cada una de tus PCs para preguntarle cómo viene y ves lo que te hayan pedido, sin estar frente a la PC (también se
abre desde el **Inicio** y desde **Más**). La llamada va por la misma línea directa que usan las PCs entre ellas: llega
en el momento. El edificio del juego está solo en la Oficina de la PC.

### El cifrado

Lo que el celular (u otra PC) le pide a una PC, y lo que ella contesta, va **cifrado de punta a punta**: el puente lo
transporta sin poder leerlo. No hay que hacer nada: se activa solo.

- Al vincular el celular **con el código QR**, el vínculo queda «cifrado · comprobado».
- Al vincularlo **por la cuenta** (o entre PCs), queda «cifrado · código 123 456». Ese código aparece en las dos
  puntas (en opensoma, en **Configuración → Mobile → Celulares y PCs vinculados**; en el celular, en la lista de
  PCs): si es el mismo, nadie cambió las claves en el camino.
- Un celular con la app anterior figura «sin cifrar» y sigue andando; se cifra solo cuando actualizás la app.
- Los avisos que llegan al celular (el título y un texto corto) no van cifrados.

> «Otros pisos» se refresca solo cada minuto (cada 20 segundos si alguna sesión trabaja). Si recién entraste en otra PC
> y no aparece, esperá un minuto o abrí de nuevo el Inicio.

---

## Guion para una demo

1. Antes: opensoma abierto y con la cuenta iniciada en todas las PCs (parte 2), y en cada una un proyecto.
2. En la **PC 2**: lanzá una sesión (Sesiones → Nueva sesión) con una orden corta.
3. En la **PC 1**: mostrá **Inicio → Otros pisos**: la PC 2 aparece con «1 trabajando» y el avance de la sesión.
4. Tocá la sesión: se abre la **Oficina** de la PC 2 con **Solo mirar**. Se ven los agentes trabajando, el pizarrón, las
   pantallas y, al terminar, el fin de nivel.
5. En la Oficina de otro piso se mira: no aparecen «Cómo seguir», la consola de acciones, el chat ni «Nueva sesión».
   Para aprobar la sesión de la PC 2 desde la PC 1: **Pisos → Aprobar** en esa sesión. También se aprueba en la PC 2
   o desde el celular.
6. Para mostrar el trabajo repartido: en **Pisos**, creá dos tareas, tomá una en cada PC y mirá cómo cambia el
   edificio y el tablero en la otra sin tocar nada.

> Para practicar la demo sin gastar en las herramientas de IA: en la Oficina, **Demo** muestra un equipo inventado
> (solo en la PC propia: la demo no se mira desde otro piso).

---

## Salir o desvincular

| Qué querés | Dónde |
|---|---|
| Que una PC deje de mirar a otra | En la PC mirada: **Configuración → Mobile → Celulares y PCs vinculados** → **Desvincular** en la fila de esa PC |
| Sacar a una persona de la organización | **Pisos → la organización** → el tacho en su fila (hace falta el permiso de administrar) |
| Salir de una organización | **Pisos → la organización** → el tacho en tu fila |
| Sacar una PC de tu cuenta | En esa PC: **Configuración → Mobile → Tu cuenta de opensoma → Cerrar sesión** (deja de ver y de ser vista) |

---

## Problemas frecuentes

| Qué pasa | Qué hacer |
|---|---|
| No aparece la sección **Tu cuenta de opensoma** en Mobile | Esa PC tiene una versión vieja de opensoma: instalá o abrí la versión nueva |
| La cuenta dice **Desconectado** o **Sin conexión** | ¿Hay internet? ¿Abriste opensoma con la variable `OPENSOMA_PUENTE` puesta? Cerralo y abrilo sin ella |
| **«El puente no tiene configurado el envío de emails (falta RESEND_API_KEY)»** | Falta la parte 1.3 |
| **«No se pudo mandar el email (403…)»** | El email que escribiste no es el de la cuenta de Resend (sin dominio propio, Resend solo manda a ese). Usá ese email |
| El email no llega | Mirá en spam. En resend.com → **Emails** ves si salió y por qué falló |
| **«Pediste muchos códigos»** | Límite de 5 por hora por email: esperá |
| **«El código venció»** / **«Código incorrecto»** | Pedí uno nuevo y usá el último |
| La cuenta entra pero **Otros pisos** dice «Ninguna vinculada» | La otra PC no entró con el **mismo** email, o tiene opensoma cerrado. Esperá un minuto (se refresca solo) |
| La otra PC aparece **Sin conexión** | opensoma está cerrado en esa PC, la PC se suspendió o no tiene internet |
| Al aprobar o detener una sesión de otra PC: **«hace falta el permiso «aprobar»»** (o «lanzar») | Tu permiso en la organización no alcanza: pedile a quien administra que te lo cambie en **Pisos → la organización** |
| **«Desde otra PC solo se puede mirar»** | Esa PC o el puente tienen una versión anterior: actualizá opensoma en las dos PCs y publicá el puente (parte 1.4). Desvinculá esa PC en la otra y volvé a entrar a Pisos |
| **«Este vínculo va cifrado: actualizá la app»** en el celular | La PC ya cifra y la app es anterior: actualizala. Si sigue, desvinculá el celular y vinculalo de nuevo |
| **«La clave de este dispositivo cambió»** | El puente informó otra clave para un dispositivo ya vinculado. No se le contesta: desvinculalo en opensoma y vinculalo de nuevo |
| Una tarea del tablero quedó **«Sin subir»** | Esa PC no llega al repositorio remoto. Sube sola cuando vuelva la conexión; si no vuelve, revisá que esa PC pueda hacer `git push` al repositorio |
| Al tomar o crear una tarea dice que **git no tiene guardada una cuenta con permiso para subir** («could not read Username») | Esa PC llega al repositorio pero no puede subir con tu cuenta. Pasa en Linux y macOS, que no traen el administrador de credenciales de Git para Windows: iniciá sesión en git en esa PC (en Ubuntu, con GitHub: [instalador de Linux](../escritorio/instalador-linux.md), sección 6) |
| No puedo lanzar una sesión: **«ya se gastó el tope de…»** | Subí o sacá el tope: el de un ítem, al editarlo; el de una PC, en **Consumo del proyecto** |
| En **Pisos** solo aparece **Esta PC** | La otra PC no tiene clonado el mismo repositorio (tiene que ser la misma dirección remota), no lo tiene entre sus proyectos recientes, o tiene un opensoma anterior |
| Al elegir otra PC en **Piso**: «… no tiene sesiones en ese proyecto» | Elegí el proyecto en el segundo selector (el que tiene sesiones) |
| opensoma dice **«Sin conexión · Se cortó la conexión con el puente»** en todas las PCs a la vez | El puente se quedó sin el cupo diario del plan gratis de Cloudflare (pasaba con versiones viejas del puente). Hacé la parte 1.4 para publicar la versión nueva; si ya estaba cortado, vuelve solo a las 21:00 (hora de Argentina) |

Cómo funciona por dentro (cuentas, visor, lista cerrada): [Puente de opensoma, 3.7 bis](../celular/puente-opensoma.md).
Puente propio en tu cuenta de Cloudflare: [documento 8](08-celular-puente.md).
