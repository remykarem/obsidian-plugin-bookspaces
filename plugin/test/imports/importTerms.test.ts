// @vitest-environment happy-dom
// Imported glossary: loading the list, the term source (precedence, B's glossary off, cycles, live updates), tooltips, opening.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findMatches } from "../../src/core/termMatcher";
import { termMarksFor } from "../../src/termMarks/termMarksSettings";
import { TermSource } from "../../src/termMarks/termSource";
import { tooltipFor } from "../../src/termMarks/termIcon";
import { resetWorld, settle } from "../helpers/panel";
import { file, load, makeWorld, manifest } from "./world";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossary: vi.fn(async () => {}),
  openGlossaryEntry: vi.fn(async () => {}),
}));
import { openGlossary, openGlossaryEntry } from "../../src/glossary";
import { openTerm } from "../../src/termMarks/openTerm";

beforeEach(() => {
  resetWorld();
  vi.clearAllMocks();
});

async function ready(app: ReturnType<typeof makeWorld>, path: string) {
  const src = new TermSource(app as never);
  src.forPath(path);
  await settle(400);
  return { src, terms: () => src.forPath(path) };
}
const keys = (t: NonNullable<ReturnType<TermSource["forPath"]>>, text: string) => findMatches(t.matcher, text).map((m) => m.key);

describe("loading the import list", () => {
  it("resolves the list to known books and warns about the rest, in the manifest warnings", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: [B, A, B, Nowhere, C]" });
    const books = await load(app);
    const a = books.find((b) => b.root === "A")!;
    expect(a.imports).toEqual(["B", "C"]);
    expect(a.book.warnings).toEqual([
      'bookspaceImports: "A" is this book itself; ignored',
      'bookspaceImports: "B" is listed twice; ignored',
      'bookspaceImports: "Nowhere" is not a book in this vault; ignored',
    ]);
    expect(books.find((b) => b.root === "B")!.imports).toEqual([]);
  });
  it("the retired key is read, merged after the new key without repeats, and warns to rename", async () => {
    const legacy = (await load(makeWorld({ aFm: "bookspaceImportGlossary: [B]" }))).find((b) => b.root === "A")!;
    expect(legacy.imports).toEqual(["B"]);
    expect(legacy.book.warnings).toEqual(["bookspaceImportGlossary was renamed bookspaceImports; it still works, rename it"]);
    const both = (await load(makeWorld({ aFm: "bookspaceImports: [C]\nbookspaceImportGlossary: [B, C]" }))).find((b) => b.root === "A")!;
    expect(both.imports).toEqual(["C", "B"]);
    expect(both.book.warnings).toHaveLength(1);
  });
  it("a hand-edited invalid value warns and keeps the default", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: B" });
    const a = (await load(app)).find((b) => b.root === "A")!;
    expect(a.imports).toEqual([]);
    expect(a.book.warnings).toEqual(["bookspaceImports: expected a list of book folder paths; using the default"]);
  });
});

