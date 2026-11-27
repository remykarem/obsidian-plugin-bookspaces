// Term marks in the editor (Live Preview and Source): a CodeMirror 6 view plugin that underlines
// the book's glossary terms in the visible lines and puts a "?" widget after each. Decorations
// only: nothing is written to the document, and the widget is not part of the text.

import { syntaxTree } from "@codemirror/language";
import { StateEffect, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { findMatches, type TermMatch } from "../core/termMatcher";
import { dropExcluded, frontmatterEnd, isSkipNode, mergeRanges, type Range } from "../core/termSkip";
import { TERM_CLASS, makeIcon, tooltipFor, type OpenTerm } from "./termIcon";
import type { BookTerms } from "./termSource";

/** Dispatch to make every editor recompute its marks (setting or glossary changed). */
export const refreshMarks = StateEffect.define<null>();

/** What the extension needs from the plugin. */
export interface EditorDeps {
  /** The terms for the page shown in `view`; null for no marks. */
  termsFor(view: EditorView): BookTerms | null;
  open: OpenTerm;
  /** The path of the page shown in `view` (given to `open`). */
  pathFor(view: EditorView): string;
}

/** At most this many marks are drawn per recompute. */
export const MAX_MARKS = 3000;

class IconWidget extends WidgetType {
  constructor(private terms: BookTerms, private key: string, private open: OpenTerm, private pathFor: (v: EditorView) => string) {
    super();
  }
  eq(o: IconWidget): boolean {
    return o.terms === this.terms && o.key === this.key;
  }
  toDOM(view: EditorView): HTMLElement {
    return makeIcon(document, this.terms, this.key, () => this.open(this.terms, this.key, this.pathFor(view)));
  }
  ignoreEvent(): boolean {
    return true;
  }
}

/** The visible lines as merged ranges (whole lines, so a term is never cut at a viewport edge). */
export function visibleLines(view: EditorView): Range[] {
  const { doc } = view.state;
  return mergeRanges(view.visibleRanges.map((r) => ({ from: doc.lineAt(r.from).from, to: doc.lineAt(r.to).to })));
}

/** Ranges in `[from, to]` where marks are not wanted: skipped syntax nodes and the frontmatter. */
export function skippedRanges(state: EditorState, from: number, to: number): Range[] {
  const out: Range[] = [];
  syntaxTree(state).iterate({
    from,
    to,
    enter: (n) => {
      if (!isSkipNode(n.name)) return;
      out.push({ from: n.from, to: n.to });
      return false;
    },
  });
  const fm = frontmatterEnd(state.doc.sliceString(0, Math.min(state.doc.length, 20000)));
  if (fm > 0) out.push({ from: 0, to: fm });
  return out;
}

/** The matches in one range of the document, minus the skipped ones. */
export function matchesIn(state: EditorState, terms: BookTerms, r: Range): TermMatch[] {
  const prev = r.from > 0 ? state.doc.sliceString(Math.max(0, r.from - 2), r.from) : "";
  const text = state.doc.sliceString(r.from, r.to);
  const found = findMatches(terms.matcher, text, /[\p{L}\p{N}\p{M}_]$/u.test(prev)).map((m) => ({ ...m, from: m.from + r.from, to: m.to + r.from }));
  return found.length ? dropExcluded(found, skippedRanges(state, r.from, r.to)) : [];
}

/** Where each term first occurs in the document, found with the same skip rules. */
export interface FirstOccurrences {
  /** Term key to the offset of its first (unskipped) match. */
  at: Map<string, number>;
  /** False when the scan stopped at the cap before seeing every term. */
  complete: boolean;
}

/** The scan covers at most this many characters from the start, in chunks of whole lines. */
export const MAX_SCAN_CHARS = 400_000;
const SCAN_CHUNK = 20_000;

/** First occurrence of each term in document order; stops early once every term was seen. */
export function firstOccurrences(state: EditorState, terms: BookTerms): FirstOccurrences {
  const { doc } = state;
  const at = new Map<string, number>();
  let from = 0;
  while (from < doc.length && from < MAX_SCAN_CHARS && at.size < terms.matcher.size) {
    const to = doc.lineAt(Math.min(doc.length, from + SCAN_CHUNK)).to;
    for (const m of matchesIn(state, terms, { from, to })) if (!at.has(m.key)) at.set(m.key, m.from);
    from = to + 1;
  }
  return { at, complete: from >= doc.length || at.size >= terms.matcher.size };
}

/** Memo of `firstOccurrences`: recomputed only when the document, the parse or the terms change, never on scrolling. */
class FirstCache {
  private memo: { doc: unknown; tree: unknown; terms: BookTerms; value: FirstOccurrences } | null = null;
  get(state: EditorState, terms: BookTerms): FirstOccurrences {
    const m = this.memo;
    if (m && m.doc === state.doc && m.tree === syntaxTree(state) && m.terms === terms) return m.value;
    const value = firstOccurrences(state, terms);
    this.memo = { doc: state.doc, tree: syntaxTree(state), terms, value };
    return value;
  }
}

function decorate(view: EditorView, terms: BookTerms, deps: EditorDeps, first: FirstOccurrences): DecorationSet {
  const marks = [];
  const beyondScan = new Set<string>(); // past the scan cap: the first visible match of a term stands in for its first
  const own = terms.definedOn(deps.pathFor(view)); // terms this page defines: underline only
  const iconAt = (m: TermMatch): boolean => {
    if (own.has(m.key)) return false;
    if (first.at.get(m.key) === m.from) return true;
    if (first.at.has(m.key) || first.complete || beyondScan.has(m.key)) return false;
    beyondScan.add(m.key);
    return true;
  };
  for (const r of visibleLines(view)) {
    for (const m of matchesIn(view.state, terms, r)) {
      const title = tooltipFor(terms, m.key);
      marks.push(Decoration.mark({ class: TERM_CLASS, attributes: title ? { title } : {} }).range(m.from, m.to));
      if (iconAt(m)) marks.push(Decoration.widget({ widget: new IconWidget(terms, m.key, deps.open, deps.pathFor), side: 1 }).range(m.to));
    }
    if (marks.length >= MAX_MARKS * 2) break;
  }
  return Decoration.set(marks, true);
}

const needsRebuild = (u: ViewUpdate): boolean =>
  u.docChanged || u.viewportChanged || u.transactions.some((t) => t.effects.some((e) => e.is(refreshMarks))) || syntaxTree(u.startState) !== syntaxTree(u.state);

/** The CodeMirror extension; register it with `registerEditorExtension`. */
export function termMarksExtension(deps: EditorDeps): Extension {
  const build = (view: EditorView, cache: FirstCache): DecorationSet => {
    const terms = deps.termsFor(view);
    return terms ? decorate(view, terms, deps, cache.get(view.state, terms)) : Decoration.none;
  };
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      cache = new FirstCache(); // one per editor, so split panes do not evict each other
      constructor(view: EditorView) {
        this.decorations = build(view, this.cache);
      }
      update(u: ViewUpdate): void {
        if (needsRebuild(u)) this.decorations = build(u.view, this.cache);
      }
    },
    { decorations: (v) => v.decorations },
  );
}
