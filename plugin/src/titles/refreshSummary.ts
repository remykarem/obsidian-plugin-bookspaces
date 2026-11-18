// Wording for "Refresh titles from pages" results. Pure; shared by the modal, the Notice and the import message.

import type { TitleChange } from "./refreshTitles";

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "Updated 12 titles, removed 30 aliases" (either part is left out when zero; the first is capitalised). */
export function summarizeChanges(changes: TitleChange[]): string {
  const t = changes.filter((c) => c.kind === "retitle").length;
  const a = changes.length - t;
  const parts: string[] = [];
  if (t) parts.push(`Updated ${plural(t, "title", "titles")}`);
  if (a) parts.push(`${t ? "removed" : "Removed"} ${plural(a, "alias", "aliases")}`);
  return parts.join(", ");
}
