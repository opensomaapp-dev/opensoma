# 4. Ollama and local models (optional)

> **This document is optional.** The default team (`backend-java`) does not use local models. Follow it only if you
> want to use the `backend-java-local` variant or give some agent a model from your PC.

**Ollama** runs AI models on your graphics card: **free, with no usage limits and without your code leaving your
PC**. In opensoma, a local model is not a separate agent: it is the "brain" you give OpenCode (recommended), Codex or
Claude Code. The agent keeps using its skills, rules and tools.

In the `backend-java-local` variant it is used by **DevOps** (`qwen2.5-coder:7b`) and the **documenter** (`qwen3:8b`).

## 4.1 Install

```powershell
winget install --id Ollama.Ollama -e
```

Close and reopen PowerShell, and check:

```powershell
ollama --version
```

Ollama keeps running in the background (llama icon next to the clock).

## 4.2 Configure it for agents

Agents send long instructions (role, skills, rules, task and code). By default Ollama only reads 4,096 tokens, and with
that the agent "forgets" the instructions and does not use the tools well. These variables get it ready for your 8 GB
card:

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

| Variable | What it does |
|---|---|
| `OLLAMA_CONTEXT_LENGTH=16384` | The model reads about 12,000 words per request (what an OpenCode step needs) |
| `OLLAMA_FLASH_ATTENTION=1` | Processes the context faster and with less memory |
| `OLLAMA_KV_CACHE_TYPE=q8_0` | The context memory takes half the space |
| `OLLAMA_KEEP_ALIVE=30m` | The model stays loaded for 30 minutes: the next steps start instantly |
| `OLLAMA_NUM_PARALLEL=1` | One request at a time: otherwise Ollama reserves memory for several and the model does not fit on the card |

**Also in the Ollama app:** open it → **Settings** → **Context length** at **16k**. If there is a higher value there
(32k, 128k), it wins over the variable and the model does not fit on the card.

**Important:** the variables apply when Ollama starts again. Right click on the llama next to the clock → **Quit
Ollama**, and open it again from the Start menu. To confirm nothing was left running:

```powershell
Get-Process ollama*, llama-server -ErrorAction SilentlyContinue
```

(If something shows up after Quit: `Get-Process ollama*, llama-server -ErrorAction SilentlyContinue | Stop-Process -Force`.)

**Close LM Studio** (and other programs that load models) while the local agents work: only one model at a time fits
on an 8 GB card. LM Studio stays next to the clock even if you close the window: right click → Quit.

## 4.3 Download the team's models

In opensoma: **Equipos → Armar equipo → Calidad y límites → Modelos de Ollama** (Teams → Build team → Quality and
limits → Ollama models). You see the models, whether they load entirely on the card and whether they work for agents
(whether they use tools), and you download or delete them with one click. Download **qwen3:8b** and
**qwen2.5-coder:7b** (about 10 GB in total).

You can also do it with Ollama itself, in a terminal:

```powershell
ollama pull qwen3:8b
```

```powershell
ollama pull qwen2.5-coder:7b
```

## 4.4 Check that it uses the graphics card

```powershell
ollama run qwen3:8b "Answer only: hello"
```

In another window:

```powershell
ollama ps
```

It has to look like this:

```
NAME        SIZE      PROCESSOR    CONTEXT    UNTIL
qwen3:8b    6.6 GB    100% GPU     16384      29 minutes from now
```

- **PROCESSOR** `100% GPU`: it fits entirely on the card (fast).
- **CONTEXT** `16384`: it took the settings. If it says `40960` or another value, Ollama did not read the variables or
  the app has another **Context length**: check step 4.2.
- **UNTIL** close to `30 minutes`: it took `OLLAMA_KEEP_ALIVE`.

