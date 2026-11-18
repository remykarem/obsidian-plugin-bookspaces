// Pure planner for "Refresh titles from pages": rewrites the display text of link entries in
// BOOKSPACE.md to the linked page's current title, and drops the alias from wikilinks that resolve to a page
// (`[[Note|Alias]]` -> `[[Note]]`; the nav shows the live title). No Obsidian imports. See SPEC.md section 4a.

import { parseBookspace, walkEntries, type Entry } from "../core/parser";

export interface TitleChange {
  /** 0-based line of the entry. */
  line: number;
  /** For "retitle" the old and new title; for "dropAlias" the old and new link. */
  from: string;
  to: string;
  kind: ChangeKind;
}
export type ChangeKind = "retitle" | "dropAlias";
export interface TitlePlan {
  text: string;
  changes: TitleChange[];
}
/** The page title for a resolved Markdown page, or null (stub, missing, external, not indexed). */
export type TitleLookup = (entry: Entry) => string | null;

const ITEM_LINE = /^([ \t]*[-*+][ \t]+)(.*?)(\s*)$/;
const MD_LINK = /^\[(.*)\](\(((?:[^()]|\([^()]*\))*)\))$/;
const WIKI = /^(\[\[[^\]|]+)(?:\|([^\]]*))?\]\]$/;

/** One line of text, trimmed, with every run of whitespace (and newlines) a single space. */
const collapseSpaces = (s: string): string => s.replace(/\s+/g, " ").trim();

/** A title that is safe as a wikilink alias: no `[`, `]` or `|`, one line. */
export function aliasSafe(title: string): string {
  return collapseSpaces(title.replace(/[[\]|]/g, ""));
}

const escapeMd = (s: string): string => s.replace(/[\\[\]]/g, "\\$&");
const unescapeMd = (s: string): string => s.replace(/\\([\\[\]])/g, "$1");

interface Rewrite {
  content: string;
  from: string;
  to: string;
  kind: ChangeKind;
}

function rewriteMd(content: string, title: string): Rewrite | null {
  const m = MD_LINK.exec(content);
  if (!m) return null;
  const from = unescapeMd(m[1].trim());
  const to = collapseSpaces(title);
  if (!to || from === to) return null;
  return { content: `[${escapeMd(to)}]${m[2]}`, from, to, kind: "retitle" };
}

/** A resolved wikilink loses its alias (empty or not); the target text is kept exactly. */
function rewriteWiki(content: string): Rewrite | null {
  const m = WIKI.exec(content);
  if (!m || m[2] === undefined) return null; // already bare
  const to = `${m[1]}]]`;
  return { content: to, from: content, to, kind: "dropAlias" };
}

function rewrite(content: string, entry: Entry, title: string): Rewrite | null {
  if (entry.target?.kind === "md") return rewriteMd(content, title);
  if (entry.target?.kind === "wikilink") return rewriteWiki(content);
  return null;
}

/** Rewrite one entry line, keeping its indent, bullet and trailing whitespace. */
function rewriteLine(line: string, entry: Entry, title: string): { line: string; change: TitleChange } | null {
  const m = ITEM_LINE.exec(line);
  if (!m) return null;
  const r = rewrite(m[2], entry, title);
  if (!r) return null;
  return { line: m[1] + r.content + m[3], change: { line: entry.line, from: r.from, to: r.to, kind: r.kind } };
}

/**
 * Plan the rewrite. Only entry lines whose title or alias would change are touched; every other
 * byte (line endings included) is kept. Running the result through it again changes nothing.
 */
export function planTitleRefresh(text: string, lookup: TitleLookup): TitlePlan {
  const parts = text.split(/(\r?\n)/); // even indexes are lines, odd are their line endings
  const changes: TitleChange[] = [];
  walkEntries(parseBookspace(text).nodes, (entry) => {
    if (!entry.target || entry.target.kind === "external") return;
    const title = lookup(entry);
    const r = title === null ? null : rewriteLine(parts[entry.line * 2], entry, title);
    if (!r) return;
    parts[entry.line * 2] = r.line;
    changes.push(r.change);
  });
  return { text: parts.join(""), changes: changes.sort((a, b) => a.line - b.line) };
}
