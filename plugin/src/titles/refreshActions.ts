// Obsidian glue for "Refresh titles from pages" (SPEC.md section 4a). The planning is in titles/refreshTitles.ts.

import { Notice, TFile, type App, type EventRef } from "obsidian";
import { confirmRefresh } from "./refreshModal";
import { summarizeChanges } from "./refreshSummary";
import { planTitleRefresh, type TitleLookup } from "./refreshTitles";
import { makeResolver, pageTitle } from "../vault/vaultIndex";

/** Page title for a resolved Markdown page; null when unresolved or not indexed yet (never guess). */
function makeLookup(app: App, manifest: TFile): TitleLookup {
  const resolver = makeResolver(app, manifest);
  return (entry) => {
    if (!entry.target || entry.target.kind === "external") return null;
    const hit = resolver.resolve(entry.target);
    const file = hit && app.vault.getAbstractFileByPath(hit.path);
    if (!(file instanceof TFile) || file.extension !== "md") return null;
    return app.metadataCache.getFileCache(file) ? pageTitle(app, file) : null;
  };
}

/**
 * Rewrite the book's display titles to match its pages. `interactive` asks first when something
 * would change and reports with Notices; `silent` (after an import) applies and only returns the
 * count. Returns the number of lines changed, or null if cancelled or the file changed meanwhile.
 */
export async function refreshTitles(app: App, manifest: TFile, mode: "interactive" | "silent"): Promise<number | null> {
  const text = await app.vault.read(manifest);
  const plan = planTitleRefresh(text, makeLookup(app, manifest));
  const n = plan.changes.length;
  if (n === 0) {
    if (mode === "interactive") new Notice("Titles are already up to date.");
    return 0;
  }
  if (mode === "interactive" && !(await confirmRefresh(app, plan.changes))) return null;
  let stale = false;
  await app.vault.process(manifest, (now) => {
    stale = now !== text; // a concurrent edit: write nothing
    return stale ? now : plan.text;
  });
  if (stale) {
    new Notice(`${manifest.name} changed while refreshing. Nothing was changed; please try again.`);
    return null;
  }
  if (mode === "interactive") new Notice(summarizeChanges(plan.changes) + ".");
  return n;
}

/**
 * Resolves true once every file is in the metadata cache, false after `ms`. Never rejects and
 * settles once, so a late event after the timeout does nothing.
 */
export function whenIndexed(app: App, files: TFile[], ms = 5000): Promise<boolean> {
  const ready = () => files.every((f) => app.metadataCache.getFileCache(f) !== null);
  if (ready()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const refs: EventRef[] = [];
    let timer: ReturnType<typeof setTimeout>;
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      refs.forEach((r) => app.metadataCache.offref(r));
      resolve(ok);
    };
    const check = () => ready() && finish(true);
    refs.push(app.metadataCache.on("changed", check), app.metadataCache.on("resolved", check));
    timer = setTimeout(() => finish(ready()), ms);
  });
}
