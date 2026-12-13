// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const ui = vi.hoisted(() => ({ confirm: true, confirms: [] as string[][], pick: "T" as string | null, picked: [] as { roots: string[]; placeholder: string }[] }));
vi.mock("../../src/panel/menus/dialogs", async (orig) => ({
  ...(await orig<typeof import("../../src/panel/menus/dialogs")>()),
  confirmDialog: vi.fn(async (_a: unknown, heading: string, message: string, action: string) => (ui.confirms.push([heading, message, action]), ui.confirm)),
}));
vi.mock("../../src/bookCreation/bookPicker", async (orig) => ({
  ...(await orig<typeof import("../../src/bookCreation/bookPicker")>()),
  pickFromBooks: vi.fn(async (_a: unknown, books: { root: string }[], placeholder: string) => {
    ui.picked.push({ roots: books.map((b) => b.root), placeholder });
    return books.find((b) => b.root === ui.pick) ?? null;
  }),
}));

import { FakeApp } from "../helpers/fakeApp";
import { Notice } from "../helpers/obsidian";
import { moveToBookspaceFlow } from "../../src/panel/menus/moveToBookspace";
import { entryActions } from "../../src/panel/menus/entryActions";
import { otherWritableBooks, loadBooks } from "../../src/vault/books";
import { partBlock } from "../../src/core/movePart";

const SRC = `---
bookspaceVersion: 1
bookspaceTitle: "Source"
---

## Keep

- [[Keep note]]

## Net work

- [[Net a]]
  - [Sub](./sub.md)
- Draft idea
- [[Shared]]
- [Foreign](./../Other/x.md)
- [Away](https://example.com)

---

- [[After]]

## Tail

- [[Shared]]
`;
const TGT = `---\nbookspaceVersion: 1\nbookspaceTitle: "Target"\n---\n\n## First\n\n- [[T note]]\n`;
const files = (): Record<string, string> => ({
  "A/BOOKSPACE.md": SRC,
  "A/Keep note.md": "k",
  "A/Net work/Net a.md": "a",
  "A/sub.md": "s",
  "A/Shared.md": "sh",
  "A/After.md": "af",
  "Other/BOOKSPACE.md": `---\nbookspaceVersion: 1\nbookspaceTitle: "Other"\n---\n`,
  "Other/x.md": "x",
  "T/BOOKSPACE.md": TGT,
  "T/T note.md": "t",
});

const world = (extra: Record<string, string> = {}) => {
  const app = new FakeApp({ ...files(), ...extra }) as any;
  const refreshSoon = vi.fn();
  const host = { app, refreshSoon } as any;
  const manifest = app.vault.getAbstractFileByPath("A/BOOKSPACE.md");
  const run = async () => {
    const loaded = (await loadBooks(app)).find((b) => b.root === "A")!;
    const text = await app.vault.read(manifest);
    const line = text.split("\n").indexOf("## Net work");
    await moveToBookspaceFlow({ host, loaded, row: { kind: "part", line, title: "Net work" } as any, text });
  };
  return { app, host, refreshSoon, manifest, run };
};
const src = (w: ReturnType<typeof world>) => w.app.vault.content("A/BOOKSPACE.md") as string;
const tgt = (w: ReturnType<typeof world>) => w.app.vault.content("T/BOOKSPACE.md") as string;
const exists = (w: ReturnType<typeof world>, p: string) => !!w.app.vault.getAbstractFileByPath(p);

beforeEach(() => {
  ui.confirm = true;
  ui.confirms = [];
  ui.pick = "T";
  ui.picked = [];
  Notice.messages = [];
});

