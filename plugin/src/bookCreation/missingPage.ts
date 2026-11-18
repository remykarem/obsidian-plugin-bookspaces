// Obsidian glue: create the file a missing link points at. The link in BOOKSPACE.md is not touched.

import { Notice, TFile, type App } from "obsidian";
import { describeAt } from "../edits/guardedWrite";
import { findConflict, planMissingTarget } from "./missingTarget";
import { ensureFolder, join, planPath, rollbackPage, type StubEntry } from "./pageCreation";
import { parseBookspace, walkEntries, type Entry } from "../core/parser";

export type MissingEntry = StubEntry & { raw: string };

/** The entry at `line` as the file reads now, provided that line is still exactly what the panel drew. */
async function currentEntry(app: App, manifest: TFile, e: MissingEntry): Promise<Entry | null> {
  const text = await app.vault.read(manifest);
  const now = describeAt(text, e.line);
  if (!now || now.type !== "entry" || now.title !== e.title || now.raw !== e.raw) return null;
  let found: Entry | null = null;
  walkEntries(parseBookspace(text).nodes, (x) => x.line === e.line && (found = x));
  return found;
}

const stale = (manifest: TFile) =>
  new Notice(`${manifest.name} changed since the panel was drawn. No page was created; please try again.`);

/** Where the file goes, or a notice explaining why not. */
function planFile(app: App, manifest: TFile, root: string, book: ReturnType<typeof parseBookspace>, e: MissingEntry, t: Entry): string | null {
  const plan = planMissingTarget(t.target!, root);
  if (!plan.ok) return fail(`Can't create this page: ${plan.reason}.`);
  let path: string;
  if (plan.kind === "path") path = plan.path;
  else {
    const p = planPath(app, manifest, book, root, e.line, undefined, plan.name);
    if (!p) return fail("This entry has no page to create.");
    path = p.path;
  }
  const files = app.vault.getFiles().map((f) => f.path);
  const conflict = findConflict(files, path, plan.kind === "name");
  return conflict ? fail(conflict) : path;
}

function fail(msg: string): null {
  new Notice(msg);
  return null;
}

/**
 * Create the page a missing link points at, so the link resolves as written. Returns the new file,
 * or null if refused or failed. Nothing is created unless the entry's line is unchanged, and the
 * page is removed again if the line changes while it is being created.
 */
export async function createPageForMissing(app: App, manifest: TFile, root: string, e: MissingEntry): Promise<TFile | null> {
  const entry = await currentEntry(app, manifest, e);
  if (!entry?.target) {
    stale(manifest);
    return null;
  }
  const text = await app.vault.read(manifest);
  const path = planFile(app, manifest, root, parseBookspace(text), e, entry);
  if (!path) return null;
  let file: TFile;
  try {
    const slash = path.lastIndexOf("/");
    const folder = await ensureFolder(app, slash < 0 ? "" : path.slice(0, slash));
    file = await app.vault.create(join(folder, path.slice(slash + 1)), "");
  } catch (err) {
    return fail(`Couldn't create the page: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!(await currentEntry(app, manifest, e))) {
    await rollbackPage(app, file);
    stale(manifest);
    return null;
  }
  return file;
}
