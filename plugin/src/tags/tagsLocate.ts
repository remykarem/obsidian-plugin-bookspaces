// Click on a page under a tag: open the page and select the tag's first occurrence in its text.

import type { App, TFile } from "obsidian";
import { openAtTarget, type Locate, type Target } from "../glossary";

type OpenFile = (file: TFile, eState?: Record<string, unknown>) => Promise<void>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The first inline occurrence of `tag` in the metadata cache (so code blocks are skipped); null for a frontmatter-only tag. */
function firstInline(app: App, file: TFile, tag: string): Target | null {
  const hit = app.metadataCache.getFileCache(file)?.tags?.find((t) => t.tag.toLowerCase() === tag.toLowerCase());
  if (!hit) return null;
  const from = hit.position.start.offset;
  return { from, to: from + hit.tag.length, line: hit.position.start.line };
}

/** The tag in `text` again (the editor buffer can be newer than the cache): at its old place, else the first match. */
function refind(text: string, tag: string, hint: Target): Target | null {
  if (text.slice(hint.from, hint.to).toLowerCase() === tag.toLowerCase()) return hint;
  const re = new RegExp(`(?<![\\p{L}\\p{N}_/&#-])${escape(tag)}(?![\\p{L}\\p{N}_/-])`, "iu");
  const m = re.exec(text);
  if (!m) return null;
  return { from: m.index, to: m.index + tag.length, line: text.slice(0, m.index).split("\n").length - 1 };
}

type At = { offset: number; line: number } | null;

/**
 * Where `tag` is in the page, as a `Locate`: the given occurrence (`at`; null means a frontmatter-only
 * tag), or by default the first inline one. Always null for a tag that is only in the frontmatter.
 */
export function locateTag(app: App, file: TFile, tag: string, at?: At): Locate {
  const hint = at === undefined ? firstInline(app, file, tag) : at && { from: at.offset, to: at.offset + tag.length, line: at.line };
  return (text) => (hint ? refind(text, tag, hint) : null);
}

/** Open the page and select the `#tag` (the given occurrence, else the first); a frontmatter-only tag just opens the page. */
export function openTagPage(app: App, path: string, tag: string, openFile: OpenFile, at?: At): Promise<void> {
  const file = app.vault.getAbstractFileByPath(path) as TFile | null;
  if (!file) return Promise.resolve();
  return openAtTarget(app, path, locateTag(app, file, tag, at), undefined, openFile);
}
