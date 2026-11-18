import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { insertEntryAt, moveEntryTo, type DropTarget, type EditResult } from "../../src/edits/edits";
import { parseBookspace, type Entry, type Node } from "../../src/core/parser";

const fixture = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");
const lines = (t: string) => t.split(/\r?\n/);
const L = (...s: string[]) => s.join("\n");
const mv = (t: string, from: number, target: DropTarget) => moveEntryTo(t, from, target)?.text ?? null;

// ------------------------------------------------------------------ tree helpers

const shape = (e: Entry): string =>
  `${e.title}|${JSON.stringify(e.target)}(${e.children.map(shape).join(",")})`;
const flat = (nodes: Node[]): Entry[] => {
  const o: Entry[] = [];
  const visit = (e: Entry) => (o.push(e), e.children.forEach(visit));
  for (const n of nodes) if (n.type === "entry") visit(n);
  return o;
};
const byLine = (nodes: Node[], line: number) => flat(nodes).find((e) => e.line === line);

interface Pos {
  list: Array<Node | Entry>;
  i: number;
  parent: Entry | null;
}
function posOf(nodes: Node[], line: number): Pos | null {
  const walk = (list: Array<Node | Entry>, parent: Entry | null): Pos | null => {
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.line === line && n.type === "entry") return { list, i, parent };
      if (n.type === "entry") {
        const r = walk(n.children, n);
        if (r) return r;
      }
    }
    return null;
  };
  return walk(nodes, null);
}

/** Does the entry at `line` sit exactly where the drop semantics say, relative to target? */
function placedAt(nodes: Node[], line: number, t: DropTarget, tLine: number): boolean {
  const me = posOf(nodes, line);
  if (!me) return false;
  if (t.where === "end") return me.parent === null && me.i === nodes.length - 1;
  if (t.where === "child" && nodes.some((n) => n.type === "part" && n.line === tLine)) {
    const i = nodes.findIndex((n) => n.line === tLine);
    return me.parent === null && me.list === nodes && me.i === i + 1;
  }
  const tp = posOf(nodes, tLine);
  if (!tp) return false;
  const T = tp.list[tp.i] as Entry;
  if (t.where === "child") return me.parent === T && me.i === T.children.length - 1;
  if (me.list !== tp.list) return false;
  return t.where === "before" ? me.i === tp.i - 1 : me.i === tp.i + 1;
}

// ------------------------------------------------------------------ invariant checker

/** Original nonblank lines outside the block, mapped to the same lines in the result. */
function checkOutside(orig: string[], res: string[], a: number, b: number, at: number, n: number) {
  const rest = orig.slice(0, a).concat(orig.slice(b + 1));
  const outside = res.slice(0, at).concat(res.slice(at + n));
  expect(outside.length - rest.length).toBeGreaterThanOrEqual(0);
  expect(outside.length - rest.length).toBeLessThanOrEqual(2);
  const map = new Map<number, number>();
  let k = 0;
  for (let i = 0; i < outside.length && k < rest.length; i++) {
    if (outside[i] === rest[k]) {
      map.set(k < a ? k : k + (b - a + 1), i < at ? i : i + n);
      k++;
    } else expect(outside[i].trim()).toBe(""); // only an added blank line may differ
  }
  expect(k).toBe(rest.length);
  return map;
}

function check(text: string, from: number, t: DropTarget): "moved" | "null" {
  const book = parseBookspace(text);
  const src = byLine(book.nodes, from)!;
  const end = flat([src]).reduce((m, e) => Math.max(m, e.line), from);
  const tLine = t.where === "end" ? -1 : t.line;
  const inside = tLine >= from && tLine <= end;
  const res = moveEntryTo(text, from, t);
  const isPart = book.nodes.some((n) => n.type === "part" && n.line === tLine);
  const tEntry = t.where !== "end" ? byLine(book.nodes, tLine) : undefined;
  const valid = t.where === "end" || (t.where === "child" && isPart) || !!tEntry;
  if (!valid || inside) {
    expect(res).toBeNull();
    return "null";
  }
  if (!res) {
    const first = lines(text).filter((_, i) => i < from || i > end)[0];
    if (first?.trim() === "---" && lines(text)[0].trim() !== "---") return "null"; // would become frontmatter
    // only allowed when the entry already sits at the target
    expect(placedAt(book.nodes, from, t, tLine)).toBe(true);
    return "null";
  }
  verify(text, book.nodes, src, end, t, tLine, res);
  return "moved";
}

