// Pure parser for SYLLABUS.md (see SPEC.md section 3). No Obsidian imports.

export type StubKind = "draft" | "missing" | "empty";

export interface Options {
  version: number;
  title?: string;
  numbered: boolean;
  /** false (default): a static list. No chevrons, everything always expanded. */
  collapsible: boolean;
  expand: "all" | number;
  stubs: StubKind[];
  unsorted: "show" | "hide";
  exclude: string[];
  newPages: "parent" | "root" | "ask";
}

export const DEFAULT_OPTIONS: Options = {
  version: 1,
  numbered: false,
  collapsible: false,
  expand: "all",
  stubs: ["draft", "missing"],
  unsorted: "show",
  exclude: [],
  newPages: "parent",
};

/** What an entry points at. `null` target on an Entry means a plain-text stub. */
export type Target =
  | { kind: "wikilink"; link: string }
  | { kind: "md"; path: string }
  | { kind: "external"; url: string };

export interface Entry {
  type: "entry";
  title: string;
  target: Target | null;
  children: Entry[];
  line: number; // 0-based line in the source
}
export interface Part {
  type: "part";
  title: string;
  line: number;
}
export interface Separator {
  type: "separator";
  line: number;
}
export type Node = Part | Separator | Entry;

export interface Book {
  options: Options;
  nodes: Node[];
  warnings: string[];
}

// ---------------------------------------------------------------- frontmatter

