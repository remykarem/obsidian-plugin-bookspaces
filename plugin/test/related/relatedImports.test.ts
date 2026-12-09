// @vitest-environment happy-dom
// Related pages across imported Bookspaces (SPEC 6m): corpus, union term list, one combined ranking, per-context counts.
import { beforeEach, describe, expect, it } from "vitest";
import { resetWorld, settle } from "../helpers/panel";
import { FakeApp } from "../helpers/fakeApp";
import { loadBooks } from "../../src/vault/books";
import { MIN_SIMILARITY, rankRelated, type Counts } from "../../src/core/related";
import { relatedSettingsFor } from "../../src/core/relatedSettings";
import { buildCorpus } from "../../src/core/relatedCorpus";
import { file, rig, type Rig } from "./world";

beforeEach(() => resetWorld());

const man = (title: string, fm: string, pages: string[]) =>
  `---\nbookspaceVersion: 1\nbookspaceTitle: "${title}"\n${fm}\n---\n\n${pages.map((p) => `- [[${p}]]`).join("\n")}\n`;

interface Opts {
  aFm?: string;
  bFm?: string;
  cFm?: string;
  files?: Record<string, string>;
}
function world(o: Opts = {}): FakeApp {
  return new FakeApp(
    {
      "A/BOOKSPACE.md": man("Alpha", o.aFm ?? "bookspaceImports: [B]", ["A1", "A2", "A3"]),
      "A/A1.md": "# A1\n\n**cache** — local store. A cache and a router.\n",
      "A/A2.md": "# A2\n\nThe router and a cache again.\n",
      "A/A3.md": "# A3\n\nNothing relevant here.\n",
      "B/BOOKSPACE.md": man("Beta", o.bFm ?? "", ["B1", "B2", "B3"]),
      "B/B1.md": "# B1\n\n**router** — forwards packets. Every router uses a cache and a proxy.\n",
      "B/B2.md": "# B2\n\n**proxy** — an intermediary. A proxy may cache. The router too.\n",
      "B/B3.md": "# B3\n\n**disk** — storage. The disk is slow.\n",
      "B/BOOKSPACE_CONCEPTS.md": "- **gateway** — joins networks\n",
      "C/BOOKSPACE.md": man("Gamma", o.cFm ?? "", ["C1"]),
      "C/C1.md": "# C1\n\n**gamma** — g. A cache and a router.\n",
      ...o.files,
    },
    "Test Vault",
  );
}

type Ready = { kind: "ready"; rows: { path: string; title: string; shared: string[]; linked: boolean; score: number; book?: string }[] };
async function ready(r: Rig, p: string): Promise<Ready> {
  r.show(p);
  await r.finish();
  const s = r.model.snapshotFor(p);
  if (s.kind !== "ready") throw new Error(`${p}: ${s.kind}`);
  return s as Ready;
}
const setLinks = (app: FakeApp, l: Record<string, Record<string, number>>) => ((app.metadataCache as unknown as { resolvedLinks: unknown }).resolvedLinks = l);

