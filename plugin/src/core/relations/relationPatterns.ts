// The lead-in lines that introduce a list of relations (SPEC 6n). A table per relation, like the glossary's definition
// patterns and `core/termHead`'s SHAPES: a new pattern is a new row, and a user's own patterns are appended to the table
// (`compileLeadIns`) and tried with `testLeadIn`. Pure.
//
// A pattern is a regex source tried on the normalised line (heading marker, emphasis, links, a trailing colon and an
// alias head removed), case-insensitively, anchored by the pattern itself, with a named group `term` for the subject.

import { compileTemplate } from "../patternTemplate";
import { parseHead, simpleBoldEnd } from "../termHead";
import { normKey } from "./relationResolve";
import { plainText, stripTrailingPunct } from "./relationText";
import { isRelationTag, RELATION_TAGS, type RelationTag } from "./relationTypes";

/** The placeholders a user's template may hold: the subject (required) and the facet (optional). */
export const TEMPLATE_PLACEHOLDERS: readonly string[] = ["term", "facet"];

export interface LeadInSpec {
  name: string;
  source: string;
}

const A = "(?:(?:an?|the)\\s+)?";
const T = "(?<term>.+?)";
/** `by` as a whole word, then the facet: the rest of the line. */
const BY = "\\s+by\\s+(?<facet>.+)";
const N = "(?:a few|a couple of|several|some|the following|the|\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";

/** The built-in lead-ins. A `Record` over the tags: a fourth relation does not compile until it has its row here. */
export const LEAD_INS: Record<RelationTag, LeadInSpec[]> = {
  taxonomy: [
    ...["Types", "Kinds"].map((w) => ({ name: `${w} of <term> by <facet>`, source: `^(?:(?:the )?(?:different|main|common|various) )?${w.toLowerCase()} of\\s+${A}${T}${BY}$` })),
    ...["types", "kinds"].map((w) => ({ name: `<term> ${w} by <facet>`, source: `^${A}${T}\\s+${w}${BY}$` })),
    ...["Types", "Kinds"].map((w) => ({ name: `${w} of <term>`, source: `^(?:(?:the )?(?:different|main|common|various) )?${w.toLowerCase()} of\\s+${A}${T}(?:\\s+by\\s+.+)?$` })),
    ...["types", "kinds"].map((w) => ({ name: `<term> ${w}`, source: `^${A}${T}\\s+${w}$` })),
  ],
  anatomy: [
    ...["Parts", "Components"].map((w) => ({ name: `${w} of <term> by <facet>`, source: `^${w.toLowerCase()} of\\s+${A}${T}${BY}$` })),
    { name: "<term> parts by <facet>", source: `^${A}${T}\\s+parts${BY}$` },
    ...["consists of", "is made up of", "is composed of", "comprises"].map((w) => ({ name: `<term> ${w}`, source: `^${A}${T}\\s+${w}$` })),
    ...["parts", "components"].map((w) => ({ name: `<term> has N ${w}`, source: `^${A}${T}\\s+has\\s+${N}\\s+${w}$` })),
    ...["Parts", "Components"].map((w) => ({ name: `${w} of <term>`, source: `^${w.toLowerCase()} of\\s+${A}${T}$` })),
  ],
  example: [
    { name: "Examples of <term> by <facet>", source: `^examples\\s+of\\s+${A}${T}${BY}$` },
    { name: "Example of <term> by <facet>", source: `^example\\s+of\\s+${A}${T}${BY}$` },
    { name: "<term> examples by <facet>", source: `^${A}${T}\\s+examples${BY}$` },
    { name: "Eg. of <term>", source: `^e\\.?\\s?g\\.?\\s+of\\s+${A}${T}$` },
    { name: "Example of <term>", source: `^example\\s+of\\s+${A}${T}$` },
    { name: "Examples of <term>", source: `^examples\\s+of\\s+${A}${T}$` },
    { name: "<term> examples", source: `^${A}${T}\\s+examples$` },
  ],
  property: [
    ...["Properties", "Qualities", "Characteristics", "Attributes"].map((w) => ({ name: `${w} of <term> by <facet>`, source: `^${w.toLowerCase()} of\\s+${A}${T}${BY}$` })),
    ...["Properties", "Qualities", "Characteristics", "Attributes"].map((w) => ({ name: `${w} of <term>`, source: `^${w.toLowerCase()} of\\s+${A}${T}$` })),
    ...["properties", "qualities", "characteristics"].map((w) => ({ name: `<term> has the following ${w}`, source: `^${A}${T}\\s+has\\s+the following\\s+${w}$` })),
  ],
};

