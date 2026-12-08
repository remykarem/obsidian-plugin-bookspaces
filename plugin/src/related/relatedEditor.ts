// The Related pages block in the editing view (Live Preview and Source): a CodeMirror 6 block widget decoration at the end
// of the document. Decorations only: nothing is written to the note. A block widget must come from a state field (a
// view plugin may not provide block decorations).

import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import type { RelatedUi } from "./relatedUi";

/** Dispatch to make every editor look again (the model changed). */
export const refreshRelated = StateEffect.define<null>();

export interface EditorDeps {
  ui: Pick<RelatedUi, "render" | "stamp" | "snapshot">;
  /** The path of the page the state shows; undefined for none. */
  pathFor(state: EditorState): string | undefined;
}

export const HOST_CLASS = "bookspaces-related-host";

class RelatedWidget extends WidgetType {
  constructor(private ui: EditorDeps["ui"], private path: string, private stamp: string) {
    super();
  }
  eq(o: RelatedWidget): boolean {
    return o.path === this.path && o.stamp === this.stamp;
  }
  toDOM(): HTMLElement {
    const host = document.createElement("div");
    host.className = HOST_CLASS;
    this.ui.render(host, this.path);
    return host;
  }
  ignoreEvent(): boolean {
    return true; // the block handles its own clicks and keys
  }
}

function build(state: EditorState, deps: EditorDeps): DecorationSet {
  const path = deps.pathFor(state);
  if (!path) return Decoration.none;
  if (deps.ui.snapshot(path).kind === "hidden") return Decoration.none;
  const stamp = deps.ui.stamp(path);
  return Decoration.set([Decoration.widget({ widget: new RelatedWidget(deps.ui, path, stamp), block: true, side: 1 }).range(state.doc.length)]);
}

/** The CodeMirror extension; register it with `registerEditorExtension`. */
export function relatedEditorExtension(deps: EditorDeps): Extension {
  return StateField.define<DecorationSet>({
    create: (state) => build(state, deps),
    update: (value, tr) => (tr.docChanged || value === Decoration.none || tr.effects.some((e) => e.is(refreshRelated)) ? build(tr.state, deps) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
}