describe("term source with imports", () => {
  it("marks B's terms (bold terms and concepts) in a page of A, and keeps A's own", async () => {
    const app = makeWorld();
    await load(app);
    const { terms } = await ready(app, "A/A2.md");
    const t = terms()!;
    expect(keys(t, "the router, a switch, the gateway, latency and cache; proxy")).toEqual(["router", "switch", "gateway", "latency", "cache", "proxy"]);
  });

  it("the book read wins a term both define: its line is first, both stay listed, tooltip is A's", async () => {
    const app = makeWorld();
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    const es = t.entriesOf("cache");
    expect(es.map((e) => e.path)).toEqual(["A/A1.md", "B/B1.md"]);
    expect(es.map((e) => e.fromBook?.title)).toEqual([undefined, "Beta"]);
    expect(t.entryOf("cache")!.path).toBe("A/A1.md");
    expect(tooltipFor(t, "cache")).not.toContain("from");
  });

  it("an earlier import wins a later one", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: [C, B]", files: { "C/C1.md": "# C1\n\n**cache** — gamma cache.\n" } });
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    expect(t.entriesOf("cache").map((e) => e.fromBook?.title)).toEqual([undefined, "Gamma", "Beta"]);
  });

  it("a B-only term's tooltip says which book it came from", async () => {
    const app = makeWorld();
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    expect(tooltipFor(t, "switch")).toMatch(/\(from Beta\)$/);
    expect(tooltipFor(t, "latency")).toBe("No definition yet (from Beta)");
    expect(t.definedOn("A/A1.md").has("switch")).toBe(false);
  });

  it("works when B's own Glossary option is off, without B getting marks", async () => {
    const app = makeWorld({ bFm: "bookspaceGlossary: false" });
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    expect(keys(t, "switch and gateway")).toEqual(["switch", "gateway"]);
    expect(t.entryOf("switch")!.fromBook).toMatchObject({ root: "B", glossary: false });
    const b = (await ready(app, "B/B1.md")).terms();
    expect(b).toBeNull();
  });

  it("A's own Glossary option off: imports show nothing", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: [B]\nbookspaceGlossary: false" });
    await load(app);
    const { terms } = await ready(app, "A/A2.md");
    expect(terms()).toBeNull();
  });

  it("nothing is marked when marks are off, and B does not get A's terms", async () => {
    const app = makeWorld();
    await load(app);
    const { src, terms } = await ready(app, "A/A2.md");
    expect(terms()).not.toBeNull();
    termMarksFor(app as never).set({ enabled: false });
    expect(src.forPath("A/A2.md")).toBeNull();
    termMarksFor(app as never).set({ enabled: true });
    const b = await ready(app, "B/B1.md");
    expect(keys(b.terms()!, "cache router gamma ray")).toEqual(["cache", "router"]);
  });
});

describe("not transitive, mutual imports and cycles", () => {
  it("A and B importing each other: each gets the other's own terms once, and nothing hangs", async () => {
    const app = makeWorld({ bFm: "bookspaceImports: [A]" });
    await load(app);
    const a = (await ready(app, "A/A2.md")).terms()!;
    const b = (await ready(app, "B/B2.md")).terms()!;
    expect(a.entriesOf("switch").map((e) => e.path)).toEqual(["B/B1.md"]);
    expect(b.entriesOf("switch").map((e) => e.path)).toEqual(["B/B1.md"]);
    expect(b.entriesOf("cache").map((e) => e.path)).toEqual(["B/B1.md", "A/A1.md"]);
    expect(b.entriesOf("cache").map((e) => e.fromBook?.title)).toEqual([undefined, "Alpha"]);
    expect(a.entriesOf("cache").map((e) => e.fromBook?.title)).toEqual([undefined, "Beta"]);
  });

  it("a 3-cycle A->B->C->A: each book has only its direct import's own terms", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: [B]", bFm: "bookspaceImports: [C]", cFm: "bookspaceImports: [A]" });
    await load(app);
    const a = (await ready(app, "A/A2.md")).terms()!;
    const b = (await ready(app, "B/B2.md")).terms()!;
    const c = (await ready(app, "C/C1.md")).terms()!;
    expect(keys(a, "gamma ray switch")).toEqual(["switch"]); // B's, not C's (B's import)
    expect(keys(b, "gamma ray switch router")).toEqual(["gamma ray", "switch", "router"]); // own + C's; not A's "cache"-only terms
    expect(b.entriesOf("cache").map((e) => e.fromBook?.title)).toEqual([undefined]);
    expect(keys(c, "gamma ray cache router")).toEqual(["gamma ray", "cache"]); // own + A's own terms ("cache"); not B's "router"
    expect(c.entriesOf("router")).toEqual([]);
  });

  it("a chain A->B->C: C's terms never reach A", async () => {
    const app = makeWorld({ bFm: "bookspaceImports: [C]" });
    await load(app);
    const a = (await ready(app, "A/A2.md")).terms()!;
    expect(keys(a, "gamma ray")).toEqual([]);
  });
});

