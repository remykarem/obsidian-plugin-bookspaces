import { describe, expect, it } from "vitest";
import { movePartDown, movePartTo, movePartUp } from "../src/edits";
import { parseSyllabus, type Entry, type Node } from "../src/parser";

const BOOK = "- intro\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# B\n\n- b1\n\n# C\n- c1\n";
const partLines = (t: string) => parseSyllabus(t).nodes.filter((n) => n.type === "part").map((n) => n.line);

describe("movePartUp / Down", () => {
  it("moves a part with its entries and trailing separator above the previous part", () => {
    const r = movePartUp(BOOK, 9)!;
    expect(r.text).toBe("- intro\n\n# B\n\n- b1\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# C\n- c1\n");
    expect(r.text.split("\n")[r.line]).toBe("# B");
  });
  it("moves down, and the last part moves to just above the end", () => {
    expect(movePartDown(BOOK, 2)!.text).toBe("- intro\n\n# B\n\n- b1\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# C\n- c1\n");
    const r = movePartDown(BOOK, 9)!;
    expect(r.text).toBe("- intro\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# C\n- c1\n\n# B\n\n- b1\n");
  });
  it("is null at the ends and for non-parts", () => {
    expect(movePartUp(BOOK, 2)).toBeNull();
    expect(movePartDown(BOOK, 12)).toBeNull();
    expect(movePartUp(BOOK, 4)).toBeNull();
    expect(movePartDown(BOOK, 99)).toBeNull();
  });
  it("keeps a file with no trailing newline", () => {
    expect(movePartUp("# A\n- a\n# B\n- b", 2)!.text).toBe("# B\n- b\n# A\n- a");
  });
  it("preserves CRLF", () => {
    const r = movePartDown("# A\r\n- a\r\n\r\n# B\r\n- b\r\n", 0)!;
    expect(r.text).toBe("# B\r\n- b\r\n\r\n# A\r\n- a\r\n");
  });
  it("leaves frontmatter alone", () => {
    const t = "---\ntitle: x\n---\n# A\n- a\n# B\n- b\n";
    expect(movePartUp(t, 5)!.text).toBe("---\ntitle: x\n---\n# B\n- b\n# A\n- a\n");
  });
});

describe("movePartTo", () => {
  it("moves to the end of the book", () => {
    expect(movePartTo("# A\n- a\n\n# B\n- b\n\n# C\n- c\n", 0, { where: "end" })!.text).toBe(
      "# B\n- b\n\n# C\n- c\n\n# A\n- a\n",
    );
  });
  it("moves before an earlier part", () => {
    expect(movePartTo("# A\n- a\n# B\n- b\n# C\n- c\n", 4, { where: "before", line: 0 })!.text).toBe(
      "# C\n- c\n# A\n- a\n# B\n- b\n",
    );
  });
  it("refuses no-ops, itself, non-part targets and non-part sources", () => {
    expect(movePartTo(BOOK, 9, { where: "before", line: 9 })).toBeNull();
    expect(movePartTo(BOOK, 9, { where: "before", line: 12 })).toBeNull(); // already right before C
    expect(movePartTo(BOOK, 12, { where: "end" })).toBeNull();
    expect(movePartTo(BOOK, 9, { where: "before", line: 4 })).toBeNull(); // an entry
    expect(movePartTo(BOOK, 9, { where: "before", line: 0 })).toBeNull(); // the preamble entry
    expect(movePartTo(BOOK, 4, { where: "end" })).toBeNull();
  });
  it("never makes a bare --- line 0", () => {
    const t = "# A\n- a\n---\n# B\n- b\n";
    const r = movePartTo(t, 0, { where: "end" })!;
    expect(r.text.split("\n")[0]).toBe("# B");
  });
  it("ignores headings inside code fences", () => {
    const t = "# A\n```\n# fake\n```\n# B\n- b\n";
    expect(movePartTo(t, 0, { where: "before", line: 2 })).toBeNull();
    expect(movePartDown(t, 0)!.text).toBe("# B\n- b\n# A\n```\n# fake\n```\n");
  });
});

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function genDoc(r: () => number): string {
  const L: string[] = [];
  if (r() < 0.3) L.push("---", "title: t", "---");
  let n = 0;
  let depth = -1;
  const count = 3 + Math.floor(r() * 14);
  for (let i = 0; i < count; i++) {
    const k = r();
    const pad = r() < 0.5;
    if (k < 0.2) (depth = -1), L.push(...(pad ? [""] : []), "# P" + n++, ...(pad ? [""] : []));
    else if (k < 0.3) (depth = -1), L.push(...(pad ? [""] : []), "---", ...(pad ? [""] : []));
    else if (k < 0.4) L.push("```", "# fenced", "```");
    else {
      depth = Math.floor(r() * (depth + 2));
      L.push("  ".repeat(depth) + "- e" + n++);
    }
  }
  const eol = r() < 0.2 ? "\r\n" : "\n";
  return L.join(eol) + (r() < 0.8 ? eol : "");
}

