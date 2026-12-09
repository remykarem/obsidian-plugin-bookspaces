// Plan for "Convert note into a Bookspace": which folders and notes to create and what BOOKSPACE.md says.
// Pure: no Obsidian imports. Rules are in SPEC.md section 3b.

import { bookspaceHeader } from "../bookCreation/newBook";
import { sanitiseFileName } from "../bookCreation/newPage";
import { aliasSafe } from "../titles/refreshTitles";
import { splitAt, type ParsedNote, type Section } from "./explodeParse";

export interface PlanFile {
  path: string;
  content: string;
  title: string;
}

/** One line of the book: a link to a page, or (path null) a plain-text stub. Depth 0 is top level. */
export interface Item {
  depth: number;
  title: string;
  path: string | null;
}

/** Items that sit before the first part (part null), or one `# Part` with its items. */
export interface Block {
  part: string | null;
  items: Item[];
}

export interface ExplodePlan {
  bookFolder: string;
  manifestPath: string;
  /** every folder to create, parents first, the book folder first */
  folders: string[];
  files: PlanFile[];
  blocks: Block[];
  stubs: number;
}

export type LinkWriter = (path: string, title: string) => string;

interface Node {
  level: number;
  title: string;
  content: string[];
  children: Node[];
}

import { MANIFEST_NAME as MANIFEST } from "../core/manifestName";
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name);
const hasText = (lines: string[]) => lines.length > 0;

// ------------------------------------------------------------------ tree

/** Nest sections by level: each goes under the nearest shallower one; depth-`part` ones start blocks. */
function buildBlocks(sections: Section[], part: number): { head: Node[]; parts: Node[] } {
  const head: Node[] = [];
  const parts: Node[] = [];
  const stack: Node[] = [];
  for (const s of sections) {
    const node: Node = {
      level: s.heading.level,
      title: aliasSafe(s.heading.title) || "Untitled",
      content: s.content,
      children: [],
    };
    while (stack.length && stack[stack.length - 1].level >= node.level) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else (node.level === part ? parts : head).push(node);
    stack.push(node);
  }
  return { head, parts };
}

// ------------------------------------------------------------------ names

/** Hands out names that are unique in a folder, ignoring case: `Name`, `Name 2`, `Name 3`... */
class Names {
  private used = new Set<string>();
  constructor(reserved: string[] = []) {
    reserved.forEach((r) => this.used.add(r.toLowerCase()));
  }
  take(title: string): string {
    const base = sanitiseFileName(title);
    for (let n = 1; ; n++) {
      const name = n === 1 ? base : `${base} ${n}`;
      if (!this.used.has(name.toLowerCase())) {
        this.used.add(name.toLowerCase());
        return name;
      }
    }
  }
}

// ------------------------------------------------------------------ building

class Builder {
  files: PlanFile[] = [];
  stubs = 0;

  private page(dir: string, name: string, title: string, content: string[]): string {
    const path = join(dir, `${name}.md`);
    this.files.push({ path, title, content: content.join("\n") + "\n" });
    return path;
  }

  /** Items for `nodes` placed in folder `dir`, at `depth`. */
  items(nodes: Node[], dir: string, depth: number, names: Names): Item[] {
    return nodes.flatMap((n) => this.item(n, dir, depth, names));
  }

  private item(n: Node, dir: string, depth: number, names: Names): Item[] {
    const hasContent = hasText(n.content);
    if (!hasContent && n.children.length === 0) {
      this.stubs++;
      return [{ depth, title: n.title, path: null }];
    }
    const name = names.take(n.title);
    let path: string | null = null;
    if (hasContent) path = this.page(dir, name, n.title, n.content);
    else this.stubs++;
    const kids = this.items(n.children, join(dir, name), depth + 1, new Names());
    return [{ depth, title: n.title, path }, ...kids];
  }

  /** A Part: its folder, an intro page named after it when it has text, then its entries. */
  part(n: Node, dir: string, names: Names): Block {
    const name = names.take(n.title);
    const folder = join(dir, name);
    const inner = new Names();
    const items: Item[] = [];
    if (hasText(n.content)) {
      const intro = inner.take(name);
      items.push({ depth: 0, title: n.title, path: this.page(folder, intro, n.title, n.content) });
    }
    items.push(...this.items(n.children, folder, 0, inner));
    return { part: n.title, items };
  }
}

// ------------------------------------------------------------------ plan

export interface ExplodeInput {
  note: ParsedNote;
  /** deepest heading level to split at */
  level: number;
  /** the Part level (shallowest heading level in the note) */
  partLevel: number;
  /** the original note's file name without extension */
  noteName: string;
  /** folder of the original note ("" for the vault root) */
  dir: string;
  /** every path in the vault; used to keep the new book folder from colliding */
  existing: Iterable<string>;
}

