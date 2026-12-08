// Finds the boldfaced terms of a Markdown page, each with its sentence. Pure (no obsidian).

import { LineMatcher, type Definition } from "./glossaryDefinition";
import { BUILTIN_COMPILED, type CompiledPattern } from "./glossaryPatterns";
import { proseBlocks, splitLines, type Block } from "./glossaryBlocks";
import { parseHead, type Head } from "../core/termHead";
import { MARK_A, MARK_B, boldRuns, cleanInline, protectedSpans, sentenceEnds, type BoldRun } from "./glossaryInline";

export interface Term {
  /** The term as displayed: the bold text with Markdown removed. */
  term: string;
  /** The text shown after the term, cleaned and trimmed to about SENTENCE_MAX characters: the containing
   * sentence, or just the definition when a definition pattern matched. */
  sentence: string;
  /** Where the term sits in `sentence`: sentence.slice(hl[0], hl[1]) === term. Empty (`[0, 0]`) for a
   * definition, which does not repeat the term. */
  hl: [number, number];
  /** True when the sentence is only the term itself (a lone bold line or list item): no definition. */
  lone: boolean;
  /** Original text range of the whole `**term**` (markers included), end exclusive. */
  start: number;
  end: number;
  /** Position of `start` (0-based line, UTF-16 column). */
  line: number;
  ch: number;
  /** Original offset of the sentence start (the line start for a definition), to tell two apart. */
  sentenceStart: number;
  /** A main term's aliases (the other forms of its head), as shown. Unset when it has none. */
  aliases?: string[];
  /** Set on an alias (a form of a head other than the main term): the main term as shown. An alias has no definition of its own. */
  aliasOf?: string;
  /** For an alias: `start` of its main term, which tells which of several definitions of that term it belongs to. */
  mainStart?: number;
}

export const SENTENCE_MAX = 200;
export const TERM_MAX = 80;

interface Joined {
  s: string;
  /** Original offset of each character of `s`. */
  map: number[];
}

function join(block: Block): Joined {
  let s = "";
  const map: number[] = [];
  block.pieces.forEach((p, n) => {
    if (n > 0) {
      s += " ";
      const prev = block.pieces[n - 1];
      map.push(prev.off + prev.text.length);
    }
    s += p.text;
    for (let i = 0; i < p.text.length; i++) map.push(p.off + i);
  });
  return { s, map };
}

/** Cut `text` to about SENTENCE_MAX around the term, on word boundaries, with ellipses. */
function trimAround(text: string, hl: [number, number]): { text: string; hl: [number, number] } {
  if (text.length <= SENTENCE_MAX) return { text, hl };
  const room = Math.max(0, SENTENCE_MAX - (hl[1] - hl[0]));
  let a = Math.max(0, hl[0] - Math.floor(room / 2));
  let b = Math.min(text.length, hl[1] + Math.ceil(room / 2));
  if (a === 0) b = Math.min(text.length, SENTENCE_MAX);
  if (b === text.length) a = Math.max(0, text.length - SENTENCE_MAX);
  if (a > 0) {
    const sp = text.indexOf(" ", a);
    if (sp >= 0 && sp < hl[0]) a = sp + 1;
  }
  if (b < text.length) {
    const sp = text.lastIndexOf(" ", b);
    if (sp > hl[1]) b = sp;
  }
  const head = a > 0 ? "…" : "";
  const tail = b < text.length ? "…" : "";
  return { text: head + text.slice(a, b) + tail, hl: [hl[0] - a + head.length, hl[1] - a + head.length] };
}

const LONE_TAIL = /[\s.,;:!?…。！？]+$/u;

function display(
  seg: string,
  run: BoldRun,
  base: number,
): { sentence: string; term: string; hl: [number, number]; lone: boolean } | null {
  const a = run.start - base;
  const b = run.end - base;
  const marked = seg.slice(0, a) + MARK_A + seg.slice(a, b) + MARK_B + seg.slice(b);
  const clean = cleanInline(marked);
  const i = clean.indexOf(MARK_A);
  const j = clean.indexOf(MARK_B);
  if (i < 0 || j < i) return null;
  const term = clean.slice(i + 1, j).trim();
  const plain = clean.slice(0, i) + clean.slice(i + 1, j) + clean.slice(j + 1);
  const trimmed = trimAround(plain, [i, i + (j - i - 1)]);
  const lead = clean.slice(i + 1, j).length - clean.slice(i + 1, j).trimStart().length;
  const hl: [number, number] = [trimmed.hl[0] + lead, trimmed.hl[0] + lead + term.length];
  const lone = plain.trim().replace(LONE_TAIL, "") === term;
  return { sentence: trimmed.text, term, hl, lone };
}

