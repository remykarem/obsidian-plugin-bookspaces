// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { clickAndSettle, drag, rightClick, sized, type as typeInto } from "../helpers/events";
import { FakeApp } from "../helpers/fakeApp";
import { lastMenu, filterInput, mount, q, resetWorld, row, rowTexts, settle, type Panel } from "../helpers/panel";
import { Notice, setPlatform } from "../helpers/obsidian";
import { progressFor } from "../../src/progress/progressStore";

beforeEach(resetWorld);

const MANIFEST = "Soc/BOOKSPACE.md";
const DB = "Soc/Sociology concepts/Sociology concepts Base.base";
const head = (extra = "", body = "- [[Intro]]\n") => `---\nbookspaceVersion: 1\nbookspaceTitle: "Soc"\n${extra}---\n\n${body}`;

function vault(body = "- [[Intro]]\n", fm = "", more: Record<string, string> = {}): FakeApp {
  return new FakeApp({
    [MANIFEST]: head(fm, body),
    "Soc/Intro.md": "# Intro\n\nx",
    "Soc/Sociology concepts/Anomie.md": "# Anomie\n\nx",
    "Soc/Sociology concepts/Class.md": "# Class\n\nx",
    "Soc/Sociology concepts/Empty.md": "",
    "Soc/Sociology concepts/Sub/Deep.md": "# Deep\n\nx",
    [DB]: "",
    "Soc/Plain/Other.md": "# Other\n\nx",
    ...more,
  });
}
const open = (app = vault()) => mount(app, { root: "Soc" });
const unsorted = (p: Panel) => q(p.el, ".bookspaces-unsorted");
const unsortedTitles = (p: Panel) =>
  Array.from(unsorted(p)?.querySelectorAll(".bookspaces-entry-title") ?? []).map((e) => e.textContent);
const badge = (p: Panel, t: string) => q(row(p, t), ".bookspaces-badge");
const manifest = (p: Panel) => p.app.vault.content(MANIFEST)!;

describe("Unsorted: database folders", () => {
  it("shows ONE row with the folder name and a BASE badge instead of every note", async () => {
    const p = await open();
    expect(q(unsorted(p)!, ".bookspaces-part-title")!.textContent).toBe("Unsorted (2)");
    expect(unsortedTitles(p)).toEqual(["Other", "Sociology concepts"]);
    const b = badge(p, "Sociology concepts")!;
    expect(b.textContent).toBe("BASE");
    expect(b.getAttribute("aria-label")).toBe("Obsidian Base");
    expect(b.getAttribute("title")).toBe("Obsidian Base");
    expect(q(row(p, "Other"), ".bookspaces-badge")).toBeNull();
  });

  it("clicking the row opens the .base file and marks nothing as read", async () => {
    const p = await open();
    await clickAndSettle(row(p, "Sociology concepts"));
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual([DB]);
    expect(progressFor(p.app).readPaths("Soc").size).toBe(0);
  });

  it("dragging the row into the book inserts a bare link to the .base, no alias", async () => {
    const p = await open();
    const from = row(p, "Sociology concepts");
    expect(from.draggable).toBe(true);
    const to = row(p, "Intro");
    sized(to, 100, 40);
    drag(from, "dragstart");
    drag(to, "dragover", 138);
    drag(to, "drop", 138);
    await settle();
    expect(manifest(p)).toContain("- [[Intro]]\n- [[Sociology concepts Base.base]]\n");
    expect(manifest(p)).not.toContain("|");
    expect(unsortedTitles(p)).toEqual(["Other"]); // its base is listed now: the folder row is gone
  });

  it("the right-click menu offers Place under… and Open", async () => {
    const p = await open();
    rightClick(row(p, "Sociology concepts"));
    await settle();
    expect(lastMenu().titles).toEqual(["Place under…", "Open"]);
  });

  it("keeps the row whether some or all members are listed", async () => {
    const some = await open(vault("- [[Intro]]\n- [[Anomie]]\n- [[Class]]\n"));
    expect(unsortedTitles(some)).toContain("Sociology concepts");
    resetWorld();
    const all = await open(vault("- [[Intro]]\n- [[Anomie]]\n- [[Class]]\n- [[Empty]]\n- [[Deep]]\n"));
    expect(unsortedTitles(all)).toEqual(["Other", "Sociology concepts"]);
  });

  it("members the manifest lists still show where they are listed, and the folder row stays", async () => {
    const p = await open(vault("- [[Intro]]\n- [[Anomie]]\n"));
    expect(rowTexts(p)).toEqual(["Intro", "Anomie"]);
    expect(unsortedTitles(p)).toEqual(["Other", "Sociology concepts"]);
  });

  it("a .base in the book's own root folder is not a database folder", async () => {
    const p = await open(vault("- [[Intro]]\n", "", { "Soc/Overview.base": "" }));
    expect(unsortedTitles(p)).toEqual(["Other", "Sociology concepts"]);
  });

  it("two database folders give two rows; the deepest folder owns nested notes", async () => {
    const p = await open(
      vault("- [[Intro]]\n", "", { "Soc/Plain/Data.base": "", "Soc/Sociology concepts/Sub/Sub.base": "" }),
    );
    expect(unsortedTitles(p)).toEqual(["Plain", "Sociology concepts", "Sub"]);
  });

  it("works for an emoji and spaces folder name", async () => {
    const app = new FakeApp({
      [MANIFEST]: head("", "- [[Intro]]\n"),
      "Soc/Intro.md": "# Intro\n\nx",
      "Soc/🤼 Sociology concepts/n.md": "# n\n\nx",
      "Soc/🤼 Sociology concepts/Sociology concepts Base.base": "",
    });
    const p = await open(app);
    expect(unsortedTitles(p)).toEqual(["🤼 Sociology concepts"]);
  });

  it("is hidden with bookspaceUnsorted: hide and for excluded folders", async () => {
    const hidden = await open(vault("- [[Intro]]\n", "bookspaceUnsorted: hide\n"));
    expect(unsorted(hidden)).toBeNull();
    resetWorld();
    const p = await open(vault("- [[Intro]]\n", "bookspaceExclude:\n  - Sociology concepts\n"));
    expect(unsortedTitles(p)).toEqual(["Other"]);
  });

  it("a read-only book still shows the row and opens the base", async () => {
    const p = await open(readOnly());
    expect(unsortedTitles(p)).toContain("Sociology concepts");
    await clickAndSettle(row(p, "Sociology concepts"));
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual([DB]);
  });
});

