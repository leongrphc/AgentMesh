import test from "node:test";
import assert from "node:assert/strict";
import { DICTIONARY } from "../desktop/i18n.js";

const TURKISH = /[ğüşıöçĞÜŞİÖÇ]/;
/** Language names stay in their own language in the picker. Keys and empty texts: preferences-i18n.test.ts. */
const AUTONYMS = new Set(["prefs.localeTr"]);
const placeholders = (text: string) => (text.match(/\{[a-zA-Z]+\}/g) ?? []).sort();

test("desktop UI: English texts carry no Turkish letters", () => {
  assert.deepEqual(Object.entries(DICTIONARY.en).filter(([key, text]) => !AUTONYMS.has(key) && TURKISH.test(text)), []);
});

test("desktop UI: every translation keeps the same placeholders", () => {
  const broken = Object.keys(DICTIONARY.tr).filter((key) => {
    const k = key as keyof typeof DICTIONARY.tr;
    return placeholders(DICTIONARY.tr[k]).join() !== placeholders(DICTIONARY.en[k]).join();
  });
  assert.deepEqual(broken, []);
});