export interface LeadInPattern {
  relation: RelationTag;
  name: string;
  source: string;
  re: RegExp;
  builtin: boolean;
  /** Whether the pattern captures a facet (a named group `facet`). */
  facet: boolean;
}

/** A user's pattern: the relation it introduces and a regex source with a named group `term`. */
export interface UserLeadIn {
  relation: RelationTag;
  source: string;
}

/** Longest source accepted (as the glossary's patterns). */
export const LEAD_IN_MAX = 500;

type Made = { re: RegExp } | { error: string };

/** Compile one source; `error` says what is wrong. */
export function compileLeadIn(source: string): Made {
  if (!source.trim()) return { error: "Empty pattern." };
  if (source.length > LEAD_IN_MAX) return { error: `Too long: ${source.length} characters (the limit is ${LEAD_IN_MAX}).` };
  let re: RegExp;
  try {
    re = new RegExp(source, "iu");
  } catch (e) {
    return { error: `Syntax error: ${String((e as Error).message).replace(/^Invalid regular expression: /, "")}` };
  }
  const names = Object.keys(new RegExp(`${source}|`, "iu").exec("")?.groups ?? {});
  return names.includes("term") ? { re } : { error: "Missing named group: (?<term>…)." };
}

/** Whether a compiled pattern has the optional named group `facet`. */
const hasFacet = (source: string): boolean => "facet" in (new RegExp(`${source}|`, "iu").exec("")?.groups ?? {});

function builtins(): LeadInPattern[] {
  return RELATION_TAGS.flatMap((relation) =>
    LEAD_INS[relation].map((s) => ({ relation, name: s.name, source: s.source, builtin: true, facet: hasFacet(s.source), re: (compileLeadIn(s.source) as { re: RegExp }).re })),
  );
}

/** The built-in patterns, compiled once. */
export const BUILTIN_LEAD_INS: LeadInPattern[] = builtins();

export interface CompiledLeadIns {
  /** The effective set, in order: the valid user patterns, then the built-ins when on. */
  patterns: LeadInPattern[];
  /** One message per user pattern: null when fine. */
  errors: (string | null)[];
}

/** The built-ins with a user's patterns in front. Never throws; a bad pattern is reported in `errors` and left out. */
export function compileLeadIns(user: readonly UserLeadIn[] = [], useBuiltins = true): CompiledLeadIns {
  const mine: LeadInPattern[] = [];
  const errors = user.map((u, i) => {
    if (!u || !isRelationTag(u.relation)) return "Unknown relation.";
    const made = compileLeadIn(String(u.source));
    if ("error" in made) return made.error;
    mine.push({ relation: u.relation, name: `Pattern ${i + 1}`, source: u.source, builtin: false, facet: hasFacet(u.source), re: made.re });
    return null;
  });
  return { patterns: useBuiltins ? [...mine, ...BUILTIN_LEAD_INS] : mine, errors };
}

/** What the user chose, per relation: their templates (SPEC 6n) and whether the built-ins stay on. A `Record` over the tags. */
export interface RelationPatternConfig {
  templates: Record<RelationTag, string[]>;
  builtins: Record<RelationTag, boolean>;
}

export interface EffectiveLeadIns {
  /** The patterns to try, in order: the valid templates, then the built-ins of the relations that have them on. */
  patterns: LeadInPattern[];
  /** Per relation, one message per template (null when fine). */
  errors: Record<RelationTag, (string | null)[]>;
}

