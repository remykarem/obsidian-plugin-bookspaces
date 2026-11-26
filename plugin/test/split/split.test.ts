// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { FakeApp } from "../helpers/fakeApp";
import { click } from "../helpers/events";
import { Menu, Modal, Notice, TFile } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";
import { registerSplit, } from "../../src/split";
import { splitPage } from "../../src/split/splitPage";

beforeEach(resetWorld);

const GUIDE = "# Guide\n\nintro\n\n## A\n\na\n\n## B\n\nb\n\n## C\n\nc\n";
let lastModal: Modal | null = null;
const origOpen = Modal.prototype.open;
Modal.prototype.open = function (this: Modal) {
  lastModal = this;
  origOpen.call(this);
};
beforeEach(() => void (lastModal = null));
const buttons = () => Array.from(lastModal!.contentEl.querySelectorAll("button")).map((b) => b.textContent);
const button = (t: string) => Array.from(lastModal!.contentEl.querySelectorAll("button")).find((b) => b.textContent === t)!;
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const paths = (app: FakeApp) => app.vault.getFiles().map((f) => f.path).sort();

async function run(app: FakeApp, p: string, choice?: string) {
  const done = splitPage(app as never, file(app, p));
  await settle();
  if (choice) click(button(choice));
  await done;
}

describe("flow", () => {
  it("offers the levels with counts and creates the pages, leaving the original untouched", async () => {
    const app = new FakeApp({ "Notes/Guide.md": GUIDE });
    const stamp = file(app, "Notes/Guide.md").stat.mtime;
    const done = splitPage(app as never, file(app, "Notes/Guide.md"));
    await settle();
    expect(buttons()).toEqual(["H2 (3 sections)", "Cancel"]);
    click(button("H2 (3 sections)"));
    await done;
    expect(paths(app)).toEqual(["Notes/A.md", "Notes/B.md", "Notes/C.md", "Notes/Guide.md"]);
    expect(app.vault.content("Notes/A.md")).toBe("a\n");
    expect(app.vault.content("Notes/Guide.md")).toBe(GUIDE);
    expect(file(app, "Notes/Guide.md").stat.mtime).toBe(stamp);
    expect(Notice.messages).toEqual(["Created 3 pages"]);
  });

  it("cancel creates nothing", async () => {
    const app = new FakeApp({ "Guide.md": GUIDE });
    await run(app, "Guide.md", "Cancel");
    expect(paths(app)).toEqual(["Guide.md"]);
    expect(Notice.messages).toEqual([]);
  });

  it("explains when no level has two headings", async () => {
    const app = new FakeApp({ "G.md": "# One\n## Two\n" });
    await run(app, "G.md");
    expect(Notice.messages).toEqual(["No heading level has two or more headings"]);
    expect(lastModal).toBeNull();
  });

  it("does not overwrite existing files", async () => {
    const app = new FakeApp({ "Guide.md": GUIDE, "a.md": "mine" });
    await run(app, "Guide.md", "H2 (3 sections)");
    expect(app.vault.content("a.md")).toBe("mine");
    expect(app.vault.content("A 2.md")).toBe("a\n");
  });

  it("rolls back when a creation fails", async () => {
    const app = new FakeApp({ "Guide.md": GUIDE });
    const create = app.vault.create.bind(app.vault);
    let n = 0;
    app.vault.create = async (p: string, d: string) => (++n === 3 ? Promise.reject(new Error("disk full")) : create(p, d));
    await run(app, "Guide.md", "H2 (3 sections)");
    expect(paths(app)).toEqual(["Guide.md"]);
    expect(Notice.messages).toEqual(['Could not split "Guide": disk full. Nothing was created.']);
  });
});

describe("book", () => {
  const BOOK = "---\nbookspaceVersion: 1\n---\n\n# Part\n\n- [[Intro]]\n  - [[Guide]]\n    - [[Child]]\n  - [[Last]]\n\n---\n\n- [[Guide]]\n";
  const files = { "B/BOOKSPACE.md": BOOK, "B/Intro.md": "i", "B/Guide.md": GUIDE, "B/Child.md": "c", "B/Last.md": "l" };

  it("lists the new pages after the original's subtree at its indent, first listing only", async () => {
    const app = new FakeApp(files);
    await run(app, "B/Guide.md", "H2 (3 sections)");
    expect(app.vault.content("B/BOOKSPACE.md")).toBe(
      BOOK.replace("    - [[Child]]\n", "    - [[Child]]\n  - [[A]]\n  - [[B]]\n  - [[C]]\n"),
    );
  });

  it("uses Markdown links when the vault does", async () => {
    const app = new FakeApp(files);
    app.markdownLinks = true;
    await run(app, "B/Guide.md", "H2 (3 sections)");
    expect(app.vault.content("B/BOOKSPACE.md")).toContain("  - [A](B/A.md)\n  - [B](B/B.md)");
  });

  it("leaves books alone for a page that is in none", async () => {
    const app = new FakeApp({ ...files, "Free.md": GUIDE });
    await run(app, "Free.md", "H2 (3 sections)");
    expect(app.vault.content("B/BOOKSPACE.md")).toBe(BOOK);
    expect(app.vault.content("A.md")).toBe("a\n");
  });

  it("rolls the pages back when the book cannot be written", async () => {
    const app = new FakeApp(files);
    app.vault.process = async () => {
      throw new Error("locked");
    };
    await run(app, "B/Guide.md", "H2 (3 sections)");
    expect(paths(app)).toEqual(Object.keys(files).sort());
    expect(Notice.messages[Notice.messages.length - 1]).toMatch(/Nothing was created/);
  });
});

describe("registration", () => {
  function setup(app: FakeApp) {
    const cbs: ((...a: unknown[]) => void)[] = [];
    const commands: { callback: () => void }[] = [];
    app.workspace.on = ((_n: string, cb: (...a: unknown[]) => void) => (cbs.push(cb), { off() {} })) as never;
    registerSplit({ app, registerEvent: () => {}, addCommand: (c: never) => void commands.push(c) } as never);
    const menu = (f: unknown, source: string) => {
      const m = new Menu();
      cbs.forEach((cb) => cb(m, f, source));
      return m.titles;
    };
    return { menu, commands };
  }

  it("adds the item to the more-options and explorer menus of Markdown pages only", () => {
    const app = new FakeApp({ "a.md": GUIDE, "b.png": "x", "BOOKSPACE.md": "" });
    const { menu } = setup(app);
    expect(menu(file(app, "a.md"), "more-options")).toEqual(["Split by heading…"]);
    expect(menu(file(app, "a.md"), "file-explorer-context-menu")).toEqual(["Split by heading…"]);
    expect(menu(file(app, "a.md"), "tab-header")).toEqual([]);
    expect(menu(file(app, "b.png"), "more-options")).toEqual([]);
    expect(menu(file(app, "BOOKSPACE.md"), "more-options")).toEqual([]);
  });

  it("the command splits the active page, or says to open one", async () => {
    const app = new FakeApp({ "page.md": GUIDE });
    const { commands } = setup(app);
    commands[0].callback();
    expect(Notice.messages).toEqual(["Open a page to split first."]);
    app.workspace.open(file(app, "page.md"));
    commands[0].callback();
    await settle();
    click(button("H2 (3 sections)"));
    await settle();
    expect(app.vault.content("A.md")).toBe("a\n");
  });
});
