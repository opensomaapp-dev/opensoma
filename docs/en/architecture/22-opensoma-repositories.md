# 22 · opensoma repositories: what opensoma shares, apart from the work

What opensoma shares between a project's PCs (the backlog, the sprints, the retro, the decisions, the memory) can
live in a **git repository of its own**, apart from where the work is. This document explains what is built, how it
is put together and what is missing.

> **Status:** first part of stage 1 of the [plan](../../../planificacion/01-donde-se-guarda-el-trabajo.md). It is
> covered by automated tests with real git repositories in folders; **it still has to be tested against real
> servers** (GitHub, GitLab, Bitbucket, Azure DevOps) and between two real PCs.

## The idea, in a few lines

- There are **two places**: the **opensoma repository** (always git, always private) and the **place of the work**
  (today the project's repository, or a folder without git).
- The opensoma repository is **connected on the home screen** of the app, before creating or opening a project.
  Each project **uses it on its own**, with nothing to configure; its **Settings** show which one it went to and let you
  change or disconnect it.
- **Nothing of opensoma** is left in the place of the work.
- **With a single PC nothing changes**: connecting a repository is optional. A project that does not connect one
  keeps sharing as before, through its own remote ([18](18-multi-office-proposal.md)).

## What is stored and where

| What | Where |
|------|-------|
| The repositories connected on this PC (name and address, **no secrets**) | `~/.opensoma/repositorios.json` |
| A local copy of each one, without working files, where commits are built | `~/.opensoma/repositorios/<id>.git` |
| The account to sign in to each one, if the person entered it in opensoma (the user in the open; the secret, **encrypted**) | `~/.opensoma/repositorios-claves.json` |
| Which repository and which project a folder is connected to | `<project>/.opensoma/repositorio.json` |
| The repository's list of projects | branch `opensoma/proyectos`, file `proyectos.json` |
| A project's backlog | branch `opensoma/<project>/tablero` |
| A project's shared memory | branch `opensoma/<project>/memoria` |
| The hand-off of each published session (its report and its summary; the branch with the work goes to the work repository) | branch `opensoma/<project>/sesiones/<id>` |

They are **ordinary branches**, not custom references: they work on any git server. One repository holds many
projects; each has its identity (16 characters), the same on every PC.

## The connection test

Before connecting a repository, `probeRepo` tests it with data it deletes afterwards. Five steps, in order; if one
fails, the following ones are skipped and the repository is **not connected**:

| Step | What it checks |
|------|----------------|
| `llega` | The repository can be reached with the PC's git account |
| `privado` | It can **not** be read without an account |
| `escribe` | A branch can be pushed |
| `arbitra` | A push that does not continue what is there is **rejected** (what keeps two PCs from overwriting each other) |
| `borra` | The test branch can be deleted |

Connecting leaves **nothing** in the repository. In an **empty** one (just created) the test goes in a ref that is
not a branch (`refs/opensoma/prueba-…`): the first branch a repository receives becomes the default one, and GitLab
and GitHub do not allow deleting the default branch (seen with GitLab 19.6). If the server does not accept that ref,
the test uses a branch as in the other cases.

## Which account it signs in with

By default, the git account the PC already has. If the PC has none, **a user and an access token** of the server are
entered when connecting (`repos/credentials.mjs`):

- The connection test runs with that account (`withAccount`), and it is saved only if the test passed.
- The secret is encrypted with the system keystore (`sealItems`), in a file apart from the other keys: those are
  passed to the AI tools in every session, and this one is only for git.
- It reaches git **only through its process environment** (`gitAuthEnv`, which `gitRemote` adds on every call):
  `GIT_CONFIG_COUNT`… tells git, for that address and with its path (`useHttpPath`), to use a helper that answers
  the user and the secret found in two other variables. It is not written to files, it does not go on the command
  line, the PC's git configuration and its credential manager are not touched, and it is not valid for another
  repository on the same server.
- From the screen to the engine the secret travels through the separate process's input (`input` of `queryAgents`),
  not its arguments, and it does not come back to the screen.
- It works for `https://` addresses. Over ssh it signs in with the PC's key.

### Signing in with the browser (GitHub and GitLab)

The other way to sign in, the same on Windows, macOS and Linux (`repos/sign-in.mjs`). It is OAuth's "device flow"
(RFC 8628): opensoma asks the server for a code, opens its page, the person types the code there and accepts with
their account, and the server gives **that PC** an access token. There is no opensoma server in between and no
application secret: only its identifier, which is public.

| | GitHub | GitLab |
|---|---|---|
| How opensoma is registered | As a **GitHub App**, with "Enable Device Flow", **Contents** (read and write) and **Metadata** (read) permissions, and expiring user tokens | As a **non-confidential** application, with "Device authorization grant" ticked (in recent versions it is a per-application checkbox, off by default; without it the server answers `access_denied` and opensoma says what is missing) and the `read_user` and `write_repository` scopes (GitLab 17.9 or later) |
| What the token reaches | Only the repositories where the administrator **installed** the app and the person can already access | The projects the person can access (GitLab cannot limit it to one) |
| How long it lasts | 8 hours, renewed automatically for 6 months | 2 hours, renewed automatically |
| User handed to git | `x-access-token` | `oauth2` |

- **The registration** (`appFor`): the one for github.com and gitlab.com ships with opensoma (`BUILT_IN`; while it is
  empty the app asks for one). For an own server —GitHub Enterprise, self-hosted GitLab— or if the company prefers
  its own, the administrator enters only the identifier ("Client ID") in the app (opensoma works out whether the server is GitHub or GitLab by asking it for a code both ways, `registerApp`); it is kept in
  `~/.opensoma/repositorios-apps.json`. It is not a secret.
  - It is entered **once per server**, not per repository: it is valid for every repository on that server.
  - `registerApp` checks the identifier before saving it: if no server type accepts it, it says why and saves
    nothing. Once saved, the screen carries on by itself and opens the browser to sign in.
  - If the application's **secret** is pasted instead of the identifier (GitLab's starts with `gloas-`), opensoma
    says so, does not save it and does not send it to the server: it never uses it.
  - A registration saved with the wrong server type **fixes itself** on sign-in (`startSignIn` works it out again
    if the server does not answer as expected).
