// Shared by the term-marks tests: BookTerms from plain terms, and a vault with a glossary.
import type { GlossaryEntry } from "../../src/glossary";
import { buildMatcher } from "../../src/core/termMatcher";
import type { BookTerms } from "../../src/termMarks/termSource";

/** BookTerms for `defs` ({ term: definition sentence }); a definition "" makes a lone term. */
export function bookTerms(defs: Record<string, string>, root = "Guide", pages: Record<string, string[]> = {}): BookTerms {
  const entries = new Map<string, GlossaryEntry[]>();
  for (const [term, sentence] of Object.entries(defs)) {
    const paths = pages[term] ?? [`${root}/p.md`];
    entries.set(term.toLowerCase(), paths.map((path) => ({ term, sentence, lone: sentence === "", path, root, start: 0, end: 0, line: 0 }) as unknown as GlossaryEntry));
  }
  return { root, matcher: buildMatcher(Object.keys(defs))!, entryOf: (k) => entries.get(k)?.[0], entriesOf: (k) => entries.get(k) ?? [],
    definedOn: (p) => new Set([...entries].filter(([, es]) => es.some((e) => e.path === p)).map(([k]) => k)),
  };
}
