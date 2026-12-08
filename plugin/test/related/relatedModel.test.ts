// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetWorld, settle } from "../helpers/panel";
import { loadBooks } from "../../src/vault/books";
import { MIN_SIMILARITY } from "../../src/core/related";
import { file, makeWorld, manifest, rig } from "./world";

beforeEach(() => resetWorld());

describe("on-demand start", () => {
  it("reads nothing at construction, and nothing for pages outside any book, the manifest or non-md files", async () => {
    const r = await rig(makeWorld({ files: { "B/pic.png": "x", "B/BOOKSPACE_CONCEPTS.md": "- **gateway** — g\n" } }));
    await r.finish();
    expect(r.reads).toEqual([]);
    for (const p of ["Loose.md", "B/BOOKSPACE.md", "B/BOOKSPACE_CONCEPTS.md", "B/pic.png", "nope.md"]) expect(r.model.snapshotFor(p)).toEqual({ kind: "hidden" });
    await r.finish();
    expect(r.reads).toEqual([]);
    expect(r.model.indexedRoots).toEqual([]);
  });

  it("never starts for a book whose option is off", async () => {
    const r = await rig(makeWorld({ fm: "bookspaceRelated: false" }));
    expect(r.model.snapshotFor("B/Cache.md")).toEqual({ kind: "hidden" });
    await r.finish();
    expect(r.reads).toEqual([]);
    expect(r.model.indexedRoots).toEqual([]);
  });

  it("hides pages in an excluded folder and SUMMARY.md", async () => {
    const r = await rig(makeWorld({ fm: "bookspaceExclude: [skip]", files: { "B/skip/X.md": "cache", "B/SUMMARY.md": "- [[Cache]]" } }));
    expect(r.model.snapshotFor("B/skip/X.md")).toEqual({ kind: "hidden" });
    expect(r.model.snapshotFor("B/SUMMARY.md")).toEqual({ kind: "hidden" });
  });

  it("starts when a page of a book with the option on is first shown: glossary phase, then counting, then results", async () => {
    const r = await rig();
    const seen: string[] = [];
    r.model.subscribe(() => seen.push(r.model.snapshotFor("B/Cache.md").kind));
    expect(r.show("B/Cache.md")).toEqual({ kind: "waiting" });
    await settle(200); // the glossary scan finishes
    const s = r.model.snapshotFor("B/Cache.md");
    expect(s).toMatchObject({ kind: "indexing", done: 0, total: 5 });
    await r.sch.step(); // all five pages fit in one batch
    expect(r.model.snapshotFor("B/Cache.md").kind).toBe("ready");
    expect(seen).toContain("indexing");
    expect(seen[seen.length - 1]).toBe("ready");
  });

  it("each page is read once through cachedRead by the glossary scan and once by the counting, nothing else", async () => {
    const r = await rig();
    r.show("B/Cache.md");
    await r.finish();
    expect(r.model.snapshotFor("B/Cache.md").kind).toBe("ready");
    const per = new Map<string, number>();
    for (const p of r.reads) per.set(p, (per.get(p) ?? 0) + 1);
    for (const p of ["B/Cache.md", "B/Router.md", "B/Proxy.md", "B/Disk.md", "B/Net.md"]) expect(per.get(p)).toBe(2);
    expect(per.has("C/C1.md")).toBe(false); // the other book is never read
  });
});

describe("ranking through the model", () => {
  it("lists related pages with shared terms and the link tag, best first", async () => {
    const app = makeWorld();
    const r = await rig(app);
    (app.metadataCache as unknown as { resolvedLinks: Record<string, Record<string, number>> }).resolvedLinks = { "B/Proxy.md": { "B/Router.md": 1 } };
    r.show("B/Router.md");
    await r.finish();
    const s = r.model.snapshotFor("B/Router.md");
    expect(s.kind).toBe("ready");
    if (s.kind !== "ready") return;
    expect(s.rows.map((x) => x.path)).toContain("B/Proxy.md");
    const proxy = s.rows.find((x) => x.path === "B/Proxy.md")!;
    expect(proxy.linked).toBe(true);
    expect(proxy.title).toBe("Proxy");
    expect(proxy.shared.length).toBeGreaterThan(0);
    expect(s.rows.every((x) => x.path !== "B/Net.md" && x.path !== "B/Router.md")).toBe(true);
    expect(s.rows.length).toBeLessThanOrEqual(3);
  });

  it("shows no rows when nothing passes MIN_SIMILARITY", async () => {
    const r = await rig();
    r.show("B/Net.md");
    await r.finish();
    expect(r.model.snapshotFor("B/Net.md")).toEqual({ kind: "ready", rows: [] });
    expect(MIN_SIMILARITY).toBeGreaterThan(0);
  });

  it("a page with a link alone (no terms) can still be related", async () => {
    const app = makeWorld();
    const r = await rig(app);
    (app.metadataCache as unknown as { resolvedLinks: unknown }).resolvedLinks = { "B/Net.md": { "B/Disk.md": 1 } };
    r.show("B/Net.md");
    await r.finish();
    const s = r.model.snapshotFor("B/Net.md");
    expect(s).toMatchObject({ kind: "ready" });
    if (s.kind === "ready") expect(s.rows).toEqual([{ path: "B/Disk.md", title: "Disk", shared: [], linked: true, score: 0.15 }]);
  });

  it("shared tags count (frontmatter and inline)", async () => {
    const app = makeWorld({ files: { "B/T1.md": "---\ntags: [a, b]\n---\nx\n", "B/T2.md": "#a #b\n" } });
    const r = await rig(app);
    r.show("B/T1.md");
    await r.finish();
    const s = r.model.snapshotFor("B/T1.md");
    if (s.kind !== "ready") throw new Error(s.kind);
    expect(s.rows.map((x) => x.path)).toEqual(["B/T2.md"]);
  });

  it("aliases fold into the main term in the shared line", async () => {
    const app = makeWorld({
      files: {
        "B/Cache.md": "# Cache\n\n**cache** / **buffer** — store. buffer buffer\n",
        "B/Router.md": "# Router\n\n**router** — forwards. The cache is used.\n",
      },
    });
    const r = await rig(app);
    r.show("B/Cache.md");
    await r.finish();
    const s = r.model.snapshotFor("B/Router.md");
    if (s.kind !== "ready") throw new Error(s.kind);
    const row = s.rows.find((x) => x.path === "B/Cache.md");
    expect(row?.shared).toEqual(["cache"]);
  });
});

