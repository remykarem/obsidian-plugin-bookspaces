// What a flashcard can show, and how a deck's pages are laid out from those fields. Pure: no Obsidian, no DOM.
// A source (Glossary, Quotes, Concepts) has its own fields; a layout says which of them go on which page.

export type FlashcardSourceId = "glossary" | "quotes" | "concepts";

export type GlossaryField = "term" | "definition" | "aliases" | "heading" | "pageTitle";
export type QuoteField = "quote" | "comment" | "reference" | "tags" | "heading" | "pageTitle";
export type ConceptField = "term" | "definition" | "aliases";
/** Any field of any source (the ids of different sources may coincide: "term", "heading", ...). */
export type FlashcardField = GlossaryField | QuoteField | ConceptField;

export interface FieldDef<F extends FlashcardField = FlashcardField> {
  id: F;
  /** What the modal calls it. */
  label: string;
}

/** The fields of each source, in the fixed order a page stacks them in. */
export const FIELD_TABLE: { glossary: readonly FieldDef<GlossaryField>[]; quotes: readonly FieldDef<QuoteField>[]; concepts: readonly FieldDef<ConceptField>[] } = {
  glossary: [
    { id: "term", label: "Term" },
    { id: "definition", label: "Definition" },
    { id: "aliases", label: "Also known as" },
    { id: "heading", label: "Nearest heading" },
    { id: "pageTitle", label: "Page title" },
  ],
  quotes: [
    { id: "comment", label: "Comment" },
    { id: "quote", label: "Quote" },
    { id: "reference", label: "Reference" },
    { id: "tags", label: "Tags" },
    { id: "heading", label: "Nearest heading" },
    { id: "pageTitle", label: "Page title" },
  ],
  concepts: [
    { id: "term", label: "Term" },
    { id: "definition", label: "Definition" },
    { id: "aliases", label: "Also known as" },
  ],
};

/** The fields a source offers, in page order. */
export const fieldsOf = (source: FlashcardSourceId): readonly FieldDef[] => FIELD_TABLE[source];

/** Compile-time proof that a `switch` over a field handled every case. */
export function assertNever(x: never): never {
  throw new Error(`Unhandled flashcard field: ${JSON.stringify(x)}`);
}

/** The label of a field of `source` ("" for an id the source does not have). */
export const fieldLabel = (source: FlashcardSourceId, id: string): string => fieldsOf(source).find((f) => f.id === id)?.label ?? "";

/** Which fields go on which page. With `pages: 1`, `page2` is empty and there is no flip. Fields are in table order. */
export interface FlashcardLayout {
  pages: 1 | 2;
  page1: FlashcardField[];
  page2: FlashcardField[];
}

/** Today's cards: page 1 is the term (the comment for quotes), page 2 the answer. */
export function defaultLayout(source: FlashcardSourceId): FlashcardLayout {
  switch (source) {
    case "glossary":
    case "concepts":
      return { pages: 2, page1: ["term"], page2: ["definition"] };
    case "quotes":
      return { pages: 2, page1: ["comment"], page2: ["quote"] };
    default:
      return assertNever(source);
  }
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** The ids of `raw` that `source` has, once each, in table order. Anything else is dropped. */
function pick(source: FlashcardSourceId, raw: unknown): FlashcardField[] {
  const wanted = new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  return fieldsOf(source)
    .map((f) => f.id)
    .filter((id) => wanted.has(id));
}

/** Why a layout cannot be used (a shown page has no field), or null. */
export function layoutProblem(l: FlashcardLayout): string | null {
  if (!l.page1.length) return l.pages === 1 ? "Choose at least one field." : "Choose at least one field for page 1.";
  if (l.pages === 2 && !l.page2.length) return "Choose at least one field for page 2.";
  return null;
}

/**
 * A usable layout from whatever was saved (a view state, an older tab, a hand edit). Never throws. Unknown fields are
 * dropped, duplicates merged, fields put in table order; a missing or unusable layout (not an object, `pages` neither 1
 * nor 2, a shown page left with no field) becomes the source's default.
 */
export function cleanLayout(source: FlashcardSourceId, raw: unknown): FlashcardLayout {
  if (!isRecord(raw) || (raw.pages !== 1 && raw.pages !== 2)) return defaultLayout(source);
  const layout: FlashcardLayout = { pages: raw.pages, page1: pick(source, raw.page1), page2: raw.pages === 2 ? pick(source, raw.page2) : [] };
  return layoutProblem(layout) ? defaultLayout(source) : layout;
}

/** Both layouts show the same thing. */
export const sameLayout = (a: FlashcardLayout, b: FlashcardLayout): boolean =>
  a.pages === b.pages && a.page1.join() === b.page1.join() && a.page2.join() === b.page2.join();

/** Whether any page of the layout has `field`. */
export const layoutHas = (l: FlashcardLayout, field: FlashcardField): boolean => l.page1.includes(field) || l.page2.includes(field);

/**
 * The faces of one card: the fields of each page that have something to show for this card (`hasText`). A front page
 * (page 1) left empty is skipped, so the card is only its back (no flip), as a quote without a comment always was. A back
 * page left empty stays: it still carries the "from" link, as the back of a term with no definition always did. With one
 * page there is one face.
 */
export function cardFaces(l: FlashcardLayout, hasText: (f: FlashcardField) => boolean): FlashcardField[][] {
  const p1 = l.page1.filter(hasText);
  if (l.pages === 1) return [p1];
  const p2 = l.page2.filter(hasText);
  return p1.length ? [p1, p2] : [p2];
}
