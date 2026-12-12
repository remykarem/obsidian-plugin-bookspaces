// @vitest-environment happy-dom
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildTermList } from "../../src/core/relatedTerms";
import { relationsCursorExtension } from "../../src/relations/relationsCursor";
import { TERM_MARK_CLASS, termAtEditor, termAtLine, termOfMark } from "../../src/relations/relationsFollow";
import { TERM_CLASS } from "../../src/termMarks/termIcon";
import { resetWorld, settle } from "../helpers/panel";

beforeEach(() => resetWorld());

const list = buildTermList([{ term: "queue" }, { term: "line", aliasOf: "queue" }, { term: "deque" }]);

describe("the term mark class", () => {
  it("is the one the term marks put on a term", () => {
    expect(TERM_MARK_CLASS).toBe(TERM_CLASS);
  });
});

describe("termAtLine and termAtEditor", () => {
  it("find the term, or null without a list or a term", () => {
    expect(termAtLine("a **queue**", 6, list)).toBe("queue");
    expect(termAtLine("a line", 4, list)).toBe("queue");
    expect(termAtLine("a queue", 3, null)).toBeNull();
    const editor = { getCursor: () => ({ line: 1, ch: 3 }), getLine: (n: number) => ["x", "a deque!"][n] };
    expect(termAtEditor(editor as never, list)).toBe("deque");
    expect(termAtEditor(editor as never, null)).toBeNull();
  });
});

describe("termOfMark (a click in reading view)", () => {
  it("resolves the text of a term mark, plural and alias tolerant, and ignores other elements", () => {
    document.body.innerHTML = `<p><span class="${TERM_CLASS}">Queues</span> and <span class="${TERM_CLASS}">line</span> and <b>queue</b></p>`;
    const marks = document.querySelectorAll("span");
    expect(termOfMark(marks[0], list)).toBe("queue");
    expect(termOfMark(marks[1], list)).toBe("queue");
    expect(termOfMark(document.querySelector("b"), list)).toBeNull();
    expect(termOfMark(marks[0], null)).toBeNull();
    expect(termOfMark(null, list)).toBeNull();
  });
});

describe("the editor cursor listener", () => {
  function mount(doc: string, wanted = true) {
    const seen: [string | undefined, string, number][] = [];
    const ext = relationsCursorExtension({ pathFor: () => "B/a.md", wanted: () => wanted, onCursor: (p, l, c) => seen.push([p, l, c]) }, 50);
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const view = new EditorView({ parent, state: EditorState.create({ doc, extensions: [markdown(), ext.extension] }) });
    return { view, seen, ext };
  }

  it("reports the line and column of the cursor head once it rests (debounced)", async () => {
    const e = mount("one\nuse a **queue** here\nthree");
    e.view.dispatch({ selection: { anchor: 10 } });
    e.view.dispatch({ selection: { anchor: 12 } });
    expect(e.seen).toEqual([]);
    await settle(100);
    expect(e.seen).toEqual([["B/a.md", "use a **queue** here", 8]]);
  });
  it("a selection reports its head", async () => {
    const e = mount("abc queue def");
    e.view.dispatch({ selection: { anchor: 4, head: 9 } });
    await settle(100);
    expect(e.seen).toEqual([["B/a.md", "abc queue def", 9]]);
  });
  it("does nothing while no Relations view is open, and ignores edits that do not move the selection", async () => {
    const off = mount("abc", false);
    off.view.dispatch({ selection: { anchor: 2 } });
    await settle(100);
    expect(off.seen).toEqual([]);
    const on = mount("abc");
    await settle(100);
    expect(on.seen).toEqual([]);
  });
  it("cancel drops a pending report", async () => {
    const e = mount("abc queue");
    e.view.dispatch({ selection: { anchor: 5 } });
    e.ext.cancel();
    await settle(100);
    expect(e.seen).toEqual([]);
  });
});

describe("shape guard", () => {
  it("members of the Obsidian classes in relations/ are prefixed, never the reserved names", () => {
    const text = readFileSync(resolve(__dirname, "../../src/relations/relationsView.ts"), "utf8");
    const body = text.slice(text.indexOf("export class RelationsView"), text.indexOf("\ninterface Ctx"));
    const RESERVED = ["open", "close", "load", "unload", "onload", "onunload", "onResize", "file", "source", "scope", "app"];
    const own = [...body.matchAll(/^  (?:private |public |protected |readonly )*(?:async )?(?:get )?([A-Za-z_]\w*)\s*(?:\(|[:=!])/gm)].map((m) => m[1]);
    expect(own.filter((n) => RESERVED.includes(n))).toEqual([]);
    expect(own.filter((n) => !/^(rl|get|set|on)/.test(n) && n !== "constructor")).toEqual([]);
  });
});