/** Blocks of lines: [preamble, part 0, part 1, ...] split at the parsed part headings. */
function blocks(text: string): string[][] {
  const lines = text.split(/\r?\n/);
  const cuts = [0, ...partLines(text), lines.length];
  return cuts.slice(0, -1).map((c, i) => lines.slice(c, cuts[i + 1]));
}
const trim = (b: string[]) => b.join("\n").trim();
const sorted = (t: string) => t.split(/\r?\n/).filter((l) => l.trim()).sort();
const sig = (nodes: Node[]): string[] => {
  const o: string[] = [];
  const v = (e: Entry, d: number) => (o.push(`${d}:${e.title}`), e.children.forEach((c) => v(c, d + 1)));
  for (const x of nodes) x.type === "entry" ? v(x, 0) : o.push(x.type === "part" ? `#${x.title}` : "---");
  return o;
};

describe("fuzz: moving parts", () => {
  it("keeps lines, other blocks, parse tree; up-then-down restores; invalid is refused", () => {
    const r = rng(7);
    let moved = 0;
    for (let i = 0; i < 400; i++) {
      const text = genDoc(r);
      const starts = partLines(text);
      if (starts.length < 2) {
        for (const s of starts) expect(movePartUp(text, s) ?? movePartDown(text, s)).toBeNull();
        continue;
      }
      const k = Math.floor(r() * starts.length);
      const dir = r() < 0.5 ? "up" : "down";
      const res = dir === "up" ? movePartUp(text, starts[k]) : movePartDown(text, starts[k]);
      if (dir === "up" ? k === 0 : k === starts.length - 1) {
        expect(res).toBeNull();
        continue;
      }
      expect(res).not.toBeNull();
      moved++;
      expect(sorted(res!.text)).toEqual(sorted(text));
      expect(res!.text.split(/\r?\n/).sort()).toEqual(text.split(/\r?\n/).sort());
      const a = blocks(text).map(trim);
      const b = blocks(res!.text).map(trim);
      const j = dir === "up" ? k : k + 1; // swap block j+1 with j+2 in a (index 0 = preamble)
      const expected = a.slice();
      [expected[j], expected[j + 1]] = [expected[j + 1], expected[j]];
      expect(b).toEqual(expected);
      expect(res!.text.split(/\r?\n/)[res!.line]).toBe(text.split(/\r?\n/)[starts[k]]);
      const exp = parseSyllabus(text).nodes;
      expect(sig(parseSyllabus(res!.text).nodes).sort()).toEqual(sig(exp).sort());
      const back = partLines(res!.text)[dir === "up" ? k - 1 : k + 1];
      const undone = dir === "up" ? movePartDown(res!.text, back) : movePartUp(res!.text, back);
      expect(undone!.text).toBe(text);
      expect(movePartTo(text, starts[k], { where: "before", line: starts[k] })).toBeNull();
      expect(movePartTo(text, starts[k] + 0.5, { where: "end" })).toBeNull();
    }
    expect(moved).toBeGreaterThan(100);
  });
});
