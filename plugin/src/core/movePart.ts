// Moving a Part to another Bookspace: the pure half (SPEC.md section 6o). Which of the Part's page
// files move, which stay, where the moved ones land, what would collide, how the list is rewritten
// for the target manifest, and what the dialogs say. No Obsidian imports.

import { owningRoot } from "./bookRoots";
import { isBookFile } from "./manifestName";
import { parseBookspace, walkEntries, type Entry, type Target } from "./parser";
import { partScopeEnd } from "./partScope";

// ------------------------------------------------------------------ the Part's block

/** A Part's heading line through the end of its scope (up to the first `---` or the next Part), trailing blank lines left out. */
export interface PartBlock {
  title: string;
  /** Line of the heading. */
  start: number;
  /** Line after the last line of the block. */
  end: number;
  lines: string[];
}

const isBlank = (s: string): boolean => s.trim() === "";

/** The block of the Part whose heading is at `line`, or null when there is no Part heading there. */
export function partBlock(text: string, line: number): PartBlock | null {
  const nodes = parseBookspace(text).nodes;
  const i = nodes.findIndex((n) => n.type === "part" && n.line === line);
  const part = nodes[i];
  if (!part || part.type !== "part") return null;
  const lines = text.split(/\r?\n/);
  const next = nodes[partScopeEnd(nodes, i)];
  let end = next ? next.line : lines.length;
  while (end > line + 1 && isBlank(lines[end - 1])) end--;
  return { title: part.title, start: line, end, lines: lines.slice(line, end) };
}

/** The entries the Part owns (children included), in the order they are written. */
export function blockEntries(text: string, block: PartBlock): Entry[] {
  const nodes = parseBookspace(text).nodes.filter((n) => n.line >= block.start && n.line < block.end);
  const out: Entry[] = [];
  walkEntries(nodes, (e) => out.push(e));
  return out;
}

// ------------------------------------------------------------------ the plan

/** What happens to one entry of the Part. */
export type EntryOutcome =
  | { kind: "move"; from: string; to: string }
  | { kind: "stay"; reason: "outside" | "also-listed"; path: string }
  | { kind: "text" };

export interface PlannedEntry {
  line: number;
  title: string;
  titled: boolean;
  target: Target | null;
  outcome: EntryOutcome;
}

export interface FileMove {
  from: string;
  to: string;
}

/** Why the move cannot start: nothing is touched. */
export type Collision =
  | { kind: "exists"; to: string }
  | { kind: "duplicate"; to: string; from: string }
  | { kind: "inside-itself"; from: string; to: string }
  | { kind: "folder-is-file"; to: string; file: string };

export type MovePlan =
  | { kind: "no-part" }
  | { kind: "blocked"; collisions: Collision[] }
  | {
      kind: "ready";
      title: string;
      block: PartBlock;
      entries: PlannedEntry[];
      /** Each file once, in the order the Part lists them. */
      moves: FileMove[];
      /** Distinct paths of the files that stay where they are (their links move). */
      stays: string[];
    };

export interface PlanInput {
  /** The source BOOKSPACE.md text. */
  text: string;
  partLine: number;
  sourceRoot: string;
  targetRoot: string;
  /** Root folders of every Bookspace in the vault. */
  allRoots: string[];
  /** The path of the file an entry resolves to from the source manifest, or null (missing, external). */
  resolve: (t: Target) => string | null;
  /** Paths of every file and every folder in the vault. */
  files: string[];
  folders: string[];
  /** A folder name made from a title (the plugin's file-name sanitiser). */
  folderName: (title: string) => string;
}

const join = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);
const low = (s: string): string => s.toLowerCase();
const nameOf = (p: string): string => p.slice(p.lastIndexOf("/") + 1);

/**
 * Where a moved file lands: `<target root>/<Part>/<path inside the Part folder>`. The Part folder is
 * `<source root>/<Part>/`; a file outside it keeps its path relative to the source root, so nothing is flattened.
 */
export function destinationOf(from: string, i: Pick<PlanInput, "sourceRoot" | "targetRoot" | "folderName">, title: string): string {
  const partName = i.folderName(title);
  const partFolder = join(i.sourceRoot, partName);
  const inPart = low(from).startsWith(low(partFolder) + "/");
  const rel = inPart ? from.slice(partFolder.length + 1) : i.sourceRoot ? from.slice(i.sourceRoot.length + 1) : from;
  const segs = rel.split("/");
  const dirs = segs.slice(0, -1).map(i.folderName);
  return join(join(i.targetRoot, partName), [...dirs, segs[segs.length - 1]].join("/"));
}

