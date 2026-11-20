// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { TagsView } from "../../src/tags/tagsView";
import { tagsIndexFor } from "../../src/tags/tagsIndex";
import { click } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { MarkdownView, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

beforeEach(resetWorld);
const file = (app: FakeApp, path: string) => app.vault.getAbstractFileByPath(path) as TFile;

const INTRO = [
  "#top before any heading", "", "# Welcome", "", "text #idea here", "", "## Deeper", "", "again #idea and #idea",
  "", "> [!note] Callout **title**", "> inside #idea", "", "> [!tip]", "> untitled #idea", "", "### Third", "", "#other",
].join("\n") + "\n";

async function deepVault(display = "deep"): Promise<FakeApp> {
  const app = makeVault({ guideFm: `bookspaceTagsDisplay: ${display}` });
  const set = (p: string, t: string) => app.vault.modify(file(app, p), t);
  await set("Guide/Intro.md", INTRO);
  await set("Guide/Basics.md", "---\ntags: [fmonly]\n---\n# Basics Live\n\n#idea\n");
  return app;
}

async function openView(app: FakeApp) {
  const v = new TagsView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root: "Guide" }, {} as never);
  await settle(600);
  const rows = (tag: string) => {
    const h = [...v.contentEl.querySelectorAll(".bookspaces-tags-tag")].find((x) => x.textContent === tag)!;
    return [...h.parentElement!.querySelectorAll<HTMLElement>(".bookspaces-tags-entry")];
  };
  const shape = (tag: string) =>
    rows(tag).map((e) => [e.querySelector(".bookspaces-tags-entry-title")!.textContent, e.querySelector(".bookspaces-tags-crumb")?.textContent ?? ""]);
  return { v, rows, shape };
}

describe("Tags page, deep display", () => {
  it("one row per place, titled by heading or callout, grey line led by the page title when it differs", async () => {
    const g = await openView(await deepVault());
    expect(g.shape("#idea")).toEqual([
      ["Welcome", ""], ["Deeper", "Welcome"], ["Callout title", "Welcome"], // the untitled callout joins "Deeper"
      ["Basics Live", "Part One"],
    ]);
  });
  it("a tag before any heading takes the page title, with only the crumbs below it", async () => {
    const g = await openView(await deepVault());
    expect(g.shape("#top")).toEqual([["Welcome", ""]]);
  });
  it("a frontmatter-only tag is one page-titled row", async () => {
    const g = await openView(await deepVault());
    expect(g.shape("#fmonly")).toEqual([["Basics Live", "Part One"]]);
  });
  it("page display is unchanged: one row per page, titled by the page", async () => {
    const g = await openView(await deepVault("page"));
    expect(g.shape("#idea")).toEqual([["Welcome", ""], ["Basics Live", "Part One"]]);
  });
  it("an unknown value falls back to the default, deep display", async () => {
    const g = await openView(await deepVault("both"));
    expect(g.shape("#idea")).toHaveLength(4);
  });
  it("click selects that occurrence, not the first", async () => {
    const app = await deepVault();
    const g = await openView(app);
    const mv = new MarkdownView(file(app, "Guide/Intro.md"), "source", INTRO);
    app.workspace.activeView = mv;
    click(g.rows("#idea")[1]);
    await settle();
    const from = INTRO.indexOf("#idea", INTRO.indexOf("again"));
    expect(app.workspace.openOpts[0].eState.match.matches).toEqual([[from, from + 5]]);
    click(g.rows("#idea")[2]);
    await settle();
    const inCallout = INTRO.indexOf("#idea", INTRO.indexOf("inside"));
    expect(app.workspace.openOpts[1].eState.match.matches).toEqual([[inCallout, inCallout + 5]]);
  });
  it("a frontmatter-only row just opens the page", async () => {
    const app = await deepVault();
    const g = await openView(app);
    click(g.rows("#fmonly")[0]);
    await settle();
    expect(app.workspace.opened).toEqual([file(app, "Guide/Basics.md")]);
    expect(app.workspace.openOpts[0]).toBeUndefined();
  });
  it("switching the option re-renders the page", async () => {
    const app = await deepVault("page");
    const g = await openView(app);
    expect(g.rows("#idea")).toHaveLength(2);
    await app.vault.process(file(app, "Guide/BOOKSPACE.md"), (t) => t.replace("bookspaceTagsDisplay: page", "bookspaceTagsDisplay: deep"));
    await settle(600);
    expect(g.rows("#idea")).toHaveLength(4);
  });
  it("reads a page's places once, and again only after that page changes", async () => {
    const app = await deepVault();
    await openView(app);
    const index = tagsIndexFor(app as never);
    const f = file(app, "Guide/Intro.md");
    const first = await index.placesOf(f);
    expect(await index.placesOf(f)).toBe(first);
    index.invalidate(f.path);
    expect(await index.placesOf(f)).not.toBe(first);
  });
});