function verify(text: string, nodes: Node[], src: Entry, end: number, t: DropTarget, tLine: number, res: EditResult) {
  const orig = lines(text);
  const out = lines(res.text);
  const after = parseBookspace(res.text).nodes;
  // (a) entries multiset and moved subtree shape
  const keys = (ns: Node[]) => flat(ns).map((e) => `${e.title}|${JSON.stringify(e.target)}`).sort();
  expect(keys(after)).toEqual(keys(nodes));
  const moved = byLine(after, res.line)!;
  expect(moved).toBeDefined();
  expect(shape(moved)).toBe(shape(src)); // (e)
  // (b) parts and separators
  const struct = (ns: Node[]) => ns.filter((n) => n.type !== "entry").map((n) => `${n.type}:${"title" in n ? n.title : ""}`);
  expect(struct(after)).toEqual(struct(nodes));
  // (d) everything else byte-identical, block re-indented by exact prefix replacement
  const n = end - src.line + 1;
  const map = checkOutside(orig, out, src.line, end, res.line, n);
  const ind = (s: string) => /^[ \t]*/.exec(s)![0];
  const from = ind(orig[src.line]);
  const to = ind(out[res.line]);
  for (let i = 0; i < n; i++) {
    const o = orig[src.line + i];
    expect(out[res.line + i]).toBe(o.trim() && o.startsWith(from) ? to + o.slice(from.length) : o);
  }
  expect(res.text.includes("\r\n")).toBe(text.includes("\r\n"));
  if (end < orig.length - 1) expect(res.text.endsWith("\n")).toBe(text.endsWith("\n"));
  // (c) placement
  const tn = t.where === "end" ? -1 : map.get(tLine) ?? tLine;
  expect(placedAt(after, res.line, t, tn)).toBe(true);
}

function targetsOf(text: string): DropTarget[] {
  const out: DropTarget[] = [{ where: "end" }];
  const nodes = parseBookspace(text).nodes;
  for (const n of nodes) if (n.type === "part") out.push({ where: "child", line: n.line });
  for (const e of flat(nodes)) for (const w of ["before", "after", "child"] as const) out.push({ where: w, line: e.line });
  return out;
}

// ------------------------------------------------------------------ hand-written

const DOC = L(
  "---", "bookspaceVersion: 1", "---", "",
  "- [[Preface]]", "",
  "# Part A", "",
  "- [[A1]]", "  - [[A1a]]", "  - A1b", "    - [A1b1](./a1b1.md)", "- A2", "- [[A3|Three]]", "",
  "---", "",
  "# Part B", "- B1", "- B2", "",
);
const ln = (t: string, s: string) => lines(t).findIndex((l) => l.includes(s));

describe("moveEntryTo: where", () => {
  it("before: previous sibling at the target's indent, subtree re-indented", () => {
    const r = mv(DOC, ln(DOC, "A1b1"), { where: "before", line: ln(DOC, "A1a") })!;
    expect(r).toContain(L("- [[A1]]", "  - [A1b1](./a1b1.md)", "  - [[A1a]]"));
    const r2 = mv(DOC, ln(DOC, "A1b"), { where: "before", line: ln(DOC, "A2") })!;
    expect(r2).toContain(L("- A1b", "  - [A1b1](./a1b1.md)", "- A2"));
    expect(r2).toContain(L("- [[A1]]", "  - [[A1a]]", "- A1b"));
  });
  it("after: next sibling following the target's whole subtree", () => {
    const r = mv(DOC, ln(DOC, "A2"), { where: "after", line: ln(DOC, "A1b") })!;
    expect(r).toContain(L("  - A1b", "    - [A1b1](./a1b1.md)", "  - A2", "- [[A3|Three]]"));
    const r2 = mv(DOC, ln(DOC, "A1]]"), { where: "after", line: ln(DOC, "A3") })!;
    expect(r2).toContain(L("- [[A3|Three]]", "- [[A1]]", "  - [[A1a]]"));
  });
  it("child: last child, existing children's indent or one unit deeper", () => {
    const r = mv(DOC, ln(DOC, "A2"), { where: "child", line: ln(DOC, "A1]]") })!;
    expect(r).toContain(L("    - [A1b1](./a1b1.md)", "  - A2", "- [[A3|Three]]"));
    const r2 = mv(DOC, ln(DOC, "A2"), { where: "child", line: ln(DOC, "B1") })!;
    expect(r2).toContain(L("- B1", "  - A2", "- B2"));
  });
  it("child of a part: first entry, blank-line conventions of addEntry", () => {
    const r = moveEntryTo(DOC, ln(DOC, "B2"), { where: "child", line: ln(DOC, "# Part A") })!;
    expect(lines(r.text)[r.line - 1]).toBe("");
    expect(lines(r.text)[r.line]).toBe("- B2");
    expect(lines(r.text)[r.line + 1]).toBe("- [[A1]]");
    const t = moveEntryTo(DOC, ln(DOC, "A2"), { where: "child", line: ln(DOC, "# Part B") })!;
    expect(lines(t.text).slice(t.line - 2, t.line + 1)).toEqual(["# Part B", "", "- A2"]);
  });
  it("end: last top-level entry at end of file", () => {
    const r = moveEntryTo(DOC, ln(DOC, "A1]]"), { where: "end" })!;
    expect(r.text.endsWith(L("- B2", "- [[A1]]", "  - [[A1a]]", "  - A1b", "    - [A1b1](./a1b1.md)", ""))).toBe(true);
    expect(lines(r.text)[r.line]).toBe("- [[A1]]");
  });
});

