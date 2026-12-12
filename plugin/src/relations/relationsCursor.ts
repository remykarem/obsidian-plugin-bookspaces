// The editing views' side of following the term (SPEC 6n): a CodeMirror listener that reports the line and column of the
// cursor head after it rests for a moment. Source and Live Preview both use CodeMirror, so one listener covers both.

import type { EditorState, Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { debounce } from "obsidian";

/** How long the cursor rests before the view follows it. */
export const CURSOR_DELAY_MS = 200;

export interface CursorDeps {
  /** The path of the page the state shows; undefined for none. */
  pathFor(state: EditorState): string | undefined;
  /** Whether anything wants the cursor (a Relations view is open): when not, the listener does no work at all. */
  wanted(): boolean;
  /** The cursor rested on column `ch` of `line` (its text) in the page at `path`. */
  onCursor(path: string | undefined, line: string, ch: number): void;
}

/** Selection changes only (typing moves the cursor too, and is covered by that). The report is debounced and never runs inside a CodeMirror update. */
export function relationsCursorExtension(deps: CursorDeps, delay = CURSOR_DELAY_MS): { extension: Extension; cancel(): void } {
  let last: EditorView | null = null;
  const report = debounce(() => {
    const view = last;
    if (!view || !view.dom.isConnected) return;
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    deps.onCursor(deps.pathFor(view.state), line.text, head - line.from);
  }, delay, true);
  const extension = EditorView.updateListener.of((u) => {
    if (!u.selectionSet || !deps.wanted()) return;
    last = u.view;
    report();
  });
  return { extension, cancel: () => report.cancel() };
}
