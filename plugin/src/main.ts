import { Notice, Plugin, TFile, TFolder } from "obsidian";
import { conceptPageDeps } from "./bookCreation/conceptPageDeps";
import { makeBook } from "./bookCreation/makeBook";
import { pickBook } from "./bookCreation/bookPicker";
import { MANIFEST_NAME, findManifests, owningRoot, rootOf } from "./vault/vaultIndex";
import { registerRevealInBookspace } from "./library/revealActions";
import { registerExplode } from "./explode";
import { registerSplit } from "./split";
import { GlossaryView } from "./glossary";
import { VIEW_TYPE_GLOSSARY, openGlossary } from "./glossary";
import { TagsView, VIEW_TYPE_TAGS } from "./tags";
import { QuotesView, VIEW_TYPE_QUOTES, registerQuotesCommands } from "./quotes";
import { ConceptsView, VIEW_TYPE_CONCEPTS, registerConceptsCommand } from "./concepts";
import { FlashcardsView, VIEW_TYPE_FLASHCARDS } from "./flashcards";
import { loadLastRoot } from "./vault/deviceState";
import { BookspaceView, VIEW_TYPE } from "./panel/view";
import type { GlossarySettings } from "./glossary";
import { loadPluginData, saveGlossarySettings } from "./glossary/pluginData";
import { loadProgress } from "./progress/progressData";
import { registerProgressEvents } from "./progress/progressEvents";
import { progressFor } from "./progress/progressStore";
import { registerNoteProgressMenu } from "./panel/noteMenu";
import { loadTermMarks, registerTermMarks, saveTermMarks, type TermMarksSettings } from "./termMarks";
import { markPageGlossaryUnloading, registerPageGlossary } from "./pageGlossary";
import { registerRelated } from "./related";
import { registerRelations } from "./relations";
import { loadRelatedSettings, saveRelatedSettings } from "./settings/relatedData";
import { loadRelationSettings, saveRelationSettings } from "./settings/relationsData";
import type { RelationSettings } from "./core/relationSettings";
import { loadNavSettings, saveNavSettings } from "./settings/navData";
import type { NavSettings } from "./core/navSettings";
import type { RelatedSettings } from "./core/relatedSettings";
import { BookspacesSettingTab } from "./settings/settingsTab";

export default class BookspacesPlugin extends Plugin {
  async onload(): Promise<void> {
    await Promise.all([loadPluginData(this), loadTermMarks(this), loadRelatedSettings(this), loadRelationSettings(this), loadNavSettings(this), loadProgress(this)]);
    registerProgressEvents(this.app, (ref) => this.registerEvent(ref));
    this.addSettingTab(new BookspacesSettingTab(this.app, this));
    this.registerView(VIEW_TYPE, (leaf) => new BookspaceView(leaf));
    this.registerView(VIEW_TYPE_GLOSSARY, (leaf) => new GlossaryView(leaf));
    this.registerView(VIEW_TYPE_TAGS, (leaf) => new TagsView(leaf));
    this.registerView(VIEW_TYPE_QUOTES, (leaf) => new QuotesView(leaf));
    this.registerView(VIEW_TYPE_CONCEPTS, (leaf) => new ConceptsView(leaf, conceptPageDeps(this.app)));
    this.registerView(VIEW_TYPE_FLASHCARDS, (leaf) => new FlashcardsView(leaf));
    this.addRibbonIcon("book-open", "Open Bookspaces", () => void this.activateView());
    this.registerCommands();
    registerConceptsCommand(this);
    registerQuotesCommands(this);
    registerRevealInBookspace(this, () => this.activateView());
    this.registerFolderMenu();
    registerNoteProgressMenu(this);
    registerExplode(this, (root) => void this.activateView().then((v) => v?.showBook(root)));
    registerSplit(this);
    registerTermMarks(this);
    registerPageGlossary(this);
    registerRelated(this);
    registerRelations(this);
    this.placePanel();
  }

  /** data.json changed on disk (sync, another device): take its glossary settings, term marks and progress. */
  onExternalSettingsChange(): void {
    void Promise.all([loadPluginData(this), loadTermMarks(this), loadRelatedSettings(this), loadRelationSettings(this), loadNavSettings(this), loadProgress(this)]);
  }

