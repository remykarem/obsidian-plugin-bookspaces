// The per-book manifest file name. The one place the literal lives; pure, so non-Obsidian modules can import it.
// (vault/vaultIndex.ts re-exports it.)
export const MANIFEST_NAME = "BOOKSPACE.md";

/** The per-book concepts file, next to BOOKSPACE.md. Like the manifest it is not a page. */
export const CONCEPTS_NAME = "BOOKSPACE_CONCEPTS.md";

/** True for the files a book keeps beside its pages (the manifest, the concepts): they are never pages. */
export const isBookFile = (name: string): boolean => name === MANIFEST_NAME || name === CONCEPTS_NAME;