function readOnly(): FakeApp {
  const app = vault();
  app.vault.seed(MANIFEST, head("").replace("bookspaceVersion: 1", "bookspaceVersion: 2"));
  return app;
}

describe("in the book", () => {
  it("a bare link to a .base shows the folder name and a BASE badge", async () => {
    const p = await open(vault("- [[Intro]]\n- [[Sociology concepts Base.base]]\n"));
    expect(rowTexts(p)).toEqual(["Intro", "Sociology concepts"]);
    expect(badge(p, "Sociology concepts")!.textContent).toBe("BASE");
    expect(q(row(p, "Intro"), ".bookspaces-badge")).toBeNull();
    expect(manifest(p)).toContain("[[Sociology concepts Base.base]]"); // nothing written back
  });

  it("an explicit title wins; a root .base shows its file name without the extension", async () => {
    const p = await open(
      vault("- [[Sociology concepts Base.base|My table]]\n- [Grid](./Overview.base)\n- [[Overview.base]]\n", "", { "Soc/Overview.base": "" }),
    );
    expect(rowTexts(p)).toEqual(["My table", "Grid", "Overview"]);
  });

  it("follows a rename live", async () => {
    const p = await open(vault("- [[Sociology concepts Base.base]]\n"));
    const f = p.app.vault.getAbstractFileByPath(DB)!;
    await p.app.vault.rename(f, "Soc/Concepts/Sociology concepts Base.base");
    await settle();
    expect(rowTexts(p)).toEqual(["Concepts"]);
  });

  it("the filter matches the folder name", async () => {
    const p = await open(vault("- [[Intro]]\n- [[Sociology concepts Base.base]]\n"));
    typeInto(filterInput(p), "sociol");
    await settle();
    expect(rowTexts(p)).toEqual(["Sociology concepts"]);
  });

  it("PDF and canvas rows show their own badge; stubs and pages show none", async () => {
    const p = await open(
      vault("- [[Intro]]\n- [[paper.pdf]]\n- [Board](./Board.canvas)\n- A stub\n", "", { "Soc/paper.pdf": "", "Soc/Board.canvas": "" }),
    );
    expect(badge(p, "paper.pdf")!.textContent).toBe("PDF");
    expect(badge(p, "paper.pdf")!.getAttribute("aria-label")).toBe("File type: PDF");
    expect(badge(p, "Board")!.textContent).toBe("CANVAS");
    expect(q(row(p, "A stub"), ".bookspaces-badge")).toBeNull();
    expect(q(row(p, "Intro"), ".bookspaces-badge")).toBeNull();
  });
});

