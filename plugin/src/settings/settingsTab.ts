import { navSettingsFor, type NavSettings } from "../core/navSettings";
// The plugin's settings tab: glossary term marks and the Glossary's definition patterns.

import { App, Plugin, PluginSettingTab, Setting, debounce } from "obsidian";
import type { GlossarySettings } from "../glossary";
import { settingsFor } from "../glossary";
import {
  DEFAULT_RELATED_PAGES,
  DEFAULT_RELATED_TERMS,
  MAX_RELATED_PAGES,
  MAX_RELATED_TERMS,
  MIN_RELATED_PAGES,
  clampInt,
  relatedSettingsFor,
  type RelatedSettings,
} from "../core/relatedSettings";
import { termMarksFor, type TermMarksSettings } from "../termMarks";
import { showPageGlossary } from "../pageGlossary";
import { renderPatternRows, type PatternEditor } from "./patternRows";
import { renderBuiltins, renderTryIt } from "./patternTry";
import { relationSettingsFor, type RelationSettings } from "../core/relationSettings";
import { renderRelationsSettings, type RelationsEditor } from "./relationsSettings";

/** The plugin, as the tab needs it: `saveGlossary` writes data.json. */
export type SettingsHost = Plugin & { saveGlossary(g: GlossarySettings): Promise<void>; saveTermMarks(s: TermMarksSettings): Promise<void>; saveRelated(s: RelatedSettings): Promise<void>; saveNav(s: NavSettings): Promise<void>; saveRelations(s: RelationSettings): Promise<void> };

export const SAVE_DELAY_MS = 600;

export class BookspacesSettingTab extends PluginSettingTab {
  private working: GlossarySettings = settingsFor(this.app).get();
  private tryState = { text: "" };
  private dirty = false;
  private saveSoon = debounce(() => this.flush(), SAVE_DELAY_MS, true);
  private relatedDraft: { pages?: string; terms?: string } = {};
  private relatedSoon = debounce(() => this.flushRelated(), SAVE_DELAY_MS, true);
  private relatedInputs: { pages?: HTMLInputElement; terms?: HTMLInputElement } = {};

  private relWorking: RelationSettings = relationSettingsFor(this.app).get();
  private relTry = { text: "" };
  private relDirty = false;
  private relSave = debounce(() => this.flushRelations(), SAVE_DELAY_MS, true);

  constructor(app: App, private host: SettingsHost) {
    super(app, host);
  }

  display(): void {
    this.working = settingsFor(this.app).get();
    this.relWorking = relationSettingsFor(this.app).get();
    this.draw();
  }

  /** Typing is saved after a pause; leaving the tab saves at once. */
  hide(): void {
    this.saveSoon.cancel();
    if (this.dirty) this.flush();
    this.relatedSoon.cancel();
    this.flushRelated();
    this.relSave.cancel();
    if (this.relDirty) this.flushRelations();
  }

  private flushRelations(): void {
    this.relDirty = false;
    void this.host.saveRelations(this.relWorking);
  }

  private relationsEditor(): RelationsEditor {
    return {
      current: () => this.relWorking,
      commit: (next) => {
        this.relWorking = next;
        this.relSave.cancel();
        this.flushRelations();
        this.draw();
      },
      commitSoon: (next) => {
        this.relWorking = next;
        this.relDirty = true;
        this.relSave();
      },
    };
  }

  /** Save what was typed in the Related pages boxes: an invalid or out-of-range number becomes the default. */
  private flushRelated(): void {
    const d = this.relatedDraft;
    this.relatedDraft = {};
    if (d.pages === undefined && d.terms === undefined) return;
    const cur = relatedSettingsFor(this.app).get();
    const num = (t: string) => (t.trim() === "" ? NaN : Number(t));
    const next: RelatedSettings = {
      score: cur.score,
      pages: d.pages === undefined ? cur.pages : clampInt(num(d.pages), MIN_RELATED_PAGES, MAX_RELATED_PAGES, DEFAULT_RELATED_PAGES),
      terms: d.terms === undefined ? cur.terms : clampInt(num(d.terms), 0, MAX_RELATED_TERMS, DEFAULT_RELATED_TERMS),
    };
    if (this.relatedInputs.pages) this.relatedInputs.pages.value = String(next.pages);
    if (this.relatedInputs.terms) this.relatedInputs.terms.value = String(next.terms);
    void this.host.saveRelated(next);
  }

  private flush(): void {
    this.dirty = false;
    void this.host.saveGlossary(this.working);
  }

  private editor(): PatternEditor {
    return {
      current: () => this.working,
      commit: (next) => {
        this.working = next;
        this.saveSoon.cancel();
        this.flush();
        this.draw();
      },
      commitSoon: (next) => {
        this.working = next;
        this.dirty = true;
        this.saveSoon();
      },
    };
  }

