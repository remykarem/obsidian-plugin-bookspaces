// Frontmatter detection and a tiny YAML-subset reader. No Obsidian imports.

function stripQuotes(v: string): string {
  const m = v.match(/^(["'])(.*)\1$/);
  if (!m) return v;
  // YAML escapes: '' inside single quotes; \" and \\ inside double quotes.
  return m[1] === "'" ? m[2].replace(/''/g, "'") : m[2].replace(/\\(["\\])/g, "$1");
}

export function parseScalar(v: string): string | number | boolean {
  let t = v.trim();
  // A trailing " # comment" on an unquoted value is not part of the value.
  if (!/^["']/.test(t)) t = t.replace(/\s+#.*$/, "");
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  return stripQuotes(t);
}

function parseValue(value: string): { value: unknown; isBlockList: boolean } {
  if (value === "") return { value: [], isBlockList: true };
  if (value.startsWith("[") && value.endsWith("]")) {
    const inner = value.slice(1, -1).trim();
    return { value: inner ? inner.split(",").map((s) => parseScalar(s)) : [], isBlockList: false };
  }
  return { value: parseScalar(value), isBlockList: false };
}

/** A tiny YAML subset: `key: value`, `key: [a, b]`, and block lists (`- a`). */
export function parseSimpleYaml(lines: string[]): Record<string, unknown> {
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
    const parsed = parseValue(kv[2]);
    out[kv[1]] = parsed.value;
    listKey = parsed.isBlockList ? kv[1] : null;
  }
  return out;
}

export interface Frontmatter {
  raw: Record<string, unknown>;
  /** Index of the first body line. */
  start: number;
}

/** Frontmatter only counts at the very start of the file (BOM tolerated). */
export function readFrontmatter(text: string): { lines: string[]; fm: Frontmatter } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return { lines, fm: { raw: {}, start: 0 } };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end <= 0) return { lines, fm: { raw: {}, start: 0 } };
  return { lines, fm: { raw: parseSimpleYaml(lines.slice(1, end)), start: end + 1 } };
}
