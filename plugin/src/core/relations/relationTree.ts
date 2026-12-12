// The drill-down tree of one relation under a term. Pure; the graph supplies the members.

import type { RelationItem, RelationTag, RelationTree, TermKey } from "./relationTypes";

type ChildrenOf = (term: TermKey, tag: RelationTag) => RelationItem[];

/** The tree under `root`. A term already on the way down (a cycle) is a leaf; `maxDepth` levels of members at most. */
export function buildTree(children: ChildrenOf, root: TermKey, tag: RelationTag, maxDepth: number): RelationTree {
  const grow = (term: TermKey, gloss: string, onPath: ReadonlySet<TermKey>, depth: number): RelationTree => {
    const node: RelationTree = { node: { tag: "term", term }, gloss, children: [] };
    if (depth >= maxDepth) return node;
    const path = new Set(onPath).add(term);
    for (const c of children(term, tag)) {
      if (c.member.tag === "text") node.children.push({ node: c.member, gloss: c.gloss, children: [] });
      else if (path.has(c.member.term)) node.children.push({ node: c.member, gloss: c.gloss, children: [] });
      else node.children.push(grow(c.member.term, c.gloss, path, depth + 1));
    }
    return node;
  };
  return grow(root, "", new Set(), 0);
}
