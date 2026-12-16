import { describe, expect, it } from "vitest";
import {
  FIELD_TABLE,
  assertNever,
  cardFaces,
  cleanLayout,
  defaultLayout,
  fieldLabel,
  fieldsOf,
  layoutHas,
  layoutProblem,
  sameLayout,
  type FlashcardField,
  type FlashcardSourceId,
} from "../../src/core/flashcardFields";

const SOURCES: FlashcardSourceId[] = ["glossary", "quotes", "concepts"];

describe("field table", () => {
  it("has the labels the modal shows, per source, in page order", () => {
    expect(fieldsOf("glossary").map((f) => f.label)).toEqual(["Term", "Definition", "Also known as", "Nearest heading", "Page title"]);
    expect(fieldsOf("quotes").map((f) => f.label)).toEqual(["Comment", "Quote", "Reference", "Tags", "Nearest heading", "Page title"]);
    expect(fieldsOf("concepts").map((f) => f.label)).toEqual(["Term", "Definition", "Also known as"]);
    expect(FIELD_TABLE.glossary.map((f) => f.id)).toEqual(["term", "definition", "aliases", "heading", "pageTitle"]);
  });
  it("looks a label up, empty for a field the source does not have", () => {
    expect(fieldLabel("quotes", "pageTitle")).toBe("Page title");
    expect(fieldLabel("concepts", "pageTitle")).toBe("");
  });
  it("assertNever throws if a case is ever reached", () => {
    expect(() => assertNever("x" as never)).toThrow(/Unhandled flashcard field/);
  });
});

describe("defaultLayout", () => {
  it("is today's cards: term then definition; comment then quote", () => {
    expect(defaultLayout("glossary")).toEqual({ pages: 2, page1: ["term"], page2: ["definition"] });
    expect(defaultLayout("concepts")).toEqual({ pages: 2, page1: ["term"], page2: ["definition"] });
    expect(defaultLayout("quotes")).toEqual({ pages: 2, page1: ["comment"], page2: ["quote"] });
  });
  it("each default is valid for its source and returns a fresh object", () => {
    for (const s of SOURCES) {
      expect(layoutProblem(defaultLayout(s))).toBeNull();
      expect(cleanLayout(s, defaultLayout(s))).toEqual(defaultLayout(s));
      expect(defaultLayout(s)).not.toBe(defaultLayout(s));
    }
  });
});

describe("cleanLayout", () => {
  it("keeps a valid layout, putting the fields in table order and merging duplicates", () => {
    expect(cleanLayout("glossary", { pages: 2, page1: ["pageTitle", "term", "term"], page2: ["heading", "definition"] })).toEqual({
      pages: 2,
      page1: ["term", "pageTitle"],
      page2: ["definition", "heading"],
    });
  });
  it("lets a field be on both pages", () => {
    expect(cleanLayout("quotes", { pages: 2, page1: ["comment", "quote"], page2: ["quote", "reference"] })).toEqual({ pages: 2, page1: ["comment", "quote"], page2: ["quote", "reference"] });
  });
  it("one page ignores page 2 (and does not need it)", () => {
    expect(cleanLayout("glossary", { pages: 1, page1: ["definition", "term"], page2: ["heading"] })).toEqual({ pages: 1, page1: ["term", "definition"], page2: [] });
    expect(cleanLayout("glossary", { pages: 1, page1: ["term"] })).toEqual({ pages: 1, page1: ["term"], page2: [] });
  });
  it("drops fields the source does not have", () => {
    expect(cleanLayout("concepts", { pages: 2, page1: ["term", "pageTitle", "nonsense", 3], page2: ["definition", "quote"] })).toEqual({ pages: 2, page1: ["term"], page2: ["definition"] });
  });
  it("falls back to the defaults when a shown page is left with no field", () => {
    expect(cleanLayout("glossary", { pages: 2, page1: ["term"], page2: ["quote"] })).toEqual(defaultLayout("glossary"));
    expect(cleanLayout("glossary", { pages: 2, page1: [], page2: ["term"] })).toEqual(defaultLayout("glossary"));
    expect(cleanLayout("quotes", { pages: 1, page1: ["term"] })).toEqual(defaultLayout("quotes"));
  });
  it("never throws and falls back for anything that is not a layout", () => {
    const junk: unknown[] = [undefined, null, 0, "x", [], true, {}, { pages: 3 }, { pages: "2", page1: ["term"] }, { pages: 2, page1: "term", page2: "definition" }, { pages: 2, page1: { 0: "term" } }, () => 1];
    for (const raw of junk) for (const s of SOURCES) expect(cleanLayout(s, raw)).toEqual(defaultLayout(s));
  });
  it("does not change its input", () => {
    const raw = { pages: 2, page1: ["pageTitle", "term"], page2: ["definition"] };
    const copy = JSON.parse(JSON.stringify(raw));
    cleanLayout("glossary", raw);
    expect(raw).toEqual(copy);
  });
});

