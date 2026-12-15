// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const prompt = vi.hoisted(() => ({ next: null as string | null, calls: [] as unknown[][] }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => ({
  ...(await orig<typeof import("../../src/panel/menus/dialogs")>()),
  promptText: vi.fn(async (...a: unknown[]) => (prompt.calls.push(a), prompt.next)),
  pickFolder: vi.fn(async () => null),
}));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { click, clickAndSettle, drag, rightClick, sized, touch } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { MarkdownView, Menu, Notice, setPlatform } from "../helpers/obsidian";
import { BookspaceView } from "../../src/panel/view";
import { bodyEl, isHidden, mount, q, resetWorld, row, rowTexts, separators, settle, type Panel } from "../helpers/panel";

beforeEach(() => {
  resetWorld();
  prompt.next = null;
  prompt.calls = [];
});

const IDS = ["create", "below", "child", "stub", "separator", "part", "remove", "more"];
const btn = (p: Panel, id: string) => q(p.el, `.bookspaces-entry-toolbar [data-action="${id}"]`)!;
const states = (p: Panel) => IDS.map((id) => btn(p, id).getAttribute("aria-disabled") === "false");
const manifest = (p: Panel) => p.app.vault.content(GUIDE)!;
const mountGuide = (fm?: string) => mount(makeVault(fm === undefined ? {} : { guideFm: fm }), { root: "Guide" });
const chevron = (part: HTMLElement) => q(part, ".bookspaces-chevron")!;
const selectedEls = (p: Panel) => Array.from(bodyEl(p).querySelectorAll<HTMLElement>(".is-selected"));
const selectedText = (p: Panel) =>
  selectedEls(p).map((e) => (e.classList.contains("bookspaces-sep") ? "---" : q(e, ".bookspaces-entry-title, .bookspaces-part-title")!.textContent));
/** The nth `---` of the list (0: after Ghost, before Part One; 1: before After). */
const sep = (p: Panel, n = 0) => separators(p)[n];

/** A tap: select and let the toolbar catch up. */
async function tap(el: Element): Promise<void> {
  await clickAndSettle(el);
}

async function openPage(p: Panel, path: string): Promise<void> {
  const f = p.app.vault.getAbstractFileByPath(path) as any;
  p.app.workspace.activeView = new MarkdownView(f);
  p.app.workspace.open(f);
  await settle();
}

describe("tap on a Part", () => {
  it("on its title (or empty area) selects it and does not collapse it", async () => {
    const p = await mountGuide();
    const before = rowTexts(p);
    await tap(q(row(p, "Part One"), ".bookspaces-part-title")!);
    expect(selectedText(p)).toEqual(["Part One"]);
    await tap(row(p, "Part Two"));
    expect(selectedText(p)).toEqual(["Part Two"]);
    expect(rowTexts(p)).toEqual(before);
    expect(row(p, "Part Two").getAttribute("aria-current")).toBe("true");
  });

  it("only the chevron collapses it, and that does not select", async () => {
    const p = await mountGuide();
    await tap(chevron(row(p, "Part One")));
    expect(rowTexts(p)).not.toContain("Basics Live");
    expect(selectedEls(p)).toHaveLength(0);
    await tap(chevron(row(p, "Part One")));
    expect(rowTexts(p)).toContain("Basics Live");
  });

  it("a collapse keeps an existing selection", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    await tap(chevron(row(p, "Part One")));
    expect(selectedText(p)).toEqual(["Part Two"]);
  });

  it("a non-collapsible Part (no chevron) just selects", async () => {
    const p = await mountGuide("bookspaceNumbered: true");
    expect(q(row(p, "Part One"), ".bookspaces-chevron")).toBeNull();
    await tap(row(p, "Part One"));
    expect(selectedText(p)).toEqual(["Part One"]);
  });
});

