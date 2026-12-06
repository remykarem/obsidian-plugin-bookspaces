// The Obsidian-facing half of the book index: finds books, resolves entries to
// files, and works out which pages are "Unsorted".

import { App, TFile, normalizePath } from "obsidian";
import type { DisplayTitle, Resolver, Resolved } from "../core/model";
import type { Target } from "../core/parser";
import { BASE_EXT, baseTitle, databaseFolders } from "../core/databaseFolders";

import { CONCEPTS_NAME, MANIFEST_NAME, isBookFile } from "../core/manifestName";
export { CONCEPTS_NAME, MANIFEST_NAME, isBookFile };

/** Folder path of a file's parent, with the vault root as "". */
export function rootOf(file: TFile): string {
  const p = file.parent;
  return !p || p.isRoot() ? "" : p.path;
}

export function isInside(root: string, path: string): boolean {
  return root === "" ? true : path.startsWith(root + "/");
}

export function findManifests(app: App): TFile[] {
  return app.vault
    .getMarkdownFiles()
    .filter((f) => f.name === MANIFEST_NAME)
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** The book (by root folder) that owns a path: the deepest root containing it. */
export function owningRoot(roots: string[], path: string): string | null {
  let best: string | null = null;
  for (const r of roots) {
    if (isInside(r, path) && (best === null || r.length > best.length)) best = r;
  }
  return best;
}

function joinRelative(root: string, rel: string): string {
  const parts = (root ? root.split("/") : []).concat(rel.split("/"));
  const out: string[] = [];
  for (const seg of parts) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  return out.join("/");
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** True when a page has no content (an empty file, or only a heading). */
function isEmptyPage(app: App, file: TFile): boolean {
  if (file.extension !== "md") return false;
  const cache = app.metadataCache.getFileCache(file);
  if (!cache) return false; // not indexed yet: don't guess
  const sections = (cache.sections ?? []).filter((s) => s.type !== "yaml");
  return sections.length === 0 || (sections.length === 1 && sections[0].type === "heading");
}

export function makeResolver(app: App, manifest: TFile): Resolver {
  const root = rootOf(manifest);
  const toResolved = (f: TFile): Resolved => {
    const base: Resolved = { path: f.path, empty: isEmptyPage(app, f) };
    return f.extension.toLowerCase() === "md" ? base : { ...base, ext: f.extension.toLowerCase() };
  };
  return {
    resolve(t: Target): Resolved | null {
      if (t.kind === "external") return null;
      if (t.kind === "wikilink") {
        const f = app.metadataCache.getFirstLinkpathDest(t.link, manifest.path);
        return f ? toResolved(f) : null;
      }
      const rel = safeDecode(t.path.split("#")[0].split("?")[0]);
      const direct = app.vault.getAbstractFileByPath(normalizePath(joinRelative(root, rel)));
      if (direct instanceof TFile) return toResolved(direct);
      const viaLinkpath = app.metadataCache.getFirstLinkpathDest(rel, manifest.path);
      return viaLinkpath ? toResolved(viaLinkpath) : null;
    },
  };
}

function belongsToBook(f: TFile, root: string, allRoots: string[], exclude: string[]): boolean {
  if (isBookFile(f.name)) return false;
  if (!isInside(root, f.path)) return false;
  if (owningRoot(allRoots, f.path) !== root) return false;
  const rel = root ? f.path.slice(root.length + 1) : f.path;
  const folders = rel.split("/").slice(0, -1);
  return !folders.some((seg) => exclude.includes(seg));
}

/** Pages that belong to the book at `root` (deepest-root ownership, minus excluded folders). */
export function bookPages(app: App, root: string, allRoots: string[], exclude: string[]): TFile[] {
  return app.vault.getMarkdownFiles().filter((f) => belongsToBook(f, root, allRoots, exclude));
}

/** The book's database folders (folder path -> its `.base` path): see core/databaseFolders.ts. */
export function bookDatabaseFolders(app: App, root: string, allRoots: string[], exclude: string[]): Map<string, string> {
  const bases = app.vault
    .getFiles()
    .filter((f) => f.extension.toLowerCase() === BASE_EXT && belongsToBook(f, root, allRoots, exclude))
    .map((f) => f.path);
  return databaseFolders(bases, root, exclude);
}

/**
 * A page's display title: the `title` property if it has one, else its first level-1 heading,
 * else the file name. Used wherever a page is shown by name instead of by its file name.
 */
export function pageTitle(app: App, file: TFile): string {
  const cache = app.metadataCache.getFileCache(file);
  const fromProperty = cache?.frontmatter?.title;
  if (typeof fromProperty === "string" && fromProperty.trim()) return fromProperty.trim();
  const heading = cache?.headings?.find((h) => h.level === 1)?.heading;
  return heading?.trim() || file.basename;
}

/** The title an Unsorted row shows for a file: a `.base` shows its folder's name, a page its live title. */
export function unsortedTitle(app: App, file: TFile, root: string): string {
  return file.extension.toLowerCase() === BASE_EXT ? baseTitle(file.path, root) : pageTitle(app, file);
}

/**
 * Live title for a bare-link entry: a `.base` shows its folder's name (or its file name without the
 * extension in the book's root folder); an indexed Markdown page shows its page title; else null
 * (the caller shows the basename).
 */
export function makeDisplayTitle(app: App, manifest: TFile): DisplayTitle {
  const resolver = makeResolver(app, manifest);
  return (entry) => {
    if (entry.titled || !entry.target || entry.target.kind === "external") return null;
    const hit = resolver.resolve(entry.target);
    const file = hit && app.vault.getAbstractFileByPath(hit.path);
    if (!(file instanceof TFile)) return null;
    if (file.extension.toLowerCase() === BASE_EXT) return baseTitle(file.path, rootOf(manifest));
    if (file.extension !== "md") return null;
    return app.metadataCache.getFileCache(file) ? pageTitle(app, file) : null;
  };
}
