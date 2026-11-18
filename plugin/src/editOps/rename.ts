// Renaming a part: rewrites only its `# heading` line (SPEC.md section 3 / 6, editing).
import { findPart } from "./locate";
import { load } from "./doc";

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
  pieces[line * 2] = `# ${title}`;
  return pieces.join("");
}