/** Line start offsets, for turning offsets into line and column. */
function lineStarts(text: string): number[] {
  return splitLines(text).map((l) => l.off);
}

function lineOf(starts: number[], off: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= off) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const hasWord = (t: string) => /[\p{L}\p{N}]/u.test(t);

/** "hard": never a term (no word, oversized, spans lines). "colon": a label (`**Note:**`, `**x**:`), a term only when a pattern gives it a definition. */
function noiseKind(inner: string, orig: string, end: number, text: string): "hard" | "colon" | null {
  if (!hasWord(inner) || inner.length > TERM_MAX || orig.includes("\n")) return "hard";
  return /[:：]\s*$/.test(inner) || /[:：]/.test(text[end] ?? "") ? "colon" : null;
}

/** Cut a definition to about SENTENCE_MAX on a word boundary, with an ellipsis. */
function trimDef(def: string): string {
  if (def.length <= SENTENCE_MAX) return def;
  let cut = def.lastIndexOf(" ", SENTENCE_MAX);
  if (cut < SENTENCE_MAX / 2) cut = SENTENCE_MAX;
  return def.slice(0, cut).trimEnd() + "…";
}

/** The shown form of a term whose definition a pattern extracted. */
function definitionDisplay(s: string, run: BoldRun, d: Definition): { sentence: string; term: string; hl: [number, number]; lone: boolean } {
  const term = cleanInline(s.slice(run.start, run.end)).replace(/\s*[:：]$/u, "");
  const def = trimDef(cleanInline(d.def));
  return def ? { sentence: def, term, hl: [0, 0], lone: false } : { sentence: term, term, hl: [0, term.length], lone: true };
}

/** `tail`: the aliases after the term (not part of the shown sentence). */
function sentenceDisplay(s: string, run: BoldRun, ends: number[], tail?: Head): { d: ReturnType<typeof display>; from: number } {
  const segStart = ends.filter((e) => e <= run.start).pop() ?? 0;
  const segEnd = ends.find((e) => e >= run.end) ?? s.length;
  const cut = tail ? Math.min(tail.end, segEnd) : 0;
  const seg = tail ? s.slice(segStart, run.end) + s.slice(cut, segEnd) : s.slice(segStart, segEnd);
  const lead = seg.length - seg.trimStart().length;
  return { d: display(seg.trim(), run, segStart + lead), from: segStart + lead };
}

/** A head with aliases: the main run and the runs of its aliases, in order. */
interface HeadRuns {
  head: Head;
  aliases: BoldRun[];
}

/** What the terms of one block are read from: its joined text, the offset map, the bold runs and the heads with aliases. */
interface BlockScan {
  s: string;
  map: number[];
  runs: BoldRun[];
  ends: number[];
  /** By main run. */
  heads: Map<BoldRun, HeadRuns>;
  /** The runs that are an alias of some head: not terms of their own. */
  aliasRuns: Set<BoldRun>;
}

const noiseOf = (c: Pick<BlockScan, "s" | "map">, run: BoldRun, text: string) => {
  const start = c.map[run.start];
  const end = c.map[run.end - 1] + 1;
  return noiseKind(c.s.slice(run.start + 2, run.end - 2).trim(), text.slice(start, end), end, text);
};

/** The heads with aliases among the runs: a main term that is not noise, followed by bold forms (see core/termHead), all on one line. */
function findHeads(c: Pick<BlockScan, "s" | "map" | "runs">, text: string): Pick<BlockScan, "heads" | "aliasRuns"> {
  const heads = new Map<BoldRun, HeadRuns>();
  const aliasRuns = new Set<BoldRun>();
  const byStart = new Map(c.runs.map((r) => [r.start, r]));
  const boldEnd = (_t: string, pos: number): number | null => {
    const r = byStart.get(pos);
    return r && !aliasRuns.has(r) && noiseOf(c, r, text) !== "hard" ? r.end : null; // `**a1**:` (a colon pattern) is fine
  };
  for (const run of c.runs) {
    if (aliasRuns.has(run) || noiseOf(c, run, text) === "hard") continue;
    const head = parseHead(c.s, run, boldEnd);
    if (head.forms.length < 2) continue;
    const tail = text.slice(c.map[run.end - 1] + 1, c.map[head.end - 1] + 1);
    if (tail.includes("\n") || tail.length !== head.end - run.end) continue; // a head stays on one line
    const aliases = head.forms.slice(1).map((f) => byStart.get(f.start)!);
    aliases.forEach((a) => aliasRuns.add(a));
    heads.set(run, { head, aliases });
  }
  return { heads, aliasRuns };
}

