import type { AgentOutput, DomainEvent } from "../core/contracts.js";

export type ActivityKind = "event" | "tool" | "command" | "file" | "text" | "error";

export interface StructuredActivity {
  text: string;
  /** English line for domain events; agent output has none and shows `text` in both languages. */
  textEn?: string;
  kind?: ActivityKind;
  tool?: string;
  target?: string;
  detail?: string;
}

export const DOMAIN_LABELS: Partial<Record<DomainEvent["type"], string>> = {
  "project.created": "Proje oluşturuldu",
  "project.agents.configured": "Ajan ayarları kaydedildi",
  "project.parallelism.updated": "Paralel ajan sayısı değişti",
  "project.settings.updated": "Proje ayarları güncellendi",
  "task.created": "Görev eklendi",
  "task.updated": "Görev güncellendi",
  "task.deleted": "Görev silindi",
  "task.worktree.prepared": "Ayrı çalışma alanı (worktree) hazırlandı",
  "task.worktree.removed": "Bitmiş görevin çalışma alanı temizlendi",
  "task.started": "Ajan çalışmaya başladı",
  "task.context.prepared": "Ortak context paketi hazırlandı",
  "task.session.saved": "Ajan oturumu kaydedildi",
  "task.review.requested": "Değişiklikler incelemenizi bekliyor",
  "task.review.approved": "Değişiklikler onaylandı ve birleştirildi",
  "task.cross_review.recorded": "Çapraz ajan incelemesi tamamlandı",
  "task.manager.reviewed": "Yönetici kararı kaydedildi",
  "manager.report.recorded": "Yönetici raporu kaydedildi",
  "task.merge.conflicted": "Birleştirmede çakışma çıktı",
  "task.merge.prepared": "Çakışma çözümü hazırlandı",
  "task.completed": "Görev tamamlandı",
  "task.failed": "Görev başarısız oldu",
  "task.blocked": "Görev engellendi",
  "task.cancelled": "Görev iptal edildi",
  "task.interrupted": "Görev yarıda kesildi",
  "task.retried": "Görev yeniden kuyruğa alındı",
  "task.reassigned": "Görev başka ajana devredildi",
  "task.changes.requested": "İncelemede değişiklik istendi; görev ajana geri döndü",
  "permission.requested": "Ajan izin istiyor",
  "permission.resolved": "İzin kararı verildi",
  "context.updated": "Ortak context güncellendi",
  "context.conflict.created": "Ortak context'te çakışma var",
  "context.conflict.resolved": "Context çakışması çözüldü",
  "message.sent": "Ajan mesajı gönderildi",
  "message.delivery": "Mesaj teslim edildi",
};

/** English twins of DOMAIN_LABELS, for the desktop UI in English (the journal keeps no text, only events). */
export const DOMAIN_LABELS_EN: Partial<Record<DomainEvent["type"], string>> = {
  "project.created": "Project created",
  "project.agents.configured": "Agent settings saved",
  "project.parallelism.updated": "Parallel agent count changed",
  "project.settings.updated": "Project settings updated",
  "task.created": "Task added",
  "task.updated": "Task updated",
  "task.deleted": "Task deleted",
  "task.worktree.prepared": "Separate workspace (worktree) prepared",
  "task.worktree.removed": "Workspace of the finished task cleaned up",
  "task.started": "Agent started working",
  "task.context.prepared": "Shared context package prepared",
  "task.session.saved": "Agent session saved",
  "task.review.requested": "Changes are waiting for your review",
  "task.review.approved": "Changes approved and merged",
  "task.cross_review.recorded": "Cross-agent review finished",
  "task.manager.reviewed": "Manager decision recorded",
  "manager.report.recorded": "Manager report saved",
  "task.merge.conflicted": "The merge ran into a conflict",
  "task.merge.prepared": "Conflict resolution prepared",
  "task.completed": "Task completed",
  "task.failed": "Task failed",
  "task.blocked": "Task blocked",
  "task.cancelled": "Task cancelled",
  "task.interrupted": "Task interrupted",
  "task.retried": "Task requeued",
  "task.reassigned": "Task handed to another agent",
  "task.changes.requested": "Changes requested in review; the task went back to the agent",
  "permission.requested": "The agent asks for permission",
  "permission.resolved": "Permission decided",
  "context.updated": "Shared context updated",
  "context.conflict.created": "Shared context has a conflict",
  "context.conflict.resolved": "Context conflict resolved",
  "message.sent": "Agent message sent",
  "message.delivery": "Message delivered",
};

