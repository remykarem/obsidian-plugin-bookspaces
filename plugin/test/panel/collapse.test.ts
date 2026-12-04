// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { clickAndSettle, rightClick } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { closePanel, bodyEl, isHidden, lastMenu, mount, q, resetWorld, row, rowTexts, settle, type Panel } from "../helpers/panel";
import { lsToggled } from "../../src/vault/deviceState";

/** Only the chevron collapses a Part; a tap on the rest of the row selects it. */
const chevronOf = (part: HTMLElement) => part.querySelector(".bookspaces-chevron")!;

beforeEach(resetWorld);

const chevron = (r: HTMLElement) => q(r, ".bookspaces-chevron")!.getAttribute("data-icon");
const btn = (p: Panel, label: string) => q(p.el, `[aria-label="${label}"]`)!;
const saved = (p: Panel) => JSON.parse(p.app.device.get(lsToggled("Guide")) as string);
const AFTER_PART_ONE = ["---", "After", "Part Two", "Hello alias"];

describe("collapsible books", () => {
  it("draws chevrons only on parts and entries with children", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    expect(chevron(row(p, "Part One"))).toBe("chevron-down");
    expect(chevron(row(p, "Basics Live"))).toBe("chevron-down");
    expect(chevron(row(p, "Later"))).toBeNull(); // empty placeholder keeps the alignment
    expect(bodyEl(p).classList.contains("bookspaces-flat")).toBe(false);
  });

  it("clicking a part collapses only its own entries; entries after a --- stay", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    await clickAndSettle(chevronOf(row(p, "Part One")));
    expect(rowTexts(p)).toEqual(["Welcome", "Setup guide", "Draft idea", "Ghost", "---", "Part One", ...AFTER_PART_ONE]);
    expect(chevron(row(p, "Part One"))).toBe("chevron-right");
    await clickAndSettle(chevronOf(row(p, "Part One")));
    expect(rowTexts(p)).toContain("Basics Live");
  });

  it("clicking an entry chevron collapses just that branch (the row itself still opens the page)", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    await clickAndSettle(q(row(p, "Basics Live"), ".bookspaces-chevron")!);
    expect(rowTexts(p)).not.toContain("Advanced");
    expect(rowTexts(p)).toContain("Later");
    expect(p.app.workspace.opened).toEqual([]);
  });

  it("shows Expand all / Collapse all header icons, and they act", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    expect(isHidden(btn(p, "Expand all"))).toBe(false);
    await clickAndSettle(btn(p, "Collapse all"));
    expect(rowTexts(p)).toEqual(["Welcome", "Setup guide", "Draft idea", "Ghost", "---", "Part One", "---", "After", "Part Two"]);
    await clickAndSettle(btn(p, "Expand all"));
    expect(rowTexts(p)).toContain("Advanced");
  });

  it("hides the header icons and gear/book menu items for a static book", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceNumbered: true" }), { root: "Guide" });
    expect(isHidden(btn(p, "Expand all"))).toBe(true);
    expect(isHidden(btn(p, "Collapse all"))).toBe(true);
    await clickAndSettle(btn(p, "Book options"));
    expect(lastMenu().titles).not.toContain("Collapse all");
    rightClick(bodyEl(p));
    await settle();
    expect(lastMenu().titles).not.toContain("Expand all");
  });

  it("offers Expand all / Collapse all in the gear menu and the empty-space menu", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    await clickAndSettle(btn(p, "Book options"));
    expect(lastMenu().titles).toEqual(expect.arrayContaining(["Expand all", "Collapse all"]));
    lastMenu().click("Collapse all");
    expect(rowTexts(p)).not.toContain("Basics Live");
    rightClick(bodyEl(p));
    lastMenu().click("Expand all");
    expect(rowTexts(p)).toContain("Basics Live");
  });

  it("persists the mode and flipped nodes per device", async () => {
    const p = await mount(makeVault(), { root: "Guide" });
    await clickAndSettle(btn(p, "Collapse all"));
    await clickAndSettle(chevronOf(row(p, "Part One"))); // flip one part open relative to the mode
    expect(saved(p).mode).toBe("collapsed");
    expect(saved(p).keys).toHaveLength(1);
  });

  it("restores the mode when switching to another book and back", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    await clickAndSettle(btn(p, "Collapse all"));
    p.view.showBook("Notes");
    await settle();
    p.view.showBook("Guide");
    await settle();
    expect(rowTexts(p)).not.toContain("Basics Live");
    expect(chevron(row(p, "Part One"))).toBe("chevron-right");
  });

  it("restores the mode and flipped nodes on reopen", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    await clickAndSettle(btn(p, "Collapse all"));
    await clickAndSettle(chevronOf(row(p, "Part One")));
    await closePanel(p);
    const again = await mount(app);
    expect(rowTexts(again)).toContain("Basics Live");
    expect(rowTexts(again)).not.toContain("Hello alias");
    expect(chevron(row(again, "Part Two"))).toBe("chevron-right");
  });

  it("opening a page inside a collapsed part reveals it", async () => {
    const app = makeVault();
    const p = await mount(app, { root: "Guide" });
    await clickAndSettle(btn(p, "Collapse all"));
    app.workspace.open(app.vault.getAbstractFileByPath("Guide/later.md") as never);
    await settle();
    const active = row(p, "Later");
    expect(active.classList.contains("is-active")).toBe(true);
    expect(chevron(row(p, "Part One"))).toBe("chevron-down");
  });
});
