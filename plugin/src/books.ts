import type { App, TFile } from "obsidian";
import { parseSyllabus, type Book } from "./parser";
import { findManifests, rootOf } from "./vaultIndex";

/** Highest SYLLABUS.md format version this plugin can write. */
export const SUPPORTED_VERSION = 1;

export interface LoadedBook {
  manifest: TFile;
  root: string;
  book: Book;
}

export async function loadBooks(app: App): Promise<LoadedBook[]> {
  const manifests = findManifests(app);
  return Promise.all(
    manifests.map(async (manifest) => ({
      manifest,
      root: rootOf(manifest),
      book: parseSyllabus(await app.vault.cachedRead(manifest)),
    })),
  );
}

export function bookLabel(app: App, b: LoadedBook): string {
  return b.book.options.title ?? (b.root ? b.root.split("/").pop()! : app.vault.getName());
}
