// A vault for the Related pages tests: book B (a few pages with glossary terms), book C, a loose page.
import type { TFile } from "obsidian";
import { FakeApp } from "../helpers/fakeApp";
import { loadBooks } from "../../src/vault/books";
import { RelatedModel } from "../../src/related/relatedModel";
import { settle } from "../helpers/panel";
import { fakeScheduler } from "./fakeScheduler";

export const manifest = (fm = "", pages = ["Cache", "Router", "Proxy", "Disk", "Net"]) =>
  `---\nbookspaceVersion: 1\nbookspaceTitle: "Beta"\n${fm}\n---\n\n${pages.map((p) => `- [[${p}]]`).join("\n")}\n`;

export const PAGES: Record<string, string> = {
  "B/Cache.md": "# Cache\n\n**cache** — a fast store. A cache hit is fast; the router sends traffic here. A cache miss is slow.\n",
  "B/Router.md": "# Router\n\n**router** — forwards packets. Every router uses a cache and a proxy.\n",
  "B/Proxy.md": "# Proxy\n\n**proxy** — an intermediary. A proxy may cache. The router too.\n",
  "B/Disk.md": "# Disk\n\n**disk** — storage. The disk is slow.\n",
  "B/Net.md": "# Net\n\nNothing about the terms here, only other words.\n",
};

export function makeWorld(o: { fm?: string; files?: Record<string, string> } = {}): FakeApp {
  return new FakeApp(
    {
      "B/BOOKSPACE.md": manifest(o.fm ?? ""),
      ...PAGES,
      "C/BOOKSPACE.md": manifest("", ["C1"]).replace("Beta", "Gamma"),
      "C/C1.md": "# C1\n\n**gamma** — g. A cache and a router.\n",
      "Loose.md": "# Loose\n\ncache router proxy\n",
      ...o.files,
    },
    "Test Vault",
  );
}

export const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

export interface Rig {
  app: FakeApp;
  model: RelatedModel;
  sch: ReturnType<typeof fakeScheduler>;
  /** cachedRead calls so far, by path. */
  reads: string[];
  /** Let the glossary scan (real timers faked) and the counting (fake scheduler) both finish. */
  finish(): Promise<void>;
  /** Show a page like a view does: ask now, and ask again whenever the model says something changed. */
  show(path: string): ReturnType<RelatedModel["snapshotFor"]>;
}

export async function rig(app: FakeApp = makeWorld()): Promise<Rig> {
  await loadBooks(app as never);
  const reads: string[] = [];
  const inner = app.vault.cachedRead.bind(app.vault);
  app.vault.cachedRead = (f: TFile) => (reads.push(f.path), inner(f));
  const sch = fakeScheduler();
  const model = new RelatedModel(app as never, sch.schedule);
  const v = app.vault as unknown as { on(n: string, cb: (...a: never[]) => void): unknown };
  for (const k of ["create", "modify", "delete"] as const) v.on(k, ((f: never) => model.fileEvent(k, f)) as never);
  v.on("rename", ((f: never, old: string) => model.fileEvent("rename", f, old)) as never);
  const shown = new Set<string>();
  model.subscribe(() => shown.forEach((p) => model.snapshotFor(p)));
  const show = (p: string) => (shown.add(p), model.snapshotFor(p));
  const finish = async () => {
    for (let i = 0; i < 6; i++) {
      await settle(50);
      await sch.drain();
    }
  };
  return { app, model, sch, reads, finish, show };
}
