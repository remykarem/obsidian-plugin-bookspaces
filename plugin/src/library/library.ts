// Pure logic for the Library level: book summaries, filtering and ordering.
// No Obsidian imports, so it can be tested on its own.

import type { Book, Entry } from "../core/parser";

export interface LibraryItem {
  root: string;
  title: string;
  hint: string;
  pinned: boolean;
}

export interface LibraryGroup {
  /** Parent folder path of the books' roots, "A / B" when nested; null for books with no parent folder. */
  header: string | null;
  items: LibraryItem[];
}

/** Count entries (at any depth). Does not touch the vault. */
export function summarizeBook(book: Book): number {
  let pages = 0;
  const visit = (e: Entry) => {
    pages++;
    e.children.forEach(visit);
  };
  for (const n of book.nodes) if (n.type === "entry") visit(n);
  return pages;
}

/** "34 pages" or "1 page". */
export function summaryHint(pages: number): string {
  return `${pages} ${pages === 1 ? "page" : "pages"}`;
}

/** Group header for a book root: its parent folders joined with " / ", or null when it has none. */
export function groupHeader(root: string): string | null {
  const parts = root.split("/").filter(Boolean);
  return parts.length > 1 ? parts.slice(0, -1).join(" / ") : null;
}

const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

export interface BookInfo {
  root: string;
  title: string;
  book: Book;
}

/**
 * Library groups: books matching `query` (`pageCounts`: give each a "N pages" hint) (case-insensitive, every word must appear in the
 * title, folder or group header). Books without a parent folder come first with no header;
 * then groups by header, books by title within each. Groups with no matching books are omitted.
 */
export function libraryGroups(books: BookInfo[], query: string, lastRoot: string | null, pageCounts = false): LibraryGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const byHeader = new Map<string | null, LibraryItem[]>();
  for (const b of books) {
    const header = groupHeader(b.root);
    const hay = `${b.title}\n${b.root}\n${header ?? ""}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    const item = { root: b.root, title: b.title, hint: pageCounts ? summaryHint(summarizeBook(b.book)) : "", pinned: b.root === lastRoot };
    byHeader.set(header, [...(byHeader.get(header) ?? []), item]);
  }
  const groups = [...byHeader].map(([header, items]) => ({
    header,
    items: items.sort((a, b) => cmp(a.title, b.title) || cmp(a.root, b.root)),
  }));
  return groups.sort((a, b) => (a.header === null ? -1 : b.header === null ? 1 : cmp(a.header, b.header)));
}
