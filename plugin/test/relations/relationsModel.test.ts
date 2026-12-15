// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { resetWorld, settle } from "../helpers/panel";
import { loadBooks } from "../../src/vault/books";
import { file, makeWorld, man, rig } from "./world";

beforeEach(() => resetWorld());

const keys = (items: { member: { tag: string; term?: string; text?: string } }[]) => items.map((i) => (i.member.tag === "term" ? i.member.term : i.member.text));

describe("terms and the resolver", () => {
  it("reads own terms, aliases, concepts and imported terms", async () => {
    const r = await rig();
    r.model.status("B");
    await r.finish();
    const terms = r.model.termsOf("B").map((t) => t.key);
    expect(terms).toEqual(expect.arrayContaining(["queue", "priority queue", "buffer", "graph", "tree"]));
    expect(terms).not.toContain("line"); // an alias is not a term of its own
    const list = r.model.termList("B")!;
    expect(list.mainOf.get("line")).toBe("queue");
    expect(r.model.termsOf("B").find((t) => t.key === "tree")!.entry.fromBook?.root).toBe("C");
  });

  it("an alias lead-in lands on the main term, a concept subject works, an imported term as subject works", async () => {
    const r = await rig();
    r.model.status("B");
    await r.finish();
    const g = r.model.graphFor("B");
    expect(keys(g.children("queue", "taxonomy"))).toEqual(["priority queue", "deque", "circular buffer variant", "ring queue"]);
    expect(keys(g.children("queue", "anatomy"))).toEqual(["head", "tail"]);
    expect(keys(g.children("buffer", "example"))).toEqual(["queue"]);
    expect(keys(g.children("graph", "taxonomy"))).toEqual(["dag"]);
  });

  it("an imported Bookspace brings terms, not its relation lists", async () => {
    const r = await rig();
    r.model.status("B");
    await r.finish();
    const g = r.model.graphFor("B");
    expect(keys(g.children("graph", "taxonomy"))).not.toContain("tree"); // C1's own list
    expect(r.reads.filter((p) => p === "C/C1.md").length).toBe(1); // read once by the glossary, never by the relations
    expect(r.model.readsOf("B")).toBe(5);
  });

  it("pages outside the book are not read for relations", async () => {
    const r = await rig();
    r.model.status("B");
    await r.finish();
    expect(r.model.graphFor("B").children("queue", "taxonomy").some((i) => i.sources.some((s) => s.path === "Loose.md"))).toBe(false);
  });
});

describe("status and scanning", () => {
  it("starts only when a book is asked for, then goes waiting, indexing N / M, ready", async () => {
    const r = await rig();
    await r.finish();
    expect(r.reads).toEqual([]);
    expect(r.model.indexedRoots).toEqual([]);
    expect(r.model.status("B")).toEqual({ kind: "waiting" });
    await settle(200);
    expect(r.model.status("B")).toMatchObject({ kind: "indexing", done: 0, total: 5 });
    await r.sch.step();
    expect(r.model.status("B")).toEqual({ kind: "ready" });
  });

  it("scans in batches of 20 pages with a yield between", async () => {
    const files: Record<string, string> = {};
    const names: string[] = [];
    for (let i = 0; i < 45; i++) (names.push(`P${i}`), (files[`B/P${i}.md`] = `# P${i}\n\nText ${i}\n`));
    const r = await rig(makeWorld({ files, fm: `bookspaceImports: [C]` }));
    r.model.status("B");
    await settle(200);
    await r.sch.step();
    expect(r.model.status("B")).toMatchObject({ kind: "indexing", done: 20, total: 50 });
    await r.sch.step();
    expect(r.model.status("B")).toMatchObject({ kind: "indexing", done: 40, total: 50 });
    await r.sch.step();
    expect(r.model.status("B").kind).toBe("ready");
  });

  it("an unknown book is unknown and reads nothing", async () => {
    const r = await rig();
    expect(r.model.status("Nope")).toEqual({ kind: "unknown" });
    expect(r.model.graphFor("Nope").terms()).toEqual([]);
  });

  it("the option off: off, no scan, empty graph and terms", async () => {
    const r = await rig(makeWorld({ fm: "bookspaceRelations: false" }));
    expect(r.model.status("B")).toEqual({ kind: "off" });
    await r.finish();
    expect(r.reads).toEqual([]);
    expect(r.model.indexedRoots).toEqual([]);
    expect(r.model.graphFor("B").terms()).toEqual([]);
    expect(r.model.termsOf("B")).toEqual([]);
    expect(r.model.termList("B")).toBeNull();
  });

  it("turning the option off drops the book's relations", async () => {
    const r = await rig();
    r.model.status("B");
    await r.finish();
    expect(r.model.indexedRoots).toEqual(["B"]);
    await r.app.vault.modify(file(r.app, "B/BOOKSPACE.md"), man("Beta", "bookspaceRelations: false", ["Queue"]));
    await loadBooks(r.app as never);
    r.model.booksChanged();
    expect(r.model.indexedRoots).toEqual([]);
    expect(r.model.status("B")).toEqual({ kind: "off" });
  });
});

