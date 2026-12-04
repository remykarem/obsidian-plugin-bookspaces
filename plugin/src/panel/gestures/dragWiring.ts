import { Platform, type App } from "obsidian";
import { SUPPORTED_VERSION, type LoadedBook } from "../../vault/books";
import { attachEndDrop, newDragState, resetDrag } from "./dragDrop";
import { END, performDrop, placementFor, type Placement } from "../moveActions";
import type { DragApi } from "../rowRenderer";
import type { DragSource } from "./dragDrop";
import { TouchDrag } from "./touchDrag";
import { domTouchDeps } from "./touchDragDom";

export interface DragContext {
  app: App;
  currentBook(): LoadedBook | undefined;
  isFiltered(): boolean;
  refreshSoon(): void;
  /** A drag ended: forget the last scroll stamp so the next hold is not refused. */
  clearScrollStamp(): void;
}

/**
 * Drag and drop for the current book: the drag state plus the DragApi the rows use. Desktop uses
 * HTML5 drag events; a phone or tablet uses hold-then-drag (`TouchDrag`). Both end in the same drop.
 */
export class DragWiring {
  readonly state = newDragState();
  private lineCache: { text: string; lines: string[] } | null = null;
  private body: HTMLElement | null = null;
  private touchDrag: TouchDrag | null = null;

  constructor(private ctx: DragContext) {}

  reset(): void {
    this.touchDrag?.cancel(); // a redraw replaces the rows, so any drag in progress is void
    resetDrag(this.state);
  }

  /** A list scroll the user made (not one from our hold, drag or auto-scroll). */
  userScrolled(): boolean {
    return !this.touchDrag?.ownScroll();
  }

  private touch(): TouchDrag | null {
    if (!Platform.isMobile || !this.body) return null;
    return (this.touchDrag ??= new TouchDrag(domTouchDeps(this.body, this.body.closest<HTMLElement>(".bookspaces-view"), () => this.ctx.clearScrollStamp()), this.state));
  }

  /** Dropping on empty space of the body puts the entry at the end of the book. */
  attachEnd(bodyEl: HTMLElement): void {
    this.body = bodyEl;
    attachEndDrop(bodyEl, {
      state: this.state,
      onDropEnd: (source) => {
        const loaded = this.api() && this.ctx.currentBook();
        if (loaded) this.drop(loaded, source, END);
      },
    });
  }

  private drop(loaded: LoadedBook, source: DragSource, placement: Placement): void {
    void performDrop(this.ctx.app, loaded.manifest, source, placement).then(() => this.ctx.refreshSoon());
  }

  /** Works on desktop and on touch devices, in a writable book, and not while the list is filtered. */
  api(): DragApi | null {
    const loaded = this.ctx.currentBook();
    if (!(Platform.isDesktop || Platform.isMobile) || !loaded || this.ctx.isFiltered()) return null;
    if (loaded.book.options.version > SUPPORTED_VERSION) return null;
    const onDrop: DragApi["onDrop"] = (source, zone, target) => this.drop(loaded, source, placementFor(zone, target));
    const touch = this.touch();
    touch?.bind({ onDrop, onDropEnd: (source) => this.drop(loaded, source, END) });
    return { state: this.state, rawAt: (line) => this.linesOf(loaded.text)[line], onDrop, touch };
  }

  private linesOf(text: string): string[] {
    if (this.lineCache?.text !== text) this.lineCache = { text, lines: text.split(/\r?\n/) };
    return this.lineCache.lines;
  }
}
