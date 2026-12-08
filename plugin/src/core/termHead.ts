// The head of a term: the part of a line that introduces it. A main term (a bold span) can be followed by aliases, each a
// bold span of its own. The shapes are a table (SHAPES): a new shape is a new row. Pure; offsets index into the given text.
//
//   **main** / **a1** / **a2** — definition
//   **main** (aka "**a1**", "**a2**") — definition      (label: aka, or n. v. adj. abbr. sing. pl. ...; quotes optional; `,` or `;`)
//   **main** (“**a1**”) — definition, **main** (**a1**) — definition   (label and quotes are both optional)
//   A **main** (aka "**a1**") is something               (the same shapes work mid-sentence)

import { skipLabel } from "./termLabels";
import { skipCloseQuote, skipOpenQuote } from "./termQuotes";

/** A bold span, markers included, end exclusive. */
export interface Span {
  start: number;
  end: number;
}

/** The head: its forms (the main term first, then the aliases) and where it ends. */
export interface Head {
  forms: Span[];
  end: number;
}

/** Where the bold span starting at `pos` ends, or null when no (usable) bold span starts there. */
export type BoldEnd = (text: string, pos: number) => number | null;

interface Cursor {
  pos: number;
  forms: Span[];
}

/** One shape: read what follows the head so far, or null when it does not follow. */
type Shape = (text: string, at: Cursor, boldEnd: BoldEnd) => Cursor | null;

/** The most forms (main term plus aliases) one head takes. */
export const HEAD_FORMS_MAX = 12;

const BOLD = /\*\*(?:(?!\*\*)[^\n])+?\*\*/y;

/** A `**bold**` span read straight from the text (for a line read on its own, such as a concept line). */
export function simpleBoldEnd(text: string, pos: number): number | null {
  BOLD.lastIndex = pos;
  return BOLD.test(text) ? BOLD.lastIndex : null;
}

const skipSpace = (text: string, i: number): number => {
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
};

const add = (at: Cursor, start: number, end: number): Cursor => ({ pos: end, forms: [...at.forms, { start, end }] });

/** `/ **alias**` */
const slashed: Shape = (text, at, boldEnd) => {
  const i = skipSpace(text, at.pos);
  if (text[i] !== "/") return null;
  const j = skipSpace(text, i + 1);
  const end = boldEnd(text, j);
  return end === null ? null : add(at, j, end);
};

/**
 * `(label "**alias**", "**alias**")`: every item bold, nothing else inside the parentheses. The label and the quotes are both
 * optional, so `(**alias**)` is an alias list too; a parenthetical with any plain text in it is not.
 */
const labelled: Shape = (text, at, boldEnd) => {
  let i = skipSpace(text, at.pos);
  if (text[i] !== "(") return null;
  const open = skipSpace(text, i + 1);
  let cur = at;
  i = skipSpace(text, skipLabel(text, open) ?? open);
  for (;;) {
    const from = skipOpenQuote(text, i);
    const end = boldEnd(text, from);
    if (end === null) return null;
    cur = add(cur, from, end);
    i = skipSpace(text, skipCloseQuote(text, end));
    if (text[i] === ")") return { pos: i + 1, forms: cur.forms };
    if (text[i] !== "," && text[i] !== ";") return null;
    i = skipSpace(text, i + 1);
  }
};

/** The shapes an alias list can take after the main term, tried in turn and repeatedly. */
export const SHAPES: Shape[] = [slashed, labelled];

/** The head whose main term is the bold span `main`: just that span when no alias follows. */
export function parseHead(text: string, main: Span, boldEnd: BoldEnd = simpleBoldEnd): Head {
  let cur: Cursor = { pos: main.end, forms: [main] };
  for (let more = true; more && cur.forms.length < HEAD_FORMS_MAX; ) {
    more = false;
    for (const shape of SHAPES) {
      const next = shape(text, cur, boldEnd);
      if (!next) continue;
      cur = next;
      more = true;
      break;
    }
  }
  return { forms: cur.forms.slice(0, HEAD_FORMS_MAX), end: cur.pos };
}
