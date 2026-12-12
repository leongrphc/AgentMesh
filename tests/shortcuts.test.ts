import test from "node:test";
import assert from "node:assert/strict";
import { matchShortcut, SHORTCUTS, shortcutKeys, stepIndex } from "../desktop/shortcuts.js";

const key = (k: string, mods: Partial<{ ctrl: boolean; meta: boolean; shift: boolean; alt: boolean }> = {}) =>
  ({ key: k, ctrlKey: !!mods.ctrl, metaKey: !!mods.meta, shiftKey: !!mods.shift, altKey: !!mods.alt });

test("key events map to shortcuts; Ctrl and Cmd are the same", () => {
  assert.equal(matchShortcut(key("k", { ctrl: true }), false), "palette");
  assert.equal(matchShortcut(key("K", { meta: true }), true), "palette", "modifier shortcuts work while typing");
  assert.equal(matchShortcut(key("p", { ctrl: true }), false), "files");
  assert.equal(matchShortcut(key("n", { ctrl: true }), false), "newTask");
  assert.equal(matchShortcut(key("b", { ctrl: true }), false), "sidebar");
  assert.equal(matchShortcut(key("j", { ctrl: true }), false), "terminal");
  assert.equal(matchShortcut(key("F", { ctrl: true, shift: true }), false), "search");
  assert.equal(matchShortcut(key("k", { ctrl: true, shift: true }), false), undefined);
  assert.equal(matchShortcut(key("k", { ctrl: true, alt: true }), false), undefined);
  assert.equal(matchShortcut(key("k"), false), undefined);
});

test("? opens help only outside text fields", () => {
  assert.equal(matchShortcut(key("?", { shift: true }), false), "help");
  assert.equal(matchShortcut(key("?", { shift: true }), true), undefined);
});

test("every shortcut has keys and a label; mac shows ⌘", () => {
  for (const item of SHORTCUTS) assert.ok(item.keys.length && item.label, item.id);
  assert.deepEqual(shortcutKeys("search", false), ["Ctrl", "Shift", "F"]);
  assert.deepEqual(shortcutKeys("search", true), ["⌘", "⇧", "F"]);
  assert.equal(new Set(SHORTCUTS.map((item) => item.keys.join("+"))).size, SHORTCUTS.length, "no two shortcuts share keys");
});

test("task list arrows step without wrapping; Home/End jump; other keys do nothing", () => {
  assert.equal(stepIndex(3, 0, "ArrowDown"), 1);
  assert.equal(stepIndex(3, 2, "ArrowDown"), undefined, "stays on the last row");
  assert.equal(stepIndex(3, 1, "ArrowUp"), 0);
  assert.equal(stepIndex(3, 0, "ArrowUp"), undefined, "stays on the first row");
  assert.equal(stepIndex(3, -1, "ArrowDown"), 0, "from outside the rows down goes to the first");
  assert.equal(stepIndex(3, -1, "ArrowUp"), 2, "and up to the last");
  assert.equal(stepIndex(3, 1, "Home"), 0);
  assert.equal(stepIndex(3, 1, "End"), 2);
  assert.equal(stepIndex(3, 2, "End"), undefined);
  assert.equal(stepIndex(0, -1, "ArrowDown"), undefined);
  assert.equal(stepIndex(3, 1, "Enter"), undefined);
});
