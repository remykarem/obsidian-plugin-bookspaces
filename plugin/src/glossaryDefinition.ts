// Finds the definition of a bold term with the definition patterns, on the raw source line
// that holds it. Pure (no obsidian).

import { LABEL_STOPLIST, type CompiledPattern } from "./glossaryPatterns";

/** Longest line (after stripping list and quote markers) a pattern is ever run on. */
export const LINE_MAX = 1000;

const QUOTES = /^(?:[ \t]*>[ \t]?)*/;
const LIST = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/;
const CHECKBOX = /^\[[ xX]\][ \t]+/;

/** The line without quote markers, a list marker, a task checkbox and surrounding space; `shift` is what was cut at the start. */
export function stripLine(raw: string): { text: string; shift: number } {
  let rest = raw.replace(QUOTES, "");
  rest = rest.replace(LIST, "").replace(CHECKBOX, "");
  rest = rest.trimStart();
  const shift = raw.length - rest.length;
  return { text: rest.trimEnd().slice(0, LINE_MAX), shift };
}

function termSpan(m: RegExpExecArray): [number, number] | null {
  const idx = (m as RegExpExecArray & { indices?: { groups?: Record<string, [number, number] | undefined> } }).indices?.groups?.term;
  if (idx) return [idx[0], idx[1]];
  const term = m.groups?.term;
  if (!term) return null;
  const at = m[0].indexOf(term);
  return at < 0 ? null : [m.index + at, m.index + at + term.length];
}

const labelOf = (t: string) => t.replace(/[*_]/g, "").replace(/[:：\s]+$/u, "").replace(/\s+/g, " ").trim().toLowerCase();
const stoplisted = (p: CompiledPattern, term: string) => p.stoplist && LABEL_STOPLIST.has(labelOf(term));

function run(p: CompiledPattern, line: string): RegExpExecArray | null {
  try {
    return p.re.exec(line);
  } catch {
    return null;
  }
}

/** A pattern's match, with the term's span in the stripped line. */
interface Hit {
  pattern: CompiledPattern;
  term: string;
  def: string;
  span: [number, number];
}

function hitOf(p: CompiledPattern, line: string): Hit | null {
  const m = run(p, line);
  const span = m && termSpan(m);
  if (!m || !span || span[1] <= span[0]) return null;
  const term = line.slice(span[0], span[1]);
  if (stoplisted(p, term)) return null;
  return { pattern: p, term, def: m.groups?.def ?? "", span };
}

/** Raw definition (Markdown, not yet cleaned) of a bold run, with the offset of its line. */
export interface Definition {
  def: string;
  lineStart: number;
}

interface LineInfo {
  text: string;
  shift: number;
  hits: (Hit | null | undefined)[];
}

/** Matches the patterns against the lines of one document, each pattern at most once per line. */
export class LineMatcher {
  private lines = new Map<number, LineInfo>();

  constructor(private doc: string, private patterns: CompiledPattern[]) {}

  private info(ls: number): LineInfo {
    let i = this.lines.get(ls);
    if (!i) {
      let le = this.doc.indexOf("\n", ls);
      if (le < 0) le = this.doc.length;
      i = { ...stripLine(this.doc.slice(ls, le)), hits: [] };
      this.lines.set(ls, i);
    }
    return i;
  }

  /** The first pattern, in order, whose `term` group is the bold run `[start, end)` or lies inside it (or holds it). */
  find(start: number, end: number): Definition | null {
    if (!this.patterns.length) return null;
    const ls = this.doc.lastIndexOf("\n", start - 1) + 1;
    const info = this.info(ls);
    const a = start - ls - info.shift;
    const b = end - ls - info.shift;
    if (a < 0 || b > info.text.length) return null;
    for (let i = 0; i < this.patterns.length; i++) {
      if (info.hits[i] === undefined) info.hits[i] = hitOf(this.patterns[i], info.text);
      const hit = info.hits[i];
      if (!hit) continue;
      const [x, y] = hit.span;
      if ((x <= a && b <= y) || (a <= x && y <= b)) return { def: hit.def, lineStart: ls };
    }
    return null;
  }
}

export interface TryResult {
  name: string;
  source: string;
  builtin: boolean;
  term: string;
  def: string;
}

/** For the settings "Try it" box: the first pattern that matches a typed line, whatever the bold run. */
export function tryLine(raw: string, patterns: CompiledPattern[]): TryResult | null {
  const { text } = stripLine(raw);
  for (const p of patterns) {
    const h = hitOf(p, text);
    if (h) return { name: p.name, source: p.source, builtin: p.builtin, term: h.term, def: h.def };
  }
  return null;
}
