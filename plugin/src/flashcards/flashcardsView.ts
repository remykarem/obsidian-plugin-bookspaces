// Flashcards: a read-only view that quizzes a book's cards (its Glossary), one per term. Nothing is written or saved.

import { Component, ItemView, Platform, debounce, setIcon, type TAbstractFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { VIEW_TYPE_FLASHCARDS } from "../core/viewTypes";
import { cardFaces, cleanLayout, defaultLayout, type FlashcardField, type FlashcardLayout } from "../core/flashcardFields";
import { bookLabel, loadBooks, type LoadedBook } from "../vault/books";
import { buildDeck, counterText, nextIndex, pruneDeck, prevIndex, shuffle, type Card, type Rng } from "./deck";
import type { FlashcardSource, FlashcardSourceId } from "./flashcardsSource";
import { glossarySource } from "./glossarySource";
import { quotesSource } from "./quotesSource";
import { conceptsSource } from "./conceptsSource";

const TYPING = "input, textarea, select, [contenteditable]";
const CONTROLS = "button, a, " + TYPING;

export class FlashcardsView extends ItemView {
  // Field names are prefixed `fc`: a name that clashes with an Obsidian View member can stop Obsidian attaching the tab.
  /** The book (root folder path) whose glossary is quizzed; kept in the view state so the tab restores. */
  private fcRoot: string | null = null;
  private fcTitle = "";
  private fcSources: Record<FlashcardSourceId, FlashcardSource> = { glossary: glossarySource(this.app), quotes: quotesSource(this.app), concepts: conceptsSource(this.app) };
  /** What the cards are made from; kept in the view state, so the tab restores. A state without it is the Glossary (older tabs). */
  private fcSource: FlashcardSource = this.fcSources.glossary;
  /** Which fields go on which page; kept in the view state so a restored tab keeps it. Chosen in the modal, never saved elsewhere. */
  private fcLayout: FlashcardLayout = defaultLayout("glossary");
  /** Owns the rendered content of the card on screen. */
  private fcOwner: Component | null = null;
  /** Numbers each read, so a slow one that was overtaken does not draw over a newer one. */
  private fcSeq = 0;
  private fcBooks: LoadedBook[] = [];
  /** Null until the glossary has been scanned; then fixed (cards may drop out, none are added or moved). */
  private fcDeck: Card[] | null = null;
  private fcPos = 0;
  private fcFlipped = false;
  private fcBodyEl!: HTMLElement;
  private fcCardHostEl: HTMLElement | null = null;
  private fcCountEl: HTMLElement | null = null;
  private fcBuilt = false;
  private fcEventsOn = false;
  private fcRefreshSoon = debounce(() => void this.fcRefresh(), 150, true);

  constructor(leaf: WorkspaceLeaf, private fcRng: Rng = Math.random) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_FLASHCARDS;
  }
  getDisplayText(): string {
    return this.fcTitle ? `Flashcards · ${this.fcSource.label} · ${this.fcTitle}` : "Flashcards";
  }
  getIcon(): string {
    return "layers";
  }
  getState(): Record<string, unknown> {
    return { root: this.fcRoot, source: this.fcSource.id, layout: this.fcLayout };
  }
  /** Called each time the view is opened (also for the same book): the deck is built and shuffled again. */
  async setState(state: unknown, _result?: ViewStateResult): Promise<void> {
    const root = (state as { root?: unknown } | null)?.root;
    this.fcRoot = typeof root === "string" ? root : null;
    const id = (state as { source?: unknown } | null)?.source;
    this.fcSource = id === "quotes" ? this.fcSources.quotes : id === "concepts" ? this.fcSources.concepts : this.fcSources.glossary;
    this.fcLayout = cleanLayout(this.fcSource.id, (state as { layout?: unknown } | null)?.layout);
    this.fcSeq++; // a read for the previous source must not draw
    this.fcTitle = "";
    this.fcDeck = null;
    this.fcPos = 0;
    this.fcFlipped = false;
    if (this.fcBuilt) await this.fcRefresh();
  }

  async onOpen(): Promise<void> {
    await this.fcEnsureOpen();
  }

  async onClose(): Promise<void> {
    this.fcRefreshSoon.cancel();
    this.fcDropOwner();
    this.fcBuilt = false;
    this.fcEventsOn = false;
  }

  /** Idempotent: build the page and register events once, then refresh. */
  private async fcEnsureOpen(): Promise<void> {
    if (this.fcBuilt && this.fcBodyEl && this.contentEl.contains(this.fcBodyEl)) return;
    this.fcBuilt = true;
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-fc-view");
    const page = el.createDiv({ cls: "bookspaces-fc-page" });
    page.setAttribute("tabindex", "-1");
    page.addEventListener("keydown", (ev) => this.fcOnKey(ev));
    this.fcBodyEl = page.createDiv({ cls: "bookspaces-fc-body" });
    if (!this.fcEventsOn) {
      this.fcEventsOn = true;
      this.fcRegisterEvents();
    }
    await this.fcRefresh();
  }

  private fcRegisterEvents(): void {
    const { vault } = this.app;
    const all = Object.values(this.fcSources);
    for (const src of all) this.register(src.subscribe(() => src === this.fcSource && this.fcRefreshSoon()));
    const on = (kind: "create" | "delete" | "modify", f: TAbstractFile) => {
      all.forEach((src) => src.fileEvent(kind, f));
      if (kind !== "modify") this.fcRefreshSoon();
    };
    this.registerEvent(vault.on("create", (f) => on("create", f)));
    this.registerEvent(vault.on("delete", (f) => on("delete", f)));
    this.registerEvent(vault.on("modify", (f) => on("modify", f)));
    this.registerEvent(
      vault.on("rename", (f, old) => {
        all.forEach((src) => src.fileEvent("rename", f, old));
        this.fcRefreshSoon();
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        all.forEach((src) => src.reset?.());
        this.fcRefreshSoon();
      }),
    );
  }

  private async fcRefresh(): Promise<void> {
    this.fcBooks = await loadBooks(this.app);
    await this.fcUpdate();
  }

  private fcDropOwner(): void {
    if (this.fcOwner) this.removeChild(this.fcOwner);
    this.fcOwner = null;
  }

  private fcMessage(text: string): void {
    this.fcDropOwner();
    this.fcCardHostEl = this.fcCountEl = null;
    this.fcBodyEl.empty();
    this.fcBodyEl.createDiv({ cls: "bookspaces-hint", text });
  }

  /** Build the deck once scanning is done; afterwards only drop cards whose source (term, quote) is gone from its page. */
  private async fcUpdate(): Promise<void> {
    const loaded = this.fcBooks.find((b) => b.root === this.fcRoot);
    if (!loaded) return this.fcMessage("This book is no longer available.");
    this.fcSetTitle(bookLabel(this.app, loaded));
    const off = this.fcSource.unavailable(loaded);
    if (off) return this.fcMessage(off);
    const seq = ++this.fcSeq;
    const d = await this.fcSource.load(loaded, this.fcBooks, this.fcLayout);
    if (seq !== this.fcSeq) return;
    if (this.fcDeck === null) {
      if (d.loading) return this.fcMessage("Loading…");
      this.fcDeck = buildDeck(d.cards, this.fcRng);
      return this.fcDrawAll(true);
    }
    if (!d.loading) this.fcPrune(d.cards);
  }

  private fcSetTitle(title: string): void {
    if (title === this.fcTitle) return;
    this.fcTitle = title;
    (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
  }

  private fcPrune(cards: Card[]): void {
    if (!this.fcDeck) return;
    const live = new Set(cards.map((c) => this.fcSource.key(c)));
    const r = pruneDeck(this.fcDeck, this.fcPos, (c) => live.has(this.fcSource.key(c)));
    if (!r.changed) return;
    this.fcDeck = r.cards;
    this.fcPos = r.pos;
    const keepFlip = this.fcFlipped && !r.currentGone; // another card going must not turn this one over
    this.fcDrawAll(false);
    if (keepFlip) this.fcFlip();
  }

  /** The whole page: the card and the buttons, or a message when there is no card. */
  private fcDrawAll(focusCard: boolean): void {
    const deck = this.fcDeck ?? [];
    if (!deck.length) return this.fcMessage(this.fcSource.emptyMessage);
    this.fcBodyEl.empty();
    this.fcDropOwner();
    this.fcOwner = new Component();
    this.addChild(this.fcOwner);
    this.fcCardHostEl = this.fcBodyEl.createDiv({ cls: "bookspaces-fc-card-host" });
    this.fcDrawNav(this.fcBodyEl);
    this.fcShowCard(focusCard && !Platform.isPhone);
  }

  private fcDrawNav(parent: HTMLElement): void {
    const nav = parent.createDiv({ cls: "bookspaces-fc-nav" });
    this.fcIconButton(nav, "chevron-left", "Previous card", () => this.fcMove(prevIndex));
    this.fcCountEl = nav.createSpan({ cls: "bookspaces-fc-count" });
    this.fcCountEl.setAttribute("role", "status");
    this.fcIconButton(nav, "chevron-right", "Next card", () => this.fcMove(nextIndex));
    const shuffleBtn = parent.createEl("button", { cls: "bookspaces-fc-shuffle" });
    shuffleBtn.setAttribute("aria-label", "Shuffle");
    setIcon(shuffleBtn.createSpan({ cls: "bookspaces-fc-shuffle-icon" }), "shuffle");
    shuffleBtn.createSpan({ text: "Shuffle" });
    shuffleBtn.addEventListener("click", () => this.fcShuffle());
  }

  private fcIconButton(parent: HTMLElement, icon: string, label: string, onClick: () => void): void {
    const b = parent.createEl("button", { cls: "bookspaces-fc-btn" });
    b.setAttribute("aria-label", label);
    setIcon(b, icon);
    b.addEventListener("click", onClick);
  }

  /** Put the current card on screen, face up. A new element each time, so it never animates from the last card's side. */
  private fcShowCard(focus: boolean): void {
    const host = this.fcCardHostEl;
    const card = this.fcDeck?.[this.fcPos];
    if (!host || !card) return;
    const hadFocus = host.contains(document.activeElement);
    host.empty();
    this.fcFlipped = false;
    const el = this.fcBuildCard(host, card);
    this.fcCountEl?.setText(counterText(this.fcPos, this.fcDeck!.length));
    if (focus || hadFocus) el.focus();
  }

  private fcBuildCard(host: HTMLElement, card: Card): HTMLElement {
    const el = host.createDiv({ cls: "bookspaces-fc-card" });
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-label", "Flip card");
    el.setAttribute("aria-pressed", "false");
    const inner = el.createDiv({ cls: "bookspaces-fc-inner" });
    inner.setAttribute("aria-live", "polite");
    const faces = this.fcFacesOf(card);
    if (faces.length === 2) {
      this.fcDrawFace(inner.createDiv({ cls: "bookspaces-fc-face bookspaces-fc-front" }), card, faces[0], "bookspaces-fc-stack");
    } else {
      // One page to show (one page chosen, or the other is empty for this card): the card is only that face, already showing, and a tap does nothing.
      el.addClass("bookspaces-fc-frontless");
      el.setAttribute("aria-label", "Card");
      el.removeAttribute("aria-pressed");
      el.removeAttribute("role");
    }
    const last = faces[faces.length - 1];
    const back = inner.createDiv({ cls: "bookspaces-fc-face bookspaces-fc-back" });
    this.fcDrawFace(back, card, last, "bookspaces-fc-text");
    this.fcAddFrom(back, card);
    el.addEventListener("click", () => this.fcFlip());
    this.fcApplyFlip(el);
    return el;
  }

  /** The fields of each face of a card: its layout's pages without the fields (and pages) it has nothing for. */
  private fcFacesOf(card: Card): FlashcardField[][] {
    return cardFaces(this.fcLayout, (f) => this.fcSource.fieldText(card, f, this.fcLayout).trim() !== "");
  }

  /** A face's fields, stacked in page order, in a text area that scrolls when they are long. */
  private fcDrawFace(face: HTMLElement, card: Card, fields: readonly FlashcardField[], cls: string): void {
    const text = face.createDiv({ cls });
    const ctx = { owner: this.fcOwner!, layout: this.fcLayout, page: fields };
    for (const f of fields) this.fcSource.drawField(text.createDiv({ cls: "bookspaces-fc-field", attr: { "data-field": f } }), card, f, ctx);
  }

  private fcAddFrom(back: HTMLElement, card: Card): void {
    const from = back.createEl("button", { cls: "bookspaces-fc-from", text: `from ${card.from}` });
    from.addEventListener("click", (ev) => {
      ev.stopPropagation(); // opening the page must not flip the card
      this.fcSource.openFrom(this.app, card);
    });
  }

  private fcCardEl(): HTMLElement | null {
    return this.fcCardHostEl?.querySelector<HTMLElement>(".bookspaces-fc-card") ?? null;
  }

  private fcFlip(): void {
    const card = this.fcDeck?.[this.fcPos];
    if (!card || this.fcFacesOf(card).length < 2) return; // a card of one page has no other side
    this.fcFlipped = !this.fcFlipped;
    const el = this.fcCardEl();
    if (el) this.fcApplyFlip(el);
  }

  /** Show the face the state says; the face turned away is hidden from assistive tech and its link leaves the tab order. */
  private fcApplyFlip(el: HTMLElement): void {
    const frontless = el.hasClass("bookspaces-fc-frontless");
    const flipped = this.fcFlipped;
    if (frontless) return el.querySelector(".bookspaces-fc-from")?.setAttribute("tabindex", "0");
    el.toggleClass("is-flipped", flipped);
    el.setAttribute("aria-pressed", String(flipped));
    el.querySelector(".bookspaces-fc-front")?.setAttribute("aria-hidden", String(flipped));
    el.querySelector(".bookspaces-fc-back")?.setAttribute("aria-hidden", String(!flipped));
    el.querySelector(".bookspaces-fc-from")?.setAttribute("tabindex", flipped ? "0" : "-1");
  }

  private fcMove(step: (i: number, n: number) => number): void {
    if (!this.fcDeck?.length) return;
    this.fcPos = step(this.fcPos, this.fcDeck.length);
    this.fcShowCard(false);
  }

  private fcShuffle(): void {
    if (!this.fcDeck?.length) return;
    this.fcDeck = shuffle(this.fcDeck, this.fcRng);
    this.fcPos = 0;
    this.fcShowCard(false);
  }

  /** Arrows move, Space and Enter flip; never while typing, and never taking Enter or Space from a button. */
  private fcOnKey(ev: KeyboardEvent): void {
    const target = ev.target as HTMLElement | null;
    if (ev.altKey || ev.ctrlKey || ev.metaKey || !this.fcDeck?.length || target?.closest(TYPING)) return;
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      ev.preventDefault();
      return this.fcMove(ev.key === "ArrowLeft" ? prevIndex : nextIndex);
    }
    if ((ev.key === " " || ev.key === "Enter") && !target?.closest(CONTROLS)) {
      ev.preventDefault(); // Space would scroll the page
      this.fcFlip();
    }
  }
}
