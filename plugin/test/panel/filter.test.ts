// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { click, key, type as typeInto } from "../helpers/events";
import { makeVault } from "../helpers/fixtures";
import { bodyEl, filterInput, mount, q, resetWorld, rowTexts, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const clear = (p: Panel) => q(p.el, ".bookspaces-filter-clear")!;
const open = () => mount(makeVault(), { root: "Guide" });

describe("book filter", () => {
  it("typing filters the rows (case-insensitive) and hides the Unsorted group", async () => {
    const p = await open();
    typeInto(filterInput(p), "LIVE");
    expect(rowTexts(p)).toContain("Basics Live");
    expect(rowTexts(p)).not.toContain("Welcome");
    expect(q(p.el, ".bookspaces-unsorted")).toBeNull();
  });

  it("matches the shown (live) title, not the raw link text", async () => {
    const p = await open();
    typeInto(filterInput(p), "welcome");
    expect(rowTexts(p)).toContain("Welcome");
  });

  it("shows 'No matches.' when nothing fits, and everything again when emptied", async () => {
    const p = await open();
    typeInto(filterInput(p), "zzzz");
    expect(bodyEl(p).querySelectorAll(".bookspaces-entry, .bookspaces-part")).toHaveLength(0);
    expect(bodyEl(p).textContent).toContain("No matches.");
    typeInto(filterInput(p), "");
    expect(rowTexts(p)).toContain("Welcome");
    expect(q(p.el, ".bookspaces-unsorted")).not.toBeNull();
  });

  it("keeps the same input element across keystrokes", async () => {
    const p = await open();
    const input = filterInput(p);
    input.focus();
    for (const t of ["b", "ba", "bas"]) typeInto(input, t);
    expect(filterInput(p)).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("bas");
  });

  it("shows the clear button only with text; clicking it empties the filter and refocuses", async () => {
    const p = await open();
    expect(clear(p).classList.contains("is-visible")).toBe(false);
    typeInto(filterInput(p), "bas");
    expect(clear(p).classList.contains("is-visible")).toBe(true);
    click(clear(p));
    expect(filterInput(p).value).toBe("");
    expect(clear(p).classList.contains("is-visible")).toBe(false);
    expect(document.activeElement).toBe(filterInput(p));
    expect(rowTexts(p)).toContain("Welcome");
  });

  it("Escape clears the filter without refocusing; Enter blurs the input", async () => {
    const p = await open();
    const input = filterInput(p);
    input.focus();
    typeInto(input, "bas");
    key(input, "Escape");
    // Escape only calls onClear(false): the text is emptied through clearFilter().
    expect(input.value).toBe("");
    expect(rowTexts(p)).toContain("Welcome");
    typeInto(input, "bas");
    input.focus();
    key(input, "Enter");
    expect(document.activeElement).not.toBe(input);
    expect(rowTexts(p)).not.toContain("Welcome"); // blur keeps the filter
  });

  it("a filter that matches a child still shows its ancestors, even if collapsed", async () => {
    const p = await open();
    typeInto(filterInput(p), "advanced");
    expect(rowTexts(p)).toEqual(expect.arrayContaining(["Basics Live", "Advanced"]));
  });
});
