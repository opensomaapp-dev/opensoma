# 7. Problemas frecuentes

## General

| Qué pasa | Qué hacer |
|---|---|
| "no se reconoce como comando" justo después de instalar algo | Cerrá PowerShell y abrilo de nuevo. Si sigue, la carpeta del programa no está en el PATH (ver documento 1, paso 1.6). |
| Un script de instalación no corre ("la ejecución de scripts está deshabilitada") | `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` |
| No podés borrar ni mover la carpeta de un proyecto («está en uso») después de cerrar opensoma | Quedó una sesión trabajando en segundo plano, o esperando una respuesta tuya: siguen aunque cierres la app. Abrí opensoma, entrá al proyecto y detené la sesión en **Sesiones**; o, al cerrar opensoma, elegí **Detenerlas y salir** en el aviso. Una sesión detenida se puede retomar. |
| opensoma abre pero el proyecto no carga | Mirá el registro: **Proyecto → Registro del panel**. Si dice que falta algo, reinstalá opensoma con el instalador. |
| El rol que publica (pr-publisher) no puede abrir el pull request | Revisá que el repo tenga remoto (`git remote -v`), que puedas hacer `git push` con tu usuario y que `gh auth login` esté hecho (`winget install --id GitHub.cli -e` si no tenés la CLI de GitHub). Después **Retomar**. |
| "el proyecto tiene cambios sin commitear" al arrancar una corrida | El equipo necesita partir de un estado limpio: commiteá o descartá tus cambios (`git status` te dice cuáles). |

## Antes de arrancar (opensoma lo revisa solo)

| Mensaje | Qué hacer |
|---|---|
| "Estos roles no tienen ninguna herramienta disponible" | Instalá la que dice (documento 3) o cambiá la herramienta de ese rol en **Equipos → Armar equipo**. |
| "<herramienta> no está disponible en esta PC → trabaja con <otra>" | Es un aviso: ese rol usa su respaldo. Si querés la original, instalala o iniciá su sesión. |
| "usan modelos de Ollama, pero Ollama no responde" | Abrí Ollama (menú Inicio). Si es otra PC, mirá la sección Ollama más abajo. |
| "Ollama no tiene el modelo X" | Bajalo en **Armar equipo → Calidad y límites → Modelos de Ollama** (o con `ollama pull X`). |
| "X no usa herramientas en Ollama" | Ese modelo no puede leer ni escribir archivos: elegí otro (`qwen3:8b`, `qwen2.5-coder:7b`). |
| Falta `NOTION_TOKEN` o "conectá Notion" | **Configuración → Integraciones → Notion → Conectar** (o cargá la clave en **Configuración → Claves**). |

## Durante la corrida

