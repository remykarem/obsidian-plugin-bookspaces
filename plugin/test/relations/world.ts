// A vault for the Relations tests: book B (terms, aliases, a concept, lists), book C (imported by B, with a list of its own).
import type { TFile } from "obsidian";
import { FakeApp } from "../helpers/fakeApp";
import { loadBooks } from "../../src/vault/books";
import { RelationsModel } from "../../src/relations/relationsModel";
import { settle } from "../helpers/panel";
import { fakeScheduler } from "../related/fakeScheduler";

export const man = (title: string, fm: string, pages: string[]) =>
  `---\nbookspaceVersion: 1\nbookspaceTitle: "${title}"\n${fm}\n---\n\n${pages.map((p) => `- [[${p}]]`).join("\n")}\n`;

export const PAGES: Record<string, string> = {
  "B/Queue.md":
    "# Queue\n\n**queue** (aka \"**line**\") — a first-in first-out structure.\n\nTypes of queue:\n- **priority queue** — ordered by priority\n- **deque**\n- circular buffer variant\n\nParts of queue:\n1. **head** — where items leave\n2. **tail**\n\nExamples of buffer:\n- **queue** — a buffer of work\n",
  "B/Terms.md":
    "# Terms\n\n**priority queue** — a queue with priorities. **deque** — double ended. **head** — front. **tail** — back. **ring queue** — fixed size. **dag** — acyclic graph. **edge** — a link. **stack** — last in first out.\n",
  "B/Alias.md": "# Alias\n\nTypes of line:\n- **ring queue** — a fixed one\n\nTypes of graph:\n- **dag**\n\nParts of graph:\n- **edge**\n",
  "B/Cycle.md": "# Cycle\n\nTypes of ring queue:\n- **queue**\n",
  "B/Plain.md": "# Plain\n\nJust prose about a queue and a deque here.\n",
  "B/BOOKSPACE_CONCEPTS.md": "- **buffer** — temporary storage\n",
  "C/C1.md": "# C1\n\n**graph** — nodes and edges.\n\nTypes of graph:\n- **tree** — no cycles\n\n**tree** — a graph without cycles.\n",
};

export function makeWorld(o: { fm?: string; files?: Record<string, string> } = {}): FakeApp {
  return new FakeApp(
    {
      "B/BOOKSPACE.md": man("Beta", o.fm ?? "bookspaceImports: [C]", ["Queue", "Terms", "Alias", "Cycle", "Plain"]),
      ...PAGES,
      "C/BOOKSPACE.md": man("Gamma", "", ["C1"]),
      "Loose.md": "# Loose\n\nTypes of queue:\n- **deque**\n",
      ...o.files,
    },
    "Test Vault",
  );
}

export const file = (app: FakeApp, p: string) => app.vault.getAbstractFileByPath(p) as TFile;

export interface Rig {
  app: FakeApp;
  model: RelationsModel;
  sch: ReturnType<typeof fakeScheduler>;
  reads: string[];
  /** Let the glossary scan (fake timers) and the reading (fake scheduler) both finish. */
  finish(): Promise<void>;
}

/** Wire the model to the vault events as `registerRelations` does. */
export async function rig(app: FakeApp = makeWorld()): Promise<Rig> {
  await loadBooks(app as never);
  const reads: string[] = [];
  const inner = app.vault.cachedRead.bind(app.vault);
  app.vault.cachedRead = (f: TFile) => (reads.push(f.path), inner(f));
  const sch = fakeScheduler();
  const model = new RelationsModel(app as never, sch.schedule);
  const v = app.vault as unknown as { on(n: string, cb: (...a: never[]) => void): unknown };
  for (const k of ["create", "modify", "delete"] as const) v.on(k, ((f: never) => model.fileEvent(k, f)) as never);
  v.on("rename", ((f: never, old: string) => model.fileEvent("rename", f, old)) as never);
  model.subscribe(() => model.status("B")); // what an open view does: look again whenever the model says something changed
  const finish = async () => {
    for (let i = 0; i < 6; i++) {
      await settle(50);
      await sch.drain();
    }
  };
  return { app, model, sch, reads, finish };
}
