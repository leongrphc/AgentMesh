import * as monaco from "monaco-editor/editor/editor.api.js";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import "monaco-editor/languages/definitions/typescript/register.js";
import "monaco-editor/languages/definitions/javascript/register.js";
import "monaco-editor/languages/definitions/css/register.js";
import "monaco-editor/languages/definitions/html/register.js";
import "monaco-editor/languages/definitions/markdown/register.js";
import { clampFontSize, isLightThemeActive } from "./preferences.js";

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
const activeTheme = () => isLightThemeActive() ? "agentmesh-light" : "agentmesh-dark";
const editorFontSize = () => clampFontSize(Number.parseInt(document.documentElement.style.getPropertyValue("--editor-font-size"), 10) || 13);

const liveEditors = new Set<monaco.editor.IStandaloneCodeEditor | monaco.editor.IStandaloneDiffEditor>();
function syncMonacoPrefs() {
  monaco.editor.setTheme(activeTheme());
  const fontSize = editorFontSize();
  const lineHeight = Math.round(fontSize * 1.54);
  for (const instance of liveEditors) instance.updateOptions({ fontSize, lineHeight });
}
lightMedia.addEventListener("change", syncMonacoPrefs);
window.addEventListener("agentmesh:prefs-changed", syncMonacoPrefs);

const MONO_FONT = '"Cascadia Code", "JetBrains Mono", Consolas, monospace';

export function createEditor(host: HTMLElement) {
  const fontSize = editorFontSize();
  const editor = monaco.editor.create(host, { model: null, theme: activeTheme(),
    readOnly: true, automaticLayout: true, minimap: { enabled: false }, fontSize, lineHeight: Math.round(fontSize * 1.54),
    fontFamily: MONO_FONT, scrollBeyondLastLine: false, padding: { top: 12, bottom: 12 },
    renderLineHighlight: "line", cursorBlinking: "smooth",
    unicodeHighlight: { ambiguousCharacters: false }, ariaLabel: "Görev dosyası editörü" });
  liveEditors.add(editor);
  editor.onDidDispose(() => { liveEditors.delete(editor); });
  return editor;
}
export const createModel = monaco.editor.createModel;

/** Read-only side-by-side diff of two texts; the language is taken from the file name. */
export function createDiff(
  host: HTMLElement,
  path: string,
  original: string,
  modified: string,
  onSelectLine?: (line: number) => void,
) {
  const fontSize = editorFontSize();
  const editor = monaco.editor.createDiffEditor(host, { theme: activeTheme(), readOnly: true, originalEditable: false,
    automaticLayout: true, minimap: { enabled: false }, fontSize, lineHeight: Math.round(fontSize * 1.54), fontFamily: MONO_FONT,
    padding: { top: 10, bottom: 10 }, renderLineHighlight: "line",
    scrollBeyondLastLine: false, renderSideBySide: true, ignoreTrimWhitespace: false, ariaLabel: `${path} değişiklikleri` });
  liveEditors.add(editor);
  const uri = (side: string) => monaco.Uri.parse(`agentmesh-diff://${side}/${encodeURI(path)}`);
  const originalModel = monaco.editor.createModel(original, undefined, uri("before"));
  const modifiedModel = monaco.editor.createModel(modified, undefined, uri("after"));
  editor.setModel({ original: originalModel, modified: modifiedModel });
  const clickSub = onSelectLine
    ? editor.getModifiedEditor().onMouseDown((event) => {
      const line = event.target.position?.lineNumber;
      const t = event.target.type;
      if (!line) return;
      if (
        t === monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
        || t === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN
        || event.event.altKey
      ) {
        onSelectLine(line);
      }
    })
    : undefined;
  return () => { clickSub?.dispose(); liveEditors.delete(editor); editor.dispose(); originalModel.dispose(); modifiedModel.dispose(); };
}
