// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { resetWorld, settle } from "../helpers/panel";
import { Keymap, WorkspaceLeaf as FakeLeaf, setPlatform } from "../helpers/obsidian";
import { RelationsView, VIEW_TYPE_RELATIONS } from "../../src/relations/relationsView";
import { LS_RELATIONS_SECTIONS } from "../../src/relations/relationsState";
import { file, makeWorld, man, rig, type Rig } from "./world";
import { loadBooks } from "../../src/vault/books";

beforeEach(() => resetWorld());
void Keymap;

async function mountView(r: Rig, state: { root?: string | null; term?: string | null } = { root: "B" }) {
  const view = new RelationsView(new FakeLeaf(r.app) as unknown as WorkspaceLeaf, r.model);
  document.body.appendChild(view.contentEl);
  await view.setState(state);
  await view.onOpen();
  await settle(100);
  // let the glossary scan and the reading finish, as the open view keeps asking
  for (let i = 0; i < 6; i++) {
    await settle(150);
    await r.sch.drain();
  }
  return view;
}

const q = (v: RelationsView, sel: string) => v.contentEl.querySelector<HTMLElement>(sel)!;
const qa = (v: RelationsView, sel: string) => Array.from(v.contentEl.querySelectorAll<HTMLElement>(sel));
const section = (v: RelationsView, key: string) => q(v, `[data-section="${key}"]`);
const rowNames = (el: HTMLElement) => Array.from(el.querySelectorAll(":scope > .bookspaces-relations-items > .bookspaces-relations-node > .bookspaces-relations-row .bookspaces-relations-link, :scope > .bookspaces-relations-items > .bookspaces-relations-node > .bookspaces-relations-row .bookspaces-relations-text")).map((x) => x.textContent);

describe("metadata", () => {
  it("is the Relations view with the network icon", async () => {
    const r = await rig();
    const v = await mountView(r);
    expect(v.getViewType()).toBe(VIEW_TYPE_RELATIONS);
    expect(v.getViewType()).toBe("bookspaces-relations");
    expect(v.getDisplayText()).toBe("Relations");
    expect(v.getIcon()).toBe("network");
    expect(v.getState()).toEqual({ root: "B", term: null });
  });
});

describe("empty states", () => {
  it("no term: Pick a term", async () => {
    const v = await mountView(await rig());
    expect(q(v, ".bookspaces-relations-hint").textContent).toBe("Pick a term");
    expect(qa(v, ".bookspaces-relations-section")).toEqual([]);
  });
  it("a term with no relations: No relations found for this term.", async () => {
    const v = await mountView(await rig(), { root: "B", term: "stack" });
    expect(q(v, ".bookspaces-relations-hint").textContent).toBe("No relations found for this term.");
    expect(q(v, ".bookspaces-relations-term-title").textContent).toBe("stack");
  });
  it("while indexing: Indexing pages… N / M, then the status goes", async () => {
    const r = await rig();
    const v = new RelationsView(new FakeLeaf(r.app) as unknown as WorkspaceLeaf, r.model);
    document.body.appendChild(v.contentEl);
    await v.setState({ root: "B", term: "queue" });
    await v.onOpen();
    expect(q(v, ".bookspaces-relations-status").textContent).toBe("Indexing pages…"); // the glossary is still being read
    await settle(300);
    expect(q(v, ".bookspaces-relations-status").textContent).toBe("Indexing pages… 0 / 5");
    await r.sch.drain();
    await settle(200);
    expect(q(v, ".bookspaces-relations-status").textContent).toBe("");
    expect(qa(v, ".bookspaces-relations-section").length).toBeGreaterThan(0);
  });
  it("no book yet: asks to open a page of a Bookspace", async () => {
    const r = await rig();
    const v = await mountView(r, { root: null });
    expect(q(v, ".bookspaces-relations-hint").textContent).toBe("Open a page of a Bookspace first.");
  });
  it("the option off: says so, scans nothing, filter disabled", async () => {
    const r = await rig(makeWorld({ fm: "bookspaceRelations: false" }));
    const v = await mountView(r);
    expect(q(v, ".bookspaces-relations-hint").textContent).toBe("Relations are turned off for this Bookspace.");
    expect((q(v, ".bookspaces-relations-filter") as HTMLInputElement).disabled).toBe(true);
    expect(r.reads.filter((p) => !p.endsWith("BOOKSPACE.md"))).toEqual([]);
    expect(r.model.indexedRoots).toEqual([]);
  });
  it("a book that is gone", async () => {
    const v = await mountView(await rig(), { root: "Z" });
    expect(q(v, ".bookspaces-relations-hint").textContent).toBe("This Bookspace is no longer available.");
  });
});