/** `<dir>/<note name>`, or with ` 2`, ` 3`... when that path (or one under it) already exists. */
function freeBookFolder(dir: string, noteName: string, existing: Iterable<string>): string {
  const taken = new Set<string>();
  for (const p of existing) {
    const parts = p.toLowerCase().split("/");
    for (let i = 1; i <= parts.length; i++) taken.add(parts.slice(0, i).join("/"));
  }
  const base = sanitiseFileName(noteName);
  for (let n = 1; ; n++) {
    const path = join(dir, n === 1 ? base : `${base} ${n}`);
    if (!taken.has(path.toLowerCase())) return path;
  }
}

function foldersOf(book: string, files: PlanFile[]): string[] {
  const out = [book];
  for (const f of files) {
    const segs = f.path.slice(book.length + 1).split("/").slice(0, -1);
    segs.forEach((_s, i) => {
      const p = join(book, segs.slice(0, i + 1).join("/"));
      if (!out.includes(p)) out.push(p);
    });
  }
  return out;
}

export function planExplode(input: ExplodeInput): ExplodePlan {
  const book = freeBookFolder(input.dir, input.noteName, input.existing);
  const { preamble, sections } = splitAt(input.note, input.level);
  const { head, parts } = buildBlocks(sections, input.partLevel);
  const b = new Builder();
  const names = new Names([MANIFEST.replace(/\.md$/, "")]);
  const blocks: Block[] = [];
  const top: Item[] = [];
  if (hasText(preamble)) {
    const n = names.take(input.noteName);
    top.push({ depth: 0, title: aliasSafe(input.noteName) || "Untitled", path: join(book, `${n}.md`) });
    b.files.push({ path: join(book, `${n}.md`), title: input.noteName, content: preamble.join("\n") + "\n" });
  }
  top.push(...b.items(head, book, 0, names));
  if (top.length) blocks.push({ part: null, items: top });
  for (const p of parts) blocks.push(b.part(p, book, names));
  return {
    bookFolder: book,
    manifestPath: join(book, MANIFEST),
    folders: foldersOf(book, b.files),
    files: b.files,
    blocks,
    stubs: b.stubs,
  };
}

// ------------------------------------------------------------------ BOOKSPACE.md text

function itemLine(i: Item, link: LinkWriter): string {
  return `${"  ".repeat(i.depth)}- ${i.path === null ? i.title : link(i.path, i.title)}`;
}

function blockLines(b: Block, link: LinkWriter): string[] {
  const lines = b.items.map((i) => itemLine(i, link));
  if (b.part === null) return lines;
  return lines.length ? [`## ${b.part}`, "", ...lines] : [`## ${b.part}`];
}

/** The text of BOOKSPACE.md, with `link` writing each page's link. */
export function renderBookspace(plan: ExplodePlan, link: LinkWriter): string {
  const blocks = plan.blocks.map((b) => blockLines(b, link).join("\n"));
  return bookspaceHeader() + blocks.join("\n\n") + (blocks.length ? "\n" : "");
}

/** Wikilinks: the bare name when no other note in the vault or plan has it, else the full path. */
export function wikilinkWriter(plan: ExplodePlan, existing: Iterable<string>): LinkWriter {
  const stem = (p: string) => (p.split("/").pop() ?? p).replace(/\.md$/i, "").toLowerCase();
  const counts = new Map<string, number>();
  for (const p of [...existing].filter((p) => /\.md$/i.test(p)).concat(plan.files.map((f) => f.path))) {
    counts.set(stem(p), (counts.get(stem(p)) ?? 0) + 1);
  }
  return (path) => {
    const name = (path.split("/").pop() ?? path).replace(/\.md$/i, "");
    return (counts.get(name.toLowerCase()) ?? 0) > 1 ? `[[${path.replace(/\.md$/i, "")}|${name}]]` : `[[${name}]]`;
  };
}

/** The plan's BOOKSPACE.md in wikilink style (what the dialog previews). */
export function bookspaceText(plan: ExplodePlan, existing: Iterable<string> = []): string {
  return renderBookspace(plan, wikilinkWriter(plan, existing));
}

/** "12 pages, 3 stubs, 4 folders" (folders include the book's own). */
export function planSummary(plan: ExplodePlan): string {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return [n(plan.files.length, "page", "pages"), n(plan.stubs, "stub", "stubs"), n(plan.folders.length, "folder", "folders")].join(", ");
}

/** The first `max` lines of the book's body (after the frontmatter), with a note when cut. */
export function previewBody(text: string, max = 15): string {
  const body = text.replace(/^---\n[\s\S]*?\n---\n\n?/, "").replace(/\n+$/, "");
  const lines = body.split("\n");
  return lines.length <= max ? body : lines.slice(0, max).join("\n") + `\n… (${lines.length - max} more lines)`;
}
