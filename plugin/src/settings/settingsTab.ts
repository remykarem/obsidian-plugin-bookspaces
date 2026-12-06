// The plugin's settings tab: glossary term marks and the Glossary's definition patterns.

import { App, Plugin, PluginSettingTab, Setting, debounce } from "obsidian";
import type { GlossarySettings } from "../glossary";
import { settingsFor } from "../glossary";
import { termMarksFor, type TermMarksSettings } from "../termMarks";
import { showPageGlossary } from "../pageGlossary";
import { renderPatternRows, type PatternEditor } from "./patternRows";
import { renderBuiltins, renderTryIt } from "./patternTry";

/** The plugin, as the tab needs it: `saveGlossary` writes data.json. */
export type SettingsHost = Plugin & { saveGlossary(g: GlossarySettings): Promise<void>; saveTermMarks(s: TermMarksSettings): Promise<void> };

export const SAVE_DELAY_MS = 600;

export class BookspacesSettingTab extends PluginSettingTab {
  private working: GlossarySettings = settingsFor(this.app).get();
  private tryState = { text: "" };
  private dirty = false;
  private saveSoon = debounce(() => this.flush(), SAVE_DELAY_MS, true);

  constructor(app: App, private host: SettingsHost) {
    super(app, host);
  }

  display(): void {
    this.working = settingsFor(this.app).get();
    this.draw();
  }

  /** Typing is saved after a pause; leaving the tab saves at once. */
  hide(): void {
    this.saveSoon.cancel();
    if (this.dirty) this.flush();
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
    this.drawTermMarks(el);
    this.drawPageGlossary(el);
    new Setting(el)
      .setName("Imported glossaries")
      .setDesc("A book can use the glossary terms of other books. This is set per book: open the book's gear menu and choose Import glossary from…");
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
