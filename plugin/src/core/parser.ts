// Pure parser for BOOKSPACE.md (see SPEC.md section 3). No Obsidian imports.

import { readFrontmatter } from "./frontmatter";
import { DEFAULT_OPTIONS, toOptions, type Options, type StubKind } from "./options";

export { DEFAULT_OPTIONS };
export type { Options, StubKind };

/** What an entry points at. `null` target on an Entry means a plain-text stub. */
export type Target =
  | { kind: "wikilink"; link: string }
  | { kind: "md"; path: string }
  | { kind: "external"; url: string };

export interface Entry {
  type: "entry";
  title: string;
  /** false for a bare `[[Note]]` (or `[[Note|]]`): `title` is then only the file name, and the nav shows the page's live title. */
  titled: boolean;
  target: Target | null;
  children: Entry[];
  line: number; // 0-based line in the source
}
export interface Part {
  type: "part";
  title: string;
  line: number;
}
export interface Separator {
  type: "separator";
  line: number;
}
export type Node = Part | Separator | Entry;

export interface Book {
  options: Options;
  nodes: Node[];
  warnings: string[];
}

// ----------------------------------------------------------------- body rules

const SEPARATOR = /^-{3,}\s*$/;
// A Part is an H2 (`## Title`, what the plugin writes) or an H1 (`# Title`, the mdBook way, still read and kept as it is).
const PART = /^#{1,2}[ \t]+(.+?)\s*$/;
const ITEM = /^([ \t]*)[-*+][ \t]+(.*?)\s*$/;
const WIKILINK = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]$/;
// Path may contain one level of balanced parentheses, e.g. ./a_(b).md
const MDLINK = /^\[(.*)\]\(((?:[^()]|\([^()]*\))*)\)$/;
const FENCE = /^\s*(```|~~~)/;

function indentWidth(ws: string): number {
  let w = 0;
  for (const ch of ws) w += ch === "\t" ? 4 : 1;
  return w;
}

function basename(link: string): string {
  const i = link.lastIndexOf("/");
  return (i >= 0 ? link.slice(i + 1) : link).trim();
}

/** Drops an optional link title: `a.md "Title"` becomes `a.md`. */
function stripLinkTitle(path: string): string {
  const m = path.match(/^(\S+)\s+(?:"[^"]*"|'[^']*')$/);
  return m ? m[1] : path;
}

function parseItemContent(content: string, line: number, warnings: string[]): Entry {
  const w = content.match(WIKILINK);
  if (w) {
    const link = w[1].trim();
    const display = w[2]?.trim();
    return {
      type: "entry",
      title: display || basename(link),
      titled: !!display,
      target: { kind: "wikilink", link },
      children: [],
      line,
    };
  }
  const m = content.match(MDLINK);
  if (m) {
    let path = stripLinkTitle(m[2].trim());
    if (path.startsWith("<") && path.endsWith(">")) path = path.slice(1, -1);
    const title = m[1].trim();
    if (!path) return { type: "entry", title, titled: true, target: null, children: [], line };
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) {
      return { type: "entry", title, titled: true, target: { kind: "external", url: path }, children: [], line };
    }
    return { type: "entry", title, titled: true, target: { kind: "md", path }, children: [], line };
  }
  // Plain text: a draft stub. A leading link with trailing text is almost certainly a mistake.
  if (/^\[\[|^\[[^\]]*\]\(/.test(content)) {
    warnings.push(
      `line ${line + 1}: link followed by other text is treated as a stub: ${content.slice(0, 60)}`,
    );
  }
  return { type: "entry", title: content, titled: true, target: null, children: [], line };
}

type Stack = { indent: number; entry: Entry }[];

interface Scan {
  inFence: boolean;
  inComment: boolean;
}

/** Updates fence/comment state; true when the line is skipped. */
function skipLine(line: string, st: Scan): boolean {
  if (st.inComment) {
    if (line.includes("-->")) st.inComment = false;
    return true;
  }
  if (FENCE.test(line)) {
    st.inFence = !st.inFence;
    return true;
  }
  if (st.inFence || !line.trim()) return true;
  if (line.trim().startsWith("<!--")) {
    if (!line.includes("-->")) st.inComment = true;
    return true;
  }
  return false;
}

function addEntry(entry: Entry, indent: number, stack: Stack, nodes: Node[]): void {
  while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
  if (stack.length) stack[stack.length - 1].entry.children.push(entry);
  else nodes.push(entry);
  stack.push({ indent, entry });
}

/** Parses one non-skipped line into `nodes`, or warns when it is not understood. */
function parseLine(line: string, i: number, nodes: Node[], stack: Stack, warnings: string[]): void {
  if (SEPARATOR.test(line)) {
    nodes.push({ type: "separator", line: i });
    stack.length = 0;
    return;
  }
  const part = line.match(PART);
  if (part) {
    nodes.push({ type: "part", title: part[1], line: i });
    stack.length = 0;
    return;
  }
  const item = line.match(ITEM);
  if (item) {
    addEntry(parseItemContent(item[2], i, warnings), indentWidth(item[1]), stack, nodes);
    return;
  }
  warnings.push(`line ${i + 1}: not understood, ignored: ${line.trim().slice(0, 60)}`);
}

export function parseBookspace(text: string): Book {
  const { lines, fm } = readFrontmatter(text);
  const warnings: string[] = [];
  const options = toOptions(fm.raw, warnings);
  const nodes: Node[] = [];
  const stack: Stack = [];
  const scan: Scan = { inFence: false, inComment: false };
  for (let i = fm.start; i < lines.length; i++) {
    if (!skipLine(lines[i], scan)) parseLine(lines[i], i, nodes, stack, warnings);
  }
  return { options, nodes, warnings };
}

/** Walk every entry in the book, depth-first. */
export function walkEntries(
  nodes: Node[],
  fn: (entry: Entry, depth: number) => void,
): void {
  const visit = (e: Entry, depth: number) => {
    fn(e, depth);
    for (const c of e.children) visit(c, depth + 1);
  };
  for (const n of nodes) if (n.type === "entry") visit(n, 0);
}
