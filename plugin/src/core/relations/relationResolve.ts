// Turning a written name into a term key. Pure. The vault side builds the real list (`core/relatedTerms` `buildTermList`:
// every form, aliases folded into their main term); this file only normalises and tries singular forms.

import type { TermList } from "../relatedTerms";
import type { TermKey } from "./relationTypes";

/** Names to a defined term's key, or null. Injected into extraction so core stays independent of the vault. */
export type Resolve = (name: string) => TermKey | null;

/** The key of a spelling: trimmed, lower-cased, inner whitespace collapsed (what the glossary keys a term by). */
export const normKey = (s: string): TermKey => s.trim().replace(/\s+/g, " ").toLowerCase();

/** The resolver of a term list: any form (main term or alias) gives the main term's key. */
export function resolverOf(list: Pick<TermList, "mainOf">): Resolve {
  return (name) => list.mainOf.get(normKey(name)) ?? null;
}

const ARTICLE = /^(?:an?|the)\s+/i;

/** The spellings to try for a name, most literal first: as written, without a leading article, then each singular form. */
export function nameVariants(name: string): string[] {
  const n = normKey(name);
  const bare = n.replace(ARTICLE, "");
  const out = new Set<string>([n, bare]);
  for (const b of [n, bare]) {
    if (b.endsWith("ies") && b.length > 4) out.add(`${b.slice(0, -3)}y`);
    if (b.endsWith("es") && b.length > 3) out.add(b.slice(0, -2));
    if (b.endsWith("s") && !b.endsWith("ss") && b.length > 2) out.add(b.slice(0, -1));
  }
  return [...out].filter(Boolean);
}

/** The key of the defined term a name means (plural and article tolerant), or null when it names no defined term. */
export function resolveName(name: string, resolve: Resolve): TermKey | null {
  if (!name.trim() || name.length > 120) return null;
  for (const v of nameVariants(name)) {
    const k = safe(resolve, v);
    if (k) return k;
  }
  return null;
}

/** The first of several forms of one name (a main term and its aliases) that resolves. */
export function resolveForms(forms: string[], resolve: Resolve): TermKey | null {
  for (const f of forms) {
    const k = resolveName(f, resolve);
    if (k) return k;
  }
  return null;
}

function safe(resolve: Resolve, name: string): TermKey | null {
  try {
    const k = resolve(name);
    return typeof k === "string" && k ? normKey(k) : null;
  } catch {
    return null;
  }
}
