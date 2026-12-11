# Changelog

All notable changes to AgentMesh. Dates are when the work landed on `rework/usable-ide`;
nothing here has been released yet (version `0.1.0`).

## Unreleased — phase 2 (2026-12-12)

### CLI
- `agentmesh completion powershell|bash|zsh`: completion for commands, subcommands, flags and live task ids (hidden `agentmesh __ids`).
- English output: `--lang tr|en`, `AGENTMESH_LANG`, then `LC_ALL`/`LANG` and the system locale. Every CLI string lives in `src/harness/messages.ts`.
- `agentmesh usage`: time, runs, tokens and cost per agent and per task, with the share of the project budget used; `--json`.
- `agentmesh ui`: opens the desktop app on the current project (`AGENTMESH_APP`, an installed `AgentMesh.exe`, or this checkout's Electron build); `--dry-run`.
- `agentmesh task show` explains failed tasks: missing CLI, login, quota/rate limit, timeout or network, with the provider's login command.

### Desktop
- "What to do" note under a failed task's error, from the same provider error classifier as the CLI.
- Notification when a run finishes ("3 completed · 1 awaiting review"), besides permission, review and failure alerts; the logic moved to a tested `AlertTracker`.
- Welcome screen lists recent projects; opening one no longer requires a project to be open already.
- Keyboard shortcut help on `?`; command palette shows shortcuts as key badges. Shortcuts are defined once in `desktop/shortcuts.ts`.
- `--open <folder>` argument opens that project instead of the last one.
- Accessibility: muted text and light-theme status colors reach WCAG AA (4.5:1), guarded by a test; unlabeled inputs fixed; the desktop smoke fails on controls without an accessible name.

### Tooling
- GitHub Actions CI on Windows and Ubuntu: typecheck, tests and the mock demo (no real providers, no Electron download).

## Phase 1 (until 2026-12-12)

### Desktop
- New calm, keyboard-first design (Linear/Raycast-like dark tokens in `desktop/styles/`), replacing the tiled workbench; every dialog redone, old CSS removed.
- Command palette, quick file finder and worktree search; task queue filters; editing, deleting and duplicating pending tasks; workflow presets.
- Inline diff comments, permission rules and budget limits (cost and tokens).
- Integration history with rollback, PR summary generator, storage and maintenance panel.
- Structured activity timeline, dependency map (DAG) and read-only cross-agent review.
- Theme, font size and language preferences; desktop notifications.
- Commit-changes action; no-op agent config events are skipped.

### CLI
- `agentmesh` harness on top of the desktop service: `init`, `status`, `task add|list|show|retry|assign|rm`, `plan`, `run`, `log`, `review`, `approve`, `changes`, `apply`, `commit`, `agents [check]`, `doctor`, `demo`, all with `--json`. Same project data as the desktop app.

### Core
- Deterministic orchestrator with a SQLite journal, Git worktree per task, human-approved integration branch, review digests and Full Mode.
- Provider adapters: Claude Code, Codex (CLI and App Server, multiple profiles), OpenCode (CLI and server), GitHub Copilot SDK, Antigravity, mock.
