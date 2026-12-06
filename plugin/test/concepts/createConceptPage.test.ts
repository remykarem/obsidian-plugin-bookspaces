// @vitest-environment happy-dom
// "Create page" in a concept's ⋯ menu: pick a place, create the page, add it to the manifest, then drop the concept.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TFile, WorkspaceLeaf } from "obsidian";
import { ConceptsView } from "../../src/concepts";
import { conceptPageText } from "../../src/concepts/createConceptPage";
import { conceptPageDeps } from "../../src/bookCreation/conceptPageDeps";
import { click } from "../helpers/events";
import type { FakeApp } from "../helpers/fakeApp";
import { makeVault } from "../helpers/fixtures";
import { Menu, Notice, WorkspaceLeaf as FakeLeaf } from "../helpers/obsidian";
import { resetWorld, settle } from "../helpers/panel";

const pick = vi.hoisted(() => ({ label: null as string | null, labels: [] as string[], placeholder: "", confirms: [] as string[], confirmAnswer: true }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => {
  const m = await orig<typeof import("../../src/panel/menus/dialogs")>();
  return {
    ...m,
    pickTarget: async (_app: unknown, book: any, text: string, _ex: unknown, display: any, placeholder: string) => {
      const targets = m.placeTargets(book, text, display);
      pick.labels = targets.map((t) => t.label);
      pick.placeholder = placeholder;
      return pick.label === null ? null : (targets.find((t) => t.label.trim() === pick.label) ?? null);
    },
    confirmDialog: async (_a: unknown, heading: string, message: string, action: string) => {
      pick.confirms.push(`${heading}|${message}|${action}`);
      return pick.confirmAnswer;
    },
  };
});

const CFILE = "Guide/BOOKSPACE_CONCEPTS.md";
const MF = "Guide/BOOKSPACE.md";
const text = (app: FakeApp, p: string) => app.vault.content(p) ?? "";
const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

beforeEach(() => {
  resetWorld();
  document.body.innerHTML = "";
  Menu.reset();
  Notice.messages.length = 0;
  Object.assign(pick, { label: null, labels: [], placeholder: "", confirms: [], confirmAnswer: true });
});

async function world(concepts: string, fm?: string) {
  const app = makeVault({ guideFm: fm, onlyGuide: true });
  app.vault.seed(CFILE, concepts);
  const v = new ConceptsView(new FakeLeaf(app) as unknown as WorkspaceLeaf, conceptPageDeps(app as never));
  document.body.appendChild(v.contentEl);
  await v.onOpen();
  await v.setState({ root: "Guide" }, {} as never);
  await settle(600);
  const items = () => [...v.contentEl.querySelectorAll<HTMLElement>(".bookspaces-concepts-item")];
  const more = (term: string) => items().find((e) => e.querySelector(".bookspaces-concepts-term")?.textContent === term)!.querySelector(".bookspaces-concepts-more")!;
  /** Press ⋯ then Create page on the concept called `term`, and let it finish. */
  const create = async (term: string) => {
    click(more(term));
    Menu.last!.click("Create page");
    await settle(600);
  };
  return { app, items, more, create };
}

describe("Create page on a concept", () => {
  it("is in the menu between Edit… and Delete with the file-plus icon", async () => {
    const { more } = await world("- **Alpha** — first\n");
    click(more("Alpha"));
    expect(Menu.last!.titles).toEqual(["Edit…", "Create page", "Delete"]);
    expect(Menu.last!.find("Create page").icon).toBe("file-plus");
  });

  it("creates the page under a chosen page, links it, drops the concept and opens it at the end of the definition", async () => {
    const { app, create, items } = await world("# C\n\n- **Alpha** — first *letter*\n- **Beta**\n");
    pick.label = "Basics Live";
    await create("Alpha");
    expect(pick.placeholder).toBe("Place new page under…");
    expect(text(app, "Guide/Alpha.md")).toBe("# Alpha\n\n**Alpha** — first *letter*\n");
    expect(text(app, MF)).toMatch(/- \[\[Basics\]\]\n  - \[\[Advanced\]\]\n  - \[\[Alpha\]\]\n/);
    expect(text(app, CFILE)).toBe("# C\n\n- **Beta**\n");
    expect(items().map((e) => e.querySelector(".bookspaces-concepts-term")?.textContent)).toEqual(["Beta"]);
    expect(app.workspace.opened.map((f) => f.path)).toEqual(["Guide/Alpha.md"]);
    expect(app.workspace.openOpts[0]).toEqual({ eState: { line: 2, cursor: { from: { line: 2, ch: 26 }, to: { line: 2, ch: 26 } } }, state: { mode: "source" } });
  });

  it("writes `— ?` for a concept without a definition", async () => {
    const { app, create } = await world("- **Beta**\n");
    pick.label = "(end of book)";
    await create("Beta");
    expect(text(app, "Guide/Beta.md")).toBe("# Beta\n\n**Beta** — ?\n");
    expect(conceptPageText("X", "")).toBe("# X\n\n**X** — ?\n");
    expect(text(app, MF).trimEnd().endsWith("- [[Beta]]")).toBe(true);
    expect(text(app, CFILE)).toBe("");
  });

  it("puts a page at the end of a Part, in that Part's folder", async () => {
    const { app, create } = await world("- **Gamma** — g\n");
    pick.label = "# Part One";
    await create("Gamma");
    expect(text(app, "Guide/Part One/Gamma.md")).toBe("# Gamma\n\n**Gamma** — g\n");
    expect(text(app, MF)).toMatch(/- \[Later\]\(\.\/later\.md\)\n- \[\[Gamma\]\]\n/);
  });

  it("follows the new-pages rule (root) and gives a name clash a number", async () => {
    const { app, create } = await world("- **Intro** — dup\n", "bookspaceNewPages: root");
    pick.label = "(end of book)";
    await create("Intro");
    expect(text(app, "Guide/Intro 2.md")).toBe("# Intro\n\n**Intro** — dup\n");
    expect(text(app, "Guide/Intro.md")).toBe("# Welcome\n\nBody");
  });

  it("does not ask for a folder in `ask` mode", async () => {
    const { app, create } = await world("- **Delta** — d\n", "bookspaceNewPages: ask");
    pick.label = "(end of book)";
    await create("Delta");
    expect(text(app, "Guide/Delta.md")).toBe("# Delta\n\n**Delta** — d\n");
    expect(text(app, CFILE)).toBe("");
  });

  it("replaces characters a file name cannot hold but keeps the term in the text", async () => {
    const { app, create } = await world("- **a/b: c?** — x\n");
    pick.label = "(end of book)";
    await create("a/b: c?");
    expect(text(app, "Guide/ab c.md")).toBe("# a/b: c?\n\n**a/b: c?** — x\n");
    expect(text(app, CFILE)).toBe("");
  });

  it("cancelling the picker changes nothing", async () => {
    const { app, create } = await world("- **Alpha** — first\n");
    const manifest = text(app, MF);
    pick.label = null;
    await create("Alpha");
    expect(text(app, MF)).toBe(manifest);
    expect(text(app, CFILE)).toBe("- **Alpha** — first\n");
    expect(app.vault.getAbstractFileByPath("Guide/Alpha.md")).toBeNull();
    expect(app.workspace.opened).toEqual([]);
  });

  it("warns when a page already defines the term; Cancel stops, Continue goes on", async () => {
    const { app, create } = await world("- **Key** — a secret\n");
    await app.vault.modify(file(app, "Guide/Basics.md"), "# Basics Live\n\nThe **key** opens.\n");
    await settle(600);
    pick.label = "(end of book)";
    pick.confirmAnswer = false;
    await create("Key");
    expect(pick.confirms).toEqual(["Create page|Basics Live already defines this term.|Continue"]);
    expect(pick.labels).toEqual([]);
    expect(text(app, CFILE)).toBe("- **Key** — a secret\n");
    pick.confirmAnswer = true;
    await create("Key");
    expect(text(app, "Guide/Key.md")).toBe("# Key\n\n**Key** — a secret\n");
    expect(text(app, CFILE)).toBe("");
  });

  it("keeps the concept when the manifest changed under the picker", async () => {
    const { app, create } = await world("- **Alpha** — first\n");
    const mf = file(app, MF);
    pick.label = "Basics Live";
    const real = app.vault.process.bind(app.vault);
    app.vault.process = async (f: TFile, fn: (d: string) => string) => {
      if (f.path === mf.path) await app.vault.modify(mf, text(app, MF).replace("- [[Basics]]", "- [[Basics]] "));
      return real(f, fn);
    };
    await create("Alpha");
    expect(text(app, CFILE)).toBe("- **Alpha** — first\n");
    expect(app.vault.getAbstractFileByPath("Guide/Alpha.md")).toBeNull();
    expect(Notice.messages.join("\n")).toMatch(/changed since/);
  });

  it("says so when the page exists but the concept could not be removed", async () => {
    const { app, create } = await world("- **Alpha** — first\n");
    pick.label = "(end of book)";
    const real = app.vault.process.bind(app.vault);
    app.vault.process = async (f: TFile, fn: (d: string) => string) => {
      if (f.path === CFILE) await app.vault.modify(f, "- **Other** — x\n- **Alpha** — first\n");
      return real(f, fn);
    };
    await create("Alpha");
    expect(text(app, "Guide/Alpha.md")).toBe("# Alpha\n\n**Alpha** — first\n");
    expect(text(app, CFILE)).toBe("- **Other** — x\n- **Alpha** — first\n");
    expect(Notice.messages.join("\n")).toMatch(/page was created, but the concept could not be removed/);
  });

  it("keeps the concept and takes the stub back out when the page cannot be created", async () => {
    const { app, create } = await world("- **Alpha** — first\n");
    pick.label = "(end of book)";
    const real = app.vault.create.bind(app.vault);
    app.vault.create = async (p: string, d: string) => {
      if (p === "Guide/Alpha.md") throw new Error("disk full");
      return real(p, d);
    };
    const manifest = text(app, MF);
    await create("Alpha");
    expect(text(app, CFILE)).toBe("- **Alpha** — first\n");
    expect(text(app, MF)).toBe(manifest);
    expect(Notice.messages.join("\n")).toMatch(/Couldn't create the page/);
  });
});
