// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { Menu as RealMenu, TFile } from "obsidian";
import { Menu } from "../helpers/obsidian";
import { makeVault } from "../helpers/fixtures";
import { resetWorld, settle } from "../helpers/panel";
import { loadBooks } from "../../src/vault/books";
import { addNoteProgressItem } from "../../src/panel/noteMenu";
import { progressFor } from "../../src/progress/progressStore";

beforeEach(resetWorld);

async function setup(guideFm?: string) {
  const app = makeVault(guideFm === undefined ? {} : { guideFm });
  await loadBooks(app as never);
  const file = (p: string) => app.vault.getAbstractFileByPath(p) as TFile;
  const menuFor = (path: string, source = "more-options") => {
    const m = new Menu();
    addNoteProgressItem(app as never, m as unknown as RealMenu, source, file(path));
    return m;
  };
  return { app, menuFor };
}

describe("note more-options menu", () => {
  it("offers Mark page as read for a listed page and toggles it", async () => {
    const { app, menuFor } = await setup();
    expect(menuFor("Guide/Intro.md").titles).toEqual(["Mark page as read"]);
    menuFor("Guide/Intro.md").click("Mark page as read");
    expect(progressFor(app as never).isRead("Guide", "Guide/Intro.md")).toBe(true);
    expect(menuFor("Guide/Intro.md").titles).toEqual(["Mark page as unread"]);
    menuFor("Guide/Intro.md").click("Mark page as unread");
    await settle();
    expect(progressFor(app as never).isRead("Guide", "Guide/Intro.md")).toBe(false);
  });

  it("is absent for other menus, the manifest, unlisted pages, and notes outside any book", async () => {
    const { menuFor } = await setup();
    expect(menuFor("Guide/Intro.md", "file-explorer-context-menu").titles).toEqual([]);
    expect(menuFor("Guide/BOOKSPACE.md").titles).toEqual([]);
    expect(menuFor("Guide/Extra.md").titles).toEqual([]); // Unsorted, not an entry
    expect(menuFor("Loose.md").titles).toEqual([]);
  });

  it("is absent when the book's progress is off", async () => {
    const { menuFor } = await setup("bookspaceProgress: false");
    expect(menuFor("Guide/Intro.md").titles).toEqual([]);
  });
});