describe("tap on a stub or a separator", () => {
  it("a stub selects and opens nothing, with no notice", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    expect(selectedText(p)).toEqual(["Draft idea"]);
    expect(Notice.messages).toEqual([]);
    expect(p.app.workspace.opened).toEqual([]);
  });

  it("a missing link selects too, and says why it cannot open", async () => {
    const p = await mountGuide();
    await tap(row(p, "Ghost"));
    expect(selectedText(p)).toEqual(["Ghost"]);
    expect(Notice.messages).toHaveLength(1);
    expect(Notice.messages[0]).toContain("links to a page that doesn't exist");
    expect(Notice.messages[0]).not.toMatch(/entry|entries/i);
  });

  it("a separator selects, and it stays drawn", async () => {
    const p = await mountGuide();
    await tap(sep(p, 1));
    expect(selectedText(p)).toEqual(["---"]);
    expect(separators(p)).toHaveLength(2);
  });

  it("works the same on a phone", async () => {
    setPlatform("phone");
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    expect(selectedText(p)).toEqual(["Draft idea"]);
    await tap(row(p, "Part Two"));
    expect(selectedText(p)).toEqual(["Part Two"]);
  });

  it("moves with the next tap: one row is selected at a time", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    await tap(sep(p));
    expect(selectedText(p)).toEqual(["---"]);
    expect(selectedEls(p)).toHaveLength(1);
  });

  it("a right-click opens the row's menu and leaves the selection alone", async () => {
    const p = await mountGuide();
    rightClick(row(p, "Part Two"));
    await settle();
    expect(Menu.last!.titles).toContain("Rename part…");
    expect(selectedEls(p)).toHaveLength(0);
  });
});

