import type { Command, Editor } from "@takazudo/zudo-editor";
import type { VimStatus } from "@takazudo/zudo-editor/vim";
import { EDITOR_FONT_STACKS, type EditorPreferences } from "../../config/index.js";

type EditorModule = typeof import("@takazudo/zudo-editor");
type VimModule = typeof import("@takazudo/zudo-editor/vim");

let editorModule: Promise<EditorModule> | null = null;
let vimModule: Promise<VimModule> | null = null;

/** Loads zudo-editor on first use, so the planner's initial bundle stays small. */
export function loadEditorModule(): Promise<EditorModule> {
  editorModule ??= import("@takazudo/zudo-editor").catch((error) => {
    editorModule = null;
    throw error;
  });
  return editorModule;
}

/** Loads the Vim keymap only when a person turns Vim mode on. */
export function loadVimModule(): Promise<VimModule> {
  vimModule ??= import("@takazudo/zudo-editor/vim").catch((error) => {
    vimModule = null;
    throw error;
  });
  return vimModule;
}

export interface MarkdownEditorOptions {
  /** Element that receives the editor and the data-spacing attribute. */
  parent: HTMLElement;
  /** Status bar element (Ln/Col, Vim mode, Markdown). */
  status: HTMLElement;
  label: string;
  text: string;
  documentId?: unknown;
  prefs: EditorPreferences;
  dark: boolean;
  onChange?: (text: string) => void;
  /** Vim :w. */
  onSave?: () => void;
  commands?: readonly Command[];
}

export interface MarkdownEditor {
  readonly editor: Editor;
  applyPreferences(prefs: EditorPreferences): void;
  setDark(dark: boolean): void;
  /** Hides or shows the status bar together with the editor (preview toggling). */
  setStatusVisible(visible: boolean): void;
  destroy(): void;
}

export function statusText(text: string, head: number, vim: VimStatus | null): string {
  const before = text.slice(0, head);
  const line = before.split("\n").length;
  const column = before.length - before.lastIndexOf("\n");
  return (vim ? vim.toUpperCase() + "  ·  " : "") + "Ln " + line + "   Col " + column + "   ·   Markdown";
}

/** Creates a zudo-editor in Markdown mode configured from personal preferences. */
export async function createMarkdownEditor(options: MarkdownEditorOptions, abort: AbortSignal): Promise<MarkdownEditor | null> {
  const [{ createEditor }, vim] = await Promise.all([loadEditorModule(), options.prefs.vim ? loadVimModule() : null]);
  if (abort.aborted) return null;
  const { parent, status } = options;
  let prefs = options.prefs;
  let dark = options.dark;
  let vimStatus: VimStatus | null = null;
  let statusVisible = true;
  let destroyed = false;
  let editor: Editor;

  const renderStatus = () => {
    if (destroyed) return;
    status.hidden = !prefs.bar || !statusVisible;
    if (status.hidden) return;
    status.textContent = statusText(editor.getText(), editor.getSelection().head, prefs.vim ? vimStatus : null);
  };
  const vimFor = (module: VimModule | null) =>
    prefs.vim && module
      ? module.vimMode(
          () => options.onSave?.(),
          (mode) => {
            vimStatus = mode;
            queueMicrotask(renderStatus);
          },
        )
      : null;
  // Without a vim key, configure() keeps the current keymap; vim: null removes it.
  const base = () => ({
    fontFamily: EDITOR_FONT_STACKS[prefs.family],
    fontSize: prefs.size + "px",
    lineHeight: String(prefs.height),
    dark,
    wrap: prefs.wrap,
    lineNumbers: prefs.numbers,
    hangingIndent: prefs.hanging,
    contentAttributes: { "aria-label": options.label, spellcheck: String(prefs.spell) },
  });

  parent.dataset.spacing = prefs.spacing;
  editor = createEditor({
    parent,
    documentId: options.documentId,
    text: options.text,
    markdown: true,
    markdownKeys: "continue-markup",
    tokenClasses: true,
    ...base(),
    vim: vimFor(vim),
    commands: options.commands,
    onChange: (text) => options.onChange?.(text),
    onSelection: () => queueMicrotask(renderStatus),
  });
  renderStatus();

  return {
    editor,
    applyPreferences(next) {
      if (destroyed) return;
      const vimChanged = next.vim !== prefs.vim;
      prefs = next;
      parent.dataset.spacing = prefs.spacing;
      if (!vimChanged) editor.configure(base());
      else if (!prefs.vim) {
        vimStatus = null;
        editor.configure({ ...base(), vim: null });
      } else {
        editor.configure(base());
        loadVimModule()
          .then((module) => {
            if (!destroyed && prefs.vim) editor.configure({ vim: vimFor(module) });
          })
          .catch(() => {});
      }
      renderStatus();
    },
    setDark(next) {
      if (destroyed || next === dark) return;
      dark = next;
      editor.configure({ dark });
    },
    setStatusVisible(visible) {
      statusVisible = visible;
      if (!visible) status.hidden = true;
      else renderStatus();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      editor.destroy();
    },
  };
}
