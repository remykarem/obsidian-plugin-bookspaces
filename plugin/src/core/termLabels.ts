// The label that opens a head's parenthetical: `aka`, or 1 to 5 ASCII letters ending in a dot (`n.`, `adj.`, `abbr.`, `pl.`).
// The label itself carries no meaning: whatever it says, the bold forms after it are aliases. Pure.

const LABEL = /(?:aka|[A-Za-z]{1,5}\.)(?=[\s"“*])/iy;

/** The index after a label at `i`, or null when there is none. */
export function skipLabel(text: string, i: number): number | null {
  LABEL.lastIndex = i;
  return LABEL.test(text) ? LABEL.lastIndex : null;
}
