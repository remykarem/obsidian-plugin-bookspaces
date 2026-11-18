// data.json of the plugin: loaded into the per-app settings holder, saved when the settings tab changes it.

import { glossaryFromData, type GlossarySettings } from "./glossaryPatterns";
import { settingsFor } from "./glossarySettings";

/** The part of an Obsidian `Plugin` this module uses. */
export interface DataHost {
  app: object;
  loadData(): Promise<unknown>;
  saveData(data: unknown): Promise<void>;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Read data.json into the settings holder. Missing or corrupt data gives the defaults; never throws. */
export async function loadPluginData(host: DataHost): Promise<void> {
  let raw: unknown = null;
  try {
    raw = await host.loadData();
  } catch {
    raw = null;
  }
  settingsFor(host.app).set(glossaryFromData(raw));
}

/** Update the holder (views refresh) and write data.json, keeping any other keys it holds. */
export async function saveGlossarySettings(host: DataHost, glossary: GlossarySettings): Promise<void> {
  settingsFor(host.app).set(glossary);
  let raw: unknown = null;
  try {
    raw = await host.loadData();
  } catch {
    raw = null;
  }
  await host.saveData({ ...(isObj(raw) ? raw : {}), glossary: settingsFor(host.app).get() });
}
