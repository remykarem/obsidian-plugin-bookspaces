// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile } from "obsidian";
import { findMatches } from "../../src/core/termMatcher";
import { termMarksFor } from "../../src/termMarks/termMarksSettings";
import { TermSource } from "../../src/termMarks/termSource";
import { loadBooks } from "../../src/vault/books";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { resetWorld, settle } from "../helpers/panel";

beforeEach(resetWorld);

const file = (app: FakeApp, path: string) => app.vault.getAbstractFileByPath(path) as TFile;

async function setup() {
  const app = makeVault();
  await app.vault.modify(file(app, "Guide/Intro.md"), "# Welcome\n\nA **load balancer** spreads work. **Cache** is fast.\n");
  await app.vault.modify(file(app, "Guide/Basics.md"), "# Basics\n\nThe **cache** again, and a **C++** note.\n");
  await app.vault.modify(file(app, "Notes/Alpha note.md"), "# Alpha\n\nAn **elsewhere** term.\n");
  await loadBooks(app as never);
  const src = new TermSource(app as never);
  const ready = async () => {
    src.forPath("Guide/Intro.md");
    await settle(300);
    return src.forPath("Guide/Intro.md");
  };
  return { app, src, ready };
}

const keys = (t: NonNullable<ReturnType<TermSource["forPath"]>>, text: string) => findMatches(t.matcher, text).map((m) => m.key);

describe("TermSource", () => {
  it("builds one matcher from the glossary index terms of the page's own book", async () => {
    const { src, ready } = await setup();
    const t = (await ready())!;
    expect(t.root).toBe("Guide");
    expect(keys(t, "a load balancer, Cache and C++")).toEqual(["load balancer", "cache", "c++"]);
    expect(keys(t, "elsewhere")).toEqual([]); // another book's term
    expect(src.forPath("Guide/Basics.md")).toBe(t); // same book: same matcher
  });

  it("gives another book its own terms", async () => {
    const { src, ready } = await setup();
    await ready();
    src.forPath("Notes/Alpha note.md");
    await settle(300);
    const t = src.forPath("Notes/Alpha note.md")!;
    expect(t.root).toBe("Notes");
    expect(keys(t, "an elsewhere and a cache")).toEqual(["elsewhere"]);
  });

  it("gives nothing outside a book or when marks are off", async () => {
    const { app, src, ready } = await setup();
    await ready();
    expect(src.forPath("Loose.md")).toBeNull();
    termMarksFor(app).set({ enabled: false });
    expect(src.forPath("Guide/Intro.md")).toBeNull();
    termMarksFor(app).set({ enabled: true });
    expect(src.forPath("Guide/Intro.md")).not.toBeNull();
  });

  it("gives nothing for a book without terms, or with the glossary turned off", async () => {
    const app = makeVault({ guideFm: "bookspaceGlossary: false" });
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **cache** here.");
    await loadBooks(app as never);
    const src = new TermSource(app as never);
    src.forPath("Guide/Intro.md");
    await settle(300);
    expect(src.forPath("Guide/Intro.md")).toBeNull();
    expect(src.forPath("Notes/Alpha note.md")).toBeNull(); // no terms scanned in Notes
  });

  it("entryOf gives the first entry of a term, as the Glossary lists it", async () => {
    const { ready } = await setup();
    const t = (await ready())!;
    const e = t.entryOf("cache")!;
    expect(e.path).toBe("Guide/Intro.md"); // book order: Intro before Basics
    expect(e.term).toBe("Cache");
    expect(t.entryOf("nope")).toBeUndefined();
  });

  it("follows an edit that changes the term set, and tells subscribers", async () => {
    const { app, src, ready } = await setup();
    const before = (await ready())!;
    const cb = vi.fn();
    src.subscribe(cb);
    const intro = file(app, "Guide/Intro.md");
    await app.vault.modify(intro, "# Welcome\n\nA **load balancer** spreads work. **Router** too.\n");
    src.fileEvent("modify", intro);
    await settle(300);
    expect(cb).toHaveBeenCalled();
    const after = src.forPath("Guide/Intro.md")!;
    expect(after).not.toBe(before);
    expect(keys(after, "router, cache")).toEqual(["router", "cache"]); // cache is still bold on Basics
  });

  it("does not rebuild when nothing changed", async () => {
    const { src, ready } = await setup();
    const a = (await ready())!;
    expect(src.forPath("Guide/Intro.md")).toBe(a);
    expect(src.forPath("Guide/Basics.md")).toBe(a);
  });

  it("definedOn gives the keys a page defines, per page, and is dropped with the index version", async () => {
    const { app, src, ready } = await setup();
    const t = (await ready())!;
    expect([...t.definedOn("Guide/Intro.md")].sort()).toEqual(["cache", "load balancer"]);
    expect([...t.definedOn("Guide/Basics.md")].sort()).toEqual(["c++", "cache"]); // defined on both pages
    expect(t.definedOn("Guide/Basics.md")).toBe(t.definedOn("Guide/Basics.md")); // cached per page
    expect(t.definedOn("Guide/Nope.md").size).toBe(0);
    const intro = file(app, "Guide/Intro.md");
    await app.vault.modify(intro, "# Welcome\n\nA **router** only.\n");
    src.fileEvent("modify", intro);
    await settle(300);
    expect([...src.forPath("Guide/Intro.md")!.definedOn("Guide/Intro.md")]).toEqual(["router"]);
  });
});
