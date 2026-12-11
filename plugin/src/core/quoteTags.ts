// The #tags of a quote's comment. Pure.

const TAG = /(?<![\p{L}\p{N}_/#&\\])#([\p{L}\p{N}_\-/]+)/gu;

/** A tag worth keeping: at least one non-digit, no leading or trailing `/`, no empty segment. */
const valid = (t: string): boolean => /\D/.test(t) && !/^\/|\/$|\/\//.test(t);

/** Clean one tag as typed: drops a leading `#`, returns null when it is not a valid tag. */
export function cleanTag(raw: string): string | null {
  const t = raw.trim().replace(/^#/, "");
  return /^[\p{L}\p{N}_\-/]+$/u.test(t) && valid(t) ? t : null;
}

/** The tags of `comment` (no `#`, case kept, case-insensitively de-duplicated). Inline code and a heading marker are not tags. */
export function tagsOf(comment: string): string[] {
  const text = comment.replace(/`[^`]*`/g, " ");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(TAG)) {
    const t = m[1];
    if (!valid(t) || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

/** The comment without its `#tags` (inline code is kept as it is), spaces tidied. */
export function stripTags(comment: string): string {
  return comment
    .split(/(`[^`]*`)/)
    .map((seg, i) => (i % 2 ? seg : seg.replace(TAG, (m, t: string) => (valid(t) ? "" : m))))
    .join("")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Tags typed in a field: separated by spaces or commas, `#` optional, nested `a/b` allowed; invalid ones dropped, case-insensitively unique. */
export function parseTagInput(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(/[\s,]+/)) {
    const t = cleanTag(raw);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

/** Does a quote with `have` carry every tag of `want`? A tag also matches its nested ones (`a` matches `a/b`); case is ignored. */
export function hasAllTags(have: readonly string[] | undefined, want: readonly string[]): boolean {
  const h = (have ?? []).map((t) => t.toLowerCase());
  return want.every((w) => {
    const x = w.toLowerCase();
    return h.some((t) => t === x || t.startsWith(`${x}/`));
  });
}
