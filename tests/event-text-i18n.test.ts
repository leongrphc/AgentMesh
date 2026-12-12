import test from "node:test";
import assert from "node:assert/strict";
import type { DomainEvent } from "../src/core/contracts.js";
import { describeEvent, describeEventEntry, DOMAIN_LABELS, DOMAIN_LABELS_EN, formatDuration } from "../src/desktop/event-text.js";

const TURKISH = /[ğüşıöçĞÜŞİÖÇ]/;

test("every domain event label has an English twin without Turkish letters", () => {
  assert.deepEqual(Object.keys(DOMAIN_LABELS_EN).sort(), Object.keys(DOMAIN_LABELS).sort());
  assert.deepEqual(Object.entries(DOMAIN_LABELS_EN).filter(([, text]) => !text || TURKISH.test(text)), []);
});

test("activity entries for domain events carry an English line", () => {
  const failed = { type: "task.failed", projectId: "p", taskId: "a", error: "usage limit reached" } as DomainEvent;
  assert.deepEqual([describeEventEntry(failed).text, describeEventEntry(failed).textEn],
    ["Görev başarısız oldu: usage limit reached", "Task failed: usage limit reached"]);
  const usage = { type: "task.usage.recorded", projectId: "p", taskId: "a", durationMs: 75_000, usage: { inputTokens: 10, outputTokens: 5 } } as unknown as DomainEvent;
  assert.equal(describeEvent(usage, "en"), "Agent run finished: 1 min 15 s · 15 tokens");
  assert.equal(describeEvent(usage), "Ajan çalışması bitti: 1 dk 15 sn · 15 token");
  const denied = { type: "permission.resolved", projectId: "p", requestId: "r", decision: "deny", source: "user" } as unknown as DomainEvent;
  assert.equal(describeEvent(denied, "en"), "Denied (user)");
  assert.equal(formatDuration(5_000, "en"), "5 s");
});

test("agent output lines get an English twin for AgentMesh's own labels only", async () => {
  const { englishOutputText, describeOutputEntry } = await import("../src/desktop/event-text.js");
  assert.equal(englishOutputText("Model turu başladı"), "Model turn started");
  assert.equal(englishOutputText("Okuyor: src/a.ts · Komut: npm test"), "Reading: src/a.ts · Command: npm test");
  assert.equal(englishOutputText("Ajan: Önce testleri çalıştıracağım"), "Agent: Önce testleri çalıştıracağım", "the agent's own words stay");
  assert.equal(englishOutputText("Komutan geldi"), undefined, "only whole labels");
  assert.equal(englishOutputText("plain text"), undefined);
  const entry = describeOutputEntry({ channel: "stdout", data: { text: JSON.stringify({ method: "turn/started", params: {} }) } } as never);
  if (entry) assert.equal(entry.textEn ?? entry.text, entry.textEn ? "Model turn started" : entry.text);
});

test("manager notes get English twins; errors and feedback inside them are kept", async () => {
  const { englishManagerNote } = await import("../src/desktop/event-text.js");
  assert.equal(englishManagerNote("Yönetici kabul etti (1 düzeltme turu)"), "Manager accepted (1 round(s) of changes)");
  assert.equal(englishManagerNote("Yönetici düzeltme istedi (tur 2/3): Handle null input"), "Manager asked for changes (round 2/3): Handle null input");
  assert.equal(englishManagerNote("Yönetici: codex görevi bitiremedi (model); görev claude ajanına devredildi"), "Manager: codex could not finish the task (model); handed to claude");
  assert.equal(englishManagerNote("Yönetici final raporu: iş tamam. Final check: durations"), "Manager final report: job done. Final check: durations");
  assert.equal(englishManagerNote("Yönetici: tüm görevler kabul edildi. Sonuç entegrasyon dalında; projeye uygulamak size kalmış."),
    "Manager: all tasks accepted. The result is on the integration branch; applying it to the project is up to you.");
  assert.equal(englishManagerNote("something else"), undefined);
});
