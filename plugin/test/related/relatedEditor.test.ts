// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { refreshRelated, relatedEditorExtension } from "../../src/related/relatedEditor";
import { renderRelatedBlock } from "../../src/related/relatedBlock";
import type { RelatedSnapshot } from "../../src/related/relatedTypes";

function mount(doc: string, over: { path?: string | undefined } = { path: "B/a.md" }) {
  const live = { snap: { kind: "ready", rows: [{ path: "B/x.md", title: "X", shared: ["cache"], linked: true }] } as RelatedSnapshot, path: over.path as string | undefined, collapsed: false };
  const renders = vi.fn();
  const ui = {
    snapshot: () => live.snap,
    stamp: () => JSON.stringify([live.snap, live.collapsed]),
    render: (host: HTMLElement) => (renders(), renderRelatedBlock(host, live.snap, { collapsed: live.collapsed, showScore: true, toggle() {}, open() {} })),
  };
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const view = new EditorView({ parent, state: EditorState.create({ doc, extensions: [markdown(), relatedEditorExtension({ ui, pathFor: () => live.path })] }) });
  const hosts = () => view.dom.querySelectorAll(".bookspaces-related-host");
  return { view, live, renders, hosts };
}

describe("editor block", () => {
  it("is one block widget after the last line of the note, with the heading and rows, and does not touch the text", () => {
    const e = mount("# T\n\nbody\n");
    expect(e.hosts()).toHaveLength(1);
    expect(e.hosts()[0].querySelector(".bookspaces-related-title")!.textContent).toBe("Related pages");
    expect(e.hosts()[0].querySelector(".bookspaces-related-link")!.textContent).toBe("X");
    expect(e.view.state.doc.toString()).toBe("# T\n\nbody\n");
    const content = e.view.dom.querySelector(".cm-content")!;
    expect(content.lastElementChild!.contains(e.hosts()[0])).toBe(true); // the end of the content, after the last line
  });
  it("shows nothing for a page that has no block (hidden snapshot, no path)", () => {
    const e = mount("x");
    e.live.snap = { kind: "hidden" };
    e.view.dispatch({ effects: refreshRelated.of(null) });
    expect(e.hosts()).toHaveLength(0);
    const none = mount("x", { path: undefined });
    expect(none.hosts()).toHaveLength(0);
  });
  it("redraws on the refresh effect, only once per change, and stays single while typing", () => {
    const e = mount("a");
    const n = e.renders.mock.calls.length;
    e.view.dispatch({ effects: refreshRelated.of(null) }); // same stamp: the widget is kept, not redrawn
    expect(e.renders.mock.calls.length).toBe(n);
    e.live.snap = { kind: "indexing", done: 3, total: 9 };
    e.view.dispatch({ effects: refreshRelated.of(null) });
    expect(e.hosts()).toHaveLength(1);
    expect(e.hosts()[0].querySelector(".bookspaces-related-note")!.textContent).toBe("Indexing 3 / 9 pages…");
    e.view.dispatch({ changes: { from: 1, insert: "bcd" } });
    expect(e.hosts()).toHaveLength(1);
    expect(e.view.state.doc.toString()).toBe("abcd");
  });
  it("picks up a path that appears after the editor was created (the file info arrives late)", () => {
    const e = mount("x", { path: undefined });
    expect(e.hosts()).toHaveLength(0);
    e.live.path = "B/a.md";
    e.view.dispatch({ selection: { anchor: 0 } });
    expect(e.hosts()).toHaveLength(1);
  });
});
