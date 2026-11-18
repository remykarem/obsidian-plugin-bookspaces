import { Platform, type App } from "obsidian";
import { SUPPORTED_VERSION, type LoadedBook } from "../../vault/books";
import { attachEndDrop, newDragState, resetDrag } from "./dragDrop";
import { END, performDrop, placementFor } from "../../edits/moveActions";
import type { DragApi } from "../rowRenderer";

export interface DragContext {
  app: App;
  currentBook(): LoadedBook | undefined;
  isFiltered(): boolean;
  refreshSoon(): void;
}

/** Desktop drag and drop for the current book: the drag state plus the DragApi the rows use. */
export class DragWiring {
  readonly state = newDragState();
  private lineCache: { text: string; lines: string[] } | null = null;

  constructor(private ctx: DragContext) {}

  reset(): void {
    resetDrag(this.state); // a redraw replaces the rows, so any drag in progress is void
  }

  /** Dropping on empty space of the body puts the entry at the end of the book. */
  attachEnd(bodyEl: HTMLElement): void {
    attachEndDrop(bodyEl, {
      state: this.state,
      onDropEnd: (source) => {
        const loaded = this.api() && this.ctx.currentBook();
        if (loaded) void performDrop(this.ctx.app, loaded.manifest, source, END).then(() => this.ctx.refreshSoon());
      },
    });
  }

  /** Works on desktop, in a writable book, and not while the list is filtered. */
  api(): DragApi | null {
    const loaded = this.ctx.currentBook();
    if (!Platform.isDesktop || !loaded || this.ctx.isFiltered()) return null;
    if (loaded.book.options.version > SUPPORTED_VERSION) return null;
    return {
      state: this.state,
      rawAt: (line) => this.linesOf(loaded.text)[line],
      onDrop: (source, zone, target) => {
        void performDrop(this.ctx.app, loaded.manifest, source, placementFor(zone, target)).then(() =>
          this.ctx.refreshSoon(),
        );
      },
    };
  }

  private linesOf(text: string): string[] {
    if (this.lineCache?.text !== text) this.lineCache = { text, lines: text.split(/\r?\n/) };
    return this.lineCache.lines;
  }
}
