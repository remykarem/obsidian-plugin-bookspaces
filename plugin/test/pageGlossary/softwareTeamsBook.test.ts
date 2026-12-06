// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { FakeApp } from "../helpers/fakeApp";
import { WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";
import { placePageGlossary } from "../../src/pageGlossary/pageGlossaryPlace";
import { VIEW_TYPE_PAGE_GLOSSARY } from "../../src/pageGlossary/pageGlossaryOpen";
import { PageGlossaryView } from "../../src/pageGlossary/pageGlossaryView";

beforeEach(resetWorld);
const B = "Books/Software Engineering/0. Software teams";
const files = {
  [`${B}/BOOKSPACE.md`]: "---\nbookspaceVersion: 1\nbookspaceProgress: false\n---\n\n- [[Thing]]\n- [[Test]]\n- [[first heading]]\n- [[second heading]]\n\n---\n\n# Discovery (what to build)\n\n- User research\n\n# Planning (what to build first)\n\n- Requirements gathering\n- [[Prioritisation]]\n- Roadmap\n",
  [`${B}/Thing.md`]: "# Thing\n\n| a | b |\n|---|---|\n| the scope | x |\n\nThe scope is wide.\n",
  [`${B}/Test.md`]: "# Test\n\nplain\n",
  [`${B}/first heading.md`]: "# first heading\n\nplain\n",
  [`${B}/second heading.md`]: "# second heading\n\nScope scope",
  [`${B}/Planning (what to build first)/Prioritisation.md`]: "# Prioritisation\n\n* **Scope**\n\nScope scope\n",
};
const open = (app: FakeApp, p: string) => app.workspace.open(app.vault.getAbstractFileByPath(p) as TFile);

async function mount(app: FakeApp) {
  const view = new PageGlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(view.contentEl);
  await view.onOpen();
  return view;
}

describe("real book repro", () => {
  it("cold open lists Scope under Mentioned in this page", async () => {
    const app = new FakeApp(files, "V");
    open(app, `${B}/second heading.md`);
    const v = await mount(app);
    await settle(1500);
    expect(v.contentEl.textContent).toContain("Mentioned in this page");
    expect(v.contentEl.textContent).toContain("Scope");
    expect(v.contentEl.textContent).toContain("No definition yet");
  });
  it("never blank", async () => {
    const app = new FakeApp(files, "V");
    open(app, `${B}/second heading.md`);
    const v = await mount(app);
    expect(v.contentEl.textContent).not.toBe("");
  });

  it("shows a loading message at once, then the terms when the scan finishes (redraw)", async () => {
    const app = new FakeApp(files, "V");
    open(app, `${B}/second heading.md`);
    const view = new PageGlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(view.contentEl);
    const opening = view.onOpen();
    expect(view.contentEl.textContent).toContain("Loading");
    await opening;
    expect(view.contentEl.textContent).not.toContain("Scope"); // first draw: nothing scanned yet
    await settle(1500);
    expect(view.contentEl.textContent).toContain("Scope");
  });
  it("a failure draws a message and logs, instead of a blank panel", async () => {
    const app = new FakeApp(files, "V");
    open(app, `${B}/second heading.md`);
    app.vault.cachedRead = async () => { throw new Error("boom"); };
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await mount(app);
    expect(v.contentEl.textContent).toBe("Couldn't load the page glossary");
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("view built by Obsidian without onOpen", () => {
  function restored() {
    const app = new FakeApp(files, "V");
    open(app, `${B}/second heading.md`);
    const leaf = new FakeLeaf(app) as unknown as WorkspaceLeaf;
    const view = new PageGlossaryView(leaf);
    (leaf as unknown as { view: unknown }).view = view;
    document.body.appendChild(view.contentEl);
    app.workspace.addLeaf(VIEW_TYPE_PAGE_GLOSSARY, leaf);
    const plugin = { app, registerEvent: () => {}, register: () => {} } as never;
    return { app, view, plugin };
  }
  const count = (v: PageGlossaryView, sel: string) => v.contentEl.querySelectorAll(sel).length;

  it("layout-ready draws it", async () => {
    const { view, plugin } = restored();
    expect(view.contentEl.textContent).toBe("");
    placePageGlossary(plugin);
    await settle(1500);
    expect(view.contentEl.textContent).toContain("Mentioned in this page");
    expect(view.contentEl.textContent).toContain("No definition yet");
  });

  it("layout-change and active-leaf-change draw it", async () => {
    for (const ev of ["layout-change", "active-leaf-change"]) {
      const { app, view, plugin } = restored();
      app.workspace.layoutReady = false;
      app.saveLocalStorage("bookspaces-page-glossary-placed", true);
      placePageGlossary(plugin);
      app.workspace.trigger(ev);
      await settle(1500);
      expect(view.contentEl.textContent).toContain("Mentioned in this page");
    }
  });

  it("ensureOpen is idempotent: no duplicate groups or listeners", async () => {
    const { app, view } = restored();
    await Promise.all([view.ensureOpen(), view.ensureOpen()]);
    await view.ensureOpen();
    await settle(1500);
    expect(count(view, ".bookspaces-pg-list")).toBe(1);
    expect(count(view, ".bookspaces-pg-group")).toBe(1);
    const spy = vi.spyOn(app.workspace, "on");
    await view.ensureOpen();
    expect(spy).not.toHaveBeenCalled();
  });

  it("reopens after onClose and redraws an emptied contentEl", async () => {
    const { view } = restored();
    await view.onOpen();
    await settle(1500);
    await (view as unknown as { close(): Promise<void> }).close();
    await view.onOpen();
    await settle(1500);
    expect(count(view, ".bookspaces-pg-group")).toBe(1);
    view.contentEl.empty();
    await view.ensureOpen();
    await settle(1500);
    expect(view.contentEl.textContent).toContain("Mentioned in this page");
    expect(count(view, ".bookspaces-pg-list")).toBe(1);
  });
});
