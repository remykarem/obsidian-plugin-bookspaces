import { FuzzySuggestModal, type App, type FuzzyMatch } from "obsidian";
import { byLastEdited, lastEditedByRoot } from "../core/bookRoots";
import { bookLabel, loadBooks, type LoadedBook } from "../vault/books";

class BookPicker extends FuzzySuggestModal<LoadedBook> {
  constructor(
    app: App,
    private books: LoadedBook[],
    placeholder: string,
    private onChoose: (book: LoadedBook) => void,
  ) {
    super(app);
    this.setPlaceholder(placeholder);
  }
  getItems(): LoadedBook[] {
    return this.books;
  }
  getItemText(b: LoadedBook): string {
    return `${bookLabel(this.app, b)} ${b.root}`;
  }
  /** The title, with the folder path under it in smaller, greyer text. */
  renderSuggestion(match: FuzzyMatch<LoadedBook>, el: HTMLElement): void {
    const b = match.item;
    el.createDiv({ cls: "bookspaces-pick-title", text: bookLabel(this.app, b) });
    el.createDiv({ cls: "bookspaces-pick-path", text: b.root });
  }
  onChooseItem(b: LoadedBook): void {
    this.onChoose(b);
  }
}

/** Fuzzy-pick one of `books` (title with the folder path under it); null when there are none or the picker is dismissed. */
export function pickFromBooks(app: App, books: LoadedBook[], placeholder: string): Promise<LoadedBook | null> {
  if (!books.length) return Promise.resolve(null);
  return new Promise((resolve) => {
    let chosen = false;
    const modal = new BookPicker(app, books, placeholder, (b) => {
      chosen = true;
      resolve(b);
    });
    const close = modal.onClose.bind(modal);
    modal.onClose = () => {
      close();
      window.setTimeout(() => !chosen && resolve(null), 0);
    };
    modal.open();
  });
}

/** The books, the one edited most recently first (any page of it, or its BOOKSPACE.md). With no search typed the picker lists them in this order. */
export function recentFirst(app: App, books: LoadedBook[]): LoadedBook[] {
  const edited = lastEditedByRoot(books.map((b) => b.root), app.vault.getMarkdownFiles().map((f) => ({ path: f.path, mtime: f.stat.mtime })));
  return byLastEdited(books, edited, (b) => bookLabel(app, b));
}

/** Fuzzy-pick a book from every BOOKSPACE.md in the vault, the most recently edited first. */
export async function pickBook(app: App): Promise<string | null> {
  const picked = await pickFromBooks(app, recentFirst(app, await loadBooks(app)), "Open Bookspace…");
  return picked ? picked.root : null;
}