/** The matching table the settings give: every valid template first (so one beats any built-in), then the built-ins of each relation unless turned off. Never throws. */
export function effectiveLeadIns(config: RelationPatternConfig): EffectiveLeadIns {
  const errors = { taxonomy: [], anatomy: [], example: [], property: [] } as Record<RelationTag, (string | null)[]>;
  const mine = new Map<RelationTag, LeadInPattern[]>();
  for (const relation of RELATION_TAGS) {
    const list: LeadInPattern[] = [];
    errors[relation] = (config.templates[relation] ?? []).map((t) => {
      const made = compileTemplate(t, { placeholders: TEMPLATE_PLACEHOLDERS });
      if ("error" in made) return made.error;
      list.push({ relation, name: t.trim(), source: made.source, builtin: false, facet: made.placeholders.includes("facet"), re: made.re });
      return null;
    });
    mine.set(relation, list);
  }
  const patterns = [...RELATION_TAGS.flatMap((relation) => mine.get(relation) ?? []), ...BUILTIN_LEAD_INS.filter((p) => config.builtins[p.relation] !== false)];
  return { patterns, errors };
}

const TRAILING_TAGS = /(?:\s+#[\p{L}\p{N}_/-]+)+\s*$/u;

/** The text without trailing `#tags` (and the spaces around them). */
export const withoutTrailingTags = (s: string): string => s.replace(TRAILING_TAGS, "").trimEnd();

/** Whether a paragraph line ends in a colon, `#tags` and bold markers after it allowed. */
export const endsWithColon = (s: string): boolean => /[:：]\s*$/u.test(withoutTrailingTags(s).replace(/(\*\*|__)\s*$/, ""));

const HEADING = /^\s{0,3}#{1,6}\s+/;
const CLOSING_HASHES = /\s+#+\s*$/;
const ARTICLE = /^(?:an?|the)\s+/i;

/** A line with its subject head read: what the patterns see and the other forms of the subject (its aliases). */
export interface Normalised {
  text: string;
  /** The aliases of a bold head at the line's start, as written. */
  aliases: string[];
  /** The main term of that head, else "". */
  main: string;
}

const innerBold = (s: string): string => s.slice(2, -2).replace(/[\s:：]+$/u, "").trim();

/** The line as the patterns see it. A bold head at the start (after an article) is cut to its main term and its aliases are kept apart. */
export function normaliseLeadIn(line: string): Normalised {
  let t = withoutTrailingTags(line.replace(HEADING, "").replace(CLOSING_HASHES, "").trim());
  let aliases: string[] = [];
  let main = "";
  const lead = t.length - t.replace(ARTICLE, "").length;
  const end = simpleBoldEnd(t, lead);
  if (end !== null) {
    const head = parseHead(t, { start: lead, end });
    const forms = head.forms.map((f) => innerBold(t.slice(f.start, f.end)));
    aliases = forms.slice(1).filter(Boolean);
    main = forms[0];
    t = t.slice(0, lead) + forms[0] + t.slice(head.end);
  }
  return { text: plainText(t).replace(/[\s:：]+$/u, ""), aliases, main };
}

/** What a lead-in names. */
export interface LeadInHit {
  relation: RelationTag;
  /** Which pattern matched. */
  pattern: string;
  /** The subject as written. */
  subject: string;
  /** The facet the line names ("use case" of "Types of queue by use case"), plain text, trailing punctuation dropped; absent when it names none. */
  facet?: string;
  /** The subject, then its aliases when the line starts with a bold head: every spelling to try. */
  forms: string[];
}

/**
 * The probe: which relation, if any, `line` introduces and for which subject, whatever the line is (a paragraph, a heading, a
 * list item's text). It does not say whether the subject is a defined term, nor requires the colon: the page reader does both.
 */
export function testLeadIn(line: string, patterns: readonly LeadInPattern[] = BUILTIN_LEAD_INS): LeadInHit | null {
  const { text, aliases, main } = normaliseLeadIn(line);
  if (!text || text.length > 200) return null;
  for (const p of patterns) {
    const m = p.re.exec(text);
    const subject = m?.groups?.term ? plainText(m.groups.term) : "";
    if (!subject) continue;
    const facet = m?.groups?.facet ? stripTrailingPunct(plainText(m.groups.facet)) : "";
    const hit: LeadInHit = { relation: p.relation, pattern: p.name, subject, forms: [subject, ...(main && normKey(main) === normKey(subject) ? aliases : [])] };
    if (facet) hit.facet = facet;
    return hit;
  }
  return null;
}
