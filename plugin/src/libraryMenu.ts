import type { Pos } from "./contextGesture";
import type { MenuHost } from "./menuHost";
import { item, showAt } from "./menuSpec";
import { revealInFiles } from "./revealActions";

/** The Library row menu: open the book, or find its folder in the Files explorer. */
export function openLibraryMenu(host: MenuHost, root: string, pos: Pos, open: () => void): void {
  showAt(
    [
      item("Open book", "book-open", true, open),
      item("Reveal in Files", "folder-search", true, () => void revealInFiles(host.app, root)),
    ],
    pos,
  );
}