- **The page that is opened** must belong to the same server as the repository; otherwise it is not opened.
- **The token is stored as the repository's account** (`saveAccount` with its session): encrypted, together with
  what renews it and when it expires. It reaches git the same way as an access token entered by hand.
- **It renews itself** (`refreshAccount`): when building git's environment, a session with less than five minutes
  left is renewed first, in a separate process (`refresh-cli.mjs`). The provider also rotates what renews it, so
  there is a lock between processes (`~/.opensoma/repositorios-claves.lock`). Without network it is not given up.
- **If the provider no longer renews it** (revoked, or the months passed) it is marked as expired: it is not handed
  to git, the backlog says a new sign-in is needed and what is done meanwhile stays in the PC's queue, as when offline.
- **Signing out** deletes the token from that PC. Removing opensoma's permission completely is done in the account on
  the server.
- **Checked against a real server:** with a self-hosted GitLab 19.6 (the one in `planificacion/pruebas/gitlab-prueba/`),
  asking for the code, confirming in the browser, saving the session and the connection test all worked. Renewing
  the session, revocation and GitHub are still tested only against the simulated server of the tests.

### The invitation for the other PCs

So that an own server's identifier does not have to be entered on every PC (`repos/invite.mjs`): the PC that already
connected the repository builds a code (**Invite another PC**) and the other one pastes it in place of the address (it is
recognized with or without the leading `opensoma:`, which is easy to leave out when copying).

- It carries the address, the name and, if the server's registration is the company's own, the server type and its
  identifier.
- **It carries no secret, no session and no user**: the PC that receives it signs in with its own account, and the
  repository is tested all the same before connecting. That is why it can be sent through any channel.
- Opening it (`openInvite`) stores the server's registration and fills in the form. An address with a secret inside
  or an unknown server type are rejected.

## Always private

- **How it is known:** it tries to read **with no account at all** (`anonymousRead`): without the person's or the
  system's git configuration, without a credential manager and without anything that could answer a password. If it
  can still be read, it is public. An ssh address is tested over https, which is how anyone would read it.
- **A folder** (local or on the network) shows as “folder”: whoever grants access to that folder protects it.
- **It is checked again every 6 hours** (`assertPrivate`, before pushing). If it became public it throws
  `OfflineError`: what was going to be pushed stays in the **PC's queue**, just like when offline, and sessions keep
  going. When it is private again, the queue is pushed on its own.
- **Without network it cannot be known:** the last value seen stands.
- **An address with the password written in it** (`https://user:password@…`) is rejected: it reaches neither the
  file nor the command line of the separate process.

## Connecting a project

`linkProject(folder, repository, { project, name })`:

1. **Which project it is:** the one given; otherwise the one already listed with the same work repository;
   otherwise a new one.
   The screen (`OpensomaRepo.tsx`, under **Settings → Repository**, a tab of its own) **asks for nothing**: no
   list of repositories, no "which project it is", no button to connect. Opening it connects the project if it
   was not connected yet (`projectRepoAuto`) and shows where it went. The only things you can do there are
   disconnect the project by hand and connect it again; if the repository could not be reached yet, it says why.
   **It connects on its own** (`autoLink` in `opensoma-repos.mjs`). The whole rule, with nothing to configure: if
   the PC has an opensoma repository connected, every project uses it; if it has none, the project shares through
   its work remote, as always. Each project used to be connected by hand, and without that step the backlog kept
   going to the work remote, silently (it happened in the first three-PC test: GitLab connected and the backlog on
   GitHub).
   - It connects the first time the project **goes to the network** for shared data (`sharedRef` with `network`);
     reading the PC's copy does not trigger it.
   - It is the same project on every PC: the one already listed with the same work repository; if the work is not
     on a server, the one with the same folder name.
   - With more than one repository connected it goes to the one that already lists the project and, if none does,
     to the first one connected.
   - If the repository cannot be reached, **nothing is written to the work one**: it is an `OfflineError`, what was
     done stays in the PC's queue and goes up when it is back (retried at most once a minute).
   - **Disconnecting** in Settings is recorded (`turnLinkOff` in `link.mjs`): that project does not connect on its
     own again.
