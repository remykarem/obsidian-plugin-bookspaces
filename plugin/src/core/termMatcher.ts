// Finds a set of terms in text: whole words, case-insensitive, longest term first, no overlaps. Pure.
// A trie over lower-cased code points, so terms are literal (no regex escaping) and a scan costs
// about one step per character however many terms there are.

export const MAX_TERMS = 5000;
export const MAX_TERM_LENGTH = 80;

interface Node {
  next: Map<string, Node>;
  /** The term ending here (its lower-cased text, as the caller keys it); undefined if no term ends here. */
  key?: string;
  /** Whether the term's last character is a word character (then a word may not follow it). */
  endsWord?: boolean;
}

/** A compiled set of terms; build with `buildMatcher`. */
export interface TermMatcher {
  readonly size: number;
  readonly root: Node;
}

export interface TermMatch {
  from: number;
  to: number;
  /** The matched term, lower-cased: the key given at build time. */
  key: string;
}

const WORD = /^[\p{L}\p{N}\p{M}_]$/u;
const FOLD_CACHE = new Map<string, string>();

/** Letters, digits, combining marks and underscore (any script). */
export const isWordChar = (ch: string): boolean => WORD.test(ch);

const fold = (ch: string): string => {
  let f = FOLD_CACHE.get(ch);
  if (f === undefined) {
    f = ch.toLowerCase();
    if (FOLD_CACHE.size < 5000) FOLD_CACHE.set(ch, f);
  }
  return f;
};

const codePoints = (s: string): string[] => Array.from(s);

function insert(root: Node, term: string): boolean {
  const chars = codePoints(term);
  let n = root;
  for (const ch of chars) {
    const k = fold(ch);
    let c = n.next.get(k);
    if (!c) n.next.set(k, (c = { next: new Map() }));
    n = c;
  }
  if (n.key !== undefined) return false;
  n.key = term.toLowerCase();
  n.endsWord = isWordChar(chars[chars.length - 1]);
  return true;
}

/** The matcher for `terms` (blank, over-long and case-insensitive duplicates dropped, at most MAX_TERMS kept in order); null when none are left. */
export function buildMatcher(terms: string[]): TermMatcher | null {
  const root: Node = { next: new Map() };
  let size = 0;
  for (const raw of terms) {
    const t = raw.trim();
    if (!t || t.length > MAX_TERM_LENGTH) continue;
    if (insert(root, t) && ++size >= MAX_TERMS) break;
  }
  return size ? { size, root } : null;
}

const nextChar = (text: string, j: number): string => String.fromCodePoint(text.codePointAt(j)!);

interface Hit {
  to: number;
  key: string;
}

/** The longest term starting at `i` whose end is not inside a word; null if none. */
function longestAt(m: TermMatcher, text: string, i: number): Hit | null {
  let n = m.root;
  let best: Hit | null = null;
  for (let j = i; j < text.length; ) {
    const ch = String.fromCodePoint(text.codePointAt(j)!);
    const c = n.next.get(fold(ch));
    if (!c) break;
    j += ch.length;
    n = c;
    if (n.key !== undefined && !(n.endsWord && j < text.length && isWordChar(nextChar(text, j)))) best = { to: j, key: n.key };
  }
  return best;
}

/** Every occurrence of a term in `text`, in order, never overlapping; the longest wins where they overlap. */
export function findMatches(m: TermMatcher, text: string, prevIsWord = false): TermMatch[] {
  const out: TermMatch[] = [];
  let prevWord = prevIsWord;
  for (let i = 0; i < text.length; ) {
    const ch = nextChar(text, i);
    const hit = m.root.next.has(fold(ch)) && !(prevWord && isWordChar(ch)) ? longestAt(m, text, i) : null;
    if (hit) {
      out.push({ from: i, to: hit.to, key: hit.key });
      prevWord = isWordChar(lastChar(text, hit.to));
      i = hit.to;
    } else {
      prevWord = isWordChar(ch);
      i += ch.length;
    }
  }
  return out;
}

const lastChar = (text: string, end: number): string => {
  const cp = text.codePointAt(end - 1);
  if (cp !== undefined && cp >= 0xdc00 && cp <= 0xdfff && end >= 2) return String.fromCodePoint(text.codePointAt(end - 2)!);
  return String.fromCodePoint(cp!);
};
