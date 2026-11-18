// Shared bits for writing a brand-new BOOKSPACE.md. Pure: no Obsidian imports.

export const SUMMARY_NAME = "SUMMARY.md";
import { MANIFEST_NAME as MANIFEST } from "../core/manifestName";

/** A title that is safe inside a double-quoted YAML scalar on one line. */
export function sanitiseTitle(name: string): string {
  return name.replace(/["\\]/g, "").replace(/[\r\n]+/g, " ").trim();
}

/**
 * The frontmatter every new book starts with, followed by a blank line. No `bookspaceTitle`:
 * without one the panel shows the folder name, so renaming the folder renames the book.
 */
export function bookspaceHeader(): string {
  return `---\nbookspaceVersion: 1\n---\n\n`;
}

/** Natural, numeric-aware, case-insensitive compare (`2 < 10`), with a stable tie-break. */
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** Files the book never lists: its own manifest, SUMMARY.md, hidden files and hidden folders. */
export function isSeedable(rel: string): boolean {
  const segs = rel.split("/");
  const name = segs[segs.length - 1];
  if (!/\.md$/i.test(name)) return false;
  if (name === MANIFEST || name.toLowerCase() === SUMMARY_NAME.toLowerCase()) return false;
  return !segs.some((s) => s.startsWith("."));
}
