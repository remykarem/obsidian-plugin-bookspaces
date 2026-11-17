// Finds the boldfaced terms of a Markdown page, each with its sentence. Pure (no obsidian).

import { proseBlocks, splitLines, type Block } from "./glossaryBlocks";
import { MARK_A, MARK_B, boldRuns, cleanInline, protectedSpans, sentenceEnds, type BoldRun } from "./glossaryInline";

export interface Term {
  /** The term as displayed: the bold text with Markdown removed. */
  term: string;
  /** The sentence for display, cleaned and trimmed to about SENTENCE_MAX characters. */
  sentence: string;
  /** Where the term sits in `sentence`: sentence.slice(hl[0], hl[1]) === term. */
  hl: [number, number];
  /** True when the sentence is only the term itself (a lone bold line or list item): no definition. */
  lone: boolean;
  /** Original text range of the whole `**term**` (markers included), end exclusive. */
  start: number;
  end: number;
  /** Position of `start` (0-based line, UTF-16 column). */
  line: number;
  ch: number;
  /** Original offset of the sentence start, to tell two sentences apart. */
  sentenceStart: number;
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

/** True for a label (`**Note:**`), an empty or oversized run, or bold spanning lines. A lone bold line is a term. */
function isNoise(inner: string, orig: string, end: number, text: string): boolean {
  if (!hasWord(inner) || inner.length > TERM_MAX || /[:：]\s*$/.test(inner)) return true;
  return orig.includes("\n") || /^[:：]/.test(text.slice(end));
}

function blockTerms(b: Block, text: string, starts: number[]): Term[] {
  const { s, map } = join(b);
  const prot = protectedSpans(s);
  const runs = boldRuns(s, prot);
  if (!runs.length) return [];
  const inBold = (i: number) => runs.some((r) => i >= r.start && i < r.end);
  const ends = sentenceEnds(s, (i) => prot[i] === 1 || inBold(i));
  const out: Term[] = [];
  for (const run of runs) {
    const start = map[run.start];
    const end = map[run.end - 1] + 1;
    const orig = text.slice(start, end);
    const inner = s.slice(run.start + 2, run.end - 2).trim();
    if (isNoise(inner, orig, end, text)) continue;
    const segStart = ends.filter((e) => e <= run.start).pop() ?? 0;
    const segEnd = ends.find((e) => e >= run.end) ?? s.length;
    const seg = s.slice(segStart, segEnd);
    const lead = seg.length - seg.trimStart().length;
    const d = display(seg.trim(), run, segStart + lead);
    if (!d || !d.term || !hasWord(d.term)) continue;
    const l = lineOf(starts, start);
    out.push({ ...d, start, end, line: l, ch: start - starts[l], sentenceStart: map[segStart + lead] ?? start });
  }
  return out;
}

/** Every term in document order. Offsets point into the original `markdown`. */
export function extractTerms(markdown: string): Term[] {
  if (!markdown.includes("**")) return [];
  const starts = lineStarts(markdown);
  return proseBlocks(markdown).flatMap((b) => blockTerms(b, markdown, starts));
}
