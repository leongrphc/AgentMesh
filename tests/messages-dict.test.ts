import test from "node:test";
import assert from "node:assert/strict";
import { dictionary, type Lang } from "../src/harness/messages.js";

const TURKISH = /[ğüşıöçĞÜŞİÖÇ]/;
const paint = (text: string) => text;

/** Every text the dictionary can produce: strings, nested groups, and functions called with sample arguments. */
function texts(value: unknown, path: string, out: Array<[string, string]>) {
  if (typeof value === "string") { out.push([path, value]); return; }
  if (typeof value === "function") {
    const arity = Math.max(value.length, 1);
    for (const sample of ["x", 2, { bold: paint, dim: paint }]) {
      let result: unknown;
      try { result = (value as (...args: unknown[]) => unknown)(...Array.from({ length: arity }, () => sample)); } catch { continue; }
      texts(result, `${path}()`, out);
    }
    return;
  }
  if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) texts(item, `${path}.${key}`, out);
}

const collect = (lang: Lang) => { const out: Array<[string, string]> = []; texts(dictionary(lang), lang, out); return out; };

test("English CLI texts carry no Turkish letters", () => {
  const en = collect("en");
  assert.ok(en.length > 100, `collected ${en.length} English texts`);
  assert.deepEqual(en.filter(([, text]) => TURKISH.test(text)), []);
});

test("no CLI text is empty in either language", () => {
  for (const lang of ["tr", "en"] as const) assert.deepEqual(collect(lang).filter(([, text]) => !text.trim()), [], lang);
});

test("both languages have the same keys", () => {
  const keys = (lang: Lang) => Object.keys(dictionary(lang)).sort();
  assert.deepEqual(keys("en"), keys("tr"));
});
