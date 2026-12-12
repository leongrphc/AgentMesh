# Changelog

All notable changes to AgentMesh. Version `0.2.0` is the first tagged version; it is built and packaged
locally (unsigned Windows installer) and not published anywhere.

## Unreleased

- A dirty repository stops a run or `agentmesh goal` before anything starts, with one error saying what to do
  (commit or stash); before, every task failed one by one and `goal` had already paid for a plan.
- The count of approved commits waiting on the integration branch no longer includes merge commits.
- README: manager-mode conflict hand-off and the dirty-repository stop (written by Codex, accepted by the Claude
  manager in a manager-mode run on this repository).

## 0.2.0 — 2026-12-12

Later the same day (PR #2):

- Manager mode: a result that conflicts with already accepted work goes back to its worker with the conflicting
  files (the accepted work merged in); once resolved it is reviewed and accepted like any other. Two tries, then
  it is left to you as before.
- Manager mode: a task that fails before any agent ran (e.g. a dirty repository) is no longer handed to the
  escalation agent; the note says to fix the environment.
- Project settings warn when a manager is chosen without an escalation agent. This change was written by Codex
  and accepted by the Claude manager, running AgentMesh on its own repository.

Merged into `main` from `rework/usable-ide` (PR #1): the reworked desktop IDE, the `agentmesh` CLI harness and
manager mode.

### Breaking
- `agentmesh run --json` ends with a one-line `result` object (it was pretty-printed over several lines), so the whole output is line-delimited JSON; `agentmesh goal --json` starts with a `plan` line. Task summaries carry `managerHistory`.
- With `--json`, an error that stops a command is now written to **stderr** as `{"error": "…", "code": 1|2}` (code = exit code). It used to go to stdout without a code, and argument errors were plain text. Scripts that read `error` from stdout must read stderr.

### CLI
- `agentmesh goal "<goal>" --manager <agent> [--workers a,b] [--escalate agent] [--rounds N] [--dry-run]`: one command for an autonomous job; the manager plans, workers build, the manager reviews, sends back and accepts, then runs a final check and prints its report.
- `agentmesh task edit` can change `--model`/`--agent` of a task that already ran (failed, blocked, cancelled); `agentmesh task cancel <id>`.
- `agentmesh task show` lists the manager history of a task.
- `agentmesh watch`: live, read-only status board (task groups, budget, recent activity) that works while the desktop app or `agentmesh run` has the project open; `--interval`, `--once`, `--json`. Core: `SqliteJournal.openReadOnly` (no lock, writes throw) and a replay-only `Orchestrator` mode without restart recovery.
- `agentmesh status` suggests `agentmesh task retry --failed` when two or more tasks failed or are blocked.
- `agentmesh status --json` carries `blocked`: each blocked task with the ids of its root causes.
- `agentmesh task show` on a cancelled or interrupted task says how to restart it (retry or assign; `hint` in `--json`).
- `agentmesh tasks` and `status` end a blocked row with `⊘ <root>`, also when the list is filtered.
- `agentmesh status` names the root cause of blocked tasks in its hint; a cancelled or needs-review root, which `retry --failed` does not requeue, gets its own retry command.
- `agentmesh tasks --status failed,blocked` keeps only the given statuses (also in `--json`).
- `agentmesh task show` prints each dependency with its status and, for a queued task, which ones it still waits on (`dependsOnStatus` in `--json`).
- `agentmesh task show` on a blocked task names the failed task behind it, followed through blocked dependencies (`blockedBy` in `--json`), with the retry command.
- Completion offers `--status` values, also after a comma (`failed,bl` → `failed,blocked`).
- `agentmesh completion powershell|bash|zsh`: completion for commands, subcommands, flags and live task ids (hidden `agentmesh __ids`); `settings set` completes `key=` (and `true`/`false` for boolean settings), `settings get|unset` the keys, `import`/`--file`/`--output` file paths.
- `agentmesh doctor` also shows which CLI build runs (tsx sources or `dist/cli.mjs`) and which desktop app `agentmesh ui` would open.
- English output: `--lang tr|en`, `AGENTMESH_LANG`, then `LC_ALL`/`LANG` and the system locale. Every CLI string lives in `src/harness/messages.ts`.
- `agentmesh usage`: time, runs, tokens and cost per agent and per task, with the share of the project budget used; `--json`.
- `agentmesh ui`: opens the desktop app on the current project (`AGENTMESH_APP`, an installed `AgentMesh.exe`, or this checkout's Electron build); `--dry-run`.
- `agentmesh task retry --failed` queues every failed or blocked task at once.
- `agentmesh task edit <id>` changes only the given fields; `task add --file brief.md` reads the instruction from a file.
- `agentmesh export [-o plan.json]` / `agentmesh import <plan.json|->`: share a task plan as versioned JSON; colliding ids are renamed, unknown agents fall back, all or nothing, `--dry-run`, stdin.
- A project open in the desktop app gives "close the app first" instead of a lock-file path.
- `agentmesh settings [get|set key=value…|unset key…]`: test command, auto-continue, budget limits (cost, tokens), task timeout and auto-review agent, validated like the desktop settings; `--json`.
- `agentmesh status` shows a budget line (percentage and bar, same math as `usage`) when a limit is set; `--json` carries `budget`.
- `agentmesh task show` explains failed tasks: missing CLI, login, quota/rate limit, timeout or network, with the provider's login command.

### Desktop
- Manager mode notes have English twins (English UI, notifications, `--lang en`); `agentmesh plan` plans with the manager in manager mode.
- Manager mode, hardening from real runs and review: verdicts with code and braces in the feedback (and any key order) are read correctly — a real run had its correct "changes" verdict ignored; Stop also stops the manager; one unreadable result or an open terminal no longer derails the pass; the final-check count resets per job; *Let the manager review* also re-reviews tasks it left to you; the project summary is read once per pass. A third real run went through a real changes-requested round (the manager caught a re-entrancy bug, the worker fixed it). The packaged app passes its smoke test.
- Manager mode, phase 3d: the final report is kept in the journal (banner again after reopening the app, `agentmesh report`, read-only); `agentmesh status` shows the manager row and points at the report.
- Manager mode, phase 3c: reviews run several at once (up to the parallel agent count) and are applied in task order; a merge conflict on acceptance is left to the user instead of stopping the whole pass; a *Manager report* banner opens the final report; the manager's card reads *Manager assessment*; `agentmesh goal --model` sets the workers' model; the final check sees whole instructions and test results (both found in a second real run).
- Manager mode, hardening: an interrupted job's waiting results are reviewed by the next start; a failed or verdict-less manager answer is asked again once; reviews see the project's file list, README and agent rules; `agentmesh usage` shows the manager's cost on its own row; `agentmesh watch` shows the manager-mode line and decisions read clearly in the activity; a *Manager @agent* chip in the toolbar. Guide: `docs/manager-mode.md`.
- Manager mode, continued: reviews count toward the budget (shown as "N manager reviews"); every decision is kept as the task's manager history; a final check of the whole job against the goal opens up to three follow-up tasks or writes a report; any worker failure goes once to the escalation agent and its blocked dependents follow; the plan dialog plans with the manager and leaves the tasks to it; notifications for manager decisions that need you and for the final report.
- Notifications follow the UI language; agent output lines get English labels.
- **Manager mode**: a manager agent you choose reviews every finished task (instruction, diff, new files, tests) and sends it back to the worker with feedback or accepts it into the integration branch, until all work is accepted. Round limit (default 3), one escalation agent with its own rounds, failed tests and out-of-scope changes go back without a manager call, limit/login failures move to the escalation agent; only tasks it cannot settle wait for the user. Settings in Project settings and `agentmesh settings` (`managerAgentId`, `managerMaxRounds`, `managerEscalateAgentId`); `agentmesh run` waits for the manager.
- A cancelled or interrupted task gets a "What to do" note with the hand-off action; its next-step line no longer asks to read an error it does not have.
- The dependency map highlights the root cause of blocked work (heavier red frame, "root" label) and draws the edges that hold tasks back dashed. Its node colors were broken (they pointed at CSS variables that no longer existed) and are fixed.
- A blocked task's row in the sidebar names its root (`⊘ <title>`) instead of counting dependencies.
- English UI now covers the sidebar, toolbar, task header and tabs, banners and notices, the command palette and the activity lines of domain events (the main process builds an English twin next to each line; agent output stays as the provider wrote it).
- The next-step line, the dependency notes, the task header actions, the hand-off form, the properties panel, the task detail headings and the dependency map follow the UI language (dates too).
- Dependencies and dependents in the task properties panel are buttons that jump to that task.
- The next-step line under a task title says when a queued task still waits on dependencies, and a blocked task no longer asks to read an error it does not have.
- A blocked task's detail names the task behind it ("Blocked by", followed through blocked dependencies) and a queued one lists the dependencies it waits on ("Waiting to start"), each with a "Go to task" button.
- "What to do" note under a failed task's error, from the same provider error classifier as the CLI.
- Notification when a run finishes ("3 completed · 1 awaiting review"), besides permission, review and failure alerts; the logic moved to a tested `AlertTracker`.
- Welcome screen lists recent projects; opening one no longer requires a project to be open already. A folder that no longer exists is shown greyed out as "not found" with a "Remove from list" button (the folder itself is never touched).
- Keyboard shortcut help on `?`; command palette shows shortcuts as key badges. Shortcuts are defined once in `desktop/shortcuts.ts`.
- `--open <folder>` argument opens that project instead of the last one; the app is single-instance, so a second launch focuses the window and opens the folder there.
- "Export plan…" / "Import plan…" in the command palette.
- The failed-task hint carries one action: hand off on quota, open the agent center otherwise. Hint and action follow the UI language.
- "Requeue failed tasks" in the command palette and as a button under the "Error" task filter; the CLI's `task retry --failed` uses the same `DesktopService.retryFailed()`.
- Arrow keys (↑/↓, Home/End) move through the task list while a task row has focus; listed in the `?` help.
- Task properties keep long branch, model and dependency names on one line with the full value in a tooltip.
- Accessibility: muted text and light-theme status colors reach WCAG AA (4.5:1), guarded by a test; unlabeled inputs fixed; the desktop smoke fails on controls without an accessible name.

### Core
- Codex failures keep the provider's reason (e.g. an unsupported model); the error classifier recognizes unusable models.
- `src/core/budget.ts`: one budget ratio and level (ok / near at 80 % / over) for the sidebar meter, `agentmesh usage` and `status`; `--json` budget carries `level`.
- `src/core/task-deps.ts`: `blockingRoots` and `waitingOn`, shared by the desktop task detail and the CLI.
- Sharper provider error classification: a missing file (bare `ENOENT`) is no longer reported as a missing CLI, and test names or modules mentioning "quota" or "rate limit" are not mistaken for limits; recognizes more real messages from Codex, Claude Code, Copilot, OpenCode and Gemini.

### Tooling
- `npm run build:cli` bundles the CLI to `dist/cli.mjs` (also on `npm pack`); `bin/agentmesh.mjs` uses it when tsx is not installed.
- `npm run desktop:smoke` also runs the welcome smoke: recent projects (a missing folder is marked and removed) and a local fixture task failing on a usage limit, checking the "What to do" note and its hand-off action; screenshots `dist/desktop-welcome-recent.png`, `dist/desktop-error-advice.png` and its light-theme twin `dist/desktop-error-advice-light.png`; it also requeues the failed task from the error filter and the palette.
- A test guards the CLI dictionaries: English texts carry no Turkish letters, no text is empty, both languages have the same keys.
- A test fails when the desktop UI reads a CSS variable that no stylesheet or inline style defines.
- The welcome smoke switches the UI to English and checks the sidebar, toolbar, task header, banners, task detail (recent activity included) and properties for leftover Turkish (`dist/desktop-task-en.png`); it switches back through the English palette.
- A test guards the desktop dictionary the same way (English without Turkish letters except the language name, matching `{placeholders}`).
- The welcome smoke also walks blocked, waiting and cancelled fixture tasks (notes, "Go to task", property links, sidebar root) and saves the dependency map with a blocked chain as `dist/desktop-dag-blocked.png`.
- GitHub Actions CI on Windows and Ubuntu: typecheck, tests and the mock demo (no real providers, no Electron download).

### Docs
- README documents the `--json` error contract and exit codes.
- `docs/architecture.md` lists the actions the CLI and the desktop app share through `DesktopService`, and the `--json` error contract.
- `docs/architecture.md` also lists the pure core helpers both sides call (`provider-errors`, `budget`, `task-deps`).
- README features: why a task waits and what blocks it.
- `docs/architecture.md` explains the UI language layer (desktop dictionary, English event lines, CLI messages) and the tests that guard it.
- `docs/cli.md` troubleshooting table: project lock, missing repository, login, limits, missing CLI, timeouts, PATH, completion, language.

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
