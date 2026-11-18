import { describe, expect, it } from "vitest";
import { buildRows, type CollapseMode, type Resolver, type Row } from "../../../src/core/model";
import { parseBookspace } from "../../../src/core/parser";
import { expandCollapseEntries } from "../../../src/panel/menus/optionsMenu";
import { DEFAULT_OPTIONS } from "../../../src/core/options";
import { loadToggleState, saveToggleState, type DeviceStorage } from "../../../src/vault/deviceState";

const resolver: Resolver = { resolve: () => null };
// Includes a retired bookspaceExpand line: old books still contain it.
const book = parseBookspace(`---
bookspaceCollapsible: true
bookspaceExpand: 2
---
- Top
  - Mid
    - Deep
  - Leaf
---
# Part A
- A1
  - A1a
- Leaf2
# Part B
- B1
`);
const rows = (mode: CollapseMode, toggled: Set<string>, extra: object = {}): Row[] =>
  buildRows(book, resolver, { mode, toggled, filter: "", activePath: null, ...extra });
const names = (rs: Row[]) => rs.map((r) => (r.kind === "separator" ? "---" : r.title));
const keyOf = (rs: Row[], title: string) => (rs.find((r) => r.kind !== "separator" && r.title === title) as any).key;

function fakeStore(): DeviceStorage {
  const data: Record<string, unknown> = {};
  return { loadLocalStorage: (k) => data[k] ?? null, saveLocalStorage: (k, v) => void (data[k] = v) };
}

describe("collapse mode", () => {
  it("expanded shows everything; collapsed shows only top-level nodes", () => {
    expect(names(rows("expanded", new Set()))).toEqual([
      "Top", "Mid", "Deep", "Leaf", "---", "Part A", "A1", "A1a", "Leaf2", "Part B", "B1",
    ]);
    expect(names(rows("collapsed", new Set()))).toEqual(["Top", "---", "Part A", "Part B"]);
  });

  it("a hand toggle after Collapse all opens just that node", () => {
    const toggled = new Set([keyOf(rows("collapsed", new Set()), "Top")]);
    expect(names(rows("collapsed", toggled))).toEqual(["Top", "Mid", "Leaf", "---", "Part A", "Part B"]);
  });

  it("Expand all after hand toggles is exactly everything expanded", () => {
    const before = rows("expanded", new Set());
    let toggled = new Set([keyOf(before, "Mid"), keyOf(before, "Part B")]);
    expect(names(rows("expanded", toggled)).length).toBeLessThan(before.length);
    toggled = new Set(); // what setAll does: mode + no flips
    expect(rows("expanded", toggled)).toEqual(before);
  });

  it("Collapse all stays collapsed while the active page is inside a branch (no reveal)", () => {
    const rs = rows("collapsed", new Set(), { activePath: "x.md" });
    expect(names(rs)).toEqual(["Top", "---", "Part A", "Part B"]);
  });

  it("mode and flips survive a simulated reload", () => {
    const store = fakeStore();
    const toggled = new Set([keyOf(rows("collapsed", new Set()), "Part A")]);
    saveToggleState(store, "Book", { mode: "collapsed", toggled });
    const back = loadToggleState(store, "Book"); // new view, same device storage
    expect(back.mode).toBe("collapsed");
    expect(rows(back.mode, back.toggled)).toEqual(rows("collapsed", toggled));
    expect(names(rows(back.mode, back.toggled))).toContain("A1");
  });
});

describe("expandCollapseEntries", () => {
  const titles = (collapsible: boolean) =>
    expandCollapseEntries({ ...DEFAULT_OPTIONS, collapsible }, () => {}).map((e) => (e === "separator" ? "---" : e.title));
  it("appears only when the book is collapsible", () => {
    expect(titles(true)).toEqual(["Expand all", "Collapse all"]);
    expect(titles(false)).toEqual([]);
  });
  it("calls back with the target", () => {
    const got: string[] = [];
    for (const e of expandCollapseEntries({ ...DEFAULT_OPTIONS, collapsible: true }, (t) => got.push(t))) {
      if (e !== "separator") e.onClick();
    }
    expect(got).toEqual(["expanded", "collapsed"]);
  });
});
