// Inserting separators and parts.
import { clean, load, type EditResult } from "./doc";
import { insertLine } from "./padding";

function insertStructural(
  text: string,
  beforeLine: number,
  content: string,
  kind: "part" | "separator",
): EditResult | null {
  const d = load(text);
  if (beforeLine < d.body || beforeLine < 0) return null;
  // Only allow a real boundary: the line of a top-level part, separator or entry, or the end
  // of the file. Never inside a code fence or comment, and never between a parent and its child.
  const end = d.lines.length - (d.lines[d.lines.length - 1] === "" ? 1 : 0);
  const boundaries = new Set(d.nodes.map((n) => n.line));
  if (beforeLine < end && !boundaries.has(beforeLine)) return null;
  const res = insertLine(d, beforeLine, content, kind);
  // A `---` on the very first line of a file without frontmatter would be read as frontmatter,
  // swallowing the content up to the next `---`.
  if (kind === "separator" && d.lines[0]?.trim() !== "---" && res.text.split(/\r?\n/)[0].trim() === "---") {
    return null;
  }
  return res;
}

/** Insert `---` before `beforeLine` (or at end of file), blank-line padded. */
export function insertSeparator(text: string, beforeLine: number): EditResult | null {
  return insertStructural(text, beforeLine, "---", "separator");
}

/** Insert `# Title` before `beforeLine` (or at end of file), blank-line padded. */
export function insertPart(text: string, title: string, beforeLine: number): EditResult | null {
  const t = clean(title);
  if (!t) return null;
  return insertStructural(text, beforeLine, `# ${t}`, "part");
}
