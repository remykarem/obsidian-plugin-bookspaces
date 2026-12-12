// @vitest-environment happy-dom
import { MarkdownView, type Plugin } from "obsidian";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceLeaf as FakeLeaf, MarkdownView as FakeMarkdownView, Notice } from "../helpers/obsidian";
import { registerRelations } from "../../src/relations/registerRelations";
import { RelationsView, VIEW_TYPE_RELATIONS } from "../../src/relations/relationsView";
import { loadedBooksNow } from "../../src/vault/books";
import { resetWorld, settle } from "../helpers/panel";
import { fakeScheduler } from "../related/fakeScheduler";
import { file, makeWorld, man } from "./world";
import type { FakeApp } from "../helpers/fakeApp";

beforeEach(() => resetWorld());

function plugin(app: FakeApp) {
  const cleanups: (() => void)[] = [];
  const commands: { id: string; name: string; callback: () => void }[] = [];
  const views: Record<string, (leaf: unknown) => unknown> = {};
  const dom: { type: string; cb: (e: unknown) => void }[] = [];
  const reads: string[] = [];
  const inner = app.vault.cachedRead.bind(app.vault);
  app.vault.cachedRead = (f) => (reads.push(f.path), inner(f));
  return {
    app, cleanups, commands, views, dom, reads,
    registerEditorExtension: vi.fn(),
    registerEvent: vi.fn(),
    registerDomEvent: (_el: unknown, type: string, cb: (e: unknown) => void) => void dom.push({ type, cb }),
    registerView: (t: string, f: (leaf: unknown) => unknown) => void (views[t] = f),
    addCommand: (c: { id: string; name: string; callback: () => void }) => void commands.push(c),
    register: (cb: () => void) => void cleanups.push(cb),
  };
}

