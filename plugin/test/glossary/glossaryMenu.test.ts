// @vitest-environment happy-dom
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { GlossaryView } from "../../src/glossary/glossaryView";
import { makeVault } from "../helpers/fixtures";
import { Menu, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

beforeEach(resetWorld);

const view = () => new GlossaryView(new FakeLeaf(makeVault()) as unknown as WorkspaceLeaf);

describe("Glossary page ••• menu", () => {
  it("keeps the standard items, then adds Flashcards with the layers icon", () => {
    const v = view();
    v.root = "Guide";
    const menu = new Menu();
    v.onPaneMenu(menu as never, "more-options");
    expect(menu.titles).toEqual(["Standard pane item", "Flashcards"]);
    expect(menu.find("Flashcards").icon).toBe("layers");
  });

  it("choosing Flashcards opens the Flashcards view for this book in the main area", async () => {
    const app = makeVault();
    const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    await v.setState({ root: "Notes" });
    const menu = new Menu();
    v.onPaneMenu(menu as never, "tab-header");
    menu.click("Flashcards");
    await settle();
    expect(app.workspace.viewStates).toEqual([{ type: "bookspaces-flashcards", state: { root: "Notes" }, active: true }]);
  });

  it("adds nothing without a book", () => {
    const menu = new Menu();
    view().onPaneMenu(menu as never, "more-options");
    expect(menu.titles).toEqual(["Standard pane item"]);
  });

  it("is the only new command: no palette entry, no ribbon icon", async () => {
    const { readFileSync } = await import("node:fs");
    const main = readFileSync(resolve(__dirname, "../../src/main.ts"), "utf8");
    expect(main).not.toMatch(/id: "[^"]*flashcard/i);
    expect(main).not.toMatch(/addRibbonIcon\([^)]*flashcard/i);
  });
});