describe("layoutProblem, layoutHas, sameLayout", () => {
  it("names the page that has no field", () => {
    expect(layoutProblem({ pages: 2, page1: [], page2: ["term"] })).toBe("Choose at least one field for page 1.");
    expect(layoutProblem({ pages: 2, page1: ["term"], page2: [] })).toBe("Choose at least one field for page 2.");
    expect(layoutProblem({ pages: 1, page1: [], page2: [] })).toBe("Choose at least one field.");
    expect(layoutProblem({ pages: 1, page1: ["term"], page2: [] })).toBeNull();
  });
  it("finds a field on either page", () => {
    const l = defaultLayout("glossary");
    expect(layoutHas(l, "term")).toBe(true);
    expect(layoutHas(l, "definition")).toBe(true);
    expect(layoutHas(l, "aliases")).toBe(false);
  });
  it("compares layouts by what they show", () => {
    expect(sameLayout(defaultLayout("glossary"), defaultLayout("glossary"))).toBe(true);
    expect(sameLayout(defaultLayout("glossary"), { pages: 1, page1: ["term"], page2: [] })).toBe(false);
  });
});

describe("cardFaces", () => {
  const all = () => true;
  const only = (...ok: FlashcardField[]) => (f: FlashcardField) => ok.includes(f);
  it("two pages with something each: two faces", () => {
    expect(cardFaces(defaultLayout("glossary"), all)).toEqual([["term"], ["definition"]]);
  });
  it("one page: one face, whatever page 2 says", () => {
    expect(cardFaces({ pages: 1, page1: ["term", "definition"], page2: ["heading"] }, all)).toEqual([["term", "definition"]]);
  });
  it("fields with nothing to show are skipped", () => {
    expect(cardFaces({ pages: 2, page1: ["term", "heading"], page2: ["definition", "pageTitle"] }, only("term", "definition", "pageTitle"))).toEqual([["term"], ["definition", "pageTitle"]]);
  });
  it("an empty front is skipped: the card is only its back", () => {
    expect(cardFaces(defaultLayout("quotes"), only("quote"))).toEqual([["quote"]]);
  });
  it("an empty back stays (it still carries the from link), as a term without a definition always did", () => {
    expect(cardFaces(defaultLayout("glossary"), only("term"))).toEqual([["term"], []]);
  });
  it("both pages on the same field", () => {
    expect(cardFaces({ pages: 2, page1: ["term"], page2: ["term", "definition"] }, all)).toEqual([["term"], ["term", "definition"]]);
  });
  it("nothing at all is one empty face", () => {
    expect(cardFaces(defaultLayout("quotes"), () => false)).toEqual([[]]);
    expect(cardFaces({ pages: 1, page1: ["tags"], page2: [] }, () => false)).toEqual([[]]);
  });
});
