# agentmesh CLI

`agentmesh` runs the AgentMesh orchestrator from a terminal. It drives the same `DesktopService` the desktop app uses, headless, so the
journal, worktrees, review digests and Full Mode rules are identical. Messages are in Turkish or English (`--lang`).

## Install

```powershell
npm ci
npm link            # puts `agentmesh` on PATH (bin/agentmesh.mjs loads the TypeScript sources through tsx)
agentmesh --version
```

Without linking: `npm run agentmesh -- <command>`.

`bin/agentmesh.mjs` runs the TypeScript sources through tsx when the checkout has its dev dependencies,
and otherwise the prebuilt bundle `dist/cli.mjs` (`npm run build:cli`; `npm pack` builds it through
`prepack`). The bundle needs only Node 22.12+.

## Where state lives

- Project files: the project's own `.agentmesh/` folder (worktrees), hidden from Git through `.git/info/exclude`.
- Journal and recent projects: the desktop app's data folder, `%APPDATA%\agentmesh-ide\projects` on Windows
  (`~/Library/Application Support/agentmesh-ide/projects` on macOS, `$XDG_CONFIG_HOME/agentmesh-ide/projects` on Linux).
  Override with `--data <dir>` or `AGENTMESH_DATA`.

The app and the CLI see the same tasks. Do not run agents from both at the same time: each process keeps its own in-memory scheduler.

## Global options

| Option | Meaning |
| --- | --- |
| `-C, --dir <dir>` | Project folder (default: current folder). |
| `--json` | Machine-readable output. `run` and `demo` stream one JSON object per line (`activity`, `permission`) and end with a `result` object. An error that stops a command goes to stderr as one `{"error": "…", "code": 1\|2}` line (code = exit code: 2 usage, 1 failure); stdout gets no error text. |
| `--data <dir>` | Data folder (see above). |
| `--lang tr\|en` | Output language. Default: `AGENTMESH_LANG`, then `LC_ALL`/`LANG`, then the system locale; anything not Turkish is English. Activity and errors coming from agents and the core are shown as they are. |
| `--no-color` | Plain output. `NO_COLOR` and `FORCE_COLOR` are honoured too. |
| `-h, --help`, `-v, --version` | Help and version. |

## Commands

