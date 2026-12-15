// The types of Relations (SPEC 6n) and everything that differs from one relation to another. Pure.
//
// A relation is a sum type. Every per-relation difference (labels, order, how an edge is read or built) is chosen by an
// exhaustive `switch` over the tag that ends in `assertNever`, so adding a relation fails to compile until each of
// those switches handles it. Never compare tags by string anywhere else.

/** A term as the glossary keys it: lower-cased, spaces collapsed, an alias folded into its main term. */
export type TermKey = string;

/** Where a relation was written: a page and a 0-based line. */
export interface Source {
  path: string;
  line: number;
}

/** A member of a list: a term defined in the Bookspace, or plain text. */
export type Member = { tag: "term"; term: TermKey } | { tag: "text"; text: string };

/**
 * What a group is called. A facet is the axis a lead-in names ("by use case"); else the nearest heading above the lead-in;
 * else the page it is on (shown as the page's title, which only the view can resolve).
 */
export type GroupLabel = { tag: "facet"; text: string } | { tag: "heading"; text: string } | { tag: "page"; path: string };

/** One list: a group is one lead-in occurrence. Its identity is where the lead-in was written, nothing else. */
export interface Group {
  /** `path` and 0-based line of the lead-in, as one string (see `groupId`). */
  id: string;
  label: GroupLabel;
  /** Where the lead-in was written. */
  source: Source;
}

export const groupId = (s: Source): string => `${s.path}\u0001${s.line}`;

/** The label a lead-in gets: its facet when it names one, else the heading above it, else its page. Facet wins over heading, heading over page. */
export function labelOf(path: string, facet: string | null | undefined, heading: string | null | undefined): GroupLabel {
  if (facet) return { tag: "facet", text: facet };
  if (heading) return { tag: "heading", text: heading };
  return { tag: "page", path };
}

export function makeGroup(source: Source, facet?: string | null, heading?: string | null): Group {
  return { id: groupId(source), label: labelOf(source.path, facet, heading), source };
}

/** The words of a label that need no lookup (the view resolves a page's title itself); `page` gives null. */
export function labelText(l: GroupLabel): string | null {
  switch (l.tag) {
    case "facet":
      return `by ${l.text}`;
    case "heading":
      return l.text;
    case "page":
      return null;
    default:
      return assertNever(l);
  }
}

export type Relation =
  | { tag: "taxonomy"; parent: TermKey; child: Member; gloss: string; source: Source; group: Group }
  | { tag: "anatomy"; whole: TermKey; part: Member; gloss: string; position: number; source: Source; group: Group }
  | { tag: "example"; of: TermKey; example: Member; gloss: string; source: Source; group: Group }
  | { tag: "property"; of: TermKey; property: Member; gloss: string; source: Source; group: Group };

export type RelationTag = Relation["tag"];

/** Every relation, in the order the term card shows them. */
export const RELATION_TAGS: readonly RelationTag[] = ["taxonomy", "anatomy", "example", "property"];

/** The members of one list below a node of a drill-down tree. */
export interface RelationTreeGroup {
  group: Group;
  children: RelationTree[];
}

/** A node of a drill-down tree: a member, its gloss, where it was written and, per list, the members below it. */
export interface RelationTree {
  node: Member;
  gloss: string;
  sources: Source[];
  groups: RelationTreeGroup[];
}

/** Compile-time proof that a `switch` handled every case. Only a type violation reaches it at run time. */
export function assertNever(x: never): never {
  throw new Error(`Unhandled relation: ${JSON.stringify(x)}`);
}

/** One edge seen from one end: the member on the other end, its gloss and where it was written (more than one only when one list names it twice). */
export interface RelationItem {
  member: Member;
  gloss: string;
  sources: Source[];
  /** The place in the list (an anatomy), else null. */
  position: number | null;
}

/** One list seen from a term: its group and the items in list order. From the child's side (an inverse section) the item is the list's subject. */
export interface RelationGroup extends Group {
  items: RelationItem[];
}

/** The distinct members across `groups` (a member listed in two groups counts once). */
export function distinctMembers(groups: readonly RelationGroup[]): number {
  return new Set(groups.flatMap((g) => g.items.map((i) => memberKey(i.member)))).size;
}

