// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetWorld } from "../helpers/panel";
import { FakeApp } from "../helpers/fakeApp";
import { Plugin } from "../helpers/obsidian";
import { click, type as typeInto } from "../helpers/events";
import { relationSettingsFor, relationSettingsFromData } from "../../src/core/relationSettings";
import { saveRelationSettings } from "../../src/settings/relationsData";
import { saveGlossarySettings } from "../../src/glossary/pluginData";
import { BookspacesSettingTab, SAVE_DELAY_MS, type SettingsHost } from "../../src/settings/settingsTab";
import { describeRelationTry, templateMessage } from "../../src/settings/relationsSettings";

beforeEach(() => resetWorld());

function tab(data: unknown = null) {
  const app = new FakeApp();
  const plugin = new Plugin(app);
  plugin.data = data;
  const p = plugin as Plugin & SettingsHost;
  p.saveGlossary = (g) => saveGlossarySettings(p as never, g);
  p.saveRelations = (s) => saveRelationSettings(p as never, s);
  relationSettingsFor(app).set(relationSettingsFromData(data));
  const t = new BookspacesSettingTab(app as never, p);
  document.body.appendChild(t.containerEl);
  t.display();
  return { app, plugin, t };
}

/** The settings of the Relations section (the last one of the tab). */
const items = (t: BookspacesSettingTab) => {
  const all = [...t.containerEl.querySelectorAll<HTMLElement>(".setting-item")];
  return all.slice(all.findIndex((s) => s.classList.contains("setting-item-heading") && s.querySelector(".setting-item-name")!.textContent === "Relations"));
};
const heading = (t: BookspacesSettingTab, name: string) => items(t).find((s) => s.classList.contains("setting-item-heading") && s.querySelector(".setting-item-name")!.textContent === name)!;
/** The elements between a heading of the Relations section and the next one. */
function block(t: BookspacesSettingTab, name: string): HTMLElement[] {
  const all = items(t);
  const start = all.indexOf(heading(t, name));
  const out: HTMLElement[] = [];
  for (const el of all.slice(start + 1)) {
    if (el.classList.contains("setting-item-heading")) break;
    out.push(el);
  }
  return out;
}
const rowsOf = (t: BookspacesSettingTab, name: string) => block(t, name).filter((s) => s.classList.contains("bookspaces-pattern-setting"));
const stored = (p: Plugin) => (p.data as { relations?: ReturnType<typeof relationSettingsFromData> }).relations;

