// Bookspaces options: one schema table drives defaults, validation, and (later) settings UI/docs.

import { normalizeRoot } from "./importBookspaces";

export type StubKind = "draft" | "missing" | "empty";

export interface Options {
  version: number;
  title?: string;
  numbered: boolean;
  /** false (default): a static list. No chevrons, everything always expanded. */
  collapsible: boolean;
  stubs: StubKind[];
  unsorted: "show" | "hide";
  /** Show the generated Glossary of boldfaced terms above Unsorted. */
  glossary: boolean;
  /** Show the generated Tags page row below the Glossary. */
  tags: boolean;
  /** How the Tags page labels each place: the page title, or the heading or callout title it sits under. */
  tagsDisplay: "page" | "deep";
  /** Show the generated Quotes page row below Tags. */
  quotes: boolean;
  /** Show the Concepts page row below Quotes (the terms in BOOKSPACE_CONCEPTS.md). */
  concepts: boolean;
  /** Show a "Related pages" block at the bottom of each page of the book (section 6m of the spec). */
  related: boolean;
  /** Let the Relations view (right sidebar) read kinds, parts and examples from the book's lists (section 6n of the spec). */
  relations: boolean;
  /** Show reading progress (dots, bar, mark-as-read items). Pages are still recorded as read when off. */
  progress: boolean;
  exclude: string[];
  /** Root folder paths of the Bookspaces this book imports: their glossary terms (underlines, Glossary tab, Page glossary) and their pages for Related pages. Not followed further. */
  imports: string[];
  newPages: "parent" | "root" | "ask";
}

export type OptionKind =
  | "boolean"
  | "enum"
  | "positiveInt"
  | "text"
  | "stringList"
  | "enumList";

/** How an option appears in the gear menu. Options without `menu` are only set in the frontmatter. */
export type OptionMenu =
  /** A checkable item. Booleans toggle true/false; a two-valued enum toggles between `on` and `off`. */
  | { type: "toggle"; title: string; on?: string; off?: string }
  /** One checkable item per choice; picking one sets the option to that value. */
  | { type: "choice"; choices: { title: string; value: string | number }[] };

export interface OptionSpec {
  /** Frontmatter key, e.g. `bookspaceCollapsible`. */
  key: string;
  /** Field name on `Options`. */
  field: keyof Options;
  kind: OptionKind;
  /** Allowed values for `enum` and `enumList`. */
  values?: readonly string[];
  /** Default; `undefined` means the field is unset by default. */
  default: unknown;
  label: string;
  description: string;
  /** Warning text after `${key}: `. */
  why: string;
  /** Present when the option can be changed from the gear menu. */
  menu?: OptionMenu;
  /** Retired keys still read (a list option only): their values are merged in and each present one warns to rename it. */
  legacyKeys?: readonly string[];
}

export const OPTION_SCHEMA: readonly OptionSpec[] = [
  { key: "bookspaceVersion", field: "version", kind: "positiveInt", default: 1,
    label: "Format version", description: "Version of the bookspace format.",
    why: "expected a positive integer" },
  { key: "bookspaceTitle", field: "title", kind: "text", default: undefined,
    label: "Title", description: "Heading shown above the book.",
    why: "expected text" },
  { key: "bookspaceCollapsible", field: "collapsible", kind: "boolean", default: false,
    label: "Collapsible", description: "Show chevrons so pages with children can collapse.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Collapsible branches" } },
  { key: "bookspaceNumbered", field: "numbered", kind: "boolean", default: false,
    label: "Numbered", description: "Number parts and chapters.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Numbered chapters" } },
  { key: "bookspaceStubs", field: "stubs", kind: "enumList",
    values: ["draft", "missing", "empty"], default: ["draft", "missing"],
    label: "Stub kinds", description: "Which kinds of page are styled as stubs.",
    why: "expected a list of draft, missing, empty" },
  { key: "bookspaceUnsorted", field: "unsorted", kind: "enum",
    values: ["show", "hide"], default: "show",
    label: "Unsorted notes", description: "Show or hide notes not listed in the bookspace.",
    why: "expected show or hide",
    menu: { type: "toggle", title: "Show unsorted pages", on: "show", off: "hide" } },
  { key: "bookspaceGlossary", field: "glossary", kind: "boolean", default: true,
    label: "Glossary", description: "List every boldfaced term of the book's pages above Unsorted, like a printed glossary.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show glossary" } },
  { key: "bookspaceTags", field: "tags", kind: "boolean", default: true,
    label: "Tags", description: "List the book's pages grouped by their tags, in a Tags page below the glossary.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show tags" } },
  { key: "bookspaceTagsDisplay", field: "tagsDisplay", kind: "enum",
    values: ["page", "deep"], default: "deep",
    label: "Tags display", description: "Label tags by page title, or by the heading or callout title they sit under.",
    why: "expected page or deep",
    menu: {
      type: "choice",
      choices: [
        { title: "Tags display: Page title", value: "page" },
        { title: "Tags display: Deep title", value: "deep" },
      ],
    } },
  { key: "bookspaceQuotes", field: "quotes", kind: "boolean", default: true,
    label: "Quotes", description: "List every quote (blockquote) of the book's pages in a Quotes page below tags.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show quotes" } },
  { key: "bookspaceConcepts", field: "concepts", kind: "boolean", default: true,
    label: "Concepts", description: "List the terms kept in BOOKSPACE_CONCEPTS.md in a Concepts page below quotes.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show concepts" } },
  { key: "bookspaceRelated", field: "related", kind: "boolean", default: true,
    label: "Related pages", description: "Show a Related pages block at the bottom of each page, listing the pages of the book that mention the same glossary terms.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show related pages" } },
  { key: "bookspaceRelations", field: "relations", kind: "boolean", default: true,
    label: "Relations", description: "Let the Relations view show the kinds, parts and examples of a term, read from the lists that follow a lead-in line such as \"Types of queue:\". Off: the view says so and nothing is scanned.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show relations" } },
  { key: "bookspaceProgress", field: "progress", kind: "boolean", default: false,
    label: "Reading progress", description: "Show read/unread dots and a progress bar. Reading is still recorded while hidden.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Show reading progress" } },
  { key: "bookspaceExclude", field: "exclude", kind: "stringList", default: [],
    label: "Excluded folders", description: "Folder names to leave out of the unsorted list.",
    why: "expected a list of folder names" },
  { key: "bookspaceImports", field: "imports", kind: "stringList", default: [],
    label: "Imported Bookspaces", description: "Root folders of other Bookspaces whose glossary terms this book also marks and whose pages its Related pages also lists. Set it from the gear menu (Import from other Bookspaces…).",
    why: "expected a list of book folder paths",
    legacyKeys: ["bookspaceImportGlossary"] },
  { key: "bookspaceNewPages", field: "newPages", kind: "enum",
    values: ["parent", "root", "ask"], default: "parent",
    label: "New pages", description: "Where new pages are created.",
    why: "expected parent, root or ask",
    menu: {
      type: "choice",
      choices: [
        { title: "New pages go next to the parent", value: "parent" },
        { title: "New pages go in the book root", value: "root" },
        { title: "Ask where new pages go", value: "ask" },
      ],
    } },
];