describe("live updates", () => {
  it("changing the import list rebuilds A's terms", async () => {
    const app = makeWorld({ aFm: "bookspaceImports: []" });
    await load(app);
    const { src, terms } = await ready(app, "A/A2.md");
    expect(keys(terms()!, "switch")).toEqual([]);
    await app.fileManager.processFrontMatter(file(app, "A/BOOKSPACE.md"), (fm: Record<string, unknown>) => (fm.bookspaceImports = ["B"]));
    await load(app);
    src.forPath("A/A2.md");
    await settle(400);
    expect(keys(src.forPath("A/A2.md")!, "switch")).toEqual(["switch"]);
    await app.fileManager.processFrontMatter(file(app, "A/BOOKSPACE.md"), (fm: Record<string, unknown>) => (fm.bookspaceImports = []));
    await load(app);
    expect(keys(src.forPath("A/A2.md")!, "switch")).toEqual([]);
  });

  it("editing a page of B changes A's terms, and the source tells its subscribers", async () => {
    const app = makeWorld();
    await load(app);
    const { src, terms } = await ready(app, "A/A2.md");
    const seen = vi.fn();
    src.subscribe(seen);
    expect(keys(terms()!, "firewall")).toEqual([]);
    await app.vault.modify(file(app, "B/B2.md"), "# B2\n\n**proxy** — forwards requests.\n\n**firewall** — blocks.\n");
    src.fileEvent("modify", file(app, "B/B2.md"));
    await settle(400);
    expect(seen).toHaveBeenCalled();
    expect(keys(src.forPath("A/A2.md")!, "firewall")).toEqual(["firewall"]);
  });

  it("editing B's concepts file changes A's terms", async () => {
    const app = makeWorld();
    await load(app);
    const { src, terms } = await ready(app, "A/A2.md");
    expect(keys(terms()!, "jitter")).toEqual([]);
    await app.vault.modify(file(app, "B/BOOKSPACE_CONCEPTS.md"), "- **gateway** — joins networks\n- **jitter** — variance\n");
    src.fileEvent("modify", file(app, "B/BOOKSPACE_CONCEPTS.md"));
    await settle(400);
    expect(keys(src.forPath("A/A2.md")!, "jitter")).toEqual(["jitter"]);
  });

  it("renaming B's title changes the tooltip", async () => {
    const app = makeWorld();
    await load(app);
    const { src, terms } = await ready(app, "A/A2.md");
    expect(tooltipFor(terms()!, "switch")).toMatch(/\(from Beta\)$/);
    await app.vault.modify(file(app, "B/BOOKSPACE.md"), manifest("Bravo", "", ["B1", "B2"]));
    await load(app);
    expect(tooltipFor(src.forPath("A/A2.md")!, "switch")).toMatch(/\(from Bravo\)$/);
  });
});

describe("opening an imported term", () => {
  it("a B-only term defined on one page opens that page of B", async () => {
    const app = makeWorld();
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    await openTerm(app as never, t, "switch", "A/A2.md");
    expect(openGlossaryEntry).toHaveBeenCalledTimes(1);
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("B/B1.md");
  });

  it("a B concept without a definition opens B's concepts file", async () => {
    const app = makeWorld();
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    await openTerm(app as never, t, "latency", "A/A2.md");
    const e = vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string; line: number };
    expect([e.path, e.line]).toEqual(["B/BOOKSPACE_CONCEPTS.md", 1]);
  });

  it("a term defined in both opens A's own", async () => {
    const app = makeWorld();
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    await openTerm(app as never, t, "cache", "A/A2.md");
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("A/A1.md");
  });

  it("an imported line asked for by book opens B's, even when A defines the term too", async () => {
    const app = makeWorld();
    await load(app);
    const t = (await ready(app, "A/A2.md")).terms()!;
    await openTerm(app as never, t, "cache", "A/A2.md", "B");
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("B/B1.md");
  });

  it("a B term defined on several pages opens B's Glossary at the term; with B's Glossary off, the first page", async () => {
    const files = { "B/B2.md": "# B2\n\n**proxy** — forwards requests. **switch** — again.\n" };
    let app = makeWorld({ files });
    await load(app);
    let t = (await ready(app, "A/A2.md")).terms()!;
    await openTerm(app as never, t, "switch", "A/A2.md");
    expect(openGlossary).toHaveBeenCalledWith(app, "B", "switch");
    expect(openGlossaryEntry).not.toHaveBeenCalled();

    resetWorld();
    vi.clearAllMocks();
    app = makeWorld({ files, bFm: "bookspaceGlossary: false" });
    await load(app);
    t = (await ready(app, "A/A2.md")).terms()!;
    await openTerm(app as never, t, "switch", "A/A2.md");
    expect(openGlossary).not.toHaveBeenCalled();
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("B/B1.md");
  });
});
