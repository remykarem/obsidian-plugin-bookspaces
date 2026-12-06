import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { groupPageTerms } from "../../src/pageGlossary/pageGroups";
import type { GlossaryEntry } from "../../src/glossary";

const root = resolve(__dirname, "../..");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

describe("import CSS", () => {
  it("every bookspaces-import-* class used in src has a rule in styles.css", () => {
    const css = readFileSync(join(root, "styles.css"), "utf8");
    const used = new Set<string>();
    for (const f of walk(join(root, "src")).filter((x) => x.endsWith(".ts"))) {
      for (const m of readFileSync(f, "utf8").matchAll(/bookspaces-import-[a-z-]+/g)) used.add(m[0]);
    }
    expect(used.size).toBeGreaterThan(8);
    for (const c of used) expect(css, c).toContain(`.${c}`);
  });
  it("the tab button, row and buttons are 44px on mobile", () => {
    const css = readFileSync(join(root, "styles.css"), "utf8");
    expect(css).toMatch(/body\.is-mobile \.bookspaces-import-tab \{[^}]*min-height: 44px/);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-import-row \{[^}]*min-height: 44px/);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-import-btn \{[^}]*min-height: 44px/);
  });
});

const e = (term: string, path: string, from?: string): GlossaryEntry =>
  ({ term, sentence: `${term} def`, lone: false, path, fromBook: from ? { root: from, title: from.toUpperCase(), glossary: true } : undefined }) as unknown as GlossaryEntry;

describe("groupPageTerms with imported lines", () => {
  const all: Record<string, GlossaryEntry[]> = {
    cache: [e("cache", "A/a.md"), e("cache", "B/b.md", "b"), e("cache", "C/c.md", "c")],
    only: [e("only", "B/b.md", "b")],
  };
  const of = (k: string) => all[k] ?? [];
  it("own line first, then one tagged line per imported book; imported never defined", () => {
    const g = groupPageTerms("A/x.md", [], ["cache", "only"], of);
    expect(g.mentioned.map((i) => [i.term, i.from ?? null])).toEqual([["cache", null], ["cache", "B"], ["cache", "C"], ["only", "B"]]);
    expect(g.mentioned.map((i) => i.fromRoot ?? null)).toEqual([null, "b", "c", "b"]);
  });
  it("a term the page defines is one defined line, with the imported lines only as mentions", () => {
    const g = groupPageTerms("A/a.md", ["cache"], ["cache"], of);
    expect(g.defined.map((i) => [i.term, i.from ?? null, i.more])).toEqual([["cache", null, 0]]);
    expect(g.mentioned.map((i) => i.from)).toEqual(["B", "C"]);
    expect(groupPageTerms("A/a.md", ["cache"], [], of).mentioned).toEqual([]);
  });
});