export type EventLocale = "tr" | "en";

export function describeEvent(event: DomainEvent, locale: EventLocale = "tr"): string {
  const en = locale === "en";
  if (event.type === "task.usage.recorded") {
    const cost = event.usage?.costUsd !== undefined ? ` · ${formatCost(event.usage.costUsd)}` : "";
    const tokens = event.usage?.inputTokens || event.usage?.outputTokens ? ` · ${formatTokens((event.usage.inputTokens ?? 0) + (event.usage.outputTokens ?? 0))} ${en ? "tokens" : "token"}` : "";
    return `${en ? "Agent run finished" : "Ajan çalışması bitti"}: ${formatDuration(event.durationMs, locale)}${cost}${tokens}`;
  }
  if (event.type === "task.manager.reviewed") {
    const { decision, agentId, by, feedback } = event.review;
    const label = en
      ? { approve: "Manager accepted", changes: "Manager asked for changes", escalate: "Manager handed the task on", stuck: "Manager left the task to you" }[decision]
      : { approve: "Yönetici kabul etti", changes: "Yönetici düzeltme istedi", escalate: "Yönetici görevi devretti", stuck: "Yönetici görevi size bıraktı" }[decision];
    const who = by === "agentmesh" ? (en ? " (tests/scope)" : " (test/kapsam)") : "";
    return `${label}${who} · @${agentId}${feedback ? `: ${clip(feedback.split("\n")[0]!, 200)}` : ""}`;
  }
  if (event.type === "task.reassigned") return en
    ? `Task handed from ${event.previousAgentId} to ${event.agentId}`
    : `Görev ${event.previousAgentId} ajanından ${event.agentId} ajanına devredildi`;
  if (event.type === "permission.resolved") {
    const verb = event.decision === "allow_once" ? (en ? "Allowed" : "İzin verildi") : (en ? "Denied" : "İzin reddedildi");
    const src = event.source === "rule" ? (en ? "rule" : "kural") : event.source === "full_mode" ? "Full Mode" : event.source === "user" ? (en ? "user" : "kullanıcı") : event.source;
    const reason = event.reason ? `: ${clip(event.reason, 200)}` : "";
    return `${verb} (${src})${reason}`;
  }
  const label = (en ? DOMAIN_LABELS_EN : DOMAIN_LABELS)[event.type] ?? event.type;
  const error = "error" in event && typeof event.error === "string" ? event.error : undefined;
  return error ? `${label}: ${clip(error, 300)}` : label;
}

export function eventTaskId(event: DomainEvent): string | undefined {
  if ("taskId" in event && typeof event.taskId === "string") return event.taskId;
  return event.type === "task.created" || event.type === "task.updated" ? event.task.id : undefined;
}

export function formatDuration(ms: number, locale: EventLocale = "tr"): string {
  const seconds = Math.round(ms / 1000);
  const [s, m] = locale === "en" ? ["s", "min"] : ["sn", "dk"];
  return seconds < 60 ? `${seconds} ${s}` : `${Math.floor(seconds / 60)} ${m} ${seconds % 60} ${s}`;
}

export function formatCost(usd: number): string {
  return usd < 0.01 ? "<$0,01" : "$" + usd.toFixed(2).replace(".", ",");
}

