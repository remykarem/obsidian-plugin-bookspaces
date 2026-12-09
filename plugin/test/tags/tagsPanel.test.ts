// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { TagsView } from "../../src/tags/tagsView";
import { tagsIndexFor } from "../../src/tags/tagsIndex";
import { click, type as typeInto } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { MarkdownView, WorkspaceLeaf as FakeLeaf, setPlatform } from "../helpers/obsidian";
import { bodyEl, filterInput, mount, q, resetWorld, row, settle } from "../helpers/panel";

beforeEach(resetWorld);

const file = (app: FakeApp, path: string) => app.vault.getAbstractFileByPath(path) as TFile;
const INTRO = "# Welcome\n\nSome text #Interview here and #interview again.\n\n```\n#fenced\n```\n";

/** The Guide vault with tagged pages (Extra is not listed in the book, so its tag never counts). */
async function tagVault(fm?: string): Promise<FakeApp> {
  const app = makeVault({ guideFm: fm });
  const set = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await set("Guide/Intro.md", INTRO);
  await set("Guide/Basics.md", "# Basics Live\n\n#interview/google and #Zeta\n");
  await set("Guide/Advanced.md", "---\ntags: [frontmatteronly, Zeta]\n---\n# Advanced\n\ntext\n");
  await set("Guide/Extra.md", "# Extra page\n\n#unlisted\n");
  return app;
}

/** A tag change the way Obsidian reports it: the file is re-indexed, then `changed` fires. */
async function retag(app: FakeApp, path: string, text: string): Promise<void> {
  await app.vault.modify(file(app, path), text);
  app.metadataCache.trigger("changed", file(app, path));
  await settle(600);
}

describe("Tags row in the panel", () => {
  it("is one plain row directly below Glossary and above Unsorted", async () => {
    const app = await tagVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), INTRO + "A **bold** term.\n");
    const p = await mount(app, { root: "Guide" });
    const kids = [...bodyEl(p).children].map((c) => c.className);
    expect(kids.indexOf("bookspaces-tags")).toBe(kids.indexOf("bookspaces-glossary") + 1);
    expect(kids.indexOf("bookspaces-tags")).toBeLessThan(kids.indexOf("bookspaces-unsorted"));
    const r = row(p, "Tags");
    expect(r.textContent).toBe("Tags (4)");
    expect(r.classList.contains("is-glossary-row")).toBe(true);
    expect(r.querySelector("[data-icon]")).toBeNull();
    expect([...app.device.keys()].some((k) => k.includes("tags"))).toBe(false);
  });

  it("shares the Glossary's divider when both show, and draws its own when alone", async () => {
    const app = await tagVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), INTRO + "A **bold** term.\n");
    const both = await mount(app, { root: "Guide" });
    expect(q(both.el, ".bookspaces-glossary > .bookspaces-sep")).not.toBeNull();
    expect(q(both.el, ".bookspaces-tags > .bookspaces-sep")).toBeNull();
    resetWorld();
    const alone = await mount(await tagVault(), { root: "Guide" });
    expect(q(alone.el, ".bookspaces-glossary")).toBeNull();
    expect(q(alone.el, ".bookspaces-tags > .bookspaces-sep")).not.toBeNull();
  });

  it("adds no divider when the book already ends with ---, and writes nothing", async () => {
    const app = await tagVault();
    const man = file(app, "Guide/BOOKSPACE.md");
    await app.vault.process(man, (t) => t.trimEnd() + "\n\n---\n");
    const before = app.vault.content(man.path);
    const p = await mount(app, { root: "Guide" });
    expect(q(p.el, ".bookspaces-tags")).not.toBeNull();
    expect(q(p.el, ".bookspaces-tags > .bookspaces-sep")).toBeNull();
    expect(app.vault.content(man.path)).toBe(before);
  });

  it("is hidden when the option is off, and when no listed page has a tag", async () => {
    expect(q((await mount(await tagVault("bookspaceTags: false"), { root: "Guide" })).el, ".bookspaces-tags")).toBeNull();
    resetWorld();
    expect(q((await mount(makeVault(), { root: "Guide" })).el, ".bookspaces-tags")).toBeNull();
    resetWorld();
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Extra.md"), "#unlisted"); // Unsorted pages do not count
    expect(q((await mount(app, { root: "Guide" })).el, ".bookspaces-tags")).toBeNull();
  });

  it("click opens the Tags view for this book", async () => {
    const app = await tagVault();
    const p = await mount(app, { root: "Guide" });
    click(row(p, "Tags"));
    await settle();
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-tags", state: { root: "Guide" }, active: true }]);
    expect(app.workspace.leftSplit.collapsed).toBe(0);
  });

  it("on a phone the click also closes the drawer", async () => {
    setPlatform("phone");
    const app = await tagVault();
    const p = await mount(app, { root: "Guide" });
    click(row(p, "Tags"));
    await settle();
    expect(app.workspace.leftSplit.collapsed).toBe(1);
  });

  it("while filtering it shows only if the text matches 'tags'", async () => {
    const p = await mount(await tagVault(), { root: "Guide" });
    typeInto(filterInput(p), "tag");
    expect(q(p.el, ".bookspaces-tags")).not.toBeNull();
    typeInto(filterInput(p), "welcome");
    expect(q(p.el, ".bookspaces-tags")).toBeNull();
  });

  it("is highlighted while its page is the active view, for that book", async () => {
    const app = await tagVault();
    const p = await mount(app, { root: "Guide" });
    expect(row(p, "Tags").classList.contains("is-active")).toBe(false);
    const v = new TagsView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    v.root = "Guide";
    app.workspace.activeView = v;
    app.workspace.trigger("active-leaf-change");
    await settle();
    expect(row(p, "Tags").classList.contains("is-active")).toBe(true);
  });

  it("appears and disappears live as a page gains and loses its only tag", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    expect(q(p.el, ".bookspaces-tags")).toBeNull();
    await retag(app, "Guide/Intro.md", "# Welcome\n\n#first\n");
    expect(q(p.el, ".bookspaces-tags")).not.toBeNull();
    await retag(app, "Guide/Intro.md", "# Welcome\n\nnone\n");
    expect(q(p.el, ".bookspaces-tags")).toBeNull();
  });

  it("does not redraw the panel when an edit leaves the row as it is", async () => {
    const app = await tagVault();
    const p = await mount(app, { root: "Guide" });
    await retag(app, "Guide/Intro.md", INTRO + "more\n"); // the first sighting of a page redraws its title
    const list = q(p.el, ".bookspaces-list");
    await retag(app, "Guide/Intro.md", INTRO + "even more\n");
    expect(q(p.el, ".bookspaces-list")).toBe(list);
  });
});

