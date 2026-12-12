# `agentmesh watch` — design note (implemented 2026-12-12)

Implemented as designed: `SqliteJournal.openReadOnly`, `Orchestrator(..., { replayOnly: true })` and the
`watch` command in `src/harness/cli.ts`; tests in `tests/journal-readonly.test.ts` and `tests/cli-watch.test.ts`.
Each frame re-opens the journal read-only and closes it, so a compaction by the writer is picked up.

Goal: a live, read-only status board for a project that the desktop app (or `agentmesh run`) is
running, without taking the journal lock.

## Why it is not a small change

Opening a project today is never read-only:

1. `SqliteJournal` takes the exclusive `*.sqlite.lock` and runs `CREATE TABLE/INDEX/TRIGGER IF NOT EXISTS`
   plus legacy migration in its constructor — writes.
2. `Orchestrator`'s constructor replays the journal and then **appends recovery events**: running tasks
   become `task.interrupted`, open permission requests are denied (`source: "restart"`), `sending`
   deliveries become `uncertain`. Done by a watcher while the app is running, that would interrupt
   live work.
3. History can live outside the `events` table: replay checkpoints (`replay_checkpoint`) and archives
   (`journal_archive`, `managed_archives`). A hand-written reducer over `events` alone would miss
   archived `task.created` events and drift from the real reducer.

So the watcher must reuse the real replay, minus every write.

## Proposed design

- `SqliteJournal.openReadOnly(path)`: `new DatabaseSync(path, { readOnly: true })`, no lock file, no
  schema/migration step (fail with a clear message when the schema is older than expected), `append`
  and `appendBatch` throw. Reads (`scan`, `scanAfter`, `loadCheckpoint`, history pages, archive
  attach) work as today. WAL mode lets this connection read while the writer is active.
- `Orchestrator` option `{ replayOnly: true }`: replay exactly as now, skip the recovery block
  (interrupted tasks, restart denials, uncertain deliveries) and make `emit` throw. Running tasks stay
  `running`, which is the truth while the writer is alive.
- `agentmesh watch [--interval 1s]`: every interval, re-open read-only (or `scanAfter(lastSequence)`
  on one connection), apply new events, redraw the task groups, the last N activity lines and the
  budget bar (reuse `printTasks`, `usageReport`). `--json` prints one state object per change.
  Exits on Ctrl+C; never writes.

## Tests it needs

- Read-only journal: `append` throws; a writer in the same process keeps appending while the
  read-only connection sees the new rows; the lock file is never created.
- `replayOnly` orchestrator over a journal with a running task and an open permission request: no
  events appended, task still `running`, request still open.
- Archive + checkpoint fixtures (existing helpers in `tests/journal-*.test.ts`) replay to the same
  snapshot read-only as read-write.

Touching the journal and orchestrator constructors is core work; it waits for a review by the user.
