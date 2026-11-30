// Database folders and file badges (SPEC.md section "Database folders and file badges"). Pure.
//
// A database folder is a folder inside a book (never the book's own root folder) that directly
// contains a `.base` file. Its Markdown pages that the book does not list collapse into one
// Unsorted row for the folder.

export const BASE_EXT = "base";

/** Lower-case extension of a path, "" when it has none. */
export function extOf(path: string): string {
  const name = path.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const nameOf = (path: string): string => path.split("/").pop() ?? path;

/** The pill shown on a row that is a non-Markdown file: its upper-case extension and a short tooltip. */
export function fileBadge(ext: string): { text: string; label: string } {
  const text = ext.toUpperCase();
  return { text, label: ext.toLowerCase() === BASE_EXT ? "Obsidian Base" : `File type: ${text}` };
}

/**
 * The title shown for a `.base` row that has no title of its own: the name of the folder it sits
 * in, or, when it sits directly in the book's root folder, its file name without the extension.
 */
export function baseTitle(path: string, root: string): string {
  const dir = dirOf(path);
  if (dir === root || dir === "") return nameOf(path).replace(/\.base$/i, "");
  return nameOf(dir);
}

/**
 * Database folders of a book: folder path -> the `.base` file that defines it. `paths` are the
 * book's own files. A folder with several `.base` files uses the first by name; the book's root
 * folder and folders under an excluded folder name never qualify.
 */
export function databaseFolders(paths: string[], root: string, exclude: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const bases = paths.filter((p) => extOf(p) === BASE_EXT).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  for (const base of bases) {
    const dir = dirOf(base);
    if (dir === root || out.has(dir)) continue;
    const rel = root ? dir.slice(root.length + 1) : dir;
    if (rel.split("/").some((seg) => exclude.includes(seg))) continue;
    out.set(dir, base);
  }
  return out;
}

/** The deepest database folder that contains this page, or null. */
export function databaseOf(page: string, dbs: Map<string, string>): string | null {
  for (let dir = dirOf(page); dir !== ""; dir = dirOf(dir)) if (dbs.has(dir)) return dir;
  return null;
}

/**
 * A page the manifest lists on its own while the manifest also lists its database's `.base`: the
 * page's deepest database folder (as databaseOf) has its `.base` in `listed`. Returns that
 * database's display title (its folder name), else null. An outer database never counts for a
 * page inside a nested one. `path` must be a Markdown page; the caller skips other files.
 */
export function coveredByListedDatabase(
  path: string,
  dbs: Map<string, string>,
  listed: ReadonlySet<string>,
  root: string,
): CoveredBy | null {
  const dir = databaseOf(path, dbs);
  const base = dir === null ? undefined : dbs.get(dir);
  return base !== undefined && listed.has(base) ? { baseTitle: baseTitle(base, root) } : null;
}

/** What the row's info marker names: the listed database that also holds the page. */
export interface CoveredBy {
  baseTitle: string;
}

export type UnsortedItem = { kind: "page"; path: string } | { kind: "database"; folder: string; base: string };

/**
 * What the Unsorted group lists. `pages`: the book's Markdown pages; `listed`: every path the
 * manifest links to. Unlisted pages outside any database folder stay as they are. Pages inside a
 * database folder never show one by one: the folder is ONE row for its `.base` (the `.base` is
 * itself a file the book has not placed), whether or not the manifest lists the notes inside it.
 * That row is hidden only once the manifest lists the `.base` itself. Sorted by path (a folder
 * row by its folder path).
 */
export function groupUnsorted(pages: string[], dbs: Map<string, string>, listed: ReadonlySet<string>): UnsortedItem[] {
  const items: UnsortedItem[] = [];
  for (const path of pages) {
    if (!listed.has(path) && databaseOf(path, dbs) === null) items.push({ kind: "page", path });
  }
  for (const [folder, base] of dbs) if (!listed.has(base)) items.push({ kind: "database", folder, base });
  const key = (it: UnsortedItem) => (it.kind === "page" ? it.path : it.folder);
  return items.sort((a, b) => key(a).localeCompare(key(b)));
}
