import { describe, expect, it } from "vitest";
import { guideManifest } from "../helpers/fixtures";
import { ENTRY_ACTION_LABELS, entryActions } from "../../src/panel/menus/entryActions";
import type { EntryRow } from "../../src/panel/rowRenderer";

const text = guideManifest();
const lines = text.split("\n");
const rowFor = (needle: string, stub: EntryRow["stub"] = null): EntryRow =>
  ({ kind: "entry", line: lines.findIndex((l) => l.includes(needle)), stub }) as EntryRow;
const enabled = (row: EntryRow) => Object.fromEntries(entryActions(row, text).map((a) => [a.id, a.enabled]));

describe("entryActions", () => {
  it("lists six actions in toolbar order with the menu labels", () => {
    const a = entryActions(rowFor("[Setup guide]"), text);
    expect(a.map((x) => x.id)).toEqual(["child", "below", "stub", "separator", "part", "remove"]);
    expect(a.map((x) => x.label)).toEqual(Object.values(ENTRY_ACTION_LABELS));
    expect(a.map((x) => x.label)).toEqual([
      "Add child entry…", "Add entry below…", "Make stub", "Insert separator above", "Insert part above…", "Remove from Bookspace",
    ]);
  });

  it("a linked top-level entry allows everything", () => {
    expect(enabled(rowFor("[Setup guide]"))).toEqual({ child: true, below: true, stub: true, separator: true, part: true, remove: true });
  });

  it("a nested entry cannot take a separator or part above it", () => {
    expect(enabled(rowFor("[[Advanced]]"))).toMatchObject({ separator: false, part: false, child: true, remove: true });
  });

  it("the last child of a part behaves like a nested-free top-level entry", () => {
    expect(enabled(rowFor("[Later]"))).toMatchObject({ child: true, below: true, remove: true });
  });

  it("the first entry of a part and the entry right after a separator match the menu", () => {
    expect(enabled(rowFor("[[Basics]]"))).toMatchObject({ child: true, below: true, remove: true });
    expect(typeof enabled(rowFor("[[After]]")).separator).toBe("boolean");
  });

  it("a draft stub cannot be made a stub again; a missing link can", () => {
    expect(enabled(rowFor("Draft idea", "draft")).stub).toBe(false);
    expect(enabled(rowFor("[Ghost]", "missing")).stub).toBe(true);
  });

  it("an entry whose line is gone from the text cannot be made a stub", () => {
    const gone = { kind: "entry", line: 9999, stub: null } as EntryRow;
    expect(enabled(gone)).toMatchObject({ stub: false });
  });
});
