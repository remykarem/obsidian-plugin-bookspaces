// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { resetWorld, settle } from "../helpers/panel";
import { loadBooks } from "../../src/vault/books";
import { RelationsModel } from "../../src/relations/relationsModel";
import { fakeScheduler } from "../related/fakeScheduler";
import { relationSettingsFor, defaultRelationSettings } from "../../src/core/relationSettings";
import { makeWorld, rig } from "./world";

beforeEach(() => resetWorld());

const EXTRA = { "B/Extra.md": "# Extra\n\nSorts of graph:\n- **edge**\n" };
const withTemplate = (templates: object) => ({ ...defaultRelationSettings(), templates: { ...defaultRelationSettings().templates, ...templates } });
const kids = (r: Awaited<ReturnType<typeof rig>>) => r.model.graphFor("B").children("graph", "taxonomy").map((i) => (i.member.tag === "term" ? i.member.term : i.member.text));

describe("Relations model with user templates", () => {
  it("reads a list that only a user template introduces", async () => {
    const app = makeWorld({ files: EXTRA });
    relationSettingsFor(app).set(withTemplate({ taxonomy: ["Sorts of {term}"] }));
    const r = await rig(app);
    r.model.status("B");
    await r.finish();
    expect(kids(r)).toContain("edge");
  });

  it("re-extracts every page when the templates change, and shows Indexing meanwhile", async () => {
    const r = await rig(makeWorld({ files: EXTRA }));
    r.model.status("B");
    await r.finish();
    expect(r.model.status("B").kind).toBe("ready");
    const before = r.model.readsOf("B");
    const first = kids(r);
    expect(first).toEqual(["dag"]);
    relationSettingsFor(r.app).set(withTemplate({ taxonomy: ["Sorts of {term}"] }));
    expect(r.model.status("B").kind).toBe("indexing");
    await r.finish();
    expect(r.model.status("B").kind).toBe("ready");
    expect(r.model.readsOf("B")).toBeGreaterThan(before);
    expect(kids(r)).toEqual(["dag", "edge"]);
  });

  it("turning the built-ins off drops what only they read", async () => {
    const r = await rig(makeWorld({ files: EXTRA }));
    r.model.status("B");
    await r.finish();
    expect(kids(r)).toEqual(["dag"]);
    relationSettingsFor(r.app).set({ ...defaultRelationSettings(), builtins: { ...defaultRelationSettings().builtins, taxonomy: false } });
    r.model.status("B");
    await r.finish();
    expect(kids(r)).toEqual([]);
  });

  it("a change that leaves the table the same does not read again; an invalid template changes nothing", async () => {
    const r = await rig(makeWorld({ files: EXTRA }));
    r.model.status("B");
    await r.finish();
    const reads = r.model.readsOf("B");
    relationSettingsFor(r.app).set(withTemplate({ taxonomy: ["no placeholder here"] }));
    r.model.status("B");
    await r.finish();
    expect(r.model.readsOf("B")).toBe(reads);
  });

  it("does not read a page while no view asks, even after a change", async () => {
    const app = makeWorld({ files: EXTRA });
    await loadBooks(app as never);
    const sch = fakeScheduler();
    const model = new RelationsModel(app as never, sch.schedule);
    const reads: string[] = [];
    const inner = app.vault.cachedRead.bind(app.vault);
    app.vault.cachedRead = (f: never) => (reads.push((f as { path: string }).path), inner(f));
    model.subscribe(() => undefined); // a listener, but nobody calls status
    reads.length = 0;
    relationSettingsFor(app).set(withTemplate({ taxonomy: ["Sorts of {term}"] }));
    await settle(600);
    await sch.drain();
    expect(model.indexedRoots).toEqual([]);
    expect(model.readsOf("B")).toBe(0);
    expect(reads).toEqual([]);
    model.dispose();
  });

  it("stops listening to the settings when disposed", async () => {
    const r = await rig();
    r.model.dispose();
    expect(() => relationSettingsFor(r.app).set(withTemplate({ taxonomy: ["Sorts of {term}"] }))).not.toThrow();
  });
});
