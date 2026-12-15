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

const IDS = ["create", "below", "child", "stub", "separator", "part", "rename", "move", "remove"];

describe("entryActions", () => {
  it("lists nine actions in toolbar order with the menu labels", () => {
    const a = entryActions(rowFor("[Setup guide]"), text);
    expect(a.map((x) => x.id)).toEqual(IDS);
    expect(a.map((x) => x.label)).toEqual(Object.values(ENTRY_ACTION_LABELS));
    expect(a.map((x) => x.label)).toEqual([
      "Create page", "Add stub below…", "Add child stub…", "Make stub", "Insert separator below", "Insert part below…", "Rename…", "Move part to another Bookspace…", "Remove from Bookspace",
    ]);
  });

  it("a linked top-level entry allows everything", () => {
    expect(enabled({ ...rowFor("[Setup guide]"), path: "Guide/setup.md" } as EntryRow)).toEqual(Object.fromEntries(IDS.map((id) => [id, id !== "move"])));
  });

  it("a nested entry takes a separator and part below its top-level ancestor", () => {
    expect(enabled(rowFor("[[Advanced]]"))).toMatchObject({ separator: true, part: true, create: true, below: true, child: true, remove: true });
  });

  it("a nested entry whose top-level ancestor is followed by a separator: separator and part both allowed", () => {
    const t = "- a\n  - a1\n    - a2\n\n---\n\n- b\n";
    const r = (n: number) => Object.fromEntries(entryActions({ kind: "entry", line: n, stub: null } as never, t).map((a) => [a.id, a.enabled]));
    for (const n of [1, 2]) expect(r(n)).toMatchObject({ separator: true, part: true });
  });

  it("an entry followed by a separator can take another one, and a part", () => {
    expect(enabled(rowFor("[Later]"))).toMatchObject({ separator: true, part: true, child: true, below: true, remove: true });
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
  const NEEDS_ENTRY = { child: false, stub: false, rename: false, move: false, remove: false };

  it("create, add below, separator and part stay on; child, stub and remove go off", () => {
    expect(none(text)).toEqual({ ...ALWAYS, ...NEEDS_ENTRY });
  });

  it("the same in an empty book", () => {
    expect(none("---\nbookspaceVersion: 1\n---\n")).toEqual({ ...ALWAYS, ...NEEDS_ENTRY });
  });

  it("a read-only book disables all nine, with or without an entry", () => {
    expect(Object.values(none(text, false))).toEqual(Array(9).fill(false));
    expect(entryActions(rowFor("[Setup guide]"), text, false).every((a) => !a.enabled)).toBe(true);
  });
});

describe("fixed icons", () => {
  const ALLOWED = ["file-plus", "plus", "corner-down-right", "square-dashed", "separator-horizontal", "heading", "pencil", "folder-input", "trash-2"];

  it("each action has exactly one icon id, from the fixed list", () => {
    expect(Object.keys(ENTRY_ACTION_ICONS)).toEqual(IDS);
    expect(Object.values(ENTRY_ACTION_ICONS)).toEqual(ALLOWED);
    expect(new Set(Object.values(ENTRY_ACTION_ICONS)).size).toBe(9);
  });

  it("no per-device fallback logic remains in the toolbar or the action list", () => {
    for (const f of ["src/panel/entryToolbar.ts", "src/panel/menus/entryActions.ts"]) {
      const code = readFileSync(resolve(__dirname, "../..", f), "utf8");
      expect(code).not.toMatch(/getIconIds|pickIcon|fallback/i);
    }
  });
});

describe("entryActions for each kind of current row", () => {
  const line = (needle: string) => lines.findIndex((l) => l === needle);
  const partRow = (title: string) => ({ kind: "part", line: line(`# ${title}`), title }) as never;
  const sepRow = (n = 0) => ({ kind: "separator", line: lines.map((l, i) => (l === "---" && i > lines.indexOf("---", 1) ? i : -1)).filter((i) => i >= 0)[n] }) as never;
  const on = (row: never) => entryActions(row, text).filter((a) => a.enabled).map((a) => a.id);
  const label = (row: never, id: string) => entryActions(row, text).find((a) => a.id === id)!.label;

  it("a stub: everything a page has, Make stub off only for a draft stub", () => {
    expect(on(rowFor("Draft idea", "draft") as never)).toEqual(["create", "below", "child", "separator", "part", "rename", "remove"]);
    expect(label(rowFor("Draft idea", "draft") as never, "remove")).toBe("Remove from Bookspace");
  });

  it("a part followed by a separator: a separator and a part are both allowed; no child, no Make stub", () => {
    const row = partRow("Part One"); // `---` follows its items
    expect(on(row)).toEqual(["create", "below", "separator", "part", "rename", "remove"]);
    expect(label(row, "remove")).toBe("Remove heading");
  });

  it("a part followed by a part, and the last part, take a separator and a part", () => {
    const t = "# A\n\n- a\n\n# B\n\n- b\n";
    const ids = (n: number) => entryActions({ kind: "part", line: n, title: "x" } as never, t).filter((a) => a.enabled).map((a) => a.id);
    expect(ids(0)).toEqual(["create", "below", "separator", "part", "rename", "remove"]);
    expect(ids(4)).toEqual(["create", "below", "separator", "part", "rename", "remove"]);
  });

  it("a separator: another separator, a part, a stub, a page; Remove separator; no child, no Make stub", () => {
    const row = sepRow(0);
    expect(on(row)).toEqual(["create", "below", "separator", "part", "remove"]);
    expect(label(row, "remove")).toBe("Remove separator");
  });

  it("only the Remove label changes by kind; Rename says part on a part; the other labels and all icons stay", () => {
    for (const row of [partRow("Part One"), sepRow()]) {
      const a = entryActions(row, text);
      expect(a.filter((x) => x.id !== "remove" && x.id !== "rename" && x.id !== "move").map((x) => x.label)).toEqual(Object.values(ENTRY_ACTION_LABELS).slice(0, 6));
    }
  });

  it("a stale line (not a part or separator in the text) disables the inserts", () => {
    const gone = { kind: "part", line: 9999, title: "x" } as never;
    expect(on(gone)).toEqual(["create", "below", "rename", "remove"]);
  });

  it("rename: on for a part, a plain stub and a page; off for a separator, a missing link and no row", () => {
    const r = (row: never) => entryActions(row, text).find((a) => a.id === "rename")!;
    expect(r(partRow("Part One")).enabled).toBe(true);
    expect(r(partRow("Part One")).label).toBe("Rename part…");
    expect(r(rowFor("Draft idea", "draft") as never).enabled).toBe(true);
    expect(r({ ...rowFor("[Setup guide]"), path: "Guide/setup.md" } as never).enabled).toBe(true);
    expect(r({ ...rowFor("[Setup guide]"), path: "Guide/setup.md" } as never).label).toBe("Rename…");
    expect(r(sepRow()).enabled).toBe(false);
    expect(r(rowFor("[Ghost]", "missing") as never).enabled).toBe(false);
    expect(entryActions(null, text).find((a) => a.id === "rename")!.enabled).toBe(false);
  });

  it("a read-only book disables all for a part and a separator", () => {
    for (const row of [partRow("Part One"), sepRow()]) expect(entryActions(row, text, false).every((a) => !a.enabled)).toBe(true);
  });

  it("move: on only for a part heading, and only when another writable Bookspace exists", () => {
    const m = (row: never, writable = true, canMove = true) => entryActions(row, text, writable, canMove).find((a) => a.id === "move")!;
    expect(m(partRow("Part One")).enabled).toBe(true);
    expect(m(partRow("Part One")).label).toBe("Move part to another Bookspace…");
    expect(m(partRow("Part One"), true, false).enabled).toBe(false);
    expect(m(partRow("Part One"), false).enabled).toBe(false);
    expect(m(sepRow()).enabled).toBe(false);
    expect(m({ ...rowFor("[Setup guide]"), path: "Guide/setup.md" } as never).enabled).toBe(false);
    expect(m(rowFor("Draft idea", "draft") as never).enabled).toBe(false);
    expect(m(rowFor("[Ghost]", "missing") as never).enabled).toBe(false);
    expect(entryActions(null, text, true, true).find((a) => a.id === "move")!.enabled).toBe(false);
  });
});
