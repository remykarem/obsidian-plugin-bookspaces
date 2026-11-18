// Definition patterns for the Glossary: built-ins, compiling and validating user regexes, and
// normalising the saved settings. Pure (no obsidian). See SPEC section 6a.

export interface PatternEntry {
  source: string;
  enabled: boolean;
}
export interface GlossarySettings {
  useBuiltins: boolean;
  patterns: PatternEntry[];
}
export interface CompiledPattern {
  source: string;
  re: RegExp;
  builtin: boolean;
  /** Built-in colon patterns skip label-like terms (`**Note:**`); user patterns never do. */
  stoplist: boolean;
  name: string;
}

/** Longest pattern accepted; a longer one is invalid. */
export const PATTERN_MAX = 500;
/** Most user patterns kept when loading saved data. */
export const PATTERN_COUNT_MAX = 100;

const T = "(?<term>(?:(?!\\*\\*).)+)";
const D = "(?<def>.+)$";

/** Not anchored at the line start, so `A line **x** — y` also matches. */
export const BUILTINS: { name: string; source: string; stoplist: boolean }[] = [
  { name: "Em dash: **term** — def", source: `\\*\\*${T}\\*\\*\\s*—\\s*${D}`, stoplist: false },
  { name: "En dash: **term** – def", source: `\\*\\*${T}\\*\\*\\s*–\\s*${D}`, stoplist: false },
  { name: "Spaced hyphen: **term** - def", source: `\\*\\*${T}\\*\\*\\s+-\\s+${D}`, stoplist: false },
  { name: "Colon after bold: **term**: def", source: `\\*\\*${T}\\*\\*\\s*[:：]\\s*${D}`, stoplist: true },
  { name: "Colon inside bold: **term:** def", source: `\\*\\*(?<term>(?:(?!\\*\\*).)+?)\\s*[:：]\\*\\*\\s*${D}`, stoplist: true },
];

/** Labels that are not terms; excluded for the built-in colon patterns only. */
export const LABEL_STOPLIST = new Set([
  "note", "tip", "warning", "caution", "important", "example", "examples",
  "summary", "remark", "hint", "see also", "todo",
]);

export const defaultSettings = (): GlossarySettings => ({ useBuiltins: true, patterns: [] });

type Made = { re: RegExp } | { error: string };

function build(source: string): Made {
  let err: unknown;
  for (const flags of ["ud", "u"]) {
    try {
      return { re: new RegExp(source, flags) };
    } catch (e) {
      err ??= e;
    }
  }
  return { error: `Syntax error: ${String((err as Error).message).replace(/^Invalid regular expression: /, "")}` };
}

function groupNames(source: string): string[] {
  try {
    return Object.keys(new RegExp(`${source}|`, "u").exec("")?.groups ?? {});
  } catch {
    return [];
  }
}

/** Compile one regex source; `error` says what is wrong (empty, too long, syntax, missing groups). */
export function compileSource(source: string): Made {
  if (!source.trim()) return { error: "Empty pattern." };
  if (source.length > PATTERN_MAX) return { error: `Too long: ${source.length} characters (the limit is ${PATTERN_MAX}).` };
  const made = build(source);
  if ("error" in made) return made;
  const names = groupNames(source);
  const missing = ["term", "def"].filter((n) => !names.includes(n)).map((n) => `(?<${n}>…)`);
  return missing.length ? { error: `Missing named group${missing.length > 1 ? "s" : ""}: ${missing.join(" and ")}.` } : made;
}

function compileBuiltins(): CompiledPattern[] {
  return BUILTINS.map((b) => {
    const made = compileSource(b.source) as { re: RegExp };
    return { source: b.source, re: made.re, builtin: true, stoplist: b.stoplist, name: b.name };
  });
}

/** The built-in patterns, compiled once. The extractor's default. */
export const BUILTIN_COMPILED: CompiledPattern[] = compileBuiltins();

export interface Compiled {
  /** The effective set, in order: enabled valid user patterns, then built-ins when on. */
  compiled: CompiledPattern[];
  /** One entry per user pattern (valid or not, enabled or not): null when fine, else the message. */
  errors: (string | null)[];
  key: string;
}

/** Identifies the effective pattern set; a cache made with another key is stale. */
export function patternsKey(compiled: CompiledPattern[]): string {
  return compiled.map((p) => `${p.builtin ? "b" : "u"}:${p.source}`).join("\n");
}

export function compilePatterns(s: GlossarySettings): Compiled {
  const user: CompiledPattern[] = [];
  const errors = s.patterns.map((p, i) => {
    const made = compileSource(p.source);
    if ("error" in made) return made.error;
    if (p.enabled) user.push({ source: p.source, re: made.re, builtin: false, stoplist: false, name: `Pattern ${i + 1}` });
    return null;
  });
  const compiled = s.useBuiltins ? [...user, ...BUILTIN_COMPILED] : user;
  return { compiled, errors, key: patternsKey(compiled) };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

function entryOf(x: unknown): PatternEntry | null {
  if (typeof x === "string") return { source: x, enabled: true };
  if (!isObj(x) || typeof x.source !== "string") return null;
  return { source: x.source, enabled: typeof x.enabled === "boolean" ? x.enabled : true };
}

/** Settings from whatever data.json held (missing, old or corrupt): never throws, always usable. */
export function normalizeSettings(raw: unknown): GlossarySettings {
  const out = defaultSettings();
  if (!isObj(raw)) return out;
  if (typeof raw.useBuiltins === "boolean") out.useBuiltins = raw.useBuiltins;
  if (Array.isArray(raw.patterns)) {
    out.patterns = raw.patterns.map(entryOf).filter((e): e is PatternEntry => e !== null).slice(0, PATTERN_COUNT_MAX);
  }
  return out;
}

/** The `glossary` part of data.json; other keys are the caller's to keep. */
export function glossaryFromData(raw: unknown): GlossarySettings {
  return normalizeSettings(isObj(raw) ? raw.glossary : undefined);
}
