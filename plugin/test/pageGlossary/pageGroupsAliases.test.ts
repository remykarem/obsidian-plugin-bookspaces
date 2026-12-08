import { describe, expect, it } from "vitest";
import { mentionedKeys } from "../../src/core/pageMentions";
import { tagImported } from "../../src/glossary/importedTerms";
import { groupPageTerms } from "../../src/pageGlossary/pageGroups";
import { bookEntries, termsOf } from "../helpers/aliasBook";

const BOOK = {
  "def.md": '**Router** / **Gateway** (aka "**Hub**") — Forwards packets.\n\n**Cache** — Fast storage.',
  "other.md": "Plain page.",
};
const own = bookEntries(BOOK);
const terms = termsOf(own);

/** The groups of a page: `text` is its content, `path` where it lives. */
function groups(path: string, text: string, t = terms) {
  const g = groupPageTerms(path, t.definedOn(path), mentionedKeys(text, t.matcher), t.entriesOf);
  const pick = (items: typeof g.defined) => items.map((i) => [i.term, i.text]);
  return { defined: pick(g.defined), mentioned: pick(g.mentioned), raw: g };
}

describe("Page glossary, a page that defines the term (AC2)", () => {
  it("shows k+1 rows, aliases not hidden", () => {
    const g = groups("def.md", BOOK["def.md"]);
    expect(g.defined).toEqual([
      ["Cache", "Fast storage."],
      ["Gateway", "see Router"],
      ["Hub", "see Router"],
      ["Router", "Forwards packets."],
    ]);
    expect(g.mentioned).toEqual([]);
  });
  it("an alias row of the page points to the page's own main entry", () => {
    const g = groups("def.md", BOOK["def.md"]);
    expect(g.raw.defined.find((i) => i.term === "Hub")).toMatchObject({ see: "Router", here: true });
  });
});

describe("Page glossary, a page that mentions forms (AC3)", () => {
  it("only the main term: one row with the definition", () => {
    expect(groups("other.md", "We use a router.").mentioned).toEqual([["Router", "Forwards packets."]]);
  });
  it("main and alias present: the main term leads, the alias says see <main>", () => {
    expect(groups("other.md", "A gateway sits by the router.").mentioned).toEqual([
      ["Gateway", "see Router"],
      ["Router", "Forwards packets."],
    ]);
  });
  it("main absent, aliases present: the alias that appears first leads and carries the definition", () => {
    expect(groups("other.md", "First the hub, then a gateway.").mentioned).toEqual([
      ["Gateway", "see Hub"],
      ["Hub", "Forwards packets."],
    ]);
    expect(groups("other.md", "First the gateway, then a hub.").mentioned).toEqual([
      ["Gateway", "Forwards packets."],
      ["Hub", "see Gateway"],
    ]);
  });
  it("a single alias on the page: one row with the definition (never `see` a form that is absent)", () => {
    const g = groups("other.md", "Only a gateway.");
    expect(g.mentioned).toEqual([["Gateway", "Forwards packets."]]);
    expect(g.raw.mentioned[0].see).toBeUndefined();
  });
  it("see <lead> always names a form on the page; the order of first occurrence decides, not repeats", () => {
    const g = groups("other.md", "hub hub gateway hub router gateway");
    expect(g.mentioned).toEqual([
      ["Gateway", "see Router"],
      ["Hub", "see Router"],
      ["Router", "Forwards packets."],
    ]);
  });
  it("other terms are unaffected and still sorted with the rest", () => {
    expect(groups("other.md", "cache and gateway").mentioned).toEqual([["Cache", "Fast storage."], ["Gateway", "Forwards packets."]]);
  });
  it("a lead alias's row opens through its own key and counts the other defining pages", () => {
    const two = bookEntries({ ...BOOK, "third.md": "**Router** — Again." });
    const t = termsOf(two);
    const g = groups("other.md", "a gateway", t).raw.mentioned;
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ key: "gateway", term: "Gateway", more: 1 });
  });
  it("two mains claiming one alias: the row follows the first in book order", () => {
    const t = termsOf(bookEntries({ "a.md": "**Alpha** / **Shared** — A.", "b.md": "**Beta** / **Shared** — B." }));
    expect(groups("x.md", "a shared thing", t).mentioned).toEqual([["Shared", "A."]]);
  });
});

describe("Page glossary, imported books", () => {
  it("an imported book's forms are grouped within that book", () => {
    const theirs = tagImported(bookEntries({ "t.md": "**Router** / **Gateway** — Theirs." }), { root: "B", title: "B Book", glossary: true });
    const t = termsOf([], [theirs]);
    const g = groups("p.md", "gateway and router", t).raw.mentioned;
    expect(g.map((i) => [i.term, i.text, i.from])).toEqual([
      ["Gateway", "see Router", "B Book"],
      ["Router", "Theirs.", "B Book"],
    ]);
  });
  it("the own book and an imported book's forms of the same term are separate families", () => {
    const theirs = tagImported(bookEntries({ "t.md": "**Router** / **Gateway** — Theirs." }), { root: "B", title: "B", glossary: true });
    const t = termsOf(own, [theirs]);
    const g = groups("p.md", "gateway", t).raw.mentioned;
    expect(g.map((i) => [i.term, i.text, i.from ?? ""])).toEqual([
      ["Gateway", "Forwards packets.", ""],
      ["Gateway", "Theirs.", "B"],
    ]);
  });
});
