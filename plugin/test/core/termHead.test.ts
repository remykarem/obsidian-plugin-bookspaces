import { describe, expect, it } from "vitest";
import { skipLabel } from "../../src/core/termLabels";
import { skipCloseQuote, skipOpenQuote } from "../../src/core/termQuotes";
import { parseHead, simpleBoldEnd, type Head } from "../../src/core/termHead";

/** The forms of the head that starts at the first bold span of `text`, as the bold text inside, and the text after the head. */
function head(text: string): { forms: string[]; rest: string; head: Head } {
  const at = text.indexOf("**");
  const h = parseHead(text, { start: at, end: simpleBoldEnd(text, at)! });
  return { forms: h.forms.map((f) => text.slice(f.start + 2, f.end - 2)), rest: text.slice(h.end), head: h };
}

describe("termLabels", () => {
  it.each(["aka ", "AKA ", "pl. ", "n. ", "v. ", "adj. ", "abbr. ", "sing. ", 'aka "', "aka “", "aka **"])("%j is a label", (t) => {
    expect(skipLabel(t, 0)).not.toBeNull();
  });
  it.each(["see below", "also ", "abbrev. ", "a1. ", "pl.x", "plural ", "", "1. "])("%j is not a label", (t) => {
    expect(skipLabel(t, 0)).toBeNull();
  });
  it("returns the index after the label, from any start", () => {
    expect(skipLabel("(aka \"", 1)).toBe(4);
    expect(skipLabel("x pl. y", 2)).toBe(5);
  });
});

describe("termQuotes", () => {
  it("skips straight and curly opening quotes, and nothing else", () => {
    expect(skipOpenQuote('"x', 0)).toBe(1);
    expect(skipOpenQuote("“x", 0)).toBe(1);
    expect(skipOpenQuote("x", 0)).toBe(0);
    expect(skipOpenQuote("”x", 0)).toBe(0);
  });
  it("skips straight and curly closing quotes, and nothing else", () => {
    expect(skipCloseQuote('x"', 1)).toBe(2);
    expect(skipCloseQuote("x”", 1)).toBe(2);
    expect(skipCloseQuote("x)", 1)).toBe(1);
    expect(skipCloseQuote("x“", 1)).toBe(1);
  });
});

describe("termHead: one main term", () => {
  it("no aliases", () => {
    const h = head("**main** — a definition");
    expect(h.forms).toEqual(["main"]);
    expect(h.rest).toBe(" — a definition");
  });
  it("a sentence that merely goes on", () => {
    expect(head("A **main** is something").rest).toBe(" is something");
  });
});

describe("termHead: slash shape", () => {
  it("one and several aliases", () => {
    expect(head("**main** / **a1** — d").forms).toEqual(["main", "a1"]);
    const h = head("**main** / **a1** / **a2** — d");
    expect(h.forms).toEqual(["main", "a1", "a2"]);
    expect(h.rest).toBe(" — d");
  });
  it("odd spacing", () => {
    expect(head("**main**/**a1**  /   **a2**— d").forms).toEqual(["main", "a1", "a2"]);
    expect(head("**main**   /**a1** — d").forms).toEqual(["main", "a1"]);
  });
  it("a slash not followed by bold is not an alias", () => {
    const h = head("**main** / plain — d");
    expect(h.forms).toEqual(["main"]);
    expect(h.rest).toBe(" / plain — d");
  });
  it("the head ends where the last bold form ends", () => {
    const text = "**main** / **a1** rest";
    expect(head(text).head.end).toBe(text.indexOf(" rest"));
  });
});