2. **It moves what was already there:** if the project shared its backlog or its memory through its own remote
   (`refs/opensoma/tablero`, `refs/opensoma/memoria`) and the opensoma repository has nothing yet, it pushes them
   there with their whole history.
3. It writes `.opensoma/repositorio.json`.
4. **It leaves the moved notice** in the work remote (`refs/opensoma/mudado`, with the opensoma repository's server
   and path, the project's name and who connected it), only if the project already shared something through that
   remote and the notice is not there yet. In a project that never shared there nothing is added.

From then on `board/shared-ref.mjs` sends that project's backlog and memory to the opensoma repository, and
`sharedProject` returns the identity listed there. That is why a project **without a remote** (its work is not in
git) also gets a shared backlog.

### Published sessions

Publishing a session (`run/relay.mjs`) pushes two things. The **branch** is work: it always goes to the project's
remote. The **hand-off** (the report and the summary another PC brings it with) belongs to opensoma: with the project
connected it goes to the opensoma repository, and before pushing it is checked that it is still private. The ones
published before connecting stayed in the work remote (`refs/opensoma/sesiones/…`): they are still listed and can be
brought.

### The PC that has not connected it yet

A PC that has not connected keeps going to the work remote. Before reading or pushing, `ref-store.mjs` asks in the
same network trip whether the moved notice is there. If it is, it **does not touch the old backlog** and throws
`MovedError`, which is an `OfflineError`: the screens show the last copy with the notice of where it went, what the
person or a session does stays in the PC's queue, and when that PC connects the repository on its home screen the project starts using it on its own and the queue is pushed to the
opensoma repository. The project's Settings show it with `movedTo` from `projectRepoStatus` (it reads the copy of the
notice, without going to the network).

The notice is not removed when a PC disconnects: the others are still on the opensoma repository.

## The pieces

| File | What it does |
|------|--------------|
| `engine/src/board/ref-store.mjs` | A file in a reference of a remote: fetch, change and push without forcing |
| `engine/src/board/shared-ref.mjs` | Decides which repository each project's shared data goes to (`sharedRef`, `canShare`) |
| `engine/src/repos/opensoma-repos.mjs` | The PC's list, the connection test, whether it is private, the projects, connecting a folder |
| `engine/src/repos/sign-in.mjs` and `refresh-cli.mjs` | Signing in with the browser on GitHub and GitLab: the app registration per server, asking for the code, waiting for the confirmation, renewing and signing out |
| `engine/src/repos/invite.mjs` | The invitation: the code without secrets one PC passes to another (`makeInvite`, `openInvite`) |
| `panel/src/home/SignIn.tsx` | The screen part: the button, the code to type and a server's own registration |
| `engine/src/repos/credentials.mjs` | The account entered in opensoma for each repository: storing it encrypted and handing it to git through the environment |
| `engine/src/repos/link.mjs` | The `.opensoma/repositorio.json` file (without running programs) and the format of the moved notice |
| `engine/src/lib/shared-project.mjs` | `sharedProject` (the identity) and `workRepo` (the work repository) |
| `desktop/lib/agents.mjs` (`repositorios`), `desktop/main.cjs` (`studio:repositorios`), `desktop/preload.cjs` | The request from the home screen, in a separate process |
| `panel/src/home/ReposDialog.tsx` | The **opensoma repository…** dialog (the home is made with the panel's things) |
| `panel/src/components/project/OpensomaRepo.tsx`, `panel/src/lib/fs/opensoma-repo-fs.ts`, `/api/project/repo` | The section in the project's Settings |

`/api/project/repo` is **not** in the list of what the phone or another PC may request.

Tests: `engine/test/opensoma-repos.test.mjs`, `engine/test/repo-credentials.test.mjs`.

## What is missing

- **Signing in from the app**, what is missing: signing in with the browser (GitHub, GitLab…), generating an ssh
  key, and changing or removing the account of an already connected repository without removing it.
- **A project whose repository is public and has not connected an opensoma one** keeps sharing there. Whether to
  ask it for a private one is still to be decided.
- **Every PC of a project has to connect it.** One that did not keeps writing to the old backlog, with no warning.
- **Adding an office in one step:** the team does not travel through the opensoma repository yet.
- **Closing the sprint outside GitHub** and with the work in a folder.
- **Asking the provider** whether the repository is private (today it is checked by reading without an account,
  which works for any server but does not tell “internal to the organization” apart).
- **Servers with anonymous reading over `git://`:** not detected.
