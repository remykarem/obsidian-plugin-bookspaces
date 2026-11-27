// Scrolling the Glossary page to a term: the letter heading above the entry and the entry both in view.

/** The h2 letter heading of the group `entry` is in, or null. */
export function letterHeadingOf(entry: HTMLElement): HTMLElement | null {
  for (let n = entry.previousElementSibling; n; n = n.previousElementSibling) {
    if (n.classList.contains("bookspaces-glossary-letter")) return n as HTMLElement;
  }
  return null;
}

/**
 * What to scroll to the top: the letter heading when heading and entry fit in `viewportHeight`
 * together, otherwise the entry (the heading is then as close as it can be, just above). Heights
 * come from layout; without layout (all zero) the heading is chosen.
 */
export function revealTarget(entry: HTMLElement, viewportHeight: number): HTMLElement {
  const heading = letterHeadingOf(entry);
  if (!heading) return entry;
  const span = entry.getBoundingClientRect().bottom - heading.getBoundingClientRect().top;
  return span <= viewportHeight ? heading : entry;
}

/** Scroll `entry` into place (`scroll-margin-top` in the stylesheet keeps it clear of the edge). Returns the element scrolled. */
export function revealEntry(entry: HTMLElement, viewportHeight: number): HTMLElement {
  const target = revealTarget(entry, viewportHeight);
  target.scrollIntoView({ block: "start" });
  return target;
}
