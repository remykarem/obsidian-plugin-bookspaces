import type { App } from "obsidian";
import { bookLabel, type LoadedBook } from "../vault/books";
import { subtreeLines } from "./gestures/dragDrop";
import type { DragWiring } from "./gestures/dragWiring";
import { coveredByListedDatabase } from "../core/databaseFolders";
import { owningRoot } from "../core/bookRoots";
import { buildRowNotes } from "../core/rowNotes";
import { buildRows, referencedPaths, type RowNotes, type Resolver, type Row, type ViewState } from "../core/model";
import { renderRow, renderUnsorted, type RowHost } from "./rowRenderer";
import { unsortedRows } from "./unsortedRows";
import { MANIFEST_NAME, bookDatabaseFolders, makeDisplayTitle, makeResolver } from "../vault/vaultIndex";
import { renderBanners } from "./bookChrome";
import type { GlossaryPanel } from "../glossary";
import type { TagsPanel } from "../tags";
import type { QuotesPanel } from "../quotes";
import type { ConceptsPanel } from "../concepts";
import { renderProgressBar } from "./progressBar";
import { applyHeaderMode, type HeaderEls } from "./viewHeader";

/** Everything the Book renderer reads; the view owns the state and passes it in. */
export interface BookRenderIn {
  app: App;
  loaded: LoadedBook;
  books: LoadedBook[];
  state: ViewState;
  header: HeaderEls;
  body: HTMLElement;
  drag: DragWiring;
  rowHost: RowHost;
  glossary: GlossaryPanel;
  tags: TagsPanel;
  quotes: QuotesPanel;
  concepts: ConceptsPanel;
  /** Scroll the active row into view (otherwise the old scroll position is kept). */
  scrollActive: boolean;
}

const toggledKey = (toggled: Set<string>) => [...toggled].sort().join("\n");

/**
 * Draw one book. Returns true when revealing the active page changed `state.toggled`
 * (the caller then saves it).
 */
export function renderBook(i: BookRenderIn): boolean {
  const { app, loaded, state, body } = i;
  const { manifest, book } = loaded;
  applyHeaderMode(i.header, {
    title: bookLabel(app, loaded),
    showBack: true,
    showGear: true,
    showTreeActions: book.options.collapsible,
    showToolbar: true,
    placeholder: "Filter…",
  });
  const before = state.reveal ? toggledKey(state.toggled) : "";
  const resolver = makeResolver(app, manifest);
  const rows = buildRows(book, resolver, state, makeDisplayTitle(app, manifest), makeRowNotes(i, resolver));
  const changed = !!state.reveal && toggledKey(state.toggled) !== before;
  const keepScroll = body.scrollTop;
  body.empty();

  renderBanners(body, loaded);
  if (book.options.progress) renderProgressBar(body, app, loaded.root, book, resolver);
  const g = i.glossary.show(loaded, i.books, state.filter);
  const t = i.tags.show(loaded, state.filter);
  const qt = i.quotes.show(loaded, state.filter);
  const cn = i.concepts.show(loaded, state.filter);
  const activeEl = renderList(i, rows, g.visible || t.visible || qt.visible || cn.visible);
  const endsInRule = rows[rows.length - 1]?.kind === "separator";
  i.glossary.render(body, loaded.root, g, !endsInRule);
  i.tags.render(body, loaded.root, t, !endsInRule && !g.visible);
  i.quotes.render(body, loaded.root, qt, !endsInRule && !g.visible && !t.visible);
  i.concepts.render(body, loaded.root, cn, !endsInRule && !g.visible && !t.visible && !qt.visible);
  if (book.options.unsorted === "show" && !state.filter) renderUnsortedGroup(i);

  if (i.scrollActive && activeEl) activeEl.scrollIntoView({ block: "nearest" });
  else body.scrollTop = keepScroll;
  return changed;
}

/**
 * Per render: the database folders, the listed paths and the book roots are gathered once, then
 * asked per row. A database failure only drops the database note (the marker is optional: never
 * lose the book over it; Unsorted reports the error).
 */
function makeRowNotes(i: BookRenderIn, resolver: Resolver): RowNotes {
  const { root, book } = i.loaded;
  const roots = i.books.map((b) => b.root);
  const titles = new Map(i.books.map((b) => [b.root, bookLabel(i.app, b)]));
  let dbs = new Map<string, string>();
  try {
    dbs = bookDatabaseFolders(i.app, root, roots, book.options.exclude);
  } catch {
    // no database notes
  }
  const listed = dbs.size ? referencedPaths(book, resolver) : new Set<string>();
  return (r) =>
    buildRowNotes(
      !r.ext && dbs.size ? coveredByListedDatabase(r.path, dbs, listed, root) : null,
      owningRoot(roots, r.path),
      root,
      (o) => titles.get(o) ?? null,
    );
}

function renderList(i: BookRenderIn, rows: Row[], hasGlossary: boolean): HTMLElement | null {
  i.drag.reset();
  i.body.toggleClass("bookspaces-flat", !i.loaded.book.options.collapsible);
  const list = i.body.createDiv({ cls: "bookspaces-list" });
  let activeEl: HTMLElement | null = null;
  rows.forEach((row, n) => {
    const blocked = row.kind === "entry" ? subtreeLines(rows, n) : undefined;
    const el = renderRow(list, row, i.loaded.manifest, i.rowHost, blocked);
    if (row.kind === "entry" && row.active && !activeEl) activeEl = el;
  });
  if (!rows.length && i.state.filter && !hasGlossary) list.createDiv({ cls: "bookspaces-hint", text: "No matches." });
  return activeEl;
}

function renderUnsortedGroup(i: BookRenderIn): void {
  let rows: ReturnType<typeof unsortedRows>;
  try {
    rows = unsortedRows(i.app, i.loaded, i.books.map((b) => b.root));
  } catch (err) {
    console.error(`Bookspaces: couldn't list unsorted pages for "${i.loaded.root}"`, err);
    i.body.createDiv({ cls: "bookspaces-hint", text: "Couldn't list unsorted pages." });
    return;
  }
  if (rows.length) renderUnsorted(i.body, rows, i.app.workspace.getActiveFile(), i.rowHost);
}

/** "Indexing…" placeholder, shown until Obsidian has resolved the vault's links. */
export function renderIndexing(body: HTMLElement): void {
  body.empty();
  body.createDiv({ cls: "bookspaces-hint", text: "Indexing…" });
}

/** Show "Indexing…" and, if Obsidian never reports the vault as resolved, give up waiting after 3 s. */
export function waitForIndex(body: HTMLElement, isReady: () => boolean, giveUp: () => void): void {
  renderIndexing(body);
  window.setTimeout(() => !isReady() && giveUp(), 3000);
}

/** No book in the vault: say how to make one. */
export function renderEmptyPanel(header: HeaderEls, body: HTMLElement): void {
  applyHeaderMode(header, { title: "Bookspaces", showBack: false, showGear: false, placeholder: "Filter…" });
  body.empty();
  const p = body.createDiv({ cls: "bookspaces-empty" });
  p.createEl("p", { text: `No ${MANIFEST_NAME} found in this vault.` });
  p.createEl("p", { text: `Add a ${MANIFEST_NAME} to a folder to turn it into a book.`, cls: "bookspaces-hint" });
}
