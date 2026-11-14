// Shared bits for writing a brand-new SYLLABUS.md. Pure: no Obsidian imports.

export const SUMMARY_NAME = "SUMMARY.md";
const MANIFEST = "SYLLABUS.md";

/** A title that is safe inside a double-quoted YAML scalar on one line. */
export function sanitiseTitle(name: string): string {
  return name.replace(/["\\]/g, "").replace(/[\r\n]+/g, " ").trim();
}

/** The frontmatter every new book starts with, followed by a blank line. */
export function syllabusHeader(name: string): string {
  return `---\nsyllabusVersion: 1\nsyllabusTitle: "${sanitiseTitle(name)}"\n---\n\n`;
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
