// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { GlossaryView } from "../../src/glossary/glossaryView";
import { glossaryFromData } from "../../src/glossary/glossaryPatterns";
import { settingsFor } from "../../src/glossary/glossarySettings";
import { saveTermMarks } from "../../src/termMarks";
import { saveGlossarySettings } from "../../src/glossary/pluginData";
import { SAVE_DELAY_MS, BookspacesSettingTab, type SettingsHost } from "../../src/settings/settingsTab";
import { click, type as typeInto } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { Plugin, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { mount, resetWorld, settle } from "../helpers/panel";

beforeEach(resetWorld);

const file = (app: FakeApp, path: string) => app.vault.getAbstractFileByPath(path) as TFile;
const OK = "^\\*\\*(?<term>.+?)\\*\\*\\s*=>\\s*(?<def>.+)$";

async function vault(): Promise<FakeApp> {
  const app = makeVault();
  await app.vault.modify(file(app, "Guide/Intro.md"), "# Welcome\n\nA line **some keyword phrase** — xxx\n\n- **Arrow** => points\n\n**Note:** hush\n");
  return app;
}

async function openView(app: FakeApp) {
  const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root: "Guide" }, {} as never);
  await settle(600);
  return { v, el: v.contentEl, entries: () => [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].map((e) => e.textContent) };
}

describe("Glossary page with definition patterns", () => {
  it("shows `term — definition`, with no repeated term, and drops the Note label", async () => {
    const g = await openView(await vault());
    expect(g.entries()).toContain("some keyword phrase — xxx");
    expect(g.entries().some((t) => t!.startsWith("Note"))).toBe(false);
    const e = [...g.el.querySelectorAll(".bookspaces-glossary-entry")].find((x) => x.textContent!.startsWith("some keyword"))!;
    expect(e.querySelector(".bookspaces-glossary-sentence strong")).toBeNull();
  });

  it("the filter matches the definition", async () => {
    const g = await openView(await vault());
    typeInto(g.el.querySelector<HTMLInputElement>(".bookspaces-glossary-filter")!, "xxx");
    expect(g.entries()).toEqual(["some keyword phrase — xxx"]);
  });

  it("refreshes an open page when the patterns change", async () => {
    const app = await vault();
    const g = await openView(app);
    expect(g.entries()).toContain("Arrow — Arrow => points");
    settingsFor(app).set({ patterns: [{ source: OK, enabled: true }] });
    await settle(900);
    expect(g.entries()).toContain("Arrow — points");
    settingsFor(app).set({ useBuiltins: false });
    await settle(900);
    expect(g.entries()).toContain("some keyword phrase — A line some keyword phrase — xxx");
  });

  it("the panel's Glossary row follows a settings change", async () => {
    const app = await vault();
    for (const p of ["Guide/Basics.md", "Guide/Extra.md"]) await app.vault.modify(file(app, p), "text");
    await app.vault.modify(file(app, "Guide/Intro.md"), "**Key** is **Foo**: bar");
    const p = await mount(app, { root: "Guide" });
    expect(p.el.querySelector(".bookspaces-glossary")).not.toBeNull();
    settingsFor(app).set({ useBuiltins: false });
    await settle(900);
    expect(p.el.querySelector(".bookspaces-glossary")).not.toBeNull(); // Key still a sentence term
  });
});