describe("progress", () => {
  const body = "- [[Intro]]\n- [[Sociology concepts Base.base]]\n- [[paper.pdf]]\n";
  const withPdf = () => vault(body, "bookspaceProgress: true\n", { "Soc/paper.pdf": "" });
  const pct = (p: Panel) => q(p.el, ".bookspaces-progress-text")?.textContent;

  it("non-Markdown rows keep an empty dot slot, no dot, and do not count", async () => {
    const p = await open(withPdf());
    for (const t of ["Sociology concepts", "paper.pdf"]) {
      expect(q(row(p, t), ".bookspaces-dot-slot")).not.toBeNull();
      expect(q(row(p, t), ".bookspaces-dot")).toBeNull();
    }
    expect(q(row(p, "Intro"), ".bookspaces-dot")).not.toBeNull();
    expect(pct(p)).toBe("0%");
    await clickAndSettle(row(p, "Intro"));
    expect(pct(p)).toBe("100%"); // one real page, so the other two rows are not in the denominator
  });

  it("opening them marks nothing as read; stored paths are ignored; no read/unread menu item", async () => {
    const p = await open(withPdf());
    progressFor(p.app).markRead("Soc", DB);
    await clickAndSettle(row(p, "paper.pdf"));
    await clickAndSettle(row(p, "Sociology concepts"));
    expect([...progressFor(p.app).readPaths("Soc")]).toEqual([DB]);
    expect(pct(p)).toBe("0%");
    rightClick(row(p, "Sociology concepts"));
    await settle();
    expect(lastMenu().titles).toContain("Open");
    expect(lastMenu().titles.some((t) => /Mark as/.test(t))).toBe(false);
  });
});

describe("entry toolbar on an open non-Markdown file", () => {
  const btn = (p: Panel, id: string) => q(p.el, `.bookspaces-entry-toolbar [data-action="${id}"]`)!;
  const on = (p: Panel, id: string) => btn(p, id).getAttribute("aria-disabled") === "false";

  it("works relative to an open .base that is a row, and is disabled for one that is not", async () => {
    const p = await open(vault("- [[Intro]]\n- [[Sociology concepts Base.base]]\n- [[Last]]\n", "", { "Soc/Last.md": "# Last\n\nx" }));
    const file = p.app.vault.getAbstractFileByPath(DB) as unknown;
    p.app.workspace.activeView = { getViewType: () => "bases", file };
    p.app.workspace.open(file as never);
    await settle();
    for (const id of ["create", "below", "child", "separator", "part", "remove"]) expect(on(p, id)).toBe(true);
    const other = p.app.vault.seed("Soc/Loose.base", "");
    p.app.workspace.activeView = { getViewType: () => "bases", file: other };
    p.app.workspace.trigger("active-leaf-change");
    await settle();
    expect(["child", "stub", "remove"].map((id) => on(p, id))).toEqual([false, false, false]);
  });

  it("Remove from Bookspace removes the base row's line", async () => {
    const p = await open(vault("- [[Intro]]\n- [[Sociology concepts Base.base]]\n"));
    const file = p.app.vault.getAbstractFileByPath(DB) as unknown;
    p.app.workspace.activeView = { getViewType: () => "bases", file };
    p.app.workspace.open(file as never);
    await settle();
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p)).not.toContain("Base.base");
  });
});

describe("info marker: page of another Bookspace", () => {
  const OTHER = "Phil/BOOKSPACE.md";
  const two = (body: string, extra: Record<string, string> = {}) =>
    vault(body, "", {
      [OTHER]: head("", "- [[Ethics]]\n").replace('"Soc"', '"Philosophy"'),
      "Phil/Ethics.md": "# Ethics\n\nx",
      "Phil/Sheet.pdf": "pdf",
      ...extra,
    });
  const info = (p: Panel, t: string) => q(row(p, t), ".bookspaces-info");
  const BM = "In the Philosophy Bookspace";

  it("one icon with the Bookspace note on a link into another book, for any file type", async () => {
    const p = await open(two("- [[Intro]]\n- [[Phil/Ethics.md]]\n- [[Phil/Sheet.pdf]]\n- [[Ghost]]\n- Draft\n"));
    const el = row(p, "Ethics")!.querySelectorAll(".bookspaces-info");
    expect(el.length).toBe(1);
    expect(el[0].getAttribute("title")).toBe(BM);
    expect(el[0].getAttribute("aria-label")).toBe(BM);
    expect(info(p, "Sheet.pdf")).not.toBeNull();
    for (const t of ["Intro", "Ghost", "Draft"]) expect(info(p, t)).toBeNull();
  });

  it("combines both notes (one icon) for a database page that belongs to a nested Bookspace", async () => {
    const sub = "Soc/Sociology concepts/Sub/BOOKSPACE.md";
    const p = await open(vault("- [[Sociology concepts Base.base]]\n- [[Deep]]\n", "", { [sub]: head("", "- [[Deep]]\n").replace('"Soc"', '"Subbook"') }));
    expect(row(p, "Deep")!.querySelectorAll(".bookspaces-info").length).toBe(1);
    const el = info(p, "Deep")!;
    expect(el.getAttribute("title")).toBe("Also in the Sociology concepts database\nIn the Subbook Bookspace");
    expect(el.getAttribute("aria-label")).toBe("Also in the Sociology concepts database. In the Subbook Bookspace");
    Notice.messages.length = 0;
    setPlatform("phone");
    await clickAndSettle(el);
    expect(Notice.messages).toEqual(["Also in the Sociology concepts database\nIn the Subbook Bookspace"]);
    setPlatform("desktop");
  });

  it("follows the other Bookspace's title after its manifest changes", async () => {
    const p = await open(two("- [[Phil/Ethics.md]]\n"));
    await p.app.vault.modify(p.app.vault.getAbstractFileByPath(OTHER) as never, head("", "- [[Ethics]]\n").replace('"Soc"', '"Moral"'));
    await settle();
    expect(info(p, "Ethics")!.getAttribute("title")).toBe("In the Moral Bookspace");
  });

  it("phone tap shows every line in a Notice and does not open the page; filter keeps it", async () => {
    setPlatform("phone");
    const p = await open(two("- [[Phil/Ethics.md]]\n"));
    Notice.messages.length = 0;
    await clickAndSettle(info(p, "Ethics")!);
    expect(Notice.messages).toEqual([BM]);
    expect(p.app.workspace.opened.length).toBe(0);
    setPlatform("desktop");
    await typeInto(filterInput(p), "ethics");
    await settle();
    expect(info(p, "Ethics")).not.toBeNull();
  });
});

