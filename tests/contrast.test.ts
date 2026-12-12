import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** WCAG 2 contrast ratio of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

test("text tokens meet WCAG AA (4.5:1) on every background, in every theme block", () => {
  const css = readFileSync(new URL("../desktop/styles/tokens.css", import.meta.url), "utf8");
  const blocks = css.split("}").filter((block) => /--bg-app:\s*#/.test(block) && /--text-3:\s*#/.test(block));
  assert.ok(blocks.length >= 2, "dark and light theme blocks found");
  for (const block of blocks) {
    const value = (name: string) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1];
    const backgrounds = ["bg-app", "bg-sidebar", "bg-surface", "bg-raised"].map(value).filter((item): item is string => !!item);
    for (const name of ["text", "text-2", "text-3", "accent-text", "ok", "warn", "danger"]) {
      const color = value(name);
      if (!color) continue;
      for (const bg of backgrounds) {
        const ratio = contrast(color, bg);
        assert.ok(ratio >= 4.5, `--${name} ${color} on ${bg}: ${ratio.toFixed(2)}`);
      }
    }
  }
});
