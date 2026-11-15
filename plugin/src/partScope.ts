// What a `# Part` owns: its heading plus the entries after it, up to the first `---` separator
// or the next part heading, whichever comes first (SPEC.md section 3). Entries after a separator
// that has no new heading belong to no part. Generic so it works on nodes and on built items.

/** Index just past the last node the part at `nodes[i]` owns. */
export function partScopeEnd(nodes: { type: string }[], i: number): number {
  let j = i + 1;
  while (j < nodes.length && nodes[j].type === "entry") j++;
  return j;
}
