// Related pages: how alike two pages of a book are, by the glossary terms they mention. Pure.
//
// Each page is a vector over the book's terms: weight(count) * idf(term). The score of another page is the cosine
// similarity to the current page, plus two small boosts (a direct link, shared tags). See SPEC 6m.

/** Below this score a page is not related. */
export const MIN_SIMILARITY = 0.1;
/** Added when the current page links to the other page or the other page links to it (once, whatever the direction). */
export const LINK_BOOST = 0.15;
/** Added per tag the two pages share, up to MAX_TAG_BOOST. */
export const TAG_BOOST = 0.05;
export const MAX_TAG_BOOST = 0.15;
/** How many related pages are shown by default (the setting `pages`). */
export const TOP_N = 3;
/** Default of the setting `terms`: 0 lists every shared term. */
export const DEFAULT_SHARED_TERMS = 0;

/** Mentions per term of one page, keyed by the lower-cased main term (aliases already folded into it). */
export type Counts = ReadonlyMap<string, number>;

/** ln(N / df); 0 when it cannot say anything: fewer than two pages, a term on no page, or a term on every page. */
export function idf(pages: number, df: number): number {
  if (pages < 2 || df <= 0) return 0;
  return Math.max(0, Math.log(pages / df));
}

/** The tf weight of a count: 1 + ln(count), 0 for none. */
export const weight = (count: number): number => (count > 0 ? 1 + Math.log(count) : 0);

export interface RelatedInput {
  /** The page being shown (a key of `pages`). */
  current: string;
  /** Every page of the book (the current one included), with its term counts. */
  pages: ReadonlyMap<string, Counts>;
  /** Whether a link joins the current page and `path`, in either direction. */
  linked?: (path: string) => boolean;
  /** The tags of each page, as given (compared as written). */
  tags?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Term key to the spelling to show (the main term as the glossary writes it). */
  display?: ReadonlyMap<string, string>;
  /** How many pages to return (default TOP_N). */
  limit?: number;
  /** How many shared terms to keep per page, rarest first; 0 keeps all (default DEFAULT_SHARED_TERMS). */
  maxTerms?: number;
}

export interface RelatedPage {
  path: string;
  score: number;
  /** The shared terms (as spelled), rarest first: all of them, or the `maxTerms` rarest. */
  shared: string[];
  linked: boolean;
}

/** The pages most related to `input.current`, best first, at most `limit` (TOP_N), each scoring at least MIN_SIMILARITY. */
export function rankRelated(input: RelatedInput): RelatedPage[] {
  const { current, pages } = input;
  const mine = pages.get(current);
  if (!mine) return [];
  const df = new Map<string, number>();
  for (const counts of pages.values()) for (const [k, n] of counts) if (n > 0) df.set(k, (df.get(k) ?? 0) + 1);
  const idfOf = (k: string): number => idf(pages.size, df.get(k) ?? 0);
  const vector = (counts: Counts): Map<string, number> => {
    const v = new Map<string, number>();
    for (const [k, n] of counts) {
      const w = weight(n) * idfOf(k);
      if (w > 0) v.set(k, w);
    }
    return v;
  };
  const norm = (v: Map<string, number>): number => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0));
  const a = vector(mine);
  const na = norm(a);
  const myTags = input.tags?.get(current);
  const out: RelatedPage[] = [];
  for (const [path, counts] of pages) {
    if (path === current) continue;
    const b = vector(counts);
    const nb = norm(b);
    let dot = 0;
    for (const [k, w] of a) dot += w * (b.get(k) ?? 0);
    const cosine = na > 0 && nb > 0 ? Math.min(1, dot / (na * nb)) : 0;
    const linked = !!input.linked?.(path);
    let shares = 0;
    const theirTags = input.tags?.get(path);
    if (myTags && theirTags) for (const t of myTags) if (theirTags.has(t)) shares++;
    const score = cosine + (linked ? LINK_BOOST : 0) + Math.min(shares * TAG_BOOST, MAX_TAG_BOOST);
    if (score < MIN_SIMILARITY) continue;
    out.push({ path, score, shared: cut(sharedTerms(mine, counts, idfOf, input.display), input.maxTerms ?? DEFAULT_SHARED_TERMS), linked });
  }
  out.sort((x, y) => y.score - x.score || x.path.localeCompare(y.path));
  return out.slice(0, Math.max(0, input.limit ?? TOP_N));
}

const cut = (terms: string[], max: number): string[] => (max > 0 ? terms.slice(0, max) : terms);

/** The terms both pages mention (a term in every page says nothing and is left out): rarest first, then most mentions, then alphabetical. */
function sharedTerms(mine: Counts, theirs: Counts, idfOf: (k: string) => number, display?: ReadonlyMap<string, string>): string[] {
  const rows: { name: string; idf: number; count: number }[] = [];
  for (const [k, n] of mine) {
    const m = theirs.get(k);
    const i = idfOf(k);
    if (n > 0 && m && m > 0 && i > 0) rows.push({ name: display?.get(k) ?? k, idf: i, count: n + m });
  }
  rows.sort((x, y) => y.idf - x.idf || y.count - x.count || x.name.localeCompare(y.name));
  return rows.map((r) => r.name);
}

/** A score as the whole percentage shown on a row: rounded, at most 100 (boosts can push a score over 1), at least 1; NaN gives 1. */
export function scorePercent(score: number): number {
  if (!Number.isFinite(score)) return score === Infinity ? 100 : 1;
  return Math.min(100, Math.max(1, Math.round(score * 100)));
}