describe("corpus and union term list", () => {
  it("lists pages of the imported Bookspace, tagged with its title; pages of the book itself carry no tag", async () => {
    const r = await rig(world());
    const s = await ready(r, "A/A1.md");
    const byPath = Object.fromEntries(s.rows.map((x) => [x.path, x]));
    expect(byPath["A/A2.md"]).toBeDefined();
    expect(byPath["A/A2.md"].book).toBeUndefined();
    expect(byPath["B/B1.md"].book).toBe("Beta");
    expect(s.rows.find((x) => x.path === "A/A3.md")).toBeUndefined();
    expect(s.rows.some((x) => x.path.startsWith("C/"))).toBe(false);
  });

  it("compares against the union list: shares names terms of A and of B as spelled by the first book that spells them", async () => {
    const app = world({ files: { "B/B2.md": "# B2\n\n**Cache** — beta spelling. **proxy** — x. A proxy and the router; a cache.\n" } });
    const r = await rig(app);
    const s = await ready(r, "A/A1.md");
    const b2 = s.rows.find((x) => x.path === "B/B2.md")!;
    expect(b2.shared).toContain("cache"); // A spells it lower case and is first
    expect(b2.shared).not.toContain("Cache");
    const b1 = s.rows.find((x) => x.path === "B/B1.md")!;
    expect(b1.shared).toContain("router"); // a term only B defines still counts in A's pages
  });

  it("idf is computed over the whole corpus (the score equals the pure ranking over all pages)", async () => {
    const r = await rig(world());
    const s = await ready(r, "A/A1.md");
    const c = (o: Record<string, number>): Counts => new Map(Object.entries(o));
    const expected = rankRelated({
      current: "A/A1.md",
      limit: 20,
      pages: new Map<string, Counts>([
        ["A/A1.md", c({ cache: 2, router: 1 })],
        ["A/A2.md", c({ cache: 1, router: 1 })],
        ["A/A3.md", c({})],
        ["B/B1.md", c({ router: 2, cache: 1, proxy: 1 })],
        ["B/B2.md", c({ proxy: 2, cache: 1, router: 1 })],
        ["B/B3.md", c({ disk: 2 })],
      ]),
    });
    const got = new Map(s.rows.map((x) => [x.path, x.score]));
    expect(got.size).toBeGreaterThan(0);
    for (const e of expected) expect(got.get(e.path)).toBeCloseTo(e.score, 10);
    expect(s.rows.map((x) => x.path).sort()).toEqual(expected.map((e) => e.path).sort());
  });

  it("a concept of the imported Bookspace is a term; its concepts file and its manifest are never pages", async () => {
    const app = world({ files: { "A/A2.md": "# A2\n\nThe gateway and the router.\n", "A/A1.md": "# A1\n\n**cache** — c. The gateway; the router.\n" } });
    const r = await rig(app);
    const s = await ready(r, "A/A1.md");
    expect(s.rows.find((x) => x.path === "A/A2.md")!.shared).toContain("gateway");
    expect(s.rows.some((x) => /BOOKSPACE/.test(x.path))).toBe(false);
  });

  it("B's own settings do not matter (its glossary and related options off); A's related option off hides the block", async () => {
    const r = await rig(world({ bFm: "bookspaceGlossary: false\nbookspaceRelated: false" }));
    const s = await ready(r, "A/A1.md");
    expect(s.rows.some((x) => x.book === "Beta")).toBe(true);
    const off = await rig(world({ aFm: "bookspaceImports: [B]\nbookspaceRelated: false" }));
    expect(off.model.snapshotFor("A/A1.md")).toEqual({ kind: "hidden" });
  });

  it("the imported book's excluded folders and summary page stay out", async () => {
    const r = await rig(world({ bFm: "bookspaceExclude: [skip]", files: { "B/skip/X.md": "cache router proxy", "B/SUMMARY.md": "cache router" } }));
    const s = await ready(r, "A/A1.md");
    expect(s.rows.some((x) => x.path.includes("skip") || x.path.includes("SUMMARY"))).toBe(false);
  });

  it("a book without imports is unchanged: only its own pages, no tags", async () => {
    const r = await rig(world({ aFm: "" }));
    const s = await ready(r, "A/A1.md");
    expect(s.rows.map((x) => x.path)).toEqual(["A/A2.md"]);
    expect(s.rows[0].book).toBeUndefined();
    expect(r.reads.some((p) => p.startsWith("B/"))).toBe(false);
  });

  it("does not show the block for a page of an imported Bookspace in A's context: B shows its own corpus", async () => {
    const r = await rig(world());
    const s = await ready(r, "B/B1.md");
    expect(s.rows.every((x) => x.path.startsWith("B/") && x.book === undefined)).toBe(true);
  });
});

