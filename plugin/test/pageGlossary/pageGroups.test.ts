import { describe, expect, it } from "vitest";
import type { GlossaryEntry } from "../../src/glossary";
import { groupPageTerms } from "../../src/pageGlossary/pageGroups";

const e = (term: string, path: string, sentence = `${term} def.`, lone = false) => ({ term, path, sentence, lone }) as unknown as GlossaryEntry;
const book: Record<string, GlossaryEntry[]> = {
  cache: [e("Cache", "a.md", "Fast."), e("Cache", "b.md", "Own copy.")],
  zebra: [e("zebra", "a.md")],
  apple: [e("Apple", "b.md", "", true)],
  router: [e("Router", "b.md"), e("Router", "c.md"), e("Router", "d.md")],
  banana: [e("banana", "b.md"), e("banana", "b.md")],
};
const entriesOf = (k: string) => book[k] ?? [];

describe("groupPageTerms", () => {
  it("splits defined from mentioned, sorted case-insensitively, and never repeats a term", () => {
    const g = groupPageTerms("a.md", ["zebra", "cache"], ["apple", "cache", "router", "zebra"], entriesOf);
    expect(g.defined.map((i) => i.term)).toEqual(["Cache", "zebra"]);
    expect(g.mentioned.map((i) => i.term)).toEqual(["Apple", "Router"]);
  });
  it("shows this page's own definition for a defined term, with +N other pages", () => {
    const g = groupPageTerms("b.md", ["cache"], [], entriesOf);
    expect(g.defined[0]).toMatchObject({ text: "Own copy.", more: 1, here: true });
  });
  it("shows the first definition of a mentioned term and counts the other pages", () => {
    const g = groupPageTerms("a.md", [], ["router", "banana"], entriesOf);
    expect(g.mentioned[0]).toMatchObject({ term: "banana", more: 0, here: false });
    expect(g.mentioned[1]).toMatchObject({ term: "Router", more: 2 });
  });
  it("a lone term gets the placeholder", () => {
    expect(groupPageTerms("a.md", [], ["apple"], entriesOf).mentioned[0].text).toBe("No definition yet");
  });
  it("drops unknown keys and handles empty input", () => {
    expect(groupPageTerms("a.md", [], ["nope"], entriesOf)).toEqual({ defined: [], mentioned: [] });
    expect(groupPageTerms("a.md", [], [], entriesOf)).toEqual({ defined: [], mentioned: [] });
  });
});
