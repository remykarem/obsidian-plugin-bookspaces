// Renaming a part: rewrites only its `# heading` line (SPEC.md section 3 / 6, editing).
import { findPart, locate } from "./locate";
import { DEFAULT_PART_MARK, ITEM, load } from "./doc";

/**
 * The title as it will be written: whitespace (including newlines) collapsed to single spaces,
 * and any leading `#` characters and spaces dropped ("## Foo" gives "Foo"). Because `#` is
 * stripped, a title can never read as a different heading level, and a title of only `#` is
 * empty (rejected). A title of only `-` is kept: `# ---` is still a part heading, not a separator.
 */
export function cleanPartTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").replace(/^[#\s]+/, "").trim();
}

/**
 * Text with the part heading at `line` rewritten to `# newTitle`; everything else (other lines,
 * each line's own ending, even mixed endings) is byte-for-byte unchanged. Null if the line is
 * not a part heading (e.g. inside a fence or the frontmatter), the title is empty, or it is the
 * title the part already has.
 */
export function renamePart(text: string, line: number, newTitle: string): string | null {
  const found = findPart(load(text).nodes, line);
  const title = cleanPartTitle(newTitle);
  if (!found || !title || title === found.part.title) return null;
  const pieces = text.split(/(\r?\n)/); // even slots are lines, odd slots their endings
  pieces[line * 2] = `${/^#{1,2}/.exec(pieces[line * 2])?.[0] ?? DEFAULT_PART_MARK} ${title}`; // keeps the heading level it has
  return pieces.join("");
}

/** The title as it will be written for a stub: whitespace collapsed to single spaces. */
export const cleanStubTitle = (raw: string): string => raw.replace(/\s+/g, " ").trim();

/**
 * Text with the plain stub (`- Title`, no link) at `line` retitled; everything else is byte-for-byte unchanged.
 * Null if the line is not a plain stub, the title is empty or it is the one the stub already has.
 */
export function renameStub(text: string, line: number, newTitle: string): string | null {
  const loc = locate(load(text).nodes, line);
  const title = cleanStubTitle(newTitle);
  if (!loc || loc.entry.target || !title || title === loc.entry.title) return null;
  const pieces = text.split(/(\r?\n)/);
  const m = ITEM.exec(pieces[line * 2] ?? "");
  if (!m || m[4].trim() !== loc.entry.title) return null; // not the plain `- Title` form
  pieces[line * 2] = `${m[1]}${m[2]}${m[3]}${title}`;
  return pieces.join("");
}
