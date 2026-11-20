import { describe, expect, it } from "vitest";
import type { TFile } from "obsidian";
import { TagsIndex, tagsIndexFor } from "../../src/tags/tagsIndex";
import { FakeApp } from "../helpers/fakeApp";

const setup = (files: Record<string, string>) => {
  const app = new FakeApp(files);
  const index = new TagsIndex(app as never);
  const f = (p: string) => app.vault.getAbstractFileByPath(p) as TFile;
  return { app, index, f };
};

describe("TagsIndex", () => {
  it("reads inline tags and every frontmatter form, normalised and deduped", () => {
    const { index, f } = setup({
      "inline.md": "# T\n\nText #Idea and #idea again, #a/b.\n",
      "list.md": "---\ntags:\n  - alpha\n  - '#beta'\n---\nbody",
      "flow.md": "---\ntags: [one, two]\n---\n",
      "string.md": "---\ntags: x, y\n---\n",
    });
    expect(index.tagsOf(f("inline.md"))).toEqual(["#Idea", "#a/b"]);
    expect(index.tagsOf(f("list.md"))).toEqual(["#alpha", "#beta"]);
    expect(index.tagsOf(f("flow.md"))).toEqual(["#one", "#two"]);
    expect(index.tagsOf(f("string.md"))).toEqual(["#x", "#y"]);
  });
  it("skips code blocks, inline code, headings and numbers", () => {
    const { index, f } = setup({ "c.md": "# Heading\n\n```\n#fenced\n```\n\n`#inline` and #real, issue #12\n" });
    expect(index.tagsOf(f("c.md"))).toEqual(["#real"]);
  });
  it("caches per file: one read until invalidated, and a page edit reads only that page", () => {
    const { index, f } = setup({ "a.md": "#a", "b.md": "#b" });
    index.tagsOf(f("a.md"));
    index.tagsOf(f("b.md"));
    index.tagsOf(f("a.md"));
    expect(index.reads).toBe(2);
    index.invalidate("a.md");
    index.tagsOf(f("a.md"));
    index.tagsOf(f("b.md"));
    expect(index.reads).toBe(3);
  });
  it("sees the new tags after invalidation", async () => {
    const { app, index, f } = setup({ "a.md": "#a" });
    expect(index.tagsOf(f("a.md"))).toEqual(["#a"]);
    await app.vault.modify(f("a.md"), "#b");
    expect(index.tagsOf(f("a.md"))).toEqual(["#a"]);
    index.invalidate("a.md");
    expect(index.tagsOf(f("a.md"))).toEqual(["#b"]);
  });
  it("follows a rename and forgets on clear", () => {
    const { index, f } = setup({ "a.md": "#a" });
    index.tagsOf(f("a.md"));
    index.moved("a.md", "z.md");
    index.tagsOf({ path: "z.md" } as TFile);
    expect(index.reads).toBe(1);
    index.clear();
    index.tagsOf(f("a.md"));
    expect(index.reads).toBe(2);
  });
  it("returns null, and remembers nothing, for a page that is not indexed", () => {
    const { index } = setup({});
    expect(index.tagsOf({ path: "nope.md", extension: "md" } as TFile)).toBeNull();
    expect(index.reads).toBe(0);
  });
  it("is one per app", () => {
    const { app } = setup({});
    expect(tagsIndexFor(app as never)).toBe(tagsIndexFor(app as never));
  });
});