/** Every reason the moves cannot be made safely, checked case-insensitively (macOS and iOS volumes). */
export function findCollisions(moves: FileMove[], files: string[], folders: string[]): Collision[] {
  const fileSet = new Set(files.map(low));
  const taken = new Set([...fileSet, ...folders.map(low)]);
  const seen = new Map<string, string>();
  const out: Collision[] = [];
  for (const m of moves) {
    const to = low(m.to);
    const from = low(m.from);
    if (to === from || to.startsWith(from + "/") || from.startsWith(to + "/")) {
      out.push({ kind: "inside-itself", from: m.from, to: m.to });
      continue;
    }
    const earlier = seen.get(to);
    if (earlier !== undefined) out.push({ kind: "duplicate", to: m.to, from: earlier });
    else if (taken.has(to)) out.push({ kind: "exists", to: m.to });
    seen.set(to, m.from);
    const segs = m.to.split("/");
    for (let n = 1; n < segs.length; n++) {
      const ancestor = segs.slice(0, n).join("/");
      if (fileSet.has(low(ancestor))) {
        out.push({ kind: "folder-is-file", to: m.to, file: ancestor });
        break;
      }
    }
  }
  return out;
}

function outcomeFor(path: string | null, i: PlanInput, title: string, elsewhere: Set<string>): EntryOutcome {
  if (path === null) return { kind: "text" };
  if (isBookFile(nameOf(path)) || owningRoot(i.allRoots, path) !== i.sourceRoot) return { kind: "stay", reason: "outside", path };
  if (elsewhere.has(path)) return { kind: "stay", reason: "also-listed", path };
  return { kind: "move", from: path, to: destinationOf(path, i, title) };
}

/** Plan the move of the Part at `partLine`: an outcome per entry, the de-duplicated file moves, and any collision. */
export function planMovePart(i: PlanInput): MovePlan {
  const block = partBlock(i.text, i.partLine);
  if (!block) return { kind: "no-part" };
  const inBlock = (e: Entry) => e.line >= block.start && e.line < block.end;
  const elsewhere = new Set<string>();
  walkEntries(parseBookspace(i.text).nodes, (e) => {
    const p = !inBlock(e) && e.target ? i.resolve(e.target) : null;
    if (p !== null) elsewhere.add(p);
  });
  const entries: PlannedEntry[] = blockEntries(i.text, block).map((e) => {
    const path = e.target ? i.resolve(e.target) : null;
    return { line: e.line, title: e.title, titled: e.titled, target: e.target, outcome: outcomeFor(path, i, block.title, elsewhere) };
  });
  const moves: FileMove[] = [];
  const stays = new Set<string>();
  for (const p of entries) {
    const o = p.outcome;
    if (o.kind === "move" && !moves.some((m) => m.from === o.from)) moves.push({ from: o.from, to: o.to });
    if (o.kind === "stay") stays.add(o.path);
  }
  const collisions = findCollisions(moves, i.files, i.folders);
  if (collisions.length) return { kind: "blocked", collisions };
  return { kind: "ready", title: block.title, block, entries, moves, stays: [...stays] };
}

// ------------------------------------------------------------------ the list for the target manifest

/** An entry of the block with the file it points at once the moves are done (null for text). */
export interface BlockItem {
  line: number;
  title: string;
  titled: boolean;
  target: Target | null;
  path: string | null;
}

/** The file each planned entry points at after the moves. */
export function itemsAfter(entries: PlannedEntry[]): BlockItem[] {
  return entries.map((e) => ({
    line: e.line,
    title: e.title,
    titled: e.titled,
    target: e.target,
    path: e.outcome.kind === "move" ? e.outcome.to : e.outcome.kind === "stay" ? e.outcome.path : null,
  }));
}

/** `path` as a link path from a manifest in `root`: `./a/b.md`, or `../x/b.md` outside the root. */
export function relativeLinkPath(root: string, path: string): string {
  const a = root ? root.split("/") : [];
  const b = path.split("/");
  let n = 0;
  while (n < a.length && n < b.length - 1 && low(a[n]) === low(b[n])) n++;
  const ups = a.length - n;
  return (ups ? "../".repeat(ups) : "./") + b.slice(n).join("/");
}

