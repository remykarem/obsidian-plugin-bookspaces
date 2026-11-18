import { describe, expect, it } from "vitest";
import { movePartDown, movePartTo, movePartUp } from "../../src/edits/edits";
import { parseBookspace, type Entry, type Node } from "../../src/core/parser";

const BOOK = "- intro\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# B\n\n- b1\n\n# C\n- c1\n";
const partLines = (t: string) => parseBookspace(t).nodes.filter((n) => n.type === "part").map((n) => n.line);

describe("movePartUp / Down", () => {
  it("moves a part with only its own entries; the separator stays behind", () => {
    const r = movePartUp(BOOK, 9)!;
    expect(r.text).toBe("- intro\n\n# B\n\n- b1\n\n# A\n\n- a1\n  - a1x\n\n---\n\n# C\n- c1\n");
    expect(r.text.split("\n")[r.line]).toBe("# B");
  });
  it("moving a part with a trailing separator leaves the separator where it was", () => {
    const r = movePartUp(BOOK, 9)!;
    // A keeps its `---`, which now sits between A and C
    expect(r.text.indexOf("---")).toBeGreaterThan(r.text.indexOf("# A"));
    // moving A (which owns a1 only) down: A goes after B's block, its `---` stays put
    expect(movePartDown(BOOK, 2)!.text).toBe("- intro\n\n---\n\n# B\n\n- b1\n\n# A\n\n- a1\n  - a1x\n\n# C\n- c1\n");
  });
  it("moves down, and the last part moves to just above the end", () => {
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
    // A's scope ends at the `---`, which would become line 0 (read as frontmatter): refused
    expect(movePartTo(t, 0, { where: "end" })).toBeNull();
    // with frontmatter it is fine
    const fm = "---\nx: 1\n---\n# A\n- a\n---\n# B\n- b\n";
    expect(movePartTo(fm, 3, { where: "end" })!.text).toBe("---\nx: 1\n---\n---\n# B\n- b\n# A\n- a\n");
  });
  it("two parts back to back swap cleanly", () => {
    expect(movePartTo("# A\n- a\n# B\n- b\n", 0, { where: "end" })!.text).toBe("# B\n- b\n# A\n- a\n");
  });
  it("a part moved to the end leaves its separator and the entries after it behind", () => {
    // the leading `---` would be read as frontmatter, so with frontmatter instead:
    const fm = "---\nx: 1\n---\n# A\n- a\n\n---\n\n- top\n\n# B\n- b\n";
    expect(movePartTo(fm, 3, { where: "end" })!.text).toBe("---\nx: 1\n---\n---\n\n- top\n\n# B\n- b\n\n# A\n- a\n");
  });
  it("moving a part before one that follows a tail section moves it past the tail", () => {
    const t = "# A\n- a\n\n---\n\n- top\n\n# B\n- b\n";
    expect(movePartTo(t, 7, { where: "before", line: 0 })!.text).toBe("# B\n- b\n\n# A\n- a\n\n---\n\n- top\n");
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

const lineOf = (t: string, n: number) => t.split(/\r?\n/)[n];
const sorted = (t: string) => t.split(/\r?\n/).sort();
type Sig = string[];
const sig = (nodes: Node[]): Sig => {
  const o: string[] = [];
  const v = (e: Entry, d: number) => (o.push(`${d}:${e.title}`), e.children.forEach((c) => v(c, d + 1)));
  for (const x of nodes) x.type === "entry" ? v(x, 0) : o.push(x.type === "part" ? `#${x.title}` : "---");
  return o;
};

/** Expected node sequence after moving part `k`'s own scope (heading + entries up to a separator/part) before part `to` (or the end). */
function expectedSig(nodes: Node[], from: number, to: number | "end"): Sig {
  const i = nodes.findIndex((n) => n.line === from);
  let e = i + 1;
  while (e < nodes.length && nodes[e].type === "entry") e++;
  const block = nodes.slice(i, e);
  const rest = [...nodes.slice(0, i), ...nodes.slice(e)];
  const at = to === "end" ? rest.length : rest.findIndex((n) => n.line === to);
  return sig([...rest.slice(0, at), ...block, ...rest.slice(at)]);
}

describe("fuzz: moving parts", () => {
  it("moves only the part's own scope: lines preserved, tree equals the expected reorder", () => {
    const r = rng(7);
    let moved = 0;
    for (let i = 0; i < 600; i++) {
      const text = genDoc(r);
      const starts = partLines(text);
      if (!starts.length) continue;
      const from = starts[Math.floor(r() * starts.length)];
      const pick = Math.floor(r() * (starts.length + 1));
      const to = pick === starts.length ? "end" : starts[pick];
      const nodes = parseBookspace(text).nodes;
      const want = expectedSig(nodes, from, to);
      const res = movePartTo(text, from, to === "end" ? { where: "end" } : { where: "before", line: to });
      if (!res) {
        // refused: itself, a no-op, or a `---` that would become line 0 of a file without frontmatter
        const guard = !text.startsWith("---") && want[0] === "---";
        expect(to === from || want.join() === sig(nodes).join() || guard).toBe(true);
        continue;
      }
      moved++;
      expect(sorted(res.text)).toEqual(sorted(text));
      expect(sig(parseBookspace(res.text).nodes)).toEqual(want);
      expect(lineOf(res.text, res.line)).toBe(lineOf(text, from));
    }
    expect(moved).toBeGreaterThan(150);
  });

  it("up/down: the part jumps over the neighbour block and any section between; separators stay put", () => {
    const r = rng(11);
    let moved = 0;
    for (let i = 0; i < 400; i++) {
      const text = genDoc(r);
      const starts = partLines(text);
      if (starts.length < 2) continue;
      const k = Math.floor(r() * starts.length);
      const dir = r() < 0.5 ? "up" : "down";
      const res = dir === "up" ? movePartUp(text, starts[k]) : movePartDown(text, starts[k]);
      if (dir === "up" ? k === 0 : k === starts.length - 1) {
        expect(res).toBeNull();
        continue;
      }
      if (!res) continue; // leading `---` guard
      moved++;
      expect(sorted(res.text)).toEqual(sorted(text));
      const to = dir === "up" ? starts[k - 1] : (starts[k + 2] ?? "end");
      expect(sig(parseBookspace(res.text).nodes)).toEqual(expectedSig(parseBookspace(text).nodes, starts[k], to));
    }
    expect(moved).toBeGreaterThan(100);
  });
});
