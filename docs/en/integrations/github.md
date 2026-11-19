# GitHub

**What it does:** work with GitHub repositories: read and create issues, see and comment on pull requests, read code
from other repositories, see the status of GitHub Actions.

It is GitHub's official remote server. It connects with a **personal token** you create in GitHub.

> The agents work on the project's code on your PC, with git. This integration is for what is **on GitHub**: issues,
> pull requests, other repos. It is also useful for a delivery role that opens the pull request of what the team did.

**What the agents use it for, for example:**

- Read issue #123 with what has to be done.
- The reviewer leaves comments on a pull request.
- The DevOps role checks why a GitHub Actions run failed.

| | |
|---|---|
| How it connects | Token |
| Server | `https://api.githubcopilot.com/mcp/` (GitHub's official one) |
| Name in `team.yaml` | `github` |
| Key | `GITHUB_TOKEN` (in Keys, encrypted) |
| Ticked on its own in | The roles based on `tech-lead`, `code-reviewer` or `devops-engineer` |

---

## 1. Create the token in GitHub

Recommended: **fine-grained token** (with just the permissions needed and only for the repos you choose).

1. GitHub → your photo → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** →
   **Generate new token**.
2. **Token name:** `opensoma`. **Expiration:** the one you prefer (90 days is a good balance; when it expires, you
   generate another one and load it again).
3. **Resource owner:** your user or the company's organization.
4. **Repository access:** **Only select repositories** → choose the repos the team will use.
5. **Permissions → Repository permissions**:

   | Permission | Level | What for |
   |---|---|---|
   | Contents | Read-only (or Read and write if it will write files on GitHub) | Read the code |
   | Issues | Read and write | Read and comment on issues |
   | Pull requests | Read and write | Read and comment on pull requests |
   | Actions | Read-only | See GitHub Actions runs |
   | Metadata | Read-only (mandatory) | The repo's basic data |

6. **Generate token** and copy it (it starts with `github_pat_`). GitHub does not show it again.

> If the repo belongs to an organization, an administrator may have to **approve** the token (*Pending approval*).
> Until then it does not work.

## 2. Connect in opensoma

1. opensoma → **Configuración → Integraciones** (Settings → Integrations) → **Desarrollo y documentación** (Development
   and documentation) → **GitHub** → **Agregar** (Add).
2. **¿Qué agentes la usan?** (Which agents use it?): check the ticked roles → **Guardar** (Save; at the top).
3. In **Credenciales** (Credentials), `GITHUB_TOKEN`: paste the token → **Guardar**. It stays encrypted in Keys: it does
   not go to git or to the agents' configuration (`Bearer ${GITHUB_TOKEN}` goes there and is filled in when each agent
   is launched).

## 3. Test

**Probar conexión** (Test connection) → *Conectada: N funciones disponibles*.

## 4. Careful

- What the agent comments or creates on GitHub appears **in your name**.
- Give the token **only** the repos and permissions needed.

## 5. Disconnect or remove

- To cut off access: in GitHub, **Fine-grained tokens** → `opensoma` → **Delete**.
- The card's **trash can** → **Guardar**: takes it out of the team. Delete `GITHUB_TOKEN` in **Claves** (Keys) if you
  no longer use it.

## 6. Common problems

| Problem | What to do |
|---|---|
| **401 Bad credentials** | Token copied wrong or expired: generate another one and load it. |
| **403** or "Resource not accessible" | The token lacks that repo or that permission (steps 1.4 and 1.5), or the organization has not approved it yet. |
| It does not see a private company repo | The token's *Resource owner* has to be the organization, not your user. |
