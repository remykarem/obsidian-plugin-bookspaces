import { describe, expect, it } from "vitest";
import { parseNote } from "../../src/explode/explodeParse";
import { levelChoices, planSplit } from "../../src/split/splitPlan";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const LINES = ["text", "", "```", "# in code", "~~~", "    ## indented", "#tag", "<!--", "-->", "$$"];

function generate(rand: () => number): string {
  const out: string[] = rand() < 0.3 ? ["---", "## fm", "---"] : [];
  for (let i = 0; i < 4 + rand() * 20; i++) {
    out.push(rand() < 0.5 ? `${"#".repeat(1 + Math.floor(rand() * 4))} ${["A", "A", "x/y", "", "**b**", "CON"][Math.floor(rand() * 6)]}` : LINES[Math.floor(rand() * LINES.length)]);
  }
  return out.join(rand() < 0.2 ? "\r\n" : "\n");
}

describe("split fuzz", () => {
  it("always plans unique, valid names, one per counted heading", () => {
    const rand = rng(7);
    for (let i = 0; i < 300; i++) {
      const note = parseNote(generate(rand));
      for (const c of levelChoices(note)) {
        const files = planSplit(note, c.level, ["A.md"]);
        expect(files).toHaveLength(c.count);
        const names = files.map((f) => f.fileName.toLowerCase());
        expect(new Set(names).size).toBe(names.length);
        expect(names).not.toContain("a.md");
        for (const f of files) expect(f.fileName).toMatch(/^[^/\\:*?"<>|#^[\]]+\.md$/);
      }
    }
  });
});
