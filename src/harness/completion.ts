/**
 * Shell completion scripts for `agentmesh completion <shell>`.
 *
 * One spec drives all three shells. Task ids are completed live through the hidden
 * `agentmesh __ids` command, which prints one id per line and stays silent on any error.
 */

import { BOOLEAN, SETTING_KEYS } from "./settings.js";
import { STATUSES } from "./format.js";

export const SHELLS = ["powershell", "bash", "zsh"] as const;
export type Shell = (typeof SHELLS)[number];

export interface CompletionSpec {
  commands: Record<string, { subcommands?: string[]; flags?: string[]; takesTaskId?: boolean }>;
  globalFlags: string[];
  /** Subcommands of `task` that take a task id as their first argument. */
  taskIdSubcommands: string[];
  /** Keys offered after `settings set` (as `key=`) and `settings get|unset`. */
  settingKeys: readonly string[];
  /** Keys whose value is true/false, completed after `key=`. */
  settingBooleans: readonly string[];
  /** Values of `--status` (comma-separated: completed after the last comma too). */
  statuses: readonly string[];
  /** Commands whose positional argument is a file path. */
  fileCommands: string[];
  /** Flags whose value is a file path. */
  fileFlags: string[];
}

export const SPEC: CompletionSpec = {
  globalFlags: ["--dir", "-C", "--data", "--lang", "--json", "--no-color", "--help", "--version"],
  taskIdSubcommands: ["show", "edit", "retry", "assign", "cancel", "rm"],
  settingKeys: SETTING_KEYS,
  settingBooleans: BOOLEAN,
  statuses: STATUSES,
  fileCommands: ["import"],
  fileFlags: ["--file", "--output", "-o"],
  commands: {
    init: {},
    status: {},
    doctor: {},
    task: { subcommands: ["add", "list", "show", "edit", "retry", "assign", "cancel", "rm"], flags: ["--message", "--file", "--title", "--agent", "--after", "--paths", "--id", "--model", "--failed", "--status"] },
    tasks: { flags: ["--status"] },
    plan: { flags: ["--agent", "--yes"] },
    run: { flags: ["--parallel", "--yes", "--allow-files", "--full"] },
    log: { flags: ["--limit", "--task"], takesTaskId: true },
    watch: { flags: ["--interval", "--once"] },
    report: { flags: [] },
    goal: { flags: ["--manager", "--workers", "--escalate", "--rounds", "--model", "--dry-run"] },
    review: { flags: ["--diff", "--refresh"], takesTaskId: true },
    approve: { flags: ["--all"], takesTaskId: true },
    changes: { flags: ["--message"], takesTaskId: true },
    usage: {},
    settings: { subcommands: ["get", "set", "unset"] },
    export: { flags: ["--output", "--force"] },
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
    const settingsLine = name === "settings"
      ? `        if [[ $cword -ge 3 && "\${words[2]}" == set ]]; then\n`
        + `          local key="" value="$cur" bools=" ${words(spec.settingBooleans)} "\n`
        + `          if [[ "$prev" == "=" ]]; then key="\${words[cword-2]}"; elif [[ "$cur" == "=" ]]; then key="$prev"; value=""; elif [[ "$cur" == *=* ]]; then key="\${cur%%=*}"; value="\${cur#*=}"; fi\n`
        + `          if [[ -n "$key" ]]; then\n`
        + `            if [[ "$bools" == *" $key "* ]]; then COMPREPLY=( $(compgen -W "true false" -- "$value") ); [[ "$cur" == *?=* ]] && COMPREPLY=( "\${COMPREPLY[@]/#/$key=}" ); fi\n`
        + `            return\n`
        + `          fi\n`
        + `        fi\n`
        + `        if [[ $cword -ge 3 && "\${words[2]}" == set ]]; then COMPREPLY=( $(compgen -W "${words(spec.settingKeys.map((key) => `${key}=`))}" -- "$cur") ); compopt -o nospace 2>/dev/null; return; fi\n`
        + `        if [[ $cword -ge 3 && ( "\${words[2]}" == get || "\${words[2]}" == unset ) ]]; then COMPREPLY=( $(compgen -W "${words(spec.settingKeys)}" -- "$cur") ); return; fi\n`
      : "";
    const fileLine = spec.fileCommands.includes(name) ? `        if [[ "$cur" != -* ]]; then COMPREPLY=( $(compgen -f -- "$cur") ); return; fi\n` : "";
    const subLine = subs.length ? `        if [[ $cword -eq 2 && "$cur" != -* ]]; then COMPREPLY=( $(compgen -W "${words(subs)}" -- "$cur") ); return; fi\n` : "";
    return `      ${name})\n${subLine}${settingsLine}${idLine}${fileLine}        COMPREPLY=( $(compgen -W "${words(flags)}" -- "$cur") ); return ;;`;
  }).join("\n");
  return `# agentmesh bash completion. Install: agentmesh completion bash >> ~/.bashrc
_agentmesh_ids() { agentmesh __ids 2>/dev/null; }
_agentmesh() {
  local cur prev cword words
  cur="\${COMP_WORDS[COMP_CWORD]}"; prev="\${COMP_WORDS[COMP_CWORD-1]}"; cword=$COMP_CWORD; words=("\${COMP_WORDS[@]}")
  case "$prev" in
    -C|--dir|--data) COMPREPLY=( $(compgen -d -- "$cur") ); return ;;
    --after|--task) COMPREPLY=( $(compgen -W "$(_agentmesh_ids)" -- "$cur") ); return ;;
    --status) local pre=""; [[ "$cur" == *,* ]] && pre="\${cur%,*},"; COMPREPLY=( $(compgen -P "$pre" -W "${words(spec.statuses)}" -- "\${cur##*,}") ); return ;;
    ${spec.fileFlags.join("|")}) COMPREPLY=( $(compgen -f -- "$cur") ); return ;;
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
    if (name === "settings") {
      parts.push(`(( CURRENT >= 4 )) && [[ $words[3] == set ]] && { compadd -S '' -- ${words(spec.settingKeys.map((key) => `${key}=`))} ${words(spec.settingBooleans.flatMap((key) => [`${key}=true`, `${key}=false`]))}; return; }`);
      parts.push(`(( CURRENT >= 4 )) && [[ $words[3] == (get|unset) ]] && { compadd -- ${words(spec.settingKeys)}; return; }`);
    }
    if (spec.fileCommands.includes(name)) parts.push(`[[ $cur != -* ]] && { _files; return; }`);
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
    --status) compset -P '*,'; compadd -- ${words(spec.statuses)}; return ;;
    ${spec.fileFlags.join("|")}) _files; return ;;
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
  $settingKeys = @(${quote(spec.settingKeys)})
  $settingBooleans = @(${quote(spec.settingBooleans)})
  $fileCommands = @(${quote(spec.fileCommands)})
  $tokens = @($commandAst.CommandElements | Select-Object -Skip 1 | ForEach-Object { $_.ToString() })
  if ($wordToComplete -ne '' -and $tokens.Count -gt 0) { $tokens = @($tokens | Select-Object -SkipLast 1) }
  $prev = if ($tokens.Count) { $tokens[-1] } else { '' }
  $ids = { @(agentmesh __ids 2>$null) }
  $files = {
    $parent = Split-Path $wordToComplete -Parent
    @(Get-ChildItem -Path "$wordToComplete*" -ErrorAction SilentlyContinue | ForEach-Object { if ($parent) { Join-Path $parent $_.Name } else { $_.Name } })
  }
  $candidates = @()
  if ($prev -in ${quote(spec.fileFlags)}) {
    & $files | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ProviderItem', $_) }
    return
  } elseif ($prev -in '-C', '--dir', '--data') {
    $candidates = @(Get-ChildItem -Directory -Name -ErrorAction SilentlyContinue)
  } elseif ($prev -in '--after', '--task') {
    $candidates = & $ids
  } elseif ($prev -eq '--status') {
    $pre = if ($wordToComplete -like '*,*') { $wordToComplete.Substring(0, $wordToComplete.LastIndexOf(',') + 1) } else { '' }
    $candidates = @(${quote(spec.statuses)}) | ForEach-Object { "$pre$_" }
  } elseif ($tokens.Count -eq 0) {
    $candidates = @($spec.Keys | Sort-Object) + $global
  } else {
    $entry = $spec[$tokens[0]]
    if ($entry) {
      if ($wordToComplete -notlike '-*' -and $tokens.Count -eq 1 -and $entry.Subs.Count) { $candidates = $entry.Subs }
      elseif ($wordToComplete -notlike '-*' -and $tokens.Count -eq 1 -and $entry.Ids) { $candidates = & $ids }
      elseif ($tokens[0] -eq 'settings' -and $tokens.Count -ge 2 -and $tokens[1] -eq 'set') { $candidates = @($settingKeys | ForEach-Object { "$_=" }) + @($settingBooleans | ForEach-Object { "$_=true"; "$_=false" }) }
      elseif ($tokens[0] -eq 'settings' -and $tokens.Count -ge 2 -and $tokens[1] -in 'get', 'unset') { $candidates = $settingKeys }
      elseif ($wordToComplete -notlike '-*' -and $tokens[0] -in $fileCommands) {
        & $files | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ProviderItem', $_) }
        return
      }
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
