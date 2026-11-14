// "Expand all" / "Collapse all": the `toggled` key set that puts every collapsible node
// (parts, and entries with children) in one state. Pure: no Obsidian imports.
//
// `toggled` holds FLIPS from the default, so the rule is the model's own:
//   entry collapsed = defaultCollapsed(expand, depth) XOR toggled.has(key)
//   part  collapsed = toggled.has(key)

import type { Book, Options } from "./parser";
import { buildItems } from "./modelBuild";
import { defaultCollapsed, partKey } from "./modelEmit";
import type { Built } from "./modelBuild";

export type AllTarget = "expanded" | "collapsed";

const nobody = { resolve: () => null };

function entryKeys(b: Built, options: Options, collapsed: boolean, out: Set<string>): void {
  if (b.children.length && defaultCollapsed(options.expand, b.depth) !== collapsed) out.add(b.key);
  for (const c of b.children) entryKeys(c, options, collapsed, out);
}

/** The toggled set that leaves every part and parent entry expanded or collapsed. */
export function toggledFor(book: Book, options: Options, target: AllTarget): Set<string> {
  const collapsed = target === "collapsed";
  const { items } = buildItems({ book, resolver: nobody, filter: "", activePath: null });
  const out = new Set<string>();
  let parts = 0;
  for (const it of items) {
    if (it.node.type === "part") {
      if (collapsed) out.add(partKey(it.node.title, parts));
      parts += 1;
    } else if (it.built) entryKeys(it.built, options, collapsed, out);
  }
  return out;
}
