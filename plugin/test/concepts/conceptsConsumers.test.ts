// @vitest-environment happy-dom
// Every concept (defined or not) flows through the Glossary model like a bold term: Glossary page, term marks, Page glossary, flashcards, coverage.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { ConceptsView } from "../../src/concepts";
import { ConceptsModel } from "../../src/concepts/conceptsModel";
import { GlossaryModel, GlossaryView } from "../../src/glossary";
import { glossarySource } from "../../src/flashcards/glossarySource";
import { conceptsSource } from "../../src/flashcards/conceptsSource";
import { PageGlossaryModel } from "../../src/pageGlossary/pageGlossaryModel";
import { TermSource } from "../../src/termMarks/termSource";
import { openTerm } from "../../src/termMarks/openTerm";
import { findMatches } from "../../src/core/termMatcher";
import { loadBooks } from "../../src/vault/books";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { GlossaryPanel } from "../../src/glossary";
import { resetWorld, settle } from "../helpers/panel";

vi.mock("../../src/glossary", async (orig) => ({
  ...(await orig<typeof import("../../src/glossary")>()),
  openGlossary: vi.fn(async () => {}),
  openGlossaryEntry: vi.fn(async () => {}),
}));
import { openGlossaryEntry } from "../../src/glossary";

beforeEach(() => {
  resetWorld();
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const CFILE = "Guide/BOOKSPACE_CONCEPTS.md";
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

/** Basics defines "Key" in bold; Intro mentions Beta (undefined concept) and Alpha without bolding; Alpha and Beta come from the file. */
async function world(fm?: string): Promise<{ app: FakeApp; loaded: Awaited<ReturnType<typeof loadBooks>>[number] }> {
  const app = makeVault({ guideFm: fm });
  await app.vault.modify(file(app, "Guide/Basics.md"), "# Basics\n\nThe **key** opens.\n");
  await app.vault.modify(file(app, "Guide/Intro.md"), "# Intro\n\nAlpha needs `Beta` care; beta again, the key too.\n");
  app.vault.seed(CFILE, "- **Key** — a secret\n- **Alpha** — first letter\n- **Beta**\n");
  const loaded = (await loadBooks(app as never)).find((b) => b.root === "Guide")!;
  return { app, loaded };
}

describe("Glossary model and page", () => {
  it("lists an undefined concept as a bare term and shows the hint and Concepts badge", async () => {
    const { app, loaded } = await world();
    const v = new GlossaryView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await v.setState({ root: "Guide" }, {} as never);
    await settle(600);
    const beta = [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].find((e) => e.dataset.term === "beta")!;
    expect(beta.querySelector(".bookspaces-glossary-lone")?.textContent).toBe("No definition yet");
    expect(beta.querySelector(".bookspaces-glossary-source")?.textContent).toBe("Concepts");
    expect(beta.textContent).not.toMatch(/entry|entries/i);
    const key = [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-glossary-entry")].filter((e) => e.dataset.term === "key");
    expect(key).toHaveLength(1); // the page's bold definition wins
    expect(key[0].querySelector(".bookspaces-glossary-source")).toBeNull();
  });

  it("the Glossary row shows for a book whose only terms are undefined concepts", async () => {
    const app = makeVault();
    app.vault.seed(CFILE, "- **Lonely**\n");
    const loaded = (await loadBooks(app as never)).find((b) => b.root === "Guide")!;
    const panel = new GlossaryPanel(app as never, { refreshSoon() {}, register() {} });
    panel.show(loaded, [loaded], "");
    await settle(500);
    expect(panel.show(loaded, [loaded], "").visible).toBe(true);
  });
});

describe("Term marks and Page glossary", () => {
  it("marks an undefined concept by the same matching rules, and it opens the concepts file", async () => {
    const { app, loaded } = await world();
    const src = new TermSource(app as never);
    src.forPath("Guide/Intro.md", true);
    await settle(400);
    const t = src.forPath("Guide/Intro.md", true)!;
    expect(findMatches(t.matcher, "Beta, BETA and betas").map((m) => m.key)).toEqual(["beta", "beta"]); // whole word, any case
    expect(t.entryOf("beta")).toMatchObject({ concept: true, path: CFILE });
    expect(t.definedOn("Guide/Intro.md").has("beta")).toBe(false); // mentioning is not defining
    await openTerm(app as never, t, "beta", "Guide/Intro.md");
    expect((openGlossaryEntry as ReturnType<typeof vi.fn>).mock.calls[0][1].path).toBe(CFILE);
    expect(loaded.root).toBe("Guide");
  });

  it("the Page glossary lists a mentioned undefined concept with 'No definition yet' and never as defined", async () => {
    const { app } = await world();
    const src = new TermSource(app as never);
    src.forPath("Guide/Intro.md", true);
    await settle(400);
    const books = await loadBooks(app as never);
    const st = await new PageGlossaryModel(app as never, src).compute(file(app, "Guide/Intro.md"), books);
    if (st.kind !== "ready") throw new Error(st.kind);
    expect(st.groups.defined).toEqual([]);
    const m = Object.fromEntries(st.groups.mentioned.map((i) => [i.key, i.text]));
    expect(m.beta).toBe("No definition yet");
    expect(m.alpha).toBe("first letter");
    expect(m.key).toBe("The key opens."); // the page definition wins over the concept
    // the page that bolds "key" defines it, and sees no duplicate from the concept
    const basics = await new PageGlossaryModel(app as never, src).compute(file(app, "Guide/Basics.md"), books);
    if (basics.kind !== "ready") throw new Error(basics.kind);
    expect(basics.groups.defined.map((i) => i.key)).toEqual(["key"]);
  });

  it("with the Glossary option off, no concept is marked or listed", async () => {
    const { app, loaded } = await world("bookspaceGlossary: false");
    const src = new TermSource(app as never);
    src.forPath("Guide/Intro.md", true);
    await settle(300);
    expect(src.forPath("Guide/Intro.md", true)).toBeNull();
    expect(new GlossaryModel(app as never).data(loaded, [loaded]).entries).toEqual([]);
  });
});

describe("Flashcards", () => {
  it("the Glossary deck holds each concept once, an undefined one with an empty back; the Concepts deck has its own", async () => {
    const { app, loaded } = await world();
    const gs = glossarySource(app as never);
    await gs.load(loaded, [loaded]);
    await settle(400);
    const cards = (await gs.load(loaded, [loaded])).cards;
    const fronts = cards.map((c) => c.front.toLowerCase()).sort();
    expect(fronts).toEqual(["alpha", "beta", "key"]);
    expect(new Set(cards.map((c) => gs.key(c))).size).toBe(cards.length);
    expect(cards.find((c) => c.front === "Beta")).toMatchObject({ back: "", from: "Concepts" });
    expect((await conceptsSource(app as never).load(loaded, [loaded])).cards).toHaveLength(3);
  });
});

describe("Concepts coverage does not depend on the Glossary option", () => {
  it("still finds the page that defines a term when the Glossary is off, and the badge shows", async () => {
    const { app, loaded } = await world("bookspaceGlossary: false");
    const model = new ConceptsModel(app as never);
    await model.rows(loaded, [loaded]);
    await settle(500);
    const rows = await model.rows(loaded, [loaded]);
    expect(rows.find((r) => r.concept.term === "Key")?.coveredBy?.title).toBe("Basics");
    expect(rows.find((r) => r.concept.term === "Beta")?.coveredBy).toBeNull();
    const v = new ConceptsView(new FakeLeaf(app) as unknown as WorkspaceLeaf);
    document.body.appendChild(v.contentEl);
    await v.onOpen();
    await v.setState({ root: "Guide" }, {} as never);
    await settle(600);
    expect(v.contentEl.querySelector(".bookspaces-concepts-defined")?.textContent).toBe("defined in Basics");
  });
});
