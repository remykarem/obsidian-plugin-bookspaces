// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { drag, sized, type as typeInto } from "../helpers/events";
import { GUIDE, makeVault } from "../helpers/fixtures";
import { Notice } from "../helpers/obsidian";
import { bodyEl, filterInput, mount, resetWorld, row, rowTexts, separators, settle, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const open = () => mount(makeVault(), { root: "Guide" });
const lines = (p: Panel) => p.app.vault.content(GUIDE)!.split("\n");
const index = (p: Panel, line: string) => lines(p).indexOf(line);
const Y = { before: 102, after: 138, child: 120 }; // inside a target sized top=100, height=40

/** Drag `from` and drop on `to`; `zone` picks the part of the (sized) target row the pointer is over. */
async function dragDrop(from: HTMLElement, to: HTMLElement, zone: keyof typeof Y = "child") {
  sized(to, 100, 40);
  drag(from, "dragstart");
  const over = drag(to, "dragover", Y[zone]);
  const dropped = drag(to, "drop", Y[zone]);
  await settle();
  return { over, dropped };
}

describe("drag and drop (desktop)", () => {
  it("makes entries, parts, separators and Unsorted pages draggable", async () => {
    const p = await open();
    for (const el of [row(p, "Later"), row(p, "Part One"), separators(p)[0], row(p, "Extra page")]) {
      expect(el.draggable).toBe(true);
    }
  });

  it("dragstart marks the row and sets harmless text; dragend clears the mark", async () => {
    const p = await open();
    const el = row(p, "Later");
    const start = drag(el, "dragstart");
    expect(el.classList.contains("is-dragging")).toBe(true);
    expect(start.dataTransfer.data).toBe("Later");
    drag(el, "dragend");
    expect(el.classList.contains("is-dragging")).toBe(false);
  });

  it("dragover shows where the drop would land", async () => {
    const p = await open();
    const to = row(p, "Welcome");
    sized(to, 100, 40);
    drag(row(p, "Later"), "dragstart");
    expect(drag(to, "dragover", Y.before).defaultPrevented).toBe(true);
    expect(to.classList.contains("is-drop-before")).toBe(true);
    drag(to, "dragover", Y.after);
    expect(to.classList.contains("is-drop-after")).toBe(true);
    expect(to.classList.contains("is-drop-before")).toBe(false);
  });

  it("dropping an entry on the top of another puts it before that entry", async () => {
    const p = await open();
    await dragDrop(row(p, "Later"), row(p, "Welcome"), "before");
    expect(index(p, "- [Later](./later.md)")).toBe(index(p, "- [[Intro]]") - 1);
    expect(rowTexts(p)[0]).toBe("Later");
  });

  it("dropping on the middle of an entry nests it (first child)", async () => {
    const p = await open();
    await dragDrop(row(p, "Draft idea"), row(p, "Welcome"), "child");
    expect(index(p, "  - Draft idea")).toBe(index(p, "- [[Intro]]") + 1);
  });

  it("dropping an entry on the bottom of another puts it after that entry", async () => {
    const p = await open();
    await dragDrop(row(p, "Welcome"), row(p, "Later"), "after");
    expect(index(p, "- [[Intro]]")).toBe(index(p, "- [Later](./later.md)") + 1);
  });

  it("refuses to drop an entry onto itself or its own descendant, and writes nothing", async () => {
    const p = await open();
    const before = lines(p);
    const { dropped, over } = await dragDrop(row(p, "Basics Live"), row(p, "Advanced"));
    expect(over.defaultPrevented).toBe(false);
    expect(dropped.defaultPrevented).toBe(false);
    await dragDrop(row(p, "Basics Live"), row(p, "Basics Live"));
    expect(lines(p)).toEqual(before);
  });

  it("refuses a part dropped on an entry; a part dropped on another part goes before it", async () => {
    const p = await open();
    const before = lines(p);
    await dragDrop(row(p, "Part Two"), row(p, "Welcome"));
    expect(lines(p)).toEqual(before);
    await dragDrop(row(p, "Part Two"), row(p, "Part One"));
    expect(index(p, "# Part Two")).toBeLessThan(index(p, "# Part One"));
  });

  it("refuses a separator dropped on a nested entry", async () => {
    const p = await open();
    const before = lines(p);
    await dragDrop(separators(p)[0], row(p, "Advanced"));
    expect(lines(p)).toEqual(before);
  });

  it("dropping an Unsorted page on an entry adds it to the bookspace", async () => {
    const p = await open();
    await dragDrop(row(p, "Extra page"), row(p, "Later"), "after");
    expect(p.app.vault.content(GUIDE)).toContain("[[Extra]]");
    expect(p.el.querySelector(".bookspaces-unsorted")).toBeNull();
  });

  it("dropping on empty space of the panel moves an entry to the end of the book", async () => {
    const p = await open();
    drag(row(p, "Welcome"), "dragstart");
    expect(drag(bodyEl(p), "dragover").defaultPrevented).toBe(true);
    drag(bodyEl(p), "drop");
    await settle();
    const l = lines(p).filter((x) => x.trim());
    expect(l[l.length - 1]).toBe("- [[Intro]]");
  });

  it("a stale drop (the dragged line edited after the panel was drawn) is refused with a Notice", async () => {
    const p = await open();
    const file = p.app.vault.getAbstractFileByPath(GUIDE) as never;
    drag(row(p, "Later"), "dragstart");
    await p.app.vault.modify(file, p.app.vault.content(GUIDE)!.replace("- [Later](./later.md)", "- [Later](./later.md) "));
    const edited = p.app.vault.content(GUIDE);
    const target = row(p, "Setup guide");
    sized(target, 100, 40);
    drag(target, "drop", Y.before);
    await settle();
    expect(p.app.vault.content(GUIDE)).toBe(edited);
    expect(Notice.messages.some((m) => m.includes("changed since the panel was drawn"))).toBe(true);
  });

  it("is off while the list is filtered", async () => {
    const p = await open();
    typeInto(filterInput(p), "later");
    expect(row(p, "Later").draggable).not.toBe(true);
  });

  it("is off for a book newer than the plugin supports", async () => {
    const p = await mount(makeVault({ guideFm: "bookspaceVersion: 2" }), { root: "Guide" });
    expect(row(p, "Later").draggable).not.toBe(true);
  });
});

describe("stale drops", () => {
  it("a drop onto a target line that changed is refused with a Notice", async () => {
    const p = await open();
    const file = p.app.vault.getAbstractFileByPath(GUIDE) as never;
    drag(row(p, "Later"), "dragstart");
    await p.app.vault.modify(file, p.app.vault.content(GUIDE)!.replace("- [Setup guide](./setup.md)", "- [Setup guide edited](./setup.md)"));
    const edited = p.app.vault.content(GUIDE);
    const target = row(p, "Setup guide");
    sized(target, 100, 40);
    drag(target, "drop", Y.before);
    await settle();
    expect(p.app.vault.content(GUIDE)).toBe(edited);
    expect(Notice.messages).toEqual(["That change isn't possible here."]);
  });
});
