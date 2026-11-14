import { describe, expect, it } from "vitest";
import { optionMenuEntries } from "../src/optionsMenu";
import { OPTION_SCHEMA, DEFAULT_OPTIONS, toOptions, type Options } from "../src/options";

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
  it("has toggles, then expand choices, then new-page choices, separated by rules", () => {
    expect(items(build(opts()).entries)).toEqual([
      "[ ] Collapsible branches",
      "[ ] Numbered chapters",
      "[x] Show unsorted pages",
      "---",
      "[x] Start fully expanded",
      "[ ] Start at 1 level",
      "[ ] Start at 2 levels",
      "[ ] Start at 3 levels",
      "---",
      "[x] New pages go next to the parent",
      "[ ] New pages go in the book root",
      "[ ] Ask where new pages go",
    ]);
  });

  it("checks reflect the current options", () => {
    const o = opts({ collapsible: true, numbered: true, unsorted: "hide", expand: 2, newPages: "ask" });
    expect(items(build(o).entries)).toEqual([
      "[x] Collapsible branches",
      "[x] Numbered chapters",
      "[ ] Show unsorted pages",
      "---",
      "[ ] Start fully expanded",
      "[ ] Start at 1 level",
      "[x] Start at 2 levels",
      "[ ] Start at 3 levels",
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
    click("Start at 3 levels");
    click("Start fully expanded");
    click("Ask where new pages go");
    expect(clicks).toEqual([
      { syllabusCollapsible: true },
      { syllabusNumbered: true },
      { syllabusUnsorted: "hide" },
      { syllabusExpand: 3 },
      { syllabusExpand: "all" },
      { syllabusNewPages: "ask" },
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