// ------------------------------------------------------------------ settings tab
function setup(data: unknown = null) {
  const app = new (makeVault().constructor as new () => FakeApp)();
  const plugin = new Plugin(app) as Plugin & SettingsHost;
  plugin.data = data;
  plugin.saveGlossary = (g) => saveGlossarySettings(plugin as never, g);
  plugin.saveTermMarks = (s) => saveTermMarks(plugin as never, s);
  settingsFor(app).set(glossaryFromData(data));
  const tab = new BookspacesSettingTab(app as never, plugin);
  document.body.appendChild(tab.containerEl);
  tab.display();
  const el = tab.containerEl;
  return {
    app, plugin, tab, el,
    rows: () => [...el.querySelectorAll<HTMLElement>(".bookspaces-pattern-row")],
    saved: () => glossaryFromData(plugin.data),
    msg: (i: number) => el.querySelectorAll(".bookspaces-pattern-row")[i].querySelector(".bookspaces-pattern-msg")!.textContent,
    input: (i: number) => el.querySelectorAll(".bookspaces-pattern-row")[i].querySelector<HTMLInputElement>("input[type=text]")!,
    btn: (label: string) => [...el.querySelectorAll<HTMLElement>("button, [aria-label]")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!,
  };
}
const nth = (row: HTMLElement, label: string) => row.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const withData = { glossary: { useBuiltins: true, patterns: [{ source: OK, enabled: true }, { source: "(", enabled: true }, { source: "(?<term>a)", enabled: false }] } };

describe("settings tab", () => {
  it("renders a row per pattern with its validation message", () => {
    const t = setup(withData);
    expect(t.rows()).toHaveLength(3);
    expect(t.input(0).value).toBe(OK);
    expect(t.input(0).classList.contains("bookspaces-pattern-input")).toBe(true);
    expect(t.msg(0)).toBe("Valid.");
    expect(t.msg(1)).toContain("Syntax error");
    expect(t.msg(2)).toBe("Missing named group: (?<def>…).");
  });

  it("lists the built-ins read-only and the stoplist hint", () => {
    const t = setup();
    const boxes = [...t.el.querySelectorAll<HTMLInputElement>(".bookspaces-builtin-list input")];
    expect(boxes).toHaveLength(5);
    expect(boxes.every((b) => b.readOnly && b.value.includes("(?<term>"))).toBe(true);
    expect(t.el.textContent).toContain("Skips labels such as Note");
  });

  it("add pattern appends an empty row and saves", async () => {
    const t = setup();
    click(t.btn("Add pattern"));
    await settle();
    expect(t.rows()).toHaveLength(1);
    expect(t.msg(0)).toContain("Enter a regular expression");
    expect(t.saved().patterns).toEqual([{ source: "", enabled: true }]);
  });

  it("move up / down reorder and save; the ends are disabled", async () => {
    const t = setup(withData);
    expect(nth(t.rows()[0], "Move up").hasAttribute("data-disabled")).toBe(true);
    expect(nth(t.rows()[2], "Move down").hasAttribute("data-disabled")).toBe(true);
    click(nth(t.rows()[0], "Move down"));
    await settle();
    expect(t.saved().patterns.map((p) => p.source)).toEqual(["(", OK, "(?<term>a)"]);
    expect(t.input(1).value).toBe(OK);
    click(nth(t.rows()[2], "Move up"));
    await settle();
    expect(t.saved().patterns.map((p) => p.source)).toEqual(["(", "(?<term>a)", OK]);
  });

  it("delete removes the row", async () => {
    const t = setup(withData);
    click(nth(t.rows()[1], "Delete"));
    await settle();
    expect(t.rows()).toHaveLength(2);
    expect(t.saved().patterns.map((p) => p.source)).toEqual([OK, "(?<term>a)"]);
  });

  it("the enable toggle saves, and the built-ins toggle too", async () => {
    const t = setup(withData);
    const toggle = t.rows()[0].querySelector<HTMLInputElement>("input[type=checkbox]")!;
    toggle.checked = false;
    toggle.dispatchEvent(new Event("change"));
    await settle();
    expect(t.saved().patterns[0].enabled).toBe(false);
    const setting = [...t.el.querySelectorAll(".setting-item")].find((x) => x.textContent!.includes("Use built-in patterns"))!;
    const builtin = setting.querySelector<HTMLInputElement>("input[type=checkbox]")!;
    builtin.checked = false;
    builtin.dispatchEvent(new Event("change"));
    await settle();
    expect(t.saved().useBuiltins).toBe(false);
    expect(settingsFor(t.app).get().useBuiltins).toBe(false);
  });

  it("typing validates at once and saves after a pause (or when the tab closes)", async () => {
    const t = setup();
    click(t.btn("Add pattern"));
    await settle();
    typeInto(t.input(0), "(?<term>x)");
    expect(t.msg(0)).toBe("Missing named group: (?<def>…).");
    expect(t.saved().patterns[0].source).toBe("");
    await settle(SAVE_DELAY_MS + 50);
    expect(t.saved().patterns[0].source).toBe("(?<term>x)");
    typeInto(t.input(0), OK);
    t.tab.hide();
    await settle(10);
    expect(t.saved().patterns[0].source).toBe(OK);
    expect(settingsFor(t.app).compiled().compiled[0].source).toBe(OK);
  });

  it("Try it shows the matching pattern and the extracted term and definition", async () => {
    const t = setup(withData);
    const box = t.el.querySelectorAll<HTMLInputElement>("input[type=text]");
    const tryBox = [...box].find((b) => b.getAttribute("placeholder") === "**term** — definition")!;
    typeInto(tryBox, "- **Arrow** => points **here**");
    const out = () => t.el.querySelector(".bookspaces-try-result")!.textContent;
    expect(out()).toBe('Matched your pattern "Pattern 1". Term: Arrow. Definition: points here');
    typeInto(tryBox, "**x** — y");
    expect(out()).toContain('Matched built-in pattern "Em dash');
    typeInto(tryBox, "**Note:** y");
    expect(out()).toContain("No pattern matches");
    typeInto(tryBox, "");
    expect(out()).toBe("");
  });

  it("an edit survives a redraw of the Try it text", async () => {
    const t = setup();
    const tryBox = () => [...t.el.querySelectorAll<HTMLInputElement>("input[type=text]")].find((b) => b.getAttribute("placeholder") === "**term** — definition")!;
    typeInto(tryBox(), "**a** — b");
    click(t.btn("Add pattern"));
    await settle();
    expect(tryBox().value).toBe("**a** — b");
  });
});
