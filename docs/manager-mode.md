# Manager mode

> **Kısaca (TR):** Bir yönetici ajan seçersiniz. Çalışan ajanlar görevleri yapar, yönetici her sonucu okur: beğenmezse
> ne düzeltilecekse yazıp aynı çalışana geri gönderir, beğenirse kabul eder. Tur sınırında görev yedek ajana geçer; o da
> olmazsa yalnız o görev size kalır. Hepsi bitince yönetici bütün işe bakar, eksik varsa ek görev açar, yoksa rapor yazar.
> Siz hedefi verir, en sonda isterseniz bakıp projeye uygularsınız.

Manager mode lets one agent you choose lead the others. You give the goal; the agents do the rest among themselves, and
you come back to a finished, reviewed result.

## Turning it on

- **Desktop:** Agents → Project settings → *Manager mode*: pick the manager agent, the round limit (default 3) and,
  optionally, an escalation agent. A *Manager @agent* chip appears in the toolbar.
- **CLI:** `agentmesh settings set managerAgentId=claude managerMaxRounds=3 managerEscalateAgentId=claude`
- **One command:** `agentmesh goal "<goal>" --manager claude --workers codex --escalate claude` saves those settings,
  lets the manager plan the goal, adds the tasks and runs them. `--dry-run` only shows the plan.

There is no default manager: choose it per project, per job.

## What happens

1. **Plan.** With `agentmesh goal` (or the desktop *Plan a goal* dialog, which plans with the manager in manager mode), the
   manager splits the goal into tasks, read-only. `--workers` hands the tasks to the agents you list.
2. **Work.** Workers run the tasks in their own Git worktrees, in dependency order, in parallel where possible.
   Tool permissions are allowed automatically, as in Full Mode, so nobody waits for you.
3. **Review.** For every finished task AgentMesh first runs the project test command (if set). A failing test or a file
   outside the task's scope sends the task straight back. Otherwise the manager reads the instruction, the diff, new
   files, test results, the file list, the README and the project's rules for agents (`AGENTS.md`, `CLAUDE.md`,
   `CONTRIBUTING.md`) and answers with a verdict:
   - **accept** → the work is merged into the integration branch; dependent tasks start.
   - **changes** → the feedback goes back to the same worker, in the same worktree; the next run starts by itself.
4. **Rounds and escalation.** After the round limit the task moves once to the escalation agent, which gets its own
   rounds. A worker that fails outright (usage limit, login, an unusable model, a crash) is handed to the escalation agent
   too, and the tasks it blocked follow. If that does not work either, **only that task** waits for you, with a note.
5. **Final check.** When every task is accepted, the manager reviews the combined diff against the goal. Missing or
   broken work becomes up to three follow-up tasks (at most two final rounds); otherwise it writes a short report.
6. **Done.** The result is on the integration branch. Applying it to your folder (*Apply to my project* /
   `agentmesh apply`) stays with you, unless Full Mode is on too.

## Seeing what happened

- Each task's **Manager history** (task detail, `agentmesh task show`) lists every decision: accepted, changes requested
  (by the manager, or by AgentMesh for tests/scope), handed on, or left to you, with the feedback.
- The manager's reasoning for the last decision is on the task's review card.
- The activity feed, `agentmesh log` and `agentmesh watch` show decisions as they happen; the final report is printed by
  `agentmesh goal`/`run` and kept in the activity.
- Notifications fire when the manager leaves something to you and when the final report is ready.

## Cost

Every manager review and the final check are model calls. Their time, tokens and cost are added to the task they
judged and to the project budget (a cost or token limit stops new runs), and `agentmesh usage` shows them on the
manager's own row. A stricter manager costs more rounds; the round limit caps it.

## Choosing agents

- Make the **manager** your strongest model: it judges the others' work and should catch what they miss.
- **Workers** can be cheaper or faster models; the manager's feedback makes up for some of the gap.
- An **escalation agent** is worth setting: it is what keeps a job going when a worker hits a limit or cannot get it right.
- The manager runs read-only and needs Claude, Codex, Copilot or Antigravity (OpenCode cannot manage yet).

## Limits

- An answer without a readable verdict is asked again once; it never counts as an acceptance.
- Merge conflicts go back to the worker: when accepting a task collides with work accepted earlier, the accepted work is merged into the task's workspace and the worker gets the conflicting files to resolve; the result is then reviewed like any other. After two tries without a clean resolution the task waits for you (resolve it in the review dialog) and the manager goes on with the others.
- A task that fails before any agent ran (for example the repository has uncommitted changes, so the integration area cannot be created) is not handed to the escalation agent: it would fail the same way. Fix the environment and retry.
- The manager judges what it is shown (diff clipped at about 40 KB per task, 60 KB for the final check).
