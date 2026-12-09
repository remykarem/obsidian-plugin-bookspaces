// Best-effort mdBook SUMMARY.md to BOOKSPACE.md conversion. Pure: no Obsidian imports.
// Mirrors scripts/summary_to_bookspace.py (see SPEC.md section 7); differences are listed in TODO.md.

import { isSeedable, bookspaceHeader } from "./newBook";

export interface ConvertResult {
  text: string;
  warnings: string[];
  entries: number;
  stubs: number;
}

export interface ConvertInput {
  /** The SUMMARY.md text. */
  summary: string;
  /** Does a page exist? Receives a path relative to the SUMMARY.md folder, decoded, no `./` or `#anchor`. */
  exists: (relPath: string) => boolean;
  /** Optional: every Markdown file under the folder (relative paths), to report pages nothing links to. */
  pages?: string[];
}

const ITEM = /^([ \t]*)([-*+])([ \t]+)(.*)$/;
const LINK = /^\[(.*)\]\(((?:[^()]|\([^()]*\))*)\)\s*$/;
const FENCE = /^\s*(```|~~~)/;
const SEPARATOR = /^-{3,}\s*$/;
const PART = /^#[ \t]+(.+?)\s*$/;
const SUMMARY_TITLE = /^#[ \t]+summary\s*$/i;

interface State {
  out: string[];
  fence: boolean;
  comment: boolean;
  seen: boolean;
  entries: number;
  stubs: number;
  indents: Set<string>;
  links: { title: string; target: string; rel: string | null }[];
  dropped: boolean;
  stray: string[];
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Normalised page path a link target points at, or null for URLs and empty targets. */
function targetPath(target: string): string | null {
  let t = target.trim();
  const titled = t.match(/^(\S+)\s+(?:"[^"]*"|'[^']*')$/);
  if (titled) t = titled[1];
  if (t.startsWith("<") && t.endsWith(">")) t = t.slice(1, -1);
  t = decode(t.split("#")[0].split("?")[0]);
  if (!t || /^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return null;
  const out: string[] = [];
  for (const seg of t.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === ".." && out.length && out[out.length - 1] !== "..") out.pop();
    else out.push(seg);
  }
  return out.join("/");
}

/** Records a link (not a stub) for the problem report. */
function noteLink(st: State, title: string, target: string): void {
  st.links.push({ title, target, rel: targetPath(target) });
}

/** A stub's text must not read back as something else (empty, or an empty-looking bullet). */
function stubTitle(title: string): string {
  return title.trim() || "Untitled";
}

function handleItem(m: RegExpMatchArray, line: string, st: State): void {
  st.seen = true;
  st.entries++;
  if (m[1]) st.indents.add(m[1].replace(/\t/g, "TAB"));
  const lk = m[4].match(LINK);
  if (lk && !lk[2].trim()) {
    st.stubs++;
    st.out.push(`${m[1]}${m[2]}${m[3]}${stubTitle(lk[1])}`);
    return;
  }
  if (lk) noteLink(st, lk[1], lk[2]);
  st.out.push(line);
}

/** An mdBook prefix/suffix chapter: a link line outside any list. */
function handleBare(b: RegExpMatchArray, st: State): void {
  st.seen = true;
  st.entries++;
  if (!b[2].trim()) {
    st.stubs++;
    st.out.push(`- ${stubTitle(b[1])}`);
    return;
  }
  noteLink(st, b[1], b[2]);
  st.out.push(`- [${b[1]}](${b[2]})`);
}

/** Lines inside code fences and HTML comments are copied through untouched. */
function inVerbatim(line: string, st: State): boolean {
  if (st.comment) {
    if (line.includes("-->")) st.comment = false;
    st.out.push(line);
    return true;
  }
  if (FENCE.test(line)) st.fence = !st.fence;
  else if (!st.fence && line.trim().startsWith("<!--")) st.comment = !line.includes("-->");
  else if (!st.fence) return false;
  st.out.push(line);
  return true;
}

function handleLine(line: string, st: State): void {
  if (inVerbatim(line, st)) return;
  if (!st.seen && SUMMARY_TITLE.test(line)) {
    st.dropped = true;
    return;
  }
  if (SEPARATOR.test(line)) {
    st.seen = true;
    st.out.push(line);
    return;
  }
  const part = PART.exec(line);
  if (part) {
    st.seen = true;
    st.out.push(`## ${part[1]}`); // an mdBook `# Part` becomes an H2
    return;
  }
  const item = line.match(ITEM);
  if (item) return handleItem(item, line, st);
  const bare = line.trim().match(LINK);
  if (bare && line.startsWith("[")) return handleBare(bare, st);
  if (line.trim()) st.stray.push(line.trim());
  st.out.push(line);
}

function problems(st: State, input: ConvertInput): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const dups: string[] = [];
  const missing: string[] = [];
  for (const l of st.links) {
    const key = l.rel ?? l.target;
    if (seen.has(key)) dups.push(l.title);
    seen.add(key);
    if (l.rel !== null && !input.exists(l.rel)) missing.push(`${l.title} -> ${l.target}`);
  }
  if (dups.length) out.push(`${dups.length} duplicate pages kept: ${dups.slice(0, 5).join(", ")}${dups.length > 5 ? ", ..." : ""}`);
  if (missing.length) out.push(`${missing.length} links to missing files (shown as missing stubs): ${missing.slice(0, 5).join("; ")}${missing.length > 5 ? "; ..." : ""}`);
  const linked = new Set(st.links.map((l) => l.rel));
  const orphans = (input.pages ?? []).filter((p) => isSeedable(p) && !linked.has(p));
  if (orphans.length) out.push(`${orphans.length} pages nothing links to (they will show under Unsorted): ${orphans.slice(0, 5).join(", ")}${orphans.length > 5 ? ", ..." : ""}`);
  if (st.stray.length) out.push(`${st.stray.length} lines are not list items, parts or separators and will be ignored by the panel (kept in the file): ${st.stray.slice(0, 3).join(", ")}${st.stray.length > 3 ? ", ..." : ""}`);
  if (st.indents.size > 1) out.push("mixed indent widths in SUMMARY.md (nesting kept as written)");
  return out;
}

export function convertSummary(input: ConvertInput): ConvertResult {
  const st: State = { out: [], fence: false, comment: false, seen: false, entries: 0, stubs: 0, indents: new Set(), links: [], dropped: false, stray: [] };
  for (const raw of input.summary.replace(/^﻿/, "").split(/\r?\n/)) handleLine(raw, st);
  while (st.out.length && !st.out[0].trim()) st.out.shift();
  const body = st.out.join("\n").replace(/\n+$/, "");
  const text = bookspaceHeader() + (body ? body + "\n" : "");
  return { text, warnings: problems(st, input), entries: st.entries, stubs: st.stubs };
}
