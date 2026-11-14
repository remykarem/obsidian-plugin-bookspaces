// Pure planner for where a page created from a stub goes (SPEC.md section 5).
// No Obsidian imports, no Node APIs.
import type { Entry, Node } from "./parser";

/** File systems cap a name at 255 bytes (less on some phones), so slugs stop well short of that. */
const MAX_SLUG_BYTES = 100;

function truncateBytes(s: string, max: number): string {
  let bytes = 0;
  let out = "";
  for (const ch of s) {
    const n = ch.length === 1 && ch.charCodeAt(0) < 0x80 ? 1 : ch.codePointAt(0)! < 0x800 ? 2 : ch.codePointAt(0)! < 0x10000 ? 3 : 4;
    if (bytes + n > max) break;
    bytes += n;
    out += ch;
  }
  return out;
}

export function slugify(title: string): string {
  const s = truncateBytes(
    title
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^\p{L}\p{N}\p{M}-]/gu, "")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, ""),
    MAX_SLUG_BYTES,
  ).replace(/-+$/g, "");
  return s || "untitled";
}

export interface NewPageInput {
  nodes: Node[];
  line: number;
  bookRoot: string;
  mode: "parent" | "root";
  folderOverride?: string;
  resolvedPath(entry: Entry): string | null;
  exists(path: string): boolean;
  /** For a missing link: plan for an entry that has a target, and use this exact file name (no slug, no `-2`). */
  fixedFileName?: string;
}
export interface NewPagePlan {
  path: string;
  folder: string;
  fileName: string;
}

const trimSlashes = (p: string): string => p.replace(/^\/+|\/+$/g, "");
const join = (a: string, b: string): string => {
  const x = trimSlashes(a);
  const y = trimSlashes(b);
  return x && y ? `${x}/${y}` : x || y;
};
const dirname = (p: string): string => {
  const i = p.lastIndexOf("/");
  return i < 0 ? "" : p.slice(0, i);
};

/** Ancestors (outermost first) of the entry at `line`, plus the entry and the part before it. */
function locate(
  nodes: Node[],
  line: number,
): { entry: Entry; ancestors: Entry[]; part: string | null } | null {
  let part: string | null = null;
  const find = (e: Entry, anc: Entry[]): { entry: Entry; ancestors: Entry[] } | null => {
    if (e.line === line) return { entry: e, ancestors: anc };
    for (const c of e.children) {
      const r = find(c, [...anc, e]);
      if (r) return r;
    }
    return null;
  };
  for (const n of nodes) {
    if (n.type === "part") part = n.title;
    else if (n.type === "entry") {
      const r = find(n, []);
      if (r) return { ...r, part };
    }
  }
  return null;
}

export function planNewPage(input: NewPageInput): NewPagePlan | null {
  const hit = locate(input.nodes, input.line);
  if (!hit || (hit.entry.target !== null && input.fixedFileName === undefined)) return null;
  const root = trimSlashes(input.bookRoot);

  let folder: string;
  if (input.folderOverride !== undefined) {
    folder = trimSlashes(input.folderOverride);
  } else if (input.mode === "root") {
    folder = root;
  } else {
    let found: string | null = null;
    for (let i = hit.ancestors.length - 1; i >= 0 && found === null; i--) {
      const p = input.resolvedPath(hit.ancestors[i]);
      if (p !== null) found = dirname(trimSlashes(p));
    }
    folder = found ?? (hit.part !== null ? join(root, slugify(hit.part)) : root);
  }

  if (input.fixedFileName !== undefined) {
    const fileName = input.fixedFileName;
    return { path: join(folder, fileName), folder, fileName };
  }
  const slug = slugify(hit.entry.title);
  let fileName = `${slug}.md`;
  for (let n = 2; input.exists(join(folder, fileName)); n++) fileName = `${slug}-${n}.md`;
  return { path: join(folder, fileName), folder, fileName };
}