/** The same shape for every relation: the subject, one member of its list, the gloss, its place and where it was written. */
export interface Edge {
  tag: RelationTag;
  subject: TermKey;
  member: Member;
  gloss: string;
  /** The place in the list: only an anatomy has one. */
  position: number | null;
  source: Source;
  group: Group;
}

export function edgeOf(r: Relation): Edge {
  switch (r.tag) {
    case "taxonomy":
      return { tag: r.tag, subject: r.parent, member: r.child, gloss: r.gloss, position: null, source: r.source, group: r.group };
    case "anatomy":
      return { tag: r.tag, subject: r.whole, member: r.part, gloss: r.gloss, position: r.position, source: r.source, group: r.group };
    case "example":
      return { tag: r.tag, subject: r.of, member: r.example, gloss: r.gloss, position: null, source: r.source, group: r.group };
    case "property":
      return { tag: r.tag, subject: r.of, member: r.property, gloss: r.gloss, position: null, source: r.source, group: r.group };
    default:
      return assertNever(r);
  }
}

/** What a lead-in found: the relation to make, for `subject`, of one `member`. `position` is the member's place in its list. */
export interface RelationSeed {
  tag: RelationTag;
  subject: TermKey;
  member: Member;
  gloss: string;
  position: number;
  source: Source;
  group: Group;
}

export function relationOf(s: RelationSeed): Relation {
  const { subject, member, gloss, source, group } = s;
  switch (s.tag) {
    case "taxonomy":
      return { tag: s.tag, parent: subject, child: member, gloss, source, group };
    case "anatomy":
      return { tag: s.tag, whole: subject, part: member, gloss, position: s.position, source, group };
    case "example":
      return { tag: s.tag, of: subject, example: member, gloss, source, group };
    case "property":
      return { tag: s.tag, of: subject, property: member, gloss, source, group };
    default:
      return assertNever(s.tag);
  }
}

/** The words a surface says for each direction, and the title of a drill-down tree. */
export interface RelationLabels {
  /** Section of the subject's members: Kinds, Parts, Examples, Properties. */
  down: string;
  /** Section of the subject's subjects: Kind of, Part of, Example of, Property of. */
  up: string;
  /** Title of a tree of `term`'s members. */
  tree: (term: string) => string;
}

export function labelsOf(tag: RelationTag): RelationLabels {
  switch (tag) {
    case "taxonomy":
      return { down: "Kinds", up: "Kind of", tree: (t) => `Kinds of ${t}` };
    case "anatomy":
      return { down: "Parts", up: "Part of", tree: (t) => `Parts of ${t}` };
    case "example":
      return { down: "Examples", up: "Example of", tree: (t) => `Examples of ${t}` };
    case "property":
      return { down: "Properties", up: "Property of", tree: (t) => `Properties of ${t}` };
    default:
      return assertNever(tag);
  }
}

/** How the members of one subject are ordered: by their place in the list (an anatomy), or as written, page then line. */
export type OrderRule = "position" | "written";

export function orderOf(tag: RelationTag): OrderRule {
  switch (tag) {
    case "taxonomy":
      return "written";
    case "anatomy":
      return "position";
    case "example":
      return "written";
    case "property":
      return "written";
    default:
      return assertNever(tag);
  }
}

/** The sections (two per relation) of a term card. */
export type SectionKey = "kinds" | "kindOf" | "parts" | "partOf" | "examples" | "exampleOf" | "properties" | "propertyOf";
export type Direction = "down" | "up";

export function sectionOf(tag: RelationTag, dir: Direction): SectionKey {
  switch (tag) {
    case "taxonomy":
      return dir === "down" ? "kinds" : "kindOf";
    case "anatomy":
      return dir === "down" ? "parts" : "partOf";
    case "example":
      return dir === "down" ? "examples" : "exampleOf";
    case "property":
      return dir === "down" ? "properties" : "propertyOf";
    default:
      return assertNever(tag);
  }
}

/** A key that tells two members apart (a term and a text of the same spelling are different). */
export function memberKey(m: Member): string {
  switch (m.tag) {
    case "term":
      return `t:${m.term}`;
    case "text":
      return `x:${m.text.toLowerCase()}`;
    default:
      return assertNever(m);
  }
}

export const isRelationTag = (x: unknown): x is RelationTag => typeof x === "string" && (RELATION_TAGS as readonly string[]).includes(x);