describe("the per-page cache and invalidation", () => {
  async function ready() {
    const r = await rig();
    r.model.status("B");
    await r.finish();
    r.model.status("B");
    return r;
  }

  it("an edit rereads only that page", async () => {
    const r = await ready();
    expect(r.model.readsOf("B")).toBe(5);
    await r.app.vault.modify(file(r.app, "B/Plain.md"), "# Plain\n\nTypes of queue:\n- **head**\n");
    await settle(600);
    await r.sch.drain();
    r.model.status("B");
    await r.finish();
    expect(r.model.readsOf("B")).toBe(6);
    expect(keys(r.model.graphFor("B").children("queue", "taxonomy"))).toContain("head");
  });

  it("an unchanged signature is not reread (a repeat modify event with the same mtime and size)", async () => {
    const r = await ready();
    r.model.fileEvent("modify", file(r.app, "B/Plain.md"));
    await settle(600);
    await r.finish();
    expect(r.model.readsOf("B")).toBe(5);
  });

  it("a new page is read; a deleted page leaves the graph; a renamed page is read under its new path", async () => {
    const r = await ready();
    await r.app.vault.create("B/New.md", "# New\n\nParts of deque:\n- **head**\n");
    await settle(100);
    await r.finish();
    expect(keys(r.model.graphFor("B").children("deque", "anatomy"))).toEqual(["head"]);
    await r.app.vault.delete(file(r.app, "B/Cycle.md"));
    await settle(100);
    await r.finish();
    expect(r.model.graphFor("B").children("ring queue", "taxonomy")).toEqual([]);
    await r.app.vault.rename(file(r.app, "B/New.md"), "B/Newer.md");
    await settle(100);
    await r.finish();
    expect(r.model.graphFor("B").children("deque", "anatomy")[0].sources[0].path).toBe("B/Newer.md");
  });

  it("a changed term list rereads every page, and a new term makes a list readable", async () => {
    const r = await ready();
    expect(r.model.graphFor("B").children("queue", "taxonomy").map((i) => i.member.tag)).toContain("text");
    await r.app.vault.modify(file(r.app, "B/Terms.md"), "# Terms\n\n**priority queue** — a. **deque** — d. **head** — h. **tail** — t. **ring queue** — r. **dag** — d. **edge** — e. **circular buffer variant** — c.\n");
    await settle(600);
    await r.finish();
    r.model.status("B");
    await r.finish();
    expect(r.model.readsOf("B")).toBe(10);
    expect(r.model.graphFor("B").children("queue", "taxonomy").every((i) => i.member.tag === "term")).toBe(true);
  });

  it("one graph per book, rebuilt only when the relations changed", async () => {
    const r = await ready();
    const g = r.model.graphFor("B");
    expect(r.model.graphFor("B")).toBe(g);
    expect(g.of("queue").kinds.map((x) => x.items.length)).toEqual([3, 1]); // the list on Queue and the list on Alias (the alias "line")
    expect(g.children("queue", "taxonomy")).toHaveLength(4);
  });

  it("subscribers hear about progress and can unsubscribe", async () => {
    const r = await rig();
    let n = 0;
    const off = r.model.subscribe(() => n++);
    r.model.status("B");
    await r.finish();
    expect(n).toBeGreaterThan(0);
    off();
    const before = n;
    r.model.poke();
    expect(n).toBe(before);
  });
});
