// Which sections of the Relations view the reader opened or closed: one small object per device (never in the vault or data.json).
// Only a choice the reader made is kept; a section never touched is open when it has items and closed when it is empty.

import type { SectionKey } from "../core/relations";
import type { DeviceStorage } from "../vault/deviceState";

export const LS_RELATIONS_SECTIONS = "bookspaces:relations-sections";

export type SectionChoices = Partial<Record<SectionKey, boolean>>;

/** The saved choices; anything unreadable gives none. */
export function loadSectionChoices(store: DeviceStorage): SectionChoices {
  try {
    const raw = store.loadLocalStorage(LS_RELATIONS_SECTIONS);
    if (!raw || typeof raw !== "object") return {};
    const out: SectionChoices = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === "boolean") out[k as SectionKey] = v;
    return out;
  } catch {
    return {};
  }
}

export function saveSectionChoice(store: DeviceStorage, key: SectionKey, open: boolean): void {
  try {
    store.saveLocalStorage(LS_RELATIONS_SECTIONS, { ...loadSectionChoices(store), [key]: open });
  } catch {
    // storage unavailable: the sections simply start as their counts say next time
  }
}
