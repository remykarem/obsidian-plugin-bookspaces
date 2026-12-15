// The Relations part of the settings tab (SPEC 6n): per relation, a switch for the built-in patterns, the built-ins as read-only
// templates and the user's own templates as rows, and a "Test a line" box. Templates are the simple `{term}` (and optional `{facet}`) form of
// `core/patternTemplate`; no regular expression is shown.

import { Setting } from "obsidian";
import { compileTemplate, TEMPLATE_MAX, templateFromName } from "../core/patternTemplate";
import { TEMPLATES_MAX, type RelationSettings } from "../core/relationSettings";
import { LEAD_INS, RELATION_TAGS, TEMPLATE_PLACEHOLDERS, effectiveLeadIns, labelsOf, testLeadIn, type RelationTag } from "../core/relations";

/** What the renderer may do to the settings being edited (the tab implements it, as for the Glossary's patterns). */
export interface RelationsEditor {
  current(): RelationSettings;
  /** Save a structural change now and redraw. */
  commit(next: RelationSettings): void;
  /** Save a typing change soon, without redrawing (the text box keeps focus). */
  commitSoon(next: RelationSettings): void;
}

export const TEMPLATE_EXAMPLE = "Types of {term}";
export const TEMPLATE_FACET_EXAMPLE = "Types of {term} by {facet}";

const PLURAL = (tag: RelationTag): string => labelsOf(tag).down;

/** What the current patterns make of a typed line. */
export function describeRelationTry(line: string, s: RelationSettings): string {
  if (!line.trim()) return "";
  const { patterns } = effectiveLeadIns(s);
  const hit = testLeadIn(line, patterns);
  if (!hit) return "No relation: this line does not start a list of kinds, parts, examples or properties.";
  const p = patterns.find((x) => x.relation === hit.relation && x.name === hit.pattern);
  const facet = hit.facet ? ` Facet: by ${hit.facet}.` : "";
  return `${labelsOf(hit.relation).tree(hit.subject)}. Subject: ${hit.subject}.${facet} Matched ${p?.builtin ? "built-in" : "your"} pattern "${templateFromName(hit.pattern)}".`;
}

/** The message under one template row. */
export function templateMessage(t: string): { kind: "error" | "ok" | "hint"; text: string } {
  if (!t.trim()) return { kind: "hint", text: `Type a template with {term} where the subject goes, such as ${TEMPLATE_EXAMPLE}. You may add {facet} where a facet goes, such as ${TEMPLATE_FACET_EXAMPLE}.` };
  const made = compileTemplate(t, { placeholders: TEMPLATE_PLACEHOLDERS });
  return "error" in made ? { kind: "error", text: `${made.error} This template is ignored until it is fixed.` } : { kind: "ok", text: "Valid." };
}

const showMessage = (el: HTMLElement, m: { kind: string; text: string }): void => {
  el.className = `bookspaces-pattern-msg is-${m.kind}`;
  el.textContent = m.text;
};

function withTemplates(s: RelationSettings, tag: RelationTag, list: string[]): RelationSettings {
  return { ...s, templates: { ...s.templates, [tag]: list } };
}

function drawRow(host: HTMLElement, ed: RelationsEditor, tag: RelationTag, i: number): void {
  const row = host.createDiv({ cls: "bookspaces-pattern-row" });
  const msg = row.createDiv();
  const text = ed.current().templates[tag][i];
  new Setting(row)
    .setClass("bookspaces-pattern-setting")
    .addText((t) => {
      t.setValue(text).setPlaceholder(TEMPLATE_EXAMPLE);
      t.inputEl.addClass("bookspaces-pattern-input");
      t.inputEl.maxLength = TEMPLATE_MAX + 50; // a longer one is reported, not cut
      t.inputEl.setAttribute("spellcheck", "false");
      t.inputEl.setAttribute("autocapitalize", "off");
      t.onChange((v) => {
        showMessage(msg, templateMessage(v));
        const cur = ed.current();
        ed.commitSoon(withTemplates(cur, tag, cur.templates[tag].map((x, n) => (n === i ? v : x))));
      });
    })
    .addExtraButton((b) =>
      b.setIcon("trash").setTooltip("Delete").onClick(() => {
        const cur = ed.current();
        ed.commit(withTemplates(cur, tag, cur.templates[tag].filter((_x, n) => n !== i)));
      }),
    );
  showMessage(msg, templateMessage(text));
}