describe("sections", () => {
  it("lists Kinds, Kind of, Parts, Part of, Examples with counts; Example of only when filled", async () => {
    const v = await mountView(await rig(), { root: "B", term: "deque" });
    expect(qa(v, ".bookspaces-relations-section").map((s) => s.dataset.section)).toEqual(["kinds", "kindOf", "parts", "partOf", "examples", "properties", "propertyOf"]);
    expect(qa(v, ".bookspaces-relations-section-head").map((h) => h.textContent)).toEqual(["Kinds0", "Kind of1", "Parts0", "Part of0", "Examples0", "Properties0", "Property of0"]);
    const w = await mountView(await rig(), { root: "B", term: "queue" });
    expect(qa(w, ".bookspaces-relations-section-head").map((h) => h.textContent)).toEqual(["Kinds4", "Kind of1", "Parts2", "Part of0", "Examples0", "Example of1", "Properties0", "Property of0"]);
  });
  it("Example of appears when the term is an example of something", async () => {
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    // queue is listed under "Examples of buffer": its own Example of section holds buffer
    expect(section(v, "exampleOf")).toBeTruthy();
    expect(rowNames(section(v, "exampleOf"))).toEqual(["buffer"]);
    expect(qa(v, ".bookspaces-relations-section").map((s) => s.dataset.section)).toEqual(["kinds", "kindOf", "parts", "partOf", "examples", "exampleOf", "properties", "propertyOf"]);
  });
  it("Properties and Property of: counts, open when filled, empty ones collapsed and dimmed, drill-down", async () => {
    const files = { "B/Props.md": "# Props\n\nProperties of queue:\n- **head** — front\n- speed\n\nProperties of head:\n- **tail**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "queue" });
    expect(section(v, "properties").querySelector(".bookspaces-relations-section-head")!.textContent).toBe("Properties2");
    expect(section(v, "properties").classList.contains("is-open")).toBe(true);
    expect(section(v, "propertyOf").classList.contains("is-empty")).toBe(true);
    expect(section(v, "propertyOf").classList.contains("is-open")).toBe(false);
    expect(rowNames(section(v, "properties"))).toEqual(["head", "speed"]);
    const w = await mountView(await rig(makeWorld({ files })), { root: "B", term: "head" });
    expect(rowNames(section(w, "propertyOf"))).toEqual(["queue"]);
    expect(rowNames(section(w, "properties"))).toEqual(["tail"]);
  });
  it("non-empty sections are open, empty ones collapsed and dimmed", async () => {
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    expect(section(v, "kinds").classList.contains("is-open")).toBe(true);
    expect(section(v, "partOf").classList.contains("is-open")).toBe(false);
    expect(section(v, "partOf").classList.contains("is-empty")).toBe(true);
    expect(section(v, "partOf").querySelector(".bookspaces-relations-items")).toBeNull();
    expect(section(v, "kinds").getAttribute("class")).not.toContain("is-empty");
  });
  it("rows: a term is a link, a text member is plain text, the gloss is separate", async () => {
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    const kinds = section(v, "kinds");
    expect(rowNames(kinds)).toEqual(["priority queue", "deque", "circular buffer variant", "ring queue"]);
    const rows = Array.from(kinds.querySelectorAll<HTMLElement>(".bookspaces-relations-row"));
    expect(rows[0].querySelector("button.bookspaces-relations-link")!.textContent).toBe("priority queue");
    expect(rows[0].querySelector(".bookspaces-relations-gloss")!.textContent).toBe("ordered by priority");
    expect(rows[2].querySelector(".bookspaces-relations-link")).toBeNull();
    expect(rows[2].querySelector(".bookspaces-relations-text")!.textContent).toBe("circular buffer variant");
    expect(rows[2].querySelector(".bookspaces-relations-define")).toBeNull(); // plain text has no definition
  });
  it("hover text names the page and line of each source", async () => {
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    const row = section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-row")!;
    expect(row.getAttribute("title")).toBe("Queue › line 6");
  });
  it("a member in two lists is two rows, each with its own source in the hover", async () => {
    const r = await rig(makeWorld({ files: { "B/Again.md": "# Again\n\nTypes of queue:\n- **deque**\n" } }));
    const v = await mountView(r, { root: "B", term: "queue" });
    const rows = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-row")).filter((x) => x.textContent!.includes("deque"));
    expect(rows.map((x) => x.getAttribute("title"))).toEqual(["Queue › line 7", "Again › line 4"]);
  });
});

describe("remembered state per device", () => {
  it("a click toggles a section and the choice is kept on the device, also across views", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    (section(v, "kinds").querySelector(".bookspaces-relations-section-head") as HTMLElement).click();
    expect(section(v, "kinds").classList.contains("is-open")).toBe(false);
    expect(section(v, "kinds").querySelector(".bookspaces-relations-section-head")!.getAttribute("aria-expanded")).toBe("false");
    (section(v, "partOf").querySelector(".bookspaces-relations-section-head") as HTMLElement).click();
    expect(section(v, "partOf").classList.contains("is-open")).toBe(true);
    expect(section(v, "partOf").textContent).toContain("None");
    expect(r.app.loadLocalStorage(LS_RELATIONS_SECTIONS)).toEqual({ kinds: false, partOf: true });
    const w = await mountView(r, { root: "B", term: "queue" });
    expect(section(w, "kinds").classList.contains("is-open")).toBe(false);
    expect(section(w, "partOf").classList.contains("is-open")).toBe(true);
    expect(section(w, "parts").classList.contains("is-open")).toBe(true);
  });
  it("unreadable saved state means the defaults", async () => {
    const r = await rig();
    r.app.saveLocalStorage(LS_RELATIONS_SECTIONS, "oops");
    const v = await mountView(r, { root: "B", term: "queue" });
    expect(section(v, "kinds").classList.contains("is-open")).toBe(true);
  });
});

