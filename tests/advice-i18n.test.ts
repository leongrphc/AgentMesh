import test from "node:test";
import assert from "node:assert/strict";
import { classifyProviderError, providerName } from "../src/core/provider-errors.js";
import { t } from "../desktop/i18n.js";

const samples = { missing_cli: "spawn claude ENOENT", auth: "Not logged in", quota: "usage limit reached", timeout: "Request timed out", network: "fetch failed" } as const;

test("desktop advice text exists in both languages and the Turkish text matches the core hint", () => {
  for (const [kind, error] of Object.entries(samples)) {
    const advice = classifyProviderError(error, "claude")!;
    assert.equal(advice.kind, kind);
    const fill = (locale: "tr" | "en") => t(locale, `advice.${advice.kind}`)
      .replace("{name}", providerName("claude")!).replace("{command}", advice.command ? `: ${advice.command}` : "");
    assert.equal(fill("tr"), advice.hint, `${kind}: desktop and CLI say the same in Turkish`);
    assert.notEqual(fill("en"), fill("tr"), `${kind}: English differs`);
    assert.doesNotMatch(fill("en"), /[ğışçöü]/i, `${kind}: English has no Turkish text`);
  }
});
