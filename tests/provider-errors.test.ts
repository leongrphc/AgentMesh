import test from "node:test";
import assert from "node:assert/strict";
import { classifyProviderError, loginCommand } from "../src/core/provider-errors.js";

const kind = (text: string, provider?: string) => classifyProviderError(text, provider)?.kind;

test("classifies common provider failures", () => {
  assert.equal(kind("spawn claude ENOENT"), "missing_cli");
  assert.equal(kind("'codex' is not recognized as an internal or external command"), "missing_cli");
  assert.equal(kind("claude CLI açılamadı; kurulumu ve PATH ayarını kontrol edin."), "missing_cli");
  assert.equal(kind("Error: Not logged in · Please run /login"), "auth");
  assert.equal(kind("API Error: 401 {\"type\":\"authentication_error\"}"), "auth");
  assert.equal(kind("Invalid API key · Fix external API key"), "auth");
  assert.equal(kind("Codex CLI hesabına giriş gerekli."), "auth");
  assert.equal(kind("Claude AI usage limit reached|1765500000"), "quota");
  assert.equal(kind("API Error: 429 Too Many Requests"), "quota");
  assert.equal(kind("You exceeded your current quota (insufficient_quota)"), "quota");
  assert.equal(kind("rate_limit_error: Number of request tokens has exceeded your per-minute rate limit"), "quota");
  assert.equal(kind("Görev zaman aşımına uğradı (900 sn)"), "timeout");
  assert.equal(kind("Request timed out after 60000ms"), "timeout");
  assert.equal(kind("connect ECONNREFUSED 127.0.0.1:8080"), "network");
  assert.equal(kind("stream disconnected: os error 10061"), "network");
  assert.equal(kind("TypeError: fetch failed"), "network");
});

test("unknown or empty errors give no hint; plain numbers are not mistaken for HTTP codes", () => {
  assert.equal(classifyProviderError(undefined), undefined);
  assert.equal(classifyProviderError("  "), undefined);
  assert.equal(kind("Tests failed: expected 3 but got 4"), undefined);
  assert.equal(kind("Line 401 has a syntax error in parser.ts"), undefined);
  assert.equal(kind("merged 429 lines"), undefined);
});

test("hints name the provider and its login command", () => {
  const auth = classifyProviderError("Not logged in", "claude")!;
  assert.equal(auth.command, "claude auth login");
  assert.match(auth.hint, /Claude Code/);
  assert.match(auth.hint, /claude auth login/);
  assert.match(classifyProviderError("usage limit reached", "codex")!.hint, /Codex.*başka bir ajana/);
  assert.equal(loginCommand("codex"), "codex login");
  assert.equal(loginCommand("mock"), undefined);
  assert.equal(classifyProviderError("Not logged in", "mock")!.command, undefined);
});

test("CLI hint follows the language", async () => {
  const { setLang, T } = await import("../src/harness/messages.js");
  const advice = classifyProviderError("Not logged in", "claude")!;
  setLang("en");
  assert.match(T.errorHint(advice, "claude"), /^Claude Code is not logged in.*claude auth login/);
  assert.match(T.errorHint(classifyProviderError("usage limit reached")!, undefined), /^The agent hit its usage/);
  setLang("tr");
  assert.equal(T.errorHint(advice, "claude"), advice.hint);
});