describe("drill-down and navigating", () => {
  it("a term member with members of its own has a chevron that expands in place", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    const rows = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-row"));
    expect(rows[0].querySelector(".bookspaces-relations-twist")).toBeNull(); // priority queue has no kinds
    const twist = rows[3].querySelector<HTMLElement>(".bookspaces-relations-twist")!;
    expect(twist.getAttribute("aria-expanded")).toBe("false");
    twist.click(); // the view redraws: look the section up again
    const nested = () => Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-children .bookspaces-relations-link"));
    expect(nested().map((x) => x.textContent)).toEqual(["queue"]);
    // queue is a kind of ring queue, which is a kind of queue: expanding further reaches ring queue again, which is a leaf
    const closed = () => Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-children .bookspaces-relations-twist[aria-expanded=false]"));
    expect(closed().length).toBe(1);
    closed()[0].click();
    expect(nested().map((x) => x.textContent)).toEqual(["queue", "priority queue", "deque", "ring queue"]);
    expect(closed().length).toBe(0); // the repeat of ring queue has no chevron
    section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-twist")[0].click();
    expect(section(v, "kinds").querySelectorAll(".bookspaces-relations-children").length).toBe(0);
  });
  it("a deeper chain nests, and a longer cycle never loops", async () => {
    const files = { "B/Chain.md": "# Chain\n\nTypes of deque:\n- **head**\n\nTypes of head:\n- **tail**\n\nTypes of tail:\n- **deque**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "queue" });
    const deque = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-row")).find((x) => x.textContent!.startsWith("deque"))!;
    deque.querySelector<HTMLElement>(".bookspaces-relations-twist")!.click();
    for (let i = 0; i < 5; i++) {
      const next = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-children .bookspaces-relations-twist[aria-expanded=false]")).pop();
      if (!next) break;
      next.click();
    }
    const names = Array.from(section(v, "kinds").querySelectorAll(".bookspaces-relations-children .bookspaces-relations-link")).map((x) => x.textContent);
    expect(names).toEqual(["head", "tail", "deque"]);
  });
  it("clicking a term name makes it the current term; the header follows", async () => {
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    const link = section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-link")!;
    link.click();
    expect(v.rlTerm).toBe("priority queue");
    expect(q(v, ".bookspaces-relations-term-title").textContent).toBe("priority queue");
    expect(qa(v, ".bookspaces-relations-section-head")[1].textContent).toBe("Kind of1");
    expect(v.getState()).toEqual({ root: "B", term: "priority queue" });
  });
  it("the current term of a book that was left is not carried to another book", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    v.rlShow("C", null);
    expect(v.rlRoot).toBe("C");
    expect(v.rlTerm).toBeNull();
  });
});

