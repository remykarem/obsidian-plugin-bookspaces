// The drill-down tree of one relation under a term. Pure; the graph supplies the lists of members.

import type { RelationGroup, RelationTag, RelationTree, Source, TermKey } from "./relationTypes";

type GroupsOf = (term: TermKey, tag: RelationTag) => RelationGroup[];

/** The tree under `root`: per list, its members, and under each member its own lists, to `maxDepth` levels. A term already on the way down (a cycle) is a leaf. */
export function buildTree(groupsOf: GroupsOf, root: TermKey, tag: RelationTag, maxDepth: number): RelationTree {
  const grow = (term: TermKey, gloss: string, sources: Source[], onPath: ReadonlySet<TermKey>, depth: number): RelationTree => {
    const node: RelationTree = { node: { tag: "term", term }, gloss, sources, groups: [] };
    if (depth >= maxDepth) return node;
    const path = new Set(onPath).add(term);
    for (const g of groupsOf(term, tag)) {
      const children: RelationTree[] = [];
      for (const c of g.items) {
        if (c.member.tag === "text" || path.has(c.member.term)) children.push({ node: c.member, gloss: c.gloss, sources: c.sources, groups: [] });
        else children.push(grow(c.member.term, c.gloss, c.sources, path, depth + 1));
      }
      node.groups.push({ group: { id: g.id, label: g.label, source: g.source }, children });
    }
    return node;
  };
  return grow(root, "", [], new Set(), 0);
}