describe("rendering", () => {
  it("has a Relations heading, a description and one block per relation named by its plural", () => {
    const { t } = tab();
    expect(heading(t, "Relations")).toBeTruthy();
    expect(t.containerEl.textContent).toContain("Types of {term}");
    for (const n of ["Kinds", "Parts", "Examples", "Properties"]) expect(heading(t, n)).toBeTruthy();
  });
  it("each block has the built-in toggle (on) and the built-ins as read-only templates", () => {
    const { t } = tab();
    const kinds = block(t, "Kinds");
    expect(kinds[0].querySelector(".setting-item-name")!.textContent).toBe("Use the built-in patterns");
    expect(kinds[0].querySelector<HTMLInputElement>("input")!.checked).toBe(true);
    const ro = kinds.map((k) => k.querySelector<HTMLInputElement>("input[type=text]")).filter((i) => i?.readOnly);
    expect(ro.map((i) => i!.value)).toEqual([
      "Types of {term} by {facet}", "Kinds of {term} by {facet}", "{term} types by {facet}", "{term} kinds by {facet}",
      "Types of {term}", "Kinds of {term}", "{term} types", "{term} kinds",
    ]);
    expect(block(t, "Properties").filter((k) => k.querySelector<HTMLInputElement>("input[type=text]")?.readOnly).map((k) => k.querySelector<HTMLInputElement>("input")!.value)).toEqual([
      "Properties of {term} by {facet}",
      "Qualities of {term} by {facet}",
      "Characteristics of {term} by {facet}",
      "Attributes of {term} by {facet}",
      "Properties of {term}",
      "Qualities of {term}",
      "Characteristics of {term}",
      "Attributes of {term}",
      "{term} has the following properties",
      "{term} has the following qualities",
      "{term} has the following characteristics",
    ]);
    const lines = (n: string) => block(t, n).filter((k) => k.querySelector<HTMLInputElement>("input[type=text]")?.readOnly).map((k) => k.querySelector<HTMLInputElement>("input")!.value);
    expect(lines("Examples")).toEqual([
      "Examples of {term} by {facet}", "Example of {term} by {facet}", "{term} examples by {facet}",
      "Eg. of {term}", "Example of {term}", "Examples of {term}", "{term} examples",
    ]);
    expect(lines("Parts").slice(0, 3)).toEqual(["Parts of {term} by {facet}", "Components of {term} by {facet}", "{term} parts by {facet}"]);
  });
  it("the description tells about {facet}", () => {
    const { t } = tab();
    const all = t.containerEl.textContent!;
    expect(all).toContain("Types of {term} by {facet}");
    expect(all).toContain("The list after it is always read the same way");
  });
  it("shows no word 'entry' or 'entries' and no regular expression syntax", () => {
    const { t } = tab({ relations: { templates: { taxonomy: ["Sorts of {term}"] } } });
    const all = t.containerEl.textContent!;
    const text = all.slice(all.indexOf("RelationsHow the Relations"));
    expect(text.length).toBeGreaterThan(500);
    expect(/entry|entries/i.test(text)).toBe(false);
    expect(text).not.toMatch(/\(\?<|regular expression|\\s/);
  });
  it("shows stored templates in rows and an invalid one with an error", () => {
    const { t } = tab({ relations: { templates: { taxonomy: ["Sorts of {term}", "no placeholder"] } } });
    const rows = rowsOf(t, "Kinds");
    expect(rows.map((r) => r.querySelector("input")!.value)).toEqual(["Sorts of {term}", "no placeholder"]);
    const msgs = [...t.containerEl.querySelectorAll(".bookspaces-pattern-msg")].slice(-2).map((m) => [m.className, m.textContent]);
    expect(msgs[0]).toEqual(["bookspaces-pattern-msg is-ok", "Valid."]);
    expect(msgs[1][0]).toBe("bookspaces-pattern-msg is-error");
    expect(msgs[1][1]).toContain("Missing {term}");
    expect(msgs[1][1]).toContain("ignored");
  });
  it("a block without templates says so", () => {
    const { t } = tab();
    expect(t.containerEl.textContent).toContain("No templates of your own yet");
  });
  it("shows a stored off built-ins toggle", () => {
    const { t } = tab({ relations: { builtins: { anatomy: false } } });
    expect(block(t, "Parts")[0].querySelector<HTMLInputElement>("input")!.checked).toBe(false);
    expect(block(t, "Kinds")[0].querySelector<HTMLInputElement>("input")!.checked).toBe(true);
  });
});

describe("editing", () => {
  const addButton = (t: BookspacesSettingTab, name: string) => block(t, name).find((s) => s.querySelector("button")?.textContent === "Add template")!.querySelector("button")!;

  it("Add template adds an empty row with a hint and saves at once", async () => {
    const { t, plugin } = tab({ other: 1 });
    click(addButton(t, "Examples"));
    expect(rowsOf(t, "Examples")).toHaveLength(1);
    expect([...t.containerEl.querySelectorAll(".bookspaces-pattern-msg.is-hint")].pop()!.textContent).toContain("{term}");
    await vi.waitFor(() => expect(stored(plugin)!.templates.example).toEqual([""]));
    expect((plugin.data as { other: number }).other).toBe(1);
  });

  it("typing updates the message live and saves after a pause", async () => {
    vi.useFakeTimers();
    try {
      const { t, plugin, app } = tab({ relations: { templates: { example: [""] } } });
      const input = rowsOf(t, "Examples")[0].querySelector("input")!;
      typeInto(input, "Instances of");
      expect([...t.containerEl.querySelectorAll(".bookspaces-pattern-msg.is-error")].pop()!.textContent).toContain("Missing {term}");
      typeInto(input, "Instances of {term}");
      expect([...t.containerEl.querySelectorAll(".bookspaces-pattern-msg.is-ok")].pop()).toBeTruthy();
      expect(stored(plugin)!.templates.example).toEqual([""]); // not saved yet
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS + 50);
      await vi.runAllTimersAsync();
      expect(stored(plugin)!.templates.example).toEqual(["Instances of {term}"]);
      expect(relationSettingsFor(app).get().templates.example).toEqual(["Instances of {term}"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaving the tab saves a pending edit", async () => {
    const { t, plugin } = tab({ relations: { templates: { property: [""] } } });
    typeInto(rowsOf(t, "Properties")[0].querySelector("input")!, "Traits of {term}");
    t.hide();
    await vi.waitFor(() => expect(stored(plugin)!.templates.property).toEqual(["Traits of {term}"]));
  });

  it("Delete removes the row and saves", async () => {
    const { t, plugin } = tab({ relations: { templates: { taxonomy: ["A {term}", "B {term}"] } } });
    const del = rowsOf(t, "Kinds")[0].querySelector<HTMLElement>(".extra-setting-button, .clickable-icon, button")!;
    click(del);
    expect(rowsOf(t, "Kinds").map((r) => r.querySelector("input")!.value)).toEqual(["B {term}"]);
    await vi.waitFor(() => expect(stored(plugin)!.templates.taxonomy).toEqual(["B {term}"]));
  });

  it("the built-ins toggle saves", async () => {
    const { t, plugin, app } = tab();
    const cb = block(t, "Kinds")[0].querySelector("input")!;
    cb.checked = false;
    cb.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(stored(plugin)!.builtins.taxonomy).toBe(false));
    expect(relationSettingsFor(app).get().builtins.taxonomy).toBe(false);
    expect(stored(plugin)!.builtins.anatomy).toBe(true);
  });
});

describe("Test a line", () => {
  const out = (t: BookspacesSettingTab) => [...t.containerEl.querySelectorAll(".bookspaces-try-result")].pop()!.textContent;
  const box = (t: BookspacesSettingTab) => items(t).find((s) => s.querySelector(".setting-item-name")!.textContent === "Try it")!.querySelector("input")!;

  it("names the relation, the subject and the built-in pattern", () => {
    const { t } = tab();
    expect(out(t)).toBe("");
    typeInto(box(t), "Types of claim:");
    expect(out(t)).toContain("Kinds of claim");
    expect(out(t)).toContain("Subject: claim");
    expect(out(t)).toContain('built-in pattern "Types of {term}"');
  });
  it("shows the facet when the line names one", () => {
    const { t } = tab();
    typeInto(box(t), "Kinds of claim by use case:");
    expect(out(t)).toContain("Kinds of claim. Subject: claim. Facet: by use case.");
    expect(out(t)).toContain('built-in pattern "Kinds of {term} by {facet}"');
    typeInto(box(t), "Kinds of claim:");
    expect(out(t)).not.toContain("Facet");
  });
  it("a template of your own may use {facet}", () => {
    const { t } = tab({ relations: { templates: { taxonomy: ["Sorts of {term} along {facet}"] } } });
    typeInto(box(t), "Sorts of claim along time");
    expect(out(t)).toContain("Subject: claim. Facet: by time.");
    expect(out(t)).toContain('your pattern "Sorts of {term} along {facet}"');
  });
  it("says No relation for another line", () => {
    const { t } = tab();
    typeInto(box(t), "Hello there");
    expect(out(t)).toMatch(/^No relation/);
  });
  it("uses the typed templates and says it is yours", () => {
    const { t } = tab({ relations: { templates: { property: ["Traits of {term}"] } } });
    typeInto(box(t), "Traits of a cat");
    expect(out(t)).toContain("Properties of cat");
    expect(out(t)).toContain('your pattern "Traits of {term}"');
  });
  it("follows the built-ins toggle and a template typed in a row", () => {
    const { t } = tab({ relations: { builtins: { taxonomy: false } } });
    typeInto(box(t), "Types of claim");
    expect(out(t)).toMatch(/^No relation/);
    click(block(t, "Kinds").find((s) => s.querySelector("button")?.textContent === "Add template")!.querySelector("button")!);
    typeInto(rowsOf(t, "Kinds")[0].querySelector("input")!, "Types of {term}");
    typeInto(box(t), "Types of claim");
    expect(out(t)).toContain("Kinds of claim");
  });
  it("keeps the typed line across a redraw", () => {
    const { t } = tab();
    typeInto(box(t), "Parts of engine");
    click(block(t, "Kinds").find((s) => s.querySelector("button")?.textContent === "Add template")!.querySelector("button")!);
    expect(box(t).value).toBe("Parts of engine");
    expect(out(t)).toContain("Parts of engine");
  });
});

describe("helpers", () => {
  it("describeRelationTry is empty for a blank line", () => {
    expect(describeRelationTry("  ", relationSettingsFromData(null))).toBe("");
  });
  it("templateMessage: hint, error, ok", () => {
    expect(templateMessage("").kind).toBe("hint");
    expect(templateMessage("x").kind).toBe("error");
    expect(templateMessage("x {term}").kind).toBe("ok");
    expect(templateMessage("x {term} by {facet}")).toEqual({ kind: "ok", text: "Valid." });
    expect(templateMessage("").text).toContain("{facet}");
    expect(templateMessage("x {facet}").kind).toBe("error");
    expect(templateMessage("x {term} {facet} {facet}").text).toContain("more than once");
    expect(templateMessage("x {term} {other}").text).toContain("{term} and {facet}");
  });
});
