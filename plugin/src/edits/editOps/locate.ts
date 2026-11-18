// Finding entries and parts in the parsed tree by their 0-based line.
import type { Entry, Node, Part } from "../../core/parser";
import { partScopeEnd } from "../../core/partScope";

export function endLine(e: Entry): number {
  return e.children.length ? endLine(e.children[e.children.length - 1]) : e.line;
}

export interface Loc {
  entry: Entry;
  siblings: Entry[];
  index: number;
  parent: Entry | null;
}

function search(list: Entry[], parent: Entry | null, line: number): Loc | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].line === line) return { entry: list[i], siblings: list, index: i, parent };
    const r = search(list[i].children, list[i], line);
    if (r) return r;
  }
  return null;
}

/** Top-level entries form sibling groups: runs not interrupted by a part or separator. */
export function locate(nodes: Node[], line: number): Loc | null {
  let run: Entry[] = [];
  const flush = () => {
    const r = search(run, null, line);
    run = [];
    return r;
  };
  for (const n of nodes) {
    if (n.type === "entry") run.push(n);
    else {
      const r = flush();
      if (r) return r;
    }
  }
  return flush();
}

/** A part and the top-level entries it owns (up to the first separator or the next part). */
export function findPart(nodes: Node[], line: number): { part: Part; group: Entry[] } | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.type === "part" && n.line === line) {
      return { part: n, group: nodes.slice(i + 1, partScopeEnd(nodes, i)) as Entry[] };
    }
  }
  return null;
}
