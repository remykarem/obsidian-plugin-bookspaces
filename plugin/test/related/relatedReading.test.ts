// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { MarkdownView } from "../helpers/obsidian";
import { ReadingMounts, placeAtEnd } from "../../src/related/relatedReading";
import { RelatedUi } from "../../src/related/relatedUi";
import { resetWorld, settle } from "../helpers/panel";
import { file, rig, type Rig } from "./world";

beforeEach(() => resetWorld());

/** A reading view as Obsidian lays it out: a sizer holding sections (and a footer). */
function readingView(r: Rig, path: string, mode: "preview" | "source" = "preview", footer = false) {
  const view = new MarkdownView(file(r.app, path), mode) as unknown as MarkdownView & { containerEl: HTMLElement; previewMode: { containerEl: HTMLElement } };
  const container = document.createElement("div");
  const sizer = document.createElement("div");
  sizer.className = "markdown-preview-sizer markdown-preview-section";
  for (const t of ["one", "two"]) sizer.appendChild(Object.assign(document.createElement("div"), { textContent: t }));
  if (footer) sizer.appendChild(Object.assign(document.createElement("div"), { className: "mod-footer" }));
  container.appendChild(sizer);
  (view as unknown as { containerEl: HTMLElement }).containerEl = container;
  r.app.workspace.addLeaf("markdown", { view });
  return { view, sizer };
}

async function setup(path = "B/Cache.md", mode: "preview" | "source" = "preview", footer = false) {
  const r = await rig();
  const v = readingView(r, path, mode, footer);
  const ui = new RelatedUi(r.app as never, r.model);
  const mounts = new ReadingMounts(r.app as never, ui, r.sch.schedule);
  r.model.subscribe(() => mounts.sync());
  mounts.sync();
  return { r, v, ui, mounts, hosts: () => v.sizer.querySelectorAll(".bookspaces-related-host") };
}

describe("reading view mount", () => {
  it("attaches one block as the last child of the sizer, idempotently", async () => {
    const t = await setup();
    expect(t.hosts()).toHaveLength(1);
    expect(t.v.sizer.lastElementChild).toBe(t.hosts()[0]);
    t.mounts.sync();
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(1);
    expect(t.hosts()[0].querySelector(".bookspaces-related-title")!.textContent).toBe("Related pages");
    expect(t.mounts.count).toBe(1);
  });
  it("goes before the footer Obsidian keeps in the sizer", async () => {
    const t = await setup("B/Cache.md", "preview", true);
    const kids = [...t.v.sizer.children];
    expect(kids[kids.length - 1].classList.contains("mod-footer")).toBe(true);
    expect(kids[kids.length - 2]).toBe(t.hosts()[0]);
  });
  it("moves back to the end when sections are added after it", async () => {
    const t = await setup();
    t.v.sizer.appendChild(Object.assign(document.createElement("div"), { textContent: "late section" }));
    await settle(0);
    expect(t.v.sizer.lastElementChild).toBe(t.hosts()[0]);
    expect(t.hosts()).toHaveLength(1);
  });
  it("shows the counter and then the results as the model changes, in the same block", async () => {
    const t = await setup();
    expect(t.hosts()[0].querySelector(".bookspaces-related-note")!.textContent).toBe("Indexing glossary…");
    await t.r.finish();
    expect(t.hosts()).toHaveLength(1);
    expect(t.hosts()[0].querySelectorAll(".bookspaces-related-row").length).toBeGreaterThan(0);
  });
  it("no block in the editing mode, for pages outside a book, for the manifest, or without a sizer", async () => {
    expect((await setup("B/Cache.md", "source")).hosts()).toHaveLength(0);
    expect((await setup("Loose.md")).hosts()).toHaveLength(0);
    expect((await setup("B/BOOKSPACE.md")).hosts()).toHaveLength(0);
    const r = await rig();
    const v = readingView(r, "B/Cache.md");
    v.sizer.className = "something-else";
    const m = new ReadingMounts(r.app as never, new RelatedUi(r.app as never, r.model), r.sch.schedule);
    m.sync();
    expect(m.count).toBe(0);
  });
  it("drops the block when the view switches to editing, and again when it is closed; dispose removes all", async () => {
    const t = await setup();
    (t.v.view as unknown as { mode: string }).mode = "source";
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(0);
    (t.v.view as unknown as { mode: string }).mode = "preview";
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(1);
    t.r.app.workspace.leaves.set("markdown", []);
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(0);
    expect(t.mounts.count).toBe(0);
    t.r.app.workspace.addLeaf("markdown", { view: t.v.view });
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(1);
    t.mounts.dispose();
    expect(t.hosts()).toHaveLength(0);
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(0);
  });
  it("follows the view to another page", async () => {
    const t = await setup();
    await t.r.finish();
    (t.v.view as unknown as { file: unknown }).file = file(t.r.app, "B/Net.md");
    t.mounts.sync();
    expect(t.hosts()).toHaveLength(1);
  });
  it("syncSoon looks now and once more after the delay (a view still drawing)", async () => {
    const t = await setup();
    t.mounts.syncSoon();
    t.mounts.syncSoon();
    expect(t.r.sch.queue.filter((q) => q.delay === 300)).toHaveLength(2);
    await t.r.sch.drain();
    expect(t.hosts()).toHaveLength(1);
  });
  it("placeAtEnd leaves a block that is already last alone", () => {
    const sizer = document.createElement("div");
    const host = document.createElement("div");
    sizer.appendChild(document.createElement("p"));
    placeAtEnd(host, sizer);
    placeAtEnd(host, sizer);
    expect(sizer.children).toHaveLength(2);
    expect(sizer.lastElementChild).toBe(host);
  });
});
