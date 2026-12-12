// The term card read model (SPEC 6n): a Glossary line of a term joined with what the relation graph says about it. The graph
// and the Glossary stay separate structures: relations are never stored on a Glossary line, and this is the only place that
// joins them, for whichever surface shows a card. Pure.

import { RelationGraph, type TermRelations } from "./relationGraph";
import { RELATION_TAGS, sectionOf, type SectionKey, type TermKey } from "./relationTypes";

/** What a card needs of a Glossary line (the Glossary's own entry has all of these, so it can be passed as it is). */
export interface CardSource {
  term: string;
  sentence: string;
  lone?: boolean;
  aliases?: string[];
  concept?: boolean;
}

export interface TermCard {
  key: TermKey;
  /** The term as the Glossary spells it; the key when the Glossary has no line for it. */
  term: string;
  /** The definition, or null (no definition yet, or the term is not in the Glossary). */
  definition: string | null;
  aliases: string[];
  concept: boolean;
  /** Whether the Glossary has a line for the term. */
  defined: boolean;
  relations: TermRelations;
  /** Some section has an item. */
  hasRelations: boolean;
}

/** The sections, in the order a card shows them. */
export const CARD_SECTIONS: readonly SectionKey[] = RELATION_TAGS.flatMap((t) => [sectionOf(t, "down"), sectionOf(t, "up")]);

export function termCard(entry: CardSource | null, graph: RelationGraph, key: TermKey): TermCard {
  const relations = graph.of(key);
  const definition = entry && !entry.lone && entry.sentence.trim() ? entry.sentence : null;
  return {
    key: key.trim().toLowerCase(),
    term: entry?.term ?? key,
    definition,
    aliases: [...(entry?.aliases ?? [])],
    concept: entry?.concept === true,
    defined: entry !== null,
    relations,
    hasRelations: CARD_SECTIONS.some((s) => relations[s].length > 0),
  };
}