describe("moveEntryTo: shapes and formats", () => {
  it("moves between parts and across separators without touching other lines", () => {
    const r = moveEntryTo(DOC, ln(DOC, "B1"), { where: "before", line: ln(DOC, "Preface") })!;
    expect(r.text).toBe(DOC.replace("- [[Preface]]", "- B1\n- [[Preface]]").replace("- B1\n- B2", "- B2"));
    expect(lines(r.text)[r.line]).toBe("- B1");
  });
  it("after an entry that precedes a separator adds the blank line the convention wants", () => {
    const t = L("- a", "---", "# P", "- b", "");
    const r = moveEntryTo(t, 3, { where: "after", line: 0 })!;
    expect(r.text).toBe(L("- a", "- b", "---", "# P", ""));
  });
  it("works with items before the first part and empty parts", () => {
    const t = L("- x", "- y", "", "# Empty", "", "# Full", "- z", "");
    expect(mv(t, 1, { where: "child", line: 3 })).toBe(L("- x", "", "# Empty", "- y", "", "# Full", "- z", ""));
    expect(mv(t, 6, { where: "child", line: 3 })).toContain(L("# Empty", "", "- z"));
  });
  it("travels with comments and blank lines inside the subtree", () => {
    const t = L("- a", "  <!-- c -->", "", "  - a1", "- b", "- c");
    expect(mv(t, 0, { where: "after", line: 4 })).toBe(L("- b", "- a", "  <!-- c -->", "", "  - a1", "- c"));
    expect(mv(t, 0, { where: "end" })).toBe(L("- b", "- c", "- a", "  <!-- c -->", "", "  - a1"));
  });
  it("keeps the mixed 2/4-space structure of a subtree", () => {
    const t = L("- a", "  - a1", "      - a11", "  - a2", "- b", "  - b1");
    expect(mv(t, 0, { where: "child", line: 5 })).toBe(
      L("- b", "  - b1", "    - a", "      - a1", "          - a11", "      - a2"),
    );
  });
  it("moves into a deep tree, up and down levels", () => {
    const t = L("- a", "  - b", "    - c", "      - d", "- e", "  - f");
    expect(mv(t, 4, { where: "child", line: 3 })).toBe(L("- a", "  - b", "    - c", "      - d", "        - e", "          - f"));
    expect(mv(t, 3, { where: "after", line: 0 })).toBe(L("- a", "  - b", "    - c", "- d", "- e", "  - f"));
    expect(mv(t, 3, { where: "before", line: 0 })).toBe(L("- d", "- a", "  - b", "    - c", "- e", "  - f"));
  });
  it("handles tabs and 4-space indents", () => {
    const tab = L("- a", "\t- a1", "- b");
    expect(mv(tab, 2, { where: "child", line: 0 })).toBe(L("- a", "\t- a1", "\t- b"));
    expect(mv(tab, 1, { where: "child", line: 2 })).toBe(L("- a", "- b", "\t- a1"));
    const four = L("- a", "    - a1", "- b", "- c");
    expect(mv(four, 3, { where: "child", line: 2 })).toBe(L("- a", "    - a1", "- b", "    - c"));
  });
  it("preserves CRLF and a missing trailing newline", () => {
    const crlf = "- a\r\n  - a1\r\n- b\r\n";
    expect(mv(crlf, 0, { where: "end" })).toBe("- b\r\n- a\r\n  - a1\r\n");
    const none = "- a\n- b\n- c";
    expect(mv(none, 0, { where: "end" })).toBe("- b\n- c\n- a");
    expect(mv(none, 2, { where: "before", line: 0 })).toBe("- c\n- a\n- b");
  });
  it("keeps the other bullets and the target's bullet", () => {
    expect(mv(L("* a", "* b", "+ c"), 2, { where: "before", line: 0 })).toBe(L("+ c", "* a", "* b"));
  });
});

