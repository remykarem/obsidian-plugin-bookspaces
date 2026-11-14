import { describe, expect, it } from "vitest";
import { moveSeparatorDown, moveSeparatorTo, moveSeparatorUp } from "../src/edits";
import { parseSyllabus, type Entry, type Node } from "../src/parser";

const BOOK = "# A\n\n- a1\n  - a1x\n- a2\n\n---\n\n# B\n\n- b1\n- b2\n";
const lineOf = (text: string, nth = 0) =>
  text.split("\n").map((l, i) => (/^-{3,}$/.test(l) ? i : -1)).filter((i) => i >= 0)[nth];

describe("moveSeparatorUp / Down", () => {
  it("moves up past one top-level entry, with its subtree", () => {
    const r = moveSeparatorUp(BOOK, 6)!;
    expect(r.text).toBe("# A\n\n- a1\n  - a1x\n\n---\n\n- a2\n\n# B\n\n- b1\n- b2\n");
    expect(r.line).toBe(5);
    expect(r.text.split("\n")[r.line]).toBe("---");
  });
  it("moves down past a part heading", () => {
    const r = moveSeparatorDown(BOOK, 6)!;
    // lands directly under the "# B" heading, padded
    expect(r.text).toBe("# A\n\n- a1\n  - a1x\n- a2\n\n# B\n\n---\n\n- b1\n- b2\n");
  });
  it("skips nested children: down from before a parent jumps its whole subtree", () => {
    const t = "# P\n- a\n  - a1\n  - a2\n---\n- b\n";
    const r = moveSeparatorUp(t, 4)!;
    expect(r.text).toBe("# P\n\n---\n\n- a\n  - a1\n  - a2\n- b\n");
  });
  it("is null at the ends and for non-separators", () => {
    expect(moveSeparatorDown("- a\n---\n", 1)).toBeNull();
    expect(moveSeparatorUp("- a\n---\n- b\n", 0)).toBeNull();
    expect(moveSeparatorUp("# A\n\n- a\n\n---\n", 2)).toBeNull();
  });
  it("never makes the separator line 0 of a file without frontmatter", () => {
    expect(moveSeparatorUp("- a\n---\n- b\n", 1)).toBeNull();
    expect(moveSeparatorTo("- a\n---\n- b\n", 1, { where: "before", line: 0 })).toBeNull();
  });
  it("may be line body-start when the file has frontmatter", () => {
    const t = "---\ntitle: x\n---\n- a\n---\n- b\n";
    const r = moveSeparatorUp(t, 4)!;
    expect(r.text.split("\n")[r.line]).toBe("---");
    expect(r.line).toBeGreaterThanOrEqual(3);
  });
  it("refuses a nested entry, a code fence line and an unknown line as target", () => {
    const t = "- a\n  - a1\n- b\n\n---\n\n```\n- x\n```\n- c\n";
    expect(moveSeparatorTo(t, 4, { where: "before", line: 1 })).toBeNull();
    expect(moveSeparatorTo(t, 4, { where: "before", line: 7 })).toBeNull();
    expect(moveSeparatorTo(t, 4, { where: "after", line: 99 })).toBeNull();
  });
  it("moves to the end of the file", () => {
    const r = moveSeparatorTo("- a\n\n---\n\n- b\n", 2, { where: "end" })!;
    expect(r.text).toBe("- a\n\n- b\n\n---\n");
  });
  it("preserves CRLF", () => {
    const r = moveSeparatorDown("- a\r\n---\r\n- b\r\n- c\r\n", 1)!;
    expect(r.text.replace(/\r\n/g, "")).not.toContain("\n");
  });
  it("a no-op move returns null", () => {
    expect(moveSeparatorTo(BOOK, 6, { where: "before", line: 8 })).toBeNull();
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
  let depth = -1; // a well-formed book never indents deeper than one level below the previous item
  const count = 3 + Math.floor(r() * 12);
  for (let i = 0; i < count; i++) {
    const k = r();
    if (k < 0.15) (depth = -1), L.push("", "# P" + n++, "");
    else if (k < 0.3) (depth = -1), L.push("", "---", "");
    else if (k < 0.4) L.push("```", "- fenced", "```");
    else {
      depth = Math.floor(r() * (depth + 2));
      L.push("  ".repeat(depth) + "- e" + n++);
    }
  }
  return L.join(r() < 0.2 ? "\r\n" : "\n") + "\n";
}

const sig = (nodes: Node[]): string[] => {
  const out: string[] = [];
  const visit = (e: Entry, d: number) => {
    out.push(`${d}:${e.title}`);
    e.children.forEach((c) => visit(c, d + 1));
  };
  for (const x of nodes) {
    if (x.type === "entry") visit(x, 0);
    else out.push(x.type === "part" ? `#${x.title}` : "---");
  }
  return out;
};
const content = (t: string) => t.split(/\r?\n/).filter((l) => l.trim() && !/^-{3,}\s*$/.test(l));
const seps = (t: string) => t.split(/\r?\n/).filter((l) => /^-{3,}\s*$/.test(l)).length;

describe("fuzz: moving separators", () => {
  it("preserves separators, other lines, and the parsed book (minus the moved row)", () => {
    const r = rng(42);
    let moved = 0;
    for (let i = 0; i < 400; i++) {
      const text = genDoc(r);
      const book = parseSyllabus(text);
      for (const n of book.nodes) {
        if (n.type !== "separator") continue;
        for (const op of [moveSeparatorUp, moveSeparatorDown]) {
          const res = op(text, n.line);
          if (!res) continue;
          moved++;
          expect(seps(res.text)).toBe(seps(text));
          expect(content(res.text)).toEqual(content(text));
          expect(sig(parseSyllabus(res.text).nodes).filter((s) => s !== "---")).toEqual(
            sig(book.nodes).filter((s) => s !== "---"),
          );
          expect(res.text.split(/\r?\n/)[res.line]).toBe("---");
          if (!/^---\r?\n/.test(text)) expect(res.text.split(/\r?\n/)[0].trim()).not.toBe("---");
        }
      }
    }
    expect(moved).toBeGreaterThan(100);
  });

  it("is idempotent: repeating the same target changes nothing; up then down round-trips the book", () => {
    const r = rng(7);
    for (let i = 0; i < 400; i++) {
      const text = genDoc(r);
      for (const n of parseSyllabus(text).nodes) {
        if (n.type !== "separator") continue;
        const up = moveSeparatorUp(text, n.line);
        if (!up) continue;
        const back = moveSeparatorDown(up.text, up.line);
        if (back) {
          expect(sig(parseSyllabus(back.text).nodes)).toEqual(sig(parseSyllabus(text).nodes));
          expect(content(back.text)).toEqual(content(text));
        }
        const again = moveSeparatorTo(up.text, up.line, { where: "end" });
        if (again) expect(moveSeparatorTo(again.text, again.line, { where: "end" })).toBeNull();
      }
    }
  });
});

describe("round trip on a canonically padded book", () => {
  it("down then up restores the exact text", () => {
    const down = moveSeparatorDown(BOOK, 6)!;
    expect(moveSeparatorUp(down.text, down.line)!.text).toBe(BOOK);
  });
});

import { canDropOn, separatorZone, type DropInfo } from "../src/dragDrop";

describe("dragging a separator", () => {
  const src = { kind: "separator" as const, line: 6 };
  const info = (kind: "entry" | "part", depth?: number): DropInfo => ({ kind, line: 1, title: "t", depth });
  it("accepts parts and top-level entries only", () => {
    expect(canDropOn(src, info("part"), new Set())).toBe(true);
    expect(canDropOn(src, info("entry", 0), new Set())).toBe(true);
    expect(canDropOn(src, info("entry", 1), new Set())).toBe(false);
  });
  it("splits a row in halves: before / after", () => {
    expect(separatorZone(100, 100, 20)).toBe("before");
    expect(separatorZone(111, 100, 20)).toBe("after");
  });
});