describe("a page tap and what clears the selection", () => {
  it("tapping a page opens it and clears the selection", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    await tap(row(p, "Setup guide"));
    expect(p.app.workspace.opened.map((f) => f.path)).toEqual(["Guide/setup.md"]);
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("tapping the already open page clears it too", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    await tap(row(p, "Part Two"));
    expect(states(p)[2]).toBe(false); // Part Two: no child
    await tap(row(p, "Setup guide"));
    expect(selectedEls(p)).toHaveLength(0);
    expect(states(p)[2]).toBe(true); // the open page is the current row again
  });

  it("opening another page of the book (file-open) clears it", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    await openPage(p, "Guide/Basics.md");
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("opening a file that is in no book keeps it", async () => {
    const p = await mountGuide();
    p.app.vault.seed("Loose.md", "# Loose");
    await tap(row(p, "Draft idea"));
    await openPage(p, "Loose.md");
    expect(selectedText(p)).toEqual(["Draft idea"]);
  });

  it("switching book clears it, and coming back shows none", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    await openPage(p, "Notes/Alpha note.md");
    await openPage(p, "Guide/Intro.md");
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("a manifest change that alters the selected row drops it; one elsewhere keeps it", async () => {
    const p = await mountGuide();
    const f = p.app.vault.getAbstractFileByPath(GUIDE) as any;
    await tap(row(p, "Draft idea"));
    await p.app.vault.modify(f, manifest(p).replace("- Draft idea\n", "- Draft idea\n- Another\n").replace("- [[After]]", "- [[After]]\n- Tail"));
    await settle();
    expect(selectedText(p)).toEqual(["Draft idea"]);
    await p.app.vault.modify(f, manifest(p).replace("- Draft idea\n", "- Renamed idea\n"));
    await settle();
    expect(selectedEls(p)).toHaveLength(0);
    expect(states(p)).toEqual([true, true, false, false, true, true, false, false]); // nothing selected, no page open: the end-of-book actions
  });

  it("a shifted line holding a different row drops it", async () => {
    const p = await mountGuide();
    await tap(sep(p, 1));
    const f = p.app.vault.getAbstractFileByPath(GUIDE) as any;
    await p.app.vault.modify(f, manifest(p).replace("---\n\n- [[Intro]]", "---\n\n- New top\n- [[Intro]]")); // pushes every line below by one
    await settle();
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("a drop (drag and drop) clears it", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    sized(row(p, "Welcome"), 100, 40);
    drag(row(p, "Later"), "dragstart");
    drag(row(p, "Welcome"), "dragover", 102);
    drag(row(p, "Welcome"), "drop", 102);
    await settle();
    expect(manifest(p).indexOf("[Later]")).toBeLessThan(manifest(p).indexOf("[[Intro]]"));
    expect(selectedEls(p)).toHaveLength(0);
  });
});

describe("a hold or a drag does not select", () => {
  it("a hold on a Part (phone) arms it and the lift does not select", async () => {
    setPlatform("phone");
    const p = await mountGuide();
    const part = row(p, "Part Two");
    touch(part, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    const up = touch(part, "touchend");
    await settle();
    expect(up.defaultPrevented).toBe(true); // the browser sends no click after it
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("a touch drag of a stub does not select it", async () => {
    setPlatform("phone");
    const p = await mountGuide();
    const from = row(p, "Draft idea");
    touch(from, "touchstart", 50, 50);
    vi.advanceTimersByTime(500);
    touch(from, "touchmove", 50, 80);
    const up = touch(from, "touchend");
    await settle();
    expect(up.defaultPrevented).toBe(true);
    expect(selectedEls(p)).toHaveLength(0);
  });
});

describe("the toolbar follows the selection", () => {
  const ON = true;
  const OFF = false;
  const cases: [string, (p: Panel) => HTMLElement, boolean[]][] = [
    ["a stub", (p) => row(p, "Draft idea"), [ON, ON, ON, OFF, ON, ON, ON, ON]],
    ["a missing link (it can still be made a plain stub; another --- can follow it)", (p) => row(p, "Ghost"), [ON, ON, ON, ON, ON, ON, ON, ON]],
    ["a Part followed by ---", (p) => row(p, "Part One"), [ON, ON, OFF, OFF, ON, ON, ON, ON]],
    ["the last Part", (p) => row(p, "Part Two"), [ON, ON, OFF, OFF, ON, ON, ON, ON]],
    ["a separator (another may follow it)", (p) => sep(p, 0), [ON, ON, OFF, OFF, ON, ON, ON, ON]],
  ];
  for (const [name, pick, expected] of cases) {
    it(`enables the right buttons for ${name}`, async () => {
      const p = await mountGuide();
      await tap(pick(p));
      expect(states(p)).toEqual(expected);
    });
  }

  it("the Remove tooltip names what goes, and goes back with the selection", async () => {
    const p = await mountGuide();
    const label = () => btn(p, "remove").getAttribute("aria-label");
    expect(label()).toBe("Remove from Bookspace");
    await tap(row(p, "Part Two"));
    expect([label(), btn(p, "remove").getAttribute("title")]).toEqual(["Remove heading", "Remove heading"]);
    await tap(sep(p));
    expect(label()).toBe("Remove separator");
    await tap(row(p, "Draft idea"));
    expect(label()).toBe("Remove from Bookspace");
    expect(btn(p, "create").getAttribute("aria-label")).toBe("Create page");
  });

  it("the selection wins over the open page, which keeps its own highlight", async () => {
    const p = await mountGuide();
    await openPage(p, "Guide/setup.md");
    await tap(row(p, "Part Two"));
    expect(states(p)[2]).toBe(false);
    expect(row(p, "Setup guide").classList.contains("is-active")).toBe(true);
    expect(row(p, "Setup guide").classList.contains("is-selected")).toBe(false);
    expect(row(p, "Part Two").classList.contains("is-selected")).toBe(true);
  });

  it("a read-only book selects but every button stays off", async () => {
    const p = await mountGuide("bookspaceVersion: 2");
    await tap(row(p, "Part Two"));
    expect(selectedText(p)).toEqual(["Part Two"]);
    expect(states(p)).toEqual(Array(8).fill(false));
  });

  it("keeps the filter text and the scroll while it updates", async () => {
    const p = await mountGuide();
    const input = q(p.el, ".bookspaces-filter") as HTMLInputElement;
    input.focus();
    bodyEl(p).scrollTop = 40;
    const list = q(p.el, ".bookspaces-list")!;
    await tap(row(p, "Part Two"));
    expect(q(p.el, ".bookspaces-list")).toBe(list); // not redrawn
    expect(document.activeElement).toBe(input);
    expect(bodyEl(p).scrollTop).toBe(40);
  });
});

describe("toolbar actions on a selected row edit the manifest", () => {
  it("Part: Add stub below… makes the first item under its heading", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    prompt.next = "Lead";
    await clickAndSettle(btn(p, "below"));
    expect(manifest(p)).toMatch(/# Part Two\n\n- Lead\n- \[\[Intro\|Hello alias\]\]/);
    expect(prompt.calls[0][1]).toBe('New stub in "Part Two"');
    expect(selectedText(p)).toEqual(["Part Two"]); // the heading did not move
  });

  it("Part: Create page puts the page first under the heading and opens it", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part One"));
    prompt.next = "Opener";
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p)).toMatch(/# Part One\n\n- \[\[Opener\]\]\n- \[\[Basics\]\]/);
    expect(p.app.workspace.opened.map((f) => f.basename)).toEqual(["Opener"]);
    expect(p.app.vault.getAbstractFileByPath("Guide/Part One/Opener.md")).not.toBeNull();
    p.app.workspace.open(p.app.workspace.opened[0]); // Obsidian fires file-open for the page it opened
    await settle();
    expect(selectedEls(p)).toHaveLength(0); // the new page is open: it is the current row
  });

  it("Part: Insert separator below goes after the whole part; Insert part below… too", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p).trimEnd().endsWith("- [[Intro|Hello alias]]\n\n---")).toBe(true);
    await tap(row(p, "Part One"));
    expect(states(p)[4]).toBe(true); // a --- follows it; the new one goes before that
    prompt.next = "Mid";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p)).toMatch(/- \[Later\]\(\.\/later\.md\)\n\n# Mid\n\n---\n\n- \[\[After\]\]/);
  });

  it("Part: Remove heading removes only the heading", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p)).not.toContain("# Part Two");
    expect(manifest(p)).toContain("- [[Intro|Hello alias]]");
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("Part: a disabled button (Add child stub…) changes nothing", async () => {
    const p = await mountGuide();
    await tap(row(p, "Part Two"));
    const before = manifest(p);
    await clickAndSettle(btn(p, "child"));
    await clickAndSettle(btn(p, "stub"));
    expect(manifest(p)).toBe(before);
  });

  it("Separator: Add stub below… and Create page go first in the next section", async () => {
    const p = await mountGuide();
    await tap(sep(p, 1));
    prompt.next = "Fresh";
    await clickAndSettle(btn(p, "below"));
    expect(manifest(p)).toMatch(/---\n\n- Fresh\n- \[\[After\]\]/);
    expect(prompt.calls[0][1]).toBe("New stub after the separator");
    await tap(sep(p, 1));
    prompt.next = "Pg";
    await clickAndSettle(btn(p, "create"));
    expect(manifest(p)).toMatch(/---\n\n- \[\[Pg\]\]\n- Fresh\n- \[\[After\]\]/);
    expect(p.app.workspace.opened.map((f) => f.basename)).toEqual(["Pg"]);
  });

  it("Separator: Insert part below… goes right after it; Insert separator below is on", async () => {
    const p = await mountGuide();
    await tap(sep(p, 1));
    expect(states(p)[4]).toBe(true);
    prompt.next = "Mid";
    await clickAndSettle(btn(p, "part"));
    expect(manifest(p)).toMatch(/---\n\n# Mid\n\n- \[\[After\]\]/);
  });

  it("Separator: Insert separator below puts a second --- right after it, blank-line separated", async () => {
    const p = await mountGuide();
    await tap(sep(p, 1));
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p)).toMatch(/\n---\n\n---\n\n- \[\[After\]\]/);
    expect(manifest(p)).not.toMatch(/\n\n\n/);
  });

  it("Separator: Remove separator", async () => {
    const p = await mountGuide();
    await tap(sep(p, 1));
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p).split("\n").filter((l) => l === "---")).toHaveLength(3); // two frontmatter fences and one rule left
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("Stub: Create page makes the stub's own page in place, links it and opens it", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    const count = manifest(p).split("\n").length;
    await clickAndSettle(btn(p, "create"));
    expect(prompt.calls).toHaveLength(0); // no title prompt: the stub's title names the page
    expect(manifest(p).split("\n")).toHaveLength(count); // linked in place, no new line
    expect(manifest(p)).toMatch(/- \[\[Draft idea\]\]\n- \[Ghost\]/);
    expect(p.app.vault.getAbstractFileByPath("Guide/Draft idea.md")).not.toBeNull();
    expect(p.app.workspace.opened.map((f) => f.basename)).toEqual(["Draft idea"]);
    expect(selectedEls(p)).toHaveLength(0);
  });

  it("a missing link: Create page makes the page its link points to", async () => {
    const p = await mountGuide();
    await tap(row(p, "Ghost"));
    await clickAndSettle(btn(p, "create"));
    expect(p.app.vault.getAbstractFileByPath("Guide/ghost.md")).not.toBeNull();
    expect(row(p, "Ghost").classList.contains("is-stub-missing")).toBe(false);
  });

  it("Stub: Add stub below…, Add child stub…, Insert separator below and Insert part below… act as on a page", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    prompt.next = "Sib";
    await clickAndSettle(btn(p, "below"));
    expect(manifest(p)).toMatch(/- Draft idea\n- Sib\n/);
    prompt.next = "Kid";
    await clickAndSettle(btn(p, "child"));
    expect(manifest(p)).toMatch(/- Draft idea\n  - Kid\n- Sib/);
    await clickAndSettle(btn(p, "separator"));
    expect(manifest(p)).toMatch(/- Draft idea\n  - Kid\n\n---\n\n- Sib\n/); // after the whole subtree
  });

  it("Stub: Remove from Bookspace", async () => {
    const p = await mountGuide();
    await tap(row(p, "Draft idea"));
    await clickAndSettle(btn(p, "remove"));
    expect(manifest(p)).not.toContain("Draft idea");
  });

  it("with the Bookspaces list shown the toolbar is hidden", async () => {
    const p = await mount(makeVault(), { level: "library" });
    expect(isHidden(q(p.el, ".bookspaces-entry-toolbar"))).toBe(true);
  });
});