describe("ranking", () => {
  it("one combined list: the pages setting cuts across both books", async () => {
    const app = world();
    relatedSettingsFor(app).set({ pages: 2, terms: 0, score: true });
    const r = await rig(app);
    const s = await ready(r, "A/A1.md");
    expect(s.rows).toHaveLength(2);
    expect(s.rows.every((x) => x.score >= MIN_SIMILARITY)).toBe(true);
    const wide = world();
    relatedSettingsFor(wide).set({ pages: 20, terms: 0, score: true });
    const all = await ready(await rig(wide), "A/A1.md");
    expect(all.rows.length).toBeGreaterThan(2);
    expect(all.rows.slice(0, 2).map((x) => x.path)).toEqual(s.rows.map((x) => x.path));
    expect(all.rows.every((x) => x.score >= MIN_SIMILARITY)).toBe(true);
  });

  it("a link boosts a page of the imported Bookspace in either direction, and says linked", async () => {
    for (const links of <Record<string, Record<string, number>>[]>[{ "A/A3.md": { "B/B3.md": 1 } }, { "B/B3.md": { "A/A3.md": 1 } }]) {
      resetWorld();
      const app = world();
      const r = await rig(app);
      setLinks(app, links);
      const s = await ready(r, "A/A3.md");
      expect(s.rows).toEqual([expect.objectContaining({ path: "B/B3.md", book: "Beta", linked: true, score: 0.15 })]);
    }
  });

  it("tags boost pages of the same book only, never across books", async () => {
    const app = world({ files: { "A/A3.md": "# A3\n\n#shared #more\n", "B/B3.md": "# B3\n\n#shared #more\n", "A/A2.md": "# A2\n\n#shared #more\n" } });
    const r = await rig(app);
    const s = await ready(r, "A/A3.md");
    expect(s.rows.map((x) => x.path)).toEqual(["A/A2.md"]);
  });

  it("a tag alone relates two pages of the same book (control)", async () => {
    const app = world({ aFm: "", files: { "A/A3.md": "# A3\n\n#shared #more #x\n", "A/A2.md": "# A2\n\n#shared #more #x\n" } });
    const s = await ready(await rig(app), "A/A3.md");
    expect(s.rows.map((x) => x.path)).toEqual(["A/A2.md"]);
  });
});

