import { Platform } from "obsidian";
import { attachContext, longPressBusy, type Pos } from "./contextGesture";
import { attachSwipe, isInHorizontalScroller } from "./swipeGesture";

export interface PanelGestureDeps {
  lastScroll: () => number;
  /** The list scrolled; stamps `lastScroll` so long-press and swipe stay quiet. */
  onScroll: () => void;
  /** Right-click on empty space (desktop; a phone has these actions in the toolbar). */
  openBookMenu: (pos: Pos) => void;
  /** Phone/tablet only: a horizontal swipe (either way) anywhere on the panel. The view decides if it applies. */
  onBackSwipe: () => void;
}

/**
 * Panel-wide touch and mouse gestures: the empty-space context menu on the body, the
 * scroll stamp, and (mobile only) the back swipe on the whole panel, header included.
 * The swipe never calls preventDefault or stopPropagation, so scrolling works and
 * Obsidian's own drawer gestures still see the touch.
 */
export function attachPanelGestures(panel: HTMLElement, body: HTMLElement, deps: PanelGestureDeps): void {
  attachContext(body, deps.openBookMenu, { lastScroll: deps.lastScroll, mobile: Platform.isMobile });
  body.addEventListener("scroll", deps.onScroll, { passive: true });
  if (!Platform.isMobile) return;
  attachSwipe(panel, () => deps.onBackSwipe(), {
    lastScroll: deps.lastScroll,
    busy: longPressBusy,
    ignore: (target) => isInHorizontalScroller(target, panel),
  });
}
