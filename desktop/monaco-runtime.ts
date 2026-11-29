import * as monaco from "monaco-editor/editor/editor.api.js";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import "monaco-editor/languages/definitions/typescript/register.js";
import "monaco-editor/languages/definitions/javascript/register.js";
import "monaco-editor/languages/definitions/css/register.js";
import "monaco-editor/languages/definitions/html/register.js";
import "monaco-editor/languages/definitions/markdown/register.js";

// Kept behind the first file/draft boundary. All assets remain local.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

monaco.editor.defineTheme("agentmesh-dark", { base: "vs-dark", inherit: true, rules: [], colors: {
  "editor.background": "#0c0d0f",
  "editor.foreground": "#efeee9",
  "editorLineNumber.foreground": "#48484f",
  "editorLineNumber.activeForeground": "#d97757",
  "editor.lineHighlightBackground": "#16181d",
  "editorCursor.foreground": "#d97757",
  "editor.selectionBackground": "#d9775730",
  "diffEditor.insertedTextBackground": "#5fb88228",
  "diffEditor.removedTextBackground": "#e0635a28",
  "diffEditor.insertedLineBackground": "#5fb88214",
  "diffEditor.removedLineBackground": "#e0635a14",
} });

monaco.editor.defineTheme("agentmesh-light", { base: "vs", inherit: true, rules: [], colors: {
  "editor.background": "#fdfcf9",
  "editor.foreground": "#1a1917",
  "editorLineNumber.foreground": "#9e998e",
  "editorLineNumber.activeForeground": "#c25735",
  "editor.lineHighlightBackground": "#f1eee6",
  "editorCursor.foreground": "#c25735",
  "editor.selectionBackground": "#c2573528",
  "diffEditor.insertedTextBackground": "#1f7a4924",
  "diffEditor.removedTextBackground": "#bf362c24",
  "diffEditor.insertedLineBackground": "#1f7a4912",
  "diffEditor.removedLineBackground": "#bf362c12",
} });

const lightMedia = window.matchMedia("(prefers-color-scheme: light)");
const activeTheme = () => lightMedia.matches ? "agentmesh-light" : "agentmesh-dark";
lightMedia.addEventListener("change", () => monaco.editor.setTheme(activeTheme()));

const MONO_FONT = '"Cascadia Code", "JetBrains Mono", Consolas, monospace';

export function createEditor(host: HTMLElement) {
  return monaco.editor.create(host, { model: null, theme: activeTheme(),
    readOnly: true, automaticLayout: true, minimap: { enabled: false }, fontSize: 12.5, lineHeight: 20,
    fontFamily: MONO_FONT, scrollBeyondLastLine: false, padding: { top: 12, bottom: 12 },
    renderLineHighlight: "line", cursorBlinking: "smooth",
    unicodeHighlight: { ambiguousCharacters: false }, ariaLabel: "Görev dosyası editörü" });
}
export const createModel = monaco.editor.createModel;

/** Read-only side-by-side diff of two texts; the language is taken from the file name. */
export function createDiff(host: HTMLElement, path: string, original: string, modified: string) {
  const editor = monaco.editor.createDiffEditor(host, { theme: activeTheme(), readOnly: true, originalEditable: false,
    automaticLayout: true, minimap: { enabled: false }, fontSize: 12.5, lineHeight: 20, fontFamily: MONO_FONT,
    padding: { top: 10, bottom: 10 }, renderLineHighlight: "line",
    scrollBeyondLastLine: false, renderSideBySide: true, ignoreTrimWhitespace: false, ariaLabel: `${path} değişiklikleri` });
  const uri = (side: string) => monaco.Uri.parse(`agentmesh-diff://${side}/${encodeURI(path)}`);
  const originalModel = monaco.editor.createModel(original, undefined, uri("before"));
  const modifiedModel = monaco.editor.createModel(modified, undefined, uri("after"));
  editor.setModel({ original: originalModel, modified: modifiedModel });
  return () => { editor.dispose(); originalModel.dispose(); modifiedModel.dispose(); };
}
