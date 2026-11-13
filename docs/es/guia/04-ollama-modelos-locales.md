# 4. Ollama y modelos locales (opcional)

> **Este documento es opcional.** El equipo por defecto (`backend-java`) no usa modelos locales. Seguilo solo
> si querés usar la variante `backend-java-local` o poner algún agente con un modelo de tu PC.

**Ollama** corre modelos de IA en tu placa de video: **gratis, sin límites de uso y sin que el código salga de
tu PC**. En opensoma, un modelo local no es un agente aparte: es el "cerebro" que le ponés a OpenCode
(recomendado), Codex o Claude Code. El agente sigue usando sus skills, rules y herramientas.

En la variante `backend-java-local` lo usan el **DevOps** (`qwen2.5-coder:7b`) y el **documentador** (`qwen3:8b`).

## 4.1 Instalar

```powershell
winget install --id Ollama.Ollama -e
```

Cerrá y abrí PowerShell, y verificá:

```powershell
ollama --version
```

Ollama queda corriendo en segundo plano (ícono de la llama junto al reloj).

## 4.2 Configurar para agentes

Los agentes mandan instrucciones largas (rol, skills, reglas, tarea y código). Por defecto Ollama lee solo
4.096 tokens, y con eso el agente "se olvida" de las instrucciones y no usa bien las herramientas. Estas
variables lo dejan listo para tu placa de 8 GB:

```powershell
setx OLLAMA_CONTEXT_LENGTH 16384
```

```powershell
setx OLLAMA_FLASH_ATTENTION 1
```

```powershell
setx OLLAMA_KV_CACHE_TYPE q8_0
```

```powershell
setx OLLAMA_KEEP_ALIVE 30m
```

```powershell
setx OLLAMA_NUM_PARALLEL 1
```

| Variable | Qué hace |
|---|---|
| `OLLAMA_CONTEXT_LENGTH=16384` | El modelo lee unas 12.000 palabras por pedido (lo que necesita un paso de OpenCode) |
| `OLLAMA_FLASH_ATTENTION=1` | Procesa el contexto más rápido y con menos memoria |
| `OLLAMA_KV_CACHE_TYPE=q8_0` | La memoria del contexto ocupa la mitad |
| `OLLAMA_KEEP_ALIVE=30m` | El modelo queda cargado 30 minutos: los pasos siguientes arrancan al instante |
| `OLLAMA_NUM_PARALLEL=1` | Un pedido por vez: si no, Ollama reserva memoria para varios y el modelo no entra en la placa |

**También en la app de Ollama:** abrila → **Settings** → **Context length** en **16k**. Si ahí hay un valor
más alto (32k, 128k), le gana a la variable y el modelo no entra en la placa.

**Importante:** las variables se aplican cuando Ollama arranca de nuevo. Clic derecho en la llama junto al
reloj → **Quit Ollama**, y abrilo otra vez desde el menú Inicio. Para confirmar que no quedó nada corriendo:

```powershell
Get-Process ollama*, llama-server -ErrorAction SilentlyContinue
```

(Si aparece algo después de Quit: `Get-Process ollama*, llama-server -ErrorAction SilentlyContinue | Stop-Process -Force`.)

**Cerrá LM Studio** (y otros programas que carguen modelos) mientras trabajan los agentes locales: en una placa
de 8 GB entra un solo modelo a la vez. LM Studio queda junto al reloj aunque cierres la ventana: clic derecho → Quit.

## 4.3 Bajar los modelos del equipo

En opensoma: **Equipos → Armar equipo → Calidad y límites → Modelos de Ollama**. Ves los modelos, si cargan enteros en
la placa y si sirven para agentes (si usan herramientas), y bajás o borrás con un clic. Bajá **qwen3:8b** y
**qwen2.5-coder:7b** (unos 10 GB en total).

También se puede con el propio Ollama, en una terminal:

```powershell
ollama pull qwen3:8b
```

```powershell
ollama pull qwen2.5-coder:7b
```

## 4.4 Verificar que use la placa de video

```powershell
ollama run qwen3:8b "Respondé solo: hola"
```

En otra ventana:

```powershell
ollama ps
```

Tiene que verse así:

```
NAME        SIZE      PROCESSOR    CONTEXT    UNTIL
qwen3:8b    6.6 GB    100% GPU     16384      29 minutes from now
```

- **PROCESSOR** `100% GPU`: entra entero en la placa (rápido).
- **CONTEXT** `16384`: tomó la configuración. Si dice `40960` u otro valor, Ollama no leyó las variables o la
  app tiene otro **Context length**: revisá el paso 4.2.
- **UNTIL** cerca de `30 minutes`: tomó `OLLAMA_KEEP_ALIVE`.