| Qué pasa | Qué hacer |
|---|---|
| "<herramienta> sin uso hasta las HH:MM → sigue <otra>" | Normal: se agotó un plan y el paso siguió con el respaldo. No se pierde nada. |
| "<rol>: … → sigue con <herramienta> (el mismo modelo), que viene andando bien en esta sesión" | **Rescate**: ninguna herramienta del rol podía (falló, sin uso, sin sesión, colgada) y opensoma siguió con una que ya anduvo bien en la sesión. La sesión no se frena. Si preferís otra para ese rol, usá **Cambiar**. |
| "<herramienta> no pudo con este paso" con "Model not found" o "modelo no existe" | El modelo elegido para ese rol ya no existe (pasa con los modelos gratis de OpenRouter, que se retiran). El paso siguió con otra herramienta; para las próximas sesiones, **Cambiar** → elegí otro modelo. |
| "<herramienta> se colgó: N min sin ninguna actividad, se cortó" | La herramienta no daba señales: opensoma la cortó y el paso siguió con el respaldo (o se reintenta). El tiempo se cambia en **Equipos → Editar equipo → Calidad y límites** (Minutos sin actividad). |
| "<herramienta> tardó más de N min sin terminar: se cortó" | Pasó el tope por paso. En el resto de la sesión ese rol prueba primero otra herramienta. El tope está en **Equipos → Editar equipo → Calidad y límites** (Minutos máximos por paso). |
| "<herramienta> empezó a abrir ventanas de consola … se cortó" | Abría ventanas sin parar (suele ser un comando que la herramienta no sabe correr en Windows). Se cortó para que no se trabe la PC y el paso siguió con otra. Si se repite con el mismo rol, cambiale la herramienta. |
| "Salida gigante" en la actividad | Un comando le devolvió más de 100 KB al agente (por ejemplo, una verificación con todos sus logs). Todo eso se paga en cada vuelta. Pedile al rol (o poné en su skill) que el comando muestre solo el resumen y los errores. Avisa una vez por comando en cada sesión |
| "<tarea>: consumo muy por encima de lo normal" o "Sesión con consumo muy alto" | Ya consumió 3 veces lo que suele gastar una tarea (o una sesión) de ese equipo. No frena nada. Casi siempre es una corrección o una verificación que se repite: mirá **Observabilidad → Rendimiento → Tareas más caras** y la actividad de la tarea |
| "<rol> siguió pidiendo cambios N veces: sigue con <herramienta> (más capaz)" | Una tarea iba y volvía entre el dev y el revisor: opensoma la pasó a una herramienta más capaz para cortar el ida y vuelta. |
| "<herramienta> perdió la sesión → sigue en <otra>" | Se venció el inicio de sesión de esa herramienta. Iniciá sesión de nuevo (sección siguiente) y **Retomar**: desde ahí la vuelve a usar. |
| "revisión a resolver: N punto(s) pendiente(s) en PR #…" | La sesión parte de un PR con comentarios de revisión: el equipo los atiende y, al entregar, se cierran los hilos resueltos. |
| El tech lead termina con "nada pendiente" y la sesión se cierra sin tareas | Todo lo que pide la especificación ya estaba hecho. Solo vale si lo hecho es de una sesión anterior (no de la misma) y, con Notion, si la leyó de verdad. Si falta algo, decilo en la orden o en la especificación. |
| Un rol de Codex dice que no pudo usar Docker ("permiso denegado" al daemon o `dockerDesktopLinuxEngine`) | El sandbox de Codex no deja llegar a Docker. opensoma repite ese paso sin sandbox, solo; no hace falta tocar nada. Los equipos cuya verificación usa Docker ya corren así desde el principio. |
| "Unexpected server error … ref" de OpenCode o Kilo | Es un error interno de esa herramienta; opensoma busca la causa real en su registro y la muestra en su lugar. Si aparece igual, actualizá OpenCode/Kilo. |
| Se agotó el plan de una herramienta y tenés otra cuenta con cupo | Entrá con esa cuenta y tocá **Ya tengo uso**: ver [Cambiar de cuenta](10-cambiar-de-cuenta.md). |
| "esperando a que se renueve" | Se agotaron todas las herramientas de ese rol: la corrida sigue sola a la hora indicada. Podés detenerla y retomarla después. |
| Un agente no puede seguir (falta instalar algo, un permiso, iniciar sesión en una herramienta, un dato) | La sesión **no se frena**: te llega una **consulta** (en la sesión → Consultas, en la Oficina y en el celular) con lo que hace falta. Hacelo y respondé qué hiciste («listo, ya lo instalé»): el agente sigue con tu respuesta. |
| La corrida quedó **bloqueada** | Solo pasa si la detuviste, si se llegó al tope de gasto o si el equipo está armado para correr sin nadie. Mirá el motivo en la sesión (**Cómo seguir**). Corregí lo que diga (o cambiá el agente/modelo) y **Retomar**. |
| Parece colgada (nada cambia por mucho tiempo) | Un paso local grande puede tardar 10 minutos. Si pasa de 20, **Detener** y **Retomar**. La sesión avisa si el orquestador se cortó. |
| Importaste un equipo pero no lo ves abajo | Queda en **Equipos → Equipos instalados**, pero abajo se muestra el que está por defecto: tocá **Usar por defecto** en su tarjeta. Si aparece en **Equipos para sumar** (lo importaste con una versión anterior, o lo habías eliminado), tocá **Sumar**. |
| "La sesión no llegó a arrancar" con "team build tiene conflictos" | Ya no pasa: si un archivo de agente no coincide con lo que genera opensoma (por ejemplo, lo dejó una versión anterior mientras se actualizaba la app), se guarda una copia en `.opensoma/respaldo/<fecha>/` y se vuelve a generar. Tocá **Reintentar**. Si lo habías editado a mano, tu versión está en esa carpeta. |
| Una tarea quedó bloqueada con "conflictos al integrar" y los archivos son `openapi.json` u otros que genera la compilación | Pasaba porque la verificación (`mvnw verify`) regeneraba archivos del repositorio y quedaban sin guardar. Ahora opensoma los guarda solo y, si algo sin guardar frena la integración, lo resuelve sin devolverle la tarea al dev. Si aun así se bloquea, el motivo dice qué archivos son: guardalos o descartalos (`git commit` / `git restore`) y **Retomar**. |
| Las tareas están "en curso" pero los roles dicen "listo" | opensoma está haciendo algo sin un agente (preparando la copia de la tarea, integrando, verificando o decidiendo a quién le toca un pedido). Se ve en la franja **Ahora** del equipo, con el tiempo que lleva. |
| Un pedido tuyo (comentario en Código o el Revisor) fue a un rol que no esperabas | Lo decide la IA por defecto según la **descripción** de cada rol. Mejorá la descripción en el equipo (ver [Despachador](../funcionalidades/despachador.md)) o, en Código, cambiá la ruta antes de enviar. |
| Gasta más de lo esperado o entra en un loop | **Detener** (corta todos los agentes al instante). Hay topes: 3 intentos por tarea, 150 pasos y, si lo ponés, un máximo de tokens por sesión (**Equipos → Editar equipo → Límites**): al llegar, la sesión se detiene y la retomás subiéndolo. |
| Los agentes se devuelven mucho el trabajo | En **Equipos → Editar equipo → Límites**, marcá **Quien revisa usa otra herramienta que quien lo hizo**: el que prueba o revisa trabaja con una herramienta distinta a la del agente que hizo la tarea (si hay otra instalada y con uso), y ve lo que la primera no vio. Sirve sobre todo cuando una herramienta no puede correr las pruebas o abrir el navegador en esa PC. |
| Una tarea queda en pausa esperando a otra, o la devuelven por algo que hace una tarea posterior | opensoma no deja que una tarea espere a otra que depende de ella, y le avisa a quien prueba o revisa que lo de las tareas que van después no es motivo para devolverla. Si igual pasa seguido, las tareas están mal cortadas: en **Equipos**, en las instrucciones de quien planifica, pedí que cada tarea se pueda terminar sola. |
| Una sesión gasta mucho en revisiones | Si el equipo tiene una verificación del proyecto, opensoma la corre apenas un agente entrega su tarea: si falla, vuelve a él sin pasar por quien prueba o revisa. Después de una devolución, quien ya había aprobado la tarea no la revisa de nuevo si el arreglo es chico: la mira quien la devolvió. Además, en **Equipos**, abrí un agente que revisa (por ejemplo, seguridad) y marcá **Revisa solo las tareas que lo necesitan**: quien planifica decide en cada tarea si ese agente la tiene que ver, en vez de pasar por todas. |

