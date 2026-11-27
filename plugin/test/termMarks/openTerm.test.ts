import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossary: vi.fn(async () => {}),
  openGlossaryEntry: vi.fn(async () => {}),
}));

import { openGlossary, openGlossaryEntry } from "../../src/glossary";
import { openTerm, openTermOnPage } from "../../src/termMarks/openTerm";
import { bookTerms } from "./helpers";

const app = {} as never;
beforeEach(() => vi.clearAllMocks());

describe("clicking a term's icon", () => {
  const terms = bookTerms({ cache: "Fast storage.", router: "Routes.", proxy: "Forwards." }, "Guide", {
    router: ["Guide/a.md", "Guide/b.md"],
    proxy: ["Guide/a.md", "Guide/a.md"],
  });

  it("a term defined on one other page opens that page at the definition", async () => {
    await openTerm(app, terms, "cache", "Guide/other.md");
    expect(openGlossaryEntry).toHaveBeenCalledTimes(1);
    expect((vi.mocked(openGlossaryEntry).mock.calls[0][1] as { term: string; path: string }).path).toBe("Guide/p.md");
    expect(openGlossary).not.toHaveBeenCalled();
  });

  it("a term defined on several pages opens the Glossary at the term", async () => {
    await openTerm(app, terms, "router", "Guide/other.md");
    expect(openGlossary).toHaveBeenCalledWith(app, "Guide", "router");
    expect(openGlossaryEntry).not.toHaveBeenCalled();
  });

  it("several definitions on the same single page still open that page", async () => {
    await openTerm(app, terms, "proxy", "Guide/other.md");
    expect(openGlossaryEntry).toHaveBeenCalledTimes(1);
    expect(openGlossary).not.toHaveBeenCalled();
  });

  it("several pages win over the page being read: the Glossary opens", async () => {
    await openTerm(app, terms, "router", "Guide/a.md");
    expect(openGlossary).toHaveBeenCalledTimes(1);
  });
});

describe("openTermOnPage", () => {
  const terms = bookTerms({ cache: "Fast.", router: "Routes." }, "Guide", { router: ["Guide/a.md", "Guide/b.md"] });
  const here = vi.fn(async () => {});

  it("a term the page defines itself opens that definition through openHere, even if defined elsewhere too", async () => {
    await openTermOnPage(app, terms, "router", "Guide/a.md", here);
    const call = vi.mocked(openGlossaryEntry).mock.calls[0];
    expect((call[1] as { path: string }).path).toBe("Guide/a.md");
    expect(call[2]).toBe(here);
    expect(openGlossary).not.toHaveBeenCalled();
  });

  it("any other term behaves as openTerm", async () => {
    await openTermOnPage(app, terms, "router", "Guide/z.md", here);
    expect(openGlossary).toHaveBeenCalledWith(app, "Guide", "router");
    await openTermOnPage(app, terms, "cache", "Guide/z.md", here);
    expect(openGlossaryEntry).toHaveBeenCalledTimes(1);
  });
});