  onunload(): void {
    markPageGlossaryUnloading();
    void progressFor(this.app).flush();
  }

  /** Called by the settings tab: update the glossary and write data.json. */
  saveGlossary(g: GlossarySettings): Promise<void> {
    return saveGlossarySettings(this, g);
  }

  /** Called by the settings tab: update the term marks and write data.json. */
  saveTermMarks(s: TermMarksSettings): Promise<void> {
    return saveTermMarks(this, s);
  }

  /** Called by the settings tab: update the Related pages settings and write data.json. */
  saveRelated(s: RelatedSettings): Promise<void> {
    return saveRelatedSettings(this, s);
  }

  /** Called by the settings tab: update the Relations settings and write data.json. */
  saveRelations(s: RelationSettings): Promise<void> {
    return saveRelationSettings(this, s);
  }

  /** Called by the settings tab: update the navigation settings and write data.json. */
  saveNav(s: NavSettings): Promise<void> {
    return saveNavSettings(this, s);
  }

  private registerCommands(): void {
    const onView = (use: (v: BookspaceView) => void) => () => void this.activateView().then((v) => v && use(v));
    this.addCommand({ id: "open-panel", name: "Open panel", callback: () => void this.activateView() });
    this.addCommand({ id: "show-bookspaces", name: "Show bookspaces", callback: onView((v) => v.showLibrary()) });
    this.addCommand({
      id: "refresh-titles",
      name: "Refresh titles from pages",
      callback: onView((v) => v.refreshTitles()),
    });
    this.addCommand({ id: "open-glossary", name: "Open glossary", callback: () => void this.openGlossaryOfBook() });
    this.addCommand({ id: "open-book", name: "Open Bookspace…", callback: () => void this.openBook() });
    this.addCommand({
      id: "create-bookspace",
      name: `Create ${MANIFEST_NAME} in this note's folder`,
      callback: () => this.createManifest(),
    });
  }

  /** Folder right-click, and the long-press menu in the mobile file explorer. */
  private registerFolderMenu(): void {
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFolder)) return;
        if (file.children.some((c) => c instanceof TFile && c.name === MANIFEST_NAME)) return; // already a Bookspace
        menu.addItem((item) =>
          item.setTitle("Make this a Bookspace").setIcon("book-open").onClick(() => void makeBook(this.app, file)),
        );
      }),
    );
  }

  /** Put the panel in the left sidebar (and so in the mobile drawer) without stealing focus. */
  private placePanel(): void {
    this.app.workspace.onLayoutReady(() => {
      if (!this.app.workspace.getLeavesOfType(VIEW_TYPE).length) {
        void this.app.workspace.getLeftLeaf(false)?.setViewState({ type: VIEW_TYPE });
      }
    });
  }

  /** Turn the active note's folder into a book. */
  private createManifest(): void {
    const folder = this.app.workspace.getActiveFile()?.parent;
    if (!folder) {
      new Notice("Open a note in the folder you want to turn into a book first.");
      return;
    }
    void makeBook(this.app, folder);
  }

  /** The glossary of the book owning the active page, else the last book shown. */
  private async openGlossaryOfBook(): Promise<void> {
    const roots = findManifests(this.app).map(rootOf);
    const active = this.app.workspace.getActiveFile();
    const root = (active && owningRoot(roots, active.path)) ?? loadLastRoot(this.app);
    if (root === null || !roots.includes(root)) {
      new Notice("Open a page of a book first.");
      return;
    }
    await openGlossary(this.app, root);
  }

  private async openBook(): Promise<void> {
    const root = await pickBook(this.app);
    if (root === null) return;
    (await this.activateView())?.showBook(root);
  }

  private async activateView(): Promise<BookspaceView | null> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      const created = workspace.getLeftLeaf(false);
      if (!created) return null;
      await created.setViewState({ type: VIEW_TYPE, active: true });
      leaf = created;
    }
    await workspace.revealLeaf(leaf);
    return leaf.view instanceof BookspaceView ? leaf.view : null;
  }
}