describe("opening", () => {
  it("the definition button opens the term in the Glossary page of the book", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-define")!.click();
    expect(r.app.workspace.viewStates[r.app.workspace.viewStates.length - 1]).toMatchObject({ type: "bookspaces-glossary", state: { root: "B", term: "priority queue" } });
  });
  it("ctrl/cmd-click on a name opens the definition instead of navigating", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-link")!.dispatchEvent(new MouseEvent("click", { ctrlKey: true, bubbles: true }));
    expect(v.rlTerm).toBe("queue");
    expect(r.app.workspace.viewStates[r.app.workspace.viewStates.length - 1]).toMatchObject({ type: "bookspaces-glossary", state: { term: "priority queue" } });
  });
  it("a term of an imported Bookspace opens its page at the term, not the Glossary page", async () => {
    const files = { "B/UseTree.md": "# UseTree\n\nTypes of queue:\n- tree\n" };
    const r = await rig(makeWorld({ files }));
    const v = await mountView(r, { root: "B", term: "queue" });
    const tree = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-row")).find((x) => x.textContent!.startsWith("tree"))!;
    tree.querySelector<HTMLElement>(".bookspaces-relations-define")!.click();
    await settle(50);
    expect(r.app.workspace.opened[r.app.workspace.opened.length - 1]!.path).toBe("C/C1.md");
  });
  it("the source button opens the page at the line", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-source")!.click();
    await settle(50);
    expect(r.app.workspace.opened[r.app.workspace.opened.length - 1]!.path).toBe("B/Queue.md");
    expect(r.app.workspace.openOpts[r.app.workspace.openOpts.length - 1]).toEqual({ eState: { line: 5 } });
  });
  it("the Glossary option off opens the page at the term", async () => {
    const r = await rig(makeWorld({ fm: "bookspaceImports: [C]\nbookspaceGlossary: false" }));
    const v = await mountView(r, { root: "B", term: "queue" });
    section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-define")!.click();
    await settle(50);
    expect(r.app.workspace.opened[r.app.workspace.opened.length - 1]!.path).toBe("B/Queue.md"); // the page that defines it (bold in a list)
  });
});