## Por herramienta

| Herramienta | Qué pasa | Qué hacer |
|---|---|---|
| Claude Code | Pide iniciar sesión o "OAuth session expired" | `claude`, adentro `/login`, elegí la cuenta con suscripción y `/exit`. Después retomá la corrida: ese paso había seguido en el respaldo. |
| Codex | "Not logged in" | `codex login` → Sign in with ChatGPT. |
| Codex | El rol que abre el PR (pr-publisher) queda bloqueado: "Permission denied" en `.git/FETCH_HEAD` o "Win32 error 5" | El sandbox de Codex no dejaba a git escribir ni usar la red. Corregido: los roles de entrega corren sin sandbox. **Retomar** la sesión. |
| Codex | "hit your usage limit" | Se agotó el plan: el paso sigue en el respaldo. Se renueva solo. |
| Cursor | "not logged in" o no encuentra `agent` | `agent login`. Si no existe `agent`, reinstalá la CLI (documento 3.3). |
| Cursor | Una integración (Notion…) "requiere autenticación" | Ver [Integraciones → Problemas comunes](../integraciones/README.md#problemas-comunes-a-todas): ya no debería pasar; lanzá la sesión de nuevo. |
| Cursor | Al probarlo desde **Git Bash**, sus herramientas quedan "bloqueadas por un hook" | Hooks globales de Cursor que instalan otras aplicaciones (por ejemplo Orca) fallan si Cursor los corre con bash. Desde opensoma o PowerShell no pasa. |
| Kiro | `kiro-cli` no hace nada al ejecutarlo | Falta el Visual C++ Redistributable: `winget install --id Microsoft.VCRedist.2015+.x64 -e`. |
| Kiro | Sin créditos | El plan gratis trae 50 por mes: analista y arquitecto pasan a Claude Code solos. |
| Kiro (u otra) | Entraste con una cuenta nueva pero sigue "sin sesión" o sin créditos | Abrí **Configuración → Herramientas de IA** (o el inicio de opensoma): al ver la cuenta nueva, opensoma borra lo de la anterior. Ver [Cambiar de cuenta](10-cambiar-de-cuenta.md#después-de-cambiar). |
| Kilo Code | El analista no encuentra la especificación de Notion y busca archivos por el disco | Pasaba porque Kilo no recibía el acceso a Notion. Corregido: actualizá opensoma y retomá. |
| OpenCode | "This API key has expired" | Venció la clave de OpenCode (sus modelos propios). Renovala en OpenCode Console, o elegí para ese rol un modelo de otro proveedor (por ejemplo de OpenRouter, con su clave en **Claves**). |
| OpenCode | No encuentra el modelo `ollama/...` | **Equipos → Armar equipo → Guardar y generar agentes** (regenera `opencode.json` con los modelos locales). |

## Ollama

| Qué pasa | Qué hacer |
|---|---|
| Un agente local "terminó" pero no hizo nada (escribió `{"name": "read"...}` como texto o pisó su archivo de tarea) | No le entraron las instrucciones (contexto chico). Con esta versión opensoma le arma instrucciones livianas y, si igual no termina, pasa el paso a su respaldo. Revisá además que **CONTEXT** en `ollama ps` sea 16384. |
| `ollama ps` dice CONTEXT `40960` (u otro valor que no es 16384) | Ollama no tomó la configuración: revisá **Settings → Context length** en la app, guardá las variables (documento 4.2) y cerrá Ollama del todo antes de abrirlo. |
| `ollama ps` con SIZE de 11 GB para `qwen3:8b` | Es el contexto de 40960: con 16384 ocupa unos 6,6 GB. |
| Repartido en CPU/GPU con `qwen3:8b` y CONTEXT 16384 | Algo más usa la placa: cerrá LM Studio (y otros que carguen modelos), OBS, Orca Slicer, Steam. Verificá `setx OLLAMA_NUM_PARALLEL 1`. Lo que más libera: conectar el monitor a la placa madre (el Ryzen 5700G tiene video integrado). |
| Aparece una carpeta `.opencode/` con agentes que no son del equipo (functional-analyst, planner…) | Es la biblioteca de una versión anterior. Al abrir el proyecto en opensoma (o con **Equipos → Armar equipo → Guardar y generar agentes**) se mueve a `.opensoma/library/` y en `.opencode/` deja solo lo que use el equipo. Ver documento 5.6. |
| Sigue apareciendo una carpeta `packs/` en la raíz del proyecto | Son copias de packs de una versión anterior. Se mudan solas a `.opensoma/packs/` al abrir **Equipos** en opensoma o con **Equipos → Armar equipo → Guardar y generar agentes**. Si queda alguna, es porque ya había una copia nueva de ese pack (no se pisa): revisala y borrá la de `packs/`. Lo que no es un pack de opensoma no se toca. |
| En la actividad, un paso local queda en "Reintentando" cada 5 minutos | OpenCode cortaba si el modelo no empezaba a responder en 5 minutos. Esta versión le da 30: **Equipos → Armar equipo → Guardar y generar agentes** actualiza `opencode.json`. |
| `ollama ps` dice CPU en vez de GPU | Driver de NVIDIA viejo o mal instalado: actualizalo, reiniciá y verificá con `nvidia-smi`. |
| Dice `CPU/GPU` repartido con `qwen3:8b` | El contexto no entra: bajá a `setx OLLAMA_CONTEXT_LENGTH 12288` y reiniciá Ollama. |
| El agente local no usa herramientas o responde cosas sin sentido | Contexto chico: revisá que `OLLAMA_CONTEXT_LENGTH` sea 16384 y que **reiniciaste Ollama** después del `setx`. |
| El primer paso local tarda | Normal: carga el modelo en la placa (10 a 30 segundos). Con `OLLAMA_KEEP_ALIVE=30m` los siguientes arrancan al instante. |
| Archivos de Windows con caracteres raros al inicio (BOM) que rompen la compilación | opensoma ya le indica a Codex que no use `Set-Content`. Si aparece, avisame con el archivo. |
| Desde otra PC no responde | 1) ¿`setx OLLAMA_HOST 0.0.0.0:11434` y reiniciaste Ollama? 2) ¿La red es Privada? 3) ¿Creaste la regla del firewall? 4) ¿La IP sigue siendo la misma? |

## Dónde mirar más detalle

- Panel → la corrida → cada paso (qué hizo, qué respondió, cuánto tardó).
- `.opensoma\runs\<id>\steps\<paso>\output.log` — la salida completa de la herramienta en ese paso.
- `.opensoma\runs\<id>\events.jsonl` — todo lo que pasó, en orden.