export function formatTokens(count: number): string {
  return count >= 1_000_000 ? `${(count / 1_000_000).toFixed(1).replace(".", ",")} M` : count >= 1000 ? `${Math.round(count / 1000)} B` : String(count);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function clip(text: string, max = 400): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Hint appended when a provider cannot reach its model endpoint at all. */
const REFUSED_HINT_EN = " — Could not reach the model server. Check the address in the provider's own settings (for Codex: openai_base_url in ~/.codex/config.toml) and that the proxy/bridge app is running.";
const REFUSED_HINT = " — Model sunucusuna bağlanılamadı. Sağlayıcının kendi ayarındaki adresi (Codex için ~/.codex/config.toml içindeki openai_base_url) ve proxy/köprü uygulamasının çalıştığını kontrol edin.";

/** Provider adapters wrap each JSON line as `{ text: "<json>" }`; recover the structured message. */
function parseLine(text: string): Record<string, unknown> | undefined {
  if (!text.startsWith("{")) return undefined;
  try { return record(JSON.parse(text)); } catch { return undefined; }
}

/**
 * Turns raw provider output into one readable activity line, or undefined for protocol noise
 * (MCP startup, hooks, streaming deltas, account notices) that only clutters the activity feed.
 */
export function describeEventEntry(event: DomainEvent): StructuredActivity {
  return { ...describeEventParts(event), textEn: describeEvent(event, "en") };
}

function describeEventParts(event: DomainEvent): StructuredActivity {
  const text = describeEvent(event);
  if (event.type === "task.failed") {
    return { text, kind: "error", tool: "ERR", ...(event.error.length > 140 ? { detail: event.error.slice(0, 1200) } : {}) };
  }
  if (event.type === "task.merge.conflicted") {
    return { text, kind: "error", tool: "ERR", detail: event.conflict.paths.join("\n") };
  }
  if (event.type === "task.cross_review.recorded") {
    return { text, kind: "event", tool: "CR", target: event.review.reviewerAgentId };
  }
  if (event.type === "permission.resolved" && event.decision === "deny") {
    return { text, kind: "error", tool: "DENY", ...(event.reason ? { detail: event.reason } : {}) };
  }
  return { text, kind: "event" };
}

export function describeOutput(output: AgentOutput): string | undefined {
  return describeOutputEntry(output)?.text;
}

/** English for the fixed labels AgentMesh puts in front of agent output; the provider's own text stays as it is. */
const OUTPUT_LABELS_EN: Array<[RegExp, string]> = [
  [/^Model turu başladı$/, "Model turn started"], [/^Model turu bitti$/, "Model turn finished"],
  [/^Dosya değişikliği yapıldı$/, "Files changed"], [/^Uyarı: /, "Warning: "], [/^Sağlayıcı hatası: /, "Provider error: "],
  [/^Ajan mesajı/, "Agent message"], [/^Ajan: /, "Agent: "], [/^Komut çalıştı: /, "Command ran: "], [/^Dosya değişti: /, "Files changed: "],
  [/^Okuyor(?=:|$)/, "Reading"], [/^Düzenliyor(?=:|$)/, "Editing"], [/^Yazıyor(?=:|$)/, "Writing"],
  [/^Dosya arıyor(?=:|$)/, "Finding files"], [/^İçerik arıyor(?=:|$)/, "Searching content"], [/^Komut(?=:|$)/, "Command"],
];

/** English twin of an output line (each " · " part relabelled); undefined when nothing changes. */
export function englishOutputText(text: string): string | undefined {
  const english = text.split(" · ").map((part) => {
    const rule = OUTPUT_LABELS_EN.find(([pattern]) => pattern.test(part));
    return rule ? part.replace(rule[0], rule[1]) : part;
  }).join(" · ").replace(REFUSED_HINT, REFUSED_HINT_EN);
  return english === text ? undefined : english;
}

export function describeOutputEntry(output: AgentOutput): StructuredActivity | undefined {
  const entry = describeOutputParts(output);
  const textEn = entry && englishOutputText(entry.text);
  return entry && textEn ? { ...entry, textEn } : entry;
}

function describeOutputParts(output: AgentOutput): StructuredActivity | undefined {
  if (output.channel === "stderr") {
    const raw = String(output.data);
    return { text: clip(raw), kind: "error", tool: "ERR", ...(raw.length > 160 ? { detail: raw.slice(0, 1200) } : {}) };
  }
  const data = record(output.data);
  if (!data) return { text: clip(JSON.stringify(output.data)), kind: "text" };
  if (typeof data.text === "string") {
    const parsed = parseLine(data.text);
    return parsed ? describeMessageEntry(parsed) : { text: clip(data.text), kind: "text" };
  }
  return describeMessageEntry(data);
}

function describeMessageEntry(data: Record<string, unknown>): StructuredActivity | undefined {
  if (typeof data.method === "string") return describeRpcEntry(data.method, record(data.params) ?? {});
  if (typeof data.type === "string") return describeJsonlEntry(data);
  return undefined;
}

function describeRpcEntry(method: string, params: Record<string, unknown>): StructuredActivity | undefined {
  switch (method) {
    case "turn/started": return { text: "Model turu başladı", kind: "event" };
    case "turn/completed": return { text: "Model turu bitti", kind: "event" };
    case "warning": return typeof params.message === "string"
      ? { text: `Uyarı: ${clip(params.message, 240)}`, kind: "error", tool: "WARN" }
      : undefined;
    case "error": {
      const error = record(params.error);
      const message = typeof error?.message === "string" ? error.message : "Bilinmeyen hata";
      const details = typeof error?.additionalDetails === "string" ? error.additionalDetails : "";
      const full = details ? `${message} — ${details}` : message;
      return {
        text: `Sağlayıcı hatası: ${clip(full, 300)}${/10061|ECONNREFUSED/.test(details) ? REFUSED_HINT : ""}`,
        kind: "error",
        tool: "ERR",
        ...(full.length > 200 ? { detail: full.slice(0, 1200) } : {}),
      };
    }
    case "item/completed": return describeItemEntry(record(params.item));
    default: return undefined;
  }
}

function shortPath(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).slice(-2).join("/");
}