// ------------------------------------------------------------------ the Tags page
async function openView(app: FakeApp, root: string | null) {
  const v = new TagsView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root }, {} as never);
  await settle(600);
  const el = v.contentEl;
  const text = (e: Element | null | undefined) => e?.textContent ?? "";
  return {
    v, el, text: () => el.textContent ?? "",
    tags: () => [...el.querySelectorAll(".bookspaces-tags-tag")].map(text),
    entries: (tag: string) => {
      const h = [...el.querySelectorAll(".bookspaces-tags-tag")].find((x) => text(x) === tag)!;
      return [...h.parentElement!.querySelectorAll<HTMLElement>(".bookspaces-tags-entry")];
    },
    shape: (tag: string) =>
      [...(el.querySelectorAll(".bookspaces-tags-tag") as NodeListOf<Element>)].find((x) => text(x) === tag)
        ? [...[...el.querySelectorAll(".bookspaces-tags-tag")].find((x) => text(x) === tag)!.parentElement!.querySelectorAll(".bookspaces-tags-entry")].map(
            (e) => [text(e.querySelector(".bookspaces-tags-entry-title")), text(e.querySelector(".bookspaces-tags-crumb"))],
          )
        : [],
  };
}

describe("Tags page", () => {
  it("renders rules, no repeated title, and groups sorted alphabetically with flat nesting", async () => {
    const g = await openView(await tagVault(), "Guide");
    expect(g.el.querySelectorAll("hr")).toHaveLength(2);
    expect(g.el.querySelector("h1")).toBeNull();
    expect(g.tags()).toEqual(["#frontmatteronly", "#Interview", "#interview/google", "#Zeta"]);
  });

  it("lists the page title and its breadcrumb under each tag, in book order, once per page", async () => {
    const g = await openView(await tagVault(), "Guide");
    expect(g.shape("#Interview")).toEqual([["Welcome", ""]]); // top-level, no part: no crumb; tagged twice, listed once
    expect(g.shape("#interview/google")).toEqual([["Basics Live", "Part One"]]);
    expect(g.shape("#Zeta")).toEqual([["Basics Live", "Part One"], ["Advanced", "Part One › Basics Live"]]);
    expect(g.el.querySelectorAll(".bookspaces-tags-crumb")).toHaveLength(4); // none for the empty crumb
  });

  it("includes frontmatter tags, excludes code blocks, unlisted pages and stubs", async () => {
    const g = await openView(await tagVault(), "Guide");
    expect(g.shape("#frontmatteronly")).toEqual([["Advanced", "Part One › Basics Live"]]);
    expect(g.text()).not.toContain("fenced");
    expect(g.text()).not.toContain("unlisted");
  });

  it("merges tags case-insensitively under the first-seen casing", async () => {
    const app = await tagVault();
    await app.vault.modify(file(app, "Guide/After.md"), "#interview and #INTERVIEW\n");
    const g = await openView(app, "Guide");
    expect(g.tags().filter((t) => t.toLowerCase() === "#interview")).toEqual(["#Interview"]);
    expect(g.shape("#Interview").map((r) => r[0])).toEqual(["Welcome", "After"]);
  });

  it("says when the option is off, there are no tags, or the book is gone", async () => {
    expect((await openView(await tagVault("bookspaceTags: false"), "Guide")).text()).toContain("turned off");
    resetWorld();
    expect((await openView(makeVault(), "Guide")).text()).toContain("No tags found");
    resetWorld();
    expect((await openView(await tagVault(), "Nowhere")).text()).toContain("no longer available");
    expect((await openView(await tagVault(), null)).text()).toContain("no longer available");
  });

  it("keeps its book in the view state", async () => {
    expect((await openView(await tagVault(), "Guide")).v.getState()).toEqual({ root: "Guide" });
  });

  it("updates live on a metadata change, a rename, a delete and a manifest change", async () => {
    const app = await tagVault();
    const g = await openView(app, "Guide");
    await retag(app, "Guide/Intro.md", "# Welcome\n\n#newtag\n");
    expect(g.tags()).toEqual(["#frontmatteronly", "#interview/google", "#newtag", "#Zeta"]);
    await app.vault.rename(file(app, "Guide/Intro.md"), "Guide/Moved.md");
    await settle(600);
    expect(g.tags()).not.toContain("#newtag"); // the book's link no longer resolves, so the page leaves the list
    await app.vault.delete(file(app, "Guide/Basics.md"));
    await settle(600);
    expect(g.tags()).not.toContain("#interview/google");
    await app.vault.process(file(app, "Guide/BOOKSPACE.md"), (t) => t.replace("bookspaceCollapsible: true", "bookspaceTags: false"));
    await settle(600);
    expect(g.text()).toContain("turned off");
  });

  it("a page edit reads only that page again", async () => {
    const app = await tagVault();
    await openView(app, "Guide");
    const reads = tagsIndexFor(app as never).reads;
    await retag(app, "Guide/Intro.md", "# Welcome\n\n#other\n");
    expect(tagsIndexFor(app as never).reads).toBe(reads + 1);
  });

  it("leaves the DOM alone when a refresh changes nothing", async () => {
    const app = await tagVault();
    const g = await openView(app, "Guide");
    const first = g.el.querySelector(".bookspaces-tags-group");
    await retag(app, "Guide/Intro.md", INTRO + "plain\n");
    expect(g.el.querySelector(".bookspaces-tags-group")).toBe(first);
  });
});

