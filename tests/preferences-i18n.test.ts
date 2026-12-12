import test from "node:test";
import assert from "node:assert/strict";
import { DICTIONARY, t } from "../desktop/i18n.js";
import { clampFontSize, DEFAULT_PREFS, normalizePreferences } from "../desktop/preferences.js";

test("i18n dictionaries share exact keys across Turkish and English", () => {
  const trKeys = Object.keys(DICTIONARY.tr).sort();
  const enKeys = Object.keys(DICTIONARY.en).sort();
  assert.deepEqual(enKeys, trKeys);
  for (const key of trKeys) {
    assert.ok(DICTIONARY.tr[key as keyof typeof DICTIONARY.tr].trim().length > 0);
    assert.ok(DICTIONARY.en[key as keyof typeof DICTIONARY.en].trim().length > 0);
  }
  assert.equal(t("tr", "nav.tasks"), "Görevler");
  assert.equal(t("en", "nav.tasks"), "Tasks");
});

test("preferences normalization clamps font size and falls back safely", () => {
  assert.deepEqual(normalizePreferences(null), DEFAULT_PREFS);
  assert.equal(clampFontSize(4), 11);
  assert.equal(clampFontSize(42), 18);
  assert.equal(clampFontSize("bad"), 13);
  assert.deepEqual(
    normalizePreferences({ theme: "light", fontSize: 16, locale: "en", notifications: false }),
    { theme: "light", fontSize: 16, locale: "en", notifications: false },
  );
  assert.deepEqual(
    normalizePreferences({ theme: "purple", fontSize: 99, locale: "de", notifications: "yes" }),
    { theme: "system", fontSize: 18, locale: "tr", notifications: true },
  );
});