/** The path as it is written inside `( )` of a Markdown link: spaces and brackets encoded, as Obsidian writes it. */
export const encodeLinkPath = (p: string): string => encodeURI(p).replace(/\(/g, "%28").replace(/\)/g, "%29");

/**
 * The new text of one entry's link for the target manifest, or null to leave the line as it is. A Markdown
 * link gets a path relative to the target manifest; a wikilink stays while it still finds the file
 * (`wikiFinds`), else `makeLink` writes one that does.
 */
export function relinkContent(item: BlockItem, targetRoot: string, wikiFinds: boolean, makeLink: () => string): string | null {
  if (!item.target || item.path === null) return null;
  if (item.target.kind === "md") return `[${item.title}](${encodeLinkPath(relativeLinkPath(targetRoot, item.path))})`;
  return item.target.kind === "wikilink" && !wikiFinds ? makeLink() : null;
}

const ITEM = /^([ \t]*[-*+][ \t]+)(.*?)(\s*)$/;

/**
 * The block's lines with each item's link replaced by `contentFor(item)` (null keeps the line). Structure,
 * indentation, bullets and blank lines are kept. `lines` start at `startLine` of the source manifest.
 */
export function relinkBlock(lines: string[], startLine: number, items: BlockItem[], contentFor: (item: BlockItem) => string | null): string[] {
  const out = lines.slice();
  for (const item of items) {
    const content = contentFor(item);
    const m = content === null ? null : ITEM.exec(out[item.line - startLine] ?? "");
    if (m) out[item.line - startLine] = m[1] + content + m[3];
  }
  return out;
}

/** Is the block as the plan saw it? Same heading, and the same entries on the same lines. */
export function blockMatchesPlan(text: string, plan: Extract<MovePlan, { kind: "ready" }>): boolean {
  const block = partBlock(text, plan.block.start);
  if (!block || block.title !== plan.title) return false;
  const now = blockEntries(text, block);
  return now.length === plan.entries.length && now.every((e, n) => e.line === plan.entries[n].line && e.title === plan.entries[n].title);
}

// ------------------------------------------------------------------ what the dialogs say

const pages = (n: number): string => `${n} ${n === 1 ? "page" : "pages"}`;

/** The confirmation text, plain about what moves and what stays. `moveLimit` moved paths are listed. */
export function confirmMessage(plan: Extract<MovePlan, { kind: "ready" }>, targetTitle: string, partFolder: string, moveLimit = 8): string {
  const where = `${partFolder}/`;
  const parts = [`Move "${plan.title}" to ${targetTitle}?`];
  if (plan.moves.length) {
    parts.push(`${pages(plan.moves.length)} will be moved to ${where}.`);
  } else {
    parts.push("No page files will be moved; only the part's list moves.");
  }
  const one = plan.stays.length === 1;
  if (plan.stays.length) parts.push(`${pages(plan.stays.length)} ${one ? "stays where it is and keeps its" : "stay where they are and keep their"} links.`);
  if (plan.moves.length) parts.push("Links to the moved pages are updated.");
  const listed = plan.moves.slice(0, moveLimit).map((m) => `${m.from} → ${m.to}`);
  if (plan.moves.length > moveLimit) listed.push(`and ${plan.moves.length - moveLimit} more`);
  return [parts.join(" "), ...listed].join("\n");
}

/** One line for a Notice naming the first few reasons nothing was moved. */
export function collisionMessage(collisions: Collision[], limit = 3): string {
  const say = (c: Collision): string => {
    switch (c.kind) {
      case "exists":
        return `"${c.to}" already exists`;
      case "duplicate":
        return `two pages would both go to "${c.to}"`;
      case "inside-itself":
        return `"${c.from}" cannot move to "${c.to}"`;
      case "folder-is-file":
        return `"${c.file}" is a file, so "${c.to}" cannot be made`;
    }
  };
  const shown = collisions.slice(0, limit).map(say).join("; ");
  const more = collisions.length > limit ? `; and ${collisions.length - limit} more` : "";
  return `Nothing was moved: ${shown}${more}.`;
}