describe("More actions on a selection", () => {
  const menuFor = async (p: Panel, el: HTMLElement) => {
    await tap(el);
    Menu.reset();
    await clickAndSettle(btn(p, "more"));
    const fromToolbar = Menu.last!.titles;
    Menu.reset();
    rightClick(el);
    await settle();
    expect(fromToolbar).toEqual(Menu.last!.titles);
    return fromToolbar;
  };

  it("a Part: its own menu", async () => {
    const p = await mountGuide();
    expect(await menuFor(p, row(p, "Part Two"))).toEqual(expect.arrayContaining(["Rename part…", "Remove heading (keeps its pages)"]));
  });

  it("a separator: its own menu", async () => {
    const p = await mountGuide();
    expect(await menuFor(p, sep(p, 1))).toEqual(expect.arrayContaining(["Insert separator above", "Remove separator"]));
  });

  it("a stub: the stub menu", async () => {
    const p = await mountGuide();
    expect(await menuFor(p, row(p, "Draft idea"))).toEqual(expect.arrayContaining(["Create page for this stub", "Link to existing page…"]));
  });
});

describe("selected style", () => {
  const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");

  it("every row kind can carry is-selected and the stylesheet has a rule for each", async () => {
    for (const sel of [".bookspaces-entry.is-selected", ".bookspaces-part.is-selected", ".bookspaces-sep.is-selected"]) {
      expect(css).toContain(sel);
    }
    expect(css).toContain(".bookspaces-sep.is-selected::before");
    expect(css).toContain(".bookspaces-part.is-static");
    const p = await mountGuide();
    for (const el of [row(p, "Draft idea"), row(p, "Part Two"), sep(p)]) {
      await tap(el);
      expect(el.classList.contains("is-selected")).toBe(true);
      const own = ["bookspaces-entry", "bookspaces-part", "bookspaces-sep"].find((c) => el.classList.contains(c))!;
      expect(css).toContain(`.${own}.is-selected`);
    }
  });

  it("differs from the open page's highlight and from hover", () => {
    const rule = /\.bookspaces-sep\.is-selected \{([^}]*)\}/.exec(css)![1];
    expect(rule).toContain("var(--interactive-accent)");
    expect(css).toMatch(/\.bookspaces-entry\.is-active \{[^}]*--text-accent/);
    expect(css).toMatch(/\.bookspaces-part > \.bookspaces-chevron \{[^}]*align-self: stretch/);
  });
});

describe("view shape guard", () => {
  it("the selection methods on BookspaceView are not View internals", () => {
    const INTERNAL = ["open", "close", "load", "unload", "onload", "onunload", "onResize"];
    const names = Object.getOwnPropertyNames(BookspaceView.prototype);
    expect(names).toEqual(expect.arrayContaining(["selectRow", "dropStaleSelection", "dropSelectionFor"]));
    expect(names.filter((n) => INTERNAL.includes(n))).toEqual([]);
  });
});