function drawBlock(host: HTMLElement, ed: RelationsEditor, tag: RelationTag): void {
  const s = ed.current();
  new Setting(host).setName(PLURAL(tag)).setHeading();
  new Setting(host)
    .setName("Use the built-in patterns")
    .setDesc("Tried after yours. Turn off to read only your own templates.")
    .addToggle((t) => t.setValue(s.builtins[tag]).onChange((v) => ed.commit({ ...ed.current(), builtins: { ...ed.current().builtins, [tag]: v } })));
  for (const b of LEAD_INS[tag]) {
    new Setting(host)
      .setName("Built-in")
      .addText((t) => {
        t.setValue(templateFromName(b.name));
        t.inputEl.readOnly = true;
        t.inputEl.addClass("bookspaces-pattern-input");
      });
  }
  const list = host.createDiv({ cls: "bookspaces-pattern-list" });
  if (!s.templates[tag].length) list.createDiv({ cls: "bookspaces-pattern-empty", text: "No templates of your own yet. Yours are tried first, in this order; the first that matches wins." });
  s.templates[tag].forEach((_t, i) => drawRow(list, ed, tag, i));
  new Setting(host).addButton((b) =>
    b
      .setButtonText("Add template")
      .setCta()
      .setDisabled(s.templates[tag].length >= TEMPLATES_MAX)
      .onClick(() => ed.commit(withTemplates(ed.current(), tag, [...ed.current().templates[tag], ""]))),
  );
}

/** The whole Relations section. `state.text` keeps what was typed in the test box across redraws. */
export function renderRelationsSettings(host: HTMLElement, ed: RelationsEditor, state: { text: string }): void {
  new Setting(host).setName("Relations").setHeading();
  host.createDiv({
    cls: "setting-item-description",
    text:
      "How the Relations view finds a list: a line such as Types of queue: followed by a list. Write your own line starts as templates: ordinary words with {term} where the subject goes, such as Types of {term}, and optionally {facet} where the axis of the list goes, such as Types of {term} by {facet} (a list that says by use case is then shown as its own group, by use case; the built-in patterns already read by lines like this). Spaces match any spaces, capitals do not matter, an a, an or the before the subject is allowed, and the template must match the whole line. Yours are tried before the built-in ones. Changing them reads the pages again.",
  });
  host.createDiv({
    cls: "setting-item-description",
    text:
      "These settings only decide which line starts a relation. The list after it is always read the same way: it must be a bullet or numbered list directly after the line (blank lines and #tag lines in between are fine; sub-headings are not read yet). Only its top-level items count, and nested items are treated as detail. Each item is named by its first bold term, or else by its text up to the first dash or colon; the rest is shown in grey. A name that is a defined term, an alias included, becomes a link; otherwise it stays plain text.",
  });
  new Setting(host).setName("Test a line").setHeading();
  let out: HTMLElement | null = null;
  new Setting(host)
    .setName("Try it")
    .setDesc("Type a line from a page, such as: Types of claim:")
    .addText((t) => {
      t.setValue(state.text).setPlaceholder("Types of claim:");
      t.inputEl.addClass("bookspaces-pattern-input");
      t.onChange((v) => {
        state.text = v;
        out?.setText(describeRelationTry(v, ed.current()));
      });
    });
  out = host.createDiv({ cls: "bookspaces-try-result", text: describeRelationTry(state.text, ed.current()) });
  for (const tag of RELATION_TAGS) drawBlock(host, ed, tag);
}