Si dice algo como `48%/52% CPU/GPU`, el modelo o el contexto no entran enteros en la placa
(ver [Problemas](07-problemas.md#ollama)).

Y que opensoma los vea: en **Modelos de Ollama** (4.3) tienen que aparecer los dos.

---

## 4.5 Qué modelos podés usar en esta PC

La regla: **un modelo que entra entero en los 8 GB de la placa responde rápido**. Si no entra, Ollama usa
también la RAM (tenés 32 GB): funciona, pero más lento. Los modelos "MoE" (mezcla de expertos) son la
excepción: aunque son grandes, en cada paso usan solo una parte, así que repartidos en placa y RAM andan
bastante mejor que uno común del mismo tamaño.

**Solo sirven los que usan herramientas** (tools): un agente necesita leer y escribir archivos.

### Entran enteros en la placa (rápidos) — los recomendados

| Modelo | Bajada | Para qué | En el equipo |
|---|---|---|---|
| **`qwen3:8b`** | 5,2 GB | Documentar, analizar, escribir archivos. Buen español | ★ **documentador** |
| **`qwen2.5-coder:7b`** | 4,7 GB | Código simple: Dockerfile, compose, scripts, CI | ★ **devops** |
| `llama3.1:8b` | 4,9 GB | Uso general; mejor en inglés que en español | alternativa |
| `granite3.3:8b` | 4,9 GB | Sigue instrucciones al pie de la letra | alternativa |
| `qwen3:4b` | 2,5 GB | Liviano: pruebas rápidas | pruebas |
| `deepseek-r1:8b` | 5,2 GB | Razona mucho antes de responder: lento para agentes | no recomendado |

### Repartidos entre placa y RAM (más lentos, más capaces)

| Modelo | Bajada | Tipo | Para qué |
|---|---|---|---|
| `qwen3:14b` | 9,3 GB | Común | Más capaz que el de 8b; buena opción si el documentador queda corto |
| `mistral-nemo:12b` | 7,1 GB | Común | General, buen contexto largo |
| `gpt-oss:20b` | 14 GB | MoE | Muy capaz (de OpenAI); anda aceptable repartido |
| `qwen3-coder:30b` | 19 GB | MoE | **El mejor para código** que corre en esta PC; prueba para devops o tester |
| `qwen3:30b` | 19 GB | MoE | General muy capaz; prueba para tech lead o analista local |
| `devstral:24b` | 14 GB | Común | Bueno para código, pero muy lento en esta placa |

### No sirven para agentes (no usan herramientas en Ollama)

`gemma3`, `gemma3n`, `phi4`. Si bajás uno, opensoma avisa que no puede leer ni escribir archivos.

> **Velocidad esperable** (aproximada): los que entran en la placa escriben de 40 a 80 palabras por segundo;
> los MoE repartidos, de 10 a 25; los comunes repartidos, de 3 a 10. Un paso de agente local tarda de 1 a
> 10 minutos según el modelo y la tarea.

### Cómo los cuida opensoma (modo liviano)

Un modelo local trabaja con poco contexto (16k). Si las instrucciones no entran, Ollama recorta el principio
**sin avisar**: el modelo pierde sus instrucciones y "termina" sin hacer nada (escribe las llamadas a
herramientas como texto, o pisa archivos que no debía). Por eso, a los agentes con modelo local opensoma:

- les arma **instrucciones livianas**: las reglas van por su archivo (las leen si las necesitan), no enteras
  (de unos 20 KB a unos 2,5 KB);
- les **adjunta la tarea** en vez de pedirles que lean un archivo;
- les deja ver **solo las skills de su rol**;
- **no da por buena** una respuesta sin la línea `RESULTADO`: si el modelo no termina su parte, el paso pasa a
  su respaldo (en el equipo backend, **Codex**) y queda registrado en la actividad en vivo.

Para ver si Ollama recortó algo:

```powershell
Select-String -Path "$env:LOCALAPPDATA\Ollama\server.log" -Pattern "truncat" | Select-Object -Last 5
```

### Qué agente usar con un modelo local

| Agente | Con modelo local | Por qué |
|---|---|---|
| **OpenCode** | **Recomendado** | El más liviano: anda bien con 16k de contexto |
| Codex | Funciona | Manda instrucciones más largas: subí `OLLAMA_CONTEXT_LENGTH` a 32768 (más memoria, más lento) |
| Claude Code | Experimental | Anthropic no lo soporta oficialmente; pide mucho contexto |
| Cursor y Kiro | No se puede | Siempre usan sus servidores |

### Cómo elegir un modelo local para un agente

En el panel: **Equipo → Armar equipo** → tarjeta del agente → **Corre en: OpenCode** → **Modelo:** uno del
grupo **"Locales · Ollama"**. O en `team.yaml`:

```yaml
documentador:
  tool: opencode
  model: ollama/qwen3:8b
```

---

## 4.6 (Opcional) Esta PC como servidor de Ollama para otras PCs

Si querés que la notebook (u otras PCs del equipo) usen la placa de esta PC:

1. En esta PC, que Ollama escuche en la red:

```powershell
setx OLLAMA_HOST 0.0.0.0:11434
```

   Reiniciá Ollama (Quit Ollama y abrir).

2. Confirmá que tu red está como **Privada** (Configuración → Red e Internet → tu red → Red privada).

3. Abrí el puerto **solo para redes privadas** (PowerShell **como administrador**):

```powershell
New-NetFirewallRule -DisplayName "Ollama (opensoma)" -Direction Inbound -Protocol TCP -LocalPort 11434 -Action Allow -Profile Private
```

4. Averiguá la IP de esta PC con `ipconfig` (Dirección IPv4, por ejemplo `192.168.1.50`).

5. En la otra PC, en el equipo: **Calidad y límites → Ollama → Dirección**: `http://192.168.1.50:11434`
   (o en `team.yaml`: `ollama: { url: http://192.168.1.50:11434 }`). Comprobá con:

```powershell
curl.exe http://192.168.1.50:11434/api/tags
```

> **Seguridad:** Ollama no tiene usuario ni contraseña. Por eso la regla es solo para redes privadas.
> **Nunca** abras el puerto 11434 en el router ni lo publiques en internet.

---

## ✔ Verificación del paso 4

- `ollama ps` muestra `100% GPU` con `qwen3:8b`.
- **Modelos de Ollama** (en opensoma) muestra `qwen3:8b` y `qwen2.5-coder:7b`, sin avisos.

Seguí con [5. El equipo backend](05-equipo-backend.md).
