// Seed a new BOOKSPACE.md from a folder's notes. Pure: no Obsidian imports.
//
// Layout rules (documented in SPEC.md section 3a):
//  - notes directly in the folder come first, as top-level entries;
//  - each subfolder becomes a `# Part` heading followed by its notes;
//  - folders deeper than that nest: a deeper folder with an index note (`<name>.md`, `index.md`
//    or `README.md`) becomes that note's entry with the folder's contents as children; without
//    one it becomes a plain-text group entry (`- Name`, a draft stub) holding them;
//  - everything is in natural order (numbers by value, case-insensitive), notes before folders,
//    an index note first. Sub-books (folders with their own BOOKSPACE.md) are skipped.

import { isSeedable, naturalCompare, bookspaceHeader } from "./newBook";
import { MANIFEST_NAME } from "../core/manifestName";

interface Dir {
  name: string;
  files: string[]; // vault-relative paths
  dirs: Dir[];
}

const INDEX_NAMES = ["index", "readme"];
const stem = (p: string) => (p.split("/").pop() ?? p).replace(/\.md$/i, "");

function sortFiles(files: string[]): string[] {
  return [...files].sort((a, b) => naturalCompare(stem(a), stem(b)) || naturalCompare(a, b));
}

/** Build the folder tree for the seedable notes under `root`. */
function buildTree(paths: string[], root: string): Dir {
  const prefix = root ? root + "/" : "";
  const bookDirs = new Set(
    paths.filter((p) => p.startsWith(prefix) && p.endsWith("/" + MANIFEST_NAME)).map((p) => p.slice(0, -MANIFEST_NAME.length)),
  );
  const top: Dir = { name: root.split("/").pop() ?? "", files: [], dirs: [] };
  for (const p of paths) {
    if (!p.startsWith(prefix) || !isSeedable(p.slice(prefix.length))) continue;
    const rel = p.slice(prefix.length);
    const segs = rel.split("/");
    if (segs.slice(0, -1).some((_, i) => bookDirs.has(prefix + segs.slice(0, i + 1).join("/") + "/"))) continue;
    let dir = top;
    for (const seg of segs.slice(0, -1)) {
      let next = dir.dirs.find((d) => d.name === seg);
      if (!next) dir.dirs.push((next = { name: seg, files: [], dirs: [] }));
      dir = next;
    }
    dir.files.push(p);
  }
  return top;
}

function countBasenames(paths: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of paths) counts.set(stem(p).toLowerCase(), (counts.get(stem(p).toLowerCase()) ?? 0) + 1);
  return counts;
}

/** Characters Obsidian cannot put in a wikilink target. */
const UNLINKABLE = /[\[\]|#^\\]/;

/** `[[name]]` when unambiguous; the full path when another note shares the name; a Markdown link for odd names. */
function linkFor(path: string, root: string, counts: Map<string, number>): string {
  const name = stem(path);
  const noExt = path.replace(/\.md$/i, "");
  if (UNLINKABLE.test(noExt)) {
    const rel = root ? path.slice(root.length + 1) : path;
    const url = "./" + rel.split("/").map((s) => encodeURIComponent(s).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))).join("/");
    return `[${name.replace(/[\r\n]/g, " ")}](${url})`;
  }
  return (counts.get(name.toLowerCase()) ?? 0) > 1 ? `[[${noExt}|${name}]]` : `[[${name}]]`;
}

function findIndex(dir: Dir): string | null {
  const own = dir.name.toLowerCase();
  const hit = (n: string) => sortFiles(dir.files).find((f) => stem(f).toLowerCase() === n);
  return hit(own) ?? INDEX_NAMES.map(hit).find(Boolean) ?? null;
}

interface Ctx {
  root: string;
  counts: Map<string, number>;
}

function hasNotes(d: Dir): boolean {
  return d.files.length > 0 || d.dirs.some(hasNotes);
}

/** Entries for a folder's notes and subfolders, at `depth` levels of indent. */
function entryLines(dir: Dir, depth: number, ctx: Ctx, skip: string | null): string[] {
  const pad = "  ".repeat(depth);
  const out = sortFiles(dir.files.filter((f) => f !== skip)).map((f) => `${pad}- ${linkFor(f, ctx.root, ctx.counts)}`);
  for (const d of [...dir.dirs].filter(hasNotes).sort((a, b) => naturalCompare(a.name, b.name))) {
    out.push(...groupLines(d, depth, ctx));
  }
  return out;
}

function groupLines(dir: Dir, depth: number, ctx: Ctx): string[] {
  const pad = "  ".repeat(depth);
  const index = findIndex(dir);
  const head = index ? `${pad}- ${linkFor(index, ctx.root, ctx.counts)}` : `${pad}- ${dir.name.replace(/[\r\n]/g, " ")}`;
  return [head, ...entryLines(dir, depth + 1, ctx, index)];
}

/** Body of a part: its notes (index first), then deeper folders as nested entries. */
function partLines(dir: Dir, ctx: Ctx): string[] {
  const index = findIndex(dir);
  const first = index ? [`- ${linkFor(index, ctx.root, ctx.counts)}`] : [];
  return [`## ${dir.name.replace(/[\r\n]/g, " ")}`, "", ...first, ...entryLines(dir, 0, ctx, index)];
}

/** `paths`: vault-relative paths of every file that may be in the book (non-notes are ignored). */
export function seedFromFolder(paths: string[], root: string): string {
  const tree = buildTree(paths, root);
  const prefix = root ? root + "/" : "";
  const inBook = paths.filter((p) => p.startsWith(prefix) && isSeedable(p.slice(prefix.length)));
  const ctx: Ctx = { root, counts: countBasenames(inBook) };
  const blocks: string[][] = [];
  const rootEntries = entryLines({ ...tree, dirs: [] }, 0, ctx, null);
  if (rootEntries.length) blocks.push(rootEntries);
  for (const d of [...tree.dirs].filter(hasNotes).sort((a, b) => naturalCompare(a.name, b.name))) {
    blocks.push(partLines(d, ctx));
  }
  return bookspaceHeader() + blocks.map((b) => b.join("\n")).join("\n\n") + (blocks.length ? "\n" : "");
}
