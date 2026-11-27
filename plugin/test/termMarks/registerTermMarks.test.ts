// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile } from "obsidian";
import { refreshAllPages, registerTermMarks, REFRESH_DELAY_MS } from "../../src/termMarks/registerTermMarks";
import { termMarksFor } from "../../src/termMarks/termMarksSettings";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { MarkdownView, Plugin } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

beforeEach(resetWorld);

const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

function leaf(app: FakeApp, mode: "source" | "preview", withCm: boolean) {
  const view = new MarkdownView(file(app, "Guide/Intro.md"), mode);
  const rerender = vi.fn();
  const dispatch = vi.fn();
  (view as any).previewMode = { rerender };
  if (withCm) (view.editor as any).cm = { dispatch };
  return { leaf: { view }, rerender, dispatch };
}

describe("refreshAllPages", () => {
  it("re-renders reading views and sends the refresh effect to editors", () => {
    const app = makeVault();
    const r = leaf(app, "preview", false);
    const e = leaf(app, "source", true);
    app.workspace.leaves.set("markdown", [r.leaf, e.leaf, { view: {} }]);
    refreshAllPages(app as never);
    expect(r.rerender).toHaveBeenCalledWith(true);
    expect(r.dispatch).not.toHaveBeenCalled();
    expect(e.dispatch).toHaveBeenCalledTimes(1);
    expect(e.rerender).not.toHaveBeenCalled();
  });

  it("falls back to updateOptions when an editor has no CodeMirror handle", () => {
    const app = makeVault();
    const updateOptions = vi.fn();
    (app.workspace as any).updateOptions = updateOptions;
    app.workspace.leaves.set("markdown", [leaf(app, "source", false).leaf]);
    refreshAllPages(app as never);
    expect(updateOptions).toHaveBeenCalled();
  });
});

describe("registerTermMarks", () => {
  function plugin(app: FakeApp) {
    const p = new Plugin(app) as any;
    p.extensions = [];
    p.processors = [];
    p.unloads = [];
    p.registerEditorExtension = (x: unknown) => p.extensions.push(x);
    p.registerMarkdownPostProcessor = (x: unknown) => p.processors.push(x);
    p.register = (x: () => void) => p.unloads.push(x);
    p.registerEvent = () => {};
    (app.workspace as any).onLayoutReady = () => {};
    return p;
  }

  it("registers an editor extension and a post-processor, which marks a page of a book only", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **cache** is fast.");
    const p = plugin(app);
    const { loadBooks } = await import("../../src/vault/books");
    await loadBooks(app as never);
    registerTermMarks(p);
    expect(p.extensions).toHaveLength(1);
    expect(p.processors).toHaveLength(1);
    const run = (path: string) => {
      const el = document.createElement("div");
      el.innerHTML = "<p>the cache</p>";
      p.processors[0](el, { sourcePath: path });
      return el.querySelectorAll(".bookspaces-term").length;
    };
    run("Guide/Intro.md");
    await settle(300);
    expect(run("Guide/Intro.md")).toBe(1);
    expect(run("Loose.md")).toBe(0);
    termMarksFor(app).set({ enabled: false });
    expect(run("Guide/Intro.md")).toBe(0);
  });

  it("refreshes open pages, debounced, when the setting changes", async () => {
    const app = makeVault();
    const r = leaf(app, "preview", false);
    app.workspace.leaves.set("markdown", [r.leaf]);
    registerTermMarks(plugin(app));
    termMarksFor(app).set({ enabled: false });
    termMarksFor(app).set({ enabled: true });
    expect(r.rerender).not.toHaveBeenCalled();
    await settle(REFRESH_DELAY_MS + 50);
    expect(r.rerender).toHaveBeenCalledTimes(1);
  });
});
