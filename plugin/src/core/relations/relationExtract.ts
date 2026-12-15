// The relations one page says (SPEC 6n): a lead-in line or heading, then a list. Pure, per page, never throws: a later
// model can cache the result by page signature like `related/` does. The subject of a lead-in must resolve to a defined
// term (`resolve`, injected); otherwise the list is ignored, silently.

import { BUILTIN_LEAD_INS, endsWithColon, withoutTrailingTags, testLeadIn, type LeadInHit, type LeadInPattern } from "./relationPatterns";
import { readPieces, type ListItem, type Piece } from "./relationLines";
import { parseMember } from "./relationMembers";
import { resolveForms, resolveName, type Resolve } from "./relationResolve";
import { plainText } from "./relationText";
import { makeGroup, relationOf, type Group, type Relation } from "./relationTypes";

/** The lead-in a piece is, or null. A paragraph line needs its colon (bold may wrap it); a heading does not. */
function leadOf(p: Piece, patterns: readonly LeadInPattern[]): LeadInHit | null {
  if (p.kind === "heading") return testLeadIn(p.text, patterns);
  if (p.kind !== "para") return null;
  return endsWithColon(p.text) ? testLeadIn(p.text, patterns) : null;
}

interface Intro {
  hit: LeadInHit;
  /** The list this lead-in introduces: where it was written and what it is called. */
  group: Group;
  path: string;
  resolve: Resolve;
  out: Relation[];
}

/** The relations of `items` (the members) introduced by `hit`; none when its subject is not a defined term. */
function members(intro: Intro, items: ListItem[], whole = false): void {
  const subject = resolveForms(intro.hit.forms, intro.resolve);
  if (!subject) return;
  items.forEach((item, position) => {
    const m = parseMember(item.text, intro.resolve, whole);
    if (!m) return;
    intro.out.push(relationOf({ tag: intro.hit.relation, subject, member: m.member, gloss: m.gloss, position, source: { path: intro.path, line: item.line }, group: intro.group }));
  });
}

/** The text of a heading as a name: inline marks, trailing tags and closing hashes gone. */
const headingName = (text: string): string => plainText(withoutTrailingTags(text.replace(/\s+#+\s*$/, "")));

/**
 * An example callout: the subject is its title's `Example(s) of <term>` (resolved like a lead-in; an undefined term ends it),
 * else, when the title is bare or says something else, the nearest heading above when that names a defined term. Members are
 * the body's top-level list items (whole text as the name), else its paragraphs (lines on the next row join one).
 */
function callout(p: Extract<Piece, { kind: "callout" }>, heading: string | null, ctx: Omit<Intro, "hit" | "group">, patterns: readonly LeadInPattern[]): void {
  const hit = testLeadIn(p.title, patterns);
  const titled = hit && hit.relation === "example" ? hit : null;
  let subject: LeadInHit | null = titled;
  if (!titled && heading !== null) {
    const key = resolveName(heading, ctx.resolve);
    if (key) subject = { relation: "example", pattern: "heading", subject: heading, forms: [heading] };
  }
  if (!subject) return;
  const group = groupOf(ctx.path, p.line, subject, heading);
  const lists = p.body.flatMap((b) => (b.kind === "list" ? b.items : []));
  if (lists.length) return members({ ...ctx, hit: subject, group }, lists, true);
  const paras: ListItem[] = [];
  let end = -2; // the line the open paragraph ended on
  for (const b of p.body) {
    if (b.kind !== "para") continue;
    if (paras.length && b.line === end + 1) paras[paras.length - 1].text += ` ${b.text}`;
    else paras.push({ text: b.text, line: b.line, width: 0, children: [] });
    end = b.line;
  }
  members({ ...ctx, hit: subject, group }, paras, true);
}

/** The list a lead-in at `line` introduces: named by its facet, else by the heading above it (null: none), else by the page. */
const groupOf = (path: string, line: number, hit: LeadInHit, heading: string | null): Group => makeGroup({ path, line }, hit.facet, heading || null);

/** A list item that is itself a lead-in (with a deeper list below it; no colon needed) introduces that list; items are visited at every depth. */
function nested(items: ListItem[], ctx: Omit<Intro, "hit" | "group">, heading: string | null, patterns: readonly LeadInPattern[]): void {
  for (const item of items) {
    const hit = item.children.length ? testLeadIn(item.text, patterns) : null;
    if (hit) members({ ...ctx, hit, group: groupOf(ctx.path, item.line, hit, heading) }, item.children);
    nested(item.children, ctx, heading, patterns);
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
    // `above[i]`: the nearest heading strictly above piece i (a lead-in that is itself a heading does not name its own list).
    const above: (string | null)[] = [];
    let heading: string | null = null;
    for (const p of pieces) {
      above.push(heading);
      if (p.kind === "heading") heading = headingName(p.text) || null;
    }
    pieces.forEach((p, i) => {
      if (p.kind === "callout") return callout(p, above[i], ctx, patterns);
      if (p.kind !== "list") return;
      const prev = i > 0 ? pieces[i - 1] : null;
      const hit = prev ? leadOf(prev, patterns) : null;
      if (hit && prev && (prev.kind === "para" || prev.kind === "heading")) {
        members({ ...ctx, hit, group: groupOf(ctx.path, prev.line, hit, above[i - 1]) }, p.items);
      }
      nested(p.items, ctx, above[i], patterns);
    });
  } catch {
    /* a page is never worth a crash: what was read so far stands */
  }
  return out;
}
