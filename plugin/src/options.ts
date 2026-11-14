// Syllabus options: one schema table drives defaults, validation, and (later) settings UI/docs.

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

export type OptionKind =
  | "boolean"
  | "enum"
  | "positiveIntOrAll"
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
  /** Frontmatter key, e.g. `syllabusCollapsible`. */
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
}

export const OPTION_SCHEMA: readonly OptionSpec[] = [
  { key: "syllabusVersion", field: "version", kind: "positiveInt", default: 1,
    label: "Format version", description: "Version of the syllabus format.",
    why: "expected a positive integer" },
  { key: "syllabusTitle", field: "title", kind: "text", default: undefined,
    label: "Title", description: "Heading shown above the syllabus.",
    why: "expected text" },
  { key: "syllabusCollapsible", field: "collapsible", kind: "boolean", default: false,
    label: "Collapsible", description: "Show chevrons so entries with children can collapse.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Collapsible branches" } },
  { key: "syllabusNumbered", field: "numbered", kind: "boolean", default: false,
    label: "Numbered", description: "Number parts and chapters.",
    why: "expected true or false",
    menu: { type: "toggle", title: "Numbered chapters" } },
  { key: "syllabusExpand", field: "expand", kind: "positiveIntOrAll", default: "all",
    label: "Expand levels", description: "How many levels start expanded, or all.",
    why: "expected 'all' or a number of levels",
    menu: {
      type: "choice",
      choices: [
        { title: "Start fully expanded", value: "all" },
        { title: "Start at 1 level", value: 1 },
        { title: "Start at 2 levels", value: 2 },
        { title: "Start at 3 levels", value: 3 },
      ],
    } },
  { key: "syllabusStubs", field: "stubs", kind: "enumList",
    values: ["draft", "missing", "empty"], default: ["draft", "missing"],
    label: "Stub kinds", description: "Which kinds of entry are styled as stubs.",
    why: "expected a list of draft, missing, empty" },
  { key: "syllabusUnsorted", field: "unsorted", kind: "enum",
    values: ["show", "hide"], default: "show",
    label: "Unsorted notes", description: "Show or hide notes not listed in the syllabus.",
    why: "expected show or hide",
    menu: { type: "toggle", title: "Show unsorted pages", on: "show", off: "hide" } },
  { key: "syllabusExclude", field: "exclude", kind: "stringList", default: [],
    label: "Excluded folders", description: "Folder names to leave out of the unsorted list.",
    why: "expected a list of folder names" },
  { key: "syllabusNewPages", field: "newPages", kind: "enum",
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
  positiveIntOrAll: (v) => (v === "all" || (isNum(v) && v >= 1) ? v : NO_MATCH),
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

/** Validate raw frontmatter against the schema; bad values warn and keep the default. */
export function toOptions(raw: Record<string, unknown>, warnings: string[]): Options {
  const o = buildDefaults() as unknown as Record<string, unknown>;
  for (const spec of OPTION_SCHEMA) {
    if (!(spec.key in raw)) continue;
    const v = VALIDATORS[spec.kind](raw[spec.key], spec);
    if (v === NO_MATCH) warnings.push(`${spec.key}: ${spec.why}; using the default`);
    else o[spec.field] = v;
  }
  return o as unknown as Options;
}
