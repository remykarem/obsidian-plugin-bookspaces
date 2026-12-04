// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const prompt = vi.hoisted(() => ({ next: null as string | null | (() => Promise<string | null>), calls: [] as unknown[][] }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => ({
  ...(await orig<typeof import("../../src/panel/menus/dialogs")>()),
  promptText: vi.fn(async (...a: unknown[]) => {
    prompt.calls.push(a);
    return typeof prompt.next === "function" ? prompt.next() : prompt.next;
  }),
}));

import { clickAndSettle, rightClick } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { Notice } from "../helpers/obsidian";
import { lastMenu, mount, resetWorld, row, rowTexts, separators, settle } from "../helpers/panel";
import { lsToggled } from "../../src/vault/deviceState";

/** Only the chevron collapses a Part; a tap on the rest of the row selects it. */
const chevronOf = (part: HTMLElement) => part.querySelector(".bookspaces-chevron")!;

beforeEach(() => {
  resetWorld();
  prompt.next = null;
  prompt.calls = [];
});

const open = () => mount(makeVault(), { root: "Guide" });
const titles = async (el: HTMLElement) => {
  rightClick(el);
  await settle();
  return lastMenu().titles;
};

describe("Rename part…", () => {
  it("is offered on parts only, before the move items", async () => {
    const p = await open();
    expect((await titles(row(p, "Part One")))[0]).toBe("Rename part…");
    expect(await titles(row(p, "Welcome"))).not.toContain("Rename part…");
    expect(await titles(separators(p)[0])).not.toContain("Rename part…");
  });

  it("opens the prompt pre-filled and OK rewrites just that heading line", async () => {
    const p = await open();
    const before = p.app.vault.content(GUIDE)!;
    prompt.next = "  Section\n One ";
    await titles(row(p, "Part One"));
    lastMenu().click("Rename part…");
    await settle();
    expect(prompt.calls[0].slice(1)).toEqual(["Rename part", "Title", "Part One"]);
    expect(p.app.vault.content(GUIDE)).toBe(before.replace("# Part One", "# Section One"));
    expect(rowTexts(p)).toContain("Section One");
    expect(rowTexts(p)).not.toContain("Part One");
  });

  it("Cancel changes nothing", async () => {
    const p = await open();
    const before = p.app.vault.content(GUIDE);
    await titles(row(p, "Part One"));
    lastMenu().click("Rename part…");
    await settle();
    expect(p.app.vault.content(GUIDE)).toBe(before);
    expect(rowTexts(p)).toContain("Part One");
  });

  it("an unchanged title leaves the file alone and says so", async () => {
    const p = await open();
    const before = p.app.vault.content(GUIDE);
    prompt.next = "Part One";
    await titles(row(p, "Part One"));
    lastMenu().click("Rename part…");
    await settle();
    expect(p.app.vault.content(GUIDE)).toBe(before);
    expect(Notice.messages).toContain("That change isn't possible here.");
  });

  it("refuses when the heading changed since the panel was drawn", async () => {
    const p = await open();
    await titles(row(p, "Part One"));
    const m = lastMenu();
    await p.app.vault.modify(p.app.vault.getAbstractFileByPath(GUIDE) as never, p.app.vault.content(GUIDE)!.replace("# Part One", "# Part Uno"));
    const edited = p.app.vault.content(GUIDE);
    prompt.next = "Whatever";
    m.click("Rename part…");
    await settle();
    expect(p.app.vault.content(GUIDE)).toBe(edited);
    expect(Notice.messages.some((s) => s.includes("changed since the panel was drawn"))).toBe(true);
  });

  it("a read-only (newer format) book gets no menu, a Notice", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    rightClick(row(p, "Part One"));
    await settle();
    expect(Notice.messages.some((s) => s.includes("newer format version"))).toBe(true);
    expect(prompt.calls).toHaveLength(0);
  });

  it("a hand-collapsed part stays collapsed after rename, saved under the new key", async () => {
    const p = await open();
    await clickAndSettle(chevronOf(row(p, "Part One")));
    expect(rowTexts(p)).not.toContain("Basics Live");
    prompt.next = "Renamed";
    await titles(row(p, "Part One"));
    lastMenu().click("Rename part…");
    await settle();
    expect(rowTexts(p)).toContain("Renamed");
    expect(rowTexts(p)).not.toContain("Basics Live");
    const keys = JSON.parse(p.app.device.get(lsToggled("Guide")) as string).keys as string[];
    expect(keys.some((k) => k.startsWith("part:Renamed"))).toBe(true);
    expect(keys.some((k) => k.startsWith("part:Part One"))).toBe(false);
  });
});
