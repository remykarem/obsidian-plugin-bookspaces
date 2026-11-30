import { describe, expect, it } from "vitest";
import { guideManifest } from "../helpers/fixtures";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ENTRY_ACTION_ICONS, ENTRY_ACTION_LABELS, entryActions } from "../../src/panel/menus/entryActions";
import type { EntryRow } from "../../src/panel/rowRenderer";

const text = guideManifest();
const lines = text.split("\n");
const rowFor = (needle: string, stub: EntryRow["stub"] = null): EntryRow =>
  ({ kind: "entry", line: lines.findIndex((l) => l.includes(needle)), stub }) as EntryRow;
const enabled = (row: EntryRow) => Object.fromEntries(entryActions(row, text).map((a) => [a.id, a.enabled]));

const IDS = ["create", "below", "child", "stub", "separator", "part", "remove"];

describe("entryActions", () => {
  it("lists seven actions in toolbar order with the menu labels", () => {
    const a = entryActions(rowFor("[Setup guide]"), text);
    expect(a.map((x) => x.id)).toEqual(IDS);
    expect(a.map((x) => x.label)).toEqual(Object.values(ENTRY_ACTION_LABELS));
    expect(a.map((x) => x.label)).toEqual([
      "Create page", "Add stub below…", "Add child stub…", "Make stub", "Insert separator below", "Insert part below…", "Remove from Bookspace",
    ]);
  });

  it("a linked top-level entry allows everything", () => {
    expect(enabled(rowFor("[Setup guide]"))).toEqual(Object.fromEntries(IDS.map((id) => [id, true])));
  });

  it("a nested entry cannot take a separator or part below it", () => {
    expect(enabled(rowFor("[[Advanced]]"))).toMatchObject({ separator: false, part: false, create: true, below: true, child: true, remove: true });
  });

  it("an entry followed by a separator cannot take another one, but can take a part", () => {
    expect(enabled(rowFor("[Later]"))).toMatchObject({ separator: false, part: true, child: true, below: true, remove: true });
  });

  it("the first entry of a part and the entry right after a separator match the menu", () => {
    expect(enabled(rowFor("[[Basics]]"))).toMatchObject({ child: true, below: true, remove: true });
    expect(enabled(rowFor("[[After]]"))).toMatchObject({ separator: true, part: true });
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

describe("entryActions without a current entry", () => {
  const none = (t: string, writable = true) => Object.fromEntries(entryActions(null, t, writable).map((a) => [a.id, a.enabled]));
  const ALWAYS = { create: true, below: true, separator: true, part: true };
  const NEEDS_ENTRY = { child: false, stub: false, remove: false };

  it("create, add below, separator and part stay on; child, stub and remove go off", () => {
    expect(none(text)).toEqual({ ...ALWAYS, ...NEEDS_ENTRY });
  });

  it("the same in an empty book", () => {
    expect(none("---\nbookspaceVersion: 1\n---\n")).toEqual({ ...ALWAYS, ...NEEDS_ENTRY });
  });

  it("a read-only book disables all seven, with or without an entry", () => {
    expect(Object.values(none(text, false))).toEqual(Array(7).fill(false));
    expect(entryActions(rowFor("[Setup guide]"), text, false).every((a) => !a.enabled)).toBe(true);
  });
});

describe("fixed icons", () => {
  const ALLOWED = ["file-plus", "plus", "corner-down-right", "square-dashed", "separator-horizontal", "heading", "trash-2"];

  it("each action has exactly one icon id, from the fixed list", () => {
    expect(Object.keys(ENTRY_ACTION_ICONS)).toEqual(IDS);
    expect(Object.values(ENTRY_ACTION_ICONS)).toEqual(ALLOWED);
    expect(new Set(Object.values(ENTRY_ACTION_ICONS)).size).toBe(7);
  });

  it("no per-device fallback logic remains in the toolbar or the action list", () => {
    for (const f of ["src/panel/entryToolbar.ts", "src/panel/menus/entryActions.ts"]) {
      const code = readFileSync(resolve(__dirname, "../..", f), "utf8");
      expect(code).not.toMatch(/getIconIds|pickIcon|fallback/i);
    }
  });
});