describe("termHead: parenthetical shape", () => {
  it("one alias with straight quotes", () => {
    const h = head('**main** (aka "**a1**") — d');
    expect(h.forms).toEqual(["main", "a1"]);
    expect(h.rest).toBe(" — d");
  });
  it("several aliases, separated by commas or semicolons", () => {
    expect(head('**main** (aka "**a1**", "**a2**") — d').forms).toEqual(["main", "a1", "a2"]);
    expect(head('**main** (aka "**a1**"; "**a2**") — d').forms).toEqual(["main", "a1", "a2"]);
    expect(head('**main** (aka "**a1**" ,  "**a2**" ; "**a3**") — d').forms).toEqual(["main", "a1", "a2", "a3"]);
  });
  it("curly quotes, mixed quotes and no quotes", () => {
    expect(head("**main** (aka “**a1**”) — d").forms).toEqual(["main", "a1"]);
    expect(head('**main** (aka “**a1**", "**a2**”) — d').forms).toEqual(["main", "a1", "a2"]);
    expect(head("**main** (aka **a1**, **a2**) — d").forms).toEqual(["main", "a1", "a2"]);
  });
  it.each(["pl.", "n.", "v.", "adj.", "abbr.", "sing.", "AKA", "Aka"])("the label %s is ignored", (label) => {
    expect(head(`**main** (${label} "**a1**") — d`).forms).toEqual(["main", "a1"]);
  });
  it("odd spacing", () => {
    expect(head('**main**(aka"**a1**")— d').forms).toEqual(["main", "a1"]);
  });
  it("spaces inside the parentheses are fine", () => {
    expect(head('**main**  (  aka   "**a1**"  )  — d').forms).toEqual(["main", "a1"]);
  });
  it("a parenthetical with no bold alias is left alone", () => {
    const h = head("**main** (see below) — d");
    expect(h.forms).toEqual(["main"]);
    expect(h.rest).toBe(" (see below) — d");
  });
  it("a label with plain text is left alone", () => {
    expect(head('**main** (aka "plain") — d').forms).toEqual(["main"]);
    expect(head('**main** (aka "**a1**" and more) — d').forms).toEqual(["main"]);
  });
  it.each(['(“**a1**”)', '("**a1**")', '( “**a1**”, “**a2**” )'])("a quoted alias list with no label is an alias list: %s", (p) => {
    expect(head(`**main** ${p} — d`).forms.slice(0, 2)).toEqual(["main", "a1"]);
  });
  it("bold with no label and no quotes is an alias list", () => {
    expect(head("**main** (**a1**) — d").forms).toEqual(["main", "a1"]);
    expect(head("**main** (**a1**, **a2**) — d").forms).toEqual(["main", "a1", "a2"]);
  });
  it("bold mixed with plain text in the parentheses is left alone", () => {
    expect(head("**main** (**a1** and more) — d").forms).toEqual(["main"]);
    expect(head("**main** (see **a1**) — d").forms).toEqual(["main"]);
  });
  it("an unclosed parenthetical or a dangling separator is left alone", () => {
    expect(head('**main** (aka "**a1**" — d').forms).toEqual(["main"]);
    expect(head('**main** (aka "**a1**", ) — d').forms).toEqual(["main"]);
  });
});

describe("termHead: shapes combine and mid-sentence", () => {
  it("slash then parenthetical", () => {
    expect(head('**main** / **a1** (aka "**a2**") — d').forms).toEqual(["main", "a1", "a2"]);
  });
  it("mid-sentence heads", () => {
    const h = head('A **main** (aka "**a1**") is something...');
    expect(h.forms).toEqual(["main", "a1"]);
    expect(h.rest).toBe(" is something...");
    expect(head("A **main** / **a1** is something").forms).toEqual(["main", "a1"]);
  });
  it("caps the number of forms", () => {
    const text = "**a** " + Array.from({ length: 30 }, (_, i) => `/ **b${i}**`).join(" ");
    expect(head(text).forms.length).toBeLessThanOrEqual(12);
  });
  it("a custom bold reader decides what counts as bold", () => {
    const text = "**a** / **b**";
    const h = parseHead(text, { start: 0, end: 5 }, () => null);
    expect(h.forms).toHaveLength(1);
  });
});
