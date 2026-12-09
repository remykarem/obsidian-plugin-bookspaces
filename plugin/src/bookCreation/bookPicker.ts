import { FuzzySuggestModal, type App, type FuzzyMatch } from "obsidian";
import { bookLabel, loadBooks, type LoadedBook } from "../vault/books";

class BookPicker extends FuzzySuggestModal<LoadedBook> {
  constructor(
    app: App,
    private books: LoadedBook[],
    private onChoose: (root: string) => void,
  ) {
    super(app);
    this.setPlaceholder("Open Bookspace…");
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
    this.onChoose(b.root);
  }
}

/** Fuzzy-pick a book from every BOOKSPACE.md in the vault. */
export async function pickBook(app: App): Promise<string | null> {
  const books = await loadBooks(app);
  if (!books.length) return null;
  return new Promise((resolve) => {
    let chosen = false;
    const modal = new BookPicker(app, books, (root) => {
      chosen = true;
      resolve(root);
    });
    const close = modal.onClose.bind(modal);
    modal.onClose = () => {
      close();
      window.setTimeout(() => !chosen && resolve(null), 0);
    };
    modal.open();
  });
}
