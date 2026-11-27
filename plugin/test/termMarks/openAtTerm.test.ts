// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { openGlossary } from "../../src/glossary";
import { GlossaryView } from "../../src/glossary/glossaryView";
import { letterHeadingOf, revealTarget } from "../../src/glossary/glossaryReveal";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

beforeEach(resetWorld);
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

describe("opening the Glossary at a term", () => {
  it("passes the book and the term in the view state", async () => {
    const app = makeVault();
    await openGlossary(app as never, "Guide", "Load Balancer");
    expect(app.workspace.viewStates[0].state).toMatchObject({ root: "Guide", term: "Load Balancer" });
    await openGlossary(app as never, "Guide");
    expect(app.workspace.viewStates[1].state).toEqual({ root: "Guide" });
  });

  async function openView(app: FakeApp) {
    const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await v.setState({ root: "Guide" }, {} as never);
    await settle(600);
    return v;
  }
  const spyScroll = () => {
    const calls: { el: Element; arg: unknown }[] = [];
    Element.prototype.scrollIntoView = function (arg?: unknown) { calls.push({ el: this, arg }); };
    return calls;
  };
  const entryOf = (v: GlossaryView, term: string) => v.contentEl.querySelector<HTMLElement>(`.bookspaces-glossary-entry[data-term="${term}"]`)!;

  it("the view scrolls the letter heading to the top, flashes the entry, and clears the filter", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **zebra** runs. A **load balancer** spreads.\n");
    const v = await openView(app);
    const input = v.contentEl.querySelector<HTMLInputElement>(".bookspaces-glossary-filter")!;
    input.value = "zebra";
    input.dispatchEvent(new Event("input"));
    const calls = spyScroll();
    await v.setState({ root: "Guide", term: "Load Balancer", at: 1 }, {} as never);
    await settle(600);
    expect(input.value).toBe("");
    const entry = entryOf(v, "load balancer");
    const heading = entry.previousElementSibling!.classList.contains("bookspaces-glossary-letter") ? entry.previousElementSibling : null;
    expect(heading).not.toBeNull();
    expect(calls[calls.length - 1]!.el).toBe(heading);
    expect(calls[calls.length - 1]!.arg).toEqual({ block: "start" });
    expect(entry.classList.contains("is-flashed")).toBe(true);
    await settle(3000);
    expect(entry.classList.contains("is-flashed")).toBe(false);
  });

  it("scrolls the entry itself to the top when heading and entry do not fit in the view together", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **zebra** runs. A **zulu** dances. A **zoo** is big.\n");
    const v = await openView(app);
    const entry = entryOf(v, "zoo");
    const heading = v.contentEl.querySelector<HTMLElement>(".bookspaces-glossary-letter")!;
    heading.getBoundingClientRect = () => ({ top: 0, bottom: 20 }) as DOMRect;
    entry.getBoundingClientRect = () => ({ top: 900, bottom: 940 }) as DOMRect;
    Object.defineProperty(v.contentEl, "clientHeight", { value: 600, configurable: true });
    expect(revealTarget(entry, 600)).toBe(entry);
    entry.getBoundingClientRect = () => ({ top: 300, bottom: 340 }) as DOMRect;
    expect(revealTarget(entry, 600)).toBe(heading);
    expect(letterHeadingOf(entry)).toBe(heading);
  });

  it("re-applies the scroll after each redraw while the list is still filling, then stops", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **load balancer** spreads.\n");
    const v = await openView(app);
    const model = (v as unknown as { model: { data: (...a: unknown[]) => { entries: unknown[]; loading: boolean } } }).model;
    const real = model.data.bind(model);
    let loading = true;
    model.data = (...a) => ({ ...real(...a), loading });
    const calls = spyScroll();
    await v.setState({ root: "Guide", term: "load balancer", at: 2 }, {} as never);
    await v.refresh();
    await v.refresh(); // later chunks arrived
    expect(calls).toHaveLength(3);
    loading = false;
    await v.refresh(); // last redraw: applied once more, then settled
    expect(calls).toHaveLength(4);
    expect(entryOf(v, "load balancer").classList.contains("is-flashed")).toBe(true); // the redrawn entry is flashed too
    await v.refresh();
    expect(calls).toHaveLength(4);
  });

  it("stops re-applying once the reader scrolls", async () => {
    const app = makeVault();
    await app.vault.modify(file(app, "Guide/Intro.md"), "A **load balancer** spreads.\n");
    const v = await openView(app);
    const model = (v as unknown as { model: { data: (...a: unknown[]) => { entries: unknown[]; loading: boolean } } }).model;
    const real = model.data.bind(model);
    model.data = (...a) => ({ ...real(...a), loading: true });
    const calls = spyScroll();
    await v.setState({ root: "Guide", term: "load balancer", at: 3 }, {} as never);
    expect(calls).toHaveLength(1);
    v.contentEl.dispatchEvent(new Event("wheel"));
    await v.refresh();
    expect(calls).toHaveLength(1);
  });
});