If it says something like `48%/52% CPU/GPU`, the model or the context does not fit entirely on the card
(see [Troubleshooting](07-troubleshooting.md#ollama)).

And that opensoma sees them: both have to appear in **Modelos de Ollama** (4.3).

---

## 4.5 Which models you can use on this PC

The rule: **a model that fits entirely in the card's 8 GB answers fast**. If it does not fit, Ollama also uses the RAM
(you have 32 GB): it works, but slower. "MoE" models (mixture of experts) are the exception: even though they are big,
each step uses only a part, so split between card and RAM they run quite a bit better than a regular one of the same
size.

**Only those that use tools work**: an agent needs to read and write files.

### They fit entirely on the card (fast) — the recommended ones

| Model | Download | For what | In the team |
|---|---|---|---|
| **`qwen3:8b`** | 5.2 GB | Documenting, analyzing, writing files. Good Spanish | ★ **documenter** |
| **`qwen2.5-coder:7b`** | 4.7 GB | Simple code: Dockerfile, compose, scripts, CI | ★ **devops** |
| `llama3.1:8b` | 4.9 GB | General use; better in English than in Spanish | alternative |
| `granite3.3:8b` | 4.9 GB | Follows instructions to the letter | alternative |
| `qwen3:4b` | 2.5 GB | Light: quick tests | tests |
| `deepseek-r1:8b` | 5.2 GB | Reasons a lot before answering: slow for agents | not recommended |

### Split between card and RAM (slower, more capable)

| Model | Download | Type | For what |
|---|---|---|---|
| `qwen3:14b` | 9.3 GB | Regular | More capable than the 8b; a good option if the documenter falls short |
| `mistral-nemo:12b` | 7.1 GB | Regular | General, good long context |
| `gpt-oss:20b` | 14 GB | MoE | Very capable (from OpenAI); acceptable when split |
| `qwen3-coder:30b` | 19 GB | MoE | **The best for code** that runs on this PC; try it for devops or tester |
| `qwen3:30b` | 19 GB | MoE | Very capable general model; try it for a local tech lead or analyst |
| `devstral:24b` | 14 GB | Regular | Good for code, but very slow on this card |

### Not usable for agents (they do not use tools in Ollama)

`gemma3`, `gemma3n`, `phi4`. If you download one, opensoma warns you it cannot read or write files.

> **Expected speed** (approximate): the ones that fit on the card write 40 to 80 words per second; split MoE models, 10
> to 25; split regular ones, 3 to 10. A local agent step takes 1 to 10 minutes depending on the model and the task.

### How opensoma takes care of them (light mode)

A local model works with little context (16k). If the instructions do not fit, Ollama trims the beginning **without
warning**: the model loses its instructions and "finishes" without doing anything (it writes the tool calls as text, or
overwrites files it should not). That is why, for agents with a local model, opensoma:

- builds **light instructions** for them: the rules go by their file (they read them if they need them), not in full
  (from about 20 KB down to about 2.5 KB);
- **attaches the task** instead of asking them to read a file;
- lets them see **only their role's skills**;
- **does not accept** an answer without the `RESULTADO` line: if the model does not finish its part, the step moves to
  its fallback (in the backend team, **Codex**) and it is recorded in the live activity.

To see whether Ollama trimmed something:

```powershell
Select-String -Path "$env:LOCALAPPDATA\Ollama\server.log" -Pattern "truncat" | Select-Object -Last 5
```

### Which agent to use with a local model

| Agent | With a local model | Why |
|---|---|---|
| **OpenCode** | **Recommended** | The lightest: works well with 16k of context |
| Codex | Works | Sends longer instructions: raise `OLLAMA_CONTEXT_LENGTH` to 32768 (more memory, slower) |
| Claude Code | Experimental | Anthropic does not officially support it; it asks for a lot of context |
| Cursor and Kiro | Not possible | They always use their servers |

### How to choose a local model for an agent

In the app: **Equipos → Armar equipo** → the agent's card → **Corre en: OpenCode** (Runs on) → **Modelo:** one from
the **"Locales · Ollama"** group (Local). Or in `team.yaml`:

```yaml
documentador:
  tool: opencode
  model: ollama/qwen3:8b
```

---

## 4.6 (Optional) This PC as an Ollama server for other PCs

If you want the laptop (or other PCs of the team) to use this PC's card:

1. On this PC, make Ollama listen on the network:

```powershell
setx OLLAMA_HOST 0.0.0.0:11434
```

   Restart Ollama (Quit Ollama and open it).

2. Make sure your network is set as **Private** (Settings → Network & Internet → your network → Private network).

3. Open the port **only for private networks** (PowerShell **as administrator**):

```powershell
New-NetFirewallRule -DisplayName "Ollama (opensoma)" -Direction Inbound -Protocol TCP -LocalPort 11434 -Action Allow -Profile Private
```

4. Find this PC's IP with `ipconfig` (IPv4 Address, for example `192.168.1.50`).

5. On the other PC, in the team: **Calidad y límites → Ollama → Dirección** (Quality and limits → Ollama → Address):
   `http://192.168.1.50:11434` (or in `team.yaml`: `ollama: { url: http://192.168.1.50:11434 }`). Check with:

```powershell
curl.exe http://192.168.1.50:11434/api/tags
```

> **Security:** Ollama has no user or password. That is why the rule is only for private networks. **Never** open
> port 11434 on the router or publish it on the internet.

---

## ✔ Step 4 check

- `ollama ps` shows `100% GPU` with `qwen3:8b`.
- **Modelos de Ollama** (in opensoma) shows `qwen3:8b` and `qwen2.5-coder:7b`, without warnings.

Continue with [5. The backend team](05-backend-team.md).
