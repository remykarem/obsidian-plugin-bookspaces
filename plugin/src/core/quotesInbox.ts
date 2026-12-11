// The quotes inbox (BOOKSPACE_QUOTES.md): a tolerant parser and guarded editors for its blocks. Pure.
//
// A block is an optional comment line directly above a run of `>` lines; blocks are separated by one blank line.
// A final `— ref` paragraph of the quote is its reference. Anything that is not a block is left alone.

import { cleanTag, tagsOf } from "./quoteTags";
import { splitReference } from "./quotes";

export interface InboxQuote {
  /** The comment line (tags included); empty when the block has none. */
  comment: string;
  tags: string[];
  /** The quote without `>` markers and without its reference paragraph. */
  text: string;
  reference?: string;
  /** 0-based line of the block's first line (the comment, else the first `>` line). */
  line: number;
  /** Offsets of the block in the file: its first character and the end of its last `>` line (no line break). */
  start: number;
  end: number;
  /** The block exactly as written. */
  raw: string;
}

/** What the dialog gives: separate fields. */
export interface InboxDraft {
  comment?: string;
  tags?: readonly string[];
  text: string;
  reference?: string;
}

/** Identifies a block for an edit: its line and its exact text. */
export type InboxRef = Pick<InboxQuote, "line" | "raw">;

const QUOTE_LINE = /^\s*>/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const stripMark = (l: string) => l.replace(/^\s*>[ \t]?/, "");

/** Every block of the inbox, in file order. Never throws; what cannot be read is skipped. */
export function parseInbox(text: string): InboxQuote[] {
  const raw = String(text ?? "").split("\n");
  const lines = raw.map((l) => l.replace(/\r$/, ""));
  const starts: number[] = [];
  let at = 0;
  for (const l of raw) {
    starts.push(at);
    at += l.length + 1;
  }
  const out: InboxQuote[] = [];
  let fence: string | null = null;
  let prevEnd = -1; // last line of the previous block
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = FENCE.exec(line);
    if (fence !== null) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null;
      continue;
    }
    if (f && !QUOTE_LINE.test(line)) {
      fence = f[1];
      continue;
    }
    if (!QUOTE_LINE.test(line)) continue;
    let j = i;
    while (j + 1 < lines.length && QUOTE_LINE.test(lines[j + 1])) j++;
    const body = lines.slice(i, j + 1).map(stripMark).join("\n").replace(/^\n+|\n+$/g, "");
    const hasComment = i > 0 && i - 1 > prevEnd && lines[i - 1].trim() !== "" && !QUOTE_LINE.test(lines[i - 1]);
    if (body.trim()) {
      const first = hasComment ? i - 1 : i;
      const comment = hasComment ? lines[i - 1].trim() : "";
      const { text: t, reference } = splitReference(body);
      const end = starts[j] + lines[j].length;
      const q: InboxQuote = { comment, tags: tagsOf(comment), text: t, line: first, start: starts[first], end, raw: "" };
      q.raw = rawOf(text, q);
      if (reference !== undefined) q.reference = reference;
      out.push(q);
      prevEnd = j;
    }
    i = j;
  }
  return out;
}

const rawOf = (text: string, q: Pick<InboxQuote, "start" | "end">): string => String(text).slice(q.start, q.end);
const oneLine = (s: string | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/** The block for `q` (LF line breaks, no trailing break). Tags not already in the comment are added at its end. */
export function formatQuote(q: InboxDraft): string {
  let comment = oneLine(q.comment);
  const have = new Set(tagsOf(comment).map((t) => t.toLowerCase()));
  const add: string[] = [];
  for (const raw of q.tags ?? []) {
    const t = cleanTag(raw);
    if (t && !have.has(t.toLowerCase())) {
      have.add(t.toLowerCase());
      add.push(`#${t}`);
    }
  }
  comment = [comment, ...add].filter(Boolean).join(" ");
  if (comment.startsWith(">")) comment = `\\${comment}`; // would read as a quote line
  const body = String(q.text ?? "").replace(/\r\n?/g, "\n").replace(/^\n+/, "").replace(/\s+$/, "");
  const quote = body ? body.split("\n").map((l) => (l.trim() ? `> ${l}` : ">")) : [];
  const ref = oneLine(q.reference);
  if (ref) quote.push(...(quote.length ? [">"] : []), `> — ${ref}`);
  if (!quote.length) quote.push(">");
  return [...(comment ? [comment] : []), ...quote].join("\n");
}

/** Text pasted from a quote (every line starts with `>`): one level of markers off, so formatting does not double them. */
export function stripQuoteMarkers(text: string): string {
  const lines = String(text ?? "").split(/\r?\n/);
  const filled = lines.filter((l) => l.trim() !== "");
  return filled.length && filled.every((l) => QUOTE_LINE.test(l)) ? lines.map((l) => (l.trim() === "" ? "" : stripMark(l))).join("\n") : lines.join("\n");
}

/** A reference as typed: one line, without a leading dash (it is added on writing). */
export const cleanReference = (s: string): string => oneLine(s).replace(/^(?:[—–]|--)\s*/, "");

const eolOf = (text: string): string => (text.includes("\r\n") ? "\r\n" : "\n");
const withEol = (block: string, eol: string): string => (eol === "\n" ? block : block.replace(/\n/g, eol));

/** The inbox with `q` added as the last block. */
export function appendQuote(text: string, q: InboxDraft): string {
  const eol = eolOf(text);
  const block = withEol(formatQuote(q), eol);
  const base = text.replace(/\s+$/, "");
  return base ? `${base}${eol}${eol}${block}${eol}` : `${block}${eol}`;
}

/** The block `ref` points at, when it is still there. */
function find(text: string, ref: InboxRef): InboxQuote | null {
  return parseInbox(text).find((b) => b.line === ref.line && b.raw === ref.raw) ?? null;
}

/** The inbox with the block `ref` rewritten as `q`; null when the block at that line is no longer `ref.raw`. */
export function replaceQuote(text: string, ref: InboxRef, q: InboxDraft): string | null {
  const b = find(text, ref);
  if (!b) return null;
  return text.slice(0, b.start) + withEol(formatQuote(q), eolOf(text)) + text.slice(b.end);
}

/** The inbox without the block `ref` (and one blank line beside it); null when it is no longer there. */
export function removeQuote(text: string, ref: InboxRef): string | null {
  const b = find(text, ref);
  if (!b) return null;
  const eol = eolOf(text);
  const before = text.slice(0, b.start);
  let after = text.slice(b.end).replace(/^\r?\n/, "");
  after = after.replace(/^[ \t]*\r?\n/, ""); // the blank separator
  if (!after.trim()) return before.trim() ? before.replace(/\s+$/, "") + eol : before + after;
  return before + after;
}
