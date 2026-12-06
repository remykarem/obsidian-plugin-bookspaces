// The book's concepts file (BOOKSPACE_CONCEPTS.md): one `- **term** — definition` per line. Pure parser and serializer.
// Lines that are not concepts (a heading, a note, a blank line) are left alone by every edit.

/** One concept line. */
export interface Concept {
  term: string;
  /** Empty when the line has none: the concept is still to be defined. */
  definition: string;
  /** 0-based line in the file. */
  line: number;
  /** Offsets in the file text of the whole `**term**` (markers included), end exclusive. */
  start: number;
  end: number;
  /** Column of `start` in its line. */
  ch: number;
  /** Offset of the start of the line. */
  lineStart: number;
}

/** `- **term**`, then nothing, or a dash (em, en, or a hyphen with spaces around it) and the definition. `*` bullets are accepted. */
const LINE = /^(\s*[-*]\s+)\*\*((?:(?!\*\*).)+?)\*\*\s*(?:(?:[—–]|(?<=\s)-(?=\s|$))\s*(.*))?$/;

const stripCr = (l: string) => l.replace(/\r$/, "");
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** A term as it is written to the file: one line, no bold markers, trimmed. */
export const cleanTerm = (term: string): string => oneLine(term.replace(/\*\*/g, ""));
/** A definition as it is written to the file: one line, trimmed. */
export const cleanDefinition = (definition: string): string => oneLine(definition);

/** The key two concepts are compared by. */
export const termKey = (term: string): string => cleanTerm(term).toLowerCase();

/** The concept on one line of text, or null. `lineNo`, `lineStart` fill in the position. */
function parseLine(raw: string, lineNo: number, lineStart: number): Concept | null {
  const m = LINE.exec(stripCr(raw));
  if (!m) return null;
  const term = oneLine(m[2]);
  if (!term) return null;
  const ch = m[1].length;
  return {
    term,
    definition: oneLine(m[3] ?? ""),
    line: lineNo,
    start: lineStart + ch,
    end: lineStart + ch + m[2].length + 4,
    ch,
    lineStart,
  };
}

/** Every concept of the text, in file order. Duplicates are all kept. */
export function parseConcepts(text: string): Concept[] {
  const out: Concept[] = [];
  let offset = 0;
  text.split("\n").forEach((raw, i) => {
    const c = parseLine(raw, i, offset);
    if (c) out.push(c);
    offset += raw.length + 1;
  });
  return out;
}

/** The line to write: `- **term** — definition`, or `- **term**` without one. */
export function formatConcept(term: string, definition = ""): string {
  const t = cleanTerm(term);
  const d = cleanDefinition(definition);
  return d ? `- **${t}** — ${d}` : `- **${t}**`;
}

/** The first concept with this term (case-insensitive), or undefined. */
export const findConcept = (concepts: readonly Concept[], term: string): Concept | undefined =>
  concepts.find((c) => termKey(c.term) === termKey(term));

/** Concepts whose term or definition contains `filter` (case-insensitive). */
export function filterConcepts<T extends Pick<Concept, "term" | "definition">>(concepts: T[], filter: string): T[] {
  const f = filter.trim().toLowerCase();
  if (!f) return concepts;
  return concepts.filter((c) => c.term.toLowerCase().includes(f) || c.definition.toLowerCase().includes(f));
}

/** The text with a concept line added at the end; every other line stays as it is. */
export function appendConcept(text: string, term: string, definition = ""): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const line = formatConcept(term, definition);
  if (text === "") return line + eol;
  return (/\n$/.test(text) ? text : text + eol) + line + eol;
}

/** What a line is expected to hold, so an edit from a stale list does not hit another line. */
export interface ConceptExpect {
  term: string;
  definition: string;
}

function lineIs(raw: string | undefined, line: number, expect: ConceptExpect): boolean {
  const c = raw === undefined ? null : parseLine(raw, line, 0);
  return !!c && termKey(c.term) === termKey(expect.term) && c.definition === cleanDefinition(expect.definition);
}

/** The text with the concept on `line` rewritten; null when that line no longer holds `expect`. */
export function replaceConceptLine(text: string, line: number, expect: ConceptExpect, term: string, definition = ""): string | null {
  const lines = text.split("\n");
  if (!lineIs(lines[line], line, expect)) return null;
  lines[line] = formatConcept(term, definition) + (lines[line].endsWith("\r") ? "\r" : "");
  return lines.join("\n");
}

/** The text without the concept on `line`; null when that line no longer holds `expect`. */
export function removeConceptLine(text: string, line: number, expect: ConceptExpect): string | null {
  const lines = text.split("\n");
  if (!lineIs(lines[line], line, expect)) return null;
  lines.splice(line, 1);
  return lines.join("\n");
}
