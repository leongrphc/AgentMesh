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
  "editor.background": "#0f0f13",
  "editor.foreground": "#ececef",
  "editorLineNumber.foreground": "#3f3f48",
  "editorLineNumber.activeForeground": "#a3a3ad",
  "editor.lineHighlightBackground": "#16161c",
  "editor.lineHighlightBorder": "#00000000",
  "editorCursor.foreground": "#7a76ff",
  "editor.selectionBackground": "#7a76ff38",
  "editor.inactiveSelectionBackground": "#7a76ff1f",
  "editorIndentGuide.background1": "#ffffff0d",
  "editorGutter.background": "#0f0f13",
  "editorWidget.background": "#1b1b21",
  "editorWidget.border": "#ffffff1c",
  "scrollbarSlider.background": "#ffffff14",
  "scrollbarSlider.hoverBackground": "#ffffff24",
  "diffEditor.insertedTextBackground": "#4cc38a26",
  "diffEditor.removedTextBackground": "#ef6b6b26",
  "diffEditor.insertedLineBackground": "#4cc38a12",
  "diffEditor.removedLineBackground": "#ef6b6b12",
} });

monaco.editor.defineTheme("agentmesh-light", { base: "vs", inherit: true, rules: [], colors: {
  "editor.background": "#ffffff",
  "editor.foreground": "#18181d",
  "editorLineNumber.foreground": "#c2c2ca",
  "editorLineNumber.activeForeground": "#55555f",
  "editor.lineHighlightBackground": "#f6f6f8",
  "editor.lineHighlightBorder": "#00000000",
  "editorCursor.foreground": "#5e5ae6",
  "editor.selectionBackground": "#5e5ae62e",
  "editorWidget.background": "#ffffff",
  "editorWidget.border": "#0f0f1e24",
  "diffEditor.insertedTextBackground": "#1f946124",
  "diffEditor.removedTextBackground": "#d6454524",
  "diffEditor.insertedLineBackground": "#1f946110",
  "diffEditor.removedLineBackground": "#d6454510",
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
