import { describe, expect, it, vi } from "vitest";
import { FakeApp } from "../helpers/fakeApp";
import { Plugin } from "../helpers/obsidian";
import { RelationSettingsStore, TEMPLATES_MAX, cleanRelationSettings, defaultRelationSettings, relationSettingsFor, relationSettingsFromData } from "../../src/core/relationSettings";
import { BUILTIN_LEAD_INS, effectiveLeadIns, testLeadIn, type RelationTag } from "../../src/core/relations";
import { loadRelationSettings, saveRelationSettings } from "../../src/settings/relationsData";

const DEFAULT = defaultRelationSettings();

describe("cleaning", () => {
  it("defaults: no templates, built-ins on", () => {
    expect(DEFAULT).toEqual({
      templates: { taxonomy: [], anatomy: [], example: [], property: [] },
      builtins: { taxonomy: true, anatomy: true, example: true, property: true },
    });
  });
  it("garbage gives the defaults and never throws", () => {
    for (const raw of [null, undefined, 5, "x", [], {}, { relations: 5 }, { relations: [] }, { relations: { templates: "no", builtins: 3 } }, { relations: { templates: [], builtins: [] } }]) {
      expect(relationSettingsFromData(raw)).toEqual(DEFAULT);
    }
    expect(cleanRelationSettings({ templates: { taxonomy: "x", anatomy: 5, example: null, property: { a: 1 } }, builtins: { taxonomy: "no", anatomy: 0, example: null } })).toEqual(DEFAULT);
  });
  it("keeps strings, drops other items, keeps invalid templates as typed", () => {
    const s = cleanRelationSettings({ templates: { taxonomy: ["Kinds of {term}", 5, null, "no placeholder", "", { a: 1 }] } });
    expect(s.templates.taxonomy).toEqual(["Kinds of {term}", "no placeholder", ""]);
  });
  it("one bad part does not spoil another", () => {
    const s = relationSettingsFromData({ relations: { templates: { taxonomy: ["a {term}"], anatomy: 7 }, builtins: { taxonomy: false, anatomy: "x", example: false } } });
    expect(s.templates).toEqual({ taxonomy: ["a {term}"], anatomy: [], example: [], property: [] });
    expect(s.builtins).toEqual({ taxonomy: false, anatomy: true, example: false, property: true });
  });
  it("ignores unknown relations and caps the count", () => {
    const s = cleanRelationSettings({ templates: { bogus: ["x {term}"], example: Array.from({ length: 80 }, (_, i) => `n${i} {term}`) } });
    expect(Object.keys(s.templates)).toEqual(["taxonomy", "anatomy", "example", "property"]);
    expect(s.templates.example).toHaveLength(TEMPLATES_MAX);
  });
});

describe("store", () => {
  it("notifies only on a change and can unsubscribe", () => {
    const s = new RelationSettingsStore();
    const cb = vi.fn();
    const off = s.subscribe(cb);
    s.set(defaultRelationSettings());
    s.set(null);
    expect(cb).not.toHaveBeenCalled();
    s.set({ builtins: { taxonomy: false } });
    s.set({ builtins: { taxonomy: false } });
    s.set({ builtins: { taxonomy: false }, templates: { taxonomy: ["a {term}"] } });
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    s.set(null);
    expect(cb).toHaveBeenCalledTimes(2);
  });
  it("one store per app", () => {
    const a = {};
    expect(relationSettingsFor(a)).toBe(relationSettingsFor(a));
    expect(relationSettingsFor({})).not.toBe(relationSettingsFor(a));
  });
});

