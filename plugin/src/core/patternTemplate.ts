// A simple template for a line pattern: literal text plus one `{term}` placeholder, compiled to a regular expression. Pure,
// generic (nothing here knows about relations): the Relations settings use it now and the Glossary's patterns may later.
//
// Syntax. Everything is literal except the placeholder `{term}` (its name is the caller's choice), which stands for the subject
// and must appear exactly once. A run of spaces matches any run of whitespace. Case does not matter. The template matches the
// WHOLE line. With `article` on (the default), an optional "a", "an" or "the" may come before the subject.
//
// Why it is safe. The generated regex is `^` + literals + `\s+` for each whitespace run + one `(?<term>.+?)` + `$`. The only
// quantifiers are `\s+` (never two in a row: a whitespace run is one `\s+`, and the literals around it are not whitespace),
// the single lazy `.+?`, and the optional article group (no repeat inside). There is no group that is repeated, so no nested
// quantifier, and no alternation inside a repeat: matching a line of n characters takes at most a low-degree polynomial of n
// (each `\s+` is pinned between non-space literals), never exponential time. The template is also limited to 200 characters.

export const TEMPLATE_MAX = 200;

export interface TemplateOptions {
  /** The placeholder's name; default "term". */
  placeholder?: string;
  /** Tolerate "a", "an" or "the" before the subject; default true. */
  article?: boolean;
}

export interface CompiledTemplate {
  source: string;
  re: RegExp;
  /** The names of the placeholders the template has (one). */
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

/** Compile `template`; `error` is a message for the person who typed it. Never throws. */
export function compileTemplate(template: string, opts: TemplateOptions = {}): TemplateResult {
  const name = opts.placeholder ?? "term";
  const article = opts.article ?? true;
  const tag = `{${name}}`;
  if (typeof template !== "string" || !template.trim()) return { error: "Empty template." };
  if (template.length > TEMPLATE_MAX) return { error: `Too long: ${template.length} characters (the limit is ${TEMPLATE_MAX}).` };
  const t = template.trim();

  const parts: { text: string; slot: boolean }[] = [];
  let seen = 0;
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
    if (found !== name) return { error: found ? `Unknown placeholder {${found}}: the only one is ${tag}.` : `Empty placeholder {}: write ${tag}.` };
    seen++;
    if (seen > 1) return { error: `${tag} appears more than once: use it exactly once.` };
    parts.push({ text: t.slice(last, i), slot: false }, { text: "", slot: true });
    last = close + 1;
    i = close + 1;
  }
  if (seen === 0) return { error: `Missing ${tag}: the template must say where the subject goes.` };
  parts.push({ text: t.slice(last), slot: false });

  const literals = parts.filter((p) => !p.slot).map((p) => p.text).join("");
  if (!literals.trim()) return { error: `Only ${tag}: it would match every line. Add some words around it.` };
  if (!/[\p{L}\p{N}]/u.test(literals)) return { error: "Add at least one word or number besides the placeholder." };

  const body = parts.map((p) => (p.slot ? `${article ? ARTICLE : ""}(?<${name}>.+?)` : literal(p.text))).join("");
  const source = `^${body}$`;
  try {
    return { source, re: new RegExp(source, "iu"), placeholders: [name] };
  } catch (e) {
    return { error: `Cannot use this template: ${(e as Error).message}` };
  }
}

/** The template as people write it, for showing a pattern given as `<term>` text: `Types of <term>` becomes `Types of {term}`. */
export const templateFromName = (name: string, placeholder = "term"): string => name.replace(new RegExp(`<${placeholder}>`, "g"), `{${placeholder}}`);