function stripQuotes(v: string): string {
  const m = v.match(/^(["'])(.*)\1$/);
  if (!m) return v;
  // YAML escapes: '' inside single quotes; \" and \\ inside double quotes.
  return m[1] === "'" ? m[2].replace(/''/g, "'") : m[2].replace(/\\(["\\])/g, "$1");
}

function parseScalar(v: string): string | number | boolean {
  let t = v.trim();
  // A trailing " # comment" on an unquoted value is not part of the value.
  if (!/^["']/.test(t)) t = t.replace(/\s+#.*$/, "");
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  return stripQuotes(t);
}

/** A tiny YAML subset: `key: value`, `key: [a, b]`, and block lists (`- a`). */
function parseSimpleYaml(lines: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let listKey: string | null = null;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = line.match(/^\s+-\s+(.*)$/) || line.match(/^-\s+(.*)$/);
    if (item && listKey) {
      (out[listKey] as unknown[]).push(parseScalar(item[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) {
      listKey = null;
      continue;
    }
    const [, key, value] = kv;
    if (value === "") {
      out[key] = [];
      listKey = key;
    } else if (value.startsWith("[") && value.endsWith("]")) {
      const inner = value.slice(1, -1).trim();
      out[key] = inner ? inner.split(",").map((s) => parseScalar(s)) : [];
      listKey = null;
    } else {
      out[key] = parseScalar(value);
      listKey = null;
    }
  }
  return out;
}

function toOptions(raw: Record<string, unknown>, warnings: string[]): Options {
  const o: Options = { ...DEFAULT_OPTIONS, stubs: [...DEFAULT_OPTIONS.stubs], exclude: [] };
  const bad = (key: string, why: string) =>
    warnings.push(`${key}: ${why}; using the default`);

  if ("syllabusVersion" in raw) {
    const v = raw.syllabusVersion;
    if (typeof v === "number" && v >= 1) o.version = v;
    else bad("syllabusVersion", "expected a positive integer");
  }
  if ("syllabusTitle" in raw) {
    const t = raw.syllabusTitle;
    if ((typeof t === "string" || typeof t === "number" || typeof t === "boolean") && String(t)) {
      o.title = String(t);
    } else bad("syllabusTitle", "expected text");
  }
  if ("syllabusNumbered" in raw) {
    if (typeof raw.syllabusNumbered === "boolean") o.numbered = raw.syllabusNumbered;
    else bad("syllabusNumbered", "expected true or false");
  }
  if ("syllabusCollapsible" in raw) {
    if (typeof raw.syllabusCollapsible === "boolean") o.collapsible = raw.syllabusCollapsible;
    else bad("syllabusCollapsible", "expected true or false");
  }
  if ("syllabusExpand" in raw) {
    const v = raw.syllabusExpand;
    if (v === "all") o.expand = "all";
    else if (typeof v === "number" && v >= 1) o.expand = v;
    else bad("syllabusExpand", "expected 'all' or a number of levels");
  }
  if ("syllabusStubs" in raw) {
    const v = raw.syllabusStubs;
    const ok = ["draft", "missing", "empty"];
    if (Array.isArray(v) && v.every((x) => typeof x === "string" && ok.includes(x))) {
      o.stubs = v as StubKind[];
    } else bad("syllabusStubs", "expected a list of draft, missing, empty");
  }
  if ("syllabusUnsorted" in raw) {
    const v = raw.syllabusUnsorted;
    if (v === "show" || v === "hide") o.unsorted = v;
    else bad("syllabusUnsorted", "expected show or hide");
  }
  if ("syllabusExclude" in raw) {
    const v = raw.syllabusExclude;
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) o.exclude = v as string[];
    else bad("syllabusExclude", "expected a list of folder names");
  }
  if ("syllabusNewPages" in raw) {
    const v = raw.syllabusNewPages;
    if (v === "parent" || v === "root" || v === "ask") o.newPages = v;
    else bad("syllabusNewPages", "expected parent, root or ask");
  }
  return o;
}

// ----------------------------------------------------------------- body rules

const SEPARATOR = /^-{3,}\s*$/;
const PART = /^#[ \t]+(.+?)\s*$/;
const ITEM = /^([ \t]*)[-*+][ \t]+(.*?)\s*$/;
const WIKILINK = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]$/;
// Path may contain one level of balanced parentheses, e.g. ./a_(b).md
const MDLINK = /^\[(.*)\]\(((?:[^()]|\([^()]*\))*)\)$/;
const FENCE = /^\s*(```|~~~)/;

function indentWidth(ws: string): number {
  let w = 0;
  for (const ch of ws) w += ch === "\t" ? 4 : 1;
  return w;
}

function basename(link: string): string {
  const i = link.lastIndexOf("/");
  return (i >= 0 ? link.slice(i + 1) : link).trim();
}

/** Drops an optional link title: `a.md "Title"` becomes `a.md`. */
function stripLinkTitle(path: string): string {
  const m = path.match(/^(\S+)\s+(?:"[^"]*"|'[^']*')$/);
  return m ? m[1] : path;
}

function parseItemContent(content: string, line: number, warnings: string[]): Entry {
  const w = content.match(WIKILINK);
  if (w) {
    const link = w[1].trim();
    const display = w[2]?.trim();
    return {
      type: "entry",
      title: display || basename(link),
      target: { kind: "wikilink", link },
      children: [],
      line,
    };
  }
  const m = content.match(MDLINK);
  if (m) {
    let path = stripLinkTitle(m[2].trim());
    if (path.startsWith("<") && path.endsWith(">")) path = path.slice(1, -1);
    const title = m[1].trim();
    if (!path) return { type: "entry", title, target: null, children: [], line };
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) {
      return { type: "entry", title, target: { kind: "external", url: path }, children: [], line };
    }
    return { type: "entry", title, target: { kind: "md", path }, children: [], line };
  }
  // Plain text: a draft stub. A leading link with trailing text is almost certainly a mistake.
  if (/^\[\[|^\[[^\]]*\]\(/.test(content)) {
    warnings.push(
      `line ${line + 1}: link followed by other text is treated as a stub: ${content.slice(0, 60)}`,
    );
  }
  return { type: "entry", title: content, target: null, children: [], line };
}

export function parseSyllabus(text: string): Book {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const warnings: string[] = [];
  let start = 0;
  let rawOptions: Record<string, unknown> = {};

  // Frontmatter only counts at the very start of the file.
  if (lines[0]?.trim() === "---") {
    let end = -1;
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === "---") {
        end = i;
        break;
      }
    }
    if (end > 0) {
      rawOptions = parseSimpleYaml(lines.slice(1, end));
      start = end + 1;
    }
  }
  const options = toOptions(rawOptions, warnings);

  const nodes: Node[] = [];
  const stack: { indent: number; entry: Entry }[] = [];
  let inFence = false;
  let inComment = false;

  for (let i = start; i < lines.length; i++) {
    const line = lines[i];

    if (inComment) {
      if (line.includes("-->")) inComment = false;
      continue;
    }
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !line.trim()) continue;
    if (line.trim().startsWith("<!--")) {
      if (!line.includes("-->")) inComment = true;
      continue;
    }

    if (SEPARATOR.test(line)) {
      nodes.push({ type: "separator", line: i });
      stack.length = 0;
      continue;
    }
    const part = line.match(PART);
    if (part) {
      nodes.push({ type: "part", title: part[1], line: i });
      stack.length = 0;
      continue;
    }
    const item = line.match(ITEM);
    if (item) {
      const indent = indentWidth(item[1]);
      const entry = parseItemContent(item[2], i, warnings);
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      if (stack.length) stack[stack.length - 1].entry.children.push(entry);
      else nodes.push(entry);
      stack.push({ indent, entry });
      continue;
    }
    warnings.push(`line ${i + 1}: not understood, ignored: ${line.trim().slice(0, 60)}`);
  }
  return { options, nodes, warnings };
}

/** Walk every entry in the book, depth-first. */
export function walkEntries(
  nodes: Node[],
  fn: (entry: Entry, depth: number) => void,
): void {
  const visit = (e: Entry, depth: number) => {
    fn(e, depth);
    for (const c of e.children) visit(c, depth + 1);
  };
  for (const n of nodes) if (n.type === "entry") visit(n, 0);
}
