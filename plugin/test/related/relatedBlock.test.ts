// @vitest-environment happy-dom
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NONE_TEXT, WAITING_TEXT, indexingText, renderRelatedBlock, type BlockDeps } from "../../src/related/relatedBlock";
import { loadCollapsed, saveCollapsed } from "../../src/related/relatedCollapse";
import { RelatedUi } from "../../src/related/relatedUi";
import type { RelatedSnapshot } from "../../src/related/relatedTypes";
import { FakeApp } from "../helpers/fakeApp";
import { click, key } from "../helpers/events";
import { file, rig } from "./world";
import { resetWorld } from "../helpers/panel";

const rows = [
  { path: "B/A.md", title: "Alpha", shared: ["cache", "router"], linked: true, score: 0.874 },
  { path: "B/B.md", title: "Beta", shared: [], linked: false, score: 0.2 },
];
const draw = (snap: RelatedSnapshot, over: Partial<BlockDeps> = {}) => {
  const host = document.createElement("div");
  const deps: BlockDeps = { collapsed: false, showScore: true, toggle: vi.fn(), open: vi.fn(), ...over };
  const shown = renderRelatedBlock(host, snap, deps);
  return { host, deps, shown, q: (s: string) => host.querySelector<HTMLElement>(s), all: (s: string) => [...host.querySelectorAll<HTMLElement>(s)] };
};

beforeEach(() => resetWorld());

describe("renderRelatedBlock", () => {
  it("draws nothing for a hidden snapshot", () => {
    const b = draw({ kind: "hidden" });
    expect(b.shown).toBe(false);
    expect(b.host.innerHTML).toBe("");
  });
  it("heading, then rows: title link, linked tag only when linked, a shares line only when there are shared terms", () => {
    const b = draw({ kind: "ready", rows });
    expect(b.q(".bookspaces-related-title")!.textContent).toBe("Related pages");
    expect(b.q(".bookspaces-related-chevron")!.getAttribute("data-icon")).toBe("chevron-down");
    const r = b.all(".bookspaces-related-row");
    expect(r.map((x) => x.querySelector(".bookspaces-related-link")!.textContent)).toEqual(["Alpha", "Beta"]);
    expect(r.map((x) => !!x.querySelector(".bookspaces-related-linked"))).toEqual([true, false]);
    expect(r[0].querySelector(".bookspaces-related-linked")!.textContent).toBe("linked");
    expect(r.map((x) => x.querySelector(".bookspaces-related-shares")?.textContent ?? null)).toEqual(["shares: cache, router", null]);
  });
  it("a row from an imported Bookspace carries a muted 'from <title>' tag; a row of the book itself does not; clicking opens the page", () => {
    const b = draw({ kind: "ready", rows: [{ ...rows[0], book: "Beta" }, rows[1]] });
    const r = b.all(".bookspaces-related-row");
    expect(r.map((x) => x.querySelector(".bookspaces-related-book")?.textContent ?? null)).toEqual(["from Beta", null]);
    click(r[0].querySelector(".bookspaces-related-link")!);
    expect(b.deps.open).toHaveBeenCalledWith("B/A.md", false);
  });
  it("says 'No related pages yet.' under the heading when nothing passed", () => {
    const b = draw({ kind: "ready", rows: [] });
    expect(b.q(".bookspaces-related-title")).not.toBeNull();
    expect(b.q(".bookspaces-related-note")!.textContent).toBe(NONE_TEXT);
    expect(NONE_TEXT).toBe("No related pages yet.");
  });
  it("shows the counter while indexing and the glossary phase before it, no rows", () => {
    const i = draw({ kind: "indexing", done: 34, total: 120 });
    expect(i.q(".bookspaces-related-note")!.textContent).toBe("Indexing 34 / 120 pages…");
    expect(indexingText(1, 2)).toBe("Indexing 1 / 2 pages…");
    expect(i.all(".bookspaces-related-row")).toHaveLength(0);
    expect(draw({ kind: "waiting" }).q(".bookspaces-related-note")!.textContent).toBe(WAITING_TEXT);
  });
  it("the heading toggles by click and by Enter or Space; collapsed hides the body and flips the chevron", () => {
    const b = draw({ kind: "ready", rows });
    click(b.q(".bookspaces-related-head")!);
    key(b.q(".bookspaces-related-head")!, "Enter");
    key(b.q(".bookspaces-related-head")!, " ");
    key(b.q(".bookspaces-related-head")!, "a");
    expect(b.deps.toggle).toHaveBeenCalledTimes(3);
    const c = draw({ kind: "ready", rows }, { collapsed: true });
    expect(c.q(".bookspaces-related-body")).toBeNull();
    expect(c.q(".bookspaces-related-chevron")!.getAttribute("data-icon")).toBe("chevron-right");
    expect(c.q(".bookspaces-related-head")!.getAttribute("aria-expanded")).toBe("false");
    expect(c.host.classList.contains("is-collapsed")).toBe(true);
  });
  it("a click opens the page in place; ctrl, cmd or a middle click opens a new tab", () => {
    const b = draw({ kind: "ready", rows });
    const link = b.q(".bookspaces-related-link")!;
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
    link.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    link.dispatchEvent(new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 2 }));
    expect((b.deps.open as ReturnType<typeof vi.fn>).mock.calls).toEqual([["B/A.md", false], ["B/A.md", true], ["B/A.md", true], ["B/A.md", true]]);
  });
  it("shows a muted percentage badge on the title line when on, with a fixed tooltip", () => {
    const b = draw({ kind: "ready", rows: [{ ...rows[0], score: 1.4 }, { ...rows[1], score: 0.004 }, rows[0]] });
    const badges = b.all(".bookspaces-related-score");
    expect(badges.map((x) => x.textContent)).toEqual(["100%", "1%", "87%"]);
    expect(badges[2].getAttribute("title")).toBe("Similarity 87%");
    expect(badges[2].getAttribute("aria-label")).toBe("Similarity 87%");
    expect(badges[2].parentElement!.classList.contains("bookspaces-related-main")).toBe(true);
    expect(b.all(".bookspaces-related-linked")).toHaveLength(2);
    expect(b.all(".bookspaces-related-shares")).toHaveLength(2);
  });
  it("draws no badge element when off", () => {
    const b = draw({ kind: "ready", rows }, { showScore: false });
    expect(b.all(".bookspaces-related-score")).toHaveLength(0);
    expect(b.host.innerHTML).not.toContain("Similarity");
    expect(b.all(".bookspaces-related-linked")).toHaveLength(1);
  });
  it("redrawing replaces the old block (idempotent)", () => {
    const host = document.createElement("div");
    const deps: BlockDeps = { collapsed: false, showScore: true, toggle() {}, open() {} };
    renderRelatedBlock(host, { kind: "ready", rows }, deps);
    renderRelatedBlock(host, { kind: "ready", rows }, deps);
    expect(host.querySelectorAll(".bookspaces-related-head")).toHaveLength(1);
    renderRelatedBlock(host, { kind: "hidden" }, deps);
    expect(host.innerHTML).toBe("");
    expect(host.classList.contains("bookspaces-related")).toBe(false);
  });
});

