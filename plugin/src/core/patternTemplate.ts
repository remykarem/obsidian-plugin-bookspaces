// A simple template for a line pattern: literal text plus placeholders such as `{term}`, compiled to a regular expression. Pure,
// generic (nothing here knows about relations): the Relations settings use it now and the Glossary's patterns may later.
//
// Syntax. Everything is literal except the placeholders. The caller names the allowed ones (default: just `term`); the FIRST is
// required (the subject) and the others are optional (the Relations settings add `facet`); each may appear at most once. A run
// of spaces matches any run of whitespace. Case does not matter. The template matches the WHOLE line. With `article` on (the
// default), an optional "a", "an" or "the" may come before the first placeholder (the subject). A placeholder matches at least
// one character: lazily, except one that is the last thing in the template, which takes the rest of the line.
//
// Why it is safe. The generated regex is `^` + literals + `\s+` for each whitespace run + one named group per placeholder
// (`(?<name>.+?)`, or `(?<name>.+)` for a last one) + `$`. The only quantifiers are `\s+` (never two in a row: a whitespace run is
// one `\s+`, and the literals around it are not whitespace), the group's `.+?` / `.+` (at most two placeholders, each once), and
// the optional article group (no repeat inside). There is no group that is repeated, so no nested quantifier, and no alternation
// inside a repeat: matching a line of n characters takes at most a low-degree polynomial of n (each `\s+` is pinned between
// non-space literals), never exponential time. The template is also limited to 200 characters.

export const TEMPLATE_MAX = 200;

export interface TemplateOptions {
  /** The one placeholder's name; default "term". Shorthand for `placeholders: [name]`. */
  placeholder?: string;
  /** The allowed placeholders: the first is required (the subject), the others are optional. Default ["term"]. */
  placeholders?: readonly string[];
  /** Tolerate "a", "an" or "the" before the subject (the first placeholder); default true. */
  article?: boolean;
}

export interface CompiledTemplate {
  source: string;
  re: RegExp;
  /** The names of the placeholders the template has, in the order they appear. */
  placeholders: string[];
}

export type TemplateResult = CompiledTemplate | { error: string };

const SYNTAX = /[\\^$.*+?()[\]{}|]/g;
const ARTICLE = "(?:(?:an?|the)\\s+)?";

/** Literal text as a regex: syntax characters escaped, each run of whitespace matching any run of whitespace. */
function literal(text: string): string {
  return text
    .split(/\s+/u)
    .map((w) => w.replace(SYNTAX, "\\$&"))
    .join("\\s+");
}

const tagOf = (n: string): string => `{${n}}`;

/** "{a}", "{a} and {b}", "{a}, {b} and {c}". */
function listOf(names: readonly string[]): string {
  const tags = names.map(tagOf);
  return tags.length < 2 ? tags.join("") : `${tags.slice(0, -1).join(", ")} and ${tags[tags.length - 1]}`;
}

/** Compile `template`; `error` is a message for the person who typed it. Never throws. */
export function compileTemplate(template: string, opts: TemplateOptions = {}): TemplateResult {
  const allowed = opts.placeholders?.length ? [...opts.placeholders] : [opts.placeholder ?? "term"];
  const name = allowed[0];
  const tag = tagOf(name);
  const article = opts.article ?? true;
  if (typeof template !== "string" || !template.trim()) return { error: "Empty template." };
  if (template.length > TEMPLATE_MAX) return { error: `Too long: ${template.length} characters (the limit is ${TEMPLATE_MAX}).` };
  const t = template.trim();

  const parts: { text: string; slot: string | null }[] = [];
  const seen: string[] = [];
  let last = 0;
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    if (c === "}") return { error: `Stray "}" at position ${i + 1}: write a placeholder as ${tag}.` };
    if (c !== "{") {
      i++;
      continue;
    }
    const close = t.indexOf("}", i + 1);
    const nextOpen = t.indexOf("{", i + 1);
    if (close < 0 || (nextOpen >= 0 && nextOpen < close)) return { error: `Unbalanced "{" at position ${i + 1}: write a placeholder as ${tag}.` };
    const found = t.slice(i + 1, close).trim();
    if (!allowed.includes(found)) {
      const only = allowed.length === 1 ? `the only one is ${tag}` : `the allowed ones are ${listOf(allowed)}`;
      return { error: found ? `Unknown placeholder {${found}}: ${only}.` : `Empty placeholder {}: write ${tag}.` };
    }
    if (seen.includes(found)) return { error: `${tagOf(found)} appears more than once: use it exactly once.` };
    seen.push(found);
    parts.push({ text: t.slice(last, i), slot: null }, { text: "", slot: found });
    last = close + 1;
    i = close + 1;
  }
  if (!seen.includes(name)) return { error: `Missing ${tag}: the template must say where the subject goes.` };
  parts.push({ text: t.slice(last), slot: null });

  const literals = parts.filter((p) => p.slot === null).map((p) => p.text).join("");
  const others = seen.length > 1 ? "the placeholders" : "the placeholder";
  if (!literals.trim()) return { error: `Only ${listOf(seen)}: it would match every line. Add some words around ${seen.length > 1 ? "them" : "it"}.` };
  if (!/[\p{L}\p{N}]/u.test(literals)) return { error: `Add at least one word or number besides ${others}.` };

  const lastSlot = parts.length - 1; // the trailing literal is always the last part
  const body = parts
    .map((p, n) => {
      if (p.slot === null) return literal(p.text);
      const atEnd = !parts[lastSlot].text.trim() && n === lastSlot - 1;
      return `${article && p.slot === name ? ARTICLE : ""}(?<${p.slot}>${atEnd && p.slot !== name ? ".+" : ".+?"})`;
    })
    .join("");
  const source = `^${body}$`;
  try {
    return { source, re: new RegExp(source, "iu"), placeholders: seen };
  } catch (e) {
    return { error: `Cannot use this template: ${(e as Error).message}` };
  }
}

/** The template as people write it, for showing a pattern given as `<term>` text: `Types of <term>` becomes `Types of {term}` (`<facet>` likewise). */
export const templateFromName = (name: string, placeholders: readonly string[] = ["term", "facet"]): string =>
  placeholders.reduce((s, p) => s.split(`<${p}>`).join(`{${p}}`), name);