  private draw(): void {
    const el = this.containerEl;
    el.empty();
    el.addClass("bookspaces-settings");
    new Setting(el).setName("Navigation").setHeading();
    new Setting(el)
      .setName("Show number of pages")
      .setDesc("Show how many pages a Bookspace has under its name in the Bookspaces list. Off by default. Applies to every Bookspace.")
      .addToggle((t) => t.setValue(navSettingsFor(this.app).get().pageCounts).onChange((v) => void this.host.saveNav({ pageCounts: v })));
    this.drawTermMarks(el);
    this.drawRelated(el);
    this.drawPageGlossary(el);
    new Setting(el)
      .setName("Imported Bookspaces")
      .setDesc("A book can use the glossary terms and pages of other Bookspaces (underlines, Glossary tabs, Related pages). This is set per book: open the book's gear menu and choose Import from other Bookspaces…");
    new Setting(el).setName("Glossary definition patterns").setHeading();
    el.createDiv({
      cls: "setting-item-description",
      text:
        "How the Glossary finds a term's definition on the line holding a bold term. Each pattern is a JavaScript regular expression (flag u) with named groups (?<term>…) and (?<def>…). Your patterns are tried first, in order; the first that matches wins. Without a match the Glossary shows the sentence around the term.",
    });
    this.drawBuiltinToggle(el);
    renderPatternRows(el.createDiv({ cls: "bookspaces-pattern-list" }), this.editor());
    new Setting(el).setName("Test a line").setHeading();
    renderTryIt(el.createDiv(), () => this.working, this.tryState);
    new Setting(el).setName("Built-in patterns").setHeading();
    renderBuiltins(el.createDiv({ cls: "bookspaces-builtin-list" }));
    renderRelationsSettings(el.createDiv(), this.relationsEditor(), this.relTry);
  }

  private drawTermMarks(el: HTMLElement): void {
    new Setting(el).setName("Glossary term marks").setHeading();
    new Setting(el)
      .setName("Underline glossary terms")
      .setDesc(
        "In a page of a book, underline that book's glossary terms and show a ? icon after each. Hover the term for its definition; click the icon to open it in the Glossary. Applies to every book.",
      )
      .addToggle((t) =>
        t.setValue(termMarksFor(this.app).enabled).onChange((v) => void this.host.saveTermMarks({ enabled: v })),
      );
  }

  private drawRelated(el: HTMLElement): void {
    const cur = relatedSettingsFor(this.app).get();
    const box = (setting: Setting, key: "pages" | "terms", value: number, min: number, max: number) =>
      setting.addText((t) => {
        t.inputEl.type = "number";
        t.inputEl.inputMode = "numeric";
        t.inputEl.min = String(min);
        t.inputEl.max = String(max);
        t.inputEl.step = "1";
        this.relatedInputs[key] = t.inputEl;
        t.setValue(String(value)).onChange((v) => {
          this.relatedDraft[key] = v;
          this.relatedSoon();
        });
      });
    new Setting(el).setName("Related pages").setHeading();
    box(
      new Setting(el).setName("Related pages shown").setDesc(`How many related pages the block lists (${MIN_RELATED_PAGES} to ${MAX_RELATED_PAGES}). Default ${DEFAULT_RELATED_PAGES}.`),
      "pages", cur.pages, MIN_RELATED_PAGES, MAX_RELATED_PAGES,
    );
    box(
      new Setting(el)
        .setName("Shared terms shown per page")
        .setDesc(`How many shared terms each related page lists, rarest first (0 to ${MAX_RELATED_TERMS}). 0 shows all. Default ${DEFAULT_RELATED_TERMS}.`),
      "terms", cur.terms, 0, MAX_RELATED_TERMS,
    );
    new Setting(el)
      .setName("Show similarity score")
      .setDesc("Show a percentage on each related page: how alike it is to the page you are reading. On by default.")
      .addToggle((t) => t.setValue(cur.score).onChange((v) => void this.host.saveRelated({ ...relatedSettingsFor(this.app).get(), score: v })));
    el.createDiv({ cls: "setting-item-description", text: "Related pages is switched on or off for each book, in the book's gear menu. These settings apply to every book." });
  }

  private drawPageGlossary(el: HTMLElement): void {
    new Setting(el)
      .setName("Page glossary")
      .setDesc("The tab in the right sidebar listing the glossary terms of the page you are reading. Close it and it stays closed; this brings it back.")
      .addButton((b) => b.setButtonText("Show Page glossary in the right sidebar").onClick(() => void showPageGlossary(this.app)));
  }

  private drawBuiltinToggle(el: HTMLElement): void {
    new Setting(el)
      .setName("Use built-in patterns")
      .setDesc("Tried after yours: **term** — def, **term** – def, **term** - def, **term**: def and **term:** def.")
      .addToggle((t) => t.setValue(this.working.useBuiltins).onChange((v) => this.editor().commit({ ...this.working, useBuiltins: v })));
  }
}
