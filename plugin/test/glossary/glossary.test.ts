import { describe, expect, it } from "vitest";
import { extractTerms } from "../../src/glossary/glossaryExtract";
import { buildGlossary, filterGlossary, groupByLetter, letterOf, type PageTerms } from "../../src/glossary/glossary";

const page = (path: string, md: string, title = path): PageTerms => ({ path, title, terms: extractTerms(md) });
const names = (md: PageTerms[]) => buildGlossary(md).map((e) => `${e.term}@${e.path}`);

describe("buildGlossary", () => {
  it("sorts case-insensitively with natural numbers", () => {
    const g = buildGlossary([page("a", "**banana** and **Apple** and **cherry 10** and **cherry 9**.")]);
    expect(g.map((e) => e.term)).toEqual(["Apple", "banana", "cherry 9", "cherry 10"]);
  });
  it("shows duplicates across pages separately, ties by page order then position", () => {
    const g = names([page("p1", "A **Key** here. Also a **key** there."), page("p2", "The **key** again.")]);
    expect(g).toEqual(["Key@p1", "key@p1", "key@p2"]);
  });
  it("one entry for a repeated term within one sentence", () => {
    expect(names([page("p", "A **x** and **x** again. Then **x**.")])).toEqual(["x@p", "x@p"]);
  });
  it("two different terms of one sentence are two entries", () => {
    expect(names([page("p", "**a** and **b**.")])).toEqual(["a@p", "b@p"]);
  });
  it("ignores leading punctuation and accents when sorting", () => {
    const g = buildGlossary([page("p", "**Éclair** **Zed** **\"Alpha\"** **Beta**.")]);
    expect(g.map((e) => e.term)).toEqual(["\"Alpha\"", "Beta", "Éclair", "Zed"]);
  });
});

describe("groupByLetter / filter", () => {
  it("groups under capital letters, digits and symbols under #", () => {
    const g = groupByLetter(buildGlossary([page("p", "**apple** **Avocado** **7zip** **bee** **éclair** **€5**.")]));
    expect(g.map((x) => [x.letter, x.entries.map((e) => e.term)])).toEqual([
      ["#", ["€5", "7zip"]], ["A", ["apple", "Avocado"]], ["B", ["bee"]], ["E", ["éclair"]],
    ] as never);
  });
  it("letterOf", () => {
    expect(["apple", "Zed", "9", "-", "über", ""].map(letterOf)).toEqual(["A", "Z", "#", "#", "U", "#"]);
  });
  it("filters by term, sentence or page title", () => {
    const g = buildGlossary([page("p1", "The **alpha** idea.", "Greek"), page("p2", "A **beta** thing.", "Other")]);
    expect(filterGlossary(g, "ALP").map((e) => e.term)).toEqual(["alpha"]);
    expect(filterGlossary(g, "thing").map((e) => e.term)).toEqual(["beta"]);
    expect(filterGlossary(g, "greek").map((e) => e.term)).toEqual(["alpha"]);
    expect(filterGlossary(g, "  ")).toHaveLength(2);
  });
});