describe("the filter box", () => {
  const type = (v: RelationsView, text: string) => {
    const input = q(v, ".bookspaces-relations-filter") as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event("input"));
    return input;
  };
  const names = (v: RelationsView) => qa(v, ".bookspaces-relations-suggestion").map((x) => x.textContent);

  it("suggests only terms that have a relation, as you type, prefix matches first", async () => {
    const v = await mountView(await rig(), { root: "B", term: null });
    type(v, "que");
    expect(names(v)).toEqual(["queue", "deque", "priority queue", "ring queue"]);
    type(v, "ta");
    expect(names(v)).toEqual(["tail"]);
    type(v, "stack");
    expect(names(v)).toEqual([]);
    expect(q(v, ".bookspaces-relations-nomatch").textContent).toBe("No term with relations matches.");
    type(v, "");
    expect(qa(v, ".bookspaces-relations-suggestion")).toEqual([]);
  });
  it("Enter selects the first (arrows move); a tap selects; the box clears", async () => {
    const v = await mountView(await rig(), { root: "B", term: null });
    const input = type(v, "que");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    expect(qa(v, ".bookspaces-relations-suggestion")[1].classList.contains("is-picked")).toBe(true);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(v.rlTerm).toBe("deque");
    expect(input.value).toBe("");
    expect(qa(v, ".bookspaces-relations-suggestion")).toEqual([]);
    type(v, "dag");
    qa(v, ".bookspaces-relations-suggestion")[0].click();
    expect(v.rlTerm).toBe("dag");
    expect(q(v, ".bookspaces-relations-term-title").textContent).toBe("dag");
  });
  it("an alias is not offered (it is the main term that has relations)", async () => {
    const v = await mountView(await rig(), { root: "B", term: null });
    type(v, "line");
    expect(names(v)).toEqual([]);
  });
});

describe("following the active page's Bookspace", () => {
  it("opening a page of another book switches the book and clears the term", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    r.app.workspace.open(file(r.app, "C/C1.md"));
    expect(v.rlRoot).toBe("C");
    expect(v.rlTerm).toBeNull();
  });
  it("a page in the same book, or in no book, keeps the term", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    r.app.workspace.open(file(r.app, "B/Terms.md"));
    expect(v.rlTerm).toBe("queue");
    r.app.workspace.open(file(r.app, "Loose.md"));
    expect(v.rlRoot).toBe("B");
    expect(v.rlTerm).toBe("queue");
  });
  it("with no saved book it takes the active page's book on open", async () => {
    const r = await rig();
    r.app.workspace.open(file(r.app, "B/Terms.md"));
    const v = await mountView(r, { root: null });
    expect(v.rlRoot).toBe("B");
  });
});

describe("live updates and touch", () => {
  it("an edit that adds a kind redraws the open view", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    expect(qa(v, ".bookspaces-relations-section-head")[0].textContent).toBe("Kinds4");
    await r.app.vault.modify(file(r.app, "B/Plain.md"), "# Plain\n\nTypes of queue:\n- **head**\n");
    for (let i = 0; i < 4; i++) {
      await settle(600);
      await r.sch.drain();
    }
    expect(qa(v, ".bookspaces-relations-section-head")[0].textContent).toBe("Kinds5");
  });
  it("on a phone the rows keep their buttons visible (nothing is hover-only)", async () => {
    setPlatform("phone");
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    const row = section(v, "kinds").querySelector<HTMLElement>(".bookspaces-relations-row")!;
    expect(row.querySelector(".bookspaces-relations-define")).toBeTruthy();
    expect(row.querySelector(".bookspaces-relations-source")).toBeTruthy();
    expect(row.querySelector(".bookspaces-relations-define")!.getAttribute("aria-label")).toBe("Open the definition");
  });
  it("the book list changing (new manifest text) is only seen through booksChanged", async () => {
    const r = await rig();
    const v = await mountView(r, { root: "B", term: "queue" });
    await r.app.vault.modify(file(r.app, "B/BOOKSPACE.md"), man("Beta", "bookspaceRelations: false", ["Queue"]));
    await loadBooks(r.app as never);
    r.model.booksChanged();
    await settle(200);
    expect(q(v, ".bookspaces-relations-hint").textContent).toBe("Relations are turned off for this Bookspace.");
  });
});