| Command | What it does |
| --- | --- |
| `init [dir]` | Opens the folder as a project. A plain folder becomes a Git repository with a first commit (dependencies, build output and `.env` files excluded). Every other command refuses folders without a commit. |
| `status` | Project, integration branch, pending integration commits, agents, tasks grouped by state and the suggested next command (`next` in `--json`; `blocked` lists each blocked task with its `roots`). With blocked tasks the hint names their root cause; a cancelled or needs-review root, which `task retry --failed` does not requeue, gets its own retry command. |
| `tasks`, `task list` `[--status failed,blocked]` | Tasks grouped the way the app's sidebar groups them. `--status` keeps only the given statuses (`pending`, `running`, `completed`, `failed`, `blocked`, `pending_review`, `cancelled`, `needs_review`), also in `--json`. A blocked row ends with `⊘ <root>`, the failed or cancelled task behind it. |
| `task add <title> [-m text \| --file brief.md] [-a agent] [--after a,b] [--paths glob,glob] [--id id] [--model m]` | Adds a task. The id defaults to a slug of the title; the instruction defaults to the title (or comes from a Markdown/text file with `--file`); paths default to the whole project. |
| `task show <id>` | Instruction, report, error, feedback, cross review and usage. A failed task gets a "what to do" hint (`errorKind`, `errorHint` in `--json`). Dependencies show their status, and a queued task says which ones it still waits on (`dependsOnStatus` in `--json`; `missing` for a deleted one). A blocked task names the failed task behind it, followed through blocked ones (`blockedBy`). A cancelled or interrupted task (`needs_review`) gets the retry and assign commands (`hint` in `--json`). |
| `task edit <id> [--title t] [-m text \| --file f] [-a agent] [--after a,b] [--paths p] [--model m]` | Changes only the given fields of a queued task. `--after ""` clears dependencies; `--model ""` returns to the agent's default. `--json` lists what changed. A task that already ran (failed, blocked, cancelled…) can still change `--model` and `-a` (the new agent continues in the same worktree). |
| `task retry <id>` | Queues a failed or cancelled task again. `task retry --failed` queues every failed or blocked task. |
| `task assign <id> <agent>` | Hands the task to another agent; it continues in the same worktree. |
| `task cancel <id>` | Cancels a queued or running task (`task retry` queues it again). |
| `task rm <id>` | Deletes a task. |
| `plan <goal> [-a agent] [--yes]` | Asks an agent (read-only; in manager mode the manager by default) to split the goal into tasks. Prints the drafts; `--yes` adds them. |
| `export [-o plan.json] [--force]` | Writes the task list as JSON (`format: "agentmesh-tasks"`, `version: 1`): ids, titles, instructions, agents, dependencies, scopes and models. Status, reports and usage stay behind. Without `-o` it prints to stdout; an existing file is only overwritten with `--force`. |
| `import <plan.json \| -> [-a agent] [--dry-run]` | Adds the tasks of a plan file (`-` reads standard input, so `agentmesh export -C a \| agentmesh import - -C b` copies a plan). Ids that already exist get a free suffix and dependencies follow; agents the project lacks fall back to its first agent (`-a` gives every task to one agent). All or nothing; `--dry-run` only shows the result. |
| `run [--yes \| --allow-files] [--full] [--parallel N]` | Runs every ready task and prints live activity. Permission requests are asked interactively in a terminal; `--yes` allows all, `--allow-files` allows file edits and denies commands. Without a terminal and without either flag requests are denied. `Ctrl+C` cancels the run; a second `Ctrl+C` exits at once. |
| `log [-n 40] [--task id]` | Recent activity. |
| `goal "<goal>" --manager <agent> [--workers a,b] [--escalate agent] [--rounds 3] [--model m] [--dry-run]` | Autonomous run in manager mode: saves the manager settings, lets the manager plan the goal read-only, adds the tasks (workers, when given, take them), then runs like `run --yes`: the manager reviews every finished task and sends it back or accepts it, until all are accepted. Applying stays with you (`apply`). `--dry-run` only shows the plan. |
| `goal … --json` / `run --json` | Line-delimited JSON: one object per line — `plan` (goal only), `activity`, `permission`, then `result` (tasks with their `managerHistory`). |
| `report` | The manager's last final report (manager mode). Read-only like `watch`: works while the desktop app or a run has the project open. `--json` gives `{ report }`. |
| `watch [--interval 2] [--once]` | Live status board: task groups, budget and the last activity lines, redrawn when something changes. Read-only: it opens the journal without the lock and replays it without recovery, so it works while the desktop app or `agentmesh run` has the project open and never writes. `--json` prints one `state` object per change; `--once` draws one frame and exits. Ctrl+C quits. |
| `settings [get [key] \| set key=value… \| unset key…]` | Project settings shared with the desktop app: `testCommand`, `autoContinue`, `fullMode`, `maxCostUsd`, `maxTokens`, `taskTimeoutSec`, `autoReviewAgentId`, and manager mode: `managerAgentId`, `managerMaxRounds`, `managerEscalateAgentId`. `key=` (empty) removes a key. Ranges are checked by the orchestrator. Permission rules stay in the desktop app. |
| `usage` | Time, runs, tokens and cost per agent and per task, with the share of the project budget (`maxCostUsd`, `maxTokens`) used. |
| `review [id] [--diff] [--refresh]` | Without an id: tasks waiting for review. With an id: changed files, scope violations, test reports and whether it can be approved; `--diff` prints the colored diff and new files. |
| `approve <id>... \| --all` | Approves the reviewed digest and merges it into the integration branch. |
| `changes <id> <feedback>` | Sends the task back to its agent with feedback; run again to continue. |
| `apply` | Brings the integration branch into the checked-out branch. Stops on conflicts instead of forcing. |
| `commit [-m message]` | Commits pending working-tree changes so agents start from them. Files that look like secrets (`.env`, keys, `credentials.json`, …) are left out and listed. |
| `agents [check]` | Lists agents; `check` probes each CLI and login. |
| `doctor` | Node, Git, Codex profiles, data folder, project and agent checks. Exit code 1 when something required is missing. |
| `ui [--dry-run]` | Opens the desktop app on the current project: `AGENTMESH_APP`, then an installed `AgentMesh.exe`, then this checkout's Electron build (built first if missing). `--dry-run` prints the command instead. |
| `demo` | Runs the built-in demo project in a temporary folder with mock agents; no model is called. |
| `completion <powershell\|bash\|zsh>` | Prints a shell completion script: commands, subcommands, flags and live task ids. |

