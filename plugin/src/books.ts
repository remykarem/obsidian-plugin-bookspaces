import type { App, TFile } from "obsidian";
import { parseSyllabus, type Book } from "./parser";
import { findManifests, rootOf } from "./vaultIndex";

/** Highest SYLLABUS.md format version this plugin can write. */
export const SUPPORTED_VERSION = 1;

export interface LoadedBook {
  manifest: TFile;
  root: string;
  book: Book;
  /** The SYLLABUS.md text this was parsed from (rows record their exact source line for edit guards). */
  text: string;
}

export async function loadBooks(app: App): Promise<LoadedBook[]> {
  const manifests = findManifests(app);
  return Promise.all(
    manifests.map(async (manifest) => {
      const text = await app.vault.cachedRead(manifest);
      return { manifest, root: rootOf(manifest), book: parseSyllabus(text), text };
    }),
  );
}

export function bookLabel(app: App, b: LoadedBook): string {
  return b.book.options.title ?? (b.root ? b.root.split("/").pop()! : app.vault.getName());
}
