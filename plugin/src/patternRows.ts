// The settings tab's list of user definition patterns: one row each with an enable toggle, the regex,
// move up / down and delete, and a live message under it.

import { Setting } from "obsidian";
import { compileSource, PATTERN_COUNT_MAX, type GlossarySettings, type PatternEntry } from "./glossaryPatterns";
import { isSlow } from "./patternProbe";

/** What the row renderer may do to the settings being edited. */
export interface PatternEditor {
  current(): GlossarySettings;
  /** Save a structural change now and redraw the tab. */
  commit(next: GlossarySettings): void;
  /** Save a typing change soon, without redrawing (the text box keeps focus). */
  commitSoon(next: GlossarySettings): void;
}

export const EXAMPLE = "^\\*\\*(?<term>.+?)\\*\\*\\s*[—–-]\\s*(?<def>.+)$";

const slowMemo = new Map<string, boolean>();

/** Slow-pattern warning, measured once per source and remembered. */
export function slowCached(source: string, measure: boolean): boolean | undefined {
  if (!slowMemo.has(source) && measure) {
    const made = compileSource(source);
    slowMemo.set(source, !("error" in made) && isSlow(made.re));
  }
  return slowMemo.get(source);
}

export interface RowMessage {
  kind: "error" | "warn" | "ok" | "hint";
  text: string;
}

export function messageFor(p: PatternEntry, measure: boolean): RowMessage {
  if (!p.source.trim()) return { kind: "hint", text: "Enter a regular expression with (?<term>…) and (?<def>…)." };
  const made = compileSource(p.source);
  if ("error" in made) return { kind: "error", text: made.error };
  if (p.enabled && slowCached(p.source, measure)) {
    return { kind: "warn", text: "Slow: this pattern took over 30 ms on a test line and may freeze the glossary. Simplify it (avoid nested repeats like (a+)+)." };
  }
  return { kind: "ok", text: p.enabled ? "Valid." : "Valid (turned off)." };
}

const withAt = (list: PatternEntry[], i: number, p: PatternEntry) => list.map((x, n) => (n === i ? p : x));

export function movePattern(list: PatternEntry[], i: number, by: -1 | 1): PatternEntry[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

function showMessage(el: HTMLElement, m: RowMessage): void {
  el.className = `bookspaces-pattern-msg is-${m.kind}`;
  el.textContent = m.text;
}

function drawRow(host: HTMLElement, ed: PatternEditor, i: number): void {
  const s = ed.current();
  const p = s.patterns[i];
  const row = host.createDiv({ cls: "bookspaces-pattern-row" });
  const msg = row.createDiv();
  const set = (patterns: PatternEntry[]) => ({ ...s, patterns });
  new Setting(row)
    .setClass("bookspaces-pattern-setting")
    .addToggle((t) => t.setValue(p.enabled).setTooltip("Use this pattern").onChange((v) => ed.commit(set(withAt(s.patterns, i, { ...p, enabled: v })))))
    .addText((t) => {
      t.setValue(p.source).setPlaceholder(EXAMPLE);
      t.inputEl.addClass("bookspaces-pattern-input");
      t.inputEl.setAttribute("spellcheck", "false");
      t.inputEl.setAttribute("autocapitalize", "off");
      t.onChange((v) => {
        const cur = { ...p, source: v };
        showMessage(msg, messageFor(cur, false));
        ed.commitSoon(set(withAt(ed.current().patterns, i, cur)));
      });
    })
    .addExtraButton((b) => b.setIcon("arrow-up").setTooltip("Move up").setDisabled(i === 0).onClick(() => ed.commit(set(movePattern(s.patterns, i, -1)))))
    .addExtraButton((b) => b.setIcon("arrow-down").setTooltip("Move down").setDisabled(i === s.patterns.length - 1).onClick(() => ed.commit(set(movePattern(s.patterns, i, 1)))))
    .addExtraButton((b) => b.setIcon("trash").setTooltip("Delete").onClick(() => ed.commit(set(s.patterns.filter((_x, n) => n !== i)))));
  showMessage(msg, messageFor(p, true));
}

/** The ordered list of user patterns and the "Add pattern" button. */
export function renderPatternRows(host: HTMLElement, ed: PatternEditor): void {
  const s = ed.current();
  if (!s.patterns.length) host.createDiv({ cls: "bookspaces-pattern-empty", text: "No patterns of your own yet. Yours are tried first, in this order; the first that matches wins." });
  s.patterns.forEach((_p, i) => drawRow(host, ed, i));
  new Setting(host).addButton((b) =>
    b
      .setButtonText("Add pattern")
      .setCta()
      .setDisabled(s.patterns.length >= PATTERN_COUNT_MAX)
      .onClick(() => ed.commit({ ...s, patterns: [...s.patterns, { source: "", enabled: true }] })),
  );
}