describe("collapsed state, per device", () => {
  it("is open by default, saved on this device, and survives unreadable storage", () => {
    const app = new FakeApp();
    expect(loadCollapsed(app)).toBe(false);
    saveCollapsed(app, true);
    expect(loadCollapsed(app)).toBe(true);
    saveCollapsed(app, false);
    expect(loadCollapsed(app)).toBe(false);
    const broken = { loadLocalStorage: () => { throw new Error("no"); }, saveLocalStorage: () => { throw new Error("no"); } };
    expect(loadCollapsed(broken)).toBe(false);
    expect(() => saveCollapsed(broken, true)).not.toThrow();
  });
  it("RelatedUi toggles, persists, and tells the model so every block redraws", async () => {
    const r = await rig();
    const ui = new RelatedUi(r.app as never, r.model);
    const poked = vi.fn();
    r.model.subscribe(poked);
    expect(ui.isCollapsed).toBe(false);
    ui.toggle();
    expect(ui.isCollapsed).toBe(true);
    expect(loadCollapsed(r.app)).toBe(true);
    expect(poked).toHaveBeenCalledTimes(1);
    expect(new RelatedUi(r.app as never, r.model).isCollapsed).toBe(true); // a fresh start on this device
  });
  it("RelatedUi opens a page in place or in a new tab", async () => {
    const r = await rig();
    const ui = new RelatedUi(r.app as never, r.model);
    ui.openPage("B/Cache.md", false);
    ui.openPage("B/Router.md", true);
    expect(r.app.workspace.opened.map((f) => f.path)).toEqual(["B/Cache.md", "B/Router.md"]);
    ui.openPage("B/ghost.md", false);
    expect(r.app.workspace.opened).toHaveLength(2);
  });
  it("RelatedUi draws a page's block, or nothing for a page outside a book", async () => {
    const r = await rig();
    const ui = new RelatedUi(r.app as never, r.model);
    const host = document.createElement("div");
    expect(ui.render(host, "Loose.md")).toBe(false);
    expect(ui.render(host, "B/Cache.md")).toBe(true);
    expect(host.querySelector(".bookspaces-related-note")!.textContent).toBe(WAITING_TEXT);
    expect(file(r.app, "B/Cache.md")).toBeTruthy();
    expect(ui.stamp("B/Cache.md")).toContain("waiting");
  });
});

describe("styles", () => {
  it("every bookspaces-related-* class the source uses has a rule in styles.css, mobile targets are 44px", () => {
    const root = resolve(__dirname, "../..");
    const src = readdirSync(join(root, "src", "related")).map((f) => readFileSync(join(root, "src", "related", f), "utf8")).join("\n");
    const css = readFileSync(join(root, "styles.css"), "utf8");
    const used = [...new Set(src.match(/bookspaces-related[a-z-]*/g) ?? [])];
    expect(used.length).toBeGreaterThanOrEqual(11);
    expect(used.filter((c) => !new RegExp(`\\.${c}(?![\\w-])`).test(css))).toEqual([]);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-related-head \{[^}]*min-height: 44px/);
    expect(css).toMatch(/body\.is-mobile \.bookspaces-related-row \{[^}]*min-height: 44px/);
  });
  it("only fixed lucide ids are used for icons", () => {
    const src = readFileSync(resolve(__dirname, "../../src/related/relatedBlock.ts"), "utf8");
    expect([...src.matchAll(/"(chevron-[a-z]+)"/g)].map((m) => m[1]).sort()).toEqual(["chevron-down", "chevron-right"]);
  });
});
