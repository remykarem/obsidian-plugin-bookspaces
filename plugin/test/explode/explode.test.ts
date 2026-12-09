// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { FakeApp } from "../helpers/fakeApp";
import { click } from "../helpers/events";
import { Menu, Modal, Notice, TFile, TFolder } from "../helpers/obsidian";
import { mount, resetWorld, rowTexts, settle, title } from "../helpers/panel";
import { explodeNote, registerExplode } from "../../src/explode/explodeNote";

beforeEach(resetWorld);

const EX2 = "# Heading 1\n\n## Heading 1.1\n\nhello\n\n### Heading 1.1.2\nwhatsupp\n\n### Heading 1.1.3\nwazzup\n\n## Heading 1.2\nworld\n\n### Heading 1.2.1\nhaii\n";
const EX1 = "# Heading 1\n\n## Heading 1.1\n\nhello\n\n## Heading 1.2\n\nworld\n";

/** The dialog is the modal that was just opened. */
let lastModal: Modal | null = null;
const origOpen = Modal.prototype.open;
Modal.prototype.open = function (this: Modal) {
  lastModal = this;
  origOpen.call(this);
};
const dialog = () => lastModal!.contentEl;
const button = (text: string) => Array.from(dialog().querySelectorAll("button")).find((b) => b.textContent === text)!;
const select = () => dialog().querySelector("select")!;
const preview = () => dialog().querySelector(".bookspaces-explode-preview")!.textContent!;
const counts = () => dialog().querySelector(".bookspaces-explode-counts")!.textContent!;
const choose = (level: number) => {
  select().value = String(level);
  select().dispatchEvent(new Event("change"));
};

const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;
const opened: string[] = [];
const run = (app: FakeApp, p: string) => explodeNote(app as never, file(app, p), (r) => opened.push(r));

/** Start the flow and let the dialog open; `await pending` after clicking. (Boxed: a bare promise would be awaited.) */
async function fire(app: FakeApp, p: string): Promise<{ then?: never; done: Promise<void> }> {
  const done = run(app, p);
  await settle();
  return { done };
}

beforeEach(() => void (opened.length = 0, (lastModal = null)));

describe("dialog", () => {
  it("offers only the deeper levels that exist, previews the book and counts", async () => {
    const app = new FakeApp({ "Notes/Doc.md": EX2 });
    const pending = (await fire(app, "Notes/Doc.md"));
    expect(Array.from(select().options).map((o) => o.value)).toEqual(["2", "3"]);
    expect(select().value).toBe("2");
    expect(counts()).toBe("2 pages, 0 stubs, 2 folders");
    choose(3);
    expect(counts()).toBe("5 pages, 0 stubs, 4 folders");
    expect(preview()).toBe("## Heading 1\n\n- [[Heading 1.1]]\n  - [[Heading 1.1.2]]\n  - [[Heading 1.1.3]]\n- [[Heading 1.2]]\n  - [[Heading 1.2.1]]");
    click(button("Cancel"));
    await pending.done;
    expect(app.vault.getFiles().map((f) => f.path)).toEqual(["Notes/Doc.md"]);
    expect(opened).toEqual([]);
  });

  it("refuses a note with nothing to split", async () => {
    const app = new FakeApp({ "A.md": "just text", "B.md": "# One\n# Two\ntext" });
    await run(app, "A.md");
    await run(app, "B.md");
    expect(Notice.messages).toHaveLength(2);
    expect(Notice.messages[0]).toMatch(/^Nothing to split/);
    expect(lastModal).toBeNull();
  });
});