describe("data.json", () => {
  it("old data without the key loads as defaults and keeps other keys on save", async () => {
    const app = new FakeApp();
    const plugin = new Plugin(app);
    plugin.data = { related: { pages: 4 } };
    relationSettingsFor(app).set({ builtins: { taxonomy: false } });
    await loadRelationSettings(plugin as never);
    expect(relationSettingsFor(app).get()).toEqual(DEFAULT);
    const next = { ...DEFAULT, templates: { ...DEFAULT.templates, example: ["Instances of {term}"] } };
    await saveRelationSettings(plugin as never, next);
    expect(plugin.data).toEqual({ related: { pages: 4 }, relations: next });
    expect(relationSettingsFor(app).get()).toEqual(next);
  });
  it("loads a stored value, a corrupt one gives the defaults", async () => {
    const app = new FakeApp();
    const plugin = new Plugin(app);
    plugin.data = { relations: { templates: { property: ["Traits of {term}"] }, builtins: { property: false } } };
    await loadRelationSettings(plugin as never);
    expect(relationSettingsFor(app).get().templates.property).toEqual(["Traits of {term}"]);
    expect(relationSettingsFor(app).get().builtins.property).toBe(false);
    plugin.data = { relations: "junk" };
    await loadRelationSettings(plugin as never);
    expect(relationSettingsFor(app).get()).toEqual(DEFAULT);
  });
});

describe("effective table", () => {
  const tags: RelationTag[] = ["taxonomy", "anatomy", "example", "property"];
  it("with the defaults it is the built-ins", () => {
    const { patterns, errors } = effectiveLeadIns(DEFAULT);
    expect(patterns.map((p) => p.source).sort()).toEqual(BUILTIN_LEAD_INS.map((p) => p.source).sort());
    expect(tags.every((t) => errors[t].length === 0)).toBe(true);
  });
  it("a user template comes before the built-ins of its relation", () => {
    const { patterns } = effectiveLeadIns({ ...DEFAULT, templates: { ...DEFAULT.templates, taxonomy: ["Flavours of {term}", "Sorts of {term}"] } });
    const tax = patterns.filter((p) => p.relation === "taxonomy");
    expect(tax.slice(0, 2).map((p) => [p.name, p.builtin])).toEqual([["Flavours of {term}", false], ["Sorts of {term}", false]]);
    expect(tax.slice(2).every((p) => p.builtin)).toBe(true);
    expect(testLeadIn("Flavours of the claim", patterns)).toMatchObject({ relation: "taxonomy", subject: "claim", pattern: "Flavours of {term}" });
    expect(testLeadIn("Kinds of claim", patterns)).toMatchObject({ relation: "taxonomy", subject: "claim" });
  });
  it("a user template wins over a built-in that also matches", () => {
    const { patterns } = effectiveLeadIns({ ...DEFAULT, templates: { ...DEFAULT.templates, anatomy: ["Kinds of {term}"] } });
    expect(testLeadIn("Kinds of claim", patterns)?.relation).toBe("anatomy");
  });
  it("the built-ins toggle is per relation", () => {
    const { patterns } = effectiveLeadIns({ templates: { ...DEFAULT.templates, example: ["Instances of {term}"] }, builtins: { taxonomy: false, anatomy: true, example: false, property: true } });
    expect(patterns.some((p) => p.relation === "taxonomy")).toBe(false);
    expect(patterns.filter((p) => p.relation === "example").map((p) => p.name)).toEqual(["Instances of {term}"]);
    expect(patterns.some((p) => p.relation === "anatomy" && p.builtin)).toBe(true);
    expect(testLeadIn("Types of claim", patterns)).toBeNull();
    expect(testLeadIn("Instances of claim", patterns)?.relation).toBe("example");
  });
  it("an invalid template is reported in place and ignored by matching", () => {
    const { patterns, errors } = effectiveLeadIns({ ...DEFAULT, templates: { ...DEFAULT.templates, property: ["Traits of {term}", "no placeholder", "", "Traits of {term}"] } });
    expect(errors.property.map((e) => e === null)).toEqual([true, false, false, true]);
    expect(errors.property[1]).toContain("{term}");
    expect(patterns.filter((p) => !p.builtin)).toHaveLength(2);
  });
  it("everything off and nothing typed gives an empty table", () => {
    expect(effectiveLeadIns({ ...DEFAULT, builtins: { taxonomy: false, anatomy: false, example: false, property: false } }).patterns).toEqual([]);
  });
});