describe("moveEntryTo: null cases", () => {
  const T = L("---", "k: v", "---", "", "# P", "- a", "  - a1", "  <!-- c -->", "- b", "---", "- c", "");
  it("source must be an entry", () => {
    for (const from of [0, 1, 3, 4, 7, 9, 11, 99, -1]) expect(moveEntryTo(T, from, { where: "end" })).toBeNull();
  });
  it("target equal to or inside the source", () => {
    for (const where of ["before", "after", "child"] as const) {
      expect(moveEntryTo(T, 5, { where, line: 5 })).toBeNull();
      expect(moveEntryTo(T, 5, { where, line: 6 })).toBeNull();
    }
  });
  it("before/after on a part, separator or non-node line; child on separator or non-node", () => {
    for (const line of [0, 3, 4, 7, 9, 99]) {
      expect(moveEntryTo(T, 10, { where: "before", line })).toBeNull();
      expect(moveEntryTo(T, 10, { where: "after", line })).toBeNull();
    }
    for (const line of [0, 3, 7, 9, 99]) expect(moveEntryTo(T, 10, { where: "child", line })).toBeNull();
  });
  it("no-op moves", () => {
    const S = "- a\n- b\n  - b1\n- c";
    expect(moveEntryTo(S, 1, { where: "after", line: 0 })).toBeNull();
    expect(moveEntryTo(S, 0, { where: "before", line: 1 })).toBeNull();
    expect(moveEntryTo(S, 2, { where: "child", line: 1 })).toBeNull();
    expect(moveEntryTo(S, 3, { where: "end" })).toBeNull();
    expect(moveEntryTo(S, 3, { where: "after", line: 1 })).toBeNull();
    expect(moveEntryTo(S, 0, { where: "after", line: 1 })).not.toBeNull();
  });
});

describe("moveEntryTo: frontmatter hazard", () => {
  it("refuses to leave a separator as the first line", () => {
    expect(moveEntryTo(L("- a", "---", "- b"), 0, { where: "end" })).toBeNull();
    expect(moveEntryTo(L("- a", "---", "- b"), 2, { where: "before", line: 0 })).not.toBeNull();
  });
});

describe("insertEntryAt", () => {
  it("inserts a link or a stub at the same positions", () => {
    const r = insertEntryAt(DOC, "[[New]]", "New", { where: "child", line: ln(DOC, "A1]]") })!;
    expect(r.text).toContain(L("    - [A1b1](./a1b1.md)", "  - [[New]]", "- A2"));
    expect(lines(r.text)[r.line]).toBe("  - [[New]]");
    const s = insertEntryAt(DOC, "", " Plain ", { where: "before", line: ln(DOC, "A2") })!;
    expect(lines(s.text)[s.line]).toBe("- Plain");
    expect(insertEntryAt(DOC, "", "x", { where: "after", line: ln(DOC, "A1]]") })!.line).toBe(ln(DOC, "A2"));
  });
  it("part, end, bullets, CRLF", () => {
    expect(insertEntryAt("* a\r\n", "", "z", { where: "end" })!.text).toBe("* a\r\n* z\r\n");
    expect(insertEntryAt(L("# P", "", "# Q", "- q"), "", "z", { where: "child", line: 0 })!.text).toBe(
      L("# P", "- z", "", "# Q", "- q"),
    );
    expect(insertEntryAt("", "", "z", { where: "end" })!.text).toBe("- z\n");
  });
  it("null cases", () => {
    expect(insertEntryAt(DOC, " ", "\n", { where: "end" })).toBeNull();
    expect(insertEntryAt(DOC, "", "x", { where: "before", line: ln(DOC, "# Part A") })).toBeNull();
    expect(insertEntryAt(DOC, "", "x", { where: "after", line: lines(DOC).lastIndexOf("---") })).toBeNull();
    expect(insertEntryAt(DOC, "", "x", { where: "child", line: 3 })).toBeNull();
    expect(insertEntryAt(DOC, "", "x", { where: "child", line: 99 })).toBeNull();
  });
});

// ------------------------------------------------------------------ property tests

