# Chained sessions (and one session at a time)

## One session at a time per project

All the sessions of a project work in **the same folder**, each one on its branch (`feature/<session>`). If two worked
at the same time, they would switch each other's branch and mix their work. That is why opensoma lets **only one
session work at a time** in each project:

- While a session **works** or **waits for your approval**, you cannot start another one, nor resume or approve
  another. opensoma tells you which one is occupying the project.
- A **stopped, blocked or finished** session occupies nothing: you can start another one.
- If you send comments (Code, Reviewer) to a session while another one works, they stay as tasks on its board and are
  done when you resume it.

## Chained sessions, with different teams

A session can **start from what another one did**. It works for any kind of team:

- Software: the **backend** team builds the API; then, a session of the **front** team makes the screens that use it.
- Legal: a team **drafts** the lawsuit; then another one **translates it** and prepares the filing.
- Marketing: a team builds the **campaign**; then another one produces **the pieces** for each network.

### How it is done

First, each team has to be **installed** in the project. The ones your packs bring are added in **Equipos → Equipos de
tus packs → Instalar** (Teams → Teams from your packs → Install): they become one more, without changing the default
team.

In **Sesiones → Nueva sesión** (Sessions → New session):

1. **Equipo** (Team): choose the team that does this part (for example, front).
2. **Parte de** (Starts from): choose the earlier session (for example, the backend's). By default it starts from
   **where the project is now**: if the last session finished and you did not change branch, that already is what that
   session did, and it says so.
3. Write the order and start.

### What the new team receives

- **The earlier session's work**: it starts from its branch, so everything it did is already in the folder.
- **The context**: the planning roles (analyst, tech lead…) receive "What the earlier session already did": its order,
  the team, whether it finished, and the summary of its delivery. That way they build on that instead of redoing it.
- The new session stays on its own branch (`feature/<new session>`), which has both sessions' work.

In the live session you see **"Continúa lo que hizo «…»"** (Continues what «…» did), with a link to the earlier
session.

## Handle a pull request's review

If a PR's reviewer asked for changes (or left open threads) and nobody worked on that again, launch a session with the
team that did that work and an order that names the PRs, for example:

> Resolver los comentarios de revisión de los PR #2, #3 y #4

(Resolve the review comments of PRs #2, #3 and #4.)

When it starts, opensoma reads from GitHub what is pending in each PR (the last review that asked for changes and each
unresolved thread) and gives it to the team: it builds one task per point, does them, reviews them and verifies them.
When it delivers, it answers in each thread what was changed and the reviewer closes the ones it checks as fixed. In the
live session you see "revisión a resolver: N punto(s) pendiente(s) en PR #…" (review to resolve: N pending point(s) in
PR #…). It needs `gh` with a session (`gh auth login`).

It is best that it **starts from** the session that has all the work together (for example, the roadmap's last one):
that way the fixes land on the newest work and not on old branches.

What the reviewer marks as minor (not blocking) stays as a board task with the label **pendiente** (pending), for
another session.

> It is best to continue a **finished** session. If you continue a stopped or blocked one, the new team starts with
> that half-done work (and it is told so).

## Start from a session of another PC

The chain can also cross from one PC to another (for example, one office builds the backend and another tests it). The
meeting point is the project's **remote repository**: both PCs must have the same one cloned.

1. **On the PC that did the work**: open the finished session → **Publicar para otras PCs** (Publish for other PCs).
   opensoma pushes the session's branch to the remote, together with its report. It is a `push`: that is why it is a
   button you press.
2. **On the other PC**: Sessions → **Sesiones de otras PCs** (Sessions from other PCs). opensoma queries the remote and
   lists the published ones, with which PC published it, the team and its tasks. Choose **Traer y partir de esta**
   (Bring and start from this one).
3. The session stays in the list as **brought from** that PC (finished, with its report) and selected in **Parte de**
   (Starts from). Launch the new session as usual: the team starts with that work already done and receives the summary.

Keep in mind:

- Only **finished** sessions that worked on their own branch (`feature/<id>`) are published.
- A brought session **is not resumed** on this PC nor published again: it is someone else's result. What you do from it
  is a new session, with its own branch.
- If the other PC kept working on that branch and pushed it, **Bring** again fast-forwards it. If this PC has changes
  of its own on that branch, opensoma does not overwrite it and says so.
- The hand-off travels in a git reference of its own (`refs/opensoma/sesiones/<id>`): it does not show up as a branch
  or in the project's history.
- Publishing and bringing are done **on the PC**, not from the phone.

How it is built: [`run/relay.mjs`](../../../engine/src/run/relay.mjs) and the
[multi-office proposal, stage 2](../architecture/18-multi-office-proposal.md).