describe("registerRelations", () => {
  it("registers the view type and both commands, and scans nothing at plugin start", async () => {
    const app = makeWorld();
    const p = plugin(app);
    const sch = fakeScheduler();
    registerRelations(p as unknown as Plugin, sch.schedule);
    await settle(500);
    await sch.drain();
    expect(Object.keys(p.views)).toEqual([VIEW_TYPE_RELATIONS]);
    expect(p.commands.map((c) => [c.id, c.name])).toEqual([
      ["show-relations", "Show Relations"],
      ["show-relations-at-cursor", "Show relations of the term at the cursor"],
    ]);
    expect(loadedBooksNow(app as never).map((b) => b.root).sort()).toEqual(["B", "C"]);
    expect(p.reads.filter((r) => !r.endsWith("BOOKSPACE.md"))).toEqual([]);
    expect(p.registerEditorExtension).toHaveBeenCalledTimes(1);
    expect(p.dom.map((d) => d.type)).toEqual(["click"]);
  });

  it("the view factory makes a RelationsView on the model", () => {
    const p = plugin(makeWorld());
    registerRelations(p as unknown as Plugin, fakeScheduler().schedule);
    expect(p.views[VIEW_TYPE_RELATIONS](new FakeLeaf(p.app))).toBeInstanceOf(RelationsView);
  });

  it("puts the tab in the right sidebar at layout ready, without revealing it", async () => {
    const p = plugin(makeWorld());
    registerRelations(p as unknown as Plugin, fakeScheduler().schedule);
    await settle(50);
    expect(p.app.workspace.rightLeaves).toHaveLength(1);
    expect(p.app.workspace.viewStates).toEqual([{ type: VIEW_TYPE_RELATIONS }]);
    expect(p.app.workspace.revealed).toHaveLength(0);
  });

  it("Show Relations opens the view in the right sidebar leaf (without splitting) and reveals it", async () => {
    const p = plugin(makeWorld());
    registerRelations(p as unknown as Plugin, fakeScheduler().schedule);
    await settle(50);
    p.commands[0].callback();
    await settle(50);
    expect(p.app.workspace.rightLeaves).toHaveLength(2); // the fake does not register the placed tab as an open leaf
    expect(p.app.workspace.viewStates[p.app.workspace.viewStates.length - 1]).toEqual({ type: VIEW_TYPE_RELATIONS, active: true });
    expect(p.app.workspace.revealed).toHaveLength(1);
  });

  it("with the view already open it reveals that leaf and gives it the book of the active page", async () => {
    const app = makeWorld();
    const p = plugin(app);
    const sch = fakeScheduler();
    const model = registerRelations(p as unknown as Plugin, sch.schedule);
    await settle(100);
    const view = p.views[VIEW_TYPE_RELATIONS](new FakeLeaf(app)) as RelationsView;
    document.body.appendChild(view.contentEl);
    await view.onOpen();
    const leaf = { view };
    app.workspace.addLeaf(VIEW_TYPE_RELATIONS, leaf);
    app.workspace.open(file(app, "B/Terms.md"));
    view.rlRoot = null;
    p.commands[0].callback();
    await settle(50);
    expect(app.workspace.rightLeaves).toHaveLength(1); // only the tab placed at layout ready; no new one for the command
    expect(app.workspace.revealed).toEqual([leaf]);
    expect(view.rlRoot).toBe("B");
    void model;
  });

  describe("the command at the cursor", () => {
    async function setup(text: string, line: number, ch: number, active = "B/Queue.md") {
      const app = makeWorld();
      const p = plugin(app);
      const sch = fakeScheduler();
      registerRelations(p as unknown as Plugin, sch.schedule);
      await settle(100);
      const view = p.views[VIEW_TYPE_RELATIONS](new FakeLeaf(app)) as RelationsView;
      document.body.appendChild(view.contentEl);
      await view.setState({ root: "B", term: null });
      await view.onOpen();
      app.workspace.addLeaf(VIEW_TYPE_RELATIONS, { view });
      for (let i = 0; i < 6; i++) (await settle(150), await sch.drain());
      const md = new FakeMarkdownView(file(app, active), "source", text) as unknown as { editor: Record<string, unknown> };
      md.editor.getCursor = () => ({ line, ch });
      md.editor.getLine = (n: number) => text.split("\n")[n];
      app.workspace.activeView = md;
      // the fake workspace tests `instanceof` against the class the command passes: the fake MarkdownView is that class
      return { app, p, view, md, MarkdownView };
    }

    it("shows the term under the cursor (an alias gives its main term)", async () => {
      const s = await setup("a **queue** here\nstand in a line", 0, 6);
      s.p.commands[1].callback();
      await settle(50);
      expect(s.view.rlTerm).toBe("queue");
      expect(s.view.rlRoot).toBe("B");
      const t2 = await setup("a **queue** here\nstand in a line", 1, 13);
      t2.p.commands[1].callback();
      await settle(50);
      expect(t2.view.rlTerm).toBe("queue");
    });
    it("tells you when the cursor is on no term, and keeps the last term", async () => {
      const s = await setup("nothing here", 0, 3);
      s.view.rlShow("B", "deque");
      s.p.commands[1].callback();
      await settle(50);
      expect(Notice.messages).toEqual(["The cursor is not on a term of this Bookspace."]);
      expect(s.view.rlTerm).toBe("deque");
    });
    it("tells you when the page is in no Bookspace", async () => {
      const s = await setup("a queue", 0, 3, "Loose.md");
      s.p.commands[1].callback();
      expect(Notice.messages).toEqual(["Open a page of a Bookspace first."]);
    });
  });

  describe("following a click on a term mark", () => {
    it("points the open view at the clicked term, and does nothing with no view open", async () => {
      const app = makeWorld();
      const p = plugin(app);
      const sch = fakeScheduler();
      registerRelations(p as unknown as Plugin, sch.schedule);
      await settle(100);
      document.body.innerHTML = `<span class="bookspaces-term">deque</span><span class="other">deque</span>`;
      const [mark, other] = Array.from(document.querySelectorAll("span"));
      app.workspace.open(file(app, "B/Queue.md"));
      p.dom[0].cb({ target: mark });
      expect(p.reads.filter((r) => !r.endsWith("BOOKSPACE.md"))).toEqual([]); // no view: nothing is scanned
      const view = p.views[VIEW_TYPE_RELATIONS](new FakeLeaf(app)) as RelationsView;
      document.body.appendChild(view.contentEl);
      await view.setState({ root: "B", term: null });
      await view.onOpen();
      app.workspace.addLeaf(VIEW_TYPE_RELATIONS, { view });
      for (let i = 0; i < 6; i++) (await settle(150), await sch.drain());
      p.dom[0].cb({ target: other });
      expect(view.rlTerm).toBeNull();
      p.dom[0].cb({ target: mark });
      expect(view.rlTerm).toBe("deque");
      p.dom[0].cb({ target: document.body }); // a click on no term keeps the last one
      expect(view.rlTerm).toBe("deque");
    });
  });

  it("follows the manifest option and cleans up on unload", async () => {
    const app = makeWorld();
    const p = plugin(app);
    const sch = fakeScheduler();
    const model = registerRelations(p as unknown as Plugin, sch.schedule);
    await settle(100);
    model.subscribe(() => model.status("B"));
    model.status("B");
    for (let i = 0; i < 6; i++) (await settle(150), await sch.drain());
    expect(model.status("B")).toEqual({ kind: "ready" });
    expect(model.indexedRoots).toEqual(["B"]);
    await app.vault.modify(file(app, "B/BOOKSPACE.md"), man("Beta", "bookspaceRelations: false", ["Queue"]));
    await settle(200);
    expect(model.indexedRoots).toEqual([]);
    expect(model.status("B")).toEqual({ kind: "off" });
    p.cleanups.forEach((c) => c());
    expect(model.status("B")).toEqual({ kind: "unknown" });
  });
});

describe("shape guard", () => {
  it("only the view extends an Obsidian class in relations/", () => {
    const dir = resolve(__dirname, "../../src/relations");
    const hits = ["relationsModel.ts", "relationsIndex.ts", "registerRelations.ts", "relationsFollow.ts", "relationsCursor.ts", "relationsState.ts"].filter((f) =>
      /\bextends\s+(\w*View|Modal|Component|MarkdownRenderChild|Plugin|PluginSettingTab)\b/.test(readFileSync(resolve(dir, f), "utf8")),
    );
    expect(hits).toEqual([]);
  });
});
