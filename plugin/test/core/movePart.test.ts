import { describe, expect, it } from "vitest";
import {
  blockEntries,
  blockMatchesPlan,
  collisionMessage,
  confirmMessage,
  destinationOf,
  encodeLinkPath,
  findCollisions,
  itemsAfter,
  partBlock,
  planMovePart,
  relativeLinkPath,
  relinkBlock,
  relinkContent,
  type PlanInput,
} from "../../src/core/movePart";
import { parseBookspace, walkEntries, type Entry, type Target } from "../../src/core/parser";

const sanitise = (s: string) => s.replace(/[\\/:*?"<>|]/g, "").trim() || "Untitled";

const BOOK = `---
bookspaceVersion: 1
---

## Intro

- [[Hello]]

---

## Net work

- [[Net work/a]]
  - [Child](./Net%20work/sub/b.md)
- [[Net work/a]]
- Draft idea
- [Gone](./nope.md)
- [Site](https://example.com)
- [[Other/foreign]]
- [[shared]]
- [Base](./Net%20work/view.base)
- [[loose]]

## Last

- [[shared]]
`;

const FILES = [
  "A/BOOKSPACE.md",
  "A/Hello.md",
  "A/Net work/a.md",
  "A/Net work/sub/b.md",
  "A/Net work/view.base",
  "A/shared.md",
  "A/loose.md",
  "Other/BOOKSPACE.md",
  "Other/foreign.md",
  "T/BOOKSPACE.md",
];
const pathOf = (t: Target): string | null => {
  if (t.kind === "external") return null;
  const raw = t.kind === "wikilink" ? t.link : decodeURIComponent(t.path.replace(/^\.\//, ""));
  const want = (t.kind === "wikilink" ? raw : "A/" + raw).toLowerCase();
  return FILES.find((f) => f.toLowerCase() === want || f.toLowerCase() === "a/" + want || f.toLowerCase().replace(/\.md$/, "") === "a/" + want.toLowerCase() || f.toLowerCase().replace(/\.md$/, "") === want) ?? null;
};
const input = (o: Partial<PlanInput> = {}): PlanInput => ({
  text: BOOK,
  partLine: BOOK.split("\n").indexOf("## Net work"),
  sourceRoot: "A",
  targetRoot: "T",
  allRoots: ["A", "Other", "T"],
  resolve: pathOf,
  files: FILES,
  folders: ["A", "A/Net work", "A/Net work/sub", "Other", "T"],
  folderName: sanitise,
  ...o,
});

describe("partBlock", () => {
  it("runs from the heading to the end of its scope, trailing blanks left out", () => {
    const b = partBlock(BOOK, 4)!;
    expect(b.title).toBe("Intro");
    expect(b.lines).toEqual(["## Intro", "", "- [[Hello]]"]);
    expect(b.end).toBe(7);
  });
  it("stops at the next Part and keeps nested children", () => {
    const b = partBlock(BOOK, BOOK.split("\n").indexOf("## Net work"))!;
    expect(b.lines[b.lines.length - 1]).toBe("- [[loose]]");
    expect(blockEntries(BOOK, b).map((e) => e.title)).toContain("Child");
  });
  it("is null for a line that is not a Part heading", () => {
    expect(partBlock(BOOK, 6)).toBeNull();
    expect(partBlock(BOOK, 9999)).toBeNull();
  });
  it("a Part with no entries is just its heading; CRLF text works", () => {
    expect(partBlock("## Empty\r\n\r\n## Next\r\n- [[x]]\r\n", 0)!.lines).toEqual(["## Empty"]);
  });
});

describe("destinationOf", () => {
  const i = { sourceRoot: "A", targetRoot: "T", folderName: sanitise };
  it("keeps the path inside the Part folder", () => {
    expect(destinationOf("A/Net work/sub/b.md", i, "Net work")).toBe("T/Net work/sub/b.md");
  });
  it("keeps the path relative to the source root otherwise, so nothing is flattened", () => {
    expect(destinationOf("A/guides/x.md", i, "Net work")).toBe("T/Net work/guides/x.md");
    expect(destinationOf("A/x.md", i, "Net work")).toBe("T/Net work/x.md");
  });
  it("sanitises the Part name and the folders, and works for vault-root books", () => {
    expect(destinationOf("A/a:b/x.md", i, "Q?A")).toBe("T/QA/ab/x.md");
    expect(destinationOf("x/y.md", { ...i, sourceRoot: "", targetRoot: "" }, "P")).toBe("P/x/y.md");
    expect(destinationOf("P/y.md", { ...i, sourceRoot: "", targetRoot: "" }, "P")).toBe("P/y.md");
  });
  it("matches the Part folder case-insensitively", () => {
    expect(destinationOf("A/net work/a.md", i, "Net work")).toBe("T/Net work/a.md");
  });
});

describe("planMovePart outcomes", () => {
  const plan = planMovePart(input());
  if (plan.kind !== "ready") throw new Error("expected a plan");
  const at = (title: string) => plan.entries.find((e) => e.title === title)!.outcome;
  it("moves files only this Part lists, inside the source folder", () => {
    expect(at("a")).toEqual({ kind: "move", from: "A/Net work/a.md", to: "T/Net work/a.md" });
    expect(at("Child")).toEqual({ kind: "move", from: "A/Net work/sub/b.md", to: "T/Net work/sub/b.md" });
    expect(at("Base")).toEqual({ kind: "move", from: "A/Net work/view.base", to: "T/Net work/view.base" });
    expect(at("loose")).toEqual({ kind: "move", from: "A/loose.md", to: "T/Net work/loose.md" });
  });
  it("de-duplicates a file listed twice", () => {
    expect(plan.moves.map((m) => m.from)).toEqual(["A/Net work/a.md", "A/Net work/sub/b.md", "A/Net work/view.base", "A/loose.md"]);
    expect(plan.entries.filter((e) => e.title === "a")).toHaveLength(2);
  });
  it("a file outside the source folder stays; a file listed elsewhere in the Bookspace stays", () => {
    expect(at("foreign")).toEqual({ kind: "stay", reason: "outside", path: "Other/foreign.md" });
    expect(at("shared")).toEqual({ kind: "stay", reason: "also-listed", path: "A/shared.md" });
    expect(plan.stays).toEqual(["Other/foreign.md", "A/shared.md"]);
  });
  it("stubs, missing links and external links move as text", () => {
    for (const t of ["Draft idea", "Gone", "Site"]) expect(at(t)).toEqual({ kind: "text" });
  });
  it("lists the entries in order, children included, with their lines", () => {
    expect(plan.entries.map((e) => e.title)).toEqual(["a", "Child", "a", "Draft idea", "Gone", "Site", "foreign", "shared", "Base", "loose"]);
  });
  it("never moves a book file (BOOKSPACE.md) even inside the source folder", () => {
    const text = "## P\n\n- [[A/BOOKSPACE]]\n";
    const p = planMovePart(input({ text, partLine: 0, resolve: () => "A/BOOKSPACE.md" }));
    expect(p).toMatchObject({ kind: "ready", moves: [], stays: ["A/BOOKSPACE.md"] });
  });
  it("a file in a nested Bookspace stays", () => {
    const text = "## P\n\n- [[x]]\n";
    const p = planMovePart(input({ text, partLine: 0, allRoots: ["A", "A/inner", "T"], resolve: () => "A/inner/x.md" }));
    expect(p).toMatchObject({ kind: "ready", moves: [] });
  });
  it("an empty Part and a Part of only stubs plan no moves", () => {
    expect(planMovePart(input({ text: "## E\n", partLine: 0 }))).toMatchObject({ kind: "ready", moves: [], stays: [], entries: [] });
    expect(planMovePart(input({ text: "## S\n\n- one\n- two\n", partLine: 0 }))).toMatchObject({ kind: "ready", moves: [], entries: [{ outcome: { kind: "text" } }, { outcome: { kind: "text" } }] });
  });
  it("reports no-part for a line that is not a Part", () => {
    expect(planMovePart(input({ partLine: 6 }))).toEqual({ kind: "no-part" });
  });
});

describe("collisions", () => {
  const mv = (from: string, to: string) => ({ from, to });
  it("an existing destination, case-insensitively", () => {
    expect(findCollisions([mv("A/x.md", "T/P/x.md")], ["T/p/X.md"], [])).toEqual([{ kind: "exists", to: "T/P/x.md" }]);
  });
  it("an existing folder at the destination path", () => {
    expect(findCollisions([mv("A/x.md", "T/P/x.md")], [], ["T/P/x.md"])).toHaveLength(1);
  });
  it("two moves to the same destination", () => {
    expect(findCollisions([mv("A/a/x.md", "T/P/x.md"), mv("A/b/x.md", "T/p/X.md")], [], [])).toEqual([{ kind: "duplicate", to: "T/p/X.md", from: "A/a/x.md" }]);
  });
  it("a move into itself or its own subfolder", () => {
    expect(findCollisions([mv("A/x.md", "A/x.md")], ["A/x.md"], [])).toEqual([{ kind: "inside-itself", from: "A/x.md", to: "A/x.md" }]);
    expect(findCollisions([mv("A/x", "A/x/y")], [], [])).toHaveLength(1);
  });
  it("a destination folder that is an existing file", () => {
    expect(findCollisions([mv("A/x.md", "T/P/x.md")], ["T/p"], [])).toEqual([{ kind: "folder-is-file", to: "T/P/x.md", file: "T/P" }]);
  });
  it("none for a clean plan", () => {
    expect(findCollisions([mv("A/x.md", "T/P/x.md")], ["A/x.md"], ["A", "T"])).toEqual([]);
  });
  it("planMovePart is blocked when anything collides, and says what", () => {
    const p = planMovePart(input({ files: [...FILES, "T/Net work/a.md"], folders: [...input().folders, "T/Net work"] }));
    expect(p).toEqual({ kind: "blocked", collisions: [{ kind: "exists", to: "T/Net work/a.md" }] });
  });
  it("moving into the same Bookspace folder is refused as moving into itself", () => {
    const p = planMovePart(input({ targetRoot: "A", text: "## P\n\n- [[x]]\n", partLine: 0, resolve: () => "A/P/x.md" }));
    expect(p).toMatchObject({ kind: "blocked", collisions: [{ kind: "inside-itself" }] });
  });
  it("collisionMessage names the first few", () => {
    const m = collisionMessage(
      [{ kind: "exists", to: "a" }, { kind: "duplicate", to: "b", from: "x" }, { kind: "inside-itself", from: "c", to: "d" }, { kind: "folder-is-file", to: "e", file: "f" }],
    );
    expect(m).toMatch(/^Nothing was moved: "a" already exists; two pages would both go to "b"; "c" cannot move to "d"; and 1 more\.$/);
    expect(m).not.toMatch(/entr/i);
  });
});

describe("relative link paths", () => {
  it("is relative to the target root", () => {
    expect(relativeLinkPath("T", "T/P/a.md")).toBe("./P/a.md");
    expect(relativeLinkPath("", "P/a.md")).toBe("./P/a.md");
    expect(relativeLinkPath("T", "Other/x.md")).toBe("../Other/x.md");
    expect(relativeLinkPath("T/inner", "Other/x.md")).toBe("../../Other/x.md");
    expect(relativeLinkPath("T/inner", "T/x.md")).toBe("../x.md");
  });
  it("encodes spaces and parentheses", () => {
    expect(encodeLinkPath("./a b/c (1).md")).toBe("./a%20b/c%20%281%29.md");
  });
});

describe("relinkContent", () => {
  const item = (target: Target | null, path: string | null, title = "T", titled = true) => ({ line: 0, title, titled, target, path });
  it("rewrites a Markdown link relative to the target manifest", () => {
    expect(relinkContent(item({ kind: "md", path: "./x.md" }, "T/P/x y.md", "Title"), "T", false, () => "no")).toBe("[Title](./P/x%20y.md)");
    expect(relinkContent(item({ kind: "md", path: "./x.md" }, "Other/x.md", "Title"), "T", false, () => "no")).toBe("[Title](../Other/x.md)");
  });
  it("keeps a wikilink that still finds the file, rewrites one that does not", () => {
    const w = item({ kind: "wikilink", link: "x" }, "T/P/x.md");
    expect(relinkContent(w, "T", true, () => "[[P/x]]")).toBeNull();
    expect(relinkContent(w, "T", false, () => "[[P/x]]")).toBe("[[P/x]]");
  });
  it("leaves text and external links alone", () => {
    expect(relinkContent(item(null, null), "T", false, () => "x")).toBeNull();
    expect(relinkContent(item({ kind: "external", url: "https://a.b" }, null), "T", false, () => "x")).toBeNull();
  });
});

describe("relinkBlock", () => {
  const lines = ["## P", "", "- [A](./a.md)", "  * [[b]]", "\t+ plain", "- [C](./c.md)   "];
  const items = (paths: (string | null)[]) => {
    const all: Entry[] = [];
    walkEntries(parseBookspace(lines.join("\n")).nodes, (e) => all.push(e));
    return all.map((e, i) => ({ line: e.line, title: e.title, titled: e.titled, target: e.target, path: paths[i] }));
  };
  it("replaces only the link content, keeping indentation, bullets and spacing", () => {
    const out = relinkBlock(lines, 0, items(["T/P/a.md", "T/P/b.md", null, "T/P/c.md"]), (it) => (it.target?.kind === "md" ? `[${it.title}](${it.path})` : null));
    expect(out).toEqual(["## P", "", "- [A](T/P/a.md)", "  * [[b]]", "\t+ plain", "- [C](T/P/c.md)   "]);
  });
  it("keeps the line endings out of it (lines are split already) and offsets by the start line", () => {
    const out = relinkBlock(["## P", "- [A](./a.md)"], 10, [{ line: 11, title: "A", titled: true, target: { kind: "md", path: "./a.md" }, path: "x" }], () => "[A](./z.md)");
    expect(out).toEqual(["## P", "- [A](./z.md)"]);
  });
});

describe("blockMatchesPlan and confirmMessage", () => {
  const plan = planMovePart(input());
  if (plan.kind !== "ready") throw new Error("plan");
  it("matches the text it was planned from, not a changed one", () => {
    expect(blockMatchesPlan(BOOK, plan)).toBe(true);
    expect(blockMatchesPlan(BOOK.replace("- Draft idea\n", ""), plan)).toBe(false);
    expect(blockMatchesPlan(BOOK.replace("## Net work", "## Renamed"), plan)).toBe(false);
    expect(blockMatchesPlan("\n" + BOOK, plan)).toBe(false);
  });
  it("itemsAfter points moved entries at the new path and stays at theirs", () => {
    expect(itemsAfter(plan.entries).map((i) => i.path)).toEqual([
      "T/Net work/a.md", "T/Net work/sub/b.md", "T/Net work/a.md", null, null, null, "Other/foreign.md", "A/shared.md", "T/Net work/view.base", "T/Net work/loose.md",
    ]);
  });
  it("states plainly what moves and what stays, listing the first moved paths", () => {
    const m = confirmMessage(plan, "Target", "T/Net work");
    expect(m.split("\n")[0]).toBe(
      'Move "Net work" to Target? 4 pages will be moved to T/Net work/. 2 pages stay where they are and keep their links. Links to the moved pages are updated.',
    );
    expect(m).toContain("A/Net work/a.md → T/Net work/a.md");
    expect(m).not.toMatch(/entr/i);
  });
  it("lists at most eight and says how many more", () => {
    const many = { ...plan, moves: Array.from({ length: 11 }, (_, i) => ({ from: `A/${i}.md`, to: `T/${i}.md` })), stays: [] };
    const lines = confirmMessage(many, "T", "T/P").split("\n");
    expect(lines).toHaveLength(1 + 8 + 1);
    expect(lines[lines.length - 1]).toBe("and 3 more");
  });
  it("copes with one page, none, and nothing staying", () => {
    expect(confirmMessage({ ...plan, moves: [plan.moves[0]], stays: ["x"] }, "T", "T/P").split("\n")[0]).toBe(
      'Move "Net work" to T? 1 page will be moved to T/P/. 1 page stays where it is and keeps its links. Links to the moved pages are updated.',
    );
    expect(confirmMessage({ ...plan, moves: [], stays: [] }, "T", "T/P")).toBe('Move "Net work" to T? No page files will be moved; only the part\'s list moves.');
  });
});
