// Stub/link operations: change an entry's content in place.
import { ITEM, clean, load, out, type Doc, type EditResult } from "./doc";
import { locate } from "./locate";

function replaceContent(d: Doc, line: number, content: string): EditResult | null {
  const m = ITEM.exec(d.lines[line]);
  if (!m) return null;
  const next = `${m[1]}${m[2]}${m[3]}${content}`;
  if (next === d.lines[line]) return null;
  const lines = d.lines.slice();
  lines[line] = next;
  return out(d, lines, line);
}

/** Turn a link entry into a plain `- Title` stub (display title). Null if already a stub. */
export function makeStub(text: string, line: number): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  if (!loc || loc.entry.target === null) return null;
  return replaceContent(d, line, loc.entry.title);
}

/** Replace the entry's content with `linkText` (e.g. `[[Note]]`), keeping indent and bullet. */
export function linkEntry(text: string, line: number, linkText: string): EditResult | null {
  const d = load(text);
  const loc = locate(d.nodes, line);
  const c = clean(linkText);
  if (!loc || !c) return null;
  return replaceContent(d, line, c);
}
