import { describe, expect, it } from "vitest";
import { optionMenuEntries } from "../../../src/panel/menus/optionsMenu";
import { OPTION_SCHEMA, DEFAULT_OPTIONS, toOptions, type Options } from "../../../src/core/options";

const opts = (over: Partial<Options> = {}): Options => ({ ...DEFAULT_OPTIONS, ...over });

type Click = Record<string, string | number | boolean>;
function build(o: Options) {
  const clicks: Click[] = [];
  const entries = optionMenuEntries(o, (values) => () => void clicks.push(values));
  return { entries, clicks };
}
const items = (entries: ReturnType<typeof build>["entries"]) =>
  entries.map((e) => (e === "separator" ? "---" : `${e.checked ? "[x]" : "[ ]"} ${e.title}`));

describe("gear menu generated from OPTION_SCHEMA", () => {
  it("has toggles, then new-page choices, and no expand choices, separated by rules", () => {
    expect(items(build(opts()).entries)).toEqual([
      "[ ] Collapsible branches",
      "[ ] Numbered chapters",
      "[x] Show unsorted pages",
      "[x] Show glossary",
      "[x] Show tags",
      "[x] Show quotes",
      "[x] Show concepts",
      "[x] Show related pages",
      "[x] Show relations",
      "[ ] Show reading progress",
      "---",
      "[ ] Tags display: Page title",
      "[x] Tags display: Deep title",
      "---",
      "[x] New pages go next to the parent",
      "[ ] New pages go in the book root",
      "[ ] Ask where new pages go",
    ]);
  });

  it("checks reflect the current options", () => {
    const o = opts({ collapsible: true, numbered: true, unsorted: "hide", newPages: "ask" });
    expect(items(build(o).entries)).toEqual([
      "[x] Collapsible branches",
      "[x] Numbered chapters",
      "[ ] Show unsorted pages",
      "[x] Show glossary",
      "[x] Show tags",
      "[x] Show quotes",
      "[x] Show concepts",
      "[x] Show related pages",
      "[x] Show relations",
      "[ ] Show reading progress",
      "---",
      "[ ] Tags display: Page title",
      "[x] Tags display: Deep title",
      "---",
      "[ ] New pages go next to the parent",
      "[ ] New pages go in the book root",
      "[x] Ask where new pages go",
    ]);
  });

  it("clicking writes the right frontmatter key and value", () => {
    const { entries, clicks } = build(opts({ unsorted: "show" }));
    const click = (title: string) => {
      const e = entries.find((x) => x !== "separator" && x.title === title);
      if (!e || e === "separator") throw new Error(title);
      e.onClick();
    };
    click("Collapsible branches");
    click("Numbered chapters");
    click("Show unsorted pages");
    click("Show glossary");
    click("Show tags");
    click("Show quotes");
    click("Show concepts");
    click("Show reading progress");
    click("Tags display: Deep title");
    click("Ask where new pages go");
    expect(clicks).toEqual([
      { bookspaceCollapsible: true },
      { bookspaceNumbered: true },
      { bookspaceUnsorted: "hide" },
      { bookspaceGlossary: false },
      { bookspaceTags: false },
      { bookspaceQuotes: false },
      { bookspaceConcepts: false },
      { bookspaceProgress: true },
      { bookspaceTagsDisplay: "deep" },
      { bookspaceNewPages: "ask" },
    ]);
  });

  it("every value the menu can write is accepted by the parser's validation", () => {
    const { entries } = build(opts());
    const written: Click[] = [];
    const all = optionMenuEntries(opts(), (values) => () => void written.push(values));
    for (const e of all) if (e !== "separator") e.onClick();
    // also the opposite toggles
    for (const e of optionMenuEntries(opts({ collapsible: true, numbered: true, unsorted: "hide" }), (v) => () => void written.push(v))) {
      if (e !== "separator") e.onClick();
    }
    expect(entries.length).toBeGreaterThan(0);
    for (const values of written) {
      const warnings: string[] = [];
      toOptions(values, warnings);
      expect(warnings).toEqual([]);
    }
  });

  it("every option with a menu entry maps to a real field", () => {
    for (const s of OPTION_SCHEMA.filter((x) => x.menu)) expect(s.field in DEFAULT_OPTIONS).toBe(true);
  });
});