describe("groups: one per list", () => {
  const heads = (v: RelationsView, key: string) => Array.from(section(v, key).querySelectorAll<HTMLElement>(".bookspaces-relations-group-head")).map((h) => h.textContent);
  const headParts = (v: RelationsView, key: string) =>
    Array.from(section(v, key).querySelectorAll<HTMLElement>(".bookspaces-relations-group-head")).map((h) => [h.querySelector(".bookspaces-relations-group-label")!.textContent, h.querySelector(".bookspaces-relations-group-count")!.textContent]);

  it("a single plain group has no header and looks as it always did", async () => {
    const v = await mountView(await rig(), { root: "B", term: "graph" });
    expect(heads(v, "kinds")).toEqual([]);
    expect(rowNames(section(v, "kinds"))).toEqual(["dag"]);
    expect(section(v, "kinds").querySelector(".bookspaces-relations-count")!.textContent).toBe("1");
  });
  it("two lists of one term are two groups: headers (heading text) with their own counts; the section counts distinct members", async () => {
    const v = await mountView(await rig(), { root: "B", term: "queue" });
    expect(headParts(v, "kinds")).toEqual([["Queue", "3"], ["Alias", "1"]]);
    expect(section(v, "kinds").querySelector(".bookspaces-relations-count")!.textContent).toBe("4");
    expect(rowNames(section(v, "kinds"))).toEqual(["priority queue", "deque", "circular buffer variant", "ring queue"]);
  });
  it("a single group that names a facet has a header: by <facet>", async () => {
    const files = { "B/Facet.md": "# Facet\n\nTypes of stack by use case:\n- **deque**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "stack" });
    expect(headParts(v, "kinds")).toEqual([["by use case", "1"]]);
  });
  it("a group with no heading above is named by its page's title; a facet beats a heading", async () => {
    const files = { "B/NoHead.md": "Types of stack:\n- **deque**\n\n# Order\n\nTypes of stack by delivery:\n- **head**\n\nTypes of stack:\n- **tail**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "stack" });
    expect(headParts(v, "kinds")).toEqual([["Order", "1"], ["by delivery", "1"], ["Order", "1"]]); // the first has no heading above: its page's title (the page's first heading, "Order")
  });
  it("the same member in two groups is two rows and counts once in the section", async () => {
    const files = { "B/Two.md": "# Two\n\nTypes of stack by a:\n- **deque**\n\nTypes of stack by b:\n- **deque**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "stack" });
    expect(rowNames(section(v, "kinds"))).toEqual(["deque", "deque"]);
    expect(headParts(v, "kinds")).toEqual([["by a", "1"], ["by b", "1"]]);
    expect(section(v, "kinds").querySelector(".bookspaces-relations-count")!.textContent).toBe("1");
  });
  it("an inverse section shows the parent's lists as groups", async () => {
    const files = { "B/Inv.md": "# Inv\n\nTypes of stack by use case:\n- **deque**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "deque" });
    expect(headParts(v, "kindOf").some(([l]) => l === "by use case")).toBe(true);
  });
  it("drill-down: an expanded member shows its own groups, headers when there is more than one", async () => {
    const files = { "B/Drill.md": "# Drill\n\nTypes of deque by size:\n- **head**\n\nTypes of deque by age:\n- **tail**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "queue" });
    const deque = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-row")).find((x) => x.textContent!.startsWith("deque"))!;
    deque.querySelector<HTMLElement>(".bookspaces-relations-twist")!.click();
    const nested = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-children .bookspaces-relations-group-head")).map((h) => h.textContent);
    expect(nested).toEqual(["by size1", "by age1"]);
    expect(Array.from(section(v, "kinds").querySelectorAll(".bookspaces-relations-children .bookspaces-relations-link")).map((x) => x.textContent)).toEqual(["head", "tail"]);
  });
  it("drill-down of one plain list has no header", async () => {
    const files = { "B/Drill.md": "# Drill\n\nTypes of deque:\n- **head**\n" };
    const v = await mountView(await rig(makeWorld({ files })), { root: "B", term: "queue" });
    const deque = Array.from(section(v, "kinds").querySelectorAll<HTMLElement>(".bookspaces-relations-row")).find((x) => x.textContent!.startsWith("deque"))!;
    deque.querySelector<HTMLElement>(".bookspaces-relations-twist")!.click();
    expect(section(v, "kinds").querySelectorAll(".bookspaces-relations-children .bookspaces-relations-group-head").length).toBe(0);
  });
});
