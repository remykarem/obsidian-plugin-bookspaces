// The Relations view (SPEC 6n): a right-sidebar page that shows the kinds, parts and examples of one term of the Bookspace
// being read, read from the book's lists by the RelationsModel. Nothing is written to the vault.

import { ItemView, Keymap, TFile, setIcon, debounce, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import {
  RELATION_TAGS, distinctMembers, labelsOf, labelText, memberKey, normKey, sectionOf,
  type Group, type GroupLabel, type Member, type RelationGraph, type RelationGroup, type RelationTag, type RelationTreeGroup, type SectionKey, type Source, type TermKey,
} from "../core/relations";
import { openAtTarget, openFromGeneratedView, openGlossary, openGlossaryEntry } from "../glossary";
import { loadedBooksNow, loadBooks } from "../vault/books";
import { loadLastRoot } from "../vault/deviceState";
import { findManifests, owningRoot, pageTitle, rootOf } from "../vault/vaultIndex";
import type { RelationsModel, TermInfo } from "./relationsModel";
import { loadSectionChoices, saveSectionChoice } from "./relationsState";

export const VIEW_TYPE_RELATIONS = "bookspaces-relations";

/** Levels of drill-down shown under a row. */
export const DRILL_DEPTH = 8;
/** Suggestions listed under the filter box. */
export const SUGGESTIONS = 8;

interface SectionSpec {
  key: SectionKey;
  tag: RelationTag;
  down: boolean;
  label: string;
}

/** The sections in the order shown: for each relation, its members (down) then what it is a member of (up). */
const SECTIONS: SectionSpec[] = RELATION_TAGS.flatMap((tag) => [
  { key: sectionOf(tag, "down"), tag, down: true, label: labelsOf(tag).down },
  { key: sectionOf(tag, "up"), tag, down: false, label: labelsOf(tag).up },
]);

/** Sections that take a place only when they have items (the others are always listed, dimmed when empty). */
const SHOWN_WHEN_FILLED: ReadonlySet<SectionKey> = new Set<SectionKey>(["exampleOf"]);

/** One list to draw: its group and its rows. */
interface GroupSpec {
  group: Group;
  rows: RowSpec[];
}

/** What a row is drawn from: a member and where it came from; `kids` gives the lists under it. */
interface RowSpec {
  member: Member;
  gloss: string;
  sources: Source[];
  tag: RelationTag;
  down: boolean;
  /** Whether a chevron is shown. */
  expandable: boolean;
  kids: () => GroupSpec[];
}

// Every own field and method is prefixed `rl`: Obsidian's View has members (open, close, load, file, ...) that a clash would break.
export class RelationsView extends ItemView {
  /** The book (root folder path) shown; kept in the view state so it survives a restart. */
  rlRoot: string | null = null;
  /** The term shown (its key); kept in the view state. */
  rlTerm: TermKey | null = null;
  private rlHead!: HTMLElement;
  private rlInput!: HTMLInputElement;
  private rlSuggest!: HTMLElement;
  private rlStatus!: HTMLElement;
  private rlBody!: HTMLElement;
  private rlPick = 0;
  private rlExpanded = new Set<string>();
  private rlDrawSoon = debounce(() => this.rlDraw(), 80, true);

  constructor(leaf: WorkspaceLeaf, private rlModel: RelationsModel) {
    super(leaf);
  }
  getViewType(): string {
    return VIEW_TYPE_RELATIONS;
  }
  getDisplayText(): string {
    return "Relations";
  }
  getIcon(): string {
    return "network";
  }
  getState(): Record<string, unknown> {
    return { root: this.rlRoot, term: this.rlTerm };
  }
  async setState(state: unknown, _result?: ViewStateResult): Promise<void> {
    const s = (state ?? {}) as { root?: unknown; term?: unknown };
    this.rlRoot = typeof s.root === "string" ? s.root : null;
    this.rlTerm = typeof s.term === "string" && s.term ? s.term : null;
    if (this.rlBody) this.rlDraw();
  }

  async onOpen(): Promise<void> {
    const el = this.contentEl;
    el.empty();
    el.addClass("bookspaces-relations-view");
    const page = el.createDiv({ cls: "bookspaces-relations-page" });
    this.rlHead = page.createDiv({ cls: "bookspaces-relations-head" });
    const bar = page.createDiv({ cls: "bookspaces-relations-bar" });
    const input = (this.rlInput = bar.createEl("input", { cls: "bookspaces-relations-filter", type: "search" }));
    input.setAttribute("placeholder", "Go to a term…");
    input.setAttribute("aria-label", "Go to a term");
    input.addEventListener("input", () => {
      this.rlPick = 0;
      this.rlDrawSuggestions();
    });
    input.addEventListener("keydown", (e) => this.rlKey(e));
    this.rlSuggest = page.createDiv({ cls: "bookspaces-relations-suggest" });
    this.rlStatus = page.createDiv({ cls: "bookspaces-relations-status" });
    this.rlBody = page.createDiv({ cls: "bookspaces-relations-body" });
    this.register(this.rlModel.subscribe(() => this.rlDrawSoon()));
    const { workspace } = this.app;
    this.registerEvent(workspace.on("file-open", () => this.rlFollow()));
    this.registerEvent(workspace.on("active-leaf-change", () => this.rlFollow()));
    if (!loadedBooksNow(this.app).length) await loadBooks(this.app);
    if (this.rlRoot === null) this.rlFollowBook();
    this.rlDraw();
  }

  async onClose(): Promise<void> {
    this.rlDrawSoon.cancel();
  }

  /** Show `term` of the book at `root` (null term: just the book). Used by the cursor following, the commands and the rows. */
  rlShow(root: string | null, term: TermKey | null): void {
    if (root !== this.rlRoot) this.rlExpanded.clear();
    if (term !== this.rlTerm) this.rlExpanded.clear();
    this.rlRoot = root;
    this.rlTerm = term;
    this.app.workspace.requestSaveLayout?.();
    if (this.rlBody) this.rlDraw();
  }

  /** The active page's Bookspace becomes the one shown (the last one when the page is in none); a new book clears the term. */
  private rlFollow(): void {
    if (this.rlFollowBook() && this.rlBody) this.rlDraw();
  }

  private rlFollowBook(): boolean {
    const active = this.app.workspace.getActiveFile();
    const roots = findManifests(this.app).map(rootOf);
    const root = (active && owningRoot(roots, active.path)) ?? (this.rlRoot === null ? loadLastRoot(this.app) : null);
    if (root === null || root === this.rlRoot || !roots.includes(root)) return false;
    this.rlRoot = root;
    this.rlTerm = null;
    this.rlExpanded.clear();
    return true;
  }

  // ---------------------------------------------------------------- drawing

  private rlDraw(): void {
    const root = this.rlRoot;
    this.rlBody.empty();
    this.rlStatus.empty();
    this.rlHead.empty();
    this.rlInput.disabled = false;
    if (root === null) return this.rlMessage("Open a page of a Bookspace first.", true);
    const status = this.rlModel.status(root);
    if (status.kind === "unknown") return this.rlMessage("This Bookspace is no longer available.", true);
    if (status.kind === "off") return this.rlMessage("Relations are turned off for this Bookspace.", true);
    const terms = new Map(this.rlModel.termsOf(root).map((t) => [t.key, t]));
    const term = this.rlTerm;
    if (term) this.rlHead.createEl("strong", { cls: "bookspaces-relations-term-title", text: terms.get(term)?.term ?? term });
    if (status.kind === "waiting") this.rlStatus.setText("Indexing pages…");
    else if (status.kind === "indexing") this.rlStatus.setText(`Indexing pages… ${status.done} / ${status.total}`);
    this.rlDrawSuggestions();
    if (!term) return this.rlHint("Pick a term");
    const graph = this.rlModel.graphFor(root);
    const rel = graph.of(term);
    const filled = SECTIONS.filter((s) => rel[s.key].length > 0);
    if (!filled.length) {
      if (status.kind === "ready") this.rlHint("No relations found for this term.");
      return;
    }
    const choices = loadSectionChoices(this.app);
    for (const s of SECTIONS) {
      const groups = rel[s.key];
      if (!groups.length && SHOWN_WHEN_FILLED.has(s.key)) continue;
      this.rlSection(s, groups, choices[s.key] ?? groups.length > 0, { root, graph, terms });
    }
  }

  private rlMessage(text: string, disable: boolean): void {
    this.rlInput.disabled = disable;
    this.rlSuggest.empty();
    this.rlHint(text);
  }

  private rlHint(text: string): void {
    this.rlBody.createDiv({ cls: "bookspaces-hint bookspaces-relations-hint", text });
  }

  private rlSection(s: SectionSpec, groups: RelationGroup[], open: boolean, ctx: Ctx): void {
    const count = distinctMembers(groups); // a member listed in two groups counts once; each group header counts its own
    const sec = this.rlBody.createDiv({ cls: "bookspaces-relations-section" });
    sec.toggleClass("is-empty", groups.length === 0);
    sec.toggleClass("is-open", open);
    sec.dataset.section = s.key;
    const head = sec.createEl("button", { cls: "bookspaces-relations-section-head" });
    head.setAttribute("aria-expanded", String(open));
    setIcon(head.createSpan({ cls: "bookspaces-relations-chevron" }), open ? "chevron-down" : "chevron-right");
    head.createSpan({ cls: "bookspaces-relations-section-label", text: s.label });
    head.createSpan({ cls: "bookspaces-relations-count", text: String(count) });
    head.addEventListener("click", () => {
      saveSectionChoice(this.app, s.key, !open);
      this.rlDraw();
    });
    if (!open) return;
    const list = sec.createDiv({ cls: "bookspaces-relations-items" });
    if (!groups.length) return void list.createDiv({ cls: "bookspaces-relations-none", text: "None" });
    const specs: GroupSpec[] = groups.map((g) => ({
      group: g,
      rows: g.items.map((it) => {
        const memberTerm = it.member.tag === "term" ? it.member.term : null;
        return {
          member: it.member, gloss: it.gloss, sources: it.sources, tag: s.tag, down: s.down,
          expandable: s.down && memberTerm !== null && ctx.graph.childGroups(memberTerm, s.tag).length > 0,
          kids: () => (memberTerm ? this.rlTreeGroups(ctx.graph.subtree(memberTerm, s.tag, { maxDepth: DRILL_DEPTH }).groups, s.tag) : []),
        };
      }),
    }));
    this.rlGroups(list, ctx, s.key, 0, specs);
  }

  /** The lists under a tree node as specs to draw: each member's own lists come from the tree, one level at a time. */
  private rlTreeGroups(groups: RelationTreeGroup[], tag: RelationTag): GroupSpec[] {
    return groups.map((g) => ({
      group: g.group,
      rows: g.children.map((c) => ({
        member: c.node, gloss: c.gloss, sources: c.sources, tag, down: true,
        expandable: c.groups.length > 0,
        kids: () => this.rlTreeGroups(c.groups, tag),
      })),
    }));
  }

  /** A header above a list only when there is more than one list, or the single list names a facet; one plain list looks as it always did. */
  private rlGroups(host: HTMLElement, ctx: Ctx, path: string, level: number, groups: GroupSpec[]): void {
    for (const g of groups) {
      const heads = groups.length > 1 || g.group.label.tag === "facet";
      if (heads) {
        const h = host.createDiv({ cls: "bookspaces-relations-group-head" });
        h.style.setProperty("--bookspaces-relations-level", String(level));
        h.setAttribute("title", this.rlWhere(g.group.source));
        h.createSpan({ cls: "bookspaces-relations-group-label", text: this.rlGroupLabel(g.group.label) });
        h.createSpan({ cls: "bookspaces-relations-group-count", text: String(new Set(g.rows.map((r) => memberKey(r.member))).size) });
      }
      for (const row of g.rows) this.rlRow(host, ctx, `${path}/${g.group.id}`, level, row);
    }
  }

  /** What a group is called: `by <facet>`, the heading's text, or the title of its page. */
  private rlGroupLabel(l: GroupLabel): string {
    const text = labelText(l);
    if (text !== null) return text;
    const path = l.tag === "page" ? l.path : "";
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? pageTitle(this.app, f) : path;
  }

  private rlRow(host: HTMLElement, ctx: Ctx, path: string, level: number, spec: RowSpec): void {
    const id = `${path}/${memberKey(spec.member)}`;
    const node = host.createDiv({ cls: "bookspaces-relations-node" });
    const row = node.createDiv({ cls: "bookspaces-relations-row" });
    row.style.setProperty("--bookspaces-relations-level", String(level));
    const where = spec.sources.map((x) => this.rlWhere(x)).join("\n");
    if (where) row.setAttribute("title", where);
    const open = spec.expandable && this.rlExpanded.has(id);
    if (spec.expandable) {
      const twist = row.createEl("button", { cls: "bookspaces-relations-twist" });
      twist.setAttribute("aria-expanded", String(open));
      twist.setAttribute("aria-label", open ? "Hide what it contains" : "Show what it contains");
      setIcon(twist, open ? "chevron-down" : "chevron-right");
      twist.addEventListener("click", () => {
        if (!this.rlExpanded.delete(id)) this.rlExpanded.add(id);
        this.rlDraw();
      });
    } else row.createSpan({ cls: "bookspaces-relations-twist-gap" });
    const main = row.createDiv({ cls: "bookspaces-relations-main" });
    const m = spec.member;
    const info = m.tag === "term" ? ctx.terms.get(m.term) : undefined;
    if (m.tag === "term") {
      const name = main.createEl("button", { cls: "bookspaces-relations-link", text: info?.term ?? m.term });
      name.setAttribute("title", "Show the relations of this term (ctrl/cmd-click: open its definition)");
      name.addEventListener("click", (e) => (Keymap.isModEvent(e) && info ? this.rlOpenDefinition(ctx.root, info) : this.rlShow(ctx.root, m.term)));
    } else main.createSpan({ cls: "bookspaces-relations-text", text: m.text });
    if (spec.gloss) main.createSpan({ cls: "bookspaces-relations-gloss", text: spec.gloss });
    if (info) this.rlIconButton(row, "bookspaces-relations-define", "book-open", "Open the definition", () => this.rlOpenDefinition(ctx.root, info));
    const first = spec.sources[0];
    if (first) this.rlIconButton(row, "bookspaces-relations-source", "file-text", `Open ${this.rlWhere(first)}`, () => this.rlOpenSource(first));
    if (!open) return;
    const kids = node.createDiv({ cls: "bookspaces-relations-children" });
    this.rlGroups(kids, ctx, id, level + 1, spec.kids());
  }

  private rlIconButton(host: HTMLElement, cls: string, icon: string, label: string, onClick: () => void): void {
    const b = host.createEl("button", { cls: `bookspaces-relations-icon ${cls}` });
    b.setAttribute("aria-label", label);
    b.setAttribute("title", label);
    setIcon(b, icon);
    b.addEventListener("click", onClick);
  }

  /** `Page › line N` of a source, the line as a reader counts it. */
  private rlWhere(s: Source): string {
    const f = this.app.vault.getAbstractFileByPath(s.path);
    return `${f instanceof TFile ? pageTitle(this.app, f) : s.path} › line ${s.line + 1}`;
  }

  // ---------------------------------------------------------------- opening

  /** The term's definition: its row in the Glossary page when the book has one, else its source page at the term. */
  private rlOpenDefinition(root: string, info: TermInfo): void {
    const loaded = loadedBooksNow(this.app).find((b) => b.root === root);
    if (!info.entry.fromBook && loaded?.book.options.glossary) void openGlossary(this.app, root, info.entry.term);
    else void openGlossaryEntry(this.app, info.entry, (f, st) => openFromGeneratedView(this.app, f, st));
  }

  private rlOpenSource(s: Source): void {
    void openAtTarget(this.app, s.path, () => null, s.line, (f, st) => openFromGeneratedView(this.app, f, st));
  }

  // ---------------------------------------------------------------- the filter box

  /** The terms with any relation whose spelling holds the typed text; those that start with it first. */
  rlMatches(): TermInfo[] {
    const root = this.rlRoot;
    const q = normKey(this.rlInput?.value ?? "");
    if (root === null || !q) return [];
    const graph = this.rlModel.graphFor(root);
    const hits = this.rlModel.termsOf(root).filter((t) => t.key.includes(q) && graph.has(t.key));
    hits.sort((a, b) => Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)) || a.key.localeCompare(b.key));
    return hits.slice(0, SUGGESTIONS);
  }

  private rlDrawSuggestions(): void {
    this.rlSuggest.empty();
    const hits = this.rlMatches();
    if (!hits.length && this.rlInput.value.trim()) return void this.rlSuggest.createDiv({ cls: "bookspaces-relations-nomatch", text: "No term with relations matches." });
    hits.forEach((t, i) => {
      const b = this.rlSuggest.createEl("button", { cls: "bookspaces-relations-suggestion", text: t.term });
      b.toggleClass("is-picked", i === this.rlPick);
      b.addEventListener("click", () => this.rlChoose(t));
    });
  }

  private rlKey(e: KeyboardEvent): void {
    const hits = this.rlMatches();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (hits.length) this.rlPick = (this.rlPick + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
      this.rlDrawSuggestions();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const t = hits[Math.min(this.rlPick, hits.length - 1)];
      if (t) this.rlChoose(t);
    } else if (e.key === "Escape") {
      this.rlInput.value = "";
      this.rlDrawSuggestions();
    }
  }

  private rlChoose(t: TermInfo): void {
    this.rlInput.value = "";
    this.rlPick = 0;
    this.rlShow(this.rlRoot, t.key);
  }
}

interface Ctx {
  root: string;
  graph: RelationGraph;
  terms: ReadonlyMap<TermKey, TermInfo>;
}

/** The open Relations views (a view that Obsidian has not loaded yet is skipped). */
export function relationsViews(workspace: { getLeavesOfType(t: string): { view: unknown }[] }): RelationsView[] {
  return workspace.getLeavesOfType(VIEW_TYPE_RELATIONS).map((l) => l.view).filter((v): v is RelationsView => v instanceof RelationsView);
}
