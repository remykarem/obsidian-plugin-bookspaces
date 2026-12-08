// @vitest-environment happy-dom
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerRelated } from "../../src/related/registerRelated";
import { loadedBooksNow } from "../../src/vault/books";
import { resetWorld, settle } from "../helpers/panel";
import { file, makeWorld, manifest } from "./world";
import { fakeScheduler } from "./fakeScheduler";

beforeEach(() => resetWorld());

function plugin(app: ReturnType<typeof makeWorld>) {
  const cleanups: (() => void)[] = [];
  const reads: string[] = [];
  const inner = app.vault.cachedRead.bind(app.vault);
  app.vault.cachedRead = (f) => (reads.push(f.path), inner(f));
  return {
    app, cleanups, reads,
    registerEditorExtension: vi.fn(),
    registerEvent: vi.fn(),
    register: (cb: () => void) => void cleanups.push(cb),
  };
}

describe("registerRelated", () => {
  it("scans nothing at plugin start, not even once the books are loaded", async () => {
    const app = makeWorld();
    const p = plugin(app);
    const sch = fakeScheduler();
    registerRelated(p as never, sch.schedule);
    await settle(500);
    await sch.drain();
    expect(loadedBooksNow(app as never).map((b) => b.root).sort()).toEqual(["B", "C"]);
    expect(p.reads.filter((r) => !r.endsWith("BOOKSPACE.md"))).toEqual([]); // only the manifests are read, as for the panel
    expect(p.registerEditorExtension).toHaveBeenCalledTimes(1);
  });

  it("starts when a page is shown, follows the manifest option, and cleans up on unload", async () => {
    const app = makeWorld();
    const p = plugin(app);
    const sch = fakeScheduler();
    const model = registerRelated(p as never, sch.schedule);
    await settle(100);
    model.subscribe(() => model.snapshotFor("B/Cache.md"));
    expect(model.snapshotFor("B/Cache.md").kind).toBe("waiting");
    for (let i = 0; i < 5; i++) {
      await settle(50);
      await sch.drain();
    }
    expect(model.snapshotFor("B/Cache.md").kind).toBe("ready");
    expect(p.reads.some((r) => r === "B/Router.md")).toBe(true);
    await app.vault.modify(file(app, "B/BOOKSPACE.md"), manifest("bookspaceRelated: false"));
    await settle(100);
    await sch.drain();
    expect(model.indexedRoots).toEqual([]);
    expect(model.snapshotFor("B/Cache.md")).toEqual({ kind: "hidden" });
    p.cleanups.forEach((c) => c());
    expect(model.snapshotFor("B/Cache.md")).toEqual({ kind: "hidden" });
  });
});

describe("shape guard", () => {
  it("nothing in related/ extends an Obsidian View, Modal, Component or render child (their members would clash)", () => {
    const dir = resolve(__dirname, "../../src/related");
    const hits = readdirSync(dir).filter((f) => /\bextends\s+(\w*View|Modal|Component|MarkdownRenderChild|Plugin|PluginSettingTab)\b/.test(readFileSync(join(dir, f), "utf8")));
    expect(hits).toEqual([]);
  });
  it("the plain classes keep clear of the member names Obsidian reserves anyway", () => {
    const dir = resolve(__dirname, "../../src/related");
    const RESERVED = ["open", "close", "load", "unload", "onload", "onunload", "onResize", "file", "source", "scope", "app", "containerEl"];
    const bad: string[] = [];
    for (const f of readdirSync(dir)) {
      const text = readFileSync(join(dir, f), "utf8");
      for (const m of text.matchAll(/^(?:export )?class \w+[^{]*\{\n([\s\S]*?)\n\}\n/gm)) {
        for (const mm of m[1].matchAll(/^  (?:private |public |protected |readonly )*(?:async )?(?:get )?([A-Za-z_]\w*)\s*(?:\(|[:=!])/gm)) {
          if (RESERVED.includes(mm[1])) bad.push(`${f}: ${mm[1]}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
