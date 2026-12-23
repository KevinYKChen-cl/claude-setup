# claude-setup

My Claude Code setup for Windows and macOS: global rules (shared with Codex), the `ticket-flow`, `code-tour` and `brainstorming` skills, the ticket workflow built on Pocock skills, beads and the Scotty board, and archify for `code-tour`. One script installs all of it.

## Install on a new machine

You need Git, Node.js 20 or newer, and Claude Code. If this repo is private, log in to GitHub CLI first (`gh auth login`).

Windows (PowerShell):

```powershell
git clone <this repo's URL> $HOME\claude-setup
powershell -ExecutionPolicy Bypass -File $HOME\claude-setup\install.ps1
```

macOS:

```sh
git clone <this repo's URL> ~/claude-setup
~/claude-setup/install.sh
```

Both start `install.mjs`, which holds all the install steps. `node install.mjs` works the same on either system.

Then open a new terminal and start a new Claude Code session.

The script installs only `main` as it is on GitHub: it stops on another branch, with uncommitted changes, or when `main` is behind `origin/main`. It also stops if an installed copy was edited in place, or if `~/.codex/AGENTS.md` is one you wrote yourself, and names the files (see [Update](#update)).

### If you are an agent asked to install this

1. Clone this repo to `~/claude-setup` (`gh repo clone` for a private repo). If it is already there, run `git pull` in it.
2. Run `node ~/claude-setup/install.mjs`. It is safe to run again: finished parts are skipped.
3. If it stops, tell the user why, as it printed:
   - a missing tool: which one, and the install command it printed. Run it again after the user has installed it.
   - not on `main`, uncommitted changes, or behind `origin/main`: ask the user before switching branches or pulling.
   - installed copies edited in place, or a Codex `AGENTS.md` the install did not write: list the files and ask the user. Don't pass `--overwrite-local-edits` on your own.
   - Scotty is running: ask the user to close the board.
4. Check the result in a new terminal:
   - `bd version` prints `1.3.4`.
   - `~/.claude/CLAUDE.md` starts with `@shared.md`, and `~/.claude/shared.md` is next to it. If the machine has Codex, `~/.codex/AGENTS.md` (in `CODEX_HOME` if set) has the same text as `shared.md`.
   - `~/.claude/skills/` has `ticket-flow`, `code-tour`, `brainstorming`, `archify` and the 11 Pocock skills listed below.
   - `~/.claude/settings.json` has the hooks in `settings-hooks.json` (with `{{CLAUDE_DIR}}` replaced by the path of `~/.claude`).
   - `~/.claude/skills/archify/SKILL.md` contains `disable-model-invocation: true`, and `~/.claude/skills/ARCHIFY_VERSION.txt` names the version at the top of `install.mjs`.
   - `~/.local/bin/scotty.mjs` exists, with `scotty.cmd` next to it on Windows or `scotty` on macOS.
   - `~/.claude/claude-setup.json` names this clone and the commit installed.
5. Tell the user what was installed and what was skipped, and pass on any warning it printed (for example Scotty's Next.js security reminder).

Don't change the versions in `install.mjs` unless the user asks.

## Update

- Get the latest setup: `git pull`, then run the install again.
- Change the global rules or a skill: edit it in this repo (`shared.md` for rules Claude Code and Codex share, `CLAUDE.md` for Claude Code only) on a branch and open a pull request ([AGENTS.md](AGENTS.md) has the steps). After it is merged, pull and install on each machine. `main` accepts changes only through pull requests.
- Add or change a hook: edit `settings-hooks.json`, in the same shape as the `hooks` key of `settings.json`. `{{CLAUDE_DIR}}` stands for `~/.claude`.
- Never edit the copies in `~/.claude`, or `~/.codex/AGENTS.md`. If one was edited anyway, the install stops and names it: move the edit into this repo, or run again with `--overwrite-local-edits` to discard it (the old copies go to `~/.claude/backups/`).
- Try a branch before merging: `node install.mjs --allow-unmerged` on this machine, or `--test-root <folder>` to leave `~/.claude` and `~/.codex` alone. GitHub Actions runs the whole install into a test root on Windows and macOS for every pull request.
- `install.ps1` still takes the old `-TestRoot`, `-AllowUnmerged` and `-OverwriteLocalEdits` spellings.
- Upgrade Pocock, beads or Scotty: change the version at the top of `install.mjs`. For beads, also put the SHA-256 of each platform's archive from the release's `checksums.txt`.
- Scotty v0.4.0 pins Next.js 16.4.1, which Next.js reports as having a known security vulnerability. Its first build stops with a reminder; the install builds once more, as Next.js allows, and prints a warning. The board listens only on 127.0.0.1. Upgrade Scotty when a release with a fixed Next.js is out.
- Upgrade archify: put the new release's version and the SHA-256 of its `archify.zip` at the top of `install.mjs`, run it, then run `/code-tour` on a repo you have toured before and compare. `code-tour` was written against the version pinned there; a newer archify may rename a field or command it uses.

## What gets installed

| What | Where | Version |
|---|---|---|
| Global rules for Claude Code and Codex (`shared.md`) | `~/.claude/shared.md`, and `~/.codex/AGENTS.md` (in `CODEX_HOME` if set). The Codex copy is skipped if that folder doesn't exist, and Codex ignores it if there is an `AGENTS.override.md` beside it: the install warns | this repo |
| Global rules for Claude Code only (`CLAUDE.md`) | `~/.claude/CLAUDE.md`, which imports `shared.md` | this repo |
| Auto-compact instructions (`compact-instructions.md`) | `~/.claude/compact-instructions.md`, printed by the `PreCompact` hook (matcher `auto`) in `settings-hooks.json` | this repo |
| Hooks (`settings-hooks.json`) | merged into `~/.claude/settings.json`: the hooks installed last time (named in `claude-setup.json`) are replaced, the rest of the file is left as it is | this repo |
| `ticket-flow` skill | `~/.claude/skills/ticket-flow/` | this repo |
| `code-tour` skill | `~/.claude/skills/code-tour/` | this repo |
| `brainstorming` skill | `~/.claude/skills/brainstorming/` | this repo, adapted from obra/superpowers `22f0b46` (see its `UPSTREAM.md`) |
| Install record | `~/.claude/claude-setup.json`: where this clone is, and the commit installed | written by the install |
| Pocock skills | `~/.claude/skills/<name>/` | mattpocock/skills `4ae2317` (2026-10-31) |
| archify | `~/.claude/skills/archify/`, manual only (`disable-model-invocation: true`) | v3.3.2, SHA-256 checked |
| beads (`bd`) | `~/.local/bin/bd.exe` (Windows), `~/.local/bin/bd` (macOS) | v1.3.4, SHA-256 checked |
| Scotty board | `%LOCALAPPDATA%\Programs\bead-me-up-scotty\` (Windows), `~/.local/share/bead-me-up-scotty/` (macOS), started with the `scotty` command in `~/.local/bin` | v0.4.0, usage reporting off |

The 11 Pocock skills: `setup-matt-pocock-skills`, `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `implement-spec`, `implement`, `tdd`, `code-review`, `codebase-design`.

On Windows, `~/.local/bin` is added to your user PATH if it isn't there yet. On macOS the install prints the line to add to `~/.zshrc` instead of editing it.

## Using the workflow

- In a repo, type `/ticket-flow` in Claude Code. The first time, it sets the repo up in personal mode: tickets stay on your machine and nothing is committed to the team's repo. After that, it tells you which step you are at and the exact command to type next.
- Before building something new, type `/brainstorming <what you want>`. It never starts on its own. It asks one question at a time, lays out approaches, and writes a design doc to `docs/specs/` before any code. Then `/to-spec` takes it into the ticket flow.
- Type `scotty` in a terminal at the repo root to open the board at http://127.0.0.1:3197.
- Type `/code-tour repo <path>` to get one clickable page that explains how a repo works: a source-backed overview that drills down into sequence diagrams, with a story that shows the key code. `/code-tour pr <branch> [base]` explains what a branch or pull request changed, with a before-and-after diff.
- archify loads only when `code-tour` uses it or you type `/archify`, so its long description stays out of every session.

## Not in this repo

Login credentials, Claude's memory folders and plugin caches stay on each machine.