describe("info marker: page also in a listed database", () => {
  const BODY = "- [[Intro]]\n- [[Sociology concepts Base.base]]\n- [[Anomie]]\n";
  const info = (p: Panel, t: string) => q(row(p, t), ".bookspaces-info");
  const text = "Also in the Sociology concepts database";

  it("shows on the page row only, with aria-label, title and the info icon", async () => {
    const p = await open(vault(BODY));
    const el = info(p, "Anomie")!;
    expect(el.getAttribute("aria-label")).toBe(text);
    expect(el.getAttribute("title")).toBe(text);
    expect(el.getAttribute("data-icon")).toBe("info");
    expect(info(p, "Intro")).toBeNull();
    expect(info(p, "Sociology concepts")).toBeNull();
    expect(q(row(p, "Anomie"), ".bookspaces-warn")).toBeNull();
  });

  it("is absent when the .base is not listed, and for stubs and missing links", async () => {
    expect(info(await open(vault("- [[Anomie]]\n")), "Anomie")).toBeNull();
    const p = await open(vault("- [[Sociology concepts Base.base]]\n- Draft stub\n- [[Ghost]]\n"));
    expect(info(p, "Draft stub")).toBeNull();
    expect(info(p, "Ghost")).toBeNull();
  });

  it("keeps an empty page's stub styling and adds the marker", async () => {
    const p = await open(vault("- [[Sociology concepts Base.base]]\n- [[Empty]]\n", "bookspaceStubs: [draft, missing, empty]\n"));
    expect(row(p, "Empty")!.classList.contains("is-stub-empty")).toBe(true);
    expect(info(p, "Empty")).not.toBeNull();
  });

  it("appears and disappears when the .base link is added and removed", async () => {
    const p = await open(vault("- [[Anomie]]\n"));
    const file = p.app.vault.getAbstractFileByPath(MANIFEST) as never;
    await p.app.vault.modify(file, head("", BODY));
    await settle();
    expect(info(p, "Anomie")).not.toBeNull();
    await p.app.vault.modify(file, head("", "- [[Anomie]]\n"));
    await settle();
    expect(info(p, "Anomie")).toBeNull();
  });

  it("is unaffected by the filter and shows in a read-only book", async () => {
    const p = await open(vault(BODY));
    await typeInto(filterInput(p), "anomie");
    await settle();
    expect(info(p, "Anomie")).not.toBeNull();
    const ro = readOnly();
    ro.vault.seed(MANIFEST, head("", BODY).replace("bookspaceVersion: 1", "bookspaceVersion: 2"));
    expect(info(await open(ro), "Anomie")).not.toBeNull();
  });

  it("on a phone a tap on the icon shows a Notice instead of opening the page", async () => {
    setPlatform("phone");
    const p = await open(vault(BODY));
    Notice.messages.length = 0;
    await clickAndSettle(info(p, "Anomie")!);
    expect(Notice.messages).toEqual([text]);
    setPlatform("desktop");
  });

  it("has its style rules", () => {
    const css = readFileSync("styles.css", "utf8");
    expect(css).toContain(".bookspaces-info {");
    expect(css).toContain(".bookspaces-info .svg-icon");
  });
});
