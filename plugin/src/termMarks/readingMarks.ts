// Term marks in reading view: a Markdown post-processor that wraps the book's glossary terms in
// the rendered text with the same underline and "?" icon as the editor.

import { findMatches } from "../core/termMatcher";
import { ICON_CLASS, TERM_CLASS, makeIcon, tooltipFor, type OpenTerm } from "./termIcon";
import type { BookTerms } from "./termSource";

/** Text inside these is left alone: code, links, headings, math, bold, existing marks, embeds, tags. */
export const SKIP_SELECTOR = [
  "code", "pre", "a", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "svg", "script", "style", "button", "mjx-container",
  ".math", ".frontmatter", ".internal-embed", ".tag", `.${TERM_CLASS}`, `.${ICON_CLASS}`,
].join(", ");

function textNodes(root: HTMLElement): Text[] {
  const out: Text[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = (n as Text).parentElement;
    if (parent && !parent.closest(SKIP_SELECTOR) && (n as Text).data.trim()) out.push(n as Text);
  }
  return out;
}

/** The icon of a term on a page, and the first line of the section it sits in. */
interface Claim {
  line: number;
  icon: HTMLElement;
}

/** Which section of each page holds each term's icon (the first occurrence). See `markReading` for the limits. */
export class ReadingSeen {
  static MAX_PAGES = 50;
  private pages = new Map<string, Map<string, Claim>>();

  claimsFor(path: string): Map<string, Claim> {
    let m = this.pages.get(path);
    if (!m) {
      if (this.pages.size >= ReadingSeen.MAX_PAGES) this.pages.delete(this.pages.keys().next().value!);
      this.pages.set(path, (m = new Map()));
    }
    return m;
  }

  /** Forget one page (it changed) or all of them (a full re-render is coming). */
  clear(path?: string): void {
    if (path === undefined) this.pages.clear();
    else this.pages.delete(path);
  }
}

/** Where a rendered section sits in its page: its path, its first source line (Infinity when unknown) and the page's claims. */
export interface SectionOrder {
  path: string;
  line: number;
  seen: ReadingSeen;
}

interface Run {
  terms: BookTerms;
  open: OpenTerm;
  path: string;
  line: number;
  claims: Map<string, Claim>;
  /** Terms already given an icon in this section. */
  here: Set<string>;
  /** Terms this page defines itself: underline only. */
  own: ReadonlySet<string>;
}

/** Whether this occurrence of `key` is the page's first: nothing claimed it, or the claim is in this section or a later one. */
function takesIcon(run: Run, key: string): boolean {
  if (run.own.has(key) || run.here.has(key)) return false;
  run.here.add(key);
  const old = run.claims.get(key);
  return !old || run.line <= old.line;
}

function iconFor(run: Run, key: string, doc: Document): HTMLElement {
  const icon = makeIcon(doc, run.terms, key, () => run.open(run.terms, key, run.path));
  run.claims.get(key)?.icon.remove(); // an earlier section arrived later: it owns the icon now
  run.claims.set(key, { line: run.line, icon });
  return icon;
}

/** Replace `node` by its text with each term wrapped, the first of the page also followed by an icon. Returns whether anything matched. */
function wrapNode(node: Text, run: Run): boolean {
  const text = node.data;
  const matches = findMatches(run.terms.matcher, text);
  if (!matches.length) return false;
  const doc = node.ownerDocument;
  const frag = doc.createDocumentFragment();
  let at = 0;
  for (const m of matches) {
    if (m.from > at) frag.appendChild(doc.createTextNode(text.slice(at, m.from)));
    const span = doc.createElement("span");
    span.className = TERM_CLASS;
    span.textContent = text.slice(m.from, m.to);
    const title = tooltipFor(run.terms, m.key);
    if (title) span.setAttribute("title", title);
    frag.append(span);
    if (takesIcon(run, m.key)) frag.append(iconFor(run, m.key, doc));
    at = m.to;
  }
  if (at < text.length) frag.appendChild(doc.createTextNode(text.slice(at)));
  node.replaceWith(frag);
  return true;
}

/**
 * Mark the terms inside `el` (the rendered section): every occurrence is underlined, the first
 * occurrence of each term on the page also gets the icon (none for a term the page defines itself). Post-processors run per section, so the
 * first occurrence is tracked in `order.seen`: a section takes the icon when no section claimed the
 * term yet or the claim is in a later (or the same) section; an earlier section arriving later takes
 * it over and removes the other icon. Limits: a block re-rendered alone shows the icon again if it
 * held the first occurrence; stale claims are cleared on a page edit and on a full re-render, not
 * when only some blocks re-render; content without section info (hover previews, embeds) only
 * claims terms nobody claimed. Without `order` the section stands alone.
 */
export function markReading(el: HTMLElement, terms: BookTerms | null, open: OpenTerm, order?: SectionOrder): void {
  if (!terms) return;
  const path = order?.path ?? "";
  const claims = order ? order.seen.claimsFor(order.path) : new Map<string, Claim>();
  const run: Run = { terms, open, path, line: order?.line ?? 0, claims, here: new Set(), own: terms.definedOn(path) };
  for (const node of textNodes(el)) wrapNode(node, run);
}
