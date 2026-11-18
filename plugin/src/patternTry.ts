// The settings tab's "Try it" box and read-only list of the built-in patterns.

import { Setting } from "obsidian";
import { tryLine } from "./glossaryDefinition";
import { cleanInline } from "./glossaryInline";
import { BUILTINS, compilePatterns, type GlossarySettings } from "./glossaryPatterns";

/** Describe what the current patterns make of a typed line. */
export function describeTry(line: string, s: GlossarySettings): string {
  if (!line.trim()) return "";
  const r = tryLine(line, compilePatterns(s).compiled);
  if (!r) return "No pattern matches this line, so the glossary would show the sentence around the bold term.";
  const def = cleanInline(r.def);
  return `Matched ${r.builtin ? "built-in" : "your"} pattern "${r.name}". Term: ${cleanInline(r.term)}. Definition: ${def || "(empty: shown as a lone term)"}`;
}

/** `state.text` keeps what was typed across redraws. */
export function renderTryIt(host: HTMLElement, getSettings: () => GlossarySettings, state: { text: string }): void {
  let out: HTMLElement | null = null;
  new Setting(host)
    .setName("Try it")
    .setDesc("Type a line from a page, such as: - **TLS** — a protocol for secure connections")
    .addText((t) => {
      t.setValue(state.text).setPlaceholder("**term** — definition");
      t.inputEl.addClass("bookspaces-pattern-input");
      t.onChange((v) => {
        state.text = v;
        out?.setText(describeTry(v, getSettings()));
      });
    });
  out = host.createDiv({ cls: "bookspaces-try-result", text: describeTry(state.text, getSettings()) });
}

/** The built-ins, one read-only box each so they can be selected and copied. */
export function renderBuiltins(host: HTMLElement): void {
  for (const b of BUILTINS) {
    new Setting(host)
      .setName(b.name)
      .setDesc(b.stoplist ? "Skips labels such as Note, Tip, Warning, Example, Summary, See also, To do." : "")
      .addText((t) => {
        t.setValue(b.source);
        t.inputEl.readOnly = true;
        t.inputEl.addClass("bookspaces-pattern-input");
      });
  }
}