function buildDefaults(): Options {
  const o: Record<string, unknown> = {};
  for (const s of OPTION_SCHEMA) {
    if (s.default !== undefined) o[s.field] = Array.isArray(s.default) ? [...s.default] : s.default;
  }
  return o as unknown as Options;
}

export const DEFAULT_OPTIONS: Options = buildDefaults();

const NO_MATCH = Symbol("invalid");
type Validator = (v: unknown, spec: OptionSpec) => unknown;

const isNum = (v: unknown): v is number => typeof v === "number";

const VALIDATORS: Record<OptionKind, Validator> = {
  boolean: (v) => (typeof v === "boolean" ? v : NO_MATCH),
  enum: (v, s) => (typeof v === "string" && s.values!.includes(v) ? v : NO_MATCH),
  positiveInt: (v) => (isNum(v) && v >= 1 ? v : NO_MATCH),
  text: (v) => {
    const scalar = typeof v === "string" || isNum(v) || typeof v === "boolean";
    return scalar && String(v) ? String(v) : NO_MATCH;
  },
  stringList: (v) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? v : NO_MATCH),
  enumList: (v, s) =>
    Array.isArray(v) && v.every((x) => typeof x === "string" && s.values!.includes(x))
      ? v
      : NO_MATCH,
};

/** `base` then the paths of `extra` it does not hold yet (compared as book roots: stray slashes ignored). */
function mergeLists(base: string[], extra: string[]): string[] {
  const out = [...base];
  const seen = new Set(out.map(normalizeRoot));
  for (const p of extra) if (!seen.has(normalizeRoot(p))) (seen.add(normalizeRoot(p)), out.push(p));
  return out;
}

/**
 * Validate raw frontmatter against the schema; bad values warn and keep the default.
 * Keys not in the schema (e.g. a retired `bookspaceExpand`) are ignored silently.
 */
export function toOptions(raw: Record<string, unknown>, warnings: string[]): Options {
  const o = buildDefaults() as unknown as Record<string, unknown>;
  for (const spec of OPTION_SCHEMA) {
    if (spec.key in raw) {
      const v = VALIDATORS[spec.kind](raw[spec.key], spec);
      if (v === NO_MATCH) warnings.push(`${spec.key}: ${spec.why}; using the default`);
      else o[spec.field] = v;
    }
    for (const legacy of spec.legacyKeys ?? []) {
      if (!(legacy in raw)) continue;
      warnings.push(`${legacy} was renamed ${spec.key}; it still works, rename it`);
      const v = VALIDATORS[spec.kind](raw[legacy], spec);
      if (v === NO_MATCH) warnings.push(`${legacy}: ${spec.why}; using the default`);
      else o[spec.field] = mergeLists(o[spec.field] as string[], v as string[]);
    }
  }
  return o as unknown as Options;
}
