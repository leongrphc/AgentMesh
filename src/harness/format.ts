/** Terminal output helpers for the agentmesh CLI: quiet colors, aligned columns, no dependencies. */
import type { TaskStatus } from "../core/contracts.js";
import { T } from "./messages.js";

const enabled = () => !process.env.NO_COLOR && process.env.FORCE_COLOR !== "0" && (!!process.env.FORCE_COLOR || !!process.stdout.isTTY);
let colorOn = enabled();
export function setColor(on: boolean) { colorOn = on; }

const wrap = (open: number, close: number) => (text: string | number) => colorOn ? `\x1b[${open}m${text}\x1b[${close}m` : String(text);
export const c = {
  bold: wrap(1, 22), dim: wrap(2, 22), italic: wrap(3, 23),
  red: wrap(31, 39), green: wrap(32, 39), yellow: wrap(33, 39), blue: wrap(34, 39), magenta: wrap(35, 39), cyan: wrap(36, 39), gray: wrap(90, 39),
  accent: (text: string | number) => colorOn ? `\x1b[38;2;122;118;255m${text}\x1b[39m` : String(text),
};

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;
export const visibleLength = (text: string) => [...text.replace(ANSI, "")].length;
export const pad = (text: string, width: number) => text + " ".repeat(Math.max(0, width - visibleLength(text)));
export function truncate(text: string, width: number) {
  const chars = [...text];
  return chars.length > width ? `${chars.slice(0, Math.max(0, width - 1)).join("")}…` : text;
}

/** Rows of cells padded to the widest cell in each column. */
export function table(rows: string[][], indent = "  ", gap = "  "): string {
  if (!rows.length) return "";
  const widths = rows[0]!.map((_, index) => Math.max(...rows.map((row) => visibleLength(row[index] ?? ""))));
  return rows.map((row) => indent + row.map((cell, index) => index === row.length - 1 ? cell : pad(cell, widths[index]!)).join(gap).trimEnd()).join("\n");
}

/** Every task status, in display order; labels come from the message dictionary. */
export const STATUSES: TaskStatus[] = ["pending", "running", "completed", "failed", "blocked", "pending_review", "cancelled", "needs_review"];

const GLYPH: Record<TaskStatus, string> = {
  pending: "○", running: "◐", completed: "●", failed: "✕", blocked: "⊘", pending_review: "◆", cancelled: "–", needs_review: "!",
};

export function statusBadge(status: TaskStatus): string {
  const paint = status === "completed" ? c.green : status === "running" ? c.blue : status === "pending_review" ? c.accent
    : status === "failed" || status === "blocked" || status === "needs_review" ? c.red : c.gray;
  return `${paint(GLYPH[status])} ${paint(T.status[status])}`;
}

export const TASK_GROUPS: Array<{ key: keyof typeof T.groups; statuses: TaskStatus[] }> = [
  { key: "attention", statuses: ["failed", "blocked", "needs_review"] },
  { key: "review", statuses: ["pending_review"] },
  { key: "running", statuses: ["running"] },
  { key: "pending", statuses: ["pending"] },
  { key: "completed", statuses: ["completed"] },
  { key: "cancelled", statuses: ["cancelled"] },
];

export function time(at: string | Date) {
  const date = typeof at === "string" ? new Date(at) : at;
  return date.toLocaleTimeString(T.locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function duration(ms: number) {
  if (ms < 1000) return T.ms(ms);
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? T.sec(seconds) : T.minSec(Math.floor(seconds / 60), seconds % 60);
}

/** Colors a unified diff line by line. */
export function colorDiff(diff: string): string {
  return diff.split("\n").map((line) =>
    line.startsWith("+++") || line.startsWith("---") ? c.bold(line)
      : line.startsWith("@@") ? c.cyan(line)
      : line.startsWith("+") ? c.green(line)
      : line.startsWith("-") ? c.red(line)
      : line.startsWith("diff ") || line.startsWith("index ") ? c.dim(line)
      : line).join("\n");
}