function describeAgentTextEntry(text: string): StructuredActivity | undefined {
  const envelope = parseLine(text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1"));
  if (envelope && "agentmeshVersion" in envelope) return undefined;
  if (envelope && "agentmeshMessageVersion" in envelope && typeof envelope.body === "string") {
    const to = typeof envelope.to === "string" && envelope.to !== "*" ? ` → ${envelope.to}` : "";
    return {
      text: `Ajan mesajı${to}: ${clip(envelope.body, 300)}`,
      kind: "text",
      tool: "MSG",
      ...(envelope.body.length > 180 ? { detail: envelope.body.slice(0, 1200) } : {}),
    };
  }
  return {
    text: `Ajan: ${clip(text)}`,
    kind: "text",
    ...(text.length > 180 ? { detail: text.slice(0, 1600) } : {}),
  };
}

function describeItemEntry(item: Record<string, unknown> | undefined): StructuredActivity | undefined {
  if (!item) return undefined;
  const text = typeof item.text === "string" ? item.text : undefined;
  if ((item.type === "agentMessage" || item.type === "agent_message") && text) return describeAgentTextEntry(text);
  const command = typeof item.command === "string" ? item.command : undefined;
  if ((item.type === "commandExecution" || item.type === "command_execution") && command) {
    return {
      text: `Komut çalıştı: ${clip(command, 200)}`,
      kind: "command",
      tool: "CMD",
      target: clip(command, 80),
      ...(command.length > 80 ? { detail: command.slice(0, 1200) } : {}),
    };
  }
  if (item.type === "fileChange" || item.type === "file_change") {
    const rawPaths = Array.isArray(item.changes) ? item.changes.map((change) => record(change)?.path)
      .filter((path): path is string => typeof path === "string") : [];
    const changes = rawPaths.map(shortPath);
    return changes.length
      ? { text: `Dosya değişti: ${clip(changes.join(", "), 240)}`, kind: "file", tool: "FILE", target: changes[0], ...(changes.length > 1 ? { detail: changes.join("\n") } : {}) }
      : { text: "Dosya değişikliği yapıldı", kind: "file", tool: "FILE" };
  }
  return undefined;
}

const TOOL_LABEL: Record<string, string> = { Read: "Okuyor", Edit: "Düzenliyor", Write: "Yazıyor", Glob: "Dosya arıyor", Grep: "İçerik arıyor", Bash: "Komut" };
const TOOL_BADGE: Record<string, string> = { Read: "READ", Edit: "EDIT", Write: "WRITE", Glob: "GLOB", Grep: "GREP", Bash: "CMD" };

function describeClaudeTurnEntry(data: Record<string, unknown>): StructuredActivity | undefined {
  const content = record(data.message)?.content;
  if (!Array.isArray(content)) return undefined;
  const lines: string[] = [];
  const details: string[] = [];
  let kind: ActivityKind = "text";
  let tool: string | undefined;
  let target: string | undefined;
  for (const block of content.map(record)) {
    if (block?.type === "text" && typeof block.text === "string" && block.text.trim()) {
      const entry = describeAgentTextEntry(block.text);
      if (entry) {
        lines.push(entry.text);
        if (entry.detail) details.push(entry.detail);
      }
    } else if (block?.type === "tool_use" && typeof block.name === "string") {
      const input = record(block.input) ?? {};
      const file = [input.file_path, input.path].find((value): value is string => typeof value === "string");
      const other = [input.pattern, input.command].find((value): value is string => typeof value === "string");
      const shortTarget = file ? shortPath(file) : other;
      lines.push(`${TOOL_LABEL[block.name] ?? block.name}${shortTarget ? `: ${clip(shortTarget, 160)}` : ""}`);
      tool = TOOL_BADGE[block.name] ?? block.name.toUpperCase().slice(0, 8);
      kind = block.name === "Bash" ? "command" : block.name === "Edit" || block.name === "Write" ? "file" : "tool";
      if (shortTarget) target = clip(shortTarget, 80);
      const rawTarget = file ?? other;
      if (rawTarget && rawTarget.length > 80) details.push(rawTarget.slice(0, 800));
    }
  }
  return lines.length ? { text: lines.join(" · "), kind, ...(tool ? { tool } : {}), ...(target ? { target } : {}), ...(details.length ? { detail: details.join("\n") } : {}) } : undefined;
}

function describeJsonlEntry(data: Record<string, unknown>): StructuredActivity | undefined {
  switch (data.type) {
    case "assistant": return describeClaudeTurnEntry(data);
    case "item.completed": return describeItemEntry(record(data.item));
    case "turn.failed": case "error": {
      const error = record(data.error);
      const message = typeof data.message === "string" ? data.message : typeof error?.message === "string" ? error.message : "Bilinmeyen hata";
      return {
        text: `Sağlayıcı hatası: ${clip(message, 300)}${/10061|ECONNREFUSED/.test(message) ? REFUSED_HINT : ""}`,
        kind: "error",
        tool: "ERR",
        ...(message.length > 200 ? { detail: message.slice(0, 1200) } : {}),
      };
    }
    default: return undefined;
  }
}

/** English for the manager-mode notes (fixed Turkish templates); the errors and feedback inside them stay as written. */
const MANAGER_NOTES_EN: Array<[RegExp, string]> = [
  [/^Yönetici: (\S+) görevi bitiremedi( \(\w+\))?; görev (\S+) ajanına devredildi$/, "Manager: $1 could not finish the task$2; handed to $3"],
  [/^Yönetici: görev başarısız oldu \(yedek ajan da bitiremedi\); karar sizde$/, "Manager: the task failed (the escalation agent could not finish it either); left to you"],
  [/^Yönetici: görev başarısız oldu; karar sizde$/, "Manager: the task failed; left to you"],
  [/^Yönetici: görev ajan çalışmadan başarısız oldu \((.*)\); ortamı düzeltip yeniden deneyin$/s, "Manager: the task failed before any agent ran ($1); fix the environment and retry"],
  [/^Yönetici: görev kabul edilmiş işle çakışıyor \((.*)\); çözüm incelemenizde bekliyor$/, "Manager: the task conflicts with accepted work ($1); waiting for you to resolve it"],
  [/^Yönetici: görev kabul edilmiş işle çakışıyor \((.*)\); çözmesi için (\S+) ajanına geri gönderildi$/, "Manager: the task conflicts with accepted work ($1); sent back to $2 to resolve"],
  [/^Yönetici çakışmayı ajana devredemedi: (.*)$/s, "Manager could not hand the conflict to the agent: $1"],
  [/^Yönetici sonucu okuyamadı: (.*); görev incelemenizde bekliyor$/s, "Manager could not read the result: $1; waiting for your review"],
  [/^Yönetici incelemesi yapılamadı: (.*)$/s, "Manager review failed: $1"],
  [/^Yönetici kabul etti; terminal sekmeleri açık olduğu için birleştirilmedi\. Terminalleri kapatıp yöneticiye yeniden inceletin\.$/, "Manager accepted; not merged because terminal tabs are open. Close them and ask the manager again."],
  [/^Yönetici kabul etti ama inceleme onaylanabilir durumda değil; karar sizde$/, "Manager accepted, but the review cannot be approved; left to you"],
  [/^Yönetici kabul etti ama kabul edilmiş işle çakışıyor \((.*)\); çözüm incelemenizde bekliyor$/, "Manager accepted, but it conflicts with accepted work ($1); waiting for you to resolve it"],
  [/^Yönetici kabul etti ama birleştirilemedi: (.*)$/s, "Manager accepted, but it could not be merged: $1"],
  [/^Yönetici kabul etti \((\d+) düzeltme turu\)$/, "Manager accepted ($1 round(s) of changes)"],
  [/^Yönetici düzeltme istedi \(tur (\d+)\/(\d+)\): (.*)$/s, "Manager asked for changes (round $1/$2): $3"],
  [/^Yönetici: (\d+) turda kabul edilmedi; görev (\S+) ajanına devredildi$/, "Manager: not accepted in $1 rounds; handed to $2"],
  [/^Yönetici karar veremedi \((.*)\); görev incelemenizde bekliyor$/s, "Manager could not decide ($1); waiting for your review"],
  [/^Yönetici durdu: (.*)$/s, "Manager stopped: $1"],
  [/^Yönetici durduruldu$/, "Manager stopped"],
  [/^Yönetici sonraki turu başlatamadı: (.*)$/s, "Manager could not start the next run: $1"],
  [/^Yönetici: tüm görevler kabul edildi\. Sonuç entegrasyon dalında; projeye uygulamak size kalmış\.$/, "Manager: all tasks accepted. The result is on the integration branch; applying it to the project is up to you."],
  [/^Projeye uygulanamadı: (.*)$/s, "Could not apply to the project: $1"],
  [/^Yönetici yanıt vermedi, yeniden soruluyor: (.*)$/s, "Manager did not answer, asking again: $1"],
  [/^Yönetici final kontrolü yapılamadı: (.*)$/s, "Manager final check failed: $1"],
  [/^Yönetici final raporu okunamadı$/, "Manager final report could not be read"],
  [/^Yönetici final raporu: iş tamam\. ?(.*)$/s, "Manager final report: job done. $1"],
  [/^Ek görev eklenemedi \((.*?)\): (.*)$/s, "Could not add a follow-up task ($1): $2"],
  [/^Yönetici final kontrolü: eksikler var, (\d+) ek görev açıldı \((.*)\)$/, "Manager final check: work is missing, $1 follow-up task(s) opened ($2)"],
  [/^Ek görevler başlatılamadı: (.*)$/s, "Could not start the follow-up tasks: $1"],
];

/** English twin of a manager note; undefined for a text no template matches. */
export function englishManagerNote(text: string): string | undefined {
  const rule = MANAGER_NOTES_EN.find(([pattern]) => pattern.test(text));
  return rule ? text.replace(rule[0], rule[1]).trimEnd() : undefined;
}
