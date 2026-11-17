// Inline analysis for the glossary extractor: protected spans, bold runs, sentence
// boundaries and display cleaning. Pure; offsets are indexes into one block's joined text.

const isAlnum = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

/** Marks positions inside inline code, math, links' targets, wikilinks, HTML and bare URLs. */
export function protectedSpans(s: string): Uint8Array {
  const prot = new Uint8Array(s.length);
  const mark = (a: number, b: number) => prot.fill(1, a, Math.min(b, s.length));
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === "`") i = codeSpan(s, i, mark);
    else if (c === "$") i = mathSpan(s, i, mark);
    else if (c === "[" && s[i + 1] === "[") i = skipTo(s, i, "]]", 2, mark);
    else if (c === "]" && s[i + 1] === "(") i = skipTo(s, i, ")", 0, mark);
    else if (c === "<" && /[a-zA-Z/!]/.test(s[i + 1] ?? "")) i = skipTo(s, i, ">", 1, mark);
    else if (c === "h" && /^https?:\/\//.test(s.slice(i, i + 8)) && !isAlnum(s[i - 1])) i = urlEnd(s, i, mark);
  }
  return prot;
}

function skipTo(s: string, i: number, close: string, from: number, mark: (a: number, b: number) => void): number {
  const j = s.indexOf(close, i + Math.max(from, 1));
  if (j < 0) return i;
  mark(i, j + close.length);
  return j + close.length - 1;
}

function urlEnd(s: string, i: number, mark: (a: number, b: number) => void): number {
  let j = i;
  while (j < s.length && !/[\s)>\]]/.test(s[j])) j++;
  mark(i, j);
  return j - 1;
}

function codeSpan(s: string, i: number, mark: (a: number, b: number) => void): number {
  let n = 0;
  while (s[i + n] === "`") n++;
  const close = "`".repeat(n);
  let j = i + n;
  while ((j = s.indexOf(close, j)) >= 0) {
    if (s[j + n] !== "`" && s[j - 1] !== "`") {
      mark(i, j + n);
      return j + n - 1;
    }
    j++;
    while (s[j] === "`") j++;
  }
  return i + n - 1;
}

function mathSpan(s: string, i: number, mark: (a: number, b: number) => void): number {
  if (s[i + 1] === "$") {
    const j = s.indexOf("$$", i + 2);
    if (j < 0) return i + 1;
    mark(i, j + 2);
    return j + 1;
  }
  if (isSpace(s[i + 1])) return i;
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === "$" && !isSpace(s[j - 1]) && !/\d/.test(s[j + 1] ?? "")) {
      mark(i, j + 1);
      return j;
    }
  }
  return i;
}

export interface BoldRun {
  /** Range of the whole `**x**` (markers included) in the block text. */
  start: number;
  end: number;
}

function runOf(s: string, i: number): number {
  let n = 0;
  while (s[i + n] === s[i]) n++;
  return n;
}

/** Can the run starting at `i` (length n) open emphasis? */
function canOpen(s: string, i: number, n: number): boolean {
  if (isSpace(s[i + n])) return false;
  return s[i] === "*" || !isAlnum(s[i - 1]);
}
function canClose(s: string, i: number, n: number): boolean {
  if (isSpace(s[i - 1])) return false;
  return s[i] === "*" || !isAlnum(s[i + n]);
}

function findCloser(s: string, from: number, ch: string, prot: Uint8Array): { i: number; n: number } | null {
  for (let j = from; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === ch && !prot[j]) {
      const n = runOf(s, j);
      if (n >= 2 && n <= 3 && canClose(s, j, n)) return { i: j, n };
      j += n - 1;
    }
  }
  return null;
}

/** Every `**x**` run (a `***x***` run counts as bold plus italic). `__x__` is deliberately not a glossary term. */
export function boldRuns(s: string, prot: Uint8Array): BoldRun[] {
  const out: BoldRun[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\") i++;
    else if (ch === "*" && !prot[i]) {
      const n = runOf(s, i);
      if (n < 2 || n > 3 || !canOpen(s, i, n)) {
        i += n - 1;
        continue;
      }
      const close = findCloser(s, i + n, ch, prot);
      if (!close) {
        i += n - 1;
        continue;
      }
      out.push({ start: i + n - 2, end: close.i + 2 });
      i = close.i + close.n - 1;
    }
  }
  return out;
}

