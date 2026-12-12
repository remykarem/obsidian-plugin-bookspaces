// The members of a list: each top-level item's name (the first bold term, else the text up to a dash or colon) and gloss.
// A member whose name is a defined term is a term member, else a text member. Pure.

import { parseHead, simpleBoldEnd } from "../termHead";
import { resolveForms, type Resolve } from "./relationResolve";
import { plainText, stripTrailingPunct } from "./relationText";
import type { Member } from "./relationTypes";

export interface ParsedMember {
  member: Member;
  gloss: string;
}

const TASK = /^\[[ xX]\][ \t]+/;
/** The first separator of a plain item: a spaced dash, or a colon. */
const SEPARATOR = /\s[—–-]\s|[:：]/u;
/** What may lie between a name and its gloss. */
const GLUE = /^[\s:：]*(?:[—–-]\s+)?/u;

const innerBold = (s: string): string => plainText(s.slice(2, -2)).replace(/[\s:：]+$/u, "").trim();

interface Named {
  forms: string[];
  rest: string;
}

/** `**name**` (and its aliases) at the start: the forms and the text after the head. */
function boldStart(text: string): Named | null {
  const end = simpleBoldEnd(text, 0);
  if (end === null) return null;
  const head = parseHead(text, { start: 0, end });
  const forms = head.forms.map((f) => innerBold(text.slice(f.start, f.end))).filter(Boolean);
  return forms.length ? { forms, rest: text.slice(head.end) } : null;
}

function plainStart(text: string): Named {
  const m = SEPARATOR.exec(text);
  if (!m) return { forms: [stripTrailingPunct(plainText(text))], rest: "" };
  const colon = m[0] === ":" || m[0] === "：";
  return { forms: [stripTrailingPunct(plainText(text.slice(0, m.index)))], rest: text.slice(m.index + (colon ? 1 : 0)) };
}

/** The member an item says, or null when it has no name. `whole`: the name of a plain item is all of its text (example callouts). */
export function parseMember(itemText: string, resolve: Resolve, whole = false): ParsedMember | null {
  const text = itemText.replace(TASK, "").trim();
  if (!text) return null;
  // `whole`: an example is a sentence, so without a bold term its whole text is the name (no split at a dash or colon).
  const { forms, rest } = boldStart(text) ?? (whole ? { forms: [stripTrailingPunct(plainText(text))], rest: "" } : plainStart(text));
  const name = forms[0] ?? "";
  if (!/[\p{L}\p{N}]/u.test(name)) return null;
  const term = resolveForms(forms, resolve);
  return { member: term ? { tag: "term", term } : { tag: "text", text: name }, gloss: plainText(rest.replace(GLUE, "")) };
}
