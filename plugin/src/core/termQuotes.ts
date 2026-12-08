// Quotes around an alias in a head's parenthetical: straight ("x"), curly (“x”) or none. Pure.

const OPEN = new Set(['"', "“"]);
const CLOSE = new Set(['"', "”"]);

/** The index after an opening quote at `i`, or `i` when there is none. */
export const skipOpenQuote = (text: string, i: number): number => (OPEN.has(text[i]) ? i + 1 : i);

/** The index after a closing quote at `i`, or `i` when there is none. */
export const skipCloseQuote = (text: string, i: number): number => (CLOSE.has(text[i]) ? i + 1 : i);
