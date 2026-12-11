/**
 * Shell completion scripts for `agentmesh completion <shell>`.
 *
 * One spec drives all three shells. Task ids are completed live through the hidden
 * `agentmesh __ids` command, which prints one id per line and stays silent on any error.
 */

export const SHELLS = ["powershell", "bash", "zsh"] as const;
export type Shell = (typeof SHELLS)[number];

export interface CompletionSpec {
  commands: Record<string, { subcommands?: string[]; flags?: string[]; takesTaskId?: boolean }>;
  globalFlags: string[];
  /** Subcommands of `task` that take a task id as their first argument. */
  taskIdSubcommands: string[];
}

export const SPEC: CompletionSpec = {
  globalFlags: ["--dir", "-C", "--data", "--lang", "--json", "--no-color", "--help", "--version"],
  taskIdSubcommands: ["show", "edit", "retry", "assign", "rm"],
  commands: {
    init: {},
    status: {},
    doctor: {},
    task: { subcommands: ["add", "list", "show", "edit", "retry", "assign", "rm"], flags: ["--message", "--file", "--title", "--agent", "--after", "--paths", "--id", "--model"] },
    tasks: {},
    plan: { flags: ["--agent", "--yes"] },
    run: { flags: ["--parallel", "--yes", "--allow-files", "--full"] },
    log: { flags: ["--limit", "--task"], takesTaskId: true },
    review: { flags: ["--diff", "--refresh"], takesTaskId: true },
    approve: { flags: ["--all"], takesTaskId: true },
    changes: { flags: ["--message"], takesTaskId: true },
    usage: {},
    settings: { subcommands: ["get", "set", "unset"] },
    export: { flags: ["--output"] },
    import: { flags: ["--agent", "--dry-run"] },
    apply: {},
    commit: { flags: ["--message"] },
    agents: { subcommands: ["check"] },
    ui: { flags: ["--dry-run"] },
    demo: {},
    completion: { subcommands: [...SHELLS] },
    help: {},
  },
};

const words = (items: readonly string[]) => items.join(" ");

function bash(spec: CompletionSpec): string {
  const commands = Object.keys(spec.commands);
  const cases = Object.entries(spec.commands).map(([name, entry]) => {
    const subs = entry.subcommands ?? [];
    const flags = [...(entry.flags ?? []), ...spec.globalFlags];
    const idLine = name === "task"
      ? `        if [[ $cword -eq 3 && " ${words(spec.taskIdSubcommands)} " == *" \${words[2]} "* ]]; then COMPREPLY=( $(compgen -W "$(_agentmesh_ids)" -- "$cur") ); return; fi\n`
      : entry.takesTaskId ? `        if [[ $cword -eq 2 && "$cur" != -* ]]; then COMPREPLY=( $(compgen -W "$(_agentmesh_ids)" -- "$cur") ); return; fi\n` : "";
    const subLine = subs.length ? `        if [[ $cword -eq 2 && "$cur" != -* ]]; then COMPREPLY=( $(compgen -W "${words(subs)}" -- "$cur") ); return; fi\n` : "";
    return `      ${name})\n${subLine}${idLine}        COMPREPLY=( $(compgen -W "${words(flags)}" -- "$cur") ); return ;;`;
  }).join("\n");
  return `# agentmesh bash completion. Install: agentmesh completion bash >> ~/.bashrc
_agentmesh_ids() { agentmesh __ids 2>/dev/null; }
_agentmesh() {
  local cur prev cword words
  cur="\${COMP_WORDS[COMP_CWORD]}"; prev="\${COMP_WORDS[COMP_CWORD-1]}"; cword=$COMP_CWORD; words=("\${COMP_WORDS[@]}")
  case "$prev" in
    -C|--dir|--data) COMPREPLY=( $(compgen -d -- "$cur") ); return ;;
    --after|--task) COMPREPLY=( $(compgen -W "$(_agentmesh_ids)" -- "$cur") ); return ;;
  esac
  if [[ $cword -eq 1 ]]; then COMPREPLY=( $(compgen -W "${words(commands)} ${words(spec.globalFlags)}" -- "$cur") ); return; fi
  case "\${words[1]}" in
${cases}
  esac
}
complete -F _agentmesh agentmesh
`;
}