const ABBREV = new Set(
  "vs cf approx fig figs eq eqs dr mr mrs ms prof jr sr inc ltd al ca resp viz vol ch sec pp dept ref refs ie eg".split(" "),
);
const CLOSERS = /[)\]}"'”’»*_]/;
const CJK_END = /[。！？]/;

function periodEndsSentence(s: string, i: number, after: number): boolean {
  let a = i;
  while (a > 0 && !/[\s(]/.test(s[a - 1])) a--;
  const token = s.slice(a, i).replace(/^[^\p{L}\p{N}]+/u, "");
  const low = token.toLowerCase();
  if (/^([a-z]\.)+[a-z]$/.test(low)) return false; // e.g. i.e. a.m. U.S.
  if (/^\p{Lu}$/u.test(token)) return false; // an initial
  if (low === "etc") return /^\s*\p{Lu}/u.test(s.slice(after));
  return !ABBREV.has(low);
}

/** End offsets (exclusive) of each sentence in a block; positions in `skip` never end one. */
export function sentenceEnds(s: string, skip: (i: number) => boolean): number[] {
  const ends: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (skip(i) || !(/[.!?…]/.test(c) || CJK_END.test(c))) continue;
    let j = i;
    while (j + 1 < s.length && /[.!?…]/.test(s[j + 1])) j++;
    let k = j + 1;
    while (k < s.length && CLOSERS.test(s[k])) k++;
    const cjk = CJK_END.test(c);
    const atEnd = k >= s.length || isSpace(s[k]);
    if (!cjk && !atEnd) {
      i = j;
      continue;
    }
    const dots = c === "." && j === i ? periodEndsSentence(s, i, k) : c !== ".";
    const ellipsis = (j > i && c === ".") || c === "…" ? /^\s*(\p{Lu}|$)/u.test(s.slice(k)) : true;
    if (dots && ellipsis) ends.push(k);
    i = k - 1;
  }
  return ends;
}

// Private-use stand-ins keep escaped or code-quoted punctuation from being read as markup.
const ESC_BASE = 0xe100;
export const MARK_A = "";
export const MARK_B = "";
const hide = (c: string) => String.fromCharCode(ESC_BASE + c.charCodeAt(0));
const hideAll = (t: string) => t.replace(/[\\`*_{}[\]()#+\-.!|~<>$^=%]/g, hide);

/** Plain display text for Markdown; MARK_A / MARK_B survive so the caller can find the term. */
export function cleanInline(md: string): string {
  let t = md.replace(/\\([\\`*_{}[\]()#+\-.!|~<>$^=%])/g, (_m, c: string) => hide(c));
  t = t.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_m, _b: string, body: string) => hideAll(body));
  t = t.replace(/^\[![^\]]+\][+-]?\s*/, "");
  t = t.replace(/!\[\[[^\]]*\]\]/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  t = t.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2").replace(/\[\[([^\]]*)\]\]/g, (_m, l: string) => l.split("#")[0] || l);
  t = t.replace(/\[\^[^\]]*\]/g, "").replace(/\[((?:[^\]\\]|\\.)*)\]\([^)]*\)/g, "$1");
  t = t.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/%%[\s\S]*?%%/g, "").replace(/\s\^[\w-]+$/, "");
  t = t.replace(/\$([^$\n]+)\$/g, "$1");
  t = t.replace(/(\*{1,3}|~~|==)(?=\S)/g, "").replace(/(?<=\S)(\*{1,3}|~~|==)/g, "");
  t = t.replace(/(?<![\p{L}\p{N}])_{1,3}(?=\S)/gu, "").replace(/(?<=\S)_{1,3}(?![\p{L}\p{N}])/gu, "");
  return t.replace(/[-]/g, (c) => String.fromCharCode(c.charCodeAt(0) - ESC_BASE)).replace(/\s+/g, " ").trim();
}
