// Small text helpers shared by the lead-in and member readers. Pure.

/** Inline Markdown removed: links and wikilinks keep their shown text, bold, italics, code and strike marks go. */
export function plainText(s: string): string {
  return s
    .replace(/!?\[\[([^\]\n|]*)\|([^\]\n]*)\]\]/g, "$2")
    .replace(/!?\[\[([^\]\n]*)\]\]/g, "$1")
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==|`)/g, "")
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Trailing punctuation removed (`.`, `,`, `;`, `:`, `!`, `?`, and their full-width forms). */
export const stripTrailingPunct = (s: string): string => s.replace(/[\s.,;:!?：。，；！？]+$/u, "").trim();