/** `s` with the part of each head after its main term (the aliases and their label) blanked out, same length. */
function maskAliasParts(s: string, heads: Map<BoldRun, HeadRuns>): string {
  let out = s;
  for (const [run, { head }] of heads) out = out.slice(0, run.end) + " ".repeat(head.end - run.end) + out.slice(head.end);
  return out;
}

function scanBlock(b: Block, text: string): BlockScan | null {
  const { s, map } = join(b);
  const prot = protectedSpans(s);
  const runs = boldRuns(s, prot);
  if (!runs.length) return null;
  const inBold = (i: number) => runs.some((r) => i >= r.start && i < r.end);
  const found = findHeads({ s, map, runs }, text);
  // A head's alias part (`(n. "**a**")`) is not prose: its dots (`n.`) must not end the sentence.
  const prose = maskAliasParts(s, found.heads);
  const ends = sentenceEnds(prose, (i) => prot[i] === 1 || inBold(i));
  return { s, map, runs, ends, ...found };
}

/** The document with the aliases of each head blanked out (same length), so the definition patterns see `**main**   — definition`. */
function maskTails(text: string, scans: BlockScan[]): string {
  let out = text;
  for (const c of scans) {
    for (const [run, { head }] of c.heads) {
      const a = c.map[run.end - 1] + 1;
      const b = c.map[head.end - 1] + 1;
      out = out.slice(0, a) + " ".repeat(b - a) + out.slice(b);
    }
  }
  return out;
}

interface Doc {
  text: string;
  starts: number[];
  matcher: LineMatcher;
}

/** The term of one bold run, or null when the run is noise or not a term. */
function termOfRun(c: BlockScan, run: BoldRun, doc: Doc): Term | null {
  const { s, map, ends } = c;
  const { text, starts, matcher } = doc;
  const start = map[run.start];
  const end = map[run.end - 1] + 1;
  const noise = noiseOf(c, run, text);
  if (noise === "hard") return null;
  const def = matcher.find(start, end);
  if (noise === "colon" && !(def && cleanInline(def.def))) return null;
  const l = lineOf(starts, start);
  const at = { start, end, line: l, ch: start - starts[l] };
  if (def) {
    const d = definitionDisplay(s, run, def);
    return hasWord(d.term) ? { ...d, ...at, sentenceStart: def.lineStart } : null;
  }
  const { d, from } = sentenceDisplay(s, run, ends, c.heads.get(run)?.head);
  if (!d || !d.term || !hasWord(d.term)) return null;
  return { ...d, ...at, sentenceStart: map[from] ?? start };
}

/** An alias of `main`: a bold span of its own, with no text of its own. */
function aliasTerm(c: BlockScan, run: BoldRun, main: Term, doc: Doc): Term | null {
  const term = cleanInline(c.s.slice(run.start, run.end)).replace(/\s*[:：]$/u, "");
  if (!hasWord(term)) return null;
  const start = c.map[run.start];
  const l = lineOf(doc.starts, start);
  return {
    term, sentence: "", hl: [0, 0], lone: false, start, end: c.map[run.end - 1] + 1, line: l, ch: start - doc.starts[l],
    sentenceStart: main.sentenceStart, aliasOf: main.term, mainStart: main.start,
  };
}

function blockTerms(c: BlockScan, doc: Doc): Term[] {
  return c.runs.flatMap((run) => {
    if (c.aliasRuns.has(run)) return [];
    const main = termOfRun(c, run, doc);
    if (!main) return [];
    const aliases = (c.heads.get(run)?.aliases ?? []).flatMap((r) => aliasTerm(c, r, main, doc) ?? []);
    if (aliases.length) main.aliases = aliases.map((a) => a.term);
    return [main, ...aliases];
  });
}

/** Every term in document order. Offsets point into the original `markdown`. */
export function extractTerms(markdown: string, patterns: CompiledPattern[] = BUILTIN_COMPILED): Term[] {
  if (!markdown.includes("**")) return [];
  const scans = proseBlocks(markdown).flatMap((b) => scanBlock(b, markdown) ?? []);
  const doc: Doc = { text: markdown, starts: lineStarts(markdown), matcher: new LineMatcher(maskTails(markdown, scans), patterns) };
  return scans.flatMap((c) => blockTerms(c, doc));
}
