// The fixed words the surfaces use for aliases (SPEC 6l), so every surface says them the same way. Pure.

/** `see <main>`: what an alias says in place of a definition. */
export const seeText = (main: string): string => `see ${main}`;

/** `<alias> — see <main>`: an alias as a tooltip. */
export const aliasTip = (alias: string, main: string): string => `${alias} — ${seeText(main)}`;

/** `also: a, b`: the other forms of a term, on a flashcard's back and a Concepts row. */
export const alsoText = (aliases: readonly string[]): string => `also: ${aliases.join(", ")}`;
