// The relations one page says (SPEC 6n): a lead-in line or heading, then a list. Pure, per page, never throws: a later
// model can cache the result by page signature like `related/` does. The subject of a lead-in must resolve to a defined
// term (`resolve`, injected); otherwise the list is ignored, silently.

import { BUILTIN_LEAD_INS, endsWithColon, testLeadIn, type LeadInHit, type LeadInPattern } from "./relationPatterns";
import { readPieces, type ListItem, type Piece } from "./relationLines";
import { parseMember } from "./relationMembers";
import { resolveForms, type Resolve } from "./relationResolve";
import { relationOf, type Relation } from "./relationTypes";

/** The lead-in a piece is, or null. A paragraph line needs its colon (bold may wrap it); a heading does not. */
function leadOf(p: Piece, patterns: readonly LeadInPattern[]): LeadInHit | null {
  if (p.kind === "heading") return testLeadIn(p.text, patterns);
  if (p.kind !== "para") return null;
  return endsWithColon(p.text) ? testLeadIn(p.text, patterns) : null;
}

interface Intro {
  hit: LeadInHit;
  path: string;
  resolve: Resolve;
  out: Relation[];
}

/** The relations of `items` (the members) introduced by `hit`; none when its subject is not a defined term. */
function members(intro: Intro, items: ListItem[]): void {
  const subject = resolveForms(intro.hit.forms, intro.resolve);
  if (!subject) return;
  items.forEach((item, position) => {
    const m = parseMember(item.text, intro.resolve);
    if (!m) return;
    intro.out.push(relationOf({ tag: intro.hit.relation, subject, member: m.member, gloss: m.gloss, position, source: { path: intro.path, line: item.line } }));
  });
}

/** A list item that is itself a lead-in (with a deeper list below it; no colon needed) introduces that list; items are visited at every depth. */
function nested(items: ListItem[], ctx: Omit<Intro, "hit">, patterns: readonly LeadInPattern[]): void {
  for (const item of items) {
    const hit = item.children.length ? testLeadIn(item.text, patterns) : null;
    if (hit) members({ ...ctx, hit }, item.children);
    nested(item.children, ctx, patterns);
  }
}

/**
 * Every relation `text` (the page at `path`) says, in page order. `resolve` maps a written name to a defined term's key (or
 * null); `patterns` are the lead-ins to read (default: the built-ins; see `compileLeadIns` to add a user's own).
 */
export function extractRelations(text: string, path: string, resolve: Resolve, patterns: readonly LeadInPattern[] = BUILTIN_LEAD_INS): Relation[] {
  const out: Relation[] = [];
  try {
    const pieces = readPieces(String(text));
    const ctx = { path, resolve, out };
    pieces.forEach((p, i) => {
      if (p.kind !== "list") return;
      const prev = i > 0 ? pieces[i - 1] : null;
      const hit = prev ? leadOf(prev, patterns) : null;
      if (hit) members({ ...ctx, hit }, p.items);
      nested(p.items, ctx, patterns);
    });
  } catch {
    /* a page is never worth a crash: what was read so far stands */
  }
  return out;
}
