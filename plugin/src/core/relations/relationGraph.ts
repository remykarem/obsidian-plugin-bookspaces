// The relation graph (SPEC 6n): built from the relations of every page, queried by term. Pure.
//
// - A child may have several parents; it is listed under each.
// - The same edge written on two pages is one edge with both sources (the first gloss that has text wins).
// - A cycle is never followed: `ancestors` and `subtree` skip an edge back to a term already on the way; a term that is its
//   own member is dropped when the graph is built. Nothing loops or throws.
// - Keys are the glossary's (lower-case, aliases folded); queries normalise the spelling they are given.
// The graph holds relations only. Definitions, aliases and concepts stay in the Glossary; `termCard` joins the two.

import { normKey } from "./relationResolve";
import { buildTree } from "./relationTree";
import {
  assertNever, edgeOf, memberKey, orderOf, RELATION_TAGS, sectionOf,
  type Direction, type Edge, type Member, type RelationItem, type Relation, type RelationTag, type RelationTree, type SectionKey, type Source, type TermKey,
} from "./relationTypes";

/** Everything about one term, by section. A section with no items is empty. */
export type TermRelations = Record<SectionKey, RelationItem[]>;

/** A member that is not a defined term: kept as text. */
export interface UndefinedMember {
  tag: RelationTag;
  subject: TermKey;
  text: string;
  gloss: string;
  sources: Source[];
}

interface Merged {
  tag: RelationTag;
  subject: TermKey;
  member: Member;
  gloss: string;
  position: number | null;
  sources: Source[];
  /** Where the edge was first read: the order key. */
  page: number;
  line: number;
}

const emptySections = (): TermRelations => ({ kinds: [], kindOf: [], parts: [], partOf: [], examples: [], exampleOf: [], properties: [], propertyOf: [] });

const sameSource = (a: Source, b: Source) => a.path === b.path && a.line === b.line;

export class RelationGraph {
  /** `tag` then subject: the merged edges below it, in reading order. */
  private readonly down = new Map<RelationTag, Map<TermKey, Merged[]>>();
  /** `tag` then member term: the merged edges above it. */
  private readonly up = new Map<RelationTag, Map<TermKey, Merged[]>>();
  private readonly texts: Merged[] = [];

  constructor(relations: readonly Relation[]) {
    for (const t of RELATION_TAGS) {
      this.down.set(t, new Map());
      this.up.set(t, new Map());
    }
    this.build(relations);
  }

  private build(relations: readonly Relation[]): void {
    const pages = new Map<string, number>();
    const byKey = new Map<string, Merged>();
    for (const r of relations) {
      const e = this.norm(edgeOf(r));
      if (!e || (e.member.tag === "term" && e.member.term === e.subject)) continue;
      if (!pages.has(e.source.path)) pages.set(e.source.path, pages.size);
      const key = `${e.tag}\u0001${e.subject}\u0001${memberKey(e.member)}`;
      const have = byKey.get(key);
      if (have) {
        if (!have.sources.some((s) => sameSource(s, e.source))) have.sources.push(e.source);
        if (!have.gloss && e.gloss) have.gloss = e.gloss;
        continue;
      }
      const m: Merged = { ...e, sources: [e.source], page: pages.get(e.source.path)!, line: e.source.line };
      byKey.set(key, m);
      this.index(this.down.get(m.tag)!, m.subject, m);
      if (m.member.tag === "term") this.index(this.up.get(m.tag)!, m.member.term, m);
      else this.texts.push(m);
    }
    for (const t of RELATION_TAGS) {
      for (const list of [...this.down.get(t)!.values(), ...this.up.get(t)!.values()]) list.sort(compare(t));
    }
  }

  private index(map: Map<TermKey, Merged[]>, key: TermKey, m: Merged): void {
    const list = map.get(key);
    if (list) list.push(m);
    else map.set(key, [m]);
  }