describe("indexing and counts", () => {
  it("waits for the glossaries, then counts every page of the corpus with one combined counter", async () => {
    const r = await rig(world());
    expect(r.show("A/A1.md")).toEqual({ kind: "waiting" });
    await settle(300);
    expect(r.model.snapshotFor("A/A1.md")).toMatchObject({ kind: "indexing", done: 0, total: 6 });
    await r.sch.drain();
    expect(r.model.snapshotFor("A/A1.md").kind).toBe("ready");
  });

  it("A's and B's counts are kept apart: showing a page of B afterwards indexes B on its own list", async () => {
    const r = await rig(world());
    const a = await ready(r, "A/A1.md");
    const b = await ready(r, "B/B1.md");
    expect(r.model.indexedRoots.sort()).toEqual(["A", "B"]);
    // B's own list has no `cache`, so B1 and B2 share only proxy/router there; A's context counts cache too.
    const inA = a.rows.find((x) => x.path === "B/B2.md");
    expect(inA?.shared).toContain("cache");
    expect(b.rows.find((x) => x.path === "B/B2.md")!.shared).not.toContain("cache");
  });

  it("a page edited in B is recounted in A's context alone: no other page is counted again", async () => {
    const app = world();
    relatedSettingsFor(app).set({ pages: 20, terms: 0, score: true });
    const r = await rig(app);
    await ready(r, "A/A1.md");
    const before = r.reads.slice();
    await app.vault.modify(file(app, "B/B3.md"), "# B3\n\n**disk** — storage. A cache, a cache, the router, the router, a cache, a cache, the router and a proxy.\n");
    await r.finish();
    const s = await ready(r, "A/A1.md");
    const added = r.reads.slice(before.length);
    expect(added.filter((p) => p === "B/B3.md").length).toBeGreaterThan(0);
    expect(added.filter((p) => ["A/A1.md", "A/A2.md", "B/B1.md", "B/B2.md"].includes(p)).length).toBe(0);
    expect(s.rows.find((x) => x.path === "B/B3.md")?.shared).toEqual(expect.arrayContaining(["cache", "router"]));
  });

  it("a new term in B changes the union list: every page is counted again", async () => {
    const app = world();
    const r = await rig(app);
    await ready(r, "A/A1.md");
    const before = r.reads.length;
    await app.vault.modify(file(app, "B/B3.md"), "# B3\n\n**disk** — storage. **platter** — a disk plate. The disk is slow.\n");
    await app.vault.modify(file(app, "A/A2.md"), "# A2\n\nThe router and a cache and a platter.\n");
    await r.finish();
    await ready(r, "A/A1.md");
    const added = r.reads.slice(before);
    for (const p of ["A/A1.md", "A/A3.md", "B/B1.md", "B/B2.md"]) expect(added).toContain(p);
  });

  it("changing the import list changes the corpus: the imported rows go, and come back", async () => {
    const app = world();
    const r = await rig(app);
    expect((await ready(r, "A/A1.md")).rows.some((x) => x.book)).toBe(true);
    await app.vault.modify(file(app, "A/BOOKSPACE.md"), man("Alpha", "", ["A1", "A2", "A3"]));
    await loadBooks(app as never);
    r.model.booksChanged();
    await r.finish();
    const without = await ready(r, "A/A1.md");
    expect(without.rows.some((x) => x.book)).toBe(false);
    await app.vault.modify(file(app, "A/BOOKSPACE.md"), man("Alpha", "bookspaceImports: [B]", ["A1", "A2", "A3"]));
    await loadBooks(app as never);
    r.model.booksChanged();
    await r.finish();
    expect((await ready(r, "A/A1.md")).rows.some((x) => x.book === "Beta")).toBe(true);
  });

  it("falls back to the folder name for a Bookspace without a title", async () => {
    const app = world({ files: { "B/BOOKSPACE.md": "---\nbookspaceVersion: 1\n---\n\n- [[B1]]\n- [[B2]]\n- [[B3]]\n" } });
    const s = await ready(await rig(app), "A/A1.md");
    expect(s.rows.find((x) => x.path === "B/B1.md")!.book).toBe("B");
  });

  it("mutual imports and a three-book cycle both settle", async () => {
    const mutual = world({ bFm: "bookspaceImports: [A]" });
    const r = await rig(mutual);
    const a = await ready(r, "A/A1.md");
    const b = await ready(r, "B/B1.md");
    expect(a.rows.some((x) => x.book === "Beta")).toBe(true);
    expect(b.rows.some((x) => x.book === "Alpha")).toBe(true);
    expect(b.rows.every((x) => x.path !== "C/C1.md")).toBe(true);
    resetWorld();
    const ring = world({ bFm: "bookspaceImports: [C]", cFm: "bookspaceImports: [A]" });
    const r2 = await rig(ring);
    for (const p of ["A/A1.md", "B/B1.md", "C/C1.md"]) await ready(r2, p);
    // A reads B but not C: imports are not followed.
    const a2 = await ready(r2, "A/A1.md");
    expect(a2.rows.some((x) => x.path.startsWith("C/"))).toBe(false);
    const c = await ready(r2, "C/C1.md");
    expect(c.rows.every((x) => !x.path.startsWith("B/"))).toBe(true);
  });
});

describe("buildCorpus", () => {
  const p = (path: string) => ({ path });
  it("keeps a page listed twice once, under the first group", () => {
    const c = buildCorpus([
      { root: "A", pages: [p("A/1.md"), p("X/2.md")] },
      { root: "B", pages: [p("X/2.md"), p("B/3.md"), p("B/3.md")] },
    ]);
    expect(c.pages.map((x) => x.path)).toEqual(["A/1.md", "X/2.md", "B/3.md"]);
    expect(c.rootOf.get("X/2.md")).toBe("A");
    expect(c.rootOf.get("B/3.md")).toBe("B");
  });
});