describe("move part to another Bookspace: success", () => {
  it("moves the files, copies the list to the target, removes it from the source, and says so", async () => {
    const w = world();
    const order: string[] = [];
    w.app.vault.on("modify", (f: { path: string }) => f.path.endsWith("BOOKSPACE.md") && order.push(f.path));
    w.app.vault.on("rename", (f: { path: string }, old: string) => order.push(`rename ${old} > ${f.path}`));
    await w.run();
    expect(exists(w, "T/Net work/Net a.md")).toBe(true);
    expect(exists(w, "T/Net work/sub.md")).toBe(true);
    expect(exists(w, "A/Net work/Net a.md")).toBe(false);
    expect(exists(w, "A/Shared.md")).toBe(true); // also listed in Tail
    expect(exists(w, "Other/x.md")).toBe(true);
    expect(tgt(w)).toBe(
      TGT +
        "\n## Net work\n\n- [[Net a]]\n  - [Sub](./Net%20work/sub.md)\n- Draft idea\n- [[Shared]]\n- [Foreign](../Other/x.md)\n- [Away](https://example.com)\n",
    );
    expect(src(w)).toBe(SRC.replace(/## Net work[\s\S]*?(?=---\n\n- \[\[After)/, ""));
    expect(src(w)).toContain("## Keep");
    expect(src(w)).toContain("---\n\n- [[After]]\n\n## Tail");
    // renames first, then the target manifest, then the source manifest
    expect(order.slice(-2)).toEqual(["T/BOOKSPACE.md", "A/BOOKSPACE.md"]);
    expect(order.filter((o) => o.startsWith("rename"))).toEqual(["rename A/Net work/Net a.md > T/Net work/Net a.md", "rename A/sub.md > T/Net work/sub.md"]);
    expect(Notice.messages[Notice.messages.length - 1]).toBe('Moved "Net work" to Target (2 pages moved, 2 stayed).');
    expect(w.refreshSoon).toHaveBeenCalled();
  });

  it("asks once, naming the target, the counts and the first moved paths", async () => {
    const w = world();
    await w.run();
    expect(ui.picked).toEqual([{ roots: ["Other", "T"], placeholder: "Move to Bookspace…" }]);
    const [heading, message, action] = ui.confirms[0];
    expect([heading, action]).toEqual(["Move part", "Move"]);
    expect(message.split("\n")[0]).toBe(
      'Move "Net work" to Target? 2 pages will be moved to T/Net work/. 2 pages stay where they are and keep their links. Links to the moved pages are updated.',
    );
    expect(message).toContain("A/Net work/Net a.md → T/Net work/Net a.md");
    expect(message).not.toMatch(/entr/i);
  });

  it("keeps CRLF in the target manifest", async () => {
    const w = world({ "T/BOOKSPACE.md": TGT.replace(/\n/g, "\r\n") });
    await w.run();
    expect(tgt(w).replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(tgt(w)).toContain("## Net work\r\n\r\n- [[Net a]]\r\n");
  });

  it("a Part of only stubs moves as text; no file is touched", async () => {
    const w = world({ "A/BOOKSPACE.md": SRC.replace(/- \[\[Net a\]\]\n {2}- \[Sub\]\(\.\/sub\.md\)\n/, "").replace("- [[Shared]]\n- [Foreign](./../Other/x.md)\n", "") });
    await w.run();
    expect(exists(w, "A/sub.md")).toBe(true);
    expect(tgt(w)).toContain("## Net work\n\n- Draft idea\n- [Away](https://example.com)\n");
    expect(src(w)).not.toContain("Net work");
    expect(ui.confirms[0][1].split("\n")[0]).toContain("No page files will be moved");
  });

  it("a wikilink that no longer finds its file in the target is rewritten to one that does", async () => {
    const w = world();
    const make = w.app.fileManager.generateMarkdownLink;
    w.app.fileManager.generateMarkdownLink = (f: any, s: string, sub?: string, a?: string) => (f.path === "T/Net work/Net a.md" ? "[[Net work/Net a]]" : make(f, s, sub, a));
    const find = w.app.metadataCache.getFirstLinkpathDest.bind(w.app.metadataCache);
    w.app.metadataCache.getFirstLinkpathDest = (l: string, from: string) => (from === "T/BOOKSPACE.md" ? null : find(l, from)); // nothing resolves from the target manifest
    await w.run();
    expect(tgt(w)).toContain("- [[Net work/Net a]]\n");
  });
});

describe("move part to another Bookspace: refusals and aborts", () => {
  it("offers only the other writable Bookspaces; a read-only one is not offered", async () => {
    const w = world({ "Other/BOOKSPACE.md": "---\nbookspaceVersion: 2\n---\n" });
    await w.run();
    expect(ui.picked[0].roots).toEqual(["T"]);
  });

  it("with no other writable Bookspace it says so and asks nothing", async () => {
    const w = world({ "Other/BOOKSPACE.md": "---\nbookspaceVersion: 2\n---\n", "T/BOOKSPACE.md": "---\nbookspaceVersion: 9\n---\n" });
    await w.run();
    expect(ui.picked).toEqual([]);
    expect(Notice.messages).toEqual(["There is no other Bookspace to move this part to."]);
    expect(exists(w, "A/sub.md")).toBe(true);
  });

  it("a read-only source refuses", async () => {
    const w = world({ "A/BOOKSPACE.md": SRC.replace("bookspaceVersion: 1", "bookspaceVersion: 3") });
    await w.run();
    expect(Notice.messages[0]).toMatch(/read-only/);
    expect(ui.picked).toEqual([]);
  });

  it("dismissing the picker or the confirmation changes nothing", async () => {
    const w = world();
    ui.pick = null;
    await w.run();
    ui.pick = "T";
    ui.confirm = false;
    await w.run();
    expect(src(w)).toBe(SRC);
    expect(tgt(w)).toBe(TGT);
    expect(exists(w, "A/sub.md")).toBe(true);
    expect(Notice.messages).toEqual([]);
  });

  it("a collision aborts before anything is touched, naming the offender", async () => {
    const w = world({ "T/Net work/sub.md": "already here" });
    const renames = vi.spyOn(w.app.fileManager, "renameFile");
    await w.run();
    expect(renames).not.toHaveBeenCalled();
    expect(ui.confirms).toEqual([]);
    expect(Notice.messages[0]).toBe('Nothing was moved: "T/Net work/sub.md" already exists.');
    expect(src(w)).toBe(SRC);
    expect(tgt(w)).toBe(TGT);
  });

  it("a destination folder that is a file aborts", async () => {
    const w = world({ "T/Net work": "i am a file" });
    await w.run();
    expect(Notice.messages[0]).toMatch(/^Nothing was moved: "T\/Net work" is a file/);
    expect(exists(w, "A/sub.md")).toBe(true);
  });

  it("a manifest that changed since the panel was drawn aborts", async () => {
    const w = world();
    const loaded = (await loadBooks(w.app)).find((b) => b.root === "A")!;
    const stale = SRC;
    await w.app.vault.modify(w.manifest, SRC.replace("## Keep\n", "## Keep\n\n- Added\n"));
    const line = stale.split("\n").indexOf("## Net work");
    await moveToBookspaceFlow({ host: w.host, loaded, row: { kind: "part", line, title: "Net work" } as any, text: stale });
    expect(Notice.messages[0]).toMatch(/changed since the panel was drawn/);
    expect(exists(w, "A/sub.md")).toBe(true);
    expect(tgt(w)).toBe(TGT);
  });

  it("the second rename failing moves the first file back and leaves the manifests alone", async () => {
    const w = world();
    const real = w.app.fileManager.renameFile;
    let n = 0;
    w.app.fileManager.renameFile = async (f: any, to: string) => {
      if (++n === 2) throw new Error("locked");
      return real(f, to);
    };
    await w.run();
    expect(exists(w, "A/Net work/Net a.md")).toBe(true);
    expect(exists(w, "T/Net work/Net a.md")).toBe(false);
    expect(Notice.messages[0]).toBe('Could not move "A/sub.md" (locked). Everything that had moved was put back. "Net work" was not changed.');
    expect(src(w)).toBe(SRC);
    expect(tgt(w)).toBe(TGT);
  });

  it("the first rename failing changes nothing", async () => {
    const w = world();
    w.app.fileManager.renameFile = async () => {
      throw new Error("locked");
    };
    await w.run();
    expect(Notice.messages[0]).toMatch(/^Could not move "A\/Net work\/Net a.md" \(locked\)\./);
    expect(src(w)).toBe(SRC);
    expect(tgt(w)).toBe(TGT);
  });

  it("a failed move back is reported with the files left behind", async () => {
    const w = world();
    const real = w.app.fileManager.renameFile;
    let n = 0;
    w.app.fileManager.renameFile = async (f: any, to: string) => {
      if (++n >= 2) throw new Error("locked");
      return real(f, to);
    };
    await w.run();
    expect(Notice.messages[0]).toContain("could not be moved back");
    expect(Notice.messages[0]).toContain("T/Net work/Net a.md");
  });

  it("a manifest edited while the files move stops before the target is written", async () => {
    const w = world();
    const real = w.app.fileManager.renameFile;
    w.app.fileManager.renameFile = async (f: any, to: string) => {
      await real(f, to);
      await w.app.vault.modify(w.manifest, SRC.replace("- Draft idea\n", ""));
    };
    await w.run();
    expect(Notice.messages[0]).toMatch(/changed while moving\. 2 page file\(s\) were moved, but "Net work" was not copied/);
    expect(tgt(w)).toBe(TGT);
    expect(src(w)).toContain("## Net work");
  });

  it("a failing target write leaves the source part in place and says so", async () => {
    const w = world();
    const process = w.app.vault.process.bind(w.app.vault);
    w.app.vault.process = async (f: any, fn: any) => {
      if (f.path === "T/BOOKSPACE.md") throw new Error("disk full");
      return process(f, fn);
    };
    await w.run();
    expect(Notice.messages[0]).toMatch(/then "Net work" stopped \(disk full\)/);
    expect(partBlock(src(w), SRC.split("\n").indexOf("## Net work"))).not.toBeNull();
  });

  it("the source block is removed only after the target write succeeded", async () => {
    const w = world();
    const process = w.app.vault.process.bind(w.app.vault);
    const seen: string[] = [];
    w.app.vault.process = async (f: any, fn: any) => (seen.push(f.path), process(f, fn));
    await w.run();
    expect(seen).toEqual(["T/BOOKSPACE.md", "A/BOOKSPACE.md"]);
  });
});

describe("the toolbar and menu rules", () => {
  it("move is on for a Part only when another writable Bookspace exists", async () => {
    const w = world();
    const books = await loadBooks(w.app);
    const here = books.find((b) => b.root === "A")!;
    expect(otherWritableBooks(books, here).map((b) => b.root)).toEqual(["Other", "T"]);
    const solo = new FakeApp({ "A/BOOKSPACE.md": SRC }) as any;
    const one = await loadBooks(solo);
    expect(otherWritableBooks(one, one[0])).toEqual([]);
    const row = { kind: "part", line: SRC.split("\n").indexOf("## Net work"), title: "Net work" } as never;
    const on = (can: boolean) => entryActions(row, SRC, true, can).find((a) => a.id === "move")!.enabled;
    expect([on(true), on(false)]).toEqual([true, false]);
  });
});
