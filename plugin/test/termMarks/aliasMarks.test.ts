// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossary: vi.fn(async () => {}),
  openGlossaryEntry: vi.fn(async () => {}),
}));

import { openGlossary, openGlossaryEntry } from "../../src/glossary";
import { openTerm } from "../../src/termMarks/openTerm";
import { ReadingSeen, markReading } from "../../src/termMarks/readingMarks";
import { bookEntries, termsOf } from "../helpers/aliasBook";

const app = {} as never;
beforeEach(() => vi.clearAllMocks());

const BOOK = {
  "Guide/def.md": '**Router** / **Gateway** — Forwards packets.',
  "Guide/two.md": "**Cache** (aka \"**Store**\") — One.",
  "Guide/three.md": "**Cache** — Two.",
};
const terms = termsOf(bookEntries(BOOK));

function render(path: string, html: string) {
  const el = document.createElement("div");
  el.innerHTML = html;
  const open = vi.fn();
  markReading(el, terms, open, { path, line: 0, seen: new ReadingSeen() });
  const icons = [...el.querySelectorAll<HTMLElement>(".bookspaces-term-icon")];
  return { el, open, icons, marked: [...el.querySelectorAll(".bookspaces-term")].map((x) => x.textContent) };
}

describe("per-form underlines and icons (AC4)", () => {
  it("every form is underlined throughout the page", () => {
    expect(render("Guide/x.md", "<p>Router, gateway, Gateway and router.</p>").marked).toEqual(["Router", "gateway", "Gateway", "router"]);
  });
  it("each form gets its own icon on its own first occurrence", () => {
    const r = render("Guide/x.md", "<p>gateway router gateway router</p>");
    expect(r.icons).toHaveLength(2);
    const order = [...r.el.querySelectorAll(".bookspaces-term, .bookspaces-term-icon")].map((n) => (n.classList.contains("bookspaces-term-icon") ? "?" : n.textContent));
    expect(order).toEqual(["gateway", "?", "router", "?", "gateway", "router"]);
  });
  it("an alias's tooltip is `<alias> — see <main>`, the main's is its definition", () => {
    const r = render("Guide/x.md", "<p>gateway router</p>");
    const spans = [...r.el.querySelectorAll(".bookspaces-term")];
    expect(spans.map((s) => s.getAttribute("title"))).toEqual(["Gateway — see Router", "Forwards packets."]);
    expect(r.icons.map((i) => i.getAttribute("title"))).toEqual(["Gateway — see Router", "Forwards packets."]);
  });
  it("no icon on a page that defines the term, for any of its forms", () => {
    const r = render("Guide/def.md", "<p>router gateway</p>");
    expect(r.marked).toEqual(["router", "gateway"]);
    expect(r.icons).toHaveLength(0);
  });
  it("an alias's own tooltip never shows a definition as its text", () => {
    const r = render("Guide/x.md", "<p>gateway</p>");
    expect(r.el.querySelector(".bookspaces-term")!.getAttribute("title")).not.toContain("Forwards");
  });
  it("clicking an alias's icon asks to open that alias's key", () => {
    const r = render("Guide/x.md", "<p>gateway</p>");
    r.icons[0].click();
    expect(r.open.mock.calls[0][1]).toBe("gateway");
  });
});

describe("clicking an alias's icon opens the main term (AC4)", () => {
  it("a main term defined on one page: that page, at the main term's definition", async () => {
    await openTerm(app, terms, "gateway", "Guide/x.md");
    expect(openGlossaryEntry).toHaveBeenCalledTimes(1);
    const e = vi.mocked(openGlossaryEntry).mock.calls[0][1] as { term: string; path: string };
    expect([e.term, e.path]).toEqual(["Router", "Guide/def.md"]);
  });
  it("a main term defined on several pages: the Glossary at the main term", async () => {
    await openTerm(app, terms, "store", "Guide/x.md");
    expect(openGlossary).toHaveBeenCalledWith(app, "Guide", "Cache");
    expect(openGlossaryEntry).not.toHaveBeenCalled();
  });
  it("the main term itself opens as before", async () => {
    await openTerm(app, terms, "router", "Guide/x.md");
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { path: string }).path).toBe("Guide/def.md");
  });
});