function checkInsert(text: string, t: DropTarget): boolean {
  const book = parseBookspace(text);
  const tLine = t.where === "end" ? -1 : t.line;
  const res = insertEntryAt(text, "", "NEWENTRY", t);
  const isPart = book.nodes.some((n) => n.type === "part" && n.line === tLine);
  const valid = t.where === "end" || (t.where === "child" && isPart) || !!byLine(book.nodes, tLine);
  if (!valid) {
    expect(res).toBeNull();
    return false;
  }
  expect(res).not.toBeNull();
  const orig = lines(text);
  const out = lines(res!.text);
  const nl = out.length - orig.length;
  expect(nl).toBeGreaterThanOrEqual(1);
  expect(nl).toBeLessThanOrEqual(3);
  const map = checkOutside(orig, out, res!.line, res!.line - 1, res!.line, 1);
  const after = parseBookspace(res!.text).nodes;
  const e = byLine(after, res!.line)!;
  expect(e.title).toBe("NEWENTRY");
  expect(e.children).toEqual([]);
  expect(flat(after).length).toBe(flat(book.nodes).length + 1);
  expect(placedAt(after, res!.line, t, t.where === "end" ? -1 : map.get(tLine) ?? tLine)).toBe(true);
  const struct = (ns: Node[]) => ns.filter((n) => n.type !== "entry").length;
  expect(struct(after)).toBe(struct(book.nodes));
  return true;
}

function sample<T>(all: T[], max: number): T[] {
  if (all.length <= max) return all;
  const step = all.length / max;
  return Array.from({ length: max }, (_, i) => all[Math.floor(i * step)]);
}

describe.each(["cybersecurity.BOOKSPACE.md", "number-theory.BOOKSPACE.md"])("fixture %s", (name) => {
  const text = fixture(name);
  const entries = flat(parseBookspace(text).nodes);
  const pairs = entries.flatMap((e) => targetsOf(text).map((t) => [e.line, t] as const));
  it("moveEntryTo keeps every invariant", () => {
    let moved = 0;
    for (const [from, t] of sample(pairs, 400)) if (check(text, from, t) === "moved") moved++;
    expect(moved).toBeGreaterThan(100);
  });
  it("moveEntryTo keeps every invariant (CRLF, no trailing newline)", () => {
    const variant = text.replace(/\n/g, "\r\n").replace(/\r\n$/, "");
    for (const [from, t] of sample(pairs, 150)) check(variant, from, t);
  });
  it("insertEntryAt places a new entry correctly", () => {
    for (const t of sample(targetsOf(text), 400)) checkInsert(text, t);
  });
});

// ------------------------------------------------------------------ fuzz

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function genDoc(seed: number): string {
  const r = rng(seed);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const unit = pick(["  ", "  ", "    ", "\t", " "]);
  const mixed = r() < 0.25;
  const bullets = r() < 0.7 ? ["-"] : ["-", "*", "+"];
  const out: string[] = [];
  if (r() < 0.3) out.push("---", "bookspaceVersion: 1", "---", "");
  let depth = 0;
  let id = 0;
  const count = 2 + Math.floor(r() * 10);
  for (let i = 0; i < count; i++) {
    const x = r();
    if (x < 0.1) { out.push(`# Part ${i}`); depth = 0; if (r() < 0.3) out.push(""); }
    else if (x < 0.16 && (out.length || false)) { out.push("---"); depth = 0; if (r() < 0.5) out.push(""); }
    else if (x < 0.22) out.push("");
    else if (x < 0.28) out.push(unit.repeat(depth) + "<!-- note -->");
    else {
      depth = Math.max(0, Math.min(depth + 1, Math.floor(r() * (depth + 2))));
      const ind = mixed ? " ".repeat(depth * (1 + Math.floor(r() * 2))) : unit.repeat(depth);
      const kind = r();
      const c = kind < 0.4 ? `n${id}` : kind < 0.7 ? `[[n${id}]]` : `[n${id}](./n${id}.md)`;
      out.push(`${ind}${pick(bullets)} ${c}`);
      id++;
    }
  }
  const eol = r() < 0.25 ? "\r\n" : "\n";
  return out.join(eol) + (r() < 0.7 ? eol : "");
}

describe("fuzz", () => {
  it("moveEntryTo and insertEntryAt hold every invariant on generated documents", () => {
    let moved = 0;
    let inserted = 0;
    let cur = "";
    for (let seed = 1; seed <= 3000; seed++) {
      const text = genDoc(seed);
      const targets = targetsOf(text);
      const entries = flat(parseBookspace(text).nodes);
      try {
        for (const e of entries) for (const t of targets) if (((cur = `${e.line} ${JSON.stringify(t)}`), check(text, e.line, t) === "moved")) moved++;
        for (const t of targets) if (checkInsert(text, t)) inserted++;
      } catch (err) {
        throw new Error(`seed ${seed}\n${JSON.stringify(text)}\n${cur}\n${(err as Error).message}`);
      }
    }
    expect(moved).toBeGreaterThan(20000);
    expect(inserted).toBeGreaterThan(5000);
  }, 120_000);
});
