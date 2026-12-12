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

test("realistic provider messages from each CLI", () => {
  const cases: Array<[string, string | undefined]> = [
    // Codex
    ["You've hit your usage limit. Upgrade to Pro (https://openai.com/chatgpt/pricing) or try again in 2 hours.", "quota"],
    ["stream error: exceeded retry limit, last status: 429 Too Many Requests", "quota"],
    ["stream disconnected before completion: error sending request for url (https://chatgpt.com/backend-api/codex/responses)", "network"],
    // Claude Code
    ["Credit balance is too low", "quota"],
    ["API Error: 529 {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"Overloaded\"}}", "quota"],
    ["Invalid API key · Please run /login", "auth"],
    ["OAuth token has expired. Please obtain a new token or refresh your existing token.", "auth"],
    // GitHub Copilot
    ["Error: No authentication information found.", "auth"],
    ["You have exceeded your premium request allowance.", "quota"],
    // OpenCode / Antigravity (Gemini)
    ["ProviderAuthError: Provider anthropic is not authenticated", "auth"],
    ["[429] RESOURCE_EXHAUSTED: Quota exceeded for metric generate_content_requests", "quota"],
    ["connect ECONNREFUSED 127.0.0.1:4096", "network"],
    ["getaddrinfo ENOTFOUND api.anthropic.com", "network"],
    ["connect ETIMEDOUT 104.18.32.47:443", "network"],
    // Missing CLI on Windows shells
    ["The term 'opencode' is not recognized as the name of a cmdlet, function, script file, or operable program.", "missing_cli"],
    ["Error: spawn codex.cmd ENOENT", "missing_cli"],
  ];
  for (const [text, expected] of cases) assert.equal(kind(text), expected, text);
});

test("ordinary task output that merely mentions limits, quotas or files is not misread", () => {
  const cases = [
    "ENOENT: no such file or directory, open 'D:\\repo\\src\\config.json'",
    "Tests failed: src/quota.test.ts > applies the monthly quota to invoices",
    "Error: Cannot find module './rate-limiter.js'",
    "Refactor: extract the rate-limiting middleware",
    "AssertionError: expected timeoutMs to be 3000",
    "TypeError: Cannot read properties of undefined (reading 'limit')",
  ];
  for (const text of cases) assert.equal(kind(text), undefined, text);
});