describe("clicking a page under a tag", () => {
  it("opens it in a tab and selects the first #tag in the editor", async () => {
    const app = await tagVault();
    const g = await openView(app, "Guide");
    const intro = file(app, "Guide/Intro.md");
    const mv = new MarkdownView(intro, "source", INTRO);
    app.workspace.activeView = mv;
    click(g.entries("#Interview")[0]);
    await settle();
    expect(app.workspace.opened).toEqual([intro]);
    const from = INTRO.indexOf("#Interview");
    expect(app.workspace.openOpts[0].eState.match.matches).toEqual([[from, from + "#Interview".length]]);
    expect(app.workspace.openOpts[0].eState.line).toBe(2);
    expect(mv.editor.selection).toEqual({ from: { line: 2, ch: 10 }, to: { line: 2, ch: 20 } });
    expect(mv.editor.scrolled!.center).toBe(true);
    expect(app.workspace.activated).toHaveLength(1);
  });

  it("selects the first occurrence of the exact tag, not a longer nested one", async () => {
    const app = await tagVault();
    const text = "# Basics Live\n\n#interview/google first, then #interview.\n";
    await app.vault.modify(file(app, "Guide/Basics.md"), text);
    const g = await openView(app, "Guide");
    click(g.entries("#Interview").find((e) => e.textContent!.startsWith("Basics"))!);
    await settle();
    const from = text.indexOf("#interview.");
    expect(app.workspace.openOpts[0].eState.match.matches).toEqual([[from, from + 10]]);
  });

  it("in reading mode it sets the ephemeral match state instead", async () => {
    const app = await tagVault();
    const g = await openView(app, "Guide");
    const mv = new MarkdownView(file(app, "Guide/Intro.md"), "preview");
    app.workspace.activeView = mv;
    click(g.entries("#Interview")[0]);
    await settle();
    const from = INTRO.indexOf("#Interview");
    expect(mv.ephemeral[0].match.matches).toEqual([[from, from + 10]]);
    expect(mv.editor.selection).toBeNull();
  });

  it("a frontmatter-only tag just opens the page", async () => {
    const app = await tagVault();
    const g = await openView(app, "Guide");
    click(g.entries("#frontmatteronly")[0]);
    await settle();
    expect(app.workspace.opened).toEqual([file(app, "Guide/Advanced.md")]);
    expect(app.workspace.openOpts[0]).toBeUndefined();
  });

  it("a failing highlight never breaks opening, and a phone does not focus the editor", async () => {
    const app = await tagVault();
    const g = await openView(app, "Guide");
    const mv = new MarkdownView(file(app, "Guide/Intro.md"), "source", INTRO);
    mv.editor.setSelection = () => { throw new Error("boom"); };
    app.workspace.activeView = mv;
    click(g.entries("#Interview")[0]);
    await settle();
    expect(app.workspace.opened).toHaveLength(1);
    setPlatform("phone");
    const ok = new MarkdownView(file(app, "Guide/Intro.md"), "source", INTRO);
    app.workspace.activeView = ok;
    click(g.entries("#Interview")[0]);
    await settle();
    expect(ok.editor.selection).not.toBeNull();
    expect(ok.editor.focused).toBe(false);
  });
});