describe("invalidation", () => {
  it("an edit recounts only that page and updates the visible block", async () => {
    const app = makeWorld();
    const r = await rig(app);
    r.show("B/Net.md");
    await r.finish();
    expect(r.model.snapshotFor("B/Net.md")).toEqual({ kind: "ready", rows: [] });
    r.reads.length = 0;
    const live: string[] = [];
    r.model.subscribe(() => live.push(r.model.snapshotFor("B/Net.md").kind));
    await app.vault.modify(file(app, "B/Net.md"), "# Net\n\nthe router and the cache and the router again, cache.\n");
    await settle(100); // the glossary index rescans the edited page (no new bold term: no recount of the book)
    await r.finish();
    expect(r.reads.filter((p) => p !== "B/Net.md")).toEqual([]);
    const s = r.model.snapshotFor("B/Net.md");
    if (s.kind !== "ready") throw new Error(s.kind);
    expect(s.rows.length).toBeGreaterThan(0);
    expect(live[live.length - 1]).toBe("ready");
    expect(live).not.toContain("indexing"); // the old counts stay on screen while the page is recounted
  });

  it("many edits in a row make one look (debounced)", async () => {
    const app = makeWorld();
    const r = await rig(app);
    r.show("B/Net.md");
    await r.finish();
    const seen = vi.fn();
    r.model.subscribe(seen);
    for (let i = 0; i < 5; i++) await app.vault.modify(file(app, "B/Net.md"), `# Net\n\nedit ${i}\n`);
    expect(r.sch.queue.filter((q) => q.delay === 500).length).toBeGreaterThanOrEqual(5);
    await r.sch.drain();
    await settle(100);
    // only the last scheduled look acts: counts by the glossary rescan or the recount may add a few, never five
    const lookAts = seen.mock.calls.length;
    expect(lookAts).toBeLessThan(8);
  });

  it("a changed term list (a new bold term on a page) discards all counts and recounts the book", async () => {
    const app = makeWorld();
    const r = await rig(app);
    r.show("B/Cache.md");
    await r.finish();
    r.reads.length = 0;
    await app.vault.modify(file(app, "B/Net.md"), "# Net\n\n**latency** — delay. Words.\n");
    await settle(100);
    const s = r.model.snapshotFor("B/Cache.md");
    expect(s.kind).toBe("indexing");
    await r.finish();
    expect(r.model.snapshotFor("B/Cache.md").kind).toBe("ready");
    expect(new Set(r.reads.filter((p) => p.startsWith("B/")))).toEqual(new Set(["B/Cache.md", "B/Router.md", "B/Proxy.md", "B/Disk.md", "B/Net.md"]));
  });

  it("deleting a page drops it from the results; renaming keeps its counts without a read", async () => {
    const app = makeWorld();
    const r = await rig(app);
    r.show("B/Router.md");
    await r.finish();
    r.reads.length = 0;
    await app.vault.rename(file(app, "B/Proxy.md"), "B/Proxy2.md");
    await settle(100);
    await r.finish();
    const s = r.model.snapshotFor("B/Router.md");
    if (s.kind !== "ready") throw new Error(s.kind);
    expect(s.rows.map((x) => x.path)).toContain("B/Proxy2.md");
    expect(r.reads).toEqual([]); // the glossary index and the counts both keep a moved page's cache
    await app.vault.delete(file(app, "B/Proxy2.md"));
    await r.finish();
    const t = r.model.snapshotFor("B/Router.md");
    if (t.kind !== "ready") throw new Error(t.kind);
    expect(t.rows.map((x) => x.path)).not.toContain("B/Proxy2.md");
  });

  it("turning the option off drops the book's counts and hides the block; on again counts again", async () => {
    const app = makeWorld();
    const r = await rig(app);
    r.show("B/Cache.md");
    await r.finish();
    expect(r.model.indexedRoots).toEqual(["B"]);
    await app.vault.modify(file(app, "B/BOOKSPACE.md"), manifest("bookspaceRelated: false"));
    await loadBooks(app as never);
    r.model.booksChanged();
    expect(r.model.indexedRoots).toEqual([]);
    expect(r.model.snapshotFor("B/Cache.md")).toEqual({ kind: "hidden" });
    await app.vault.modify(file(app, "B/BOOKSPACE.md"), manifest(""));
    await loadBooks(app as never);
    r.model.booksChanged();
    expect(r.model.snapshotFor("B/Cache.md").kind).toBe("indexing");
    await r.finish();
    expect(r.model.snapshotFor("B/Cache.md").kind).toBe("ready");
  });

  it("dispose stops it all", async () => {
    const r = await rig();
    r.model.snapshotFor("B/Cache.md");
    await settle(200);
    r.model.dispose();
    await r.sch.drain();
    expect(r.model.snapshotFor("B/Cache.md")).toEqual({ kind: "hidden" });
    expect(r.model.indexedRoots).toEqual([]);
  });
});
