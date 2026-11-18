import { describe, expect, it } from "vitest";
import { offeredLevels, parseNote } from "../../src/explode/explodeParse";
import { planExplode, bookspaceText } from "../../src/explode/explodePlan";
import { parseBookspace, walkEntries } from "../../src/core/parser";

/** Small deterministic PRNG so failures can be replayed. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const TITLES = [
  "Intro", "intro", "Setup", "a/b: c?", '"Quoted" | pipe', "#tag ^x [y]", "🚀 Launch", "**Bold** `code`", "[link](http://x)",
  "[[Wiki|Alias]]", "", "CON", "  spaced   out  ", "x".repeat(150), "---", "1. Numbered", "Ünïcödé",
];
const CONTENT: string[][] = [
  ["some text"], ["- item", "- item 2"], ["> quote"], ["| a | b |", "|---|---|", "| 1 | 2 |"], ["![img](x.png)"],
  ["```", "# not a heading", "## nor this", "```"], ["~~~", "# tilde", "~~~"], ["$$", "# in math", "$$"],
  ["<!--", "# in comment", "-->"], ["    # indented code"], ["#hashtag", "####### seven"], ["---"],
];

function generate(rand: () => number): string {
  const out: string[] = [];
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  if (rand() < 0.3) out.push("---", "title: x", "# in frontmatter", "---");
  const n = 3 + Math.floor(rand() * 14);
  for (let i = 0; i < n; i++) {
    if (rand() < 0.45) {
      const level = 1 + Math.floor(rand() * 4);
      const title = pick(TITLES);
      out.push(`${"#".repeat(level)}${title ? " " + title : ""}${rand() < 0.15 ? " ##" : ""}`);
    } else {
      const block = pick(CONTENT);
      out.push(...block);
      if (rand() < 0.5) out.push("");
    }
    if (rand() < 0.4) out.push("");
  }
  return out.join(rand() < 0.2 ? "\r\n" : "\n");
}

const FORBIDDEN = /[\\:*?"<>|#^[\]\u0000-\u001f]/;

/** Returns the number of pages planned (0 when the note was refused). */
function check(seed: number): number {
  const rand = rng(seed);
  const text = generate(rand);
  const note = parseNote(text);
  const offered = offeredLevels(note);
  if (!offered) return 0;
  const level = offered.levels[Math.floor(rand() * offered.levels.length)];
  const p = planExplode({ note, level, partLevel: offered.part, noteName: "Fuzz", dir: "D", existing: ["D/Other.md"] });
  const where = `seed ${seed}`;

  // Every non-blank content line of the note (headings at levels <= level removed) is in exactly one page, in order.
  const real = new Set(note.headings.filter((h) => h.level <= level).map((h) => h.line));
  const expected = note.lines.filter((l, i) => !real.has(i) && l.trim() !== "");
  const got = p.files.flatMap((f) => f.content.split("\n")).filter((l) => l.trim() !== "");
  expect(got, where).toEqual(expected);

  // Paths: unique ignoring case, no forbidden characters in any segment, folders exist for every file.
  const lower = p.files.map((f) => f.path.toLowerCase());
  expect(new Set(lower).size, where).toBe(lower.length);
  const all = [...p.folders, ...p.files.map((f) => f.path)];
  expect(new Set(all.map((x) => x.toLowerCase())).size, where).toBe(all.length);
  for (const path of all) {
    const segs = path.split("/").slice(1);
    for (const s of segs) {
      expect(FORBIDDEN.test(s) || s.startsWith(" ") || s.endsWith(" ") || s === "", `${where} ${path}`).toBe(false);
    }
    expect(path.startsWith("D/Fuzz")).toBe(true);
  }
  for (const f of p.files) {
    const dir = f.path.slice(0, f.path.lastIndexOf("/"));
    expect(p.folders.includes(dir), `${where} ${f.path}`).toBe(true);
    expect(p.folders.indexOf(dir)).toBeLessThan(p.folders.length);
  }
  p.folders.slice(1).forEach((f) => expect(p.folders.indexOf(f.slice(0, f.lastIndexOf("/")))).toBeGreaterThanOrEqual(0));

  // BOOKSPACE.md parses with no warnings and lists every page and stub.
  const book = parseBookspace(bookspaceText(p));
  let entries = 0;
  walkEntries(book.nodes, () => entries++);
  expect(book.warnings, where).toEqual([]);
  expect(entries, where).toBe(p.files.length + p.stubs);
  return p.files.length;
}

describe("fuzz: random notes", () => {
  it("keeps all text, makes safe unique paths and a clean BOOKSPACE.md (1500 notes)", () => {
    let planned = 0;
    let pages = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const n = check(seed);
      planned += n > 0 ? 1 : 0;
      pages += n;
    }
    // the generator must actually exercise the planner, not mostly produce refused notes
    expect(planned).toBeGreaterThan(900);
    expect(pages).toBeGreaterThan(3000);
  });
});
