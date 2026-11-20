// Click on a glossary entry: open the page and highlight the term.

import { MarkdownView, Platform, type App, type TFile } from "obsidian";
import type { CompiledPattern } from "./glossaryPatterns";
import { settingsFor } from "./glossarySettings";
import { extractTerms } from "./glossaryExtract";
import type { GlossaryEntry } from "./glossary";

export interface Target {
  /** The term inside the markers, end exclusive. */
  from: number;
  to: number;
  line: number;
}

/**
 * Where the entry's term is in `text` now. Offsets from the scan are used when they still
 * hold the same term; otherwise the same term (case-insensitive) nearest the old line.
 * Null when the term is gone.
 */
export function locateTerm(
  text: string,
  e: Pick<GlossaryEntry, "term" | "start" | "end" | "line">,
  patterns?: CompiledPattern[],
): Target | null {
  const terms = extractTerms(text, patterns);
  const same = terms.filter((t) => t.term.toLowerCase() === e.term.toLowerCase());
  if (!same.length) return null;
  const exact = same.find((t) => t.start === e.start && t.end === e.end);
  const best = exact ?? same.reduce((a, b) => (Math.abs(b.line - e.line) < Math.abs(a.line - e.line) ? b : a));
  return { from: best.start + 2, to: best.end - 2, line: best.line };
}

interface EditorLike {
  offsetToPos(o: number): { line: number; ch: number };
  setSelection(a: unknown, b?: unknown): void;
  scrollIntoView(r: { from: unknown; to: unknown }, center?: boolean): void;
  getValue(): string;
  focus(): void;
}

/** Select the term in an editing view (source or live preview). */
function selectInEditor(editor: EditorLike, t: Target): void {
  const from = editor.offsetToPos(t.from);
  const to = editor.offsetToPos(t.to);
  editor.setSelection(from, to);
  editor.scrollIntoView({ from, to }, true);
  if (!Platform.isPhone) editor.focus(); // phones: focusing would raise the keyboard
}

/** Highlight the term in the page now showing in a reading view, the way Obsidian's search does. */
function highlightInPreview(view: MarkdownView, text: string, t: Target): void {
  view.setEphemeralState({ line: t.line, match: { content: text, matches: [[t.from, t.to]] } });
}

/** After the page is open: highlight `t`, guarded so a failure just leaves the page opened. `relocate` finds it again in the editor buffer, which can be newer than the file. */
export function highlight(app: App, file: TFile, text: string, t: Target, relocate: Locate): void {
  try {
    const view = app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.file?.path !== file.path) return;
    if (view.getMode() === "source") {
      const editor = view.editor as unknown as EditorLike;
      selectInEditor(editor, relocate(editor.getValue()) ?? t);
    } else highlightInPreview(view, text, t);
  } catch {
    // Best effort: the page is open, which is the fallback.
  }
}

/** Where the thing to show is in a page's text now; null when it is gone. */
export type Locate = (text: string) => Target | null;

type OpenFile = (file: TFile, eState?: Record<string, unknown>) => Promise<void>;

/**
 * Open the page at `path` (as an entry opens) and highlight what `locate` finds in its text.
 * Without a hit the page opens at `fallbackLine` (or just opens).
 */
export async function openAtTarget(
  app: App,
  path: string,
  locate: Locate,
  fallbackLine: number | undefined,
  openFile: OpenFile,
): Promise<void> {
  const file = app.vault.getAbstractFileByPath(path) as TFile | null;
  if (!file) return;
  let text = "";
  let target: Target | null = null;
  try {
    text = await app.vault.cachedRead(file);
    target = locate(text);
  } catch {
    target = null;
  }
  const line = target?.line ?? fallbackLine;
  const match = target ? { content: text, matches: [[target.from, target.to]] } : undefined;
  await openFile(file, match ? { line, match } : line !== undefined ? { line } : undefined);
  if (target) highlight(app, file, text, target, locate);
}

/** Open the entry's page and highlight its term. */
export function openGlossaryEntry(app: App, entry: GlossaryEntry, openFile: OpenFile): Promise<void> {
  const patterns = () => settingsFor(app).compiled().compiled;
  return openAtTarget(app, entry.path, (text) => locateTerm(text, entry, patterns()), entry.line, openFile);
}
