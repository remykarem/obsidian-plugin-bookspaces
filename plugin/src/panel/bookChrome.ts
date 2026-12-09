import { Notice, type App, type TFile } from "obsidian";
import { SUPPORTED_VERSION, type LoadedBook } from "../vault/books";
import { MANIFEST_NAME } from "../vault/vaultIndex";

/** Write option values to a book's frontmatter (refused for a newer format version). */
export async function setOption(
  app: App,
  books: LoadedBook[],
  manifest: TFile,
  values: Record<string, string | number | boolean | string[] | undefined>,
): Promise<void> {
  const loaded = books.find((b) => b.manifest.path === manifest.path);
  if (loaded && loaded.book.options.version > SUPPORTED_VERSION) {
    new Notice(`This book uses a newer format version than this plugin supports, so it is read-only.`);
    return;
  }
  try {
    await app.fileManager.processFrontMatter(manifest, (fm: Record<string, unknown>) => {
      if (fm.bookspaceVersion === undefined) fm.bookspaceVersion = 1;
      for (const [k, v] of Object.entries(values)) {
        if (v === undefined) delete fm[k]; // undefined removes the key
        else fm[k] = v;
      }
    });
  } catch (e) {
    new Notice(`Couldn't update ${MANIFEST_NAME}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Banners above the list: newer format version, lines that weren't understood. */
export function renderBanners(body: HTMLElement, { book }: LoadedBook): void {
  if (book.options.version > SUPPORTED_VERSION) {
    body.createDiv({
      cls: "bookspaces-banner",
      text: `This book uses format version ${book.options.version}; this plugin supports ${SUPPORTED_VERSION}. Showing it read-only.`,
    });
  }
  if (book.warnings.length) {
    const b = body.createDiv({ cls: "bookspaces-banner" });
    b.setText(`${book.warnings.length} line(s) in ${MANIFEST_NAME} were not understood.`);
    b.setAttr("title", book.warnings.join("\n"));
  }
}
