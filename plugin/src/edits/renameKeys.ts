// Saved per-device flips are keyed by node key; a renamed part's key changes, so its flip moves.
// Entry keys (`/title`, see modelBuild) do not embed the part's key, so only the part's own key moves.
import { partKey } from "../core/modelEmit";
import { parseBookspace } from "../core/parser";

/** The key the panel gives the part heading at `line` (title plus how many parts precede it), or null. */
export function partKeyAt(text: string, line: number): string | null {
  const parts = parseBookspace(text).nodes.filter((n) => n.type === "part");
  const i = parts.findIndex((p) => p.line === line);
  const part = parts[i];
  return part && part.type === "part" ? partKey(part.title, i) : null;
}

/**
 * Flips with `from` carried over to `to`. Whatever flip `to` had before is dropped: it belonged
 * to a part that no longer exists (a part's key is title plus position, so it cannot be a live one).
 */
export function moveFlip(toggled: ReadonlySet<string>, from: string, to: string): Set<string> {
  const next = new Set(toggled);
  next.delete(to);
  if (toggled.has(from)) {
    next.delete(from);
    next.add(to);
  }
  return next;
}