describe("creating the book", () => {
  it("creates folders, pages and BOOKSPACE.md for example 1, leaving the note untouched", async () => {
    const app = new FakeApp({ "Doc.md": EX1 });
    const stamp = file(app, "Doc.md").stat.mtime;
    const pending = (await fire(app, "Doc.md"));
    click(button("OK"));
    await pending.done;
    expect(app.vault.content("Doc/BOOKSPACE.md")).toBe(
      "---\nbookspaceVersion: 1\n---\n\n## Heading 1\n\n- [[Heading 1.1]]\n- [[Heading 1.2]]\n",
    );
    expect(app.vault.content("Doc/Heading 1/Heading 1.1.md")).toBe("hello\n");
    expect(app.vault.content("Doc/Heading 1/Heading 1.2.md")).toBe("world\n");
    expect(app.vault.content("Doc.md")).toBe(EX1);
    expect(file(app, "Doc.md").stat.mtime).toBe(stamp);
    expect(Notice.messages).toEqual(["Created 2 pages, 2 folders and BOOKSPACE.md in Doc."]);
    expect(opened).toEqual(["Doc"]);
  });

  it("writes Markdown links when the vault uses them", async () => {
    const app = new FakeApp({ "Doc.md": EX1 });
    app.markdownLinks = true;
    const pending = (await fire(app, "Doc.md"));
    click(button("OK"));
    await pending.done;
    expect(app.vault.content("Doc/BOOKSPACE.md")).toContain("- [Heading 1.1](Doc/Heading%201/Heading%201.1.md)");
  });

  it("numbers the book folder when it already exists", async () => {
    const app = new FakeApp({ "Notes/Doc.md": EX1, "Notes/doc/keep.md": "k" });
    const pending = (await fire(app, "Notes/Doc.md"));
    click(button("OK"));
    await pending.done;
    expect(app.vault.content("Notes/Doc 2/BOOKSPACE.md")).toBeDefined();
    expect(app.vault.content("Notes/doc/keep.md")).toBe("k");
    expect(opened).toEqual(["Notes/Doc 2"]);
  });

  it("rolls back everything when a write fails midway", async () => {
    const app = new FakeApp({ "Doc.md": EX2 });
    const before = app.vault.getAllLoadedFiles().map((f) => f.path).sort();
    const create = app.vault.create.bind(app.vault);
    let n = 0;
    app.vault.create = async (p: string, d: string) => {
      if (++n === 3) throw new Error("disk full");
      return create(p, d);
    };
    const pending = (await fire(app, "Doc.md"));
    choose(3);
    click(button("OK"));
    await pending.done;
    expect(app.vault.getAllLoadedFiles().map((f) => f.path).sort()).toEqual(before);
    expect(app.vault.content("Doc.md")).toBe(EX2);
    expect(Notice.messages[0]).toBe('Could not convert "Doc": disk full. Nothing was created.');
    expect(opened).toEqual([]);
  });

  it("rolls back when BOOKSPACE.md itself cannot be written", async () => {
    const app = new FakeApp({ "Doc.md": EX1 });
    const create = app.vault.create.bind(app.vault);
    app.vault.create = async (p: string, d: string) => {
      if (p.endsWith("BOOKSPACE.md")) throw new Error("nope");
      return create(p, d);
    };
    const pending = (await fire(app, "Doc.md"));
    click(button("OK"));
    await pending.done;
    expect(app.vault.getAllLoadedFiles().map((f) => f.path).sort()).toEqual(["", "Doc.md"]);
  });
});

describe("registration", () => {
  function plugin(app: FakeApp) {
    const events: ((...a: unknown[]) => void)[] = [];
    const commands: { id: string; name: string; callback: () => void }[] = [];
    const host = {
      app,
      registerEvent: (r: unknown) => void r,
      addCommand: (c: (typeof commands)[number]) => void commands.push(c),
    };
    app.workspace.on = ((_name: string, cb: (...a: unknown[]) => void) => (events.push(cb), { off() {} })) as never;
    registerExplode(host as never, (r) => opened.push(r));
    return { events, commands };
  }
  const menuFor = (events: ((...a: unknown[]) => void)[], f: unknown) => {
    const m = new Menu();
    events.forEach((cb) => cb(m, f));
    return m;
  };

  it("adds the file-menu item to Markdown files only", () => {
    const app = new FakeApp({ "a.md": EX1, "b.png": "x", "Folder/c.md": "x" });
    const { events } = plugin(app);
    expect(menuFor(events, file(app, "a.md")).titles).toEqual(["Convert note into a Bookspace"]);
    expect(menuFor(events, file(app, "b.png")).titles).toEqual([]);
    expect(menuFor(events, app.vault.getAbstractFileByPath("Folder") as TFolder).titles).toEqual([]);
  });

  it("the menu item and the command convert the right note", async () => {
    const app = new FakeApp({ "a.md": EX1, "b.md": EX1 });
    const { events, commands } = plugin(app);
    expect(commands.map((c) => c.name)).toEqual(["Convert active note into a Bookspace"]);
    menuFor(events, file(app, "a.md")).click("Convert note into a Bookspace");
    await settle();
    click(button("OK"));
    await settle();
    expect(app.vault.content("a/BOOKSPACE.md")).toBeDefined();
    app.workspace.open(file(app, "b.md"));
    commands[0].callback();
    await settle();
    click(button("OK"));
    await settle();
    expect(app.vault.content("b/BOOKSPACE.md")).toBeDefined();
    expect(opened).toEqual(["a", "b"]);
  });

  it("the command explains itself with no active note", () => {
    const app = new FakeApp({});
    plugin(app).commands[0].callback();
    expect(Notice.messages).toEqual(["Open a note to convert first."]);
  });

  it("opens the new book in the Bookspaces panel", async () => {
    const app = new FakeApp({ "Doc.md": EX1 });
    const p = await mount(app);
    const done = explodeNote(app as never, file(app, "Doc.md"), (root) => p.view.showBook(root));
    await settle();
    click(button("OK"));
    await done;
    await settle();
    expect(title(p)).toBe("Doc");
    expect(rowTexts(p)).toEqual(["Heading 1", "Heading 1.1", "Heading 1.2"]);
  });
});