  private norm(e: Edge): Edge | null {
    const subject = normKey(String(e.subject ?? ""));
    if (!subject) return null;
    const member: Member = e.member.tag === "term" ? { tag: "term", term: normKey(e.member.term) } : { tag: "text", text: e.member.text.trim() };
    if (member.tag === "term" ? !member.term : !member.text) return null;
    return { ...e, subject, member };
  }

  /** The members of `term`, in order (an anatomy in list order; kinds and examples page by page, line by line). */
  children(term: string, tag: RelationTag): RelationItem[] {
    return (this.down.get(tag)?.get(normKey(term)) ?? []).map((m) => item(m, m.member));
  }

  /** The terms `term` is a member of, each with the gloss it has there. */
  parents(term: string, tag: RelationTag): RelationItem[] {
    return (this.up.get(tag)?.get(normKey(term)) ?? []).map((m) => item(m, { tag: "term", term: m.subject }));
  }

  /** The parents of `term`, then theirs, nearest first, each once; `term` itself never (a cycle is not followed). */
  ancestors(term: string, tag: RelationTag): TermKey[] {
    const start = normKey(term);
    const seen = new Set<TermKey>([start]);
    const out: TermKey[] = [];
    for (let frontier = [start]; frontier.length; ) {
      const next: TermKey[] = [];
      for (const t of frontier) {
        for (const p of this.up.get(tag)?.get(t) ?? []) {
          if (seen.has(p.subject)) continue;
          seen.add(p.subject);
          out.push(p.subject);
          next.push(p.subject);
        }
      }
      frontier = next;
    }
    return out;
  }

  /** The drill-down tree under `term`: members, their members, and so on to `maxDepth` levels (default 12). A member already on the way down is a leaf. */
  subtree(term: string, tag: RelationTag, opts: { maxDepth?: number } = {}): RelationTree {
    return buildTree((t, g) => this.children(t, g), normKey(term), tag, opts.maxDepth ?? 12);
  }

  /** Everything about `term`: its kinds, what it is a kind of, its parts, what it is part of, its examples, what it is an example of. */
  of(term: string): TermRelations {
    const out = emptySections();
    for (const tag of RELATION_TAGS) {
      for (const dir of ["down", "up"] as Direction[]) {
        out[sectionOf(tag, dir)] = dir === "down" ? this.children(term, tag) : this.parents(term, tag);
      }
    }
    return out;
  }

  /** The members that are plain text (not a defined term), for a surface that wants to offer to define them. */
  undefinedMembers(): UndefinedMember[] {
    return this.texts.map((m) => ({ tag: m.tag, subject: m.subject, text: m.member.tag === "text" ? m.member.text : "", gloss: m.gloss, sources: [...m.sources] }));
  }

  /** Every term that has a relation, as a subject or a member, sorted. */
  terms(): TermKey[] {
    const all = new Set<TermKey>();
    for (const t of RELATION_TAGS) {
      for (const k of this.down.get(t)!.keys()) all.add(k);
      for (const k of this.up.get(t)!.keys()) all.add(k);
    }
    return [...all].sort();
  }

  /** Whether `term` has any relation. */
  has(term: string): boolean {
    const k = normKey(term);
    return RELATION_TAGS.some((t) => this.down.get(t)!.has(k) || this.up.get(t)!.has(k));
  }
}

function item(m: Merged, member: Member): RelationItem {
  return { member, gloss: m.gloss, sources: [...m.sources], position: m.position };
}

/** The order of a subject's members: by place in the list for an anatomy, else as written; page first in both. */
function compare(tag: RelationTag): (a: Merged, b: Merged) => number {
  const rule = orderOf(tag);
  switch (rule) {
    case "position":
      return (a, b) => a.page - b.page || (a.position ?? 0) - (b.position ?? 0) || a.line - b.line;
    case "written":
      return (a, b) => a.page - b.page || a.line - b.line;
    default:
      return assertNever(rule);
  }
}
