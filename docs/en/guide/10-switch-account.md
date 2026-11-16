# 10. Switch accounts in each tool

Each AI tool works with **the account you signed in with in its terminal program (CLI)**. opensoma does not store that
session: it uses the one each tool leaves on your PC. So, if you have several accounts (different emails), you can
**sign out of one and sign in with another** to use that account's quota or credits.

> **Important:** each service's terms of use say how its accounts can be used. Use accounts that are yours and respect
> those terms.

> **Which account each one is using** can be seen without opening the terminal: on opensoma's home screen (under each
> tool's status), in the **Herramientas de IA** (AI tools) box on the panel's Home and in **Configuración →
> Herramientas de IA**. OpenCode and CodeBuddy do not report it: it does not appear there.

## Before switching

1. **Pause the opensoma session** that is working (the app → the session → **Detener**, Stop). An agent that is already
   running continues with the account it started with; switching in the middle can cut its step.
2. Open a **PowerShell** (or opensoma's terminal). The login commands open the browser to sign in.
3. Switch the account with the commands below.
4. **Tell opensoma** that tool has usage again (see [After switching](#after-switching)).
5. **Resume** the session.

## Summary

| Tool | See which account you are using | Sign out | Sign in with another account |
|---|---|---|---|
| Claude Code | `claude auth status` | `claude auth logout` | `claude auth login` |
| Codex | `codex login status` | `codex logout` | `codex login` |
| Cursor | `agent status` | `agent logout` | `agent login` |
| Kiro | `kiro-cli whoami` | `kiro-cli logout` | `kiro-cli login` |
| GitHub Copilot | `copilot` → `/user` | `copilot` → `/logout` | `copilot login` |
| OpenCode | `opencode auth list` | `opencode auth logout` | `opencode auth login` |
| Kilo Code | `kilo profile` | `kilo auth logout` | `kilo auth login` (choose **Kilo**) |
| CodeBuddy | `codebuddy` → `/status` | `codebuddy` → `/logout` | `codebuddy` → `/login` |
| Qoder | `qodercli status` | — | `qodercli login` (you sign in with the other account in the browser) |
| Gemini CLI | Configuración → Claves | — | change `GEMINI_API_KEY` in Configuración → Claves (Settings → Keys) |
| Antigravity CLI | `agy` (it shows it when it opens) | `agy` → `/logout` | `agy` → `/login` |
| Qwen Code | `qwen` → `/auth` | — | `qwen` → `/auth` (another key or another provider) |
| Mistral Vibe | Configuración → Claves | — | `vibe --setup` or change `MISTRAL_API_KEY` in Configuración → Claves |
| MiMo Code | `mimo providers list` | `mimo providers logout` | `mimo providers login` |

---

## Claude Code

```powershell
claude auth status
claude auth logout
claude auth login
```

- `claude auth login` opens the browser to sign in with your **Claude** account (Pro or Max). With
  `--email you@mail.com` the email is already filled in.
- If instead of the subscription you want to use **API credits** from an Anthropic console account:
  `claude auth login --console` (charged per use, not per plan).
- You can also sign in from inside the program: `claude` and type `/login`.

## Codex (OpenAI)

```powershell
codex login status
codex logout
codex login
```

- `codex login` opens the browser to sign in with your **ChatGPT** account (Plus, Pro…).
- If the browser does not go back to the terminal on its own: `codex login --device-auth` (it shows you a code to enter
  on the page).

## Cursor

```powershell
agent status
agent logout
agent login
```

- `agent` is Cursor's terminal program (it is also called `cursor-agent`).
- `agent login` opens the browser to sign in with your **Cursor** account.

## Kiro

```powershell
kiro-cli whoami
kiro-cli logout
kiro-cli login
```

- `kiro-cli login` lets you choose how to sign in: **AWS Builder ID** (free account) or, directly,
  `kiro-cli login --social google` / `kiro-cli login --social github`.
- Kiro's credits are **per account and per month**: another account brings its own credits.

## GitHub Copilot

```powershell
copilot login
```

- `copilot login` opens the browser to authorize with your **GitHub** account (the one with Copilot).
- To **see, switch or close** accounts, open the program (`copilot`) and type:
  - `/user` — see which account you are using and switch among the ones that already signed in.
  - `/logout` — sign out.
  - `/exit` — exit.

## OpenCode

OpenCode has no account of its own like the others: it uses model **providers**.

```powershell
opencode auth list
opencode auth logout
opencode auth login
```

- `opencode auth login` asks for the provider (OpenCode Zen, OpenRouter, Anthropic…) and its key or login.
- **OpenRouter in opensoma:** the key your roles with `openrouter/…` models use is in **opensoma → Configuración →
  Claves** (`OPENROUTER_API_KEY`). To use another OpenRouter account, change the key **there** (not in the terminal).
  The free models (`:free`) have a quota **per day and per account**.

## Kilo Code

```powershell
kilo profile
kilo auth logout
kilo auth login
```

- `kilo profile` shows the account's name, email and balance (`kilo auth list` only says there is a credential, not
  whose).
- In `kilo auth login` choose the **Kilo** provider (not Anthropic or OpenAI): the browser opens to sign in.
- The free models have limits **per account**: another account brings its own quota.

## CodeBuddy

CodeBuddy has no separate commands for the account: it is handled from inside its console.

```powershell
codebuddy
```

And inside:

- `/status` — see the session's status.
- `/logout` — sign out.
- `/login` — sign in with another account: choose **Log in via International Site** (the free credits are the
  international site's).
- `/exit` — exit.

The credits (100 per month on the free plan) are **per account**.

## Qoder

```powershell
qodercli status
qodercli login
```

- `status` shows the account's email (it takes a few seconds).
- `login` opens the browser: sign in with the other account.
- opensoma remembers Qoder's account for **10 minutes** (so it does not wait every time): after you switch it, the new
  email appears in Configuración → Herramientas de IA (Settings → AI tools) within that time at most, and then what was
  noted for the previous account is cleared.

## Gemini CLI

Since June 2026 Gemini CLI does not work with a personal Google account: opensoma uses it with a Google AI Studio **API
key**. To use another account, get the key in that account and replace it in **opensoma → Configuración → Claves**
(`GEMINI_API_KEY`). There is no need to sign out in the terminal.

## Antigravity CLI

Open `agy` in the terminal: at the top it shows the account it is using. To switch it, type `/logout` and then
`/login`: the browser opens to sign in with the other Google account.

## Qwen Code

Qwen Code has no "account" of its own: it uses the key of the provider you chose. To change it, open `qwen`, type
`/auth` and choose another provider or enter the other key.

## Mistral Vibe

The Mistral key is per account (each one has its free tier). To change it, run `vibe --setup` and enter the new one; if
you have it in **opensoma → Configuración → Claves** (`MISTRAL_API_KEY`), change it there: that one takes priority over
the keychain's.

---

## After switching

opensoma remembers which tools ran **out of usage** (and until what time), **without a session** and how many credits
they spent in the month. That data is **the account's**: when opensoma sees that the tool has another account (when it
shows the tools or when it starts a session), it clears it on its own and the new account starts clean. For it to see
it right away, open **Configuración → Herramientas de IA** or opensoma's home screen: the new account's email appears
there. The home screen checks the tools again by itself when you come back to the opensoma window (it takes about 20
seconds); if it did not change, click **Actualizar** (Refresh), above the list of tools.

If it still shows as out of usage or without a session (for example, a tool that does not say which account it uses):

| What you see in opensoma | What to do |
|---|---|
| Yellow warning **"<tool> sin uso hasta las HH:MM"** (out of usage until HH:MM; in the session or in Build team) | Click **Ya tengo uso** (I have usage again) next to that tool |
| The tool shows **Falta iniciar sesión** (Sign-in missing; Configuración → Herramientas de IA) | Click **Ya inicié sesión** (I signed in) |
| The session got stopped or blocked | **Retomar** (Resume): when it resumes, opensoma tries again the tools that had lost their session |

To check everything at once: in opensoma, **Sesiones → Nueva sesión → Revisar que esté todo listo** (Sessions → New
session → Check that everything is ready). It tells you which tools are installed, signed in, and which are out of
usage.

> **"Plan usage"** (Claude's and Codex's percentages in the app) is updated with what the tool reports **on its next
> step**: until the new account works once, it may keep showing the previous account's number.