Exit codes: `0` success, `1` failure (a task failed, an approval or check did not pass), `2` usage error, `130` cancelled.

## Shell completion

```powershell
agentmesh completion powershell >> $PROFILE
```

```bash
agentmesh completion bash >> ~/.bashrc
agentmesh completion zsh > "${fpath[1]}/_agentmesh"
```

Task ids are completed from the current folder's project (`agentmesh __ids`, silent on error).
`settings set` completes `key=` forms, `settings get|unset` the keys, and `import`, `--file` and `--output` file paths.

## Typical session

```powershell
cd C:\work\shop
agentmesh init
agentmesh plan "Sepete indirim kodu desteği ekle" -a claude --yes
agentmesh run --allow-files
agentmesh review                       # what is waiting
agentmesh review indirim-api --diff
agentmesh changes indirim-api "Kod büyük/küçük harf duyarsız olsun"
agentmesh run --allow-files
agentmesh approve --all
agentmesh apply
```

## Troubleshooting

Start with `agentmesh doctor`: it checks Node, Git, Codex profiles, the data folder, which CLI build runs
(TypeScript sources through tsx, or `dist/cli.mjs`), which desktop app `agentmesh ui` would open, and, inside a
project, every agent's CLI and login. `agentmesh task show <id>` explains a failed task and names the fix.

| Symptom | What to do |
| --- | --- |
| "This project is open in the desktop app (PID …)" | The app holds the project's journal lock. Close the app, or keep working there. A lock left behind by a crashed process is taken over automatically. |
| "… is not a Git repository with a commit" | Run `agentmesh init` in the folder (creates the repository and a first commit if needed), or pass `-C <project>`. |
| Task failed: not logged in / session expired | Log in from a terminal (`claude auth login`, `codex login`, `opencode auth login`, or `copilot` then `/login`), then `agentmesh task retry <id>`. |
| Task failed: usage or rate limit | Wait for the limit to reset and `agentmesh task retry <id>`, or hand the task to another agent: `agentmesh task assign <id> <agent>`. |
| Task failed: CLI not found | Install the provider's CLI or add it to `PATH`; `agentmesh agents check` tests every agent. |
| Task timed out | Split the task, or raise the limit: `agentmesh settings set taskTimeoutSec=1800`. |
| `agentmesh` is not recognized | Run `npm link` in the checkout, or use `npm run agentmesh -- <command>`. A global install without dev dependencies needs `dist/cli.mjs` (`npm run build:cli`). |
| Completion does nothing | Reload the profile (`. $PROFILE`, or open a new shell) after appending the script; in zsh the `_agentmesh` file must be on `$fpath` before `compinit`. |
| Output in the wrong language | `--lang tr` or `--lang en`, or set `AGENTMESH_LANG` once in the profile. |
| Task failed: "model is not supported" / unusable model | The agent's default model is not on the account. `agentmesh task edit <id> --model <m>` (also for a task that already ran) then `agentmesh task retry <id>`; for a whole job `agentmesh goal … --model <m>`. In manager mode the escalation agent takes such a task over by itself. |
| Manager mode: a task "waits for your review" | `agentmesh task show <id>` lists the manager history and why (no readable verdict twice, rounds used up, merge conflict, unreadable result). Review it yourself (`review`, `approve`, `changes`), or ask the manager again: `agentmesh run` (a new process forgets what was left to you) or *Let the manager review* in the app. |
| Manager mode: Stop | Stop (or Ctrl+C in `run`/`goal`) also stops the manager: nothing is accepted or started afterwards. `agentmesh run` continues later, reviewing what was left waiting. |
| Manager mode costs more than expected | Every review and the final check are model calls; `agentmesh usage` shows them on the manager's row. Lower `managerMaxRounds`, use a cheaper worker model, or set `maxCostUsd`. |

## Legacy config mode

`agentmesh --config agentmesh.config.json [--execute [--stream] | --review | --approve TASK --digest SHA | --retry TASK | --context | ...]`
still prints the JSON reports described in [reference.md](reference.md). Any invocation with `--config` or `--verify-archive` uses that mode.
