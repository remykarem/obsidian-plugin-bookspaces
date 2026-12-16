// The nearest Markdown heading above a line of a page. Pure.

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^\s{0,3}#{1,6}(?:[ \t]+(.*?))?[ \t]*$/;

/** A heading's text as plain text: closing `#`s, links, emphasis, code and highlight marks removed. */
export function plainHeading(raw: string): string {
  return raw
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2")
    .replace(/!?\[\[([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|==|~~|`)/g, "")
    .replace(/(^|\s)[*_]|[*_](?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first line after the frontmatter (0 when the page has none). */
function bodyStart(lines: readonly string[]): number {
  if (lines[0]?.trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) if (/^(---|\.\.\.)\s*$/.test(lines[i])) return i + 1;
  return 0;
}

/**
 * For every line, the plain text of the closest heading at or above it ("" when there is none). Lines in the
 * frontmatter, in fenced code, in `<!-- -->` and `%% %%` comments are not headings (and have the heading above them).
 */
export function headingsByLine(lines: readonly string[]): string[] {
  const out: string[] = new Array(lines.length).fill("");
  let current = "";
  let fence: string | null = null;
  let html = false;
  let percent = false;
  for (let i = bodyStart(lines); i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, "");
    out[i] = current;
    if (fence !== null) {
      const f = FENCE.exec(line);
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null;
      continue;
    }
    if (html) {
      if (line.includes("-->")) html = false;
      continue;
    }
    if (percent) {
      if (line.includes("%%")) percent = false;
      continue;
    }
    const f = FENCE.exec(line);
    if (f) {
      fence = f[1];
      continue;
    }
    const t = line.trim();
    if (t.startsWith("<!--") && !t.includes("-->")) {
      html = true;
      continue;
    }
    if (t.startsWith("%%") && t.indexOf("%%", 2) < 0) {
      percent = true;
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      current = plainHeading(h[1] ?? "");
      out[i] = current;
    }
  }
  return out;
}

/** The nearest heading at or above 0-based `line` of `text` ("" when none). */
export const nearestHeading = (text: string, line: number): string => headingsByLine(text.split("\n"))[line] ?? "";
