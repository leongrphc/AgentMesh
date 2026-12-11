/** Every global keyboard shortcut, once: the key handler, the palette badges and the help dialog read this. */

export type ShortcutId = "palette" | "files" | "newTask" | "search" | "sidebar" | "terminal" | "help";

export interface Shortcut { id: ShortcutId; keys: string[]; label: string; group: "Genel" | "Görünüm" | "Görevler" }

export const SHORTCUTS: Shortcut[] = [
  { id: "palette", keys: ["Ctrl", "K"], label: "Komut paleti", group: "Genel" },
  { id: "files", keys: ["Ctrl", "P"], label: "Dosya aç", group: "Genel" },
  { id: "search", keys: ["Ctrl", "Shift", "F"], label: "Çalışma alanında ara", group: "Genel" },
  { id: "help", keys: ["?"], label: "Klavye kısayolları", group: "Genel" },
  { id: "newTask", keys: ["Ctrl", "N"], label: "Yeni görev", group: "Görevler" },
  { id: "sidebar", keys: ["Ctrl", "B"], label: "Kenar çubuğunu aç/kapat", group: "Görünüm" },
  { id: "terminal", keys: ["Ctrl", "J"], label: "Terminali aç/kapat", group: "Görünüm" },
];

/** Keys of a shortcut, e.g. ["Ctrl", "K"]; on macOS Ctrl reads as ⌘ (the handler accepts both). */
export function shortcutKeys(id: ShortcutId, mac = isMac()): string[] {
  const keys = SHORTCUTS.find((item) => item.id === id)?.keys ?? [];
  return mac ? keys.map((key) => key === "Ctrl" ? "⌘" : key === "Shift" ? "⇧" : key) : keys;
}

function isMac() {
  return typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
}

/** Which shortcut a key event means, or undefined. `?` only counts outside text fields and editors. */
export function matchShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }, typing: boolean): ShortcutId | undefined {
  if (event.altKey) return undefined;
  const mod = event.ctrlKey || event.metaKey;
  if (!mod) return event.key === "?" && !typing ? "help" : undefined;
  const key = event.key.toLowerCase();
  if (event.shiftKey) return key === "f" ? "search" : undefined;
  return ({ k: "palette", p: "files", n: "newTask", b: "sidebar", j: "terminal" } as Record<string, ShortcutId>)[key];
}

/** True when focus is somewhere the user types: inputs, text areas, Monaco, xterm, contenteditable. */
export function isTyping(target: EventTarget | null): boolean {
  const element = target as (HTMLElement & { isContentEditable?: boolean }) | null;
  if (!element || typeof element.closest !== "function") return false;
  return !!element.isContentEditable || !!element.closest("input, textarea, select, .monaco-editor, .xterm");
}