function zsh(spec: CompletionSpec): string {
  const commands = Object.keys(spec.commands);
  const cases = Object.entries(spec.commands).map(([name, entry]) => {
    const subs = entry.subcommands ?? [];
    const flags = [...(entry.flags ?? []), ...spec.globalFlags];
    const parts: string[] = [];
    if (subs.length) parts.push(`(( CURRENT == 3 )) && [[ $cur != -* ]] && { compadd -- ${words(subs)}; return; }`);
    if (name === "task") parts.push(`(( CURRENT == 4 )) && [[ " ${words(spec.taskIdSubcommands)} " == *" $words[3] "* ]] && { compadd -- \${(f)"$(agentmesh __ids 2>/dev/null)"}; return; }`);
    else if (entry.takesTaskId) parts.push(`(( CURRENT == 3 )) && [[ $cur != -* ]] && { compadd -- \${(f)"$(agentmesh __ids 2>/dev/null)"}; return; }`);
    parts.push(`compadd -- ${words(flags)}`);
    return `    ${name})\n      ${parts.join("\n      ")} ;;`;
  }).join("\n");
  return `#compdef agentmesh
# agentmesh zsh completion. Install: agentmesh completion zsh > "\${fpath[1]}/_agentmesh"
_agentmesh() {
  local cur=$words[CURRENT] prev=$words[CURRENT-1]
  case $prev in
    -C|--dir|--data) _files -/; return ;;
    --after|--task) compadd -- \${(f)"$(agentmesh __ids 2>/dev/null)"}; return ;;
  esac
  if (( CURRENT == 2 )); then compadd -- ${words(commands)} ${words(spec.globalFlags)}; return; fi
  case $words[2] in
${cases}
  esac
}
compdef _agentmesh agentmesh 2>/dev/null || _agentmesh "$@"
`;
}

function powershell(spec: CompletionSpec): string {
  const quote = (items: readonly string[]) => items.map((item) => `'${item}'`).join(", ");
  const table = Object.entries(spec.commands).map(([name, entry]) =>
    `    '${name}' = @{ Subs = @(${quote(entry.subcommands ?? [])}); Flags = @(${quote(entry.flags ?? [])}); Ids = $${entry.takesTaskId ? "true" : "false"} }`).join("\n");
  return `# agentmesh PowerShell completion. Install: agentmesh completion powershell >> $PROFILE
Register-ArgumentCompleter -Native -CommandName agentmesh -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  $spec = @{
${table}
  }
  $global = @(${quote(spec.globalFlags)})
  $taskIdSubs = @(${quote(spec.taskIdSubcommands)})
  $tokens = @($commandAst.CommandElements | Select-Object -Skip 1 | ForEach-Object { $_.ToString() })
  if ($wordToComplete -ne '' -and $tokens.Count -gt 0) { $tokens = @($tokens | Select-Object -SkipLast 1) }
  $prev = if ($tokens.Count) { $tokens[-1] } else { '' }
  $ids = { @(agentmesh __ids 2>$null) }
  $candidates = @()
  if ($prev -in '-C', '--dir', '--data') {
    $candidates = @(Get-ChildItem -Directory -Name -ErrorAction SilentlyContinue)
  } elseif ($prev -in '--after', '--task') {
    $candidates = & $ids
  } elseif ($tokens.Count -eq 0) {
    $candidates = @($spec.Keys | Sort-Object) + $global
  } else {
    $entry = $spec[$tokens[0]]
    if ($entry) {
      if ($wordToComplete -notlike '-*' -and $tokens.Count -eq 1 -and $entry.Subs.Count) { $candidates = $entry.Subs }
      elseif ($wordToComplete -notlike '-*' -and $tokens.Count -eq 1 -and $entry.Ids) { $candidates = & $ids }
      elseif ($wordToComplete -notlike '-*' -and $tokens[0] -eq 'task' -and $tokens.Count -eq 2 -and $tokens[1] -in $taskIdSubs) { $candidates = & $ids }
      else { $candidates = $entry.Flags + $global }
    }
  }
  $candidates | Where-Object { $_ -like "$wordToComplete*" } | ForEach-Object {
    [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_)
  }
}
`;
}

export function completionScript(shell: string, spec: CompletionSpec = SPEC): string | undefined {
  switch (shell) {
    case "bash": return bash(spec);
    case "zsh": return zsh(spec);
    case "powershell": case "pwsh": return powershell(spec);
    default: return undefined;
  }
}
