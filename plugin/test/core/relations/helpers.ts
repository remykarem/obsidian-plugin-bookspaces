import { buildTermList } from "../../../src/core/relatedTerms";
import { extractRelations, resolverOf, type Relation } from "../../../src/core/relations";

/** A resolver over defined terms; `LB: Load balancer` style entries are aliases. */
export function resolverFor(...terms: string[]) {
  const lines = terms.map((t) => {
    const [alias, main] = t.split("=>").map((x) => x.trim());
    return main ? { term: alias, aliasOf: main } : { term: alias };
  });
  return resolverOf(buildTermList(lines));
}

export const ex = (text: string, ...terms: string[]): Relation[] => extractRelations(text, "p.md", resolverFor(...terms));

export const ARGUMENT = `**Argument** (aka "**research argument**") has a few parts: 
1. **claim**
2. **reason** (pl. "**reasons**") — of the claim
3. **evidence** — what the reason is based on

Types of claim:
- claim of fact or existence
- claim of definition or classification
`;

export const QUEUES = `## Types of queues
* **Standard queue** is designed to prioritise ...
* **FIFO queue** is designed to prioritise:
  * Strict FIFO
`;
